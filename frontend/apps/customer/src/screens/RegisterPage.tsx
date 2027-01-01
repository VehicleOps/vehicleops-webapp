import { useState } from 'react';
import type { FormEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { ApiError } from '@vehicleops/api-client';
import { Banner, BottomActionBar, Button, Checkbox, FormCard, PasswordInput, TextInput } from '@vehicleops/ui';
import { CustomerAuth } from '../AuthLayout';
import { api } from '../api/client';
import type { TermsVersion } from '../api/types';
import { fieldErrorsOf, isConnectionProblem } from '../lib';

type Form = { fullName: string; phone: string; email: string; password: string; confirm: string };
const EMPTY: Form = { fullName: '', phone: '', email: '', password: '', confirm: '' };

/** Kiểm tra phía client khi gửi; quy tắc mật khẩu theo KH-01 mục 8. */
function validate(form: Form, agreed: boolean): Record<string, string> {
  const errors: Record<string, string> = {};
  if (form.fullName.trim().length < 2) errors.fullName = 'Chưa nhập họ và tên.';
  if (!/^0\d{9}$/.test(form.phone.trim())) errors.phone = 'Số điện thoại gồm 10 chữ số, bắt đầu bằng 0.';
  if (!/^\S+@\S+\.\S+$/.test(form.email.trim())) errors.email = 'Email chưa đúng định dạng.';
  if (form.password.length < 8) errors.password = 'Mật khẩu cần có ít nhất 8 ký tự.';
  if (form.confirm !== form.password) errors.confirm = 'Mật khẩu nhập lại chưa khớp.';
  if (!agreed) errors.agreed = 'Cần đồng ý điều khoản và chính sách dữ liệu để đăng ký.';
  return errors;
}

/** KH-01 Đăng ký tài khoản: trạng thái a đến e. */
export function RegisterPage() {
  const navigate = useNavigate();
  const [form, setForm] = useState<Form>(EMPTY);
  const [choices, setChoices] = useState<Record<string, number>>({});
  const [agreed, setAgreed] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, setPending] = useState(false);
  const [duplicate, setDuplicate] = useState(false);
  const [systemError, setSystemError] = useState(false);
  const [done, setDone] = useState(false);

  // Công khai: khách đọc được văn bản trước khi đồng ý, và gửi đúng phiên bản vừa hiển thị.
  const terms = useQuery({
    queryKey: ['terms-versions', 'current'],
    queryFn: async () => (await api.get<TermsVersion & { content: string }>('/terms-versions/current', { anonymous: true })).data,
  });
  const currentTerms = terms.data;
  const documents = currentTerms?.consentDocuments;
  const selected = documents?.filter((d) => choices[d.purpose] === d.versionNo);

  const set = (key: keyof Form) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm((f) => ({ ...f, [key]: e.target.value }));

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!currentTerms) return;
    const found = validate(form, documents ? documents.length > 0 && documents.every((d) => !d.required || choices[d.purpose] === d.versionNo) : agreed);
    setErrors(found);
    setDuplicate(false);
    setSystemError(false);
    if (Object.keys(found).length > 0) return;
    setPending(true);
    try {
      await api.post('/auth/register', {
        anonymous: true,
        body: {
          fullName: form.fullName.trim(),
          phone: form.phone.trim(),
          email: form.email.trim(),
          password: form.password,
          ...(selected ? { consents: selected.map(({ purpose, versionNo }) => ({ purpose, versionNo })) } : { termsVersion: currentTerms.version }),
        },
      });
      setDone(true);
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) setDuplicate(true);
      else if (error instanceof ApiError && error.status === 400) setErrors(fieldErrorsOf(error));
      else if (error instanceof ApiError && error.status === 422) {
        setChoices({});
        setAgreed(false);
        setErrors({ agreed: 'Hãy kiểm tra lại các mục bắt buộc và phiên bản hiện hành.' });
        await terms.refetch();
      } else if (isConnectionProblem(error) || error instanceof ApiError) setSystemError(true);
      else throw error;
    } finally {
      setPending(false);
    }
  }

  if (done) {
    return (
      <CustomerAuth>
        <FormCard title="Đăng ký thành công">
          <Banner tone="good">Tài khoản của bạn đã được tạo. Hãy đăng nhập để đặt xe.</Banner>
          <Button size="lg" onClick={() => navigate('/dang-nhap')}>Đăng nhập</Button>
        </FormCard>
      </CustomerAuth>
    );
  }

  return (
    <CustomerAuth>
      <FormCard title="Đăng ký tài khoản">
        <form className="stack" onSubmit={submit} noValidate>
          {duplicate ? (
            <Banner tone="attention">
              Thông tin này đã được dùng cho một tài khoản. <Link to="/dang-nhap" className="link">Đăng nhập</Link> hoặc{' '}
              <Link to="/quen-mat-khau" className="link">đặt lại mật khẩu</Link>.
            </Banner>
          ) : null}
          {systemError ? (
            <Banner tone="warning" action={<Button kind="secondary" type="submit">Thử lại</Button>}>
              Chưa đăng ký được do lỗi hệ thống. Thử lại sau ít phút.
            </Banner>
          ) : null}
          <TextInput label="Họ và tên" autoComplete="name" value={form.fullName} onChange={set('fullName')} error={errors.fullName} required />
          <TextInput label="Số điện thoại" type="tel" autoComplete="tel" inputMode="numeric" value={form.phone} onChange={set('phone')} error={errors.phone} required />
          <TextInput label="Email" type="email" autoComplete="email" value={form.email} onChange={set('email')} error={errors.email} required />
          <PasswordInput label="Mật khẩu" autoComplete="new-password" value={form.password} onChange={set('password')} error={errors.password} hint="Từ 8 ký tự, không cần ký tự đặc biệt." required />
          <PasswordInput label="Nhập lại mật khẩu" autoComplete="new-password" value={form.confirm} onChange={set('confirm')} error={errors.confirm} required />
          {currentTerms ? (
            <details className="faq">
              <summary className="link">Đọc điều khoản và chính sách dữ liệu (phiên bản {currentTerms.version})</summary>
              <div className="contract-scroll" tabIndex={0} role="region" aria-label="Nội dung điều khoản">
                <p style={{ margin: 0, whiteSpace: 'pre-wrap' }}>{currentTerms.content}</p>
              </div>
            </details>
          ) : terms.isError ? (
            <Banner tone="warning" action={<Button kind="secondary" onClick={() => void terms.refetch()}>Thử lại</Button>}>
              Chưa tải được văn bản điều khoản nên chưa đăng ký được.
            </Banner>
          ) : null}
          {documents ? documents.map((d) => (
            <div className="stack" key={d.purpose}>
              <details className="faq">
                <summary className="link">{d.title} · Phiên bản {d.versionNo}</summary>
                <p style={{ whiteSpace: 'pre-wrap' }}>{d.content}</p>
              </details>
              <Checkbox label={`Tôi đồng ý với ${d.title} (${d.required ? 'bắt buộc' : 'tùy chọn'})`}
                checked={choices[d.purpose] === d.versionNo}
                onChange={(e) => setChoices({ ...choices, [d.purpose]: e.target.checked ? d.versionNo : -1 })} />
            </div>
          )) : <Checkbox
            checked={agreed}
            onChange={(e) => setAgreed(e.target.checked)}
            error={errors.agreed}
            label={`Tôi đồng ý với điều khoản thuê xe và chính sách dữ liệu cá nhân${currentTerms ? ` (phiên bản ${currentTerms.version})` : ''}.`}
          />}
          {documents && (errors.agreed || errors.consents || !documents.length) ? (
            <Banner tone="attention">{errors.agreed || errors.consents || 'Chưa có văn bản để xác nhận.'}</Banner>
          ) : null}
          <BottomActionBar>
            <Button type="submit" size="lg" loading={pending} loadingLabel="Đang đăng ký..." disabled={!currentTerms || documents?.length === 0 || terms.isFetching}>
              Đăng ký
            </Button>
          </BottomActionBar>
          <p className="text-muted" style={{ margin: 0 }}>
            Đã có tài khoản? <Link to="/dang-nhap" className="link">Đăng nhập</Link>
          </p>
        </form>
      </FormCard>
    </CustomerAuth>
  );
}
