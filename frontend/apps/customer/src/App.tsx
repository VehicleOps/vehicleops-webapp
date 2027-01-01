import { Link, Route, Routes } from 'react-router';
import { ForbiddenPage, NotFoundPage } from '@vehicleops/ui';
import { AccountLayout } from './layout/AccountLayout';
import { CustomerLayout } from './layout/CustomerLayout';
import { RequireAuth } from './session/RequireAuth';
import { ChangePasswordPage } from './screens/ChangePasswordPage';
import { ConsentPage } from './screens/ConsentPage';
import { EditProfilePage } from './screens/EditProfilePage';
import { ForgotPasswordPage } from './screens/ForgotPasswordPage';
import { HomePage } from './screens/HomePage';
import { LoginPage } from './screens/LoginPage';
import { ModelDetailPage } from './screens/ModelDetailPage';
import { ProfilePage } from './screens/ProfilePage';
import { RegisterPage } from './screens/RegisterPage';
import { ResetPasswordPage } from './screens/ResetPasswordPage';
import { SearchPage } from './screens/SearchPage';
import { BookPage } from './screens/BookPage';
import { BookingResultPage } from './screens/BookingResultPage';
import { CancelResultPage } from './screens/CancelResultPage';
import { ContractPage } from './screens/ContractPage';
import { OrderDetailPage } from './screens/OrderDetailPage';
import { OrdersPage } from './screens/OrdersPage';
import { ExtendPage } from './screens/ExtendPage';
import { IncidentNewPage } from './screens/IncidentNewPage';
import { InspectionViewPage } from './screens/InspectionViewPage';
import { IncidentPage } from './screens/IncidentPage';
import { NotificationsPage } from './screens/NotificationsPage';
import { ReviewPage } from './screens/ReviewPage';

const backToHome = (
  <Link to="/" className="btn btn--primary btn--md">
    Về trang chủ
  </Link>
);

export function App() {
  return (
    <Routes>
      <Route element={<CustomerLayout />}>
        <Route index element={<HomePage />} />
        <Route path="dang-ky" element={<RegisterPage />} />
        <Route path="dang-nhap" element={<LoginPage />} />
        <Route path="quen-mat-khau" element={<ForgotPasswordPage />} />
        <Route path="dat-lai-mat-khau/:token" element={<ResetPasswordPage />} />
        <Route path="tim-xe" element={<SearchPage />} />
        <Route path="mau-xe/:id" element={<ModelDetailPage />} />
        <Route element={<RequireAuth />}>
          <Route path="dat-xe" element={<BookPage />} />
          <Route path="dat-xe/ket-qua/:requestId" element={<BookingResultPage />} />
          <Route path="don" element={<OrdersPage />} />
          <Route path="don/:id" element={<OrderDetailPage />} />
          <Route path="don/:id/bien-ban" element={<InspectionViewPage />} />
          <Route path="don/:id/hop-dong" element={<ContractPage />} />
          <Route path="don/:id/da-huy" element={<CancelResultPage />} />
          <Route path="don/:id/gia-han" element={<ExtendPage />} />
          <Route path="don/:id/su-co/moi" element={<IncidentNewPage />} />
          <Route path="don/:id/danh-gia" element={<ReviewPage />} />
          <Route path="su-co/:id" element={<IncidentPage />} />
          <Route path="thong-bao" element={<NotificationsPage />} />
          <Route element={<AccountLayout />}>
            <Route path="tai-khoan" element={<ProfilePage />} />
            <Route path="tai-khoan/sua" element={<EditProfilePage />} />
            <Route path="tai-khoan/mat-khau" element={<ChangePasswordPage />} />
            <Route path="tai-khoan/dong-y" element={<ConsentPage />} />
          </Route>
        </Route>
        <Route path="403" element={<ForbiddenPage action={backToHome} />} />
        <Route path="*" element={<NotFoundPage action={backToHome} />} />
      </Route>
    </Routes>
  );
}
