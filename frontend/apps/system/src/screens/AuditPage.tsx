import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { internalApi } from '@vehicleops/internal-auth';
import { DataTable, EmptyState, Select, SkeletonList, TextInput } from '@vehicleops/ui';
import { ErrorBanner } from '../ErrorBanner';
import { Button } from '@vehicleops/ui';
import { ROLE_LABEL, type InternalRole } from '@vehicleops/internal-auth';
import type { AuditEvent, ListResponse } from '../types';

const ENTITY_LABEL: Record<string, string> = {
  Account: 'Tài khoản', Integration: 'Dịch vụ bên ngoài', PolicyParameter: 'Tham số chính sách', TermsVersion: 'Văn bản điều khoản', RentalOrder: 'Đơn thuê',
  Vehicle: 'Phương tiện', Incident: 'Sự cố', Inspection: 'Biên bản kiểm tra', Deposit: 'Tiền cọc', MaintenanceOrder: 'Lệnh bảo dưỡng', ShiftHandover: 'Bàn giao ca',
};
const entityLabel = (t: string) => ENTITY_LABEL[t] ?? 'Đối tượng khác';
const ACTION_LABEL: Record<string, string> = { LOCK: 'Khóa tài khoản', UNLOCK: 'Mở khóa tài khoản', PASSWORD_RESET_SENT: 'Gửi liên kết đặt lại mật khẩu' };
const fmt = (iso: string) => new Intl.DateTimeFormat('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', year: 'numeric', hour12: false }).format(new Date(iso)).replace(/^(.*), (.*)$/, '$1 $2');

/** HT-10 Nhật ký thay đổi: chỉ đọc; lọc và phân trang phía máy chủ. */
export function AuditPage() {
  const [type, setType] = useState('');
  const [actor, setActor] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [page, setPage] = useState(1);
  const reset = <T,>(set: (v: T) => void) => (v: T) => { set(v); setPage(1); };
  const query = useQuery({
    queryKey: ['audit-events', type, actor.trim(), from, to, page],
    queryFn: async () => (await internalApi.get<ListResponse<AuditEvent>>('/audit-events', {
      query: { page, pageSize: 20, ...(type && { entityType: type }), ...(actor.trim() && { actorId: actor.trim() }), ...(from && { from }), ...(to && { to }) },
    })).data,
    placeholderData: (prev) => prev,
  });
  const rows = query.data?.items ?? [];
  const total = query.data?.meta?.total ?? rows.length;
  return (
    <div className="stack">
      <h1 className="text-h1" style={{ margin: 0 }}>Nhật ký thay đổi</h1>
      <div className="filter-bar">
        <TextInput label="Mã người thực hiện" value={actor} onChange={(e) => reset(setActor)(e.target.value)} />
        <Select label="Loại đối tượng" value={type} onChange={(e) => reset(setType)(e.target.value)}>
          <option value="">Tất cả</option>
          {Object.entries(ENTITY_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </Select>
        <TextInput label="Từ ngày" type="date" value={from} onChange={(e) => reset(setFrom)(e.target.value)} />
        <TextInput label="Đến ngày" type="date" value={to} onChange={(e) => reset(setTo)(e.target.value)} />
      </div>
      <ErrorBanner error={query.error} onRetry={() => void query.refetch()} />
      {query.isPending ? <SkeletonList rows={6} /> : null}
      {query.isSuccess && rows.length === 0 ? <EmptyState title="Chưa có thay đổi nào" body="Không có bản ghi phù hợp với bộ lọc." /> : null}
      {rows.length > 0 ? (
        <DataTable caption="Nhật ký thay đổi" rows={rows} rowKey={(e) => `${e.at}-${e.entityType}-${e.entityId}-${e.transition}-${e.to ?? ''}`}
          columns={[
            { key: 'at', header: 'Thời điểm', render: (e) => fmt(e.at) },
            { key: 'actor', header: 'Người thực hiện', render: (e) => (e.actorName ? `${e.actorName} (${e.actor})` : e.actor) },
            { key: 'role', header: 'Vai trò', render: (e) => (e.actorRole ? (ROLE_LABEL[e.actorRole as InternalRole] ?? '—') : '—') },
            { key: 'type', header: 'Đối tượng', render: (e) => `${entityLabel(e.entityType)} ${e.entityId}` },
            { key: 'act', header: 'Hành động', render: (e) => ACTION_LABEL[e.transition] ?? (e.transition === '-' ? 'Cập nhật cấu hình' : 'Chuyển trạng thái') },
            { key: 'chg', header: 'Trước → sau', render: (e) => `${e.from ?? '—'} → ${e.to ?? '—'}` },
          ]} />
      ) : null}
      <div className="row" style={{ justifyContent: 'flex-end' }}>
        <span className="text-small text-muted">Trang {page} · {total} bản ghi</span>
        <Button kind="secondary" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Trang trước</Button>
        <Button kind="secondary" disabled={page * 20 >= total} onClick={() => setPage((p) => p + 1)}>Trang sau</Button>
      </div>
    </div>
  );
}

