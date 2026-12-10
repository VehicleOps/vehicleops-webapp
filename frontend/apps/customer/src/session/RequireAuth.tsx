import { Navigate, Outlet, useLocation } from 'react-router';
import { SkeletonList } from '@vehicleops/ui';
import { useSession } from './SessionProvider';

/** Trang cần đăng nhập: chưa có phiên thì về KH-02 và nhớ đường dẫn để quay lại (Mục 11.1). */
export function RequireAuth() {
  const { state } = useSession();
  const location = useLocation();
  if (state.status === 'loading') return <SkeletonList />;
  if (state.status === 'anonymous') {
    return <Navigate to="/dang-nhap" replace state={{ from: location.pathname + location.search }} />;
  }
  return <Outlet />;
}
