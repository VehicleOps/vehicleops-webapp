import { NavLink, Outlet, useSearchParams } from 'react-router';
import { OperationsReport, ReviewsReport } from '@vehicleops/reports';
import { BRANCH_PARAM, useBranches } from '../lib';

/** Mục Báo cáo: hàng tab Vận hành, Đánh giá dịch vụ. Nội dung dùng gói `@vehicleops/reports`, chung với Giám đốc (GD-05). */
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

export function OperationsReportPage() {
  const [params] = useSearchParams();
  const branches = useBranches();
  return branches.data ? <OperationsReport branches={branches.data} initialBranchId={params.get(BRANCH_PARAM) ?? ''} /> : null;
}

export function ReviewsReportPage() {
  const [params] = useSearchParams();
  const branches = useBranches();
  return branches.data ? <ReviewsReport branches={branches.data} initialBranchId={params.get(BRANCH_PARAM) ?? ''} /> : null;
}
