import { Link, Navigate, Route, Routes } from 'react-router';
import { InternalLoginPage, RequireRole } from '@vehicleops/internal-auth';
import { ForbiddenPage, NotFoundPage } from '@vehicleops/ui';
import { HistoryPage } from './screens/HistoryPage';
import { ParamsPage } from './screens/ParamsPage';
import { PolicyLayout } from './screens/PolicyLayout';
import { PolicyShell } from './screens/PolicyShell';
import { OperationsPage, ReportsLayout, ReviewsPage } from './screens/ReportsPage';
import { TermsPage } from './screens/TermsPage';

const backToHome = (
  <Link to="/tham-so" className="btn btn--primary btn--md">
    Về trang chính
  </Link>
);

export function App() {
  return (
    <Routes>
      <Route path="/dang-nhap" element={<InternalLoginPage appRole="GIAM_DOC" />} />
      <Route element={<RequireRole role="GIAM_DOC" />}>
        <Route path="/" element={<Navigate to="/tham-so" replace />} />
        <Route element={<PolicyShell />}>
          <Route element={<PolicyLayout />}>
            <Route path="/tham-so" element={<ParamsPage group="BUSINESS" />} />
            <Route path="/tham-so-ai" element={<ParamsPage group="AI" />} />
            <Route path="/dieu-khoan" element={<TermsPage />} />
          </Route>
          <Route path="/lich-su" element={<HistoryPage />} />
          <Route path="/bao-cao" element={<ReportsLayout />}>
            <Route index element={<Navigate to="van-hanh" replace />} />
            <Route path="van-hanh" element={<OperationsPage />} />
            <Route path="danh-gia" element={<ReviewsPage />} />
          </Route>
          <Route path="/403" element={<ForbiddenPage action={backToHome} />} />
          <Route path="*" element={<NotFoundPage action={backToHome} />} />
        </Route>
      </Route>
    </Routes>
  );
}
