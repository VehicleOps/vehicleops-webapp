import { NavLink, Outlet, useLocation, useNavigate } from 'react-router';
import { ChevronRight, LogOut } from 'lucide-react';
import { Button } from '@vehicleops/ui';
import { useSession } from '../session/SessionProvider';

const LINKS = [
  { to: '/tai-khoan/sua', label: 'Chỉnh sửa thông tin' },
  { to: '/tai-khoan/mat-khau', label: 'Đổi mật khẩu' },
  { to: '/tai-khoan/dong-y', label: 'Sự đồng ý dữ liệu cá nhân' },
];

/** Khung tài khoản: từ 1024 px điều hướng ở cột trái. Hẹp hơn, điều hướng chỉ hiện ở trang Tài khoản. */
export function AccountLayout() {
  const { state, logout } = useSession();
  const navigate = useNavigate();
  const root = useLocation().pathname === '/tai-khoan';
  if (state.status !== 'authenticated') return null;

  async function signOut() {
    // Chuyển về trang chủ trước, để RequireAuth không đẩy sang trang đăng nhập khi phiên vừa hết.
    navigate('/');
    await logout();
  }

  return (
    <div className={`account${root ? ' account--root' : ''}`}>
      <div className="account__side stack">
        <nav className="account__nav" aria-label="Quản lý tài khoản">
          {LINKS.map((l) => (
            <NavLink key={l.to} to={l.to} className="list__item">
              <span>{l.label}</span>
              <ChevronRight size={20} aria-hidden="true" />
            </NavLink>
          ))}
        </nav>
        <div>
          <Button kind="secondary" onClick={signOut}><LogOut size={20} aria-hidden="true" />Đăng xuất</Button>
        </div>
      </div>
      <div className="account__main">
        <Outlet />
      </div>
    </div>
  );
}
