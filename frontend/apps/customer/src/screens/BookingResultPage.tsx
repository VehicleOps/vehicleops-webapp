import { Link, useLocation, useParams } from 'react-router';
import { CircleCheck, Clock, Hourglass, PackageX } from 'lucide-react';
import { formatDateTime, formatMoney } from '@vehicleops/domain';
import { Banner, Button, EmptyState } from '@vehicleops/ui';
import { api, isDemoApi } from '../api/client';
import type { ReservationRequest } from '../api/types';
import { writeBooking } from '../booking';
import { formatClock, usePolling, useSecondsUntil } from '../lib';
import { useOrder, useVehicleModels } from '../queries';

/** Số lần thăm dò tối đa trước khi báo "đang bận" (CLAUDE.md Mục 11.5, KH-07 mục 5). */
const MAX_POLLS = 30;

function Succeeded({ orderId, orderStatus }: { orderId: string; orderStatus: string | undefined }) {
  const order = useOrder(orderId);
  const models = useVehicleModels();
  const holdSeconds = useSecondsUntil(order.data?.order.holdExpiresAt ?? null);
  const o = order.data?.order;
  const modelName = models.data?.find((m) => m.id === o?.vehicleModelId)?.name;
  const summary = o ? (
    <section className="card result-summary" aria-label="Tóm tắt đơn">
      <dl className="kv">
        <dt>Mã đơn</dt><dd>{o.id}</dd>
        {modelName ? <><dt>Mẫu xe</dt><dd>{modelName}</dd></> : null}
        <dt>Nhận xe</dt><dd>{formatDateTime(o.pickupAt)}</dd>
        <dt>Trả xe</dt><dd>{formatDateTime(o.returnAt)}</dd>
      </dl>
    </section>
  ) : null;
  if (orderStatus === 'PENDING_APPROVAL') {
    return (
      <div className="stack page-narrow">
        <EmptyState
          icon={Clock}
          title="Chờ cơ sở xác nhận"
          body="Cơ sở đang xem xét yêu cầu. Bạn có thể theo dõi kết quả trong Đơn của tôi."
          action={
            <div className="row" style={{ justifyContent: 'center' }}>
              <Link to="/tim-xe" className="btn btn--secondary btn--md">Tìm xe khác</Link>
              <Link to="/don" className="btn btn--primary btn--md">Xem đơn</Link>
            </div>
          }
        />
        {summary}
      </div>
    );
  }
  return (
    <div className="stack page-narrow">
      <EmptyState
        icon={CircleCheck}
        tone="good"
        title="Đã giữ chỗ"
        body={isDemoApi() ? 'Hãy ký hợp đồng và đặt cọc để hoàn tất.' : 'Hãy ký hợp đồng và đặt cọc bằng tiền mặt tại quầy trước khi hết hạn giữ chỗ.'}
        action={
          <div className="row" style={{ justifyContent: 'center' }}>
            <Link to="/don" className="btn btn--secondary btn--lg">Xem đơn</Link>
            <Link to={`/don/${orderId}/hop-dong`} className="btn btn--primary btn--lg">Ký hợp đồng và đặt cọc</Link>
          </div>
        }
      />
      {holdSeconds !== null && holdSeconds > 0 ? <div className="result-summary"><Banner tone="warning">Giữ chỗ còn {formatClock(holdSeconds)}</Banner></div> : null}
      {summary}
    </div>
  );
}

/** KH-07 Kết quả đặt xe: thăm dò đến khi có kết quả (a), rồi b, c hoặc d. */
export function BookingResultPage() {
  const { requestId = '' } = useParams();
  const carried = (useLocation().state as { booking?: { branch: string; from: string; to: string } } | null)?.booking;
  const { query, done, exhausted, restart } = usePolling<ReservationRequest>({
    queryKey: ['reservation-requests', requestId],
    fetcher: async () => (await api.get<ReservationRequest>(`/reservation-requests/${requestId}`)).data,
    isDone: (d) => d.status !== 'QUEUED' && d.status !== 'PROCESSING',
    maxPolls: MAX_POLLS,
    intervalMs: 1000,
  });

  if (query.isError) {
    return (
      <Banner tone="warning" action={<Button kind="secondary" onClick={() => void query.refetch()}>Thử lại</Button>}>
        Mất kết nối. Thao tác chưa được gửi; thử lại khi có mạng.
      </Banner>
    );
  }
  const data = query.data;
  if (!data || !done) {
    if (exhausted) {
      return (
        <EmptyState
          icon={Hourglass}
          title="Hệ thống đang bận"
          body="Chưa có kết quả. Hãy kiểm tra lại trong Đơn của tôi sau ít phút."
          action={<Button kind="secondary" onClick={restart}>Kiểm tra lại</Button>}
        />
      );
    }
    return <EmptyState icon={Hourglass} title="Đang xử lý yêu cầu" body="Vui lòng chờ trong giây lát." />;
  }
  if (data.status === 'SUCCEEDED' && data.rentalOrderId) {
    return <Succeeded orderId={data.rentalOrderId} orderStatus={data.orderStatus} />;
  }
  const similar = data.suggestions ?? [];
  return (
    <div className="stack page-narrow">
      <EmptyState
        icon={PackageX}
        title="Mẫu xe vừa hết xe"
        body={similar.length > 0 ? 'Mẫu xe này vừa có người đặt. Bạn có thể chọn mẫu xe tương tự dưới đây.' : 'Mẫu xe này vừa có người đặt. Hãy thử thời gian hoặc mẫu xe khác.'}
        action={<Link to="/tim-xe" className="btn btn--secondary btn--md">Tìm xe khác</Link>}
      />
      {similar.length > 0 ? (
        <ul className="stack" style={{ listStyle: 'none', margin: 0, padding: 0 }} aria-label="Mẫu xe tương tự">
          {similar.map((s) => (
            <li key={s.vehicleModelId} className="card row row--between">
              <span className="text-title">{s.name}</span>
              <span className="row">
                <span>{formatMoney(s.dailyRate)} / ngày</span>
                <Link to={carried ? `/dat-xe?${writeBooking({ model: s.vehicleModelId, ...carried })}` : `/mau-xe/${s.vehicleModelId}`} className="btn btn--secondary btn--md">Chọn mẫu này</Link>
              </span>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
