import { NavLink, Outlet } from 'react-router';

const TABS = [
  { to: '/su-co/danh-sach', label: 'Danh sách sự cố' },
  { to: '/su-co/vi-pham', label: 'Vi phạm giao thông' },
  { to: '/su-co/phan-cong', label: 'Phân công' },
];

/** Mục Sự cố: hàng tab ngang ngay dưới tiêu đề trang (Mục 5.3). */
export function IncidentsLayout() {
  return (
    <div className="stack">
      <h1 className="text-h1" style={{ margin: 0 }}>Sự cố</h1>
      <nav className="tabs" aria-label="Sự cố">
        {TABS.map((t) => <NavLink key={t.to} to={t.to} className={({ isActive }) => `tab${isActive ? ' tab--active' : ''}`}>{t.label}</NavLink>)}
      </nav>
      <Outlet />
    </div>
  );
}
