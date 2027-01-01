import { useState } from 'react';
import type { FormEvent } from 'react';
import { Link, useParams } from 'react-router';
import { ApiError } from '@vehicleops/api-client';
import { Banner, BottomActionBar, Button, FormCard, PasswordInput } from '@vehicleops/ui';
import { CustomerAuth } from '../AuthLayout';
import { api } from '../api/client';
import { fieldErrorsOf, isConnectionProblem } from '../lib';

/** KH-20c đặt mật khẩu mới từ liên kết email; KH-20d liên kết hết hạn; KH-20e thành công. */
export function ResetPasswordPage() {
  const { token = '' } = useParams();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, setPending] = useState(false);
  const [expired, setExpired] = useState(false);
  const [failed, setFailed] = useState(false);
  const [done, setDone] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setFailed(false);
    if (password.length < 8) return setErrors({ password: 'Mật khẩu cần có ít nhất 8 ký tự.' });
    if (confirm !== password) return setErrors({ confirm: 'Mật khẩu nhập lại chưa khớp.' });
    setErrors({});
    setPending(true);
    try {
      await api.post('/auth/password-reset/confirm', { anonymous: true, body: { token, newPassword: password } });
      setDone(true);
    } catch (error) {
      if (error instanceof ApiError && error.status === 400) {
        const fields = fieldErrorsOf(error);
        if (error.fieldErrors.some((f) => f.field === 'token')) setExpired(true);
        else setErrors(fields.newPassword ? { password: fields.newPassword } : fields);
      } else if (isConnectionProblem(error)) setFailed(true);
      else throw error;
    } finally {
      setPending(false);
    }
  }

  if (done) {
    return (
      <CustomerAuth>
        <FormCard title="Đã đặt lại mật khẩu">
          <Banner tone="good">Mật khẩu mới đã được lưu. Hãy đăng nhập bằng mật khẩu mới.</Banner>
          <Link to="/dang-nhap" className="btn btn--primary btn--lg">Đăng nhập</Link>
        </FormCard>
      </CustomerAuth>
    );
  }

  if (expired) {
    return (
      <CustomerAuth>
        <FormCard title="Liên kết đã hết hạn">
          <Banner tone="attention">Liên kết đặt lại mật khẩu không còn hiệu lực. Hãy yêu cầu liên kết mới.</Banner>
          <Link to="/quen-mat-khau" className="btn btn--primary btn--lg">Gửi lại liên kết</Link>
        </FormCard>
      </CustomerAuth>
    );
  }

  return (
    <CustomerAuth>
      <FormCard title="Đặt mật khẩu mới">
        <form className="stack" onSubmit={submit} noValidate>
          {failed ? <Banner tone="warning">Mất kết nối. Thao tác chưa được gửi; thử lại khi có mạng.</Banner> : null}
          <PasswordInput label="Mật khẩu mới" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} error={errors.password} hint="Từ 8 ký tự, không cần ký tự đặc biệt." required />
          <PasswordInput label="Nhập lại mật khẩu mới" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} error={errors.confirm} required />
          <BottomActionBar>
            <Button type="submit" size="lg" loading={pending} loadingLabel="Đang lưu...">Đặt mật khẩu</Button>
          </BottomActionBar>
        </form>
      </FormCard>
    </CustomerAuth>
  );
}
