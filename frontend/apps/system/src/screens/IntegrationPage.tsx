import { useState } from 'react';
import { NavLink } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { internalApi, isDemoApi } from '@vehicleops/internal-auth';
import { Banner, Button, Checkbox, Select, SkeletonList, StatusBadge, TextInput } from '@vehicleops/ui';
import { ErrorBanner, fieldErrorsOf } from '../ErrorBanner';
import type { Integration, TestResult } from '../types';

export type Provider = 'vnpay' | 'email' | 'llm';
const SECRET: Record<Provider, string> = { vnpay: 'secretKey', email: 'password', llm: 'apiKey' };
const TITLE: Record<Provider, string> = { vnpay: 'Cổng thanh toán', email: 'Dịch vụ email', llm: 'Nhà cung cấp LLM' };
const SERVICE_INFO: Record<Provider, string> = {
  vnpay: 'VNPay chưa khả dụng. Nhân viên thu và hoàn tiền mặt tại quầy.',
  email: 'Máy chủ quản lý cấu hình email. Màn hình này chưa thể xác định trạng thái gửi thư.',
  llm: 'Mô hình AI chưa khả dụng. Hệ thống dùng mức nền theo luật để quản lý xem xét và quyết định.',
};
const CHECK_LABEL: Record<string, string> = {
  CONFIG_COMPLETE: 'Cấu hình đầy đủ', SERVICE_ENABLED: 'Dịch vụ đang bật', ENVIRONMENT_REACHABLE: 'Kết nối được môi trường',
  SIGNATURE_SELF_TEST: 'Kiểm tra chữ ký', SERVER_REACHABLE: 'Kết nối được máy chủ', CREDENTIALS_ACCEPTED: 'Thông tin đăng nhập hợp lệ',
};
const checkLabel = (c: string) => CHECK_LABEL[c] ?? 'Kiểm tra khác';

/** Khung tab Dịch vụ bên ngoài (HT-07, HT-08, HT-09). */
export function ServicesLayout({ provider }: { provider: Provider }) {
  return (
    <div className="stack">
      <h1 className="text-h1" style={{ margin: 0 }}>Dịch vụ bên ngoài</h1>
      <nav className="tabs" aria-label="Dịch vụ">
        {(['vnpay', 'email', 'llm'] as const).map((p) => (
          <NavLink key={p} to={`/dich-vu/${p}`} className={({ isActive }) => `tab${isActive ? ' tab--active' : ''}`}>{TITLE[p]}</NavLink>
        ))}
      </nav>
      {isDemoApi() ? (
        <>
          <Banner tone="info">Chế độ demo. Cấu hình và kết quả kiểm tra đều được mô phỏng.</Banner>
          <IntegrationForm key={provider} provider={provider} />
        </>
      ) : (
        <section className="card stack">
          <h2 className="text-title" style={{ margin: 0 }}>{TITLE[provider]}</h2>
          <p style={{ margin: 0 }}>{SERVICE_INFO[provider]}</p>
          <p className="text-muted" style={{ margin: 0 }}>Chưa hỗ trợ lưu cấu hình hoặc kiểm tra kết nối tại đây.</p>
        </section>
      )}
    </div>
  );
}

type Draft = Record<string, string | number | boolean>;

function IntegrationForm({ provider }: { provider: Provider }) {
  const query = useQuery({
    queryKey: ['integration', provider],
    queryFn: async () => { const r = await internalApi.get<Integration>(`/integrations/${provider}`); return { data: r.data, etag: r.etag }; },
  });
  if (query.isPending) return <SkeletonList rows={4} />;
  if (query.isError) return <ErrorBanner error={query.error} onRetry={() => void query.refetch()} />;
  // key theo phiên bản: lưu xong tải lại thì biểu mẫu khởi tạo lại từ dữ liệu máy chủ, ô khóa bí mật trống.
  return <IntegrationFields key={query.data.data.version} provider={provider} server={query.data.data} etag={query.data.etag} onReload={() => void query.refetch()} />;
}

const EDITABLE: Record<Provider, string[]> = {
  vnpay: ['enabled', 'merchantCode', 'ipnUrl', 'environment'],
  email: ['enabled', 'host', 'port', 'username', 'fromAddress', 'useTls'],
  llm: ['enabled', 'vendor', 'model', 'endpoint', 'timeoutSeconds'],
};

function IntegrationFields({ provider, server, etag, onReload }: { provider: Provider; server: Integration; etag: string | null; onReload: () => void }) {
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState<Draft>(() => Object.fromEntries(EDITABLE[provider].map((k) => [k, server[k] as string | number | boolean])));
  const [secret, setSecret] = useState('');
  const [saved, setSaved] = useState(false);
  const [result, setResult] = useState<TestResult | null>(null);
  const set = (k: string, v: string | number | boolean) => { setSaved(false); setResult(null); setDraft((d) => ({ ...d, [k]: v })); };
  const secretSet = Boolean(server[`${SECRET[provider]}Set`]);

  const save = useMutation({
    mutationFn: () => {
      const body: Record<string, unknown> = { ...draft };
      if (secret) body[SECRET[provider]] = secret;
      return internalApi.put<Integration>(`/integrations/${provider}`, { body, ifMatch: etag ?? undefined });
    },
    onSuccess: async () => { setSaved(true); setResult(null); await queryClient.invalidateQueries({ queryKey: ['integration', provider] }); },
  });
  const test = useMutation({
    mutationFn: async () => (await internalApi.post<TestResult>(`/integrations/${provider}/test`, { body: {} })).data,
    onSuccess: (r) => setResult(r),
  });
  const errors = fieldErrorsOf(save.error);

  const str = (k: string) => String(draft[k] ?? '');
  return (
    <div className="service-split">
    <div className="stack">
      {saved ? <Banner tone="good">Đã lưu cấu hình. Hãy kiểm tra kết nối để chắc chắn dịch vụ hoạt động.</Banner> : null}
      <ErrorBanner error={Object.keys(errors).length ? null : save.error ?? test.error} onReload={() => { save.reset(); onReload(); }} />
      <Checkbox label="Bật dịch vụ" checked={Boolean(draft['enabled'])} onChange={(e) => set('enabled', e.target.checked)} />
      {provider === 'vnpay' ? (
        <>
          <TextInput label="Mã merchant" required value={str('merchantCode')} onChange={(e) => set('merchantCode', e.target.value)} error={errors.merchantCode} />
          <TextInput label="URL nhận kết quả thanh toán (IPN)" required value={str('ipnUrl')} onChange={(e) => set('ipnUrl', e.target.value)} error={errors.ipnUrl} />
          <Select label="Môi trường" value={str('environment')} onChange={(e) => set('environment', e.target.value)} error={errors.environment}>
            <option value="SANDBOX">Thử nghiệm</option><option value="PRODUCTION">Thật</option>
          </Select>
        </>
      ) : null}
      {provider === 'email' ? (
        <>
          <TextInput label="Máy chủ" required value={str('host')} onChange={(e) => set('host', e.target.value)} error={errors.host} />
          <TextInput label="Cổng" required type="number" value={str('port')} onChange={(e) => set('port', Number(e.target.value))} error={errors.port} />
          <TextInput label="Tên đăng nhập" value={str('username')} onChange={(e) => set('username', e.target.value)} />
          <TextInput label="Địa chỉ gửi" required value={str('fromAddress')} onChange={(e) => set('fromAddress', e.target.value)} error={errors.fromAddress} />
          <Checkbox label="Dùng TLS" checked={Boolean(draft['useTls'])} onChange={(e) => set('useTls', e.target.checked)} />
        </>
      ) : null}
      {provider === 'llm' ? (
        <>
          <Select label="Nhà cung cấp" value={str('vendor')} onChange={(e) => set('vendor', e.target.value)} error={errors.vendor}>
            <option value="ANTHROPIC">Anthropic</option><option value="OPENAI">OpenAI</option><option value="LOCAL">Máy chủ nội bộ</option>
          </Select>
          <TextInput label="Mô hình" required value={str('model')} onChange={(e) => set('model', e.target.value)} error={errors.model} />
          <TextInput label="Địa chỉ dịch vụ" required value={str('endpoint')} onChange={(e) => set('endpoint', e.target.value)} error={errors.endpoint} />
          <TextInput label="Thời gian chờ (giây)" required type="number" value={str('timeoutSeconds')} onChange={(e) => set('timeoutSeconds', Number(e.target.value))} error={errors.timeoutSeconds} />
        </>
      ) : null}
      <TextInput label={provider === 'vnpay' ? 'Khóa bí mật' : provider === 'email' ? 'Mật khẩu' : 'Khóa API'} type="password" autoComplete="new-password"
        value={secret} onChange={(e) => { setSaved(false); setSecret(e.target.value); }} error={errors[SECRET[provider]]}
        hint={secretSet ? 'Đã có giá trị được lưu. Để trống nếu không muốn đổi; giá trị cũ không hiển thị lại.' : 'Chưa có giá trị. Giá trị sẽ không hiển thị lại sau khi lưu.'} />
      <div className="row">
        <Button loading={save.isPending} loadingLabel="Đang lưu..." onClick={() => save.mutate()}>Lưu cấu hình</Button>
        <Button kind="secondary" loading={test.isPending} loadingLabel="Đang kiểm tra..." onClick={() => test.mutate()}>Kiểm tra kết nối</Button>
      </div>
    </div>
    <aside className="stack" aria-label="Tình trạng kết nối">
      <h2 className="text-title" style={{ margin: 0 }}>Tình trạng kết nối</h2>
      {result ? (
        <Banner tone={result.ok ? 'good' : 'attention'}>
          <strong>{result.ok ? 'Kết nối thành công' : 'Kết nối chưa đạt'}</strong>
          <ul className="plain-list">{result.checks.map((c) => <li key={c.code}>{c.ok ? '✓' : '✗'} {checkLabel(c.code)}{c.detail ? `: ${c.detail}` : ''}</li>)}</ul>
        </Banner>
      ) : server.lastTest ? <StatusBadge tone={server.lastTest.ok ? 'good' : 'attention'} label={server.lastTest.ok ? 'Lần kiểm tra gần nhất: đạt' : 'Lần kiểm tra gần nhất: chưa đạt'} /> : <p className="text-muted" style={{ margin: 0 }}>Chưa kiểm tra kết nối.</p>}
    </aside>
    </div>
  );
}
