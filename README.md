<p align="center">
  <img src="frontend/packages/ui/src/assets/logo.png" alt="VehicleOps" height="72">
</p>

# VehicleOps

Hệ thống quản lý vận hành cho cơ sở cho thuê phương tiện tự lái (xe máy, ô tô) nhiều chi nhánh. Kho mã này chứa phần **giao diện** và một **mock API** để chạy thử. Chưa có back-end thật: thanh toán VNPay và các chức năng AI đều được giả lập trong mock.

## Chạy nhanh

Cần **Node.js 20 trở lên** và **pnpm 10** (`npm install -g pnpm@10`). Không cần cơ sở dữ liệu.

```bash
git clone <địa chỉ kho>
cd <thư mục kho>/frontend
pnpm install
```

**Windows (PowerShell)**, ở thư mục gốc, một lệnh khởi động tất cả:

```powershell
.\chay-demo.ps1            # mock API + 5 ứng dụng, mở trang khách hàng
.\chay-demo.ps1 -Stop      # tắt tất cả
```

Nếu PowerShell chặn script: `powershell -ExecutionPolicy Bypass -File .\chay-demo.ps1`

**macOS, Linux** hoặc chạy thủ công, mỗi lệnh một cửa sổ terminal:

```bash
node demo-api/server.js              # mock API, cổng 3000 (chạy ở thư mục gốc)
cd frontend && pnpm dev:customer     # tương tự: dev:ops, dev:admin, dev:policy, dev:system
```

| Ứng dụng | Người dùng | Địa chỉ | Tài khoản thử |
|---|---|---|---|
| Khách hàng | Khách thuê xe | http://localhost:5171 | `kh1` |
| Tác nghiệp (PWA) | Nhân viên vận hành | http://localhost:5172 | `nvvh-q1` |
| Quản trị | Quản lý vận hành | http://localhost:5173 | `rom1` |
| Quản trị chính sách | Giám đốc | http://localhost:5174 | `gd1` |
| Quản trị hệ thống | IT Admin | http://localhost:5175 | `it1` |

Đăng nhập bằng `<tài khoản>@vehicleops.local`, mật khẩu `Demo@12345`. Mỗi vai trò nên dùng **một trình duyệt riêng** vì các cổng `localhost` dùng chung cookie.

Kịch bản trình diễn từng bước và cách xử lý sự cố: [HUONG_DAN_CHAY_VA_DEMO.md](HUONG_DAN_CHAY_VA_DEMO.md).

## Cấu trúc

```
frontend/
  apps/         customer, ops, admin, policy, system   (React, TypeScript, Vite)
  packages/     ui, domain, api-client, internal-auth, offline, reports, config
  e2e/          kiểm tra trên trình duyệt thật (Playwright)
  e2e-pwa/      kiểm tra PWA và ngoại tuyến
demo-api/       mock API bằng Node.js thuần, dữ liệu trong bộ nhớ
docs/           đặc tả giao diện và lịch sử quyết định
CLAUDE.md       tài liệu đặc tả chính
chay-demo.ps1   khởi động môi trường demo trên Windows
```

## Kiểm tra

Chạy trong `frontend/`:

```bash
pnpm typecheck
pnpm lint
pnpm test          # 296 test đơn vị (4 test tích hợp chỉ chạy khi đặt DEMO_API_URL)
pnpm build         # build cả năm ứng dụng
pnpm e2e           # 112 ca trên Chrome cài sẵn; tự khởi động mock và ứng dụng
pnpm e2e:pwa       # 5 ca PWA, ngoại tuyến
```

Số ca ghi theo lần chạy ngày 10/12/2026 trên Windows 11, Node 24.

## Tình trạng

Cả năm phân hệ đã có màn hình, nối với mock API và có test.

Chưa làm hoặc chưa kiểm chứng:

- Chưa có back-end thật; kiểu dữ liệu phía giao diện viết tay theo mock, chưa sinh từ OpenAPI.
- Khối "Gợi ý cho bạn" ở trang chủ chưa có vì API chưa cung cấp dữ liệu.
- Chưa có ảnh xe thật; giao diện dùng biểu tượng theo loại xe.
- Chưa đối chiếu bố cục từng màn với Figma bằng ảnh.
- Chưa thử trên iOS thật, chưa thử trình đọc màn hình.

## Tài liệu

| Tệp | Nội dung |
|---|---|
| [CLAUDE.md](CLAUDE.md) | Đặc tả UI/UX: vai trò, quy tắc nghiệp vụ, design system, API |
| [docs/uiux/](docs/uiux/) | Đặc tả từng màn ([mục lục](docs/uiux/dac-ta-man-hinh.md)), [danh mục màn](docs/uiux/danh-muc-man-hinh.md), [cây điều hướng](docs/uiux/cay-dieu-huong.md), [luồng người dùng](docs/uiux/luong-nguoi-dung.md) |
| [docs/uiux/lich-su-thong-nhat.md](docs/uiux/lich-su-thong-nhat.md) | Các quyết định và điểm lệch đã xử lý |
| [docs/nhat-ky-trien-khai.md](docs/nhat-ky-trien-khai.md) | Nhật ký triển khai theo phase |
| [docs/danh-gia-uiux-khach-hang-2026-12-10.md](docs/danh-gia-uiux-khach-hang-2026-12-10.md) | Bản đánh giá UI/UX app Khách hàng |
| [demo-api/README.md](demo-api/README.md) | Endpoint và tài khoản của mock API |
