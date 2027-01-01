import { useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router';
import { ArrowLeftRight, CalendarClock, ClipboardList, LogOut, PlusCircle, TriangleAlert } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { Logo, SyncBadge, useServerEvents } from '@vehicleops/ui';
import { internalApi, useInternalSession, usableRolesOf } from '@vehicleops/internal-auth';
import { useSyncQueue } from '@vehicleops/offline';
import { bindOpsUser, opsQueue } from '../offline';
import { clearApiCache } from '../pwa';
import { useBranchName } from '../lib';

/** Bốn mục của Tác nghiệp (CLAUDE.md Mục 5.2): thanh bên trên máy tính, tab đáy trên điện thoại. */
const ITEMS = [
  { to: '/viec-hom-nay', label: 'Việc hôm nay', icon: ClipboardList },
  { to: '/tao-don', label: 'Tạo đơn', icon: PlusCircle },
  { to: '/ca', label: 'Ca của tôi', icon: CalendarClock },
  { to: '/su-co', label: 'Sự cố', icon: TriangleAlert },
] as const;

const TITLES: [string, string][] = [
  ['/viec-hom-nay', 'Việc hôm nay'],
  ['/tao-don', 'Tạo đơn hộ'],
  ['/ca', 'Ca của tôi'],
  ['/su-co', 'Sự cố'],
];

/** Màn danh sách và màn hai cột dùng hết bề rộng; màn biểu mẫu giữ 760 px, căn trái. */
const WIDE = /^\/(viec-hom-nay|su-co|ca|ca\/ban-giao|don\/[^/]+|don\/[^/]+\/giao-xe\/kiem-tra|bien-ban\/[^/]+)$/;

export function OpsLayout() {
  const { state, logout } = useInternalSession();
  const queryClient = useQueryClient();
  useServerEvents(internalApi, () => void queryClient.invalidateQueries(), state.status === 'authenticated');
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const { pending, online } = useSyncQueue(opsQueue);
  const [busy, setBusy] = useState(false);
  const user = state.status === 'authenticated' ? state.user : null;
  // Chọn kho ngoại tuyến của tài khoản này trước khi các màn con đọc hàng đợi.
  if (user) bindOpsUser(user.id);
  const branch = useBranchName(user?.branchIds[0]);
  const title = TITLES.find(([p]) => pathname === p || pathname.startsWith(`${p}/`))?.[1] ?? 'Tác nghiệp';
  const canSwitch = user ? usableRolesOf(user).length > 1 : false;

  async function signOut() {
    setBusy(true);
    navigate('/dang-nhap');
    await clearApiCache();
    await logout();
  }

  return (
    <div className="ops-shell">
      <header className="ops-header">
        <div>
          <h2 className="text-h2" style={{ margin: 0 }}>{title}</h2>
          <p className="text-small text-muted" style={{ margin: 0 }}>{[branch, user?.displayName].filter(Boolean).join(', ')}</p>
        </div>
        <div className="row">
          <SyncBadge online={online} pending={pending} />
          <button type="button" className="ops-header__logout" aria-label="Đăng xuất" disabled={busy} onClick={() => void signOut()}>
            <LogOut size={20} aria-hidden="true" />
          </button>
        </div>
      </header>
      <aside className="ops-sidebar" aria-label="Điều hướng Tác nghiệp">
        <Logo onDark height={32} />
        <p className="text-overline">TÁC NGHIỆP</p>
        <nav className="stack" style={{ gap: 'var(--space-1)' }}>
          {ITEMS.map(({ to, label, icon: Icon }) => (
            <NavLink key={to} to={to} className="ops-nav-link"><Icon size={24} aria-hidden="true" />{label}</NavLink>
          ))}
        </nav>
        <div className="ops-sidebar__account">
          {canSwitch ? (
            <button type="button" className="ops-nav-link" onClick={() => navigate('/dang-nhap')}>
              <ArrowLeftRight size={24} aria-hidden="true" />Đổi phân hệ
            </button>
          ) : null}
          <button type="button" className="ops-nav-link" disabled={busy} onClick={() => void signOut()}>
            <LogOut size={24} aria-hidden="true" />Đăng xuất
          </button>
        </div>
      </aside>
      <main className={`ops-main${WIDE.test(pathname) ? ' ops-main--wide' : ''}`}><Outlet /></main>
      <nav className="ops-tabbar" aria-label="Điều hướng Tác nghiệp">
        {ITEMS.map(({ to, label, icon: Icon }) => (
          <NavLink key={to} to={to} className="ops-tab"><Icon size={24} aria-hidden="true" />{label}</NavLink>
        ))}
      </nav>
    </div>
  );
}
