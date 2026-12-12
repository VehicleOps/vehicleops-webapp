import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { formatDateTime, formatMoney, refundChannelLabel, refundReasonLabel, refundStatusPresentation } from '@vehicleops/domain';
import { internalApi } from '@vehicleops/internal-auth';
import { Banner, Button, ConfirmDialog, StatusBadge, TextInput } from '@vehicleops/ui';
import { ErrorBanner, fieldErrorsOf } from '../ErrorBanner';
import type { ListResponse, Refund } from '../types';

/** Khoản hoàn của đơn ở QT-15; khoản cổng thanh toán từ chối được ROM hoàn bằng chuyển khoản và ghi mã chứng từ. */
export function RefundSection({ orderId }: { orderId: string }) {
  const queryClient = useQueryClient();
  const [target, setTarget] = useState<Refund | null>(null);
  const [reference, setReference] = useState('');
  const [done, setDone] = useState<Refund | null>(null);
  const refunds = useQuery({
    queryKey: ['rental-orders', orderId, 'refunds'],
    queryFn: async () => (await internalApi.get<ListResponse<Refund>>(`/refunds?rentalOrderId=${encodeURIComponent(orderId)}`)).data.items,
  });
  const complete = useMutation({
    mutationFn: async (r: Refund) => (await internalApi.post<Refund>(`/refunds/${r.id}/complete`, { body: { method: 'BANK_TRANSFER', reference: reference.trim() } })).data,
    onSuccess: async (r) => {
      setTarget(null); setReference(''); setDone(r);
      await queryClient.invalidateQueries({ queryKey: ['rental-orders', orderId] });
    },
  });
  if (refunds.isError) return <ErrorBanner error={refunds.error} onRetry={() => void refunds.refetch()} />;
  if (!refunds.isSuccess || refunds.data.length === 0) return null;
  const failed = refunds.data.filter((r) => r.status === 'FAILED');
  const errors = fieldErrorsOf(complete.error);
  return (
    <section className="card stack" aria-label="Hoàn tiền">
      <h2 className="text-h2" style={{ margin: 0 }}>Hoàn tiền</h2>
      {failed.length ? <Banner tone="attention">Cổng thanh toán từ chối {failed.length} khoản hoàn. Chuyển khoản cho khách rồi ghi mã chứng từ.</Banner> : null}
      {done ? <Banner tone="good">Đã ghi nhận hoàn {formatMoney(done.amount)} bằng chuyển khoản, mã chứng từ {done.reference}.</Banner> : null}
      <ul className="plain-list stack">
        {refunds.data.map((r) => {
          const st = refundStatusPresentation(r.status);
          return (
            <li key={r.id} className="stack" style={{ gap: 4 }}>
              <div className="row row--between">
                <span className="text-body-strong">{refundReasonLabel(r.reason)}: {formatMoney(r.amount)}</span>
                <StatusBadge tone={st.tone} label={st.label} />
              </div>
              <span className="text-small text-muted">
                {refundChannelLabel(r.channel)}{r.requestedAt ? ` · tạo lúc ${formatDateTime(r.requestedAt)}` : ''}
                {r.manualMethod === 'BANK_TRANSFER' ? ` · chuyển khoản, mã ${r.reference}` : ''}
                {r.completedByName ? ` · ${r.completedByName}` : ''}
              </span>
              {r.status === 'FAILED' ? <div className="row"><Button onClick={() => { complete.reset(); setTarget(r); }}>Ghi nhận đã chuyển khoản</Button></div> : null}
            </li>
          );
        })}
      </ul>
      {target ? (
        <ConfirmDialog title="Ghi nhận hoàn bằng chuyển khoản?" confirmLabel="Ghi nhận đã hoàn" kind="danger" pending={complete.isPending}
          disabled={!reference.trim()} onConfirm={() => complete.mutate(target)} onCancel={() => { setTarget(null); setReference(''); }}>
          <div className="stack">
            <p style={{ margin: 0 }}>Khoản {formatMoney(target.amount)} sẽ được ghi là đã hoàn cho khách. Chỉ ghi nhận sau khi đã chuyển khoản thành công.</p>
            <ErrorBanner error={Object.keys(errors).length ? null : complete.error} />
            <TextInput label="Mã chứng từ chuyển khoản" required value={reference} onChange={(e) => setReference(e.target.value)} error={errors.reference} />
          </div>
        </ConfirmDialog>
      ) : null}
    </section>
  );
}
