import { useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { formatMoney } from '@vehicleops/domain';
import { newIdempotencyKey } from '@vehicleops/api-client';
import { internalApi } from '@vehicleops/internal-auth';
import { Banner, BottomActionBar, Button, SkeletonList, TextInput } from '@vehicleops/ui';
import { ErrorBanner, fieldErrorsOf } from '../ErrorBanner';
import { useOnlineNow } from '../lib';
import { useOrder } from '../queries';

import type { DepositDetail } from '../types';

const purposes = { 'cong-no': 'DEBT', 'tien-thue': 'RENTAL', 'hoan-tien-thue': 'RENTAL_REFUND', 'phi': 'CHARGE', 'coc': 'DEPOSIT' } as const;
const labels = { DEBT: 'Công nợ phải thu', RENTAL: 'Tiền thuê phải thu', RENTAL_REFUND: 'Tiền thuê chờ hoàn', CHARGE: 'Khoản phí phải thu', DEPOSIT: 'Tiền cọc phải thu' };

/**
 * TN-07 Thu tiền tại quầy: a nhập, c đã ghi nhận; `?muc=cong-no` là thu công nợ sau quyết toán (d, e).
 * Cọc: số nhận phải bằng số phải thu. Công nợ: cho nhận một phần. Cần mạng (Mục 11.4).
 */
export function CashPage() {
  const { id = '' } = useParams();
  const [params] = useSearchParams();
  const name = params.get('muc') ?? 'coc';
  const chargeId = params.get('phi') ?? '';
  if (!Object.hasOwn(purposes, name)) return <Banner tone="attention">Khoản thu không hợp lệ.</Banner>;
  return <CashForm key={[id, name, chargeId].join(':')} id={id} purpose={purposes[name as keyof typeof purposes]} chargeId={chargeId} />;
}

function CashForm({ id, purpose, chargeId }: { id: string; purpose: keyof typeof labels; chargeId: string }) {
  const debt = purpose === 'DEBT';
  const refund = purpose === 'RENTAL_REFUND';
  const charge = purpose === 'CHARGE';
  const detail = useQuery({
    queryKey: ['orders', id, 'settlement'], enabled: charge,
    queryFn: async () => (await internalApi.get<DepositDetail>('/rental-orders/' + id + '/deposit')).data,
  });
  const navigate = useNavigate();
  const fromSearch = useLocation().state === 'deposit-search' && purpose === 'DEPOSIT';
  const queryClient = useQueryClient();
  const query = useOrder(id);
  const online = useOnlineNow();
  const method = 'CASH';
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
        body: { rentalOrderId: id, purpose, amount: value, method, ...(charge && { orderChargeId: chargeId }) },
      });
    },
    onSuccess: async (_r, value) => {
      setDone({ amount: value });
      void queryClient.invalidateQueries({ queryKey: ['current-shift'] });
      await queryClient.invalidateQueries({ queryKey: ['orders', id] });
      await queryClient.invalidateQueries({ queryKey: ['work-queue'] });
    },
  });

  if (query.isPending) return <SkeletonList rows={3} />;
  if (query.isError) return <ErrorBanner error={query.error} onRetry={() => void query.refetch()} />;
  const { order } = query.data;
  if (charge && detail.isPending) return <SkeletonList rows={2} />;
  if (charge && detail.isError) return <ErrorBanner error={detail.error} onRetry={() => void detail.refetch()} />;
  const fee = detail.data?.deductions.find((d) => d.id === chargeId && d.kind !== 'RENTAL' && d.status === 'PENDING');
  const due = ({
    DEBT: order.deposit?.debtAmount, CHARGE: fee?.amount, RENTAL_REFUND: order.pendingRentalRefund,
    RENTAL: order.rentalFeeDue, DEPOSIT: order.deposit?.status === 'PENDING' ? order.deposit.amount : 0,
  })[purpose] ?? 0;
  const back = fromSearch ? '/viec-hom-nay' : charge ? '/don/' + id + '/quyet-toan' : refund || debt ? '/don/' + id : '/don/' + id + '/giao-xe/kiem-tra';
  const value = /^\d+$|^\d{1,3}(\.\d{3})+$/.test(amount) ? Number(amount.replace(/\./g, '')) : NaN;
  const valid = Number.isSafeInteger(value) && value > 0 && (debt ? value <= due : value === due);
  const fieldError = fieldErrorsOf(pay.error).amount;
  const mismatch = amount !== '' && !valid ? (debt ? 'Số tiền phải lớn hơn 0 và không vượt quá công nợ.' : purpose === 'DEPOSIT' ? 'Số tiền nhận phải bằng số tiền cọc phải thu.' : 'Số tiền phải khớp với khoản đã hiển thị.') : undefined;

  if (done) {
    return (
      <div className="stack">
        <Banner tone="good">Đã ghi nhận {refund ? 'hoàn tiền thuê' : 'khoản thu'} {formatMoney(done.amount)} cho đơn {id}.</Banner>
        {debt && order.deposit && order.deposit.debtAmount > 0 ? <Banner tone="info">Công nợ còn lại {formatMoney(order.deposit.debtAmount)}.</Banner> : null}
        <BottomActionBar>
          <Button size="lg" onClick={() => navigate(debt ? '/viec-hom-nay' : back)}>{debt || fromSearch ? 'Về việc hôm nay' : charge ? 'Về quyết toán' : refund ? 'Về đơn thuê' : 'Tiếp: kiểm tra trước giao xe'}</Button>
        </BottomActionBar>
      </div>
    );
  }

  return (
    <div className="stack">
      <Link to={back} className="link">← Quay lại</Link>
      <h1 className="text-h1" style={{ margin: 0 }}>{refund ? 'Hoàn tiền thuê tại quầy' : 'Thu tiền tại quầy'}</h1>
      {due <= 0 ? <Banner tone="info">Không còn khoản phải thu hoặc chi cho mục này.</Banner> : null}
      {!online ? <Banner tone="warning">Cần kết nối mạng để ghi nhận khoản thu.</Banner> : null}
      <ErrorBanner error={pay.error && !fieldError ? pay.error : null} onReload={() => { pay.reset(); void query.refetch(); if (charge) void detail.refetch(); }} onRetry={() => valid && online && pay.mutate(value)} />
      <section className="card stack">
        <dl className="kv">
          <dt>Đơn</dt><dd>{id}</dd>
          <dt>{labels[purpose]}</dt><dd><strong>{formatMoney(due)}</strong></dd>
        </dl>
        <p>Phương thức thanh toán bằng tiền mặt.</p>
        <TextInput label={refund ? "Số tiền chi" : "Số tiền nhận"} inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value.trim())} error={fieldError ?? mismatch} hint={`${refund ? "Phải chi" : "Phải thu"} ${formatMoney(due)}`} />
      </section>
      <BottomActionBar>
        <Button size="lg" disabled={!valid || !online || query.isFetching || (charge && detail.isFetching)} loading={pay.isPending} loadingLabel="Đang ghi nhận..." onClick={() => pay.mutate(value)}>{refund ? 'Xác nhận chi hoàn tiền thuê' : 'Ghi nhận khoản thu'}</Button>
      </BottomActionBar>
    </div>
  );
}
