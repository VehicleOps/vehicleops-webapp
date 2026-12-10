import { useState } from 'react';
import type { FormEvent } from 'react';
import { Link } from 'react-router';
import { Banner, BottomActionBar, Button, FormCard, TextInput } from '@vehicleops/ui';
import { api } from '../api/client';
import { isConnectionProblem } from '../lib';

/** KH-20a, KH-20b: gửi liên kết đặt lại mật khẩu; luôn báo cùng một thông điệp dù email có tồn tại hay không. */
export function ForgotPasswordPage() {
  const [identifier, setIdentifier] = useState('');
  const [pending, setPending] = useState(false);
  const [sent, setSent] = useState(false);
  const [failed, setFailed] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setFailed(false);
    setPending(true);
    try {
      await api.post('/auth/password-reset', { anonymous: true, body: { identifier: identifier.trim() } });
      setSent(true);
    } catch (error) {
      if (isConnectionProblem(error)) setFailed(true);
      else throw error;
    } finally {
      setPending(false);
    }
  }

  if (sent) {
    return (
      <FormCard title="Đã gửi liên kết">
        <Banner tone="good">
          Nếu thông tin này thuộc một tài khoản, chúng tôi đã gửi liên kết đặt lại mật khẩu tới email của tài khoản đó.
        </Banner>
        <Link to="/dang-nhap" className="btn btn--primary btn--lg">Về đăng nhập</Link>
      </FormCard>
    );
  }

  return (
    <FormCard title="Khôi phục mật khẩu">
      <form className="stack" onSubmit={submit} noValidate>
        {failed ? <Banner tone="warning">Mất kết nối. Thao tác chưa được gửi; thử lại khi có mạng.</Banner> : null}
        <p className="text-muted" style={{ margin: 0 }}>Nhập email hoặc số điện thoại đã đăng ký để nhận liên kết đặt lại mật khẩu.</p>
        <TextInput label="Email hoặc số điện thoại" autoComplete="username" value={identifier} onChange={(e) => setIdentifier(e.target.value)} required />
        <BottomActionBar>
          <Button type="submit" size="lg" loading={pending} loadingLabel="Đang gửi..." disabled={!identifier.trim()}>
            Gửi liên kết
          </Button>
        </BottomActionBar>
        <Link to="/dang-nhap" className="link">Quay lại đăng nhập</Link>
      </form>
    </FormCard>
  );
}
