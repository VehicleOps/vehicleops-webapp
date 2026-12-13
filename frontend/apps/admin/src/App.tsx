import { Link, Navigate, Route, Routes } from 'react-router';
import { InternalLoginPage, RequireRole } from '@vehicleops/internal-auth';
import { ForbiddenPage, NotFoundPage } from '@vehicleops/ui';
import { AdminLayout } from './layout/AdminLayout';
import { OperationsReportPage, ReportsLayout, ReviewsReportPage } from './screens/ReportsPage';
import { AssignPage } from './screens/incidents/AssignPage';
import { ProposalPage } from './screens/ProposalPane';
import { IncidentListPage } from './screens/incidents/IncidentListPage';
import { IncidentsLayout } from './screens/incidents/IncidentsLayout';
import { TrafficViolationPage } from './screens/incidents/TrafficViolationPage';
import { FleetLayout } from './screens/fleet/FleetLayout';
import { MaintenancePage } from './screens/fleet/MaintenancePage';
import { ModelsPage } from './screens/fleet/ModelsPage';
import { PricesPage } from './screens/fleet/PricesPage';
import { SchedulePage } from './screens/fleet/SchedulePage';
import { VehicleDetailPage } from './screens/fleet/VehicleDetailPage';
import { VehiclesPage } from './screens/fleet/VehiclesPage';
import { HandoverResolvePage } from './screens/HandoverResolvePage';
import { InboxPage } from './screens/InboxPage';
import { OrderDetailPage } from './screens/OrderDetailPage';
import { OrdersPage } from './screens/OrdersPage';
import { DepositsPage } from './screens/DepositsPage';
import { OrderSwapPage } from './screens/OrderSwapPage';
import { ShiftsPage } from './screens/ShiftsPage';

const backToHome = (
  <Link to="/hop-thu" className="btn btn--primary btn--md">
    Về trang chính
  </Link>
);

export function App() {
  return (
    <Routes>
      <Route path="/dang-nhap" element={<InternalLoginPage appRole="ROM" />} />
      <Route element={<RequireRole role="ROM" />}>
        <Route path="/" element={<Navigate to="/hop-thu" replace />} />
        <Route element={<AdminLayout />}>
          <Route path="/hop-thu/:itemId?" element={<InboxPage />} />
          <Route path="/don" element={<OrdersPage />} />
          <Route path="/don/tien-coc" element={<DepositsPage />} />
          <Route path="/don/:id" element={<OrderDetailPage />} />
          <Route path="/don/:id/doi-xe" element={<OrderSwapPage />} />
          <Route path="/ca" element={<ShiftsPage />} />
          <Route path="/ca/:id" element={<HandoverResolvePage />} />
          <Route path="/doi-xe" element={<FleetLayout />}>
            <Route index element={<Navigate to="phuong-tien" replace />} />
            <Route path="phuong-tien" element={<VehiclesPage />} />
            <Route path="phuong-tien/:id" element={<VehicleDetailPage />} />
            <Route path="mau-xe" element={<ModelsPage />} />
            <Route path="bang-gia" element={<PricesPage />} />
            <Route path="bao-duong" element={<MaintenancePage />} />
            <Route path="lich" element={<SchedulePage />} />
          </Route>
          <Route path="/su-co" element={<IncidentsLayout />}>
            <Route index element={<Navigate to="danh-sach" replace />} />
            <Route path="danh-sach" element={<IncidentListPage />} />
            <Route path=":id/xet-duyet" element={<ProposalPage />} />
            <Route path="vi-pham" element={<TrafficViolationPage />} />
            <Route path="phan-cong" element={<AssignPage />} />
          </Route>
          <Route path="/bao-cao" element={<ReportsLayout />}>
            <Route index element={<Navigate to="van-hanh" replace />} />
            <Route path="van-hanh" element={<OperationsReportPage />} />
            <Route path="danh-gia" element={<ReviewsReportPage />} />
          </Route>
          <Route path="/403" element={<ForbiddenPage action={backToHome} />} />
          <Route path="*" element={<NotFoundPage action={backToHome} />} />
        </Route>
      </Route>
    </Routes>
  );
}
