import { Injectable } from '@nestjs/common';
import type { RentalOrder } from '@prisma/client';
import { type AccessScope, canAccessBranch } from '../../platform/access/scope';
import { Clock } from '../../platform/clock';
import { Database, type Tx } from '../../platform/database';
import { etagOf } from '../../platform/occ';
import { type Page } from '../../platform/pagination';
import { problems, type ProblemDetail } from '../../platform/problem';
import { isVnDate, parseInstant, vnDateOf } from '../../platform/vn-date';
import { FilesService } from '../files/files.service';
import { rentalFeeDue } from '../finance/rental-fee';
import { CustomerAccountsService, type CustomerRecord } from '../identity/customer-accounts.service';
import { isValidDocNumber, normalizeDocNumber } from '../identity/identity-doc';
import { ParametersService } from '../policy/parameters.service';
import { type CreateCustomerDto, type CustomerQuery, type CustomerView, type HandoverReadinessView, type IdentityDocumentDto, type IdentityDocumentView, UNLIMITED_CLASSES } from './renter.dto';
import { minimumAge, oldEnough } from './renter-rules';
import { RiskService } from './risk.service';

export const PASSED_VERIFICATION = 'PASSED';
const dateOnly = (date: string): Date => new Date(`${date}T00:00:00Z`);

@Injectable()
export class RenterService {
  constructor(
    private readonly db: Database,
    private readonly clock: Clock,
    private readonly files: FilesService,
    private readonly customers: CustomerAccountsService,
    private readonly risk: RiskService,
    private readonly parameters: ParametersService,
  ) {}

  private basic(c: CustomerRecord): CustomerView {
    return { id: c.id, fullName: c.fullName, phone: c.phone, email: c.email };
  }

  async search(scope: AccessScope, query: CustomerQuery): Promise<Page<CustomerView>> {
    if (scope.activeRole === 'IT_ADMIN') {
      const found = await this.customers.list(query);
      return {
        meta: found.meta,
        items: found.items.map((c) => ({ ...this.basic(c), status: c.status, version: c.version, etag: etagOf(c.version), createdAt: c.createdAt.toISOString(), lastLoginAt: c.lastLoginAt?.toISOString() ?? null })),
      };
    }
    const found = await this.customers.findAtCounter({ phone: query.phone, docNumber: query.docNumber && normalizeDocNumber(query.docNumber) });
    const threshold = await this.parameters.current('THETA');
    const items = await Promise.all(found.map(async (c) => {
      const score = await this.risk.score(c.id);
      return { ...this.basic(c), ...(score !== null && { riskAssessment: { score, threshold } }) };
    }));
    return { items, meta: { total: items.length, page: 1, pageSize: 10 } };
  }

  async create(dto: CreateCustomerDto): Promise<CustomerView> {
    return this.basic(await this.customers.create(dto));
  }

  private validate(dto: IdentityDocumentDto): { docNumber: string; expiryDate: Date | null } {
    const errors: ProblemDetail[] = [];
    const docNumber = normalizeDocNumber(dto.docNumber);
    if (!isValidDocNumber(docNumber)) errors.push({ field: 'docNumber', code: 'INVALID_FORMAT' });
    const license = dto.type === 'GPLX';
    if (license && !dto.licenseClass) errors.push({ field: 'licenseClass', code: 'REQUIRED' });
    const expiresAt = dto.expiresAt ? parseInstant(dto.expiresAt) : null;
    if (dto.expiresAt && !expiresAt) errors.push({ field: 'expiresAt', code: 'INVALID_DATE' });
    if (license && !dto.expiresAt && !UNLIMITED_CLASSES.includes(dto.licenseClass ?? '')) errors.push({ field: 'expiresAt', code: 'REQUIRED' });
    if (dto.dateOfBirth && (!isVnDate(dto.dateOfBirth) || dto.dateOfBirth > vnDateOf(this.clock.now()))) errors.push({ field: 'dateOfBirth', code: 'INVALID_DATE' });
    if (dto.rentalOrderId && dto.identityMatch !== true) errors.push({ field: 'identityMatch', code: 'REQUIRED' });
    if (errors.length > 0) throw problems.validation(errors);
    return { docNumber, expiryDate: expiresAt && dateOnly(vnDateOf(expiresAt)) };
  }

  private async orderFor(scope: AccessScope, customerId: string, orderId: string): Promise<RentalOrder> {
    const order = await this.db.client.rentalOrder.findUnique({ where: { id: orderId } });
    if (!order || order.customer_id !== customerId) throw problems.validation([{ field: 'rentalOrderId', code: 'UNKNOWN' }]);
    if (!canAccessBranch(scope, order.pickup_branch_id)) throw problems.forbidden('Đơn thuộc chi nhánh khác');
    if (order.status !== 'CONFIRMED') throw problems.conflict('INVALID_TRANSITION', 'Chỉ ghi giấy tờ cho đơn chờ giao xe');
    return order;
  }

  async addDocument(scope: AccessScope, customerId: string, dto: IdentityDocumentDto): Promise<IdentityDocumentView> {
    if (!(await this.db.client.customerAccount.findUnique({ where: { account_id: customerId }, select: { account_id: true } }))) throw problems.notFound('Không có hồ sơ khách');
    const { docNumber, expiryDate } = this.validate(dto);
    if (dto.rentalOrderId) await this.orderFor(scope, customerId, dto.rentalOrderId);
    const front = await this.files.attach(scope, 'IDENTITY_DOCUMENT', [dto.frontFileId], 'frontFileId');
    const back = dto.backFileId ? await this.files.attach(scope, 'IDENTITY_DOCUMENT', [dto.backFileId], 'backFileId') : [];
    const objectKeys = [...front, ...back];
    await this.files.verifyUploaded(objectKeys);

    return this.db.run(async (tx) => {
      if (dto.rentalOrderId) await this.db.lock('rental_order', [dto.rentalOrderId]);
      const order = dto.rentalOrderId ? await this.orderFor(scope, customerId, dto.rentalOrderId) : null;
      if (dto.dateOfBirth) await this.customers.fillBirthDate(tx, customerId, dto.dateOfBirth);
      await this.files.lockDocumentFiles(tx, objectKeys);
      // Lược đồ giữ một tệp mỗi dòng giấy tờ nên mặt sau là một dòng riêng cùng số.
      const rows: { id: string; docNumberMasked: string }[] = [];
      for (const objectKey of objectKeys) {
        rows.push(await this.customers.addDocument(tx, {
          customerId, capturedBy: scope.accountId, type: dto.type, docNumber, licenseClass: dto.type === 'GPLX' ? dto.licenseClass! : null, expiryDate, objectKey, capturedAt: this.clock.now(),
        }));
      }
      const checked = order ? await this.verify(tx, scope, order, dto, expiryDate, rows.map((r) => r.id)) : { ageOk: null, licenseOk: null, documentsVerified: false };
      return { ...rows[0]!, type: dto.type, expiresAt: expiryDate?.toISOString().slice(0, 10) ?? null, rentalOrderId: order?.id ?? null, ...checked };
    });
  }

  // Máy chủ tính đủ tuổi và đúng hạng (D-40); NVVH chỉ xác nhận khớp người. Ném 422 thì cả lệnh được hoàn tác.
  private async verify(tx: Tx, scope: AccessScope, order: RentalOrder, dto: IdentityDocumentDto, expiryDate: Date | null, documentIds: string[]) {
    await tx.rentalOrderDocument.createMany({ data: documentIds.map((identity_document_id) => ({ rental_order_id: order.id, identity_document_id })) });
    const [rule] = await tx.$queryRaw<{ required: string }[]>`SELECT required_license_class AS required FROM v_vehicle_model_license WHERE model_id = ${order.model_id}::uuid`;
    const required = rule!.required;
    const pickupDate = vnDateOf(order.pickup_at);
    const { date_of_birth } = await tx.account.findUniqueOrThrow({ where: { id: order.customer_id }, select: { date_of_birth: true } });
    if (!date_of_birth) throw problems.validation([{ field: 'dateOfBirth', code: 'REQUIRED' }]);
    if (!oldEnough(date_of_birth.toISOString().slice(0, 10), pickupDate, minimumAge(required))) {
      throw problems.guardFailed('Người thuê chưa đủ tuổi (BR-L03)', [{ code: 'UNDERAGE', target: 'dateOfBirth' }]);
    }
    if (dto.type === 'GPLX' && required !== 'NONE') {
      if (expiryDate && expiryDate < dateOnly(pickupDate)) throw problems.guardFailed('GPLX hết hạn trước giờ nhận', [{ code: 'LICENSE_EXPIRED', target: 'expiresAt' }]);
      const [covers] = await tx.$queryRaw<{ ok: boolean }[]>`SELECT fn_license_covers(${dto.licenseClass!}, ${required}) AS ok`;
      if (!covers!.ok) throw problems.guardFailed('Hạng GPLX không lái được xe thuê (BR-L02)', [{ code: 'LICENSE_CLASS_INSUFFICIENT', target: 'licenseClass' }]);
    }
    // Chỉ xét giấy tờ chụp cho đơn này.
    const usable = await tx.$queryRaw<{ id: string; doc_type: string }[]>`
      SELECT d.id, d.doc_type FROM rental_order_document l JOIN identity_document d ON d.id = l.identity_document_id
       WHERE l.rental_order_id = ${order.id}::uuid
         AND (d.doc_type = 'CCCD' OR (d.doc_type = 'GPLX' AND fn_license_covers(d.license_class, ${required}) AND (d.expiry_date IS NULL OR d.expiry_date >= ${pickupDate}::date)))`;
    const licenseOk = required === 'NONE' || usable.some((d) => d.doc_type === 'GPLX');
    const documentsVerified = licenseOk && usable.some((d) => d.doc_type === 'CCCD');
    if (documentsVerified && !(await tx.renterVerification.count({ where: { rental_order_id: order.id, result: PASSED_VERIFICATION } }))) {
      await tx.renterVerification.create({
        data: {
          rental_order_id: order.id, verified_by_staff_id: scope.accountId, identity_match: true, age_ok: true, license_class_checked: true, result: PASSED_VERIFICATION, verified_at: this.clock.now(),
          documents: { create: usable.map((d) => ({ identity_document_id: d.id })) },
        },
      });
    }
    return { ageOk: true, licenseOk, documentsVerified };
  }

  async readiness(scope: AccessScope, orderId: string): Promise<HandoverReadinessView> {
    const order = await this.db.client.rentalOrder.findUnique({
      where: { id: orderId },
      select: {
        pickup_branch_id: true,
        status: true,
        actual_pickup_at: true,
        price_snapshot: true,
        order_charges: true,
        contract: { select: { confirmed_at: true } },
        deposit: { select: { status: true } },
        renter_verifications: { where: { result: PASSED_VERIFICATION }, select: { id: true }, take: 1 },
        inspections: { where: { inspection_type: 'PICKUP', status: 'RECORDED' }, select: { id: true }, take: 1 },
      },
    });
    if (!order) throw problems.notFound('Không có đơn');
    if (!canAccessBranch(scope, order.pickup_branch_id)) throw problems.forbidden('Đơn thuộc chi nhánh khác');
    const conditions = [
      { code: 'RENTER_DOCUMENTS_VALID', ok: order.renter_verifications.length > 0 },
      { code: 'CONTRACT_ACCEPTED', ok: Boolean(order.contract?.confirmed_at) },
      { code: 'DEPOSIT_HELD', ok: order.deposit?.status === 'HELD' },
      { code: 'INSPECTION_RECORDED', ok: order.inspections.length > 0 },
      { code: 'RENTAL_FEE_PAID', ok: rentalFeeDue(order) === 0 },
    ];
    return { orderId, ready: conditions.every((c) => c.ok), conditions };
  }
}
