import { useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { newIdempotencyKey } from '@vehicleops/api-client';
import { formatDateTime, formatMoney, refundChannelLabel, refundReasonLabel, refundStatusPresentation } from '@vehicleops/domain';
import { internalApi } from '@vehicleops/internal-auth';
import { Banner, Button, ConfirmDialog, StatusBadge } from '@vehicleops/ui';
import { ErrorBanner } from '../ErrorBanner';
import { useOnlineNow } from '../lib';
import type { ListResponse, Refund } from '../types';

/** Khoản hoàn của đơn; khoản cọc thu tiền mặt được chi lại tại quầy và ghi vào két của ca. */
export function RefundPanel({ orderId, pendingCashRefund }: { orderId: string; pendingCashRefund?: number }) {
  const queryClient = useQueryClient();
  const online = useOnlineNow();
  const [target, setTarget] = useState<Refund | null>(null);
  const [paid, setPaid] = useState<number | null>(null);
  const key = useRef<{ id: string; value: string } | null>(null);
  const refunds = useQuery({
    queryKey: ['orders', orderId, 'refunds'],
    queryFn: async () => (await internalApi.get<ListResponse<Refund>>(`/refunds?rentalOrderId=${encodeURIComponent(orderId)}`)).data.items,
  });
  const pay = useMutation({
    mutationFn: async (r: Refund) => {
      if (key.current?.id !== r.id) key.current = { id: r.id, value: newIdempotencyKey() };
      if (pendingCashRefund !== undefined) {
        return internalApi.post('/payments/cash', {
          idempotencyKey: key.current.value,
          body: { method: 'CASH', rentalOrderId: orderId, purpose: 'DEPOSIT_REFUND', amount: r.amount },
        });
      }
      // Chỉ bản demo cho tất toán theo mã khoản hoàn.
      return internalApi.post<Refund>(`/refunds/${r.id}/complete`, { idempotencyKey: key.current.value, body: { method: 'CASH' } });
    },
    onSuccess: async (_res, r) => {
      setTarget(null); setPaid(r.amount);
      void queryClient.invalidateQueries({ queryKey: ['current-shift'] });
      await queryClient.invalidateQueries({ queryKey: ['orders', orderId] });
      await queryClient.invalidateQueries({ queryKey: ['work-queue'] });
    },
    onError: () => {
      setTarget(null);
    },
  });
  if (!refunds.isSuccess || refunds.data.length === 0) return refunds.isError ? <ErrorBanner error={refunds.error} onRetry={() => void refunds.refetch()} /> : null;
  return (
    <section className="card stack" aria-label="Hoàn tiền">
      <h2 className="text-h2" style={{ margin: 0 }}>Hoàn tiền</h2>
      {paid !== null ? <Banner tone="good">Đã ghi nhận chi hoàn {formatMoney(paid)} tại quầy vào két của ca.</Banner> : null}
      <ErrorBanner error={pay.error} />
      <ul className="plain-list stack">
        {refunds.data.map((r) => {
          const st = refundStatusPresentation(r.status);
          const cashDue = r.channel === 'CASH' && r.status === 'PENDING' && (pendingCashRefund === undefined || pendingCashRefund === r.amount);
          return (
            <li key={r.id} className="stack" style={{ gap: 4 }}>
              <div className="row row--between">
                <span className="text-body-strong">{refundReasonLabel(r.reason)}: {formatMoney(r.amount)}</span>
                <StatusBadge tone={st.tone} label={st.label} />
              </div>
              <span className="text-small text-muted">
                {refundChannelLabel(r.channel)}{r.completedAt ? ` · hoàn lúc ${formatDateTime(r.completedAt)}${r.completedByName ? `, ${r.completedByName}` : ''}` : ''}
              </span>
              {cashDue ? (
                <div className="row">
                  <Button disabled={!online} onClick={() => setTarget(r)}>{online ? 'Chi tiền hoàn' : 'Chi tiền hoàn (cần mạng)'}</Button>
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
      {target ? (
        <ConfirmDialog title="Chi tiền hoàn tại quầy?" confirmLabel={`Chi ${formatMoney(target.amount)}`} kind="danger" pending={pay.isPending}
          onConfirm={() => { if (online && !pay.isPending && (pendingCashRefund === undefined || pendingCashRefund === target.amount)) pay.mutate(target); }} onCancel={() => setTarget(null)}>
          <p style={{ margin: 0 }}>Chỉ giao {formatMoney(target.amount)} cho khách sau khi hệ thống xác nhận ghi chi thành công. Khoản chi không sửa được sau khi ghi.</p>
        </ConfirmDialog>
      ) : null}
    </section>
  );
}
