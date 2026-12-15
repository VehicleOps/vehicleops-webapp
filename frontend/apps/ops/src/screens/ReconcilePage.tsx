import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { internalApi } from '@vehicleops/internal-auth';
import { Banner, BottomActionBar, Button, SkeletonList } from '@vehicleops/ui';
import { inspectionItemLabel } from '@vehicleops/domain';
import { InspectionPhotos } from './InspectionPhotos';
import { ErrorBanner } from '../ErrorBanner';
import { GROUP_LABEL } from '../inspection';
import type { Group } from '../inspection';

interface Diff { differences: { group: string; code: string; before: string; after: string; note: string | null; photoFileIds: string[] }[]; odoDelta: number | null }
const COND: Record<string, string> = { OK: 'Bình thường', DAMAGED: 'Hư hỏng' };

/**
 * TN-13 Kết quả đối chiếu biên bản nhận lại với biên bản bàn giao. Hư hỏng được hệ thống ghi nhận thành sự cố
 * (mock tự tạo); giao diện báo và dẫn tới danh sách sự cố, rồi sang quyết toán.
 */
export function ReconcilePage() {
  const { id = '' } = useParams();
  const [params] = useSearchParams();
  const inspectionId = params.get('bb') ?? '';
  const navigate = useNavigate();
  const query = useQuery({
    queryKey: ['inspections', inspectionId, 'diff'],
    queryFn: async () => (await internalApi.get<Diff>(`/inspections/${inspectionId}/diff`)).data,
  });
  if (query.isPending) return <SkeletonList rows={3} />;
  if (query.isError) return <ErrorBanner error={query.error} onRetry={() => void query.refetch()} />;
  const { differences, odoDelta } = query.data;
  return (
    <div className="stack">
      <Link to={`/don/${id}`} className="link">← Đơn {id}</Link>
      <h1 className="text-h1" style={{ margin: 0 }}>Kết quả đối chiếu</h1>
      {odoDelta !== null ? <p style={{ margin: 0 }}>Khách đã đi {odoDelta} km trong lượt thuê.</p> : null}
      {differences.length === 0 ? (
        <Banner tone="good">Không phát hiện khác biệt so với biên bản bàn giao.</Banner>
      ) : (
        <>
          <Banner tone="attention" action={<Link to="/su-co" className="btn btn--secondary btn--md">Xem sự cố</Link>}>
            Phát hiện {differences.length} khác biệt. Mỗi khác biệt hư hỏng đã được ghi nhận thành sự cố để xác minh; khoản khấu trừ chỉ áp dụng sau khi sự cố được xử lý.
          </Banner>
          <section className="card" aria-label="Khác biệt">
            <table className="diff-table">
              <thead><tr><th>Mục</th><th>Lúc giao</th><th>Lúc nhận lại</th><th>Ảnh</th></tr></thead>
              <tbody>
                {differences.map((d) => (
                  <tr key={`${d.group}-${d.code}`} className="diff-table__changed">
                    <td>{GROUP_LABEL[d.group as Group] ?? d.group} · {inspectionItemLabel(d.code)}{d.note ? ` (${d.note})` : ''}</td>
                    <td>{COND[d.before] ?? d.before}</td><td>{COND[d.after] ?? d.after}</td><td><InspectionPhotos ids={d.photoFileIds ?? []} label={inspectionItemLabel(d.code)} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        </>
      )}
      <BottomActionBar><Button size="lg" onClick={() => navigate(`/don/${id}/quyet-toan`)}>Tiếp: quyết toán</Button></BottomActionBar>
    </div>
  );
}
