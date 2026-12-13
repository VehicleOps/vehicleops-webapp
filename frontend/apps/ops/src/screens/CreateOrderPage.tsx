import { useState } from 'react';
import { Link } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError, newIdempotencyKey } from '@vehicleops/api-client';
import { hasRentalPrice, rentalModel, type RentalModelResponse, availabilityFilter, VEHICLE_TYPE_OPTIONS, formatDateTime, formatMoney, formatRentalDuration, statusPresentation } from '@vehicleops/domain';
import { internalApi, useInternalSession } from '@vehicleops/internal-auth';
import { Banner, BottomActionBar, Button, EmptyState, Select, SkeletonList, StatusBadge, TextInput } from '@vehicleops/ui';
import { SearchX } from 'lucide-react';
import { ErrorBanner, fieldErrorsOf } from '../ErrorBanner';
import { toApiIso, useBranchName, useOnlineNow, useReservationOutcome } from '../lib';
import { RiskScore } from '../RiskScore';
import type { RiskAssessment } from '../types';

interface Customer { id: string; fullName: string; phone: string; email: string | null; riskAssessment?: RiskAssessment | null }
interface Model { id: string; name: string; type: string; seats: number; dailyRate: number; depositAmount: number }
interface Quote { priceListVersion?: number; days: number; extraHours?: number; dailyRate: number; rentalAmount: number; depositAmount: number; totalAmount: number }

const STEPS = ['Khách hàng', 'Xe và thời gian', 'Xác nhận'];

/** Vượt ngưỡng θ thì đơn chờ quản lý duyệt, kể cả đơn tạo hộ tại quầy. Máy chủ quyết định; đây chỉ để báo trước. */
const overThreshold = (risk: RiskAssessment | null | undefined) => Boolean(risk && risk.score > risk.threshold);

function Result({ requestId, risk, onBack }: { requestId: string; risk: RiskAssessment | null | undefined; onBack: () => void }) {
  const { query, done, exhausted } = useReservationOutcome(requestId);
  const d = query.data;
  if (!d || !done) return exhausted ? <Banner tone="warning">Hệ thống đang bận. Kiểm tra lại danh sách đơn sau ít phút.</Banner> : <Banner tone="waiting">Đang giữ xe và tạo đơn...</Banner>;
  if (d.status === 'SUCCEEDED' && d.rentalOrderId && d.orderStatus === 'PENDING_APPROVAL') {
    const status = statusPresentation('RentalOrder', d.orderStatus);
    return (
      <div className="stack">
        <section className="card stack" aria-label="Kết quả tạo đơn">
          <div className="row row--between">
            <h2 className="text-h2" style={{ margin: 0 }}>Đơn {d.rentalOrderId}</h2>
            <StatusBadge tone={status.tone} label={status.label} />
          </div>
          {risk !== undefined ? <RiskScore risk={risk} /> : null}
        </section>
        <Banner tone="waiting">Đã tạo đơn, đang chờ quản lý vận hành duyệt. Đơn chưa giữ xe và chưa thu cọc; báo khách chờ tại quầy.</Banner>
        <BottomActionBar>
          <Link to={`/don/${d.rentalOrderId}`} className="btn btn--secondary btn--lg">Xem đơn</Link>
          <Link to="/viec-hom-nay" className="btn btn--primary btn--lg">Về Việc hôm nay</Link>
        </BottomActionBar>
      </div>
    );
  }
  if (d.status === 'SUCCEEDED' && d.rentalOrderId) {
    return (
      <div className="stack">
        <Banner tone="good">Đã tạo đơn {d.rentalOrderId}.</Banner>
        <BottomActionBar>
          <Link to="/viec-hom-nay" className="btn btn--ghost btn--lg">Về Việc hôm nay</Link>
          <Link to={`/don/${d.rentalOrderId}/thu-tien`} className="btn btn--secondary btn--lg">Thu cọc tại quầy</Link>
          <Link to={`/don/${d.rentalOrderId}`} className="btn btn--primary btn--lg">Xem đơn</Link>
        </BottomActionBar>
      </div>
    );
  }
  return <Banner tone="attention" action={<Button kind="secondary" onClick={onBack}>Chọn lại xe</Button>}>Mẫu xe này vừa được giữ hết trong khung giờ đã chọn. Hãy chọn xe hoặc thời gian khác.</Banner>;
}

/** TN-02 Tạo đơn hộ, 3 bước: khách hàng (tìm theo điện thoại hoặc tạo hồ sơ), xe và thời gian, xác nhận. Cần mạng. */
export function CreateOrderPage() {
  const { state } = useInternalSession();
  const queryClient = useQueryClient();
  const branchId = state.status === 'authenticated' ? (state.user.branchIds[0] ?? '') : '';
  const branchName = useBranchName(branchId);
  const online = useOnlineNow();
  const [step, setStep] = useState(1);
  const [phone, setPhone] = useState('');
  const [byDocument, setByDocument] = useState(false);
  const [documentNumber, setDocumentNumber] = useState('');
  const [customer, setCustomer] = useState<Customer | null>(null);
  const [creating, setCreating] = useState(false);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [isNew, setIsNew] = useState(false);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [type, setType] = useState('');
  const [model, setModel] = useState<Model | null>(null);
  const [requestId, setRequestId] = useState<string | null>(null);
  const [key, setKey] = useState(newIdempotencyKey);

  const phoneOk = /^0\d{9}$/.test(phone);
  const docNumber = documentNumber.replace(/[\s.-]/g, '').toUpperCase();
  const lookupValid = byDocument ? /^[A-Z0-9]{6,20}$/.test(docNumber) : phoneOk;
  const search = useMutation({
    gcTime: 0,
    mutationFn: async () => (await internalApi.get<{ items: Customer[] }>('/customer-accounts', { query: byDocument ? { docNumber } : { phone } })).data.items,
  });
  const createCustomer = useMutation({
    mutationFn: () => internalApi.post<Customer>('/customer-accounts', { body: { fullName: fullName.trim(), phone, ...(email.trim() && { email: email.trim() }) } }),
    onSuccess: (res) => { setCustomer(res.data); setIsNew(true); setCreating(false); setStep(2); },
  });
  const timesOk = from !== '' && to !== '' && new Date(toApiIso(to)).getTime() > new Date(toApiIso(from)).getTime();
  const availability = useQuery({
    queryKey: ['counter-availability', branchId, from, to, type],
    enabled: step === 2 && timesOk && branchId !== '',
    queryFn: async () => (await internalApi.get<{ items: RentalModelResponse[] }>('/availability', { query: { branchId, from: toApiIso(from), to: toApiIso(to), ...availabilityFilter(type) } })).data.items.map(rentalModel).filter(hasRentalPrice).filter((m) => !type || m.type === type),
  });
  const quote = useQuery({
    queryKey: ['counter-quote', model?.id, branchId, from, to],
    enabled: step === 3 && model !== null,
    gcTime: 0,
    queryFn: async () => (await internalApi.post<Quote>('/rental-orders/quote', { body: { vehicleModelId: model?.id, pickupBranchId: branchId, pickupAt: toApiIso(from), returnAt: toApiIso(to) } })).data,
  });
  const submit = useMutation({
    mutationFn: () => internalApi.post<{ requestId: string }>('/rental-orders', {
      idempotencyKey: key,
      body: { priceListVersion: quote.data?.priceListVersion, customerId: customer?.id, vehicleModelId: model?.id, pickupBranchId: branchId, pickupAt: toApiIso(from), returnAt: toApiIso(to) },
    }),
    onSuccess: (res) => {
      setRequestId(res.data.requestId);
      void queryClient.invalidateQueries({ queryKey: ['work-queue'] });
    },
  });

  const stepper = (
    <ol className="plain-list" aria-label="Các bước" style={{ listStyle: 'none', padding: 0, flexDirection: 'row' }}>
      {STEPS.map((s, i) => <li key={s} aria-current={step === i + 1 ? 'step' : undefined} className={step === i + 1 ? 'text-body-strong' : 'text-muted'}>{i + 1}. {s}</li>)}
    </ol>
  );
  const heading = <h1 className="text-h1" style={{ margin: 0 }}>Tạo đơn hộ</h1>;
  if (requestId) {
    return <div className="stack">{heading}<Result requestId={requestId} risk={customer?.riskAssessment} onBack={() => { setRequestId(null); setKey(newIdempotencyKey()); setStep(2); }} /></div>;
  }

  const duplicate = createCustomer.error instanceof ApiError && createCustomer.error.status === 409;
  const errors = fieldErrorsOf(createCustomer.error);
  const found = search.data?.length === 1 ? search.data[0] : undefined;

  return (
    <div className="stack">
      {heading}
      {stepper}
      {!online ? <Banner tone="warning">Cần kết nối mạng để tạo đơn.</Banner> : null}
      <ErrorBanner error={(createCustomer.error && !duplicate && Object.keys(errors).length === 0 ? createCustomer.error : null) ?? submit.error} onRetry={() => createCustomer.error ? createCustomer.mutate() : submit.mutate()} onReload={() => { submit.reset(); setStep(2); }} />

      {step === 1 ? (
        <>
          <section className="card stack">
            <Select label="Tìm theo" value={byDocument ? "document" : "phone"} onChange={(e) => { setByDocument(e.target.value === "document"); search.reset(); setCustomer(null); setCreating(false); setDocumentNumber(""); }}>
              <option value="phone">Số điện thoại</option>
              <option value="document">Số giấy tờ</option>
            </Select>
            {byDocument ? <TextInput label="Số giấy tờ" autoComplete="off" maxLength={30} value={documentNumber} onChange={(e) => { setDocumentNumber(e.target.value); search.reset(); setCustomer(null); }} hint="Nhập đầy đủ số giấy tờ của khách." /> : <TextInput label="Số điện thoại khách" inputMode="numeric" value={phone} onChange={(e) => { search.reset(); setPhone(e.target.value.replace(/\D/g, '')); setCustomer(null); setCreating(false); }} error={phone !== '' && !phoneOk ? 'Nhập số điện thoại 10 số, bắt đầu bằng 0.' : undefined} />}
            <div><Button kind="secondary" disabled={!lookupValid || !online || search.isPending} onClick={() => { search.mutate(); setCustomer(null); setCreating(false); }}>Tìm khách</Button></div>
            {search.isPending ? <SkeletonList rows={1} /> : null}
            {search.isError ? <ErrorBanner error={search.error} onRetry={() => search.mutate()} /> : null}
            {found ? (
              <div className="row row--between">
                <span className="stack" style={{ gap: 'var(--space-1)' }}>
                  <span><span className="text-title">{found.fullName}</span><span className="text-small text-muted"> · {found.phone}</span></span>
                  {found.riskAssessment !== undefined ? <RiskScore risk={found.riskAssessment} /> : null}
                </span>
                <Button size="md" onClick={() => { setCustomer(found); setDocumentNumber(''); search.reset(); setIsNew(false); setStep(2); }}>Chọn khách</Button>
              </div>
            ) : null}
            {search.data && search.data.length > 1 ? <Banner tone="attention">Có nhiều hồ sơ trùng khớp. Hãy kiểm tra lại số điện thoại.</Banner> : null}
            {byDocument && search.data?.length === 0 ? <Banner tone="info">Chưa tìm thấy hồ sơ. Hãy tra cứu bằng số điện thoại.</Banner> : null}
            {!byDocument && search.data?.length === 0 && !creating ? (
              <Banner tone="info" action={<Button kind="secondary" onClick={() => setCreating(true)}>Tạo hồ sơ khách</Button>}>Chưa có khách với số này.</Banner>
            ) : null}
          </section>
          {creating ? (
            <section className="card stack" aria-label="Tạo hồ sơ khách">
              <h2 className="text-h2" style={{ margin: 0 }}>Tạo hồ sơ khách</h2>
              {duplicate ? <Banner tone="attention">Số điện thoại hoặc email này đã có hồ sơ. Hãy tìm lại bằng số điện thoại.</Banner> : null}
              <TextInput label="Họ và tên" required value={fullName} onChange={(e) => setFullName(e.target.value)} error={errors.fullName} />
              <TextInput label="Email (không bắt buộc)" type="email" value={email} onChange={(e) => setEmail(e.target.value)} error={errors.email} />
              <div><Button disabled={fullName.trim().length < 2 || !online} loading={createCustomer.isPending} loadingLabel="Đang tạo..." onClick={() => createCustomer.mutate()}>Tạo hồ sơ</Button></div>
            </section>
          ) : null}
        </>
      ) : null}

      {step === 2 ? (
        <>
          {customer ? <Banner tone="info">Khách: {customer.fullName} · {customer.phone}</Banner> : null}
          {isNew || customer?.riskAssessment === null ? <Banner tone="info">Khách mới, chưa đủ dữ liệu để đánh giá rủi ro.</Banner> : null}
          {!isNew && customer?.riskAssessment ? <RiskScore risk={customer.riskAssessment} /> : null}
          <section className="card stack">
            <p className="text-small text-muted" style={{ margin: 0 }}>Chi nhánh nhận xe: {branchName}</p>
            <TextInput label="Nhận xe" type="datetime-local" value={from} onChange={(e) => { setFrom(e.target.value); setModel(null); }} />
            <TextInput label="Trả xe" type="datetime-local" value={to} onChange={(e) => { setTo(e.target.value); setModel(null); }} error={to !== '' && from !== '' && !timesOk ? 'Thời gian trả xe phải sau thời gian nhận xe.' : undefined} />
            <Select label="Loại xe" value={type} onChange={(e) => { setType(e.target.value); setModel(null); }}>
              <option value="">Tất cả</option>
              {VEHICLE_TYPE_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </Select>
          </section>
          {timesOk && availability.isPending ? <SkeletonList rows={2} /> : null}
          {availability.isError ? <ErrorBanner error={availability.error} onRetry={() => void availability.refetch()} /> : null}
          {availability.data && availability.data.length === 0 ? <EmptyState icon={SearchX} title="Không có xe phù hợp" body="Thử đổi thời gian hoặc loại xe." /> : null}
          {availability.data && availability.data.length > 0 ? (
            <ul className="plain-list" style={{ listStyle: 'none', padding: 0 }} aria-label="Mẫu xe còn trống">
              {availability.data.map((m) => (
                <li key={m.id}>
                  <button type="button" className="work-row" aria-pressed={model?.id === m.id} onClick={() => setModel(m)} style={{ width: '100%', textAlign: 'left', outline: model?.id === m.id ? '2px solid var(--color-primary)' : undefined }}>
                    <span><span className="text-title">{m.name}</span><span className="text-small text-muted work-row__line">{m.seats} chỗ · {formatMoney(m.dailyRate)} / ngày · Cọc {formatMoney(m.depositAmount)}</span></span>
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
          <BottomActionBar>
            <Button kind="secondary" size="lg" onClick={() => setStep(1)}>Quay lại</Button>
            <Button size="lg" disabled={!model} onClick={() => setStep(3)}>Tiếp tục</Button>
          </BottomActionBar>
        </>
      ) : null}

      {step === 3 && customer && model ? (
        <>
          {customer.riskAssessment !== undefined ? <RiskScore risk={customer.riskAssessment} /> : null}
          {overThreshold(customer.riskAssessment) ? <Banner tone="warning">Tỷ lệ rủi ro vượt ngưỡng: đơn sẽ chờ quản lý duyệt, khách cần chờ tại quầy.</Banner> : null}
          <section className="card stack" aria-label="Tóm tắt đơn">
            <dl className="kv">
              <dt>Khách</dt><dd>{customer.fullName} · {customer.phone}</dd>
              <dt>Mẫu xe</dt><dd>{model.name}</dd>
              <dt>Chi nhánh</dt><dd>{branchName}</dd>
              <dt>Nhận xe</dt><dd>{formatDateTime(toApiIso(from))}</dd>
              <dt>Trả xe</dt><dd>{formatDateTime(toApiIso(to))}</dd>
              {quote.data ? (
                <>
                  <dt>Thời gian tính tiền</dt><dd>{formatRentalDuration(quote.data.days, quote.data.extraHours)}</dd>
                  <dt>Tiền thuê</dt><dd>{formatMoney(quote.data.rentalAmount)}</dd>
                  <dt>Tiền cọc</dt><dd>{formatMoney(quote.data.depositAmount)}</dd>
                  <dt>Tổng</dt><dd><strong>{formatMoney(quote.data.totalAmount)}</strong></dd>
                </>
              ) : null}
            </dl>
            {quote.isPending ? <SkeletonList rows={1} /> : null}
            {quote.isError ? <ErrorBanner error={quote.error} onRetry={() => void quote.refetch()} /> : null}
          </section>
          <BottomActionBar>
            <Button kind="secondary" size="lg" onClick={() => setStep(2)}>Quay lại</Button>
            <Button size="lg" disabled={!quote.isSuccess || !online} loading={submit.isPending} loadingLabel="Đang tạo đơn..." onClick={() => submit.mutate()}>Tạo đơn</Button>
          </BottomActionBar>
        </>
      ) : null}
    </div>
  );
}
