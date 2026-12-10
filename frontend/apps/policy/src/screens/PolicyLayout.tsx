import { NavLink, Outlet } from 'react-router';
import { Link } from 'react-router';

const TABS = [
  { to: '/tham-so', label: 'Tham số chính sách' },
  { to: '/tham-so-ai', label: 'Tham số AI' },
  { to: '/dieu-khoan', label: 'Văn bản điều khoản' },
];

/** Trang Chính sách, tham số: tiêu đề, nút "Lịch sử thay đổi" và hàng tab (GD-01 đến GD-03). */
export function PolicyLayout() {
  return (
    <div className="stack">
      <div className="row row--between">
        <h1 className="text-h1" style={{ margin: 0 }}>Chính sách, tham số</h1>
        <Link to="/lich-su" className="btn btn--secondary btn--md">Lịch sử thay đổi</Link>
      </div>
      <nav className="tabs" aria-label="Chính sách">
        {TABS.map((t) => <NavLink key={t.to} to={t.to} className={({ isActive }) => `tab${isActive ? ' tab--active' : ''}`}>{t.label}</NavLink>)}
      </nav>
      <Outlet />
    </div>
  );
}
