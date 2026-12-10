import { useState } from 'react';
import { useNavigate } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { formatDateTime, formatMoney, incidentTypeLabel, priorityPresentation, severityPresentation, statusPresentation } from '@vehicleops/domain';
import { internalApi } from '@vehicleops/internal-auth';
import { AiPanel, Banner, BottomActionBar, Button, Drawer, Select, SkeletonList, StatusBadge, TextArea, TextInput } from '@vehicleops/ui';
import { ErrorBanner, fieldErrorsOf } from '../ErrorBanner';
import { useOnlineNow } from '../lib';
import { useDecider } from './DecisionPanes';
import type { Incident, Proposal, ProposalTier } from '../types';

const SEVERITIES = ['LOW', 'MEDIUM', 'HIGH', 'VERY_HIGH'] as const;
const PRIORITIES = ['MOST_URGENT', 'URGENT', 'NOT_URGENT', 'NOT_NEEDED'] as const;

function Levels({ severity, priority }: { severity: string; priority: string }) {
  const s = severityPresentation(severity);
  const p = priorityPresentation(priority);
  return (
    <dl className="kv">
      <dt>Mức độ nghiêm trọng</dt><dd><StatusBadge tone={s.tone} label={s.label} strong={s.strong} /></dd>
      <dt>Mức ưu tiên</dt><dd><StatusBadge tone={p.tone} label={p.label} strong={p.strong} /></dd>
    </dl>
  );
}

function Tier({ tier }: { tier: ProposalTier }) {
  return (
    <>
      <Levels severity={tier.severity} priority={tier.priority} />
      <p style={{ margin: 0 }}>{tier.suggestedAction}</p>
      <p className="text-small" style={{ margin: 0 }}>Khấu trừ đề xuất: {formatMoney(tier.suggestedDeductionAmount)}</p>
    </>
  );
}

type Mode = 'ADJUST' | 'REJECT';

/**
 * QT-06 Xét duyệt đề xuất xử lý sự cố. Ba quyết định: phê duyệt, điều chỉnh, từ chối đề xuất (vẫn là một quyết định,
 * ROM tự xác định phương án). Người ghi nhận hoặc xác minh sự cố không được duyệt (QT-06d). Nội dung thông báo khách sửa được.
 */
export function ProposalPane({ incidentId, nextTo }: { incidentId: string; nextTo: string }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const online = useOnlineNow();
  const [mode, setMode] = useState<Mode | null>(null);
  const [done, setDone] = useState(false);
  const decider = useDecider();
  const [message, setMessage] = useState<string | null>(null);
  const [form, setForm] = useState({ severity: '', priority: '', action: '', deduction: '', reason: '' });

  const incident = useQuery({
    queryKey: ['incidents', incidentId],
    queryFn: async () => {
      const r = await internalApi.get<Incident>(`/incidents/${incidentId}`);
      return { incident: r.data, etag: r.etag };
    },
  });
  const proposal = useQuery({
    queryKey: ['incidents', incidentId, 'proposal'],
    queryFn: async () => (await internalApi.get<Proposal>(`/incidents/${incidentId}/proposal`)).data,
  });

  const decide = useMutation({
    mutationFn: (body: Record<string, unknown>) => internalApi.post(`/incidents/${incidentId}/decision`, { ...(incident.data?.etag && { ifMatch: incident.data.etag }), body }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['incidents'] });
      setMode(null);
      setDone(true);
    },
  });

  if (incident.isPending || proposal.isPending) return <SkeletonList rows={4} />;
  if (incident.isError || proposal.isError) {
    const error = incident.error ?? proposal.error;
    return <ErrorBanner error={error} onRetry={() => { void incident.refetch(); void proposal.refetch(); }} />;
  }
  const i = incident.data.incident;
  const p = proposal.data;
  // Quyền do máy chủ quyết định (allowedActions, blockedActions), giao diện không tự suy.
  const own = i.blockedActions?.includes('CONFLICT_OF_DUTY') ?? false;
  const allowed = i.allowedActions?.includes('decision') ?? false;
  const baseMessage = `Sự cố đã được xử lý${p.suggestedDeductionAmount ? `, khoản khấu trừ ${p.suggestedDeductionAmount.toLocaleString('vi-VN')} đ` : ''}.`;
  const customerMessage = message ?? baseMessage;
  const errors = fieldErrorsOf(decide.error);
  const st = statusPresentation('Incident', i.status);
  const canDecide = allowed && !own && online && !done;

  const open = (m: Mode) => {
    setForm({ severity: p.severity, priority: p.priority, action: p.suggestedAction, deduction: String(p.suggestedDeductionAmount), reason: '' });
    decide.reset();
    setMode(m);
  };
  const adjustBody = () => ({
    decision: mode, severity: form.severity, priority: form.priority, action: form.action.trim(),
    deductionAmount: Number(form.deduction === '' ? 0 : form.deduction), reason: form.reason.trim(), customerMessage: customerMessage.trim(),
  });
  const formValid = form.reason.trim().length >= 3 && form.action.trim() !== '' && /^\d*$/.test(form.deduction);

  return (
    <div className="inbox__detail">
      <section className="card stack" aria-label="Ngữ cảnh sự cố">
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <h2 className="text-h2" style={{ margin: 0 }}>Sự cố {i.id}</h2>
          <StatusBadge tone={st.tone} label={st.label} />
        </div>
        <dl className="kv">
          <dt>Loại</dt><dd>{i.typeLabel ?? incidentTypeLabel(i.type)}</dd>
          <dt>Xe</dt><dd>{i.vehiclePlate ?? i.vehicleId ?? 'Chưa gắn xe'}</dd>
          {i.customerName ? <><dt>Khách</dt><dd>{i.customerName}</dd></> : null}
          {i.returnedByName ? <><dt>Nhân viên nhận xe lại</dt><dd>{i.returnedByName}</dd></> : null}
          {i.rentalOrderId ? <><dt>Đơn thuê</dt><dd>{i.rentalOrderId}</dd></> : null}
          <dt>Người ghi nhận</dt><dd>{i.reportedByName ?? i.reportedBy}{i.source === 'CUSTOMER' ? ' (khách gửi)' : ''}</dd>
          {i.verification ? <><dt>Người xác minh</dt><dd>{i.verifiedByName ?? i.verification.by}</dd></> : null}
          <dt>Ghi nhận lúc</dt><dd>{formatDateTime(i.createdAt)}</dd>
          <dt>Mô tả</dt><dd>{i.description}</dd>
          {i.verification ? <><dt>Kết quả xác minh</dt><dd>{i.verification.findings}</dd></> : null}
          <dt>Ảnh bằng chứng</dt><dd>{i.photoFileIds.length} ảnh</dd>
        </dl>
      </section>

      {!p.ai ? <Banner tone="info">Chưa có đề xuất, đang hiển thị mức nền theo luật.</Banner> : null}
      {own ? <Banner tone="waiting">Bạn là người ghi nhận hoặc xác minh sự cố này nên không tự duyệt được. Hãy chuyển cho quản lý khác.</Banner> : null}

      <h3 className="text-title" style={{ margin: 0 }}>Mức độ phương án sự cố</h3>
      <div className={p.ai ? 'cols2' : undefined}>
        <section className="card stack" aria-label="Mức nền theo luật">
          <h4 className="text-title" style={{ margin: 0 }}>Mức nền theo luật</h4>
          <Tier tier={p.baseline} />
        </section>
        {p.ai ? (
          <AiPanel>
            <Tier tier={p.ai} />
            {p.ai.rationale ? <p className="text-small" style={{ margin: 0 }}>{p.ai.rationale}</p> : null}
          </AiPanel>
        ) : null}
      </div>

      <section className="card stack" aria-label="Thông báo gửi khách">
        <h3 className="text-title" style={{ margin: 0 }}>Thông báo gửi khách</h3>
        <TextArea label={`Nội dung gửi ${i.customerName ?? 'khách'}`} value={customerMessage} onChange={(e) => setMessage(e.target.value)} hint="Sửa được trước khi quyết định; gửi khi quyết định được lưu." />
      </section>

      {done ? (
        <Banner tone="good" action={<Button kind="secondary" onClick={() => void queryClient.invalidateQueries({ queryKey: ['decision-inbox'] }).then(() => navigate(nextTo))}>Tiếp tục</Button>}>
          Đã phê duyệt phương án. Khách nhận thông báo kết quả và nhân viên được giao thực hiện.<br />{decider(incident.data.incident.decision?.decidedByName, incident.data.incident.decision?.decidedAt)}
        </Banner>
      ) : null}
      <ErrorBanner error={mode ? null : decide.error} onReload={() => void incident.refetch()} onRetry={() => decide.mutate({ decision: 'APPROVE', customerMessage: customerMessage.trim() })} />

      <BottomActionBar note={online ? undefined : 'Cần kết nối mạng'}>
        <Button kind="danger" disabled={!canDecide} onClick={() => open('REJECT')}>Từ chối đề xuất</Button>
        <Button kind="secondary" disabled={!canDecide} onClick={() => open('ADJUST')}>Điều chỉnh</Button>
        <Button size="lg" disabled={!canDecide || customerMessage.trim() === ''} loading={decide.isPending && !mode} loadingLabel="Đang lưu..."
          onClick={() => decide.mutate({ decision: 'APPROVE', customerMessage: customerMessage.trim() })}>Phê duyệt</Button>
      </BottomActionBar>

      {mode ? (
        <Drawer title={mode === 'ADJUST' ? 'Điều chỉnh phương án' : 'Từ chối đề xuất'} onClose={() => !decide.isPending && setMode(null)}
          footer={
            <>
              <Button kind="secondary" disabled={decide.isPending} onClick={() => setMode(null)}>Quay lại</Button>
              <Button kind={mode === 'REJECT' ? 'danger' : 'primary'} disabled={!formValid} loading={decide.isPending} loadingLabel="Đang lưu..." onClick={() => decide.mutate(adjustBody())}>
                {mode === 'ADJUST' ? 'Lưu điều chỉnh' : 'Từ chối đề xuất'}
              </Button>
            </>
          }>
          <Select label="Mức độ nghiêm trọng" value={form.severity} onChange={(e) => setForm({ ...form, severity: e.target.value })} error={errors.severity}>
            {SEVERITIES.map((v) => <option key={v} value={v}>{severityPresentation(v).label}</option>)}
          </Select>
          <Select label="Mức ưu tiên" value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })} error={errors.priority}>
            {PRIORITIES.map((v) => <option key={v} value={v}>{priorityPresentation(v).label}</option>)}
          </Select>
          <TextArea label="Hướng xử lý" required value={form.action} onChange={(e) => setForm({ ...form, action: e.target.value })} error={errors.action} />
          <TextInput label="Khoản khấu trừ (đ)" inputMode="numeric" value={form.deduction} onChange={(e) => setForm({ ...form, deduction: e.target.value.trim() })}
            error={errors.deductionAmount ?? (/^\d*$/.test(form.deduction) ? undefined : 'Nhập số tiền hợp lệ.')} />
          <TextArea label={mode === 'ADJUST' ? 'Lý do điều chỉnh' : 'Lý do từ chối đề xuất'} required value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })}
            hint="Bắt buộc, ít nhất 3 ký tự" error={errors.reason} />
          <ErrorBanner error={decide.error} onReload={() => void incident.refetch()} />
        </Drawer>
      ) : null}
    </div>
  );
}
