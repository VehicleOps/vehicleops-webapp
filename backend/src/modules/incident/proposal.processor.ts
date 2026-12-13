import { Injectable, type OnModuleInit } from '@nestjs/common';
import { AuditService } from '../../platform/audit';
import { Database } from '../../platform/database';
import { QUEUES, QueueService } from '../../platform/queue';
import { Rp01Service } from '../ai/rp01.service';
import { redact } from '../ai/rp01';
import { baselineFor } from './baseline';
import { verificationFindings } from './verification';

type ProposalJob = { incidentId: string; version: number };

@Injectable()
export class ProposalProcessor implements OnModuleInit {
  constructor(private readonly db: Database, private readonly queue: QueueService,
    private readonly audit: AuditService, private readonly rp01: Rp01Service) {}

  async onModuleInit(): Promise<void> {
    await this.queue.work<ProposalJob>(QUEUES.proposal, (job) => this.process(job), { pollingIntervalSeconds: 1 });
  }

  async process({ incidentId, version }: ProposalJob): Promise<void> {
    const row = await this.db.client.incident.findUnique({
      where: { id: incidentId },
      include: {
        vehicle: { select: { odometer: true, model: { select: { vehicle_type: true, energy_source: true } } } },
        rental_order: { select: { customer: { select: { account: { select: { full_name: true } } } } } },
        reported_by: { select: { account: { select: { full_name: true } } } },
        recorded_by: { select: { account: { select: { full_name: true } } } },
        verified_by: { select: { account: { select: { full_name: true } } } },
        discrepancies: { select: { description: true, evidences: { select: { photo: { select: { item_code: true } } } } } },
      },
    });
    if (!row || row.status !== 'VERIFIED' || row.version !== version || !row.verified_at) return;
    const previousIncidents90Days = await this.db.client.incident.count({
      where: { vehicle_id: row.vehicle_id, recorded_at: {
        gte: new Date(row.recorded_at.getTime() - 90 * 86400_000), lt: row.recorded_at,
      } },
    });
    // Ảnh chỉ gắn theo nhóm; mục hư hỏng "NHÓM.MỤC" nằm trong mô tả sai lệch do K05 ghi.
    const groups = new Set(row.discrepancies.flatMap((d) => [
      ...d.evidences.map((e) => e.photo.item_code), ...(/: ([A-Z_]+\.[A-Z_]+)/.exec(d.description)?.slice(1) ?? []),
    ]));
    const findings = await verificationFindings(this.db.client, row.id);
    const names = [row.rental_order?.customer.account.full_name, row.recorded_by?.account.full_name,
      row.reported_by?.account.full_name, row.verified_by?.account.full_name].filter((name): name is string => Boolean(name));
    // V06 lưu UUID do thiết bị gửi, có thể chứa chữ hoa.
    const [suspension] = await this.db.client.$queryRaw<{ id: string }[]>`
      SELECT id FROM audit_event WHERE entity_type = 'Vehicle' AND entity_id = ${row.vehicle_id}
        AND action = 'V06' AND lower(payload->>'incidentId') = ${row.id} LIMIT 1`;
    const input = {
      type: row.incident_type, groups: [...groups].sort(),
      description: redact(row.description, names), findings: redact(findings, names), suspended: Boolean(suspension),
      vehicleType: row.vehicle.model.vehicle_type, energySource: row.vehicle.model.energy_source,
      odometer: row.vehicle.odometer, previousIncidents90Days,
    };
    // Không giữ khóa trong khi chờ LLM. Chỉ ghi nếu vẫn đúng phiên bản đã xác minh.
    const proposal = await this.rp01.evaluate(input, baselineFor(input));
    await this.db.run(async (tx) => {
      await this.db.lock('incident', [incidentId]);
      const current = await tx.incident.findUnique({ where: { id: incidentId } });
      if (!current || current.status !== 'VERIFIED' || current.version !== version) return;
      const saved = await this.rp01.save(tx, incidentId, input, proposal);
      const updated = await tx.incident.update({ where: { id: incidentId }, data: { status: 'PROPOSAL', version: { increment: 1 } } });
      await this.audit.record({
        action: 'PROPOSE', entityType: 'Incident', entityId: incidentId, actorId: null,
        branchId: current.branch_id, entityVersion: updated.version, fromState: current.status, toState: updated.status,
        payload: { transition: 'I03', proposalId: saved.id, source: saved.result_source },
      });
    });
  }
}
