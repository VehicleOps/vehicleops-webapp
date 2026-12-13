import { useState } from 'react';
import { useNavigate } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError } from '@vehicleops/api-client';
import { describeProblem, formatMoney } from '@vehicleops/domain';
import { Banner, Button, ConfirmDialog, SkeletonList, TextArea } from '@vehicleops/ui';
import { api } from '../api/client';
import type { CancellationQuote } from '../api/types';
import { isConnectionProblem } from '../lib';

export interface CancelOrderDialogProps {
  orderId: string;
  /** ETag đã đọc của đơn; thiếu thì thao tác ghi không gửi được (Mục 11.3). */
  etag: string | null;
  onClose: () => void;
}

/**
 * KH-11: hủy chưa đặt cọc (OV-cancel-unpaid), đã giữ cọc (OV-cancel-held), không hủy được (OV-cancel-blocked).
 * Số tiền hoàn và mất do API tính (`cancellation-quote`), giao diện chỉ hiển thị.
 */
export function CancelOrderDialog({ orderId, etag, onClose }: CancelOrderDialogProps) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [reason, setReason] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const quote = useQuery({
    queryKey: ['cancellation-quote', orderId],
    gcTime: 0,
    queryFn: async () => (await api.get<CancellationQuote>(`/rental-orders/${orderId}/cancellation-quote`)).data,
  });

  if (quote.isPending) {
    return (
      <ConfirmDialog title="Hủy đơn" confirmLabel="Hủy đơn" kind="danger" pending onConfirm={() => {}} onCancel={onClose}>
        <SkeletonList rows={2} />
      </ConfirmDialog>
    );
  }
  if (quote.isError) {
    return (
      <ConfirmDialog title="Hủy đơn" confirmLabel="Thử lại" onConfirm={() => void quote.refetch()} onCancel={onClose}>
        <Banner tone="warning">Mất kết nối. Thao tác chưa được gửi; thử lại khi có mạng.</Banner>
      </ConfirmDialog>
    );
  }

  const q = quote.data;
  if (!q.cancellable) {
    return (
      <ConfirmDialog title="Không thể hủy đơn" confirmLabel="Đã hiểu" cancelLabel="Đóng" onConfirm={onClose} onCancel={onClose}>
        Đơn này không còn hủy được trực tuyến, ví dụ vì xe đã được giao hoặc đã quá giờ nhận. Hãy liên hệ chi nhánh để được hỗ trợ.
      </ConfirmDialog>
    );
  }

  const held = q.depositPaid > 0;

  async function confirm() {
    if (reason.trim() && reason.trim().length < 3) return;
    setError(null);
    setPending(true);
    try {
      await api.post(`/rental-orders/${orderId}/cancel`, {
        ...(etag && { ifMatch: etag }),
        body: reason.trim() ? { reason: reason.trim() } : {},
      });
      await queryClient.invalidateQueries({ queryKey: ['orders'] });
      await queryClient.invalidateQueries({ queryKey: ['orders', orderId] });
      navigate(`/don/${orderId}/da-huy`, { replace: true, state: { refund: held } });
    } catch (e) {
      if (isConnectionProblem(e)) setError('Mất kết nối. Thao tác chưa được gửi; thử lại khi có mạng.');
      else if (e instanceof ApiError) {
        setError(describeProblem({ status: e.status, ...(e.code && { code: e.code }) }).message);
        if (e.status === 412 || e.status === 409) await queryClient.invalidateQueries({ queryKey: ['orders'] });
      } else throw e;
    } finally {
      setPending(false);
    }
  }

  return (
    <ConfirmDialog
      title={held ? 'Hủy đơn đã đặt cọc?' : 'Hủy đơn chưa đặt cọc?'}
      kind="danger"
      confirmLabel="Hủy đơn"
      pending={pending}
      onConfirm={() => void confirm()}
      onCancel={onClose}
    >
      <div className="stack">
        {error ? <Banner tone="attention" action={<Button kind="secondary" onClick={onClose}>Đóng</Button>}>{error}</Banner> : null}
        {held ? (
          <dl className="kv">
            <dt>Tiền cọc đã đặt</dt><dd>{formatMoney(q.depositPaid)}</dd>
            <dt>Số tiền được hoàn</dt><dd>{formatMoney(q.refundAmount)}</dd>
            {q.rentalRefund ? <><dt>Hoàn tiền thuê</dt><dd>{formatMoney(q.rentalRefund)}</dd></> : null}
            <dt>Số tiền mất</dt><dd>{formatMoney(q.forfeitAmount)}</dd>
          </dl>
        ) : (
          <p style={{ margin: 0 }}>Đơn chưa đặt cọc nên không phát sinh khoản tiền nào.</p>
        )}
        <TextArea maxLength={300} error={reason.trim() && reason.trim().length < 3 ? "Nhập ít nhất 3 ký tự." : undefined} label="Lý do (không bắt buộc)" value={reason} onChange={(e) => setReason(e.target.value)} />
      </div>
    </ConfirmDialog>
  );
}
