import { useState } from 'react';
import type { FormEvent } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { ApiError, newIdempotencyKey } from '@vehicleops/api-client';
import { Banner, BottomActionBar, Button, SkeletonList, TextInput } from '@vehicleops/ui';
import { api } from '../api/client';
import type { Me } from '../api/types';
import { fieldErrorsOf, isConnectionProblem } from '../lib';
import { useSession } from '../session/SessionProvider';

function EditForm({ me, etag }: { me: Me; etag: string | null }) {
  const navigate = useNavigate();
  const fromContract = (useLocation().state as { fromContract?: boolean } | null)?.fromContract;
  const goBack = () => fromContract ? navigate(-1) : navigate('/tai-khoan');
  const { setUser } = useSession();
  const [version] = useState(etag);
  const [key, setKey] = useState(newIdempotencyKey);
  const [form, setForm] = useState({ fullName: me.displayName, phone: me.phone ?? '', email: me.email ?? '' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [banner, setBanner] = useState<'duplicate' | 'stale' | 'connection' | null>(null);
  const [pending, setPending] = useState(false);
  const [saved, setSaved] = useState(false);
  const set = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => {
    const value = e.target.value;
    setForm((f) => ({ ...f, [key]: value }));
    setKey(newIdempotencyKey());
  };

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBanner(null);
    const found: Record<string, string> = {};
    if (form.fullName.trim().length < 2) found.fullName = 'Chưa nhập họ và tên.';
    if (!/^0\d{9}$/.test(form.phone.trim())) found.phone = 'Số điện thoại gồm 10 chữ số, bắt đầu bằng 0.';
    if (!/^\S+@\S+\.\S+$/.test(form.email.trim())) found.email = 'Email chưa đúng định dạng.';
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    setPending(true);
    try {
      const res = await api.patch<Me>('/me', {
        ...(version && { ifMatch: version }),
        idempotencyKey: key,
        body: { fullName: form.fullName.trim(), phone: form.phone.trim(), email: form.email.trim() },
      });
      setUser(res.data);
      setSaved(true);
    } catch (error) {
      if (error instanceof ApiError && error.status === 400) setErrors(fieldErrorsOf(error));
      else if (error instanceof ApiError && error.status === 409) setBanner('duplicate');
      else if (error instanceof ApiError && error.status === 412) setBanner('stale');
      else if (isConnectionProblem(error)) setBanner('connection');
      else throw error;
    } finally {
      setPending(false);
    }
  }

  if (saved) {
    return (
      <div className="stack page-narrow">
        <Banner tone="good">Đã lưu thông tin.</Banner>
        <div><Button onClick={goBack}>{fromContract ? 'Về hợp đồng' : 'Về tài khoản'}</Button></div>
      </div>
    );
  }

  return (
    <form className="stack page-narrow" onSubmit={submit} noValidate>
      <button type="button" className="link" onClick={goBack}>← {fromContract ? 'Hợp đồng' : 'Tài khoản'}</button>
      <h1 className="text-h1" style={{ margin: 0 }}>Chỉnh sửa thông tin</h1>
      {banner === 'duplicate' ? <Banner tone="attention">Email hoặc số điện thoại này đã được dùng cho tài khoản khác.</Banner> : null}
      {banner === 'stale' ? (
        <Banner tone="attention" action={<Button kind="secondary" onClick={() => window.location.reload()}>Tải lại</Button>}>
          Bản ghi vừa được cập nhật bởi người khác, vui lòng tải lại.
        </Banner>
      ) : null}
      {banner === 'connection' ? <Banner tone="warning">Mất kết nối. Thao tác chưa được gửi; thử lại khi có mạng.</Banner> : null}
      <TextInput label="Họ và tên" autoComplete="name" value={form.fullName} onChange={set('fullName')} error={errors.fullName} required />
      <TextInput label="Số điện thoại" type="tel" autoComplete="tel" value={form.phone} onChange={set('phone')} error={errors.phone} required />
      <TextInput label="Email" type="email" autoComplete="email" value={form.email} onChange={set('email')} error={errors.email} required />
      <BottomActionBar>
        <Button kind="secondary" size="lg" onClick={goBack}>Hủy</Button>
        <Button type="submit" size="lg" loading={pending} loadingLabel="Đang lưu...">Lưu</Button>
      </BottomActionBar>
    </form>
  );
}

/** KH-18 Chỉnh sửa thông tin. */
export function EditProfilePage() {
  const query = useQuery({
    queryKey: ['me'],
    queryFn: async () => {
      const res = await api.get<Me>('/me');
      return { me: res.data, etag: res.etag };
    },
    gcTime: 0,
  });
  if (query.isPending) return <SkeletonList rows={4} />;
  if (query.isError) {
    return <Banner tone="warning" action={<Button kind="secondary" onClick={() => void query.refetch()}>Thử lại</Button>}>Mất kết nối. Thao tác chưa được gửi; thử lại khi có mạng.</Banner>;
  }
  return <EditForm me={query.data.me} etag={query.data.etag} />;
}
