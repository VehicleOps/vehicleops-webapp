import { useEffect, useState } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router';
import { SkeletonList } from '@vehicleops/ui';
import { useInternalSession } from './session';
import { DEV_APP_URLS, HOME_PATH, usableRolesOf } from './roles';
import type { InternalRole } from './roles';

export interface RequireRoleProps {
  /** Phân hệ của ứng dụng đang chạy. */
  role: InternalRole;
  /** Địa chỉ gốc các ứng dụng; mặc định là cổng dev. */
  appUrls?: Record<InternalRole, string>;
}

/**
 * Chặn route theo vai trò (Mục 11.2). Chưa đăng nhập → NB-00, nhớ đường dẫn. Đúng vai trò nhưng phiên đang ở
 * phân hệ khác (tài khoản kiêm nhiệm) → đặt lại phân hệ. Không có vai trò này → /403.
 */
export function RequireRole({ role, appUrls = DEV_APP_URLS }: RequireRoleProps) {
  const { state, switchRole } = useInternalSession();
  const location = useLocation();
  const [switching, setSwitching] = useState<'idle' | 'working' | 'failed'>('idle');
  const user = state.status === 'authenticated' ? state.user : null;
  const usable = user ? usableRolesOf(user) : [];
  const allowed = usable.includes(role);
  const needSwitch = Boolean(user && allowed && user.role !== role);

  useEffect(() => {
    if (!needSwitch || switching !== 'idle') return;
    // Đổi trạng thái trong lời gọi bất đồng bộ, không đồng bộ trong effect.
    void Promise.resolve().then(() => setSwitching('working'));
    switchRole(role).then(() => setSwitching('idle'), () => setSwitching('failed'));
  }, [needSwitch, switching, role, switchRole]);

  if (state.status === 'loading') return <SkeletonList />;
  if (!user) return <Navigate to="/dang-nhap" replace state={{ from: location.pathname + location.search }} />;
  if (!allowed) {
    // Có phân hệ khác dùng được thì chuyển sang đó; không thì NB-00d.
    const other = usable[0];
    if (other) {
      window.location.assign(appUrls[other] + HOME_PATH[other]);
      return <SkeletonList />;
    }
    return <Navigate to="/dang-nhap" replace state={{ unassigned: true }} />;
  }
  if (switching === 'failed') return <Navigate to="/403" replace />;
  if (needSwitch) return <SkeletonList />;
  return <Outlet />;
}
