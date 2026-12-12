<p align="center">
  <img src="frontend/packages/ui/src/assets/logo.png" alt="VehicleOps" height="72">
</p>

# VehicleOps

Hệ thống quản lý vận hành cho cơ sở cho thuê phương tiện tự lái (xe máy, ô tô) nhiều chi nhánh. Kho mã gồm ba phần:

| Thư mục | Nội dung | Trạng thái |
|---|---|---|
| `frontend/` | Năm ứng dụng web (React) | Đủ màn, đang chạy với **mock API** |
| `demo-api/` | Mock API bằng Node.js, dữ liệu trong bộ nhớ | Dùng để trình diễn giao diện |
| `backend/` | API thật (NestJS, PostgreSQL) | Đang làm; **chưa nối với giao diện** |

Có hai cách chạy độc lập: [giao diện với mock API](#a-chạy-giao-diện-với-mock-api) (xem sản phẩm) và [back-end thật](#b-chạy-back-end) (phát triển, gọi API trực tiếp).

## Tiến độ (cập nhật 12/12/2026)

### Back-end

| Phần | Nội dung | Trạng thái |
|---|---|---|
| P1 Nền tảng | Đăng nhập, phiên, đặt lại mật khẩu, phân quyền, lưu vết, idempotency, ETag, hàng đợi | Xong |
| P2 Dữ liệu tham chiếu | Tài khoản, chi nhánh, tham số chính sách, điều khoản, đồng ý dữ liệu, mẫu xe, bảng giá, phương tiện, giấy tờ | Xong |
| P3 Đặt xe | Tra xe trống, báo giá (kể cả trả xe khác chi nhánh), hàng đợi giữ lịch, đơn thuê, duyệt, từ chối, hủy, tự hủy khi hết hạn giữ chỗ, điểm rủi ro Bonus-Malus | Xong, trừ gia hạn |
| P4 Hợp đồng, cọc | Ca tối thiểu, thu và hoàn cọc tiền mặt, kho tệp, hợp đồng | Xong, trừ VNPay |
| P5 Giao nhận | Khách tại quầy, biên bản kiểm tra, giao và nhận xe, kiểm tra sẵn sàng, quyết toán | **Đang làm**: xong lập biên bản, giấy tờ, giao xe, nhận lại và quyết toán cọc; công nợ, quay vòng xe; còn đổi xe |
| P6 Sự cố, bảo dưỡng | Sự cố, khiếu nại, đề xuất AI, lệnh bảo dưỡng, phân công | Chưa |
| P7 Vận hành | Bàn giao ca, việc hôm nay, hộp thư quyết định, thông báo, sự kiện đẩy, báo cáo, cấu hình dịch vụ ngoài | Chưa |
| P8 Tích hợp | Chuyển giao diện từ mock sang back-end thật | Chưa |

71 thao tác API, 191 test trên PostgreSQL và MinIO thật (lần chạy 12/12/2026).

**Đang hoãn hoặc chờ quyết định**

- **VNPay** (đặt cọc trực tuyến, IPN, đối soát, hoàn tiền tự động): hoãn, hiện thực ở đợt sau.
- **Gia hạn đơn:** chờ nhóm xác nhận phần ràng buộc CSDL (ERD-19).
- **Snapshot OpenAPI** (`backend/openapi/openapi.json`) chưa có người duyệt.
- Các đề xuất chờ nhóm xác nhận (mức phụ phí one-way, thang Bonus-Malus, nguyên nhân hủy đơn...): [docs/backend/09](docs/backend/09-quyet-dinh-va-van-de-mo.md).

### Front-end

Cả năm phân hệ đã có màn hình, nối với mock API và có test. Chưa làm: nối với back-end thật (các điểm hợp đồng đã đổi ghi ở [docs/backend/04](docs/backend/04-hop-dong-api.md)), ảnh xe thật, khối gợi ý ở trang chủ, đối chiếu bố cục với Figma, thử trên iOS và trình đọc màn hình.

## Yêu cầu

| Công cụ | Phiên bản | Cần cho |
|---|---|---|
| Node.js | 22.12 trở lên | A và B |
| pnpm | 10 (`npm install -g pnpm@10`) | A và B |
| Docker Desktop | Đang chạy | B, và test back-end |

## A. Chạy giao diện với mock API

Không cần cơ sở dữ liệu.

```powershell
cd frontend
pnpm install
cd ..
.\chay-demo.ps1            # mock API + 5 ứng dụng, mở trang khách hàng
.\chay-demo.ps1 -Stop      # tắt tất cả
```

Nếu PowerShell chặn script: `powershell -ExecutionPolicy Bypass -File .\chay-demo.ps1`

macOS, Linux hoặc chạy thủ công, mỗi lệnh một cửa sổ terminal:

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

Kịch bản trình diễn và xử lý sự cố: [HUONG_DAN_CHAY_VA_DEMO.md](HUONG_DAN_CHAY_VA_DEMO.md).

## B. Chạy back-end

Back-end và mock API cùng dùng cổng 3000: tắt mock (`.\chay-demo.ps1 -Stop`) trước.

Các lệnh dưới đây là PowerShell, bắt đầu từ thư mục gốc.

### 1. Cơ sở dữ liệu và kho tệp

```powershell
docker compose -f deploy/docker-compose.dev.yml up -d --wait
```

PostgreSQL ở cổng 5432, MinIO ở cổng 9000 (trang quản trị http://localhost:9001, `vehicleops` / `vehicleops-secret`).

### 2. Cấu hình

```powershell
cd backend
Copy-Item .env.example .env
pnpm install
```

Giá trị mẫu trong `.env` dùng được ngay cho máy phát triển, trừ `IDENTITY_DOC_KEY` phải tự tạo (khóa mã hóa số giấy tờ) rồi dán vào `.env`:

```powershell
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```
 Ứng dụng **không tự đọc** `.env`, nên lệnh chạy ở bước 5 phải truyền `--env-file=.env`.

### 3. Build và tạo lược đồ

Migration phải chạy bằng tài khoản chủ sở hữu CSDL, khác tài khoản của ứng dụng:

```powershell
pnpm build
$env:DATABASE_URL = 'postgresql://vehicleops:vehicleops@localhost:5432/vehicleops'
$env:DATABASE_URL_MIGRATE = $env:DATABASE_URL
pnpm db:migrate
```

### 4. Dữ liệu mẫu (tùy chọn)

Giữ nguyên cửa sổ ở bước 3 (còn hai biến môi trường), chạy một lần trên CSDL trống:

```powershell
pnpm build:test-env
pnpm seed:dev
Remove-Item Env:DATABASE_URL, Env:DATABASE_URL_MIGRATE
```

Tạo chi nhánh, tài khoản (cùng tên đăng nhập và mật khẩu như bảng ở mục A) và điều khoản. **Chưa có mẫu xe, phương tiện:** muốn thử đặt xe thì dùng `rom1` tạo mẫu xe kèm giá, thêm xe, thêm giấy tờ rồi đưa vào khai thác.

Bỏ hai dòng `Remove-Item` thì bước 5 sẽ chạy bằng tài khoản chủ sở hữu, không đúng quyền của ứng dụng.

### 5. Chạy

```powershell
node --env-file=.env dist/src/main.js
```

Kiểm tra ở cửa sổ khác:

```powershell
Invoke-RestMethod http://localhost:3000/health
$login = Invoke-RestMethod -Method Post http://localhost:3000/api/v1/auth/login -ContentType 'application/json' `
  -Body '{"identifier":"rom1@vehicleops.local","password":"Demo@12345"}'
Invoke-RestMethod http://localhost:3000/api/v1/rental-orders -Headers @{ Authorization = "Bearer $($login.accessToken)" }
```

API ở `http://localhost:3000/api/v1`; danh sách đầy đủ trong `backend/openapi/openapi.json`. Đặt lại mật khẩu cần `SMTP_URL`, chưa cấu hình thì thư không gửi được.

### Dừng và làm lại từ đầu

```powershell
docker compose -f deploy/docker-compose.dev.yml down        # giữ dữ liệu
docker compose -f deploy/docker-compose.dev.yml down -v     # xóa toàn bộ dữ liệu
```

Sau `git pull` có migration mới: chạy lại bước 3. Nếu một migration đã chạy bị sửa (đã xảy ra ngày 12/12), dùng `down -v` rồi làm lại.

## Kiểm tra

```powershell
cd backend
pnpm lint
pnpm typecheck
pnpm test        # cần Docker; tự dựng PostgreSQL và MinIO riêng
pnpm openapi     # cập nhật openapi.json khi đổi hợp đồng
```

```powershell
cd frontend
pnpm typecheck
pnpm lint
pnpm test        # 306 test đơn vị, 4 test tích hợp chỉ chạy khi đặt DEMO_API_URL (12/12/2026)
pnpm build
pnpm e2e         # trên Chrome cài sẵn; tự khởi động mock và ứng dụng
pnpm e2e:pwa     # PWA, ngoại tuyến
```

## Sự cố thường gặp

| Triệu chứng | Cách xử lý |
|---|---|
| `Cấu hình không hợp lệ: ... là bắt buộc` | Thiếu `--env-file=.env`, hoặc `.env` cũ thiếu biến mới (so với `.env.example`, ví dụ `S3_*`) |
| `pull access denied for minio/minio` | Dùng `deploy/docker-compose.dev.yml` mới nhất; image đã đổi sang bản Chainguard |
| Cổng 3000, 5432 hoặc 9000 bị chiếm | Tắt mock API hoặc dịch vụ đang dùng cổng; đổi cổng API bằng `PORT` |
| `permission denied` khi migrate | Đang chạy bằng tài khoản ứng dụng; đặt lại hai biến ở bước 3 |

## Tài liệu

| Tệp | Nội dung |
|---|---|
| [CLAUDE.md](CLAUDE.md) | Đặc tả UI/UX: vai trò, quy tắc nghiệp vụ, design system, API |
| [docs/backend/](docs/backend/) | Kế hoạch back-end; đọc [00](docs/backend/00-tong-hop-va-nguyen-tac.md) trước (tiến độ ở mục 5), [04](docs/backend/04-hop-dong-api.md) hợp đồng API, [09](docs/backend/09-quyet-dinh-va-van-de-mo.md) quyết định, [10](docs/backend/10-erd-discrepancy-register.md) chỗ lệch lược đồ |
| [docs/uiux/](docs/uiux/) | Đặc tả từng màn ([mục lục](docs/uiux/dac-ta-man-hinh.md)), [danh mục màn](docs/uiux/danh-muc-man-hinh.md), [luồng người dùng](docs/uiux/luong-nguoi-dung.md) |
| [docs/nhat-ky-trien-khai.md](docs/nhat-ky-trien-khai.md) | Nhật ký triển khai giao diện |
| [demo-api/README.md](demo-api/README.md) | Endpoint và tài khoản của mock API |
| [frontend/README.md](frontend/README.md), [backend/CLAUDE.md](backend/CLAUDE.md) | Quy ước khi sửa mã |
