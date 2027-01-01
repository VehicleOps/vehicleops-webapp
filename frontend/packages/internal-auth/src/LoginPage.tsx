import { useState } from 'react';
import type { FormEvent } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router';
import { ApiError, NetworkError } from '@vehicleops/api-client';
import { formatDateTime } from '@vehicleops/domain';
import { AuthSplit, Banner, Button, FormCard, PasswordInput, SkeletonList, TextInput, Logo } from '@vehicleops/ui';
import { useInternalSession } from './session';
import { APP_LABEL, DEV_APP_URLS, HOME_PATH, usableRolesOf } from './roles';
import type { InternalRole, InternalUser } from './roles';

type Failure =
  | { kind: 'wrong' }
  | { kind: 'wait'; seconds: number }
  | { kind: 'locked'; until: string | null }
  | { kind: 'connection' };

export interface InternalLoginProps {
  /** Phân hệ của ứng dụng đang chạy. */
  appRole: InternalRole;
  appUrls?: Record<InternalRole, string>;
  /** Thông báo riêng của ứng dụng, hiện trên biểu mẫu đăng nhập. */
  notice?: React.ReactNode;
}

/**
 * NB-00 Đăng nhập nội bộ (Mục 7.2): a đăng nhập, b tài khoản bị khóa, c chọn phân hệ khi kiêm nhiệm,
 * d chưa được gán vai trò hoặc chi nhánh.
 */
export function InternalLoginPage({ appRole, appUrls = DEV_APP_URLS, notice }: InternalLoginProps) {
  const { state, login, switchRole, logout } = useInternalSession();
  const navigate = useNavigate();
  const location = useLocation();
  const from = (location.state as { from?: string; unassigned?: boolean } | null)?.from;
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [unassigned, setUnassigned] = useState((location.state as { unassigned?: boolean } | null)?.unassigned === true);
  const [choosing, setChoosing] = useState<InternalUser | null>(null);

  function enter(role: InternalRole) {
    if (role === appRole) navigate(from ?? HOME_PATH[role], { replace: true });
    else window.location.assign(appUrls[role] + HOME_PATH[role]);
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    setFailure(null);
    setPending(true);
    try {
      const user = await login(identifier.trim(), password);
      const usable = usableRolesOf(user);
      if (usable.length === 0) setUnassigned(true);
      else if (usable.length === 1 && usable[0]) enter(usable[0]);
      else setChoosing(user);
    } catch (error) {
      if (error instanceof ApiError && error.status === 429) setFailure({ kind: 'wait', seconds: error.retryAfterSeconds ?? 5 });
      else if (error instanceof ApiError && error.status === 403 && error.code === 'ACCOUNT_LOCKED') {
        setFailure({ kind: 'locked', until: typeof error.body?.lockedUntil === 'string' ? error.body.lockedUntil : null });
      } else if (error instanceof ApiError && error.status === 401) setFailure({ kind: 'wrong' });
      else if (error instanceof NetworkError || (error instanceof ApiError && error.status >= 500)) setFailure({ kind: 'connection' });
      else throw error;
    } finally {
      setPending(false);
    }
  }

  async function choose(role: InternalRole) {
    setPending(true);
    setFailure(null);
    try {
      await switchRole(role);
      enter(role);
    } catch {
      setFailure({ kind: 'connection' });
    } finally {
      setPending(false);
    }
  }

  if (state.status === 'loading') return <SkeletonList />;

  // NB-00d: không cấp phiên; đưa phiên về trạng thái chưa đăng nhập.
  if (unassigned) {
    return (
      <Shell appRole={appRole}>
        <Banner tone="attention">
          Tài khoản chưa được gán vai trò hoặc chi nhánh. Hãy liên hệ Quản trị hệ thống để được cấp quyền.
        </Banner>
        <Button kind="secondary" onClick={() => void logout().then(() => setUnassigned(false))}>Quay lại đăng nhập</Button>
      </Shell>
    );
  }

  // NB-00c: kiêm nhiệm. Cũng áp dụng khi phiên có sẵn nhiều phân hệ và người dùng mở lại trang đăng nhập.
  const existing = state.status === 'authenticated' ? state.user : null;
  const picker = choosing ?? (existing && usableRolesOf(existing).length > 1 ? existing : null);
  if (picker) {
    const roles = usableRolesOf(picker);
    return (
      <Shell appRole={appRole}>
        <p style={{ margin: 0 }}>
          Tài khoản của bạn có nhiều vai trò. Chọn phân hệ để làm việc.
        </p>
        {failure && <Banner tone="warning">Chưa chuyển được phân hệ. Hãy thử lại hoặc đăng nhập lại.</Banner>}
        {roles.map((role, i) => (
          <Button key={role} disabled={pending} size="lg" kind={i === 0 ? 'primary' : 'secondary'} onClick={() => void choose(role)}>
            {APP_LABEL[role]}
          </Button>
        ))}
      </Shell>
    );
  }
  if (existing) {
    const only = usableRolesOf(existing)[0];
    if (only === appRole) return <Navigate to={from ?? HOME_PATH[only]} replace />;
  }

  const waiting = failure?.kind === 'wait';
  const locked = failure?.kind === 'locked';
  return (
    <Shell appRole={appRole}>
      <form className="stack" onSubmit={submit} noValidate>
        <p style={{ margin: 0 }}>Dành cho nhân viên vận hành, quản lý, giám đốc và quản trị hệ thống.</p>
        {notice}
        {failure?.kind === 'wrong' ? <Banner tone="attention">Tên đăng nhập hoặc mật khẩu chưa đúng. Hãy kiểm tra lại.</Banner> : null}
        {failure?.kind === 'wait' ? <Banner tone="warning">Đăng nhập sai nhiều lần. Thử lại sau {failure.seconds} giây.</Banner> : null}
        {failure?.kind === 'locked' ? (
          <Banner tone="attention">
            {failure.until
              ? `Tài khoản tạm khóa do đăng nhập sai nhiều lần. Bạn có thể đăng nhập lại sau ${formatDateTime(failure.until)}.`
              : 'Tài khoản đang bị khóa. Hãy liên hệ Quản trị hệ thống để được hỗ trợ.'}
          </Banner>
        ) : null}
        {failure?.kind === 'connection' ? <Banner tone="warning">Mất kết nối. Thao tác chưa được gửi; thử lại khi có mạng.</Banner> : null}
        <TextInput label="Tên đăng nhập hoặc email" autoComplete="username" value={identifier} onChange={(e) => setIdentifier(e.target.value)} required />
        <PasswordInput label="Mật khẩu" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
        <Button type="submit" size="lg" loading={pending} loadingLabel="Đang đăng nhập..." disabled={waiting || locked || !identifier || !password}>
          Đăng nhập
        </Button>
        <p className="text-small text-muted" style={{ margin: 0 }}>Quên mật khẩu: liên hệ Quản trị hệ thống để được hỗ trợ truy cập.</p>
      </form>
    </Shell>
  );
}

function Shell({ appRole, children }: { appRole: InternalRole; children: React.ReactNode }) {
  return (
    <main style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
      <AuthSplit
        aside={
          <>
            <div><Logo onDark height={48} decorative /></div>
            <p className="text-section">{APP_LABEL[appRole]}</p>
          </>
        }
      >
        <div style={{ width: '100%', maxWidth: 420 }}>
          <div className="auth__mobile-logo"><Logo height={44} decorative /></div>
          <FormCard title="VehicleOps · Nội bộ">{children}</FormCard>
        </div>
      </AuthSplit>
    </main>
  );
}
