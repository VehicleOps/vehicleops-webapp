import { useState } from 'react';
import type { FormEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { hasRentalPrice, VEHICLE_TYPE_OPTIONS, unitLabel } from '@vehicleops/domain';
import { Banner, Button, Select, SkeletonList, TextInput } from '@vehicleops/ui';
import { api, isDemoApi } from '../api/client';
import type { ListResponse, Order } from '../api/types';
import { useSession } from '../session/SessionProvider';
import { readBooking, validateTimes, writeBooking, whenHint } from '../booking';
import { useBranches, usePolicyParameters, useVehicleModels } from '../queries';
import { ModelCard } from './ModelCard';
import { RentalProcess } from '../RentalProcess';
import accentCutout from '../assets/hero/hyundai-accent-tach-nen.webp';
import accentCutoutSmall from '../assets/hero/hyundai-accent-tach-nen-640.webp';
import visionCutout from '../assets/hero/honda-vision-tach-nen.webp';
import visionCutoutSmall from '../assets/hero/honda-vision-tach-nen-420.webp';

/** D-30: giờ mở cửa dùng chung cho mọi chi nhánh, là cấu hình của ứng dụng khách. */
const BRANCH_OPEN_HOURS: string = import.meta.env.VITE_BRANCH_OPEN_HOURS ?? '07:00-21:00';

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

  // Số lớn bên trái lặp lại số trong câu, nên ẩn với trình đọc màn hình. Tham số API không trả thì bỏ cả dòng.
  const rules = [
    val('H') ? { num: val('H'), text: `Hủy trước giờ nhận xe ${val('H')} được hoàn toàn bộ tiền cọc.` } : null,
    p?.FORFEIT_RATE ? { num: `${p.FORFEIT_RATE.value}%`, text: `Hủy muộn hoặc không đến nhận: mất ${p.FORFEIT_RATE.value}% tiền cọc giữ chỗ.` } : null,
    val('G') ? { num: val('G'), text: `Trả xe trễ trong ${val('G')} không tính phí.` } : null,
    val('M') ? { num: val('M'), text: `Trả xe trễ quá ${val('M')} tính thêm một ngày thuê.` } : null,
  ].filter((r) => r !== null);

  return (
    <div className="home">
      {renting ? (
        <div className="wrap home__banner">
          <Banner tone="info" action={<Link to="/don" className="btn btn--secondary">Xem đơn</Link>}>
            Bạn đang có đơn thuê {renting.id}{renting.status === 'OVERDUE' ? ' đã quá hạn trả xe' : ' đang diễn ra'}.
          </Banner>
        </div>
      ) : null}

      <section aria-labelledby="hero-title">
        <div className="hero">
          <div className="wrap hero__inner">
            <div className="hero__copy">
              <h1 id="hero-title" className="text-display"><span className="hero__keep">Thuê xe tự lái</span> dễ dàng</h1>
              <p>Chọn thời gian, xem mẫu xe còn trống và nhận xe tại chi nhánh.</p>
            </div>
            <div className="hero__art" aria-hidden="true">
              <img className="hero__car" src={accentCutout} srcSet={`${accentCutoutSmall} 640w, ${accentCutout} 935w`} sizes="(max-width: 1023px) 280px, 620px" alt="" width={935} height={482} fetchPriority="high" />
              <img className="hero__moto" src={visionCutout} srcSet={`${visionCutoutSmall} 420w, ${visionCutout} 610w`} sizes="(max-width: 1023px) 140px, 280px" alt="" width={610} height={497} fetchPriority="high" />
            </div>
          </div>
          <div className="lane hero__lane" />
        </div>
        <div className="wrap">
          <form className="finder" onSubmit={search} noValidate>
            <Select label="Chi nhánh" value={branchId} onChange={(e) => setForm({ ...form, branch: e.target.value })}>
              {(branches.data ?? []).map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </Select>
            <TextInput label="Nhận xe" type="datetime-local" value={form.from} hint={whenHint(form.from)} onChange={(e) => setForm({ ...form, from: e.target.value })} error={showErrors ? errors.from : undefined} />
            <TextInput label="Trả xe" type="datetime-local" value={form.to} hint={whenHint(form.to)} onChange={(e) => setForm({ ...form, to: e.target.value })} error={showErrors ? errors.to : undefined} />
            <Select label="Loại xe" value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}>
              <option value="">Tất cả</option>
              {VEHICLE_TYPE_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </Select>
            <Button type="submit">Tìm xe</Button>
          </form>
        </div>
      </section>

      <section id="loai-xe" className="wrap home__section" aria-labelledby="loai-xe-title">
        <h2 id="loai-xe-title" className="text-section">Loại xe</h2>
        {models.isPending ? <SkeletonList rows={3} /> : models.isError ? (
          <Banner tone="warning" action={<Button kind="secondary" onClick={() => void models.refetch()}>Thử lại</Button>}>Mất kết nối. Thao tác chưa được gửi; thử lại khi có mạng.</Banner>
        ) : (
          <div className="model-grid">
            {models.data.filter(hasRentalPrice).map((m) => <ModelCard key={m.id} model={m} to={`/mau-xe/${m.id}`} />)}
          </div>
        )}
      </section>

      <RentalProcess />

      <div className="wrap home__section home__two">
        <section id="chinh-sach" aria-labelledby="chinh-sach-title">
          <h2 id="chinh-sach-title" className="text-section">Chính sách</h2>
          {p ? (
            <ul className="rule-list">
              {rules.map((r) => (
                <li key={r.text}>
                  <span className="text-num" aria-hidden="true">{r.num}</span>
                  <span>{r.text}</span>
                </li>
              ))}
            </ul>
          ) : policy.isError ? <p className="text-muted">Chưa tải được chính sách.</p> : <SkeletonList rows={2} />}
        </section>

        <section id="chi-nhanh" aria-labelledby="chi-nhanh-title">
          <h2 id="chi-nhanh-title" className="text-section">Chi nhánh</h2>
          {branches.isPending ? <SkeletonList rows={2} /> : (
            <ul className="branch-list">
              {(branches.data ?? []).map((b) => (
                <li key={b.id}>
                  <p className="branch-list__name">{b.name}</p>
                  <p className="text-muted">{b.address}</p>
                  <p className="text-muted">Giờ mở cửa: {(b.openHours ?? BRANCH_OPEN_HOURS).replace('-', ' đến ')}</p>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <section id="hoi-dap" className="wrap home__section home__faq" aria-labelledby="hoi-dap-title">
        <h2 id="hoi-dap-title" className="text-section">Hỏi đáp</h2>
        <div className="faq-columns">
          {faq.map((item) => (
            <details key={item.question} className="faq">
              <summary className="text-title">{item.question}</summary>
              <p>{item.answer}</p>
            </details>
          ))}
        </div>
      </section>
    </div>
  );
}
