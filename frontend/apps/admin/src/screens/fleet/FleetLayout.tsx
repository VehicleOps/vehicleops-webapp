import { NavLink, Outlet } from 'react-router';

const TABS = [
  { to: '/doi-xe/phuong-tien', label: 'Phương tiện' },
  { to: '/doi-xe/mau-xe', label: 'Mẫu xe' },
  { to: '/doi-xe/bang-gia', label: 'Bảng giá, mức cọc' },
  { to: '/doi-xe/bao-duong', label: 'Lệnh bảo dưỡng' },
  { to: '/doi-xe/lich', label: 'Lịch phân bổ' },
];

/** Mục Đội xe: hàng tab ngang ngay dưới tiêu đề trang (Mục 5.3). */
export function FleetLayout() {
  return (
    <div className="stack">
      <h1 className="text-h1" style={{ margin: 0 }}>Đội xe</h1>
      <nav className="tabs" aria-label="Đội xe">
        {TABS.map((t) => <NavLink key={t.to} to={t.to} className={({ isActive }) => `tab${isActive ? ' tab--active' : ''}`}>{t.label}</NavLink>)}
      </nav>
      <Outlet />
    </div>
  );
}
