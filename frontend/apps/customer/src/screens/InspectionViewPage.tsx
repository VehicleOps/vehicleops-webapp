import { Fragment } from 'react';
import { Link, useParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { inspectionConditionLabel, inspectionGroupLabel, inspectionItemLabel, statusPresentation } from '@vehicleops/domain';
import { Banner, Button, EmptyState, SkeletonList, StatusBadge } from '@vehicleops/ui';
import { api } from '../api/client';
import type { InspectionView, Order } from '../api/types';
import { FilePhotos } from '../FilePhotos';

/** KH-10e Biên bản bàn giao (chỉ xem). Mã biên bản lấy từ `pickupInspectionId` của đơn (Mục 19.28, C-60); khách xác nhận biên bản tại quầy (TN-03), không sửa ở đây. */
export function InspectionViewPage() {
  const { id = '' } = useParams();
  const query = useQuery({
    queryKey: ['orders', id, 'handover-inspection'],
    queryFn: async () => {
      const order = (await api.get<Order>(`/rental-orders/${id}`)).data;
      const inspectionId = order.pickupInspectionId ?? order.handoverInspectionId;
      if (!inspectionId) return null;
      return (await api.get<InspectionView>(`/inspections/${inspectionId}`)).data;
    },
  });

  const back = <Link to={`/don/${id}`} className="link">← Chi tiết đơn</Link>;
  if (query.isPending) return <div className="stack page-narrow">{back}<SkeletonList rows={4} /></div>;
  if (query.isError) {
    return (
      <div className="stack page-narrow">
        {back}
        <Banner tone="warning" action={<Button kind="secondary" onClick={() => void query.refetch()}>Thử lại</Button>}>
          Mất kết nối. Thao tác chưa được gửi; thử lại khi có mạng.
        </Banner>
      </div>
    );
  }
  const inspection = query.data;
  if (!inspection) {
    return <div className="stack page-narrow">{back}<EmptyState title="Chưa có biên bản bàn giao" body="Biên bản được lập khi nhân viên giao xe cho bạn." /></div>;
  }
  const st = statusPresentation('Inspection', inspection.status);
  const groups = inspection.groups.length ? inspection.groups : Object.keys(inspection.sections);
  return (
    <div className="stack page-narrow">
      {back}
      <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
        <h1 className="text-h1" style={{ margin: 0 }}>Biên bản bàn giao</h1>
        <StatusBadge tone={st.tone} label={st.label} />
      </div>
      {groups.map((g) => {
        const s = inspection.sections[g] ?? {};
        const photoIds = s.photoFileIds ?? [];
        return (
          <section key={g} className="card stack" aria-label={inspectionGroupLabel(g)}>
            <h2 className="text-title" style={{ margin: 0 }}>{inspectionGroupLabel(g)}</h2>
            <dl className="kv">
              {s.odo !== undefined ? <><dt>Số km</dt><dd>{s.odo.toLocaleString('vi-VN')} km</dd></> : null}
              {s.energyLevel !== undefined ? <><dt>Mức nhiên liệu hoặc pin</dt><dd>{s.energyLevel}%</dd></> : null}
              {(s.items ?? []).map((it) => (
                <Fragment key={it.code}><dt>{inspectionItemLabel(it.code)}</dt><dd>{inspectionConditionLabel(it.condition)}{it.note ? `: ${it.note}` : ''}</dd></Fragment>
              ))}
            </dl>
            {photoIds.length > 0 ? <FilePhotos fileIds={photoIds} label="Ảnh" /> : null}
          </section>
        );
      })}
    </div>
  );
}
