import { useState } from 'react';
import type { FormEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import { ApiError } from '@vehicleops/api-client';
import { Banner, BottomActionBar, Button, PasswordInput } from '@vehicleops/ui';
import { api } from '../api/client';
import { fieldErrorsOf, guardCodes, isConnectionProblem } from '../lib';

/** KH-19 Đổi mật khẩu: a đến d. */
export function ChangePasswordPage() {
  const navigate = useNavigate();
  const [form, setForm] = useState({ current: '', next: '', confirm: '' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [connection, setConnection] = useState(false);
  const [pending, setPending] = useState(false);
  const [done, setDone] = useState(false);
  const set = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm((f) => ({ ...f, [key]: e.target.value }));

  async function submit(e: FormEvent) {
    e.preventDefault();
    setConnection(false);
    const found: Record<string, string> = {};
    if (!form.current) found.current = 'Chưa nhập mật khẩu hiện tại.';
    if (form.next.length < 8) found.next = 'Mật khẩu cần có ít nhất 8 ký tự.';
    if (form.confirm !== form.next) found.confirm = 'Mật khẩu nhập lại chưa khớp.';
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    setPending(true);
    try {
      await api.post('/me/password', { body: { currentPassword: form.current, newPassword: form.next } });
      setDone(true);
    } catch (error) {
      if (error instanceof ApiError && error.status === 400) {
        const fields = fieldErrorsOf(error);
        setErrors({ ...(fields.newPassword && { next: fields.newPassword }), ...(fields.currentPassword && { current: fields.currentPassword }) });
      } else if (error instanceof ApiError && error.status === 422 && guardCodes(error).includes('CURRENT_PASSWORD_INCORRECT')) {
        setErrors({ current: 'Mật khẩu hiện tại chưa đúng.' });
      } else if (isConnectionProblem(error)) setConnection(true);
      else throw error;
    } finally {
      setPending(false);
    }
  }

  if (done) {
    return (
      <div className="stack page-narrow">
        <Banner tone="good">Đã đổi mật khẩu. Các thiết bị khác đã bị đăng xuất.</Banner>
        <div><Button onClick={() => navigate('/tai-khoan')}>Về tài khoản</Button></div>
      </div>
    );
  }

  return (
    <form className="stack page-narrow" onSubmit={submit} noValidate>
      <Link to="/tai-khoan" className="link">← Tài khoản</Link>
      <h1 className="text-h1" style={{ margin: 0 }}>Đổi mật khẩu</h1>
      {connection ? <Banner tone="warning">Mất kết nối. Thao tác chưa được gửi; thử lại khi có mạng.</Banner> : null}
      <PasswordInput label="Mật khẩu hiện tại" autoComplete="current-password" value={form.current} onChange={set('current')} error={errors.current} required />
      <PasswordInput label="Mật khẩu mới" autoComplete="new-password" value={form.next} onChange={set('next')} error={errors.next} hint="Từ 8 ký tự, không cần ký tự đặc biệt." required />
      <PasswordInput label="Nhập lại mật khẩu mới" autoComplete="new-password" value={form.confirm} onChange={set('confirm')} error={errors.confirm} required />
      <BottomActionBar>
        <Button kind="secondary" size="lg" onClick={() => navigate('/tai-khoan')}>Hủy</Button>
        <Button type="submit" size="lg" loading={pending} loadingLabel="Đang lưu...">Đổi mật khẩu</Button>
      </BottomActionBar>
    </form>
  );
}
