import { useState } from 'react';
import type { FormEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { MapPin } from 'lucide-react';
import { hasRentalPrice, VEHICLE_TYPE_OPTIONS, unitLabel } from '@vehicleops/domain';
import { Banner, Button, Select, SkeletonList, TextInput } from '@vehicleops/ui';
import { api, isDemoApi } from '../api/client';
import type { ListResponse, Order } from '../api/types';
import { useSession } from '../session/SessionProvider';
import { readBooking, validateTimes, writeBooking, whenHint } from '../booking';
import { useBranches, usePolicyParameters, useVehicleModels } from '../queries';
import { ModelCard } from './ModelCard';

/** D-30: giờ mở cửa dùng chung cho mọi chi nhánh, là cấu hình của ứng dụng khách. */
const BRANCH_OPEN_HOURS: string = import.meta.env.VITE_BRANCH_OPEN_HOURS ?? '07:00-21:00';

const STEPS = [
  { title: 'Tìm xe', body: 'Chọn chi nhánh, thời gian nhận trả và loại xe để xem mẫu xe còn trống.' },
  { title: 'Đặt xe', body: 'Xem báo giá và gửi yêu cầu giữ chỗ.' },
  { title: 'Ký hợp đồng và đặt cọc', body: isDemoApi() ? 'Thử đặt cọc trực tuyến qua VNPay giả lập.' : 'Ký hợp đồng và đặt cọc bằng tiền mặt tại quầy trước khi hết hạn giữ chỗ.' },
  { title: 'Nhận xe tại chi nhánh', body: 'Mang giấy tờ để nhân viên kiểm tra, cùng xác nhận biên bản bàn giao.' },
  { title: 'Trả xe', body: 'Trả xe tại chi nhánh, nhận lại tiền cọc sau khi quyết toán.' },
];

/** Hỏi đáp là nội dung tĩnh của giao diện (Mục 7.1 KH-00); mọi con số lấy từ tham số chính sách, không viết cứng. */
function buildFaq(val: (key: string) => string | null): { question: string; answer: string }[] {
  const p = val('P');
  const h = val('H');
  const g = val('G');
  return [
    { question: 'Tôi cần mang giấy tờ gì khi nhận xe?', answer: 'Người nhận xe phải là người đứng tên hợp đồng, mang bản gốc căn cước công dân hoặc hộ chiếu và giấy phép lái xe còn hạn, đúng hạng với loại xe thuê. Nhân viên kiểm tra trực tiếp tại chi nhánh kể cả khi bạn đã đặt trực tuyến; giấy tờ không đạt thì đơn bị hủy.' },
    { question: 'Đặt cọc như thế nào?', answer: `Sau khi đơn được xác nhận, bạn có ${p ?? 'thời gian giữ chỗ'} để ký hợp đồng và đặt cọc ${isDemoApi() ? 'qua VNPay giả lập.' : 'bằng tiền mặt tại quầy. VNPay chưa khả dụng.'} Đơn tự hủy nếu hết hạn mà chưa đặt cọc.` },
    { question: 'Tôi có thể hủy đơn không?', answer: h ? `Hủy trước giờ nhận xe ít nhất ${h} được hoàn toàn bộ tiền cọc. Hủy muộn hơn có thể mất một phần tiền cọc giữ chỗ.` : 'Bạn hủy được đơn trước khi nhận xe. Mức hoàn cọc hiển thị trước khi bạn xác nhận hủy.' },
    { question: 'Trả xe trễ thì sao?', answer: g ? `Trả xe trễ trong ${g} không tính phí. Trễ lâu hơn có thể phát sinh phụ phí, mức cụ thể xem ở mục Chính sách.` : 'Trả xe trễ có thể phát sinh phụ phí, mức cụ thể xem ở mục Chính sách.' },
    { question: 'Tôi muốn thuê thêm giờ thì làm thế nào?', answer: 'Khi đang thuê, vào Đơn của tôi và chọn Gia hạn. Hệ thống báo giá phần thêm trước khi bạn xác nhận.' },
    { question: 'Xe gặp sự cố trong lúc thuê thì sao?', answer: 'Vào Đơn của tôi, chọn Báo sự cố, mô tả và đính kèm ảnh. Cơ sở sẽ liên hệ và thông báo kết quả xử lý cho bạn.' },
  ];
}

/** KH-00 Trang chủ giới thiệu dịch vụ. */
export function HomePage() {
  const navigate = useNavigate();
  const branches = useBranches();
  const models = useVehicleModels();
  const policy = usePolicyParameters();
  const { state } = useSession();
  // KH-00b: khách đã đăng nhập thấy banner khi có đơn đang thuê hoặc quá hạn.
  const rentingQuery = useQuery({
    queryKey: ['orders', 'home-banner'],
    enabled: state.status === 'authenticated',
    queryFn: async () => (await api.get<ListResponse<Order>>('/rental-orders', { query: { page: 1, pageSize: 20 } })).data.items,
  });
  const renting = rentingQuery.data?.find((o) => o.status === 'IN_PROGRESS' || o.status === 'OVERDUE');
  const [form, setForm] = useState(readBooking(new URLSearchParams()));
  const [showErrors, setShowErrors] = useState(false);
  const branchId = form.branch || branches.data?.[0]?.id || '';
  const errors = validateTimes(form.from, form.to);

  function search(e: FormEvent) {
    e.preventDefault();
    setShowErrors(true);
    if (errors.from || errors.to) return;
    navigate(`/tim-xe?${writeBooking({ ...form, branch: branchId })}`);
  }

  const p = policy.data;
  const val = (key: string) => (p?.[key] ? `${p[key]?.value} ${unitLabel(p[key]?.unit ?? '')}` : null);

  const faq = buildFaq(val);

  return (
    <div className="stack" style={{ gap: 'var(--space-8)' }}>
      {renting ? (
        <Banner tone="info" action={<Link to="/don" className="btn btn--secondary">Xem đơn</Link>}>
          Bạn đang có đơn thuê {renting.id}{renting.status === 'OVERDUE' ? ' đã quá hạn trả xe' : ' đang diễn ra'}.
        </Banner>
      ) : null}

      <section className="hero stack" aria-labelledby="hero-title">
        <h1 id="hero-title" className="text-display" style={{ margin: 0 }}>Thuê xe tự lái dễ dàng</h1>
        <p className="text-muted" style={{ margin: 0 }}>Chọn thời gian, xem mẫu xe còn trống và nhận xe tại chi nhánh.</p>
        <form className="hero-form" onSubmit={search} noValidate>
          <Select label="Chi nhánh" value={branchId} onChange={(e) => setForm({ ...form, branch: e.target.value })}>
            {(branches.data ?? []).map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </Select>
          <TextInput label="Nhận xe" type="datetime-local" value={form.from} hint={whenHint(form.from)} onChange={(e) => setForm({ ...form, from: e.target.value })} error={showErrors ? errors.from : undefined} />
          <TextInput label="Trả xe" type="datetime-local" value={form.to} hint={whenHint(form.to)} onChange={(e) => setForm({ ...form, to: e.target.value })} error={showErrors ? errors.to : undefined} />
          <Select label="Loại xe" value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}>
            <option value="">Tất cả</option>
            {VEHICLE_TYPE_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </Select>
          <Button type="submit" size="lg">Tìm xe</Button>
        </form>
      </section>

      <section id="loai-xe" className="stack" aria-labelledby="loai-xe-title">
        <h2 id="loai-xe-title" className="text-h1" style={{ margin: 0 }}>Loại xe</h2>
        {models.isPending ? <SkeletonList rows={3} /> : models.isError ? (
          <Banner tone="warning" action={<Button kind="secondary" onClick={() => void models.refetch()}>Thử lại</Button>}>Mất kết nối. Thao tác chưa được gửi; thử lại khi có mạng.</Banner>
        ) : (
          <div className="model-grid">
            {models.data.filter(hasRentalPrice).map((m) => <ModelCard key={m.id} model={m} to={`/mau-xe/${m.id}`} />)}
          </div>
        )}
      </section>

      <section id="quy-trinh" className="stack" aria-labelledby="quy-trinh-title">
        <h2 id="quy-trinh-title" className="text-h1" style={{ margin: 0 }}>Quy trình thuê</h2>
        <ol className="steps">
          {STEPS.map((s) => (
            <li key={s.title} className="card">
              <p className="text-title" style={{ margin: 0 }}>{s.title}</p>
              <p className="text-muted" style={{ margin: 0 }}>{s.body}</p>
            </li>
          ))}
        </ol>
      </section>

      <section id="chinh-sach" className="stack" aria-labelledby="chinh-sach-title">
        <h2 id="chinh-sach-title" className="text-h1" style={{ margin: 0 }}>Chính sách</h2>
        <div className="card">
          {p ? (
            <ul className="plain-list">
              {val('H') ? <li>Hủy trước giờ nhận xe {val('H')} được hoàn toàn bộ tiền cọc.</li> : null}
              {p.FORFEIT_RATE ? <li>Hủy muộn hoặc không đến nhận: mất {p.FORFEIT_RATE.value}% tiền cọc giữ chỗ.</li> : null}
              {val('G') ? <li>Trả xe trễ trong {val('G')} không tính phí.</li> : null}
              {val('M') ? <li>Trả xe trễ quá {val('M')} tính thêm một ngày thuê.</li> : null}
            </ul>
          ) : policy.isError ? <p className="text-muted" style={{ margin: 0 }}>Chưa tải được chính sách.</p> : <SkeletonList rows={2} />}
        </div>
      </section>

      <section id="chi-nhanh" className="stack" aria-labelledby="chi-nhanh-title">
        <h2 id="chi-nhanh-title" className="text-h1" style={{ margin: 0 }}>Chi nhánh</h2>
        {branches.isPending ? <SkeletonList rows={2} /> : (
          <div className="card-flow">
            {(branches.data ?? []).map((b) => (
              <div key={b.id} className="card stack">
                <p className="text-title row" style={{ margin: 0 }}><MapPin size={20} aria-hidden="true" />{b.name}</p>
                <p className="text-muted" style={{ margin: 0 }}>{b.address}</p>
                <p className="text-small text-muted" style={{ margin: 0 }}>Giờ mở cửa: {(b.openHours ?? BRANCH_OPEN_HOURS).replace('-', ' đến ')}</p>
              </div>
            ))}
          </div>
        )}
      </section>
      <section id="hoi-dap" className="stack" aria-labelledby="hoi-dap-title">
        <h2 id="hoi-dap-title" className="text-h1" style={{ margin: 0 }}>Hỏi đáp</h2>
        <div className="stack" style={{ gap: 'var(--space-2)' }}>
          {faq.map((item) => (
            <details key={item.question} className="card faq">
              <summary className="text-title">{item.question}</summary>
              <p style={{ margin: 'var(--space-2) 0 0' }}>{item.answer}</p>
            </details>
          ))}
        </div>
      </section>
    </div>
  );
}
