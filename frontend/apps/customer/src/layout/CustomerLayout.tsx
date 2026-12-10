import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Menu, X } from 'lucide-react';
import { Banner, trapTab, useServerEvents, Logo } from '@vehicleops/ui';
import { useNotifications } from '../screens/NotificationsPage';
import { api } from '../api/client';
import type { Consent, ListResponse } from '../api/types';
import { useSession } from '../session/SessionProvider';

/** Các khối cuộn tới trong trang chủ (Mục 5.1, KH-00): hiện cùng hàng với các mục điều hướng chính, chỉ ở trang chủ. */
const HOME_ANCHORS = [
  { anchor: 'loai-xe', label: 'Loại xe' },
  { anchor: 'quy-trinh', label: 'Quy trình' },
  { anchor: 'chinh-sach', label: 'Chính sách' },
  { anchor: 'chi-nhanh', label: 'Chi nhánh' },
  { anchor: 'hoi-dap', label: 'Hỏi đáp' },
];

interface NavItem {
  to: string;
  label: string;
}

/** Menu trượt rộng 300 px trên điện thoại (Mục 5.1): nền mờ, Esc hoặc bấm nền để đóng, Tab không thoát ra ngoài, trả tiêu điểm khi đóng. */
function MobileMenu({ onClose, children }: { onClose: () => void; children: React.ReactNode }) {
  const panel = useRef<HTMLElement>(null);
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });
  useEffect(() => {
    const opener = document.activeElement;
    panel.current?.querySelector<HTMLElement>('button')?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close.current();
      trapTab(e, panel.current);
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      if (opener instanceof HTMLElement) opener.focus();
    };
  }, []);
  return (
    <div className="scrim scrim--end nav__drawer-scrim" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <nav ref={panel} className="nav__drawer" role="dialog" aria-modal="true" aria-label="Menu">
        <button type="button" className="nav__menu-button nav__drawer-close" aria-label="Đóng menu" onClick={onClose}><X size={24} aria-hidden="true" /></button>
        {children}
      </nav>
    </div>
  );
}

/** Mục điều hướng theo trạng thái đăng nhập (CLAUDE.md Mục 5.1). Mục mới được thêm khi màn tương ứng có mặt. */
function navItems(authenticated: boolean): NavItem[] {
  return authenticated
    ? [
        { to: '/tim-xe', label: 'Tìm xe' },
        { to: '/don', label: 'Đơn của tôi' },
        { to: '/thong-bao', label: 'Thông báo' },
        { to: '/tai-khoan', label: 'Tài khoản' },
      ]
    : [{ to: '/tim-xe', label: 'Tìm xe' }];
}

function ConsentBanner() {
  const { data } = useQuery({
    queryKey: ['me', 'consents'],
    queryFn: async () => (await api.get<ListResponse<Consent>>('/me/consents')).data,
  });
  if (!data?.meta || !('requiresAction' in data.meta) || !data.meta.requiresAction) return null;
  return (
    <div className="page-banner">
      <Banner
        tone="attention"
        action={
          <Link to="/tai-khoan/dong-y" className="btn btn--secondary btn--md">
            Xem và đồng ý
          </Link>
        }
      >
        Điều khoản và chính sách dữ liệu có phiên bản mới. Hãy xem và đồng ý để tiếp tục đặt xe.
      </Banner>
    </div>
  );
}

export function CustomerLayout() {
  const { state } = useSession();
  const [menuOpen, setMenuOpen] = useState(false);
  const authenticated = state.status === 'authenticated';
  const queryClient = useQueryClient();
  // Thông báo mới và thay đổi của đơn hiện ngay không cần tải lại trang (Mục 11.7, AC-29).
  useServerEvents(api, () => void queryClient.invalidateQueries(), authenticated);
  const unread = useNotifications({ enabled: authenticated }).data?.meta?.unreadCount ?? 0;
  // Khi đang khôi phục phiên chưa biết đã đăng nhập hay chưa: để chỗ trống thay vì nháy bản chưa đăng nhập.
  const restoring = state.status === 'loading';
  const onHome = useLocation().pathname === '/';
  const items = restoring ? [] : navItems(authenticated);

  const links = (
    <>
      {onHome ? HOME_ANCHORS.map(({ anchor, label }) => (
        <a
          key={anchor}
          href={`#${anchor}`}
          className="nav__link"
          onClick={(e) => {
            e.preventDefault();
            setMenuOpen(false);
            document.getElementById(anchor)?.scrollIntoView({ behavior: 'smooth' });
          }}
        >
          {label}
        </a>
      )) : null}
      {restoring ? <span className="nav__placeholder" aria-hidden="true" /> : null}
      {items.map((item) => (
        <NavLink
          key={item.to}
          to={item.to}
          className={({ isActive }) => `nav__link${isActive ? ' nav__link--active' : ''}`}
          onClick={() => setMenuOpen(false)}
        >
          {item.label}
          {item.to === '/thong-bao' && unread > 0 ? <span className="nav__count" aria-label={`${unread} chưa đọc`}>{unread}</span> : null}
        </NavLink>
      ))}
      {state.status === 'anonymous' ? (
        <>
          <Link to="/dang-nhap" className="btn btn--secondary btn--md" onClick={() => setMenuOpen(false)}>
            Đăng nhập
          </Link>
          <Link to="/dang-ky" className="btn btn--primary btn--md" onClick={() => setMenuOpen(false)}>
            Đăng ký
          </Link>
        </>
      ) : null}
    </>
  );

  return (
    <div className="shell">
      <header className="nav">
        <div className="nav__inner">
          <Link to="/" className="nav__logo"><Logo /></Link>
          <nav className="nav__links nav__links--desktop" aria-label="Điều hướng chính">{links}</nav>
          <button
            type="button"
            className="nav__menu-button"
            aria-label="Mở menu"
            aria-expanded={menuOpen}
            aria-haspopup="dialog"
            onClick={() => setMenuOpen(true)}
          >
            <Menu size={24} aria-hidden="true" />
          </button>
        </div>
      </header>
      {menuOpen ? <MobileMenu onClose={() => setMenuOpen(false)}>{links}</MobileMenu> : null}
      {authenticated ? <ConsentBanner /> : null}
      <main className="page">
        <Outlet />
      </main>
      <footer className="footer">
        <div className="footer__inner">
          <Logo height={24} decorative />
          <p className="text-small text-muted" style={{ margin: 0 }}>Thuê xe máy và ô tô tự lái. Giá, tiền cọc và chính sách theo thông tin hiện hành của cơ sở.</p>
        </div>
      </footer>
    </div>
  );
}
