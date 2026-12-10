import { useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { formatMoney } from '@vehicleops/domain';
import { newIdempotencyKey } from '@vehicleops/api-client';
import { internalApi } from '@vehicleops/internal-auth';
import { Banner, BottomActionBar, Button, SkeletonList, TextInput } from '@vehicleops/ui';
import { ErrorBanner, fieldErrorsOf } from '../ErrorBanner';
import { useOnlineNow } from '../lib';
import { useOrder } from '../queries';

type Method = 'CASH' | 'TRANSFER';

/**
 * TN-07 Thu tiền tại quầy: a nhập, c đã ghi nhận; `?muc=cong-no` là thu công nợ sau quyết toán (d, e).
 * Cọc: số nhận phải bằng số phải thu. Công nợ: cho nhận một phần. Cần mạng (Mục 11.4).
 */
export function CashPage() {
  const { id = '' } = useParams();
  const [params] = useSearchParams();
  const debt = params.get('muc') === 'cong-no';
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const query = useOrder(id);
  const online = useOnlineNow();
  const [method, setMethod] = useState<Method>('CASH');
  const [amount, setAmount] = useState('');
  const [done, setDone] = useState<{ amount: number } | null>(null);
  // Idempotency-Key sinh một lần, giữ nguyên khi thử lại; đổi khi người dùng sửa nội dung.
  const key = useRef<{ sig: string; value: string } | null>(null);

  const pay = useMutation({
    mutationFn: async (value: number) => {
      const sig = `${method}:${value}`;
      if (key.current?.sig !== sig) key.current = { sig, value: newIdempotencyKey() };
      return internalApi.post<{ paymentId: string; depositStatus: string | null }>('/payments/cash', {
        idempotencyKey: key.current.value,
        body: { rentalOrderId: id, purpose: debt ? 'DEBT' : 'DEPOSIT', amount: value, method },
      });
    },
    onSuccess: async (_r, value) => {
      setDone({ amount: value });
      await queryClient.invalidateQueries({ queryKey: ['orders', id] });
    },
  });

  if (query.isPending) return <SkeletonList rows={3} />;
  if (query.isError) return <ErrorBanner error={query.error} onRetry={() => void query.refetch()} />;
  const { order } = query.data;
  const due = debt ? (order.deposit?.debtAmount ?? 0) : order.priceSnapshot.depositAmount;
  const value = Number(amount.replace(/\./g, ''));
  const valid = Number.isInteger(value) && value > 0 && (debt ? value <= due : value === due);
  const fieldError = fieldErrorsOf(pay.error).amount;
  const mismatch = amount !== '' && !valid ? (debt ? 'Số tiền phải lớn hơn 0 và không vượt quá công nợ.' : 'Số tiền nhận phải bằng số tiền cọc phải thu.') : undefined;

  if (done) {
    return (
      <div className="stack">
        <Banner tone="good">Đã ghi nhận khoản thu {formatMoney(done.amount)} cho đơn {id}.</Banner>
        {debt && order.deposit && order.deposit.debtAmount > 0 ? <Banner tone="info">Công nợ còn lại {formatMoney(order.deposit.debtAmount)}.</Banner> : null}
        <BottomActionBar>
          <Button size="lg" onClick={() => navigate(debt ? '/viec-hom-nay' : `/don/${id}/giao-xe/kiem-tra`)}>{debt ? 'Về việc hôm nay' : 'Tiếp: kiểm tra trước giao xe'}</Button>
        </BottomActionBar>
      </div>
    );
  }

  return (
    <div className="stack">
      <Link to={debt ? `/don/${id}` : `/don/${id}/giao-xe/kiem-tra`} className="link">← Quay lại</Link>
      <h1 className="text-h1" style={{ margin: 0 }}>Thu tiền tại quầy</h1>
      {!online ? <Banner tone="warning">Cần kết nối mạng để ghi nhận khoản thu.</Banner> : null}
      <ErrorBanner error={pay.error && !fieldError ? pay.error : null} onReload={() => void query.refetch()} onRetry={() => value && pay.mutate(value)} />
      <section className="card stack">
        <dl className="kv">
          <dt>Đơn</dt><dd>{id}</dd>
          <dt>{debt ? 'Công nợ phải thu' : 'Tiền cọc phải thu'}</dt><dd><strong>{formatMoney(due)}</strong></dd>
        </dl>
        <div className="seg2" role="group" aria-label="Phương thức">
          {(['CASH', 'TRANSFER'] as const).map((m) => (
            <button key={m} type="button" className={`seg2__item${method === m ? ' seg2__item--on' : ''}`} aria-pressed={method === m} onClick={() => setMethod(m)}>
              {m === 'CASH' ? 'Tiền mặt' : 'Chuyển khoản'}
            </button>
          ))}
        </div>
        <TextInput label="Số tiền nhận" inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ''))} error={fieldError ?? mismatch} hint={`Phải thu ${formatMoney(due)}`} />
      </section>
      <BottomActionBar>
        <Button size="lg" disabled={!valid || !online} loading={pay.isPending} loadingLabel="Đang ghi nhận..." onClick={() => pay.mutate(value)}>Ghi nhận khoản thu</Button>
      </BottomActionBar>
    </div>
  );
}
