import { Link, Navigate, Route, Routes } from 'react-router';
import { InternalLoginPage, RequireRole } from '@vehicleops/internal-auth';
import { ForbiddenPage, NotFoundPage } from '@vehicleops/ui';
import { OpsLayout } from './layout/OpsLayout';
import { AcceptHandoverPage } from './screens/AcceptHandoverPage';
import { CashPage } from './screens/CashPage';
import { CreateOrderPage } from './screens/CreateOrderPage';
import { CustomerConfirmPage } from './screens/CustomerConfirmPage';
import { DocumentsPage } from './screens/DocumentsPage';
import { ExtendOrderPage } from './screens/ExtendOrderPage';
import { HandoverPage } from './screens/HandoverPage';
import { IncidentDetailPage } from './screens/IncidentDetailPage';
import { IncidentListPage } from './screens/IncidentListPage';
import { IncidentNewPage } from './screens/IncidentNewPage';
import { InspectionPage } from './screens/InspectionPage';
import { MaintenancePage } from './screens/MaintenancePage';
import { MyShiftPage } from './screens/MyShiftPage';
import { OrderDetailPage } from './screens/OrderDetailPage';
import { PreHandoverPage } from './screens/PreHandoverPage';
import { ReadinessPage } from './screens/ReadinessPage';
import { ReconcilePage } from './screens/ReconcilePage';
import { ReturnPage } from './screens/ReturnPage';
import { SettlementPage } from './screens/SettlementPage';
import { TimelinePage } from './screens/TimelinePage';
import { WorkTodayPage } from './screens/WorkTodayPage';
import { UnsyncedNotice } from './UnsyncedNotice';

const backToHome = (
  <Link to="/ca" className="btn btn--primary btn--md">
    Về trang chính
  </Link>
);

export function App() {
  return (
    <Routes>
      <Route path="/dang-nhap" element={<InternalLoginPage appRole="NVVH" notice={<UnsyncedNotice />} />} />
      <Route element={<RequireRole role="NVVH" />}>
        <Route element={<OpsLayout />}>
          <Route path="/" element={<Navigate to="/ca" replace />} />
          <Route path="/ca" element={<MyShiftPage />} />
          <Route path="/viec-hom-nay" element={<WorkTodayPage />} />
          <Route path="/don/:id" element={<OrderDetailPage />} />
          <Route path="/don/:id/dong-thoi-gian" element={<TimelinePage />} />
          <Route path="/don/:id/giao-xe/kiem-tra" element={<PreHandoverPage />} />
          <Route path="/don/:id/giao-xe/giay-to" element={<DocumentsPage />} />
          <Route path="/don/:id/thu-tien" element={<CashPage />} />
          <Route path="/don/:id/nhan-lai" element={<ReturnPage />} />
          <Route path="/don/:id/doi-chieu" element={<ReconcilePage />} />
          <Route path="/don/:id/quyet-toan" element={<SettlementPage />} />
          <Route path="/bien-ban/:id" element={<InspectionPage />} />
          <Route path="/bien-ban/:id/xac-nhan" element={<CustomerConfirmPage />} />
          <Route path="/xe/:id/san-sang" element={<ReadinessPage />} />
          <Route path="/su-co" element={<IncidentListPage />} />
          <Route path="/su-co/moi" element={<IncidentNewPage />} />
          <Route path="/su-co/:id" element={<IncidentDetailPage />} />
          <Route path="/bao-duong/:id" element={<MaintenancePage />} />
          <Route path="/ca/ban-giao" element={<HandoverPage />} />
          <Route path="/ca/tiep-nhan/:id" element={<AcceptHandoverPage />} />
          <Route path="/tao-don" element={<CreateOrderPage />} />
          <Route path="/don/:id/gia-han" element={<ExtendOrderPage />} />
          <Route path="/403" element={<ForbiddenPage action={backToHome} />} />
          <Route path="*" element={<NotFoundPage action={backToHome} />} />
        </Route>
      </Route>
    </Routes>
  );
}
