# VehicleOps front-end

Monorepo pnpm. Cách cài, chạy, tài khoản thử và các lệnh kiểm tra: xem [README ở thư mục gốc](../README.md). Tệp này chỉ ghi những điều cần biết khi sửa mã.

| Ứng dụng (`apps/`) | Phân hệ | Cổng dev |
|---|---|---|
| `customer` | Khách hàng | 5171 |
| `ops` | Tác nghiệp (PWA) | 5172 |
| `admin` | Quản trị (ROM) | 5173 |
| `policy` | Quản trị chính sách (Giám đốc) | 5174 |
| `system` | Quản trị hệ thống (IT Admin) | 5175 |

| Package (`packages/`) | Nội dung |
|---|---|
| `ui` | Design token, component dùng chung, logo |
| `domain` | Nhãn trạng thái, định dạng tiền và thời gian, mã lỗi |
| `api-client` | Gọi API: làm mới phiên, `If-Match`, `Idempotency-Key`, sự kiện đẩy |
| `internal-auth` | Đăng nhập nội bộ và khung thanh bên |
| `offline` | Hàng đợi và bản nháp trong IndexedDB (dùng cho `ops`) |
| `reports` | Báo cáo dùng chung cho Quản trị và Giám đốc |
| `config` | Thiết lập test |

## Cấu hình

Mặc định các ứng dụng dùng API thật. Khi chạy với `demo-api`, dùng `chay-demo.ps1` hoặc thêm `--mode demo` vào lệnh Vite, ví dụ `pnpm --filter @vehicleops/customer dev --mode demo`. Chế độ này bật các màn mô phỏng VNPay, cấu hình dịch vụ và dự báo. Không dùng chế độ demo với dữ liệu thật.

Dev server chuyển tiếp `/api` tới `VITE_API_PROXY_TARGET` (mặc định `http://localhost:3000`). Sao chép `.env.example` của ứng dụng thành `.env.local` để đổi. Trình duyệt phải gọi API qua cùng origin với trang, vì cookie làm mới phiên có `Path=/api/v1/auth`.

## Triển khai

`pnpm build` tạo `apps/<tên>/dist`, triển khai độc lập được. Đây là ứng dụng một trang, nên máy chủ tĩnh phải trả `index.html` cho mọi đường dẫn không phải tệp. `VITE_API_BASE_URL` được ghi vào bản build; không đặt bí mật vào biến `VITE_*`.
