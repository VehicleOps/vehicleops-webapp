import { useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { ApiError, newIdempotencyKey } from '@vehicleops/api-client';
import { rentalModel, type RentalModelResponse, describeProblem, formatDateTime, formatMoney, formatRates, formatRentalDuration } from '@vehicleops/domain';
import { Banner, BottomActionBar, Button, SkeletonList } from '@vehicleops/ui';
import { api, isDemoApi } from '../api/client';
import type { Quote } from '../api/types';
import { toApiIso, validateTimes, writeBooking } from '../booking';
import { isConnectionProblem } from '../lib';
import { useBranches } from '../queries';
import { useSession } from '../session/SessionProvider';

/** KH-06 Xác nhận đặt xe; KH-06b giá vừa thay đổi. Giá hiển thị là số API báo, giao diện không tự tính. */
export function BookPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { state } = useSession();
  const modelId = params.get('model') ?? '';
  const branchId = params.get('branch') ?? '';
  const from = params.get('from') ?? '';
  const to = params.get('to') ?? '';
  const times = validateTimes(from, to);
  const inputsOk = Boolean(modelId && branchId) && !times.from && !times.to;
  const branches = useBranches();
  // Khoá lặp an toàn: sinh một lần khi người dùng bấm lần đầu, giữ nguyên khi thử lại (Mục 11.3).
  const idempotencyKey = useRef<string | null>(null);

  const model = useQuery({
    queryKey: ['vehicle-models', modelId],
    enabled: inputsOk,
    queryFn: async () => (await api.get<RentalModelResponse>(`/vehicle-models/${modelId}`, { anonymous: true })).data,
    select: rentalModel,
  });

  const fetchQuote = async () =>
    (
      await api.post<Quote>('/rental-orders/quote', {
        body: { vehicleModelId: modelId, pickupBranchId: branchId, pickupAt: toApiIso(from), returnAt: toApiIso(to) },
      })
    ).data;

  const quoteQuery = useQuery({ queryKey: ['quote', modelId, branchId, from, to], enabled: inputsOk, queryFn: fetchQuote, staleTime: 0, gcTime: 0 });
  // Báo giá mới thay thế báo giá đang hiện chỉ khi giá đổi giữa lúc xem và lúc gửi (KH-06b).
  const [refreshedQuote, setRefreshedQuote] = useState<Quote | null>(null);
  const shownQuote = refreshedQuote ?? quoteQuery.data ?? null;
  const [priceChange, setPriceChange] = useState<{ before: Quote; after: Quote } | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [connection, setConnection] = useState(false);

  if (state.status !== 'authenticated') return null;
  if (!inputsOk) {
    return (
      <Banner tone="attention" action={<Link to="/tim-xe" className="btn btn--secondary btn--md">Tìm xe</Link>}>
        Thiếu thông tin đặt xe. Hãy chọn mẫu xe và thời gian thuê.
      </Banner>
    );
  }
  if (model.isPending || quoteQuery.isPending) return <SkeletonList rows={4} />;
  if (model.isError || quoteQuery.isError || !shownQuote) {
    const err = quoteQuery.error ?? model.error;
    if (err instanceof ApiError && err.status !== 404 && !isConnectionProblem(err)) {
      return <Banner tone="attention">{describeProblem({ status: err.status, ...(err.code && { code: err.code }) }).message}</Banner>;
    }
    return (
      <Banner tone="warning" action={<Button kind="secondary" onClick={() => { void model.refetch(); void quoteQuery.refetch(); }}>Thử lại</Button>}>
        Mất kết nối. Thao tác chưa được gửi; thử lại khi có mạng.
      </Banner>
    );
  }

  const branchName = (id: string) => branches.data?.find((b) => b.id === id)?.name ?? '';
  const quote = shownQuote;

  async function submit() {
    setError(null);
    setConnection(false);
    setPending(true);
    try {
      // Báo giá lại ngay trước khi gửi; nếu khác giá đang hiện thì dừng ở KH-06b để khách xác nhận lại.
      const fresh = await fetchQuote();
      if (fresh.priceListVersion !== quote.priceListVersion || fresh.totalAmount !== quote.totalAmount) {
        setPriceChange({ before: quote, after: fresh });
        setRefreshedQuote(fresh);
        return;
      }
      idempotencyKey.current ??= newIdempotencyKey();
      const res = await api.post<{ requestId: string }>('/rental-orders', {
        idempotencyKey: idempotencyKey.current,
        body: { vehicleModelId: modelId, pickupBranchId: branchId, pickupAt: toApiIso(from), returnAt: toApiIso(to), priceListVersion: fresh.priceListVersion },
      });
      navigate(`/dat-xe/ket-qua/${res.data.requestId}`, { replace: true, state: { booking: { branch: branchId, from, to } } });
    } catch (e) {
      if (isConnectionProblem(e)) setConnection(true);
      else if (e instanceof ApiError) setError(describeProblem({ status: e.status, ...(e.code && { code: e.code }) }).message);
      else throw e;
    } finally {
      setPending(false);
    }
  }

  const backTo = `/mau-xe/${modelId}?${writeBooking({ branch: branchId, from, to })}`;

  return (
    <div className="stack">
      <Link to={backTo} className="link">← Chi tiết mẫu xe</Link>
      <h1 className="text-h1" style={{ margin: 0 }}>Xác nhận đặt xe</h1>
      {priceChange ? (
        <Banner tone="warning">
          Giá vừa thay đổi: tổng tiền từ {formatMoney(priceChange.before.totalAmount)} thành {formatMoney(priceChange.after.totalAmount)}.
          Hãy kiểm tra lại và bấm gửi yêu cầu để xác nhận giá mới.
        </Banner>
      ) : null}
      {connection ? (
        <Banner tone="warning" action={<Button kind="secondary" onClick={() => void submit()}>Thử lại</Button>}>
          Mất kết nối. Thao tác chưa được gửi; thử lại khi có mạng.
        </Banner>
      ) : null}
      {error ? <Banner tone="attention">{error}</Banner> : null}
      <div className="split-main">
        <section className="panel stack" aria-label="Thông tin đơn">
          <h2 className="text-title" style={{ margin: 0 }}>Thông tin đơn</h2>
          <dl className="kv">
            <dt>Mẫu xe</dt><dd>{model.data?.name}</dd>
            <dt>Nhận xe</dt><dd>{formatDateTime(quote.pickupAt)} · {branchName(quote.pickupBranchId)}</dd>
            <dt>Trả xe</dt><dd>{formatDateTime(quote.returnAt)} · {branchName(quote.returnBranchId)}</dd>
            <dt>Người thuê</dt><dd>{state.user.displayName}</dd>
            <dt>Điện thoại</dt><dd>{state.user.phone ?? 'Chưa có'}</dd>
            <dt>Email</dt><dd>{state.user.email ?? 'Chưa có'}</dd>
          </dl>
        </section>
        <section className="card stack split-main__aside" aria-label="Báo giá">
          <h2 className="text-title" style={{ margin: 0 }}>Báo giá</h2>
          <dl className="kv">
            <dt>Đơn giá</dt><dd>{formatRates(quote.dailyRate, quote.hourlyRate)}</dd>
            <dt>Thời gian tính tiền</dt><dd>{formatRentalDuration(quote.days, quote.extraHours)}</dd>
            <dt className="text-body-strong">Tiền thuê</dt><dd className="text-body-strong">{formatMoney(quote.rentalAmount)}</dd>
          </dl>
          <div className="deposit-box">
            <dl className="kv">
              <dt className="text-body-strong">Tiền cọc (hoàn lại)</dt><dd className="text-body-strong">{formatMoney(quote.depositAmount)}</dd>
            </dl>
            <p className="text-small" style={{ margin: 0 }}>{isDemoApi() ? 'Đặt cọc qua VNPay giả lập sau khi ký hợp đồng.' : 'VNPay chưa khả dụng. Sau khi ký hợp đồng, hãy đặt cọc bằng tiền mặt tại quầy trước khi hết hạn giữ chỗ.'}</p>
          </div>
          <dl className="kv">
            <dt>Tổng gồm cả tiền cọc</dt><dd className="text-num">{formatMoney(quote.totalAmount)}</dd>
          </dl>
          <p className="text-small text-muted" style={{ margin: 0 }}>
            Sau khi đơn được xác nhận, bạn có {quote.holdMinutes} phút để ký hợp đồng và đặt cọc. Quá hạn, đơn sẽ tự hủy.
          </p>
        </section>
      </div>
      <BottomActionBar>
        <Button size="lg" loading={pending} loadingLabel="Đang gửi..." onClick={() => void submit()}>
          Gửi yêu cầu đặt xe
        </Button>
      </BottomActionBar>
    </div>
  );
}
