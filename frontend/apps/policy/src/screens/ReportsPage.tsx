import { NavLink, Outlet } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { OperationsReport, ReviewsReport } from '@vehicleops/reports';
import type { BranchLite } from '@vehicleops/reports';
import { internalApi } from '@vehicleops/internal-auth';

/** GD-05 Báo cáo chỉ xem: cùng nội dung QT-18 và QT-19, không có liên kết sang màn thao tác của ROM. */
export function ReportsLayout() {
  return (
    <div className="stack">
      <h1 className="text-h1" style={{ margin: 0 }}>Báo cáo</h1>
      <nav className="tabs" aria-label="Báo cáo">
        <NavLink to="/bao-cao/van-hanh" className={({ isActive }) => `tab${isActive ? ' tab--active' : ''}`}>Vận hành</NavLink>
        <NavLink to="/bao-cao/danh-gia" className={({ isActive }) => `tab${isActive ? ' tab--active' : ''}`}>Đánh giá dịch vụ</NavLink>
      </nav>
      <Outlet />
    </div>
  );
}

function useBranchList() {
  return useQuery({
    queryKey: ['branches'],
    queryFn: async () => (await internalApi.get<{ items: BranchLite[] }>('/branches', { anonymous: true })).data.items,
  });
}

export function OperationsPage() {
  const branches = useBranchList();
  return branches.data ? <OperationsReport branches={branches.data} /> : null;
}

export function ReviewsPage() {
  const branches = useBranchList();
  return branches.data ? <ReviewsReport branches={branches.data} /> : null;
}
