import { isDemoApi } from './api/client';

const STEPS = [
  { title: 'Tìm xe', body: 'Chọn chi nhánh, thời gian nhận trả và loại xe để xem mẫu xe còn trống.' },
  { title: 'Đặt xe', body: 'Xem báo giá và gửi yêu cầu giữ chỗ.' },
  { title: 'Ký hợp đồng và đặt cọc', body: isDemoApi() ? 'Thử đặt cọc trực tuyến qua VNPay giả lập.' : 'Ký hợp đồng và đặt cọc bằng tiền mặt tại quầy trước khi hết hạn giữ chỗ.' },
  { title: 'Nhận xe tại chi nhánh', body: 'Mang giấy tờ để nhân viên kiểm tra, cùng xác nhận biên bản bàn giao.' },
  { title: 'Trả xe', body: 'Trả xe tại chi nhánh, nhận lại tiền cọc sau khi quyết toán.' },
];

/** Dải "Quy trình thuê" dùng ở trang chủ và ở Đơn của tôi khi chưa có đơn. */
export function RentalProcess({ className = '' }: { className?: string }) {
  return (
    <section id="quy-trinh" className={`road ${className}`} aria-labelledby="quy-trinh-title">
      <div className="wrap">
        <h2 id="quy-trinh-title" className="text-section">Quy trình thuê</h2>
        <ol className="stops">
          {STEPS.map((s) => (
            <li key={s.title}>
              <p className="stops__title">{s.title}</p>
              <p>{s.body}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
