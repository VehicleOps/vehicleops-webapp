import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { Star } from 'lucide-react';
import { ApiError } from '@vehicleops/api-client';
import { Banner, BottomActionBar, Button, EmptyState, SkeletonList, TextArea } from '@vehicleops/ui';
import { api } from '../api/client';
import { isConnectionProblem } from '../lib';
import { useOrder } from '../queries';

const GROUPS = [
  { key: 'vehicle', label: 'Phương tiện' },
  { key: 'staff', label: 'Nhân viên vận hành' },
  { key: 'overall', label: 'Trải nghiệm chung' },
] as const;

function Stars({ label, value, onChange }: { label: string; value: number; onChange: (v: number) => void }) {
  return (
    <div className="field" role="group" aria-label={label}>
      <span className="field__label">{label}</span>
      <div className="row">
        {[1, 2, 3, 4, 5].map((n) => (
          <button key={n} type="button" className="star" aria-label={`${n} sao`} aria-pressed={value >= n} onClick={() => onChange(n)}>
            <Star size={28} aria-hidden="true" fill={value >= n ? 'currentColor' : 'none'} />
          </button>
        ))}
      </div>
    </div>
  );
}

/** KH-15 Đánh giá dịch vụ: a soạn, b đã gửi, c đã đánh giá (chỉ đọc). */
export function ReviewPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const orderQuery = useOrder(id);
  const [ratings, setRatings] = useState<Record<string, number>>({});
  const [comments, setComments] = useState<Record<string, string>>({});
  const [showError, setShowError] = useState(false);
  const [pending, setPending] = useState(false);
  const [banner, setBanner] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  if (orderQuery.isPending) return <SkeletonList rows={3} />;
  if (orderQuery.isError) {
    return <Banner tone="warning" action={<Button kind="secondary" onClick={() => void orderQuery.refetch()}>Thử lại</Button>}>Mất kết nối. Thao tác chưa được gửi; thử lại khi có mạng.</Banner>;
  }
  const { order } = orderQuery.data;

  if (sent) {
    return <EmptyState title="Đã gửi đánh giá" body="Cảm ơn bạn đã góp ý." action={<Link to={`/don/${id}`} className="btn btn--primary btn--md">Về chi tiết đơn</Link>} />;
  }
  if (order.reviewed) {
    return <EmptyState title="Bạn đã đánh giá đơn này" action={<Link to={`/don/${id}`} className="btn btn--primary btn--md">Về chi tiết đơn</Link>} />;
  }
  if (!order.allowedActions.includes('review')) {
    return <Banner tone="attention">Chỉ đánh giá được khi đơn đã trả xe.</Banner>;
  }

  async function submit() {
    setBanner(null);
    const overall = ratings.overall;
    if (!overall) return setShowError(true);
    setPending(true);
    try {
      await api.post(`/rental-orders/${id}/reviews`, {
        body: {
          rating: overall,
          ratings,
          comments: Object.fromEntries(Object.entries(comments).filter(([, v]) => v.trim())),
        },
      });
      setSent(true);
    } catch (e) {
      if (isConnectionProblem(e)) setBanner('Mất kết nối. Thao tác chưa được gửi; thử lại khi có mạng.');
      else if (e instanceof ApiError && e.status === 409) setBanner('Đơn này đã được đánh giá.');
      else if (e instanceof ApiError) setBanner('Chưa gửi được đánh giá. Hãy thử lại sau.');
      else throw e;
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="stack page-narrow">
      <Link to={`/don/${id}`} className="link">← Chi tiết đơn</Link>
      <h1 className="text-h1" style={{ margin: 0 }}>Đánh giá dịch vụ</h1>
      {banner ? <Banner tone="warning">{banner}</Banner> : null}
      {GROUPS.map((g) => (
        <section key={g.key} className="card stack">
          <Stars label={g.label} value={ratings[g.key] ?? 0} onChange={(v) => setRatings((r) => ({ ...r, [g.key]: v }))} />
          {g.key === 'overall' && showError && !ratings.overall ? <p className="field__note field__note--error">Hãy chọn số sao cho trải nghiệm chung.</p> : null}
          <TextArea label={`Nhận xét về ${g.label.toLowerCase()}`} value={comments[g.key] ?? ''} onChange={(e) => setComments((c) => ({ ...c, [g.key]: e.target.value }))} />
        </section>
      ))}
      <BottomActionBar>
        <Button kind="secondary" size="lg" onClick={() => navigate(`/don/${id}`)}>Hủy</Button>
        <Button size="lg" loading={pending} loadingLabel="Đang gửi..." onClick={() => void submit()}>Gửi đánh giá</Button>
      </BottomActionBar>
    </div>
  );
}
