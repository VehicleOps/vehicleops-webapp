import { useState } from 'react';
import type { FormEvent } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router';
import { ApiError } from '@vehicleops/api-client';
import { formatDateTime } from '@vehicleops/domain';
import { Banner, BottomActionBar, Button, FormCard, PasswordInput, SkeletonList, TextInput } from '@vehicleops/ui';
import { CustomerAuth } from '../AuthLayout';
import { isConnectionProblem, useCountdown } from '../lib';
import { useSession } from '../session/SessionProvider';

type Failure =
  | { kind: 'wrong' }
  | { kind: 'wait'; seconds: number }
  | { kind: 'locked'; until: string | null }
  | { kind: 'connection' };

/** KH-02 Đăng nhập: trạng thái a đến c. Trạng thái d (điều khoản mới) hiện ở banner của khung trang đích. */
export function LoginPage() {
  const { state, login } = useSession();
  const navigate = useNavigate();
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from ?? '/tim-xe';
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<Failure | null>(null);
  const waitLeft = useCountdown(failure?.kind === 'wait' ? failure.seconds : null, failure);

  if (state.status === 'loading') return <SkeletonList />;
  if (state.status === 'authenticated') return <Navigate to={from} replace />;

  async function submit(e: FormEvent) {
    e.preventDefault();
    setFailure(null);
    setPending(true);
    try {
      await login(identifier.trim(), password);
      navigate(from, { replace: true });
    } catch (error) {
      if (error instanceof ApiError && error.status === 429) {
        setFailure({ kind: 'wait', seconds: error.retryAfterSeconds ?? 5 });
      } else if (error instanceof ApiError && error.status === 403 && error.code === 'ACCOUNT_LOCKED') {
        const until = typeof error.body?.lockedUntil === 'string' ? error.body.lockedUntil : null;
        setFailure({ kind: 'locked', until });
      } else if (error instanceof ApiError && error.status === 401) {
        setFailure({ kind: 'wrong' });
      } else if (isConnectionProblem(error)) {
        setFailure({ kind: 'connection' });
      } else {
        throw error;
      }
    } finally {
      setPending(false);
    }
  }

  const waiting = failure?.kind === 'wait' && waitLeft > 0;
  const locked = failure?.kind === 'locked';

  return (
    <CustomerAuth>
      <FormCard title="Đăng nhập">
        <form className="stack" onSubmit={submit} noValidate>
          {failure?.kind === 'wrong' ? (
            <Banner tone="attention">Email, số điện thoại hoặc mật khẩu chưa đúng. Hãy kiểm tra lại.</Banner>
          ) : null}
          {waiting ? (
            <Banner tone="warning">Đăng nhập sai nhiều lần. Thử lại sau {waitLeft} giây.</Banner>
          ) : null}
          {locked ? (
            <Banner tone="attention">
              {failure.until
                ? `Tài khoản tạm khóa do đăng nhập sai nhiều lần. Bạn có thể đăng nhập lại sau ${formatDateTime(failure.until)}.`
                : 'Tài khoản đang bị khóa. Hãy liên hệ cơ sở để được hỗ trợ.'}
            </Banner>
          ) : null}
          {failure?.kind === 'connection' ? (
            <Banner tone="warning">Mất kết nối. Thao tác chưa được gửi; thử lại khi có mạng.</Banner>
          ) : null}
          <TextInput label="Email hoặc số điện thoại" autoComplete="username" value={identifier} onChange={(e) => setIdentifier(e.target.value)} required />
          <PasswordInput label="Mật khẩu" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
          <BottomActionBar>
            <Button type="submit" size="lg" loading={pending} loadingLabel="Đang đăng nhập..." disabled={waiting || locked || !identifier || !password}>
              Đăng nhập
            </Button>
          </BottomActionBar>
          <div className="row row--between">
            <Link to="/quen-mat-khau" className="link">Quên mật khẩu</Link>
            <Link to="/dang-ky" className="link">Đăng ký</Link>
          </div>
        </form>
      </FormCard>
    </CustomerAuth>
  );
}
