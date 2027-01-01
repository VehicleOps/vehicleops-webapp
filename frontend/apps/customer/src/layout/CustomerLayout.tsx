import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import { Menu, X } from 'lucide-react';
import { Banner, trapTab, useServerEvents, Logo } from '@vehicleops/ui';
import { useNotifications } from '../screens/NotificationsPage';
import { api } from '../api/client';
import { useSession } from '../session/SessionProvider';
import { CONSENT_PATH } from '../session/RequireAuth';
import { useBranches, useConsents } from '../queries';

/** Các khối cuộn tới trong trang chủ (Mục 5.1, KH-00): hiện cùng hàng với các mục điều hướng chính, chỉ ở trang chủ. */
/** Các màn đăng nhập chia đôi, tràn hết bề rộng. */
const AUTH_PATHS = /^\/(dang-nhap|dang-ky|quen-mat-khau|dat-lai-mat-khau)(\/|$)/;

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
  const { data } = useConsents();
  const required = !!data?.meta && 'requiresAction' in data.meta && !!data.meta.requiresAction;
  // Dưới 768 px banner dính đáy, chiều cao của nó làm khoảng đệm cho trang; từ 768 px nằm dưới header (app.css).
  const measure = useCallback((node: HTMLDivElement | null) => {
    if (!node || typeof ResizeObserver === 'undefined') return;
    const root = document.documentElement;
    const observer = new ResizeObserver(() => root.style.setProperty('--consent-h', `${node.offsetHeight}px`));
    observer.observe(node);
    return () => {
      observer.disconnect();
      root.style.removeProperty('--consent-h');
    };
  }, []);
  if (!required) return null;
  return (
    <div className="consent-bar" ref={measure}>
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

function footerLinks(authenticated: boolean): { to: string; label: string }[] {
  return authenticated
    ? navItems(true)
    : [...navItems(false), { to: '/dang-nhap', label: 'Đăng nhập' }, { to: '/dang-ky', label: 'Đăng ký' }];
}

function SiteFooter({ links }: { links: { to: string; label: string }[] }) {
  const branches = useBranches();
  return (
    <footer className="footer">
      <div className="footer__inner">
        <div>
          <Logo onDark height={40} decorative />
          <p className="footer__about">Thuê xe máy và ô tô tự lái. Giá, tiền cọc và chính sách theo thông tin hiện hành của cơ sở.</p>
        </div>
        <div className="footer__columns">
          {(branches.data ?? []).map((b) => (
            <div key={b.id}>
              <p className="footer__heading">{b.name}</p>
              <p>{b.address}</p>
            </div>
          ))}
          <ul>
            {links.map((l) => <li key={l.to}><Link to={l.to}>{l.label}</Link></li>)}
          </ul>
        </div>
      </div>
    </footer>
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
  const { pathname } = useLocation();
  const onHome = pathname === '/';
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
          <Link to="/" className="nav__logo"><Logo onDark height={34} /></Link>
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
      {/* Trang Sự đồng ý đã có thông báo và nút đồng ý riêng, nên không lặp lại banner ở đó. */}
      {authenticated && pathname !== CONSENT_PATH ? <ConsentBanner /> : null}
      <main className={`page${onHome ? ' page--full' : ''}${AUTH_PATHS.test(pathname) ? ' page--full page--auth' : ''}`}>
        <Outlet />
      </main>
      <SiteFooter links={restoring ? [{ to: '/tim-xe', label: 'Tìm xe' }] : footerLinks(authenticated)} />
    </div>
  );
}
