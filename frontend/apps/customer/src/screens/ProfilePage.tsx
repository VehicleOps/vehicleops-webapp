import { Link, useNavigate } from 'react-router';
import { ChevronRight, LogOut } from 'lucide-react';
import { Button } from '@vehicleops/ui';
import { useSession } from '../session/SessionProvider';

const LINKS = [
  { to: '/tai-khoan/sua', label: 'Chỉnh sửa thông tin' },
  { to: '/tai-khoan/mat-khau', label: 'Đổi mật khẩu' },
  { to: '/tai-khoan/dong-y', label: 'Sự đồng ý dữ liệu cá nhân' },
];

/** KH-17 Hồ sơ tài khoản. */
export function ProfilePage() {
  const { state, logout } = useSession();
  const navigate = useNavigate();
  if (state.status !== 'authenticated') return null;
  const { user } = state;

  async function signOut() {
    // Chuyển về trang chủ trước, để RequireAuth không đẩy sang trang đăng nhập khi phiên vừa hết.
    navigate('/');
    await logout();
  }

  return (
    <div className="stack">
      <h1 className="text-h1" style={{ margin: 0 }}>Tài khoản</h1>
      <div className="detail-layout">
      <section className="card stack" aria-label="Thông tin cơ bản">
        <p className="text-title" style={{ margin: 0 }}>{user.displayName}</p>
        <dl className="kv">
          <dt>Email</dt>
          <dd>{user.email ?? 'Chưa có'}</dd>
          <dt>Số điện thoại</dt>
          <dd>{user.phone ?? 'Chưa có'}</dd>
        </dl>
      </section>
      <nav className="card list" aria-label="Quản lý tài khoản">
        {LINKS.map((l) => (
          <Link key={l.to} to={l.to} className="list__item">
            <span>{l.label}</span>
            <ChevronRight size={20} aria-hidden="true" />
          </Link>
        ))}
      </nav>
      </div>
      <div>
        <Button kind="secondary" onClick={signOut}><LogOut size={20} aria-hidden="true" />Đăng xuất</Button>
      </div>
    </div>
  );
}
