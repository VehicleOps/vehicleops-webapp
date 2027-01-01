import { useState } from 'react';
import type { ComponentType, ReactNode } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router';
import { ArrowLeftRight, LogOut, Menu, X } from 'lucide-react';
import { Logo } from '@vehicleops/ui';
import { useInternalSession } from './session';
import { usableRolesOf } from './roles';

export interface ShellItem {
  to: string;
  label: string;
  icon: ComponentType<{ size?: number; 'aria-hidden'?: boolean | 'true' }>;
  /** Số đếm nhỏ cạnh nhãn (ví dụ việc chưa xử lý). */
  count?: number;
  /** Các đường dẫn khác cũng làm mục này sáng (ví dụ tab con của cùng mục). */
  alsoActive?: readonly string[];
}

export interface AdminShellProps {
  /** Tên phân hệ trên thanh trên điện thoại và nhãn thanh bên (ví dụ "Quản trị"). */
  title: string;
  /** Tên vai trò hiện sau tên người dùng (ví dụ "Quản lý vận hành"). */
  roleLabel: string;
  items: readonly ShellItem[];
  /** Thêm vào đường dẫn mục (ví dụ `?branch=...`). */
  search?: string;
  /** Bộ chọn chi nhánh của Quản trị; các phân hệ khác bỏ trống. */
  extra?: ReactNode;
  /** Dòng phạm vi ở chân thanh bên. */
  scopeNote: string;
}

/**
 * Khung Quản trị dùng chung cho bốn phân hệ nội bộ (CLAUDE.md Mục 5.3 đến 5.5): thanh bên 256 px, đổi phân hệ khi kiêm nhiệm,
 * đăng xuất; điện thoại là thanh trên 56 px và menu trượt.
 */
export function AdminShell({ title, roleLabel, items, search = '', extra, scopeNote }: AdminShellProps) {
  const { state, logout } = useInternalSession();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [menu, setMenu] = useState(false);
  const [busy, setBusy] = useState(false);
  const user = state.status === 'authenticated' ? state.user : null;
  const canSwitch = user ? usableRolesOf(user).length > 1 : false;

  async function signOut() {
    setBusy(true);
    navigate('/dang-nhap');
    await logout();
  }

  const side = (
    <>
      <div>
        <Logo onDark height={32} />
        <p className="text-small text-muted" style={{ margin: 0 }}>{user ? `${user.displayName}, ${roleLabel}` : ''}</p>
      </div>
      {extra}
      <nav className="stack" style={{ gap: 'var(--space-1)' }} aria-label={`Điều hướng ${title}`}>
        {items.map(({ to, label, icon: Icon, count, alsoActive }) => (
          <NavLink key={to} to={`${to}${search}`} className={({ isActive }) => `adm-nav-link${isActive || alsoActive?.some((p) => pathname.startsWith(p)) ? ' active' : ''}`} onClick={() => setMenu(false)}>
            <Icon size={24} aria-hidden="true" /><span style={{ flex: 1 }}>{label}</span>
            {count ? <span className="adm-count" aria-label={`${count} việc chưa xử lý`}>{count}</span> : null}
          </NavLink>
        ))}
      </nav>
      <div className="adm-side__foot">
        <p className="text-small text-muted" style={{ margin: 0 }}>{scopeNote}</p>
        {canSwitch ? <button type="button" className="adm-nav-link" onClick={() => navigate('/dang-nhap')}><ArrowLeftRight size={24} aria-hidden="true" />Đổi phân hệ</button> : null}
        <button type="button" className="adm-nav-link" disabled={busy} onClick={() => void signOut()}><LogOut size={24} aria-hidden="true" />Đăng xuất</button>
      </div>
    </>
  );

  return (
    <div className="adm-shell">
      <header className="adm-topbar">
        <div>
          <p className="text-h2" style={{ margin: 0 }}>{title}</p>
          <p className="text-small text-muted" style={{ margin: 0 }}>{user?.displayName}</p>
        </div>
        <button type="button" className="adm-iconbtn" aria-label="Mở menu" onClick={() => setMenu(true)}><Menu size={24} aria-hidden="true" /></button>
      </header>
      <aside className="adm-side" aria-label={`Thanh bên ${title}`}>{side}</aside>
      {menu ? (
        <div className="scrim scrim--start" onMouseDown={(e) => e.target === e.currentTarget && setMenu(false)}>
          <aside className="adm-menu" aria-label={`Menu ${title}`}>
            <button type="button" className="adm-iconbtn" aria-label="Đóng menu" onClick={() => setMenu(false)}><X size={24} aria-hidden="true" /></button>
            {side}
          </aside>
        </div>
      ) : null}
      <main className="adm-main"><Outlet /></main>
    </div>
  );
}
