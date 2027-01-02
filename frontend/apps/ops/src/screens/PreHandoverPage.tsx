import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Check, CircleAlert } from 'lucide-react';
import { guardMessage } from '@vehicleops/domain';
import { internalApi, isDemoApi } from '@vehicleops/internal-auth';
import { Banner, BottomActionBar, Button, Checkbox, SkeletonList } from '@vehicleops/ui';
import { ErrorBanner } from '../ErrorBanner';
import { useOnlineNow } from '../lib';
import { OrderSummary } from '../orderUi';
import { useOrder, useReadiness, useVehicle } from '../queries';

/** Điều kiện kiểm trước khi giao; giấy tờ và biên bản làm ở các bước sau nên không chặn ở đây. */
const GATES = ['CONTRACT_ACCEPTED', 'DEPOSIT_HELD'] as const;

/**
 * TN-19 Kiểm tra trước giao xe: a danh sách, b chưa đạt, c khách xác nhận hợp đồng tại quầy.
 * Máy chủ quyết định điều kiện (`handover-readiness`); giao diện không tự tính khung giờ.
 */
export function PreHandoverPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const order = useOrder(id);
  const readiness = useReadiness(id);
  const online = useOnlineNow();
  const vehicleId = order.data?.order.vehicleId;
  const checkingVehicle = !isDemoApi() && !order.data?.order.pickupInspectionId && online
    && readiness.data?.conditions.some((c) => c.code === 'RENTER_DOCUMENTS_VALID' && c.ok)
    && !readiness.data.conditions.some((c) => c.code === 'RENTAL_FEE_PAID' && !c.ok);
  const vehicle = useVehicle(vehicleId ?? '', Boolean(checkingVehicle && vehicleId));
  const [agree, setAgree] = useState(false);
  const [confirming, setConfirming] = useState(false);

  const accept = useMutation({
    mutationFn: () => internalApi.post(`/rental-orders/${id}/contract/accept`, { ...(order.data?.etag && { ifMatch: order.data.etag }) }),
    onSuccess: async () => {
      setConfirming(false);
      await queryClient.invalidateQueries({ queryKey: ['orders', id] });
    },
  });

  if (order.isPending || readiness.isPending) return <SkeletonList rows={4} />;
  if (order.isError || readiness.isError) {
    return <ErrorBanner error={order.error ?? readiness.error} onRetry={() => { void order.refetch(); void readiness.refetch(); }} />;
  }
  const conds = Object.fromEntries(readiness.data.conditions.map((c) => [c.code, c.ok]));
  const failing = GATES.filter((g) => !conds[g]);
  const ready = failing.length === 0;
  const documentsOk = ready && conds.RENTER_DOCUMENTS_VALID === true;
  const needsRent = conds.RENTAL_FEE_PAID === false;
  const pickup = order.data.order.pickupInspectionId;
  const blocked = checkingVehicle && (!vehicleId || vehicle.isError || vehicle.isFetching || vehicle.data?.vehicle.status !== 'RESERVED');
  const next = () => !documentsOk ? '/don/' + id + '/giao-xe/giay-to'
    : needsRent ? '/don/' + id + '/thu-tien?muc=tien-thue'
    : '/bien-ban/' + (pickup ?? crypto.randomUUID()) + (conds.INSPECTION_RECORDED ? '/xac-nhan' : '') + '?don=' + id + '&loai=PICKUP';

  return (
    <div className="stack">
      <Link to={`/don/${id}`} className="link">← Đơn {id}</Link>
      <h1 className="text-h1" style={{ margin: 0 }}>Kiểm tra trước giao xe</h1>
      <div className="ops-split">
      <div className="stack">
        <OrderSummary order={order.data.order} />
        {!ready ? <Banner tone="attention">Chưa đủ điều kiện giao xe. Hoàn tất các mục chưa đạt bên dưới.</Banner> : null}
        <ErrorBanner error={accept.error} onReload={() => void order.refetch()} />
        <ul className="work-list" aria-label="Điều kiện giao xe">
          {GATES.map((g) => (
            <li key={g} className="work-row" style={{ cursor: 'default' }}>
              <span className="row" style={{ gap: 'var(--space-2)' }}>
                {conds[g] ? <Check size={20} aria-hidden="true" /> : <CircleAlert size={20} aria-hidden="true" />}
                <span>{conds[g] ? CHECK_OK[g] : guardMessage(g)}</span>
              </span>
              {!conds[g] && g === 'DEPOSIT_HELD' ? <Link to={`/don/${id}/thu-tien`} className="btn btn--secondary btn--md">Thu cọc tại quầy</Link> : null}
              {!conds[g] && g === 'CONTRACT_ACCEPTED' ? <Button kind="secondary" onClick={() => setConfirming((v) => !v)}>Khách xác nhận hợp đồng tại quầy</Button> : null}
            </li>
          ))}
          {conds.RENTAL_FEE_PAID !== undefined ? <li className="work-row">
            <span>{needsRent ? 'Chưa thu tiền thuê' : 'Đã thu tiền thuê'}</span>
            {needsRent && !documentsOk ? <span className="text-small">Thu sau khi giấy tờ đạt</span> : null}
          </li> : null}
        </ul>

        {confirming && !conds.CONTRACT_ACCEPTED ? (
          <section className="card stack" aria-label="Khách xác nhận hợp đồng">
            <p style={{ margin: 0 }}>Trao máy cho khách đọc hợp đồng thuê xe và chính sách hiện hành, rồi khách đánh dấu đồng ý.</p>
            <Checkbox label="Tôi đã đọc và đồng ý với hợp đồng thuê xe" checked={agree} onChange={(e) => setAgree(e.target.checked)} />
            <div className="row" style={{ justifyContent: 'flex-end' }}>
              <Button disabled={!agree || !online} loading={accept.isPending} loadingLabel="Đang ghi nhận..." onClick={() => accept.mutate()}>Ghi nhận khách đồng ý</Button>
            </div>
          </section>
        ) : null}

        {ready && blocked ? (
          <Banner tone="waiting" action={<Button kind="secondary" disabled={vehicle.isFetching} onClick={() => {
            void order.refetch();
            void readiness.refetch();
            if (vehicleId) void vehicle.refetch();
          }}>Kiểm tra lại</Button>}>
            {vehicle.isFetching ? 'Đang kiểm tra xe…' : vehicle.isError ? 'Chưa tải được trạng thái xe.' : 'Xe chưa được giữ cho lượt giao này. Hãy kiểm tra lại trước khi lập biên bản.'}
          </Banner>
        ) : null}
      </div>
      <div className="ops-split__aside">
        <BottomActionBar note={ready ? undefined : 'Cần giữ cọc và hợp đồng đã chấp nhận trước khi giao xe.'}>
          <Button size="lg" disabled={!ready || blocked} onClick={() => navigate(next(), { state: { fresh: !pickup } })}>{!documentsOk ? 'Tiếp: kiểm tra giấy tờ' : needsRent ? 'Thu tiền thuê tại quầy' : 'Tiếp: biên bản bàn giao'}</Button>
        </BottomActionBar>
      </div>
      </div>
    </div>
  );
}

const CHECK_OK: Record<(typeof GATES)[number], string> = {
  CONTRACT_ACCEPTED: 'Khách đã chấp nhận hợp đồng',
  DEPOSIT_HELD: 'Đã giữ cọc',
};
