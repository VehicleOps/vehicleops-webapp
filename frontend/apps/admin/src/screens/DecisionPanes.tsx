import { useState } from 'react';
import type { ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { activeHoldback, depositPresentation, formatDateTime, formatMoney, guardMessage, incidentTypeLabel, statusPresentation } from '@vehicleops/domain';
import { ApiError } from '@vehicleops/api-client';
import { internalApi, useInternalSession } from '@vehicleops/internal-auth';
import { Banner, BottomActionBar, Button, ConfirmDialog, Select, SkeletonList, StatusBadge, TextArea, TextInput } from '@vehicleops/ui';
import { ErrorBanner, fieldErrorsOf } from '../ErrorBanner';
import { FilePhotos } from '../FilePhotos';
import { useOnlineNow } from '../lib';
import type { DepositDetail, Incident, Inspection, InspectionDiff, ListResponse, MaintenanceOrder, Vehicle } from '../types';

/** Dòng "người, thời điểm quyết định" của màn kết quả (AC-25); thiếu thì dùng tài khoản đang đăng nhập và giờ hiện tại. */
export function useDecider() {
  const { state } = useInternalSession();
  const me = state.status === 'authenticated' ? state.user.displayName : '';
  return (by?: string | null, at?: string | null) => `Người quyết định: ${by ?? me}, lúc ${formatDateTime(at ?? new Date())}.`;
}

export interface PaneProps { nextTo: string }

/** Sau quyết định: hiện banner kết quả (biến thể "đã giải quyết") rồi "Tiếp tục" mới làm mới Hộp thư và sang mục kế. */
function useFinish(nextTo: string | (() => void)) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [state, setState] = useState<{ text: string; by?: string } | null>(null);
  return {
    result: state?.text ?? null,
    by: state?.by,
    setResult: (text: string, by?: string) => setState({ text, ...(by && { by }) }),
    next: async () => {
      await queryClient.invalidateQueries({ queryKey: ['decision-inbox'] });
      if (typeof nextTo === 'string') navigate(nextTo);
      else nextTo();
    },
    invalidate: (...keys: string[]) => Promise.all(keys.map((k) => queryClient.invalidateQueries({ queryKey: [k] }))),
  };
}

function ResultBanner({ text, by, onNext }: { text: string; by?: string; onNext: () => void }) {
  return <Banner tone="good" action={<Button kind="secondary" onClick={onNext}>Tiếp tục</Button>}>{text}{by ? <><br />{by}</> : null}</Banner>;
}

function Head({ title, status, fsm }: { title: string; status?: string; fsm?: 'Incident' | 'MaintenanceOrder' | 'Deposit' | 'Inspection' }) {
  const st = status && fsm ? statusPresentation(fsm, status) : null;
  return (
    <div className="row" style={{ justifyContent: 'space-between' }}>
      <h2 className="text-h2" style={{ margin: 0 }}>{title}</h2>
      {st ? <StatusBadge tone={st.tone} label={st.label} /> : null}
    </div>
  );
}

/** QT-07 Giải quyết khiếu nại: giữ nguyên hoặc điều chỉnh (chỉ được giảm khoản khấu trừ), thông báo khách sửa được. */
export function DisputePane({ incidentId, nextTo }: PaneProps & { incidentId: string }) {
  const f = useFinish(nextTo);
  const decider = useDecider();
  const online = useOnlineNow();
  const [outcome, setOutcome] = useState<'UPHOLD' | 'ADJUST'>('UPHOLD');
  const [amount, setAmount] = useState('');
  const [message, setMessage] = useState('');
  const incident = useQuery({
    queryKey: ['incidents', incidentId],
    queryFn: async () => {
      const r = await internalApi.get<Incident>(`/incidents/${incidentId}`);
      return { incident: r.data, etag: r.etag };
    },
  });
  const resolve = useMutation({
    mutationFn: async () => (await internalApi.post<Incident>(`/incidents/${incidentId}/resolve`, {
      ...(incident.data?.etag && { ifMatch: incident.data.etag }),
      body: { outcome, ...(outcome === 'ADJUST' && { newAmount: Number(amount) }), ...(message.trim() && { customerMessage: message.trim() }) },
    })).data,
    onSuccess: async (inc) => {
      await f.invalidate('incidents');
      const d = inc?.disputes?.[0];
      f.setResult('Đã ghi nhận quyết định. Khách nhận thông báo kết quả khiếu nại.', decider(d?.resolvedByName, d?.resolvedAt));
    },
  });
  if (incident.isPending) return <SkeletonList rows={3} />;
  if (incident.isError) return <ErrorBanner error={incident.error} onRetry={() => void incident.refetch()} />;
  const i = incident.data.incident;
  const dispute = i.disputes?.[0];
  const old = i.decision?.deductionAmount ?? 0;
  const errors = fieldErrorsOf(resolve.error);
  if (resolve.error instanceof ApiError && resolve.error.status === 422) {
    const code = resolve.error.fieldErrors.find((e) => e.target === 'newAmount')?.code;
    if (code) errors.newAmount = guardMessage(code);
  }
  const amountOk = /^\d+$/.test(amount) && Number(amount) <= old;
  const valid = outcome === 'UPHOLD' || amountOk;
  const canAct = (i.allowedActions?.includes('resolve') ?? i.status === 'DISPUTED') && !f.result;

  return (
    <div className="inbox__detail">
      <section className="card stack" aria-label="Kết quả ban đầu">
        <Head title={`Khiếu nại sự cố ${i.id}`} status={i.status} fsm="Incident" />
        <dl className="kv kv--facts">
          <div><dt>Loại</dt><dd>{i.typeLabel ?? incidentTypeLabel(i.type)}</dd></div>
          {i.customerName ? <><div><dt>Khách</dt><dd>{i.customerName}</dd></div></> : null}
          {i.vehiclePlate ? <><div><dt>Xe</dt><dd>{i.vehiclePlate}</dd></div></> : null}
          <div><dt>Kết quả xử lý</dt><dd>{i.decision?.action ?? 'Chưa có'}</dd></div>
          <div><dt>Khoản khấu trừ</dt><dd>{formatMoney(old)}</dd></div>
        </dl>
      </section>
      {dispute ? (
        <section className="card stack" aria-label="Nội dung khiếu nại">
          <h3 className="text-title" style={{ margin: 0 }}>Nội dung khiếu nại</h3>
          <p style={{ margin: 0 }}>{dispute.reason}</p>
          <p className="text-small text-muted" style={{ margin: 0 }}>Gửi lúc {formatDateTime(dispute.createdAt)}</p>
          <FilePhotos fileIds={dispute.photoFileIds} label="Ảnh khiếu nại" />
        </section>
      ) : null}
      {f.result ? <ResultBanner text={f.result} by={f.by} onNext={() => void f.next()} /> : (
        <section className="card stack" aria-label="Quyết định của quản lý">
          <Select label="Quyết định" value={outcome} disabled={resolve.isPending} onChange={(e) => { if (resolve.isError) resolve.reset(); setOutcome(e.target.value as 'UPHOLD' | 'ADJUST'); }} error={errors.outcome}>
            <option value="UPHOLD">Giữ nguyên</option>
            <option value="ADJUST">Điều chỉnh</option>
          </Select>
          {outcome === 'ADJUST' ? (
            <TextInput label="Số tiền khấu trừ mới (đ)" inputMode="numeric" value={amount} disabled={resolve.isPending} onChange={(e) => { if (resolve.isError) resolve.reset(); setAmount(e.target.value.trim()); }}
              hint={`Chỉ được giảm, tối đa ${formatMoney(old)}`}
              error={errors.newAmount ?? (amount !== '' && !amountOk ? 'Nhập số không vượt khoản khấu trừ hiện tại.' : undefined)} />
          ) : null}
          <TextArea label={`Nội dung gửi ${i.customerName ?? 'khách'}`} value={message} onChange={(e) => setMessage(e.target.value)} hint="Để trống thì dùng nội dung mặc định." />
        </section>
      )}
      <ErrorBanner error={resolve.error && Object.keys(errors).length === 0 ? resolve.error : null} onReload={() => void incident.refetch()} onRetry={() => resolve.mutate()} />
      <BottomActionBar note={online ? undefined : 'Cần kết nối mạng'}>
        <Button size="lg" disabled={!canAct || !valid || !online} loading={resolve.isPending} loadingLabel="Đang lưu..." onClick={() => resolve.mutate()}>Ghi nhận quyết định</Button>
      </BottomActionBar>
    </div>
  );
}

/** QT-08 Quyết định bảo dưỡng khi chạm ngưỡng lệnh liên tiếp: tiếp tục sửa hoặc thanh lý (không đảo ngược). */
export function MaintenanceDecisionPane({ orderId, nextTo }: PaneProps & { orderId: string }) {
  const f = useFinish(nextTo);
  const decider = useDecider();
  const online = useOnlineNow();
  const [decision, setDecision] = useState<'CONTINUE' | 'RETIRE'>('CONTINUE');
  const [reason, setReason] = useState('');
  const [confirm, setConfirm] = useState(false);
  const mo = useQuery({
    queryKey: ['maintenance-orders', orderId],
    queryFn: async () => {
      const r = await internalApi.get<MaintenanceOrder>(`/maintenance-orders/${orderId}`);
      return { order: r.data, etag: r.etag };
    },
  });
  const vehicleId = mo.data?.order.vehicleId;
  const vehicle = useQuery({
    queryKey: ['vehicles', vehicleId],
    enabled: Boolean(vehicleId),
    queryFn: async () => (await internalApi.get<Vehicle>(`/vehicles/${vehicleId}`)).data,
  });
  const history = useQuery({
    queryKey: ['maintenance-orders', 'vehicle', vehicleId],
    enabled: Boolean(vehicleId),
    queryFn: async () => (await internalApi.get<ListResponse<MaintenanceOrder>>('/maintenance-orders', { query: { vehicleId: vehicleId!, pageSize: 10 } })).data.items,
  });
  const decide = useMutation({
    mutationFn: async () => (await internalApi.post<{ maintenanceOrder?: { romDecision?: { byName?: string; at?: string } } }>(`/maintenance-orders/${orderId}/decision`, { ...(mo.data?.etag && { ifMatch: mo.data.etag }), body: { decision, reason: reason.trim() } })).data,
    onSuccess: async (res) => {
      setConfirm(false);
      await f.invalidate('maintenance-orders', 'vehicles');
      const rd = res.maintenanceOrder?.romDecision;
      f.setResult(decision === 'RETIRE' ? 'Đã thanh lý xe và hủy lệnh bảo dưỡng.' : 'Đã ghi nhận: tiếp tục sửa.', decider(rd?.byName, rd?.at));
    },
  });
  if (mo.isPending) return <SkeletonList rows={3} />;
  if (mo.isError) return <ErrorBanner error={mo.error} onRetry={() => void mo.refetch()} />;
  const o = mo.data.order;
  const errors = fieldErrorsOf(decide.error);
  const valid = reason.trim().length >= 5;
  return (
    <div className="inbox__detail">
      <section className="card stack" aria-label="Lệnh bảo dưỡng">
        <Head title={`Lệnh bảo dưỡng ${o.id}`} status={o.status} fsm="MaintenanceOrder" />
        <dl className="kv kv--facts">
          <div><dt>Xe</dt><dd>{vehicle.data ? `${vehicle.data.modelName} · ${vehicle.data.plate}` : o.vehicleId}</dd></div>
          <div><dt>Lý do</dt><dd>{o.reason}</dd></div>
          <div><dt>Lập lúc</dt><dd>{formatDateTime(o.createdAt)}</dd></div>
          <div><dt>Số lệnh liên tiếp</dt><dd>{o.consecutive}</dd></div>
        </dl>
      </section>
      <Banner tone="warning">Xe đã chạm ngưỡng lệnh bảo dưỡng liên tiếp. Hãy cân nhắc thanh lý nếu chi phí sửa không còn hợp lý.</Banner>
      {history.data && history.data.length > 0 ? (
        <section className="card stack" aria-label="Lịch sử lệnh của xe">
          <h3 className="text-title" style={{ margin: 0 }}>Lịch sử lệnh của xe</h3>
          <ul className="plain-list">
            {history.data.map((h) => {
              const p = statusPresentation('MaintenanceOrder', h.status);
              return <li key={h.id}>{h.id} · {formatDateTime(h.createdAt)} · {h.reason} · <StatusBadge tone={p.tone} label={p.label} /></li>;
            })}
          </ul>
        </section>
      ) : null}
      {f.result ? <ResultBanner text={f.result} by={f.by} onNext={() => void f.next()} /> : (
        <section className="card stack" aria-label="Quyết định của quản lý">
          <Select label="Quyết định" value={decision} onChange={(e) => setDecision(e.target.value as 'CONTINUE' | 'RETIRE')} error={errors.decision}>
            <option value="CONTINUE">Tiếp tục sửa</option>
            <option value="RETIRE">Thanh lý</option>
          </Select>
          <TextArea label="Lý do" required value={reason} onChange={(e) => setReason(e.target.value)} hint="Bắt buộc, ít nhất 5 ký tự" error={errors.reason} />
        </section>
      )}
      <ErrorBanner error={confirm ? null : decide.error} onReload={() => void mo.refetch()} />
      <BottomActionBar note={online ? undefined : 'Cần kết nối mạng'}>
        <Button size="lg" kind={decision === 'RETIRE' ? 'danger' : 'primary'} disabled={!valid || !online || Boolean(f.result)} loading={decide.isPending && !confirm} loadingLabel="Đang lưu..."
          onClick={() => (decision === 'RETIRE' ? setConfirm(true) : decide.mutate())}>Lưu quyết định</Button>
      </BottomActionBar>
      {confirm ? (
        <ConfirmDialog title="Thanh lý xe?" confirmLabel="Thanh lý xe" kind="danger" pending={decide.isPending} onConfirm={() => decide.mutate()} onCancel={() => setConfirm(false)}>
          Xe chuyển sang đã thanh lý và lệnh bảo dưỡng bị hủy. Không hoàn tác được.
          <ErrorBanner error={decide.error} onReload={() => void mo.refetch()} />
        </ConfirmDialog>
      ) : null}
    </div>
  );
}

type DebtPaneProps = { depositId: string } & (PaneProps | { onBack: () => void });

export function DebtPane(props: DebtPaneProps) {
  const { depositId } = props;
  const f = useFinish('nextTo' in props ? props.nextTo : props.onBack);
  const client = useQueryClient();
  const online = useOnlineNow();
  const [confirm, setConfirm] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const deposit = useQuery({
    queryKey: ['deposits', depositId],
    queryFn: async () => {
      const r = await internalApi.get<DepositDetail>(`/deposits/${depositId}`);
      return { deposit: r.data, etag: r.etag };
    },
  });
  const writeOff = useMutation({
    mutationFn: (ifMatch: string) => internalApi.post<DepositDetail>(`/deposits/${depositId}/write-off`, { ifMatch, body: { reason: reason.trim() } }),
    onSuccess: (response) => {
      setConfirm(null);
      if (response.data.deductions) {
        client.setQueryData(['deposits', depositId], { deposit: response.data, etag: response.etag });
      } else {
        // Bản demo chỉ trả thông tin tóm tắt khi xóa nợ.
        void deposit.refetch();
      }
      void client.invalidateQueries({ queryKey: ['deposits', 'list'] });
      void f.invalidate('rental-orders');
      f.setResult('Đã xóa nợ, khoản còn lại chuyển thu ngoài hệ thống.');
    },
  });
  const [remindNote, setRemindNote] = useState('');
  const remind = useMutation({
    mutationFn: () => internalApi.post(`/deposits/${depositId}/reminders`, { ...(deposit.data?.etag && { ifMatch: deposit.data.etag }), body: remindNote.trim() ? { note: remindNote.trim() } : {} }),
    onSuccess: async () => {
      await f.invalidate('deposits');
      f.setResult('Đã ghi nhận lần nhắc nợ và báo khách. Mục này sẽ hiện lại sau 7 ngày nếu còn nợ.');
    },
  });
  if (deposit.isPending) return <SkeletonList rows={3} />;
  if (deposit.isError) return <ErrorBanner error={deposit.error} onRetry={() => void deposit.refetch()} />;
  const d = deposit.data.deposit;
  const etag = deposit.data.etag;
  const hasDebt = d.status === 'DEBT' && d.debtAmount > 0 && !f.result;
  const canWriteOff = hasDebt && d.overdueDebt && online && !!etag && !deposit.isFetching && !remind.isPending && !writeOff.isPending;
  const canRemind = hasDebt && Array.isArray(d.reminders);
  const reload = () => {
    setConfirm(null);
    writeOff.reset();
    void deposit.refetch();
  };
  const st = depositPresentation(d);
  return (
    <div className="inbox__detail">
      <section className="card stack" aria-label="Khoản nợ">
        <Head title={`${d.status === 'DEBT' ? 'Công nợ' : 'Tiền cọc'} đơn ${d.rentalOrderId}`} />
        <dl className="kv kv--facts">
          <div><dt>Trạng thái</dt><dd><StatusBadge tone={st.tone} label={st.label} /></dd></div>
          <div><dt>Số tiền còn nợ</dt><dd>{formatMoney(d.debtAmount)}</dd></div>
          {d.debtSince ? <><div><dt>Nợ từ</dt><dd>{formatDateTime(d.debtSince)}</dd></div></> : null}
          <div><dt>Tiền cọc</dt><dd>{formatMoney(d.amount)}</dd></div>
          <div><dt>Giữ cọc dự phòng</dt><dd>{formatMoney(activeHoldback(d))}</dd></div>
          {d.holdbackUntil ? <><div><dt>Hết hạn giữ</dt><dd>{formatDateTime(d.holdbackUntil)}</dd></div></> : null}
          <div><dt>Đã khấu trừ</dt><dd>{formatMoney(d.deductedAmount)}</dd></div>
        </dl>
        {d.deductions.length > 0 ? (
          <ul className="plain-list" aria-label="Các khoản phí">
            {d.deductions.map((x) => <li key={x.id}>{x.reason} · {formatMoney(x.amount)}{x.status === 'PENDING' ? ' (chờ xử lý)' : ''}</li>)}
          </ul>
        ) : null}
      </section>
      {d.reminders && d.reminders.length > 0 ? (
        <section className="card stack" aria-label="Lịch sử nhắc nợ">
          <h3 className="text-title" style={{ margin: 0 }}>Lịch sử nhắc nợ</h3>
          <ul className="plain-list">{d.reminders.map((x) => <li key={x.at}>{formatDateTime(x.at)} · {x.byName ?? 'Quản lý'}{x.note ? `: ${x.note}` : ''}</li>)}</ul>
        </section>
      ) : null}
      {d.writtenOff ? (
        <section className="card stack" aria-label="Thông tin xóa nợ">
          <h3 className="text-title" style={{ margin: 0 }}>Thông tin xóa nợ</h3>
          <dl className="kv kv--facts">
            <div><dt>Người quyết định</dt><dd>{d.writtenOff.byName ?? '—'}</dd></div>
            <div><dt>Thời điểm</dt><dd>{d.writtenOff.at ? formatDateTime(d.writtenOff.at) : '—'}</dd></div>
            <div><dt>Lý do</dt><dd>{d.writtenOff.reason ?? '—'}</dd></div>
          </dl>
        </section>
      ) : null}
      {canRemind ? <TextInput label="Ghi chú lần nhắc" value={remindNote} onChange={(e) => setRemindNote(e.target.value)} hint="Tùy chọn, dùng khi bấm Tiếp tục thu" /> : null}
      <ErrorBanner error={remind.error} onReload={() => void deposit.refetch()} />
      {hasDebt && !d.overdueDebt ? <Banner tone="info">Khoản nợ còn trong thời gian giữ cọc dự phòng nên chưa xóa nợ được.</Banner> : null}
      {f.result ? <ResultBanner text={f.result} by={f.by} onNext={() => void f.next()} /> : null}
      <ErrorBanner error={confirm ? null : writeOff.error} onReload={reload} />
      {hasDebt && !etag ? <Banner tone="warning" action={<Button kind="secondary" onClick={reload}>Tải lại</Button>}>Thiếu phiên bản khoản cọc. Hãy tải lại trước khi xóa nợ.</Banner> : null}
      {hasDebt ? (
        <BottomActionBar note={online ? undefined : 'Cần kết nối mạng'}>
          {canRemind ? <Button kind="secondary" disabled={!online || writeOff.isPending} loading={remind.isPending} loadingLabel="Đang ghi nhận..." onClick={() => remind.mutate()}>Tiếp tục thu</Button> : null}
          <Button size="lg" kind="danger" disabled={!canWriteOff} onClick={() => { writeOff.reset(); setReason(''); setConfirm(etag); }}>Xác nhận xóa nợ</Button>
        </BottomActionBar>
      ) : null}
      {confirm ? (
        <ConfirmDialog title="Xóa nợ?" confirmLabel="Xóa nợ" kind="danger" pending={writeOff.isPending}
          disabled={!canWriteOff || confirm !== etag || reason.trim().length < 5 || writeOff.isError}
          onConfirm={() => writeOff.mutate(confirm)} onCancel={() => setConfirm(null)}>
          <div className="stack">
            <p>Xóa khoản nợ {formatMoney(d.debtAmount)} của đơn {d.rentalOrderId}. Không thể hoàn tác.</p>
            <TextArea label="Lý do xóa nợ" required maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} hint="Bắt buộc, từ 5 đến 500 ký tự." error={fieldErrorsOf(writeOff.error).reason} />
            {confirm !== etag ? <Banner tone="attention">Khoản cọc đã thay đổi. Hãy đóng hộp thoại và kiểm tra lại.</Banner> : null}
            <ErrorBanner error={writeOff.error} onReload={reload} onRetry={reload} />
          </div>
        </ConfirmDialog>
      ) : null}
    </div>
  );
}

const GROUP_LABEL: Record<string, string> = { ODO: 'Số km (ODO)', NHIEN_LIEU: 'Nhiên liệu hoặc pin', NGOAI_THAT: 'Ngoại thất (vỏ, lốp, đèn)', AN_TOAN: 'An toàn (phanh, còi, gương)', NOI_THAT: 'Nội thất', PHU_KIEN: 'Giấy tờ xe và phụ kiện' };
const CONDITION: Record<string, string> = { OK: 'Bình thường', DAMAGED: 'Hư hỏng' };

/** QT-23 Biên bản nhận lại bị khách phản đối: xác nhận có phản đối hoặc yêu cầu lập lại. */
export function ObjectionPane({ inspectionId, nextTo }: PaneProps & { inspectionId: string }) {
  const f = useFinish(nextTo);
  const decider = useDecider();
  const online = useOnlineNow();
  const [choice, setChoice] = useState<'confirm-with-objection' | 'request-revision'>('confirm-with-objection');
  const [note, setNote] = useState('');
  const insp = useQuery({
    queryKey: ['inspections', inspectionId],
    queryFn: async () => {
      const r = await internalApi.get<Inspection>(`/inspections/${inspectionId}`);
      return { inspection: r.data, etag: r.etag };
    },
  });
  const diff = useQuery({
    queryKey: ['inspections', inspectionId, 'diff'],
    queryFn: async () => (await internalApi.get<InspectionDiff>(`/inspections/${inspectionId}/diff`)).data,
  });
  const decide = useMutation({
    mutationFn: async () => (await internalApi.post<{ decision?: { decidedByName?: string; decidedAt?: string } }>(`/inspections/${inspectionId}/${choice}`, { ...(insp.data?.etag && { ifMatch: insp.data.etag }), body: { note: note.trim() } })).data,
    onSuccess: async (res) => {
      await f.invalidate('inspections', 'rental-orders');
      f.setResult(choice === 'confirm-with-objection' ? 'Đã xác nhận biên bản có phản đối. Đơn tiếp tục sang quyết toán.' : 'Đã yêu cầu lập lại biên bản. Nhân viên được báo.', decider(res?.decision?.decidedByName, res?.decision?.decidedAt));
    },
  });
  if (insp.isPending) return <SkeletonList rows={3} />;
  if (insp.isError) return <ErrorBanner error={insp.error} onRetry={() => void insp.refetch()} />;
  const i = insp.data.inspection;
  const errors = fieldErrorsOf(decide.error);
  const valid = note.trim().length >= 3;
  let diffBlock: ReactNode;
  if (diff.isPending) diffBlock = <SkeletonList rows={2} />;
  else if (diff.isError) diffBlock = <ErrorBanner error={diff.error} onRetry={() => void diff.refetch()} />;
  else if (diff.data.differences.length === 0) diffBlock = <p style={{ margin: 0 }}>Không phát hiện khác biệt so với biên bản bàn giao.</p>;
  else diffBlock = (
    <table className="diff-table">
      <thead><tr><th>Mục</th><th>Lúc giao</th><th>Lúc nhận lại</th></tr></thead>
      <tbody>
        {diff.data.differences.map((d) => (
          <tr key={`${d.group}-${d.code}`} className="diff-table__changed">
            <td>{GROUP_LABEL[d.group] ?? d.group} · {d.code}</td><td>{CONDITION[d.before] ?? d.before}</td><td>{CONDITION[d.after] ?? d.after}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
  return (
    <div className="inbox__detail">
      <section className="card stack" aria-label="Phản đối của khách">
        <Head title={`Biên bản nhận lại ${i.id}`} status={i.objection && i.status === 'RECORDED' ? undefined : i.status} fsm="Inspection" />
        <dl className="kv kv--facts">
          <div><dt>Đơn thuê</dt><dd>{i.rentalOrderId}</dd></div>
          {i.objection ? <><div><dt>Lý do phản đối</dt><dd>{i.objection.reason}</dd></div></> : null}
          {i.objection?.at ? <><div><dt>Phản đối lúc</dt><dd>{formatDateTime(i.objection.at)}</dd></div></> : null}
        </dl>
      </section>
      {Object.keys(GROUP_LABEL).map((g) => (i.sections[g]?.photoFileIds?.length ? (
        <section key={g} className="card stack" aria-label={`Ảnh ${GROUP_LABEL[g]}`}>
          <h3 className="text-title" style={{ margin: 0 }}>Ảnh {GROUP_LABEL[g]}</h3>
          <FilePhotos fileIds={i.sections[g]!.photoFileIds!} label={`Ảnh ${GROUP_LABEL[g]}`} />
        </section>
      ) : null))}
      <section className="card stack" aria-label="So sánh với biên bản bàn giao">
        <h3 className="text-title" style={{ margin: 0 }}>So sánh với biên bản bàn giao</h3>
        {diffBlock}
      </section>
      {f.result ? <ResultBanner text={f.result} by={f.by} onNext={() => void f.next()} /> : (
        <section className="card stack" aria-label="Quyết định của quản lý">
          <Select label="Quyết định" value={choice} onChange={(e) => setChoice(e.target.value as typeof choice)}>
            <option value="confirm-with-objection">Xác nhận có phản đối</option>
            <option value="request-revision">Yêu cầu lập lại</option>
          </Select>
          <TextArea label="Ghi chú của quản lý" required value={note} onChange={(e) => setNote(e.target.value)} hint="Bắt buộc, ít nhất 3 ký tự" error={errors.note} />
        </section>
      )}
      <ErrorBanner error={decide.error && Object.keys(errors).length === 0 ? decide.error : null} onReload={() => void insp.refetch()} />
      <BottomActionBar note={online ? undefined : 'Cần kết nối mạng'}>
        <Button size="lg" disabled={!valid || !online || Boolean(f.result) || !diff.isSuccess || i.allowedActions?.includes(choice) === false} loading={decide.isPending} loadingLabel="Đang lưu..." onClick={() => decide.mutate()}>Ra quyết định</Button>
      </BottomActionBar>
    </div>
  );
}
