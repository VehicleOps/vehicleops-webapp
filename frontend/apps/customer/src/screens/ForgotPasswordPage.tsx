import { useState } from 'react';
import type { FormEvent } from 'react';
import { Link } from 'react-router';
import { ApiError } from '@vehicleops/api-client';
import { Banner, BottomActionBar, Button, FormCard, TextInput } from '@vehicleops/ui';
import { CustomerAuth } from '../AuthLayout';
import { api } from '../api/client';
import { fieldErrorsOf, isConnectionProblem } from '../lib';

/** KH-20a, KH-20b: gửi liên kết đặt lại mật khẩu; luôn báo cùng một thông điệp dù email có tồn tại hay không. */
export function ForgotPasswordPage() {
  const [identifier, setIdentifier] = useState('');
  const [pending, setPending] = useState(false);
  const [sent, setSent] = useState(false);
  const [failed, setFailed] = useState(false);
  const [error, setError] = useState<string>();

  async function submit(e: FormEvent) {
    e.preventDefault();
    setFailed(false);
    setError(undefined);
    setPending(true);
    try {
      await api.post('/auth/password-reset', { anonymous: true, body: { identifier: identifier.trim() } });
      setSent(true);
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 400) {
        setError(fieldErrorsOf(cause).identifier ?? 'Kiểm tra lại email hoặc số điện thoại.');
      } else if (isConnectionProblem(cause)) setFailed(true);
      else throw cause;
    } finally {
      setPending(false);
    }
  }

  if (sent) {
    return (
      <CustomerAuth>
        <FormCard title="Đã tiếp nhận yêu cầu">
          <Banner tone="good">
            Nếu thông tin này thuộc một tài khoản, hãy kiểm tra email đã đăng ký để nhận liên kết đặt lại mật khẩu.
          </Banner>
          <Link to="/dang-nhap" className="btn btn--primary btn--lg">Về đăng nhập</Link>
        </FormCard>
      </CustomerAuth>
    );
  }

  return (
    <CustomerAuth>
      <FormCard title="Khôi phục mật khẩu">
        <form className="stack" onSubmit={submit} noValidate>
          {failed ? <Banner tone="warning">Mất kết nối. Thao tác chưa được gửi; thử lại khi có mạng.</Banner> : null}
          <p className="text-muted" style={{ margin: 0 }}>Nhập email hoặc số điện thoại đã đăng ký để nhận liên kết đặt lại mật khẩu.</p>
          <TextInput label="Email hoặc số điện thoại" autoComplete="username" value={identifier} onChange={(e) => setIdentifier(e.target.value)} error={error} required />
          <BottomActionBar>
            <Button type="submit" size="lg" loading={pending} loadingLabel="Đang gửi..." disabled={!identifier.trim()}>
              Gửi liên kết
            </Button>
          </BottomActionBar>
          <Link to="/dang-nhap" className="link">Quay lại đăng nhập</Link>
        </form>
      </FormCard>
    </CustomerAuth>
  );
}
