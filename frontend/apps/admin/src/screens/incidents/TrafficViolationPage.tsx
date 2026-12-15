import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { ApiError } from '@vehicleops/api-client';
import { formatMoney } from '@vehicleops/domain';
import { internalApi } from '@vehicleops/internal-auth';
import { Banner, Button, TextArea, TextInput } from '@vehicleops/ui';
import { ErrorBanner, fieldErrorsOf } from '../../ErrorBanner';

interface Reconciliation {
  id: string; result: 'MATCHED' | 'OUTSIDE_RENTAL' | 'PLATE_NOT_FOUND'; amount: number | null; rentalOrderId: string | null;
  customer: { id: string; fullName: string } | null; draftNotice: string | null;
}

/**
 * QT-16 Xử lý vi phạm giao thông: đối chiếu biển số và thời điểm với đơn thuê (a), ngoài thời gian thuê (b),
 * đã thông báo (c), biển số không khớp (d). Xác nhận chỉ tạo sự cố mới lập và báo khách; chưa khấu trừ.
 */
export function TrafficViolationPage() {
  const [plate, setPlate] = useState('');
  const [violatedAt, setViolatedAt] = useState('');
  const [amount, setAmount] = useState('');
  const [location, setLocation] = useState('');
  const [violationCode, setViolationCode] = useState('');
  const [dueAt, setDueAt] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  const reconcile = useMutation({
    mutationFn: async () => (await internalApi.post<Reconciliation>('/traffic-violations/reconciliations', {
      body: {
        plate: plate.trim().toUpperCase(), violatedAt: new Date(violatedAt).toISOString(), location: location.trim(), violationCode: violationCode.trim(),
        dueAt: new Date(dueAt).toISOString(), ...(amount && { amount: Number(amount) }),
      },
    })).data,
  });
  const r = reconcile.data;
  const confirm = useMutation({
    mutationFn: async () => (await internalApi.post<{ incidentId: string }>(`/traffic-violations/${r!.id}/confirm`, { body: { amount: Number(amount), notice: (notice ?? r!.draftNotice ?? '').trim() } })).data,
  });
  const errors = fieldErrorsOf(reconcile.error);
  const clearResult = () => { reconcile.reset(); confirm.reset(); setNotice(null); };
  const reset = () => {
    clearResult();
    setPlate(''); setViolatedAt(''); setAmount(''); setLocation(''); setViolationCode(''); setDueAt('');
  };

  if (confirm.isSuccess) {
    return (
      <div className="stack">
        <Banner tone="good">Đã thông báo cho {r?.customer?.fullName ?? 'khách'}. Sự cố {confirm.data.incidentId} đã được tạo ở trạng thái mới lập; nhân viên vận hành sẽ xác minh rồi bạn quyết định khoản khấu trừ.</Banner>
        <div><Button kind="secondary" onClick={reset}>Xử lý vi phạm khác</Button></div>
      </div>
    );
  }
  const duplicate = confirm.error instanceof ApiError && confirm.error.status === 409 && confirm.error.code === 'INVALID_TRANSITION';
  const matched = r?.result === 'MATCHED';
  return (
    <div className="stack" style={{ maxWidth: 640 }}>
      <fieldset className="card stack" aria-label="Thông tin vi phạm" disabled={reconcile.isPending || confirm.isPending} onChange={clearResult}>
        <ErrorBanner error={Object.keys(errors).length ? null : reconcile.error} onRetry={() => reconcile.reset()} />
        <TextInput label="Biển số" required value={plate} onChange={(e) => setPlate(e.target.value)} error={errors.plate} hint="Ví dụ 51A-123.45" />
        <TextInput label="Thời điểm vi phạm" required type="datetime-local" value={violatedAt} onChange={(e) => setViolatedAt(e.target.value)} error={errors.violatedAt} />
        <TextInput label="Địa điểm vi phạm" required value={location} onChange={(e) => setLocation(e.target.value)} error={errors.location} />
        <TextInput label="Mã lỗi vi phạm" required value={violationCode} onChange={(e) => setViolationCode(e.target.value)} error={errors.violationCode} hint="Theo thông báo phạt nguội" />
        <TextInput label="Hạn xử lý" required type="datetime-local" value={dueAt} onChange={(e) => setDueAt(e.target.value)} error={errors.dueAt} hint="Ghi trên thông báo phạt" />
        {!matched && <TextInput label="Mức phạt (đ)" type="number" min={1} value={amount} onChange={(e) => setAmount(e.target.value)} error={errors.amount} />}
        <div className="row" style={{ justifyContent: 'flex-end' }}>
          <Button disabled={!plate.trim() || !violatedAt || !location.trim() || !violationCode.trim() || !dueAt} loading={reconcile.isPending} loadingLabel="Đang đối chiếu..." onClick={() => { clearResult(); reconcile.mutate(); }}>Đối chiếu</Button>
        </div>
      </fieldset>

      {r?.result === 'OUTSIDE_RENTAL' ? <Banner tone="warning">Vi phạm xảy ra ngoài thời gian thuê, cơ sở chịu khoản phạt. Không có khách nào để thông báo.</Banner> : null}
      {r?.result === 'PLATE_NOT_FOUND' ? <Banner tone="attention">Biển số này không khớp phương tiện nào trong hồ sơ. Kiểm tra lại biển số trên thông báo phạt.</Banner> : null}
      {matched ? (
        <fieldset className="card stack" aria-label="Kết quả đối chiếu" disabled={confirm.isPending}>
          <h2 className="text-h2" style={{ margin: 0 }}>Khớp đơn thuê</h2>
          <dl className="kv"><dt>Đơn</dt><dd>{r.rentalOrderId}</dd><dt>Khách</dt><dd>{r.customer?.fullName}</dd></dl>
          <TextInput label="Mức phạt (đ)" required type="number" min={1} value={amount} onChange={(e) => setAmount(e.target.value)} hint={amount ? formatMoney(Number(amount)) : undefined} error={fieldErrorsOf(confirm.error).amount} />
          <TextArea label={`Nội dung gửi ${r.customer?.fullName ?? 'khách'}`} value={notice ?? r.draftNotice ?? ''} onChange={(e) => setNotice(e.target.value)} hint="Sửa được trước khi gửi." />
          {duplicate ? <Banner tone="attention">Vi phạm này đã được ghi nhận. Kiểm tra lại thông báo phạt trước khi đối chiếu vi phạm khác.</Banner> : <ErrorBanner error={confirm.error} />}
          <div className="row" style={{ justifyContent: 'flex-end' }}>
            <Button disabled={duplicate || !Number.isSafeInteger(Number(amount)) || Number(amount) <= 0} loading={confirm.isPending} loadingLabel="Đang gửi..." onClick={() => confirm.mutate()}>Xác nhận và thông báo</Button>
          </div>
        </fieldset>
      ) : null}
    </div>
  );
}
