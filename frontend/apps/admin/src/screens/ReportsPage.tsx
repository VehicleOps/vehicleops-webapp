import { Navigate, NavLink, Outlet, useLocation, useSearchParams } from 'react-router';
import { useInternalSession } from '@vehicleops/internal-auth';
import { OperationsReport, ReviewsReport, type PeriodKey } from '@vehicleops/reports';
import { Banner, SkeletonList } from '@vehicleops/ui';
import { ErrorBanner } from '../ErrorBanner';
import { BRANCH_PARAM, useBranches } from '../lib';

/** Mục Báo cáo: hàng tab Vận hành, Đánh giá dịch vụ. Nội dung dùng gói `@vehicleops/reports`, chung với Giám đốc (GD-05). */
export function ReportsLayout() {
  const { search } = useLocation();
  return (
    <div className="stack">
      <h1 className="text-h1" style={{ margin: 0 }}>Báo cáo</h1>
      <nav className="tabs" aria-label="Báo cáo">
        <NavLink to={{ pathname: '/bao-cao/van-hanh', search }} className={({ isActive }) => `tab${isActive ? ' tab--active' : ''}`}>Vận hành</NavLink>
        <NavLink to={{ pathname: '/bao-cao/danh-gia', search }} className={({ isActive }) => `tab${isActive ? ' tab--active' : ''}`}>Đánh giá dịch vụ</NavLink>
      </nav>
      <Outlet />
    </div>
  );
}

export function ReportsIndex() {
  const { search } = useLocation();
  return <Navigate to={{ pathname: 'van-hanh', search }} replace />;
}

export function ReportPage({ reviews = false }: { reviews?: boolean }) {
  const [params, setParams] = useSearchParams();
  const { state } = useInternalSession();
  const query = useBranches();
  if (query.isError) return <ErrorBanner error={query.error} onRetry={() => void query.refetch()} />;
  if (query.isPending || state.status !== 'authenticated') return <SkeletonList rows={4} />;
  const branches = query.data.filter((b) => state.user.branchIds.includes(b.id));
  const branchId = params.get(BRANCH_PARAM) ?? '';
  if (branchId && !branches.some((b) => b.id === branchId)) {
    return <Banner tone="warning">Chi nhánh này không có trong danh sách được quản lý. Hãy chọn lại ở thanh bên.</Banner>;
  }
  const value = params.get('period');
  const period = value === 'today' || value === '7d' || value === 'month' ? value : reviews ? 'month' : '7d';
  function update(key: string, nextValue: string) {
    const next = new URLSearchParams(params);
    if (nextValue) next.set(key, nextValue); else next.delete(key);
    setParams(next);
  }
  const Report = reviews ? ReviewsReport : OperationsReport;
  return <Report branches={branches} filters={{
    branchId, period, onBranch: (id: string) => update(BRANCH_PARAM, id), onPeriod: (p: PeriodKey) => update('period', p),
  }} />;
}
