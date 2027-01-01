import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { formatDateTime, formatMoney, incidentDescription, incidentTypeLabel, priorityPresentation, severityPresentation, statusPresentation } from '@vehicleops/domain';
import { internalApi } from '@vehicleops/internal-auth';
import { AiPanel, Banner, BottomActionBar, Button, Checkbox, Drawer, Select, SkeletonList, StatusBadge, TextArea, TextInput } from '@vehicleops/ui';
import { ErrorBanner, fieldErrorsOf } from '../ErrorBanner';
import { useOnlineNow } from '../lib';
import { FilePhotos } from '../FilePhotos';
import type { Incident, Proposal, ProposalTier } from '../types';

const SEVERITIES = ['LOW', 'MEDIUM', 'HIGH', 'VERY_HIGH'] as const;
const PRIORITIES = ['MOST_URGENT', 'URGENT', 'NOT_URGENT', 'NOT_NEEDED'] as const;

function Levels({ severity, priority }: { severity: string; priority: string }) {
  const s = severityPresentation(severity);
  const p = priorityPresentation(priority);
  return (
    <dl className="kv kv--facts">
      <div><dt>Mức độ nghiêm trọng</dt><dd><StatusBadge tone={s.tone} label={s.label} strong={s.strong} /></dd></div>
      <div><dt>Mức ưu tiên</dt><dd><StatusBadge tone={p.tone} label={p.label} strong={p.strong} /></dd></div>
    </dl>
  );
}

function Tier({ tier }: { tier: ProposalTier }) {
  return (
    <>
      <Levels severity={tier.severity} priority={tier.priority} />
      <p style={{ margin: 0 }}>{tier.suggestedAction}</p>
      {tier.blocksOperation !== undefined ? <p>{tier.blocksOperation ? 'Chặn khai thác xe' : 'Không chặn khai thác xe'}</p> : null}
      {tier.suggestedDeductionAmount != null ? <p className="text-small">Khấu trừ đề xuất: {formatMoney(tier.suggestedDeductionAmount)}</p> : null}
    </>
  );
}

function IncidentContext({ incident: i }: { incident: Incident }) {
  const st = statusPresentation('Incident', i.status);
  return (
    <section className="card stack" aria-label="Ngữ cảnh sự cố">
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <h2 className="text-h2" style={{ margin: 0 }}>Sự cố {i.id}</h2>
        <StatusBadge tone={st.tone} label={st.label} />
      </div>
      <dl className="kv kv--facts">
        <div><dt>Loại</dt><dd>{i.typeLabel ?? incidentTypeLabel(i.type)}</dd></div>
        <div><dt>Xe</dt><dd>{i.vehiclePlate ?? i.vehicleId ?? 'Chưa gắn xe'}</dd></div>
        {i.customerName ? <><div><dt>Khách</dt><dd>{i.customerName}</dd></div></> : null}
        {i.returnedByName ? <><div><dt>Người trả xe</dt><dd>{i.returnedByName}</dd></div></> : null}
        {i.receivedByName ? <><div><dt>Nhân viên nhận xe lại</dt><dd>{i.receivedByName}</dd></div></> : null}
        {i.rentalOrderId ? <><div><dt>Đơn thuê</dt><dd>{i.rentalOrderId}</dd></div></> : null}
        <div><dt>Người ghi nhận</dt><dd>{i.recordedByName ?? i.reportedByName ?? (i.source === 'SYSTEM' ? 'Hệ thống' : 'Chưa có tên')}{i.source === 'CUSTOMER' ? ' (khách gửi)' : ''}</dd></div>
        {i.verifiedByName ? <><div><dt>Người xác minh</dt><dd>{i.verifiedByName}</dd></div></> : null}
        <div><dt>Ghi nhận lúc</dt><dd>{formatDateTime(i.createdAt)}</dd></div>
        <div><dt>Mô tả</dt><dd>{incidentDescription(i.description)}</dd></div>
        {i.verification?.findings ? <><div><dt>Kết quả xác minh</dt><dd>{i.verification.findings}</dd></div></> : null}
        <div><dt>Ảnh bằng chứng</dt><dd>{i.photoFileIds.length} ảnh</dd></div>
      </dl>
      {i.photoFileIds.length > 0 ? <FilePhotos key={i.id} fileIds={i.photoFileIds} label="Ảnh bằng chứng" /> : null}
    </section>
  );
}

const decisionLabels = { APPROVE: 'Phê duyệt', ADJUST: 'Điều chỉnh', REJECT: 'Từ chối đề xuất' };

function DecisionDetails({ decision: d }: { decision: NonNullable<Incident['decision']> }) {
  return (
    <section className="card stack" aria-label="Quyết định xử lý">
      <h3 className="text-title" style={{ margin: 0 }}>Quyết định xử lý</h3>
      <Levels severity={d.severity} priority={d.priority} />
      <dl className="kv kv--facts">
        {d.decision ? <><div><dt>Quyết định</dt><dd>{decisionLabels[d.decision]}</dd></div></> : null}
        <div><dt>Hướng xử lý</dt><dd>{d.action}</dd></div>
        {d.blocksOperation !== undefined ? <><div><dt>Khai thác xe</dt><dd>{d.blocksOperation ? 'Chặn khai thác xe' : 'Không chặn khai thác xe'}</dd></div></> : null}
        {d.unrecoverable ? <><div><dt>Kết luận</dt><dd>Xe mất không thu hồi được, đã kết thúc lượt thuê</dd></div></> : null}
        <div><dt>Khấu trừ</dt><dd>{formatMoney(d.deductionAmount)}</dd></div>
        {d.reason ? <><div><dt>Lý do</dt><dd>{d.reason}</dd></div></> : null}
        {d.decidedByName ? <><div><dt>Người quyết định</dt><dd>{d.decidedByName}</dd></div></> : null}
        <div><dt>Thời điểm quyết định</dt><dd>{formatDateTime(d.decidedAt)}</dd></div>
      </dl>
    </section>
  );
}

export function ProposalPage() {
  const { id = '' } = useParams();
  return <><Link className="link" to="/su-co/danh-sach">← Danh sách sự cố</Link><ProposalPane key={id} incidentId={id} nextTo="/su-co/danh-sach" /></>;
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
  const [message, setMessage] = useState<string | null>(null);
  const [lost, setLost] = useState(false);
  const [form, setForm] = useState({ severity: '', priority: '', action: '', blocksOperation: false, deduction: '', reason: '' });

  const incident = useQuery({
    queryKey: ['incidents', incidentId],
    refetchInterval: (q) => q.state.data?.incident.status === 'VERIFIED' ? 2000 : false,
    queryFn: async () => {
      const r = await internalApi.get<Incident>(`/incidents/${incidentId}`);
      return { incident: r.data, etag: r.etag };
    },
  });
  const proposal = useQuery({
    queryKey: ['incidents', incidentId, 'proposal'],
    enabled: incident.data?.incident.status === 'PROPOSAL',
    queryFn: async () => (await internalApi.get<Proposal>(`/incidents/${incidentId}/proposal`)).data,
  });

  const decide = useMutation({
    mutationFn: (body: Record<string, unknown>) => internalApi.post<Incident>(`/incidents/${incidentId}/decision`, { ...(incident.data?.etag && { ifMatch: incident.data.etag }), body }),
    onSuccess: (result) => {
      queryClient.setQueryData(['incidents', incidentId], { incident: result.data, etag: result.etag });
      void queryClient.invalidateQueries({ queryKey: ['incidents', 'admin-list'] });
      if (result.data.decision?.unrecoverable) {
        for (const key of ['vehicles', 'rental-orders', 'deposits']) void queryClient.invalidateQueries({ queryKey: [key] });
      }
      setMode(null);
    },
  });

  if (decide.isSuccess) {
    const decision = decide.data.data.decision;
    return (
      <div className="inbox__detail">
        <Banner tone="good" action={<Button kind="secondary" onClick={() => void queryClient.invalidateQueries({ queryKey: ['decision-inbox'] }).then(() => navigate(nextTo))}>Tiếp tục</Button>}>
          {decide.variables.decision === 'APPROVE' ? 'Đã phê duyệt phương án.' : 'Đã lưu quyết định.'}
        </Banner>
        {decision ? <DecisionDetails decision={decision} /> : null}
      </div>
    );
  }
  if (incident.isPending) return <SkeletonList rows={4} />;
  if (incident.isError) return <ErrorBanner error={incident.error} onRetry={() => void incident.refetch()} />;
  const i = incident.data.incident;
  if (i.status !== 'PROPOSAL') {
    return (
      <div className="inbox__detail">
        <IncidentContext incident={i} />
        {i.decision ? <DecisionDetails decision={i.decision} /> : i.status === 'VERIFIED' ? (
          <Banner tone="waiting">Đang chờ đề xuất xử lý.</Banner>
        ) : i.status === 'RECORDED' ? (
          <Banner tone="waiting">Đang chờ xác minh sự cố.</Banner>
        ) : <Banner tone="info">Sự cố không còn chờ xét duyệt.</Banner>}
      </div>
    );
  }
  if (proposal.isPending) return <SkeletonList rows={4} />;
  if (proposal.isError) return <ErrorBanner error={proposal.error} onRetry={() => void proposal.refetch()} />;
  const p = proposal.data;
  // Quyền do máy chủ quyết định (allowedActions, blockedActions), giao diện không tự suy.
  const own = i.blockedActions?.includes('CONFLICT_OF_DUTY') ?? false;
  const allowed = i.allowedActions?.includes('decision') ?? false;
  const baseMessage = `Sự cố đã được xử lý${p.suggestedDeductionAmount ? `, khoản khấu trừ ${p.suggestedDeductionAmount.toLocaleString('vi-VN')} đ` : ''}.`;
  const customerMessage = message ?? baseMessage;
  const errors = fieldErrorsOf(decide.error);
  const canDecide = allowed && !own && online && !decide.isPending;

  const approve = () => {
    if (canDecide && (!i.rentalOrderId || customerMessage.trim())) {
      decide.mutate({ decision: 'APPROVE', ...(i.rentalOrderId && { customerMessage: customerMessage.trim() }) });
    }
  };
  const open = (m: Mode) => {
    setLost(false);
    setForm({ severity: p.severity, priority: p.priority, action: p.suggestedAction, blocksOperation: p.blocksOperation ?? false, deduction: String(p.suggestedDeductionAmount ?? ''), reason: '' });
    decide.reset();
    setMode(m);
  };
  const adjustBody = () => ({
    decision: mode, severity: form.severity, priority: form.priority, action: form.action.trim(),
    ...(lost && { unrecoverable: true }), blocksOperation: lost || form.blocksOperation, deductionAmount: Number(form.deduction === '' ? 0 : form.deduction), reason: form.reason.trim(), ...(i.rentalOrderId && { customerMessage: customerMessage.trim() }),
  });
  const formValid = canDecide && (!i.rentalOrderId || !!customerMessage.trim()) && Number(form.deduction) <= 200_000_000 && form.reason.trim().length >= 3 && form.action.trim() !== '' && /^\d*$/.test(form.deduction);

  return (
    <div className="inbox__detail">
      <IncidentContext incident={i} />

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

      {i.rentalOrderId ? <section className="card stack" aria-label="Thông báo gửi khách">
        <h3 className="text-title" style={{ margin: 0 }}>Thông báo gửi khách</h3>
        <TextArea maxLength={1000} label={`Nội dung gửi ${i.customerName ?? 'khách'}`} value={customerMessage} onChange={(e) => setMessage(e.target.value)} hint="Sửa được trước khi quyết định; gửi khi quyết định được lưu." />
      </section> : null}

      <ErrorBanner error={mode ? null : decide.error} onReload={() => void incident.refetch()} onRetry={approve} />

      {p.suggestedDeductionAmount == null ? <p className="text-muted">Phê duyệt giữ nguyên phương án và không khấu trừ cọc. Chọn Điều chỉnh để nhập khoản khấu trừ.</p> : null}
      <BottomActionBar note={online ? undefined : 'Cần kết nối mạng'}>
        <Button kind="danger" disabled={!canDecide} onClick={() => open('REJECT')}>Từ chối đề xuất</Button>
        <Button kind="secondary" disabled={!canDecide} onClick={() => open('ADJUST')}>Điều chỉnh</Button>
        <Button size="lg" disabled={!canDecide || (!!i.rentalOrderId && customerMessage.trim() === '')} loading={decide.isPending && !mode} loadingLabel="Đang lưu..."
          onClick={approve}>Phê duyệt</Button>
      </BottomActionBar>

      {mode ? (
        <Drawer title={mode === 'ADJUST' ? 'Điều chỉnh phương án' : 'Từ chối đề xuất'} onClose={() => !decide.isPending && setMode(null)}
          footer={
            <>
              <Button kind="secondary" disabled={decide.isPending} onClick={() => setMode(null)}>Quay lại</Button>
              <Button kind={lost || mode === 'REJECT' ? 'danger' : 'primary'} disabled={!formValid} loading={decide.isPending} loadingLabel="Đang lưu..." onClick={() => decide.mutate(adjustBody())}>
                {lost ? 'Chốt mất xe và quyết toán' : mode === 'ADJUST' ? 'Lưu điều chỉnh' : 'Từ chối đề xuất'}
              </Button>
            </>
          }>
          <Select label="Mức độ nghiêm trọng" value={form.severity} onChange={(e) => setForm({ ...form, severity: e.target.value })} error={errors.severity}>
            {SEVERITIES.map((v) => <option key={v} value={v}>{severityPresentation(v).label}</option>)}
          </Select>
          <Select label="Mức ưu tiên" value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })} error={errors.priority}>
            {PRIORITIES.map((v) => <option key={v} value={v}>{priorityPresentation(v).label}</option>)}
          </Select>
          {mode === 'ADJUST' && i.type === 'VEHICLE_LOST' && i.rentalOrderId ? <>
            <Checkbox label="Xác nhận xe mất không thu hồi được" checked={lost} onChange={(e) => setLost(e.target.checked)} />
            {lost ? <Banner tone="warning">Kết thúc lượt thuê ngay, không lập biên bản nhận lại. Phí trễ và bồi thường được trừ vào cọc, phần thiếu ghi công nợ. Xe chỉ còn có thể thanh lý.</Banner> : null}
          </> : null}
          <Checkbox label="Chặn khai thác xe" disabled={lost} checked={lost || form.blocksOperation} onChange={(e) => setForm({ ...form, blocksOperation: e.target.checked })} />
          <TextArea maxLength={500} label="Hướng xử lý" required value={form.action} onChange={(e) => setForm({ ...form, action: e.target.value })} error={errors.action} />
          <TextInput disabled={!i.rentalOrderId} hint={i.rentalOrderId ? "Để trống nếu không khấu trừ." : "Sự cố không gắn với đơn thuê."} label="Khoản khấu trừ (đ)" inputMode="numeric" value={form.deduction} onChange={(e) => setForm({ ...form, deduction: e.target.value.trim() })}
            error={errors.deductionAmount ?? (/^\d*$/.test(form.deduction) && Number(form.deduction) <= 200_000_000 ? undefined : 'Nhập số tiền hợp lệ.')} />
          <TextArea maxLength={1000} label={mode === 'ADJUST' ? 'Lý do điều chỉnh' : 'Lý do từ chối đề xuất'} required value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })}
            hint="Bắt buộc, ít nhất 3 ký tự" error={errors.reason} />
          <ErrorBanner error={decide.error} onReload={() => void incident.refetch()} />
        </Drawer>
      ) : null}
    </div>
  );
}
