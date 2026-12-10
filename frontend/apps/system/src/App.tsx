import { Link, Navigate, Route, Routes } from 'react-router';
import { InternalLoginPage, RequireRole } from '@vehicleops/internal-auth';
import { ForbiddenPage, NotFoundPage } from '@vehicleops/ui';
import { AccountsPage } from './screens/AccountsPage';
import { AuditPage } from './screens/AuditPage';
import { BranchesPage } from './screens/BranchesPage';
import { ServicesLayout } from './screens/IntegrationPage';
import { SystemShell } from './screens/SystemShell';

const backToHome = <Link to="/tai-khoan" className="btn btn--primary btn--md">Về trang chính</Link>;

export function App() {
  return (
    <Routes>
      <Route path="/dang-nhap" element={<InternalLoginPage appRole="IT_ADMIN" />} />
      <Route element={<RequireRole role="IT_ADMIN" />}>
        <Route element={<SystemShell />}>
          <Route path="/" element={<Navigate to="/tai-khoan" replace />} />
          <Route path="/tai-khoan" element={<AccountsPage />} />
          <Route path="/chi-nhanh" element={<BranchesPage />} />
          <Route path="/dich-vu" element={<Navigate to="/dich-vu/vnpay" replace />} />
          <Route path="/dich-vu/vnpay" element={<ServicesLayout provider="vnpay" />} />
          <Route path="/dich-vu/email" element={<ServicesLayout provider="email" />} />
          <Route path="/dich-vu/llm" element={<ServicesLayout provider="llm" />} />
          <Route path="/nhat-ky" element={<AuditPage />} />
          <Route path="/403" element={<ForbiddenPage action={backToHome} />} />
          <Route path="*" element={<NotFoundPage action={backToHome} />} />
        </Route>
      </Route>
    </Routes>
  );
}
