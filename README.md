<p align="center">
  <img src="frontend/packages/ui/src/assets/logo.png" alt="VehicleOps" height="72">
</p>

# VehicleOps

Hệ thống quản lý vận hành cho cơ sở cho thuê phương tiện tự lái (xe máy, ô tô) nhiều chi nhánh. Kho mã gồm ba phần:

| Thư mục | Nội dung | Trạng thái |
|---|---|---|
| `frontend/` | Năm ứng dụng web (React) | Đủ màn; kiểm thử với mock API, chạy được với back-end thật nhưng chưa kiểm đầu cuối |
| `demo-api/` | Mock API bằng Node.js, dữ liệu trong bộ nhớ | Dùng để trình diễn giao diện và chạy E2E |
| `backend/` | API thật (NestJS, PostgreSQL) | Đủ phần lõi nghiệp vụ; còn tích hợp dịch vụ ngoài |

Ba cách chạy:

- [A. Giao diện với mock API](#a-chạy-giao-diện-với-mock-api): xem sản phẩm, không cần cơ sở dữ liệu.
- [B. Back-end thật](#b-chạy-back-end): phát triển và gọi API.
- [C. Giao diện với back-end thật](#c-chạy-giao-diện-với-back-end-thật): kiểm tích hợp.

## Tiến độ (cập nhật 13/12/2026)

### Back-end

| Phần | Nội dung | Trạng thái |
|---|---|---|
| P1 Nền tảng | Đăng nhập, phiên, đặt lại mật khẩu, phân quyền, lưu vết, idempotency, ETag, hàng đợi | Xong |
| P2 Dữ liệu tham chiếu | Tài khoản, chi nhánh, tham số chính sách, điều khoản, đồng ý dữ liệu, mẫu xe, bảng giá, phương tiện, giấy tờ | Xong |
| P3 Đặt xe | Tra xe trống, báo giá, hàng đợi giữ lịch, đơn thuê, duyệt, từ chối, hủy, gia hạn, điểm rủi ro Bonus-Malus | Xong |
| P4 Hợp đồng, cọc | Thu và hoàn cọc tiền mặt, kho tệp, hợp đồng | Xong, trừ VNPay |
| P5 Giao nhận | Biên bản kiểm tra, giao và nhận xe, đổi xe, thu hồi xe, kiểm tra sẵn sàng, quyết toán, công nợ | Xong |
| P6 Sự cố, bảo dưỡng | Sự cố, đề xuất phương án (RP-01), quyết định và khấu trừ, khiếu nại, lệnh bảo dưỡng, phân công, vi phạm giao thông | Xong, trừ cờ đến hạn theo km và xe mất không thu hồi được |
| P7 Vận hành | Bàn giao ca, việc hôm nay, hộp thư quyết định, thông báo, sự kiện đẩy, dòng thời gian, đánh giá, báo cáo | Xong, trừ cấu hình dịch vụ ngoài và dự báo nhu cầu |
| P8 Tích hợp | Chạy năm ứng dụng với back-end thật, đóng gói phát hành | Chưa |

Lần kiểm 13/12/2026: 145 thao tác API; 299 test trên PostgreSQL 16 thật đạt.

**Chưa làm**

- **Dịch vụ ngoài:** VNPay (đặt cọc trực tuyến, IPN, đối soát), `/integrations`, gửi email thật, mô hình AI thật (RP-01 đang chỉ thử với mô hình giả), dự báo nhu cầu (RP-02). Cần khóa hoặc môi trường thử.
- **Nghiệp vụ:** cờ bảo dưỡng đến hạn theo km, xử lý xe mất không thu hồi được.

**Chờ xác nhận hoặc duyệt**

- Các điểm `[PROPOSED]` ở [docs/backend/00](docs/backend/00-tong-hop-va-nguyen-tac.md) mục 5.9 đến 5.13.
- Snapshot OpenAPI (`backend/openapi/openapi.json`) chưa có người không viết module duyệt.

### Front-end

Cả năm phân hệ đã có màn hình và test. Lần kiểm 13/12/2026 với mock API: 346 test đơn vị (4 test tích hợp bỏ qua), 123 ca E2E và 5 ca PWA đạt.

Một số màn còn lệch hợp đồng của back-end thật, đáng chú ý là **phân công** và **vi phạm giao thông** (bị từ chối). Danh sách: [docs/backend/14](docs/backend/14-viec-front-end.md). Chưa làm: ảnh xe thật, khối gợi ý ở trang chủ, đối chiếu bố cục với Figma, thử trên iOS và trình đọc màn hình.

## Yêu cầu

| Công cụ | Phiên bản | Cần cho |
|---|---|---|
| Node.js | 22.12 trở lên | A và B |
| pnpm | 10 (`npm install -g pnpm@10`) | A và B |
| Docker Desktop | Đang chạy | B, C và test back-end |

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

Tạo chi nhánh, tài khoản (cùng tên đăng nhập và mật khẩu như bảng ở mục A) và điều khoản. Ngoài các tài khoản đó còn `nvvh-q1b`, `nvvh-q3`, `rom-nvvh`, `gd-rom`, `kh2`. **Chưa có mẫu xe, phương tiện:** muốn thử đặt xe thì dùng `rom1` tạo mẫu xe kèm giá, thêm xe, thêm giấy tờ rồi đưa vào khai thác.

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

Tác vụ nền (giữ lịch, hết hạn giữ chỗ, quá hạn, bảo dưỡng, bàn giao ca) chạy cùng tiến trình API; đặt `RUN_WORKER=false` để tắt, khi đó đặt xe và gia hạn sẽ không được xử lý.

API ở `http://localhost:3000/api/v1`; danh sách đầy đủ trong `backend/openapi/openapi.json`. Đặt lại mật khẩu cần `SMTP_URL`, chưa cấu hình thì thư không gửi được.

### Dừng và làm lại từ đầu

```powershell
docker compose -f deploy/docker-compose.dev.yml down        # giữ dữ liệu
docker compose -f deploy/docker-compose.dev.yml down -v     # xóa toàn bộ dữ liệu
```

Sau `git pull` có migration mới: chạy lại bước 3. Nếu một migration đã chạy bị sửa (đã xảy ra ngày 12/12), dùng `down -v` rồi làm lại.

## C. Chạy giao diện với back-end thật

Năm ứng dụng chuyển tiếp `/api` tới `http://localhost:3000`, nên chỉ cần back-end ở mục B đang chạy (không chạy mock). Mỗi lệnh một cửa sổ terminal:

```powershell
cd frontend
pnpm install
pnpm dev:customer     # 5171
pnpm dev:ops          # 5172
pnpm dev:admin        # 5173
pnpm dev:policy       # 5174
pnpm dev:system       # 5175
```

Đăng nhập bằng tài khoản ở bảng mục A. Back-end ở cổng khác thì đặt `VITE_API_PROXY_TARGET` trước khi chạy ứng dụng.

Lưu ý:

- Không dùng `chay-demo.ps1` cho cách này vì script luôn khởi động mock API.
- Tải ảnh lên cần MinIO ở bước 1 đang chạy.
- Đã thử đăng nhập và vài lệnh đọc qua ứng dụng quản trị; **các luồng nghiệp vụ trên giao diện chưa được kiểm đầu cuối**. Xem các chỗ còn lệch ở [docs/backend/14](docs/backend/14-viec-front-end.md).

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
pnpm test        # 4 test tích hợp chỉ chạy khi đặt DEMO_API_URL
pnpm build
pnpm e2e         # trên Chrome cài sẵn; tự khởi động mock và ứng dụng, cổng 3000 phải trống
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
| [AGENTS.md](AGENTS.md), [HANDOFF.md](HANDOFF.md) | Quy tắc cho coding agent; trạng thái bàn giao |
| [CLAUDE.md](CLAUDE.md) | Đặc tả UI/UX: vai trò, quy tắc nghiệp vụ, design system, API |
| [docs/backend/](docs/backend/) | Kế hoạch back-end; đọc [00](docs/backend/00-tong-hop-va-nguyen-tac.md) trước (tiến độ ở mục 5), [04](docs/backend/04-hop-dong-api.md) hợp đồng API, [09](docs/backend/09-quyet-dinh-va-van-de-mo.md) quyết định, [10](docs/backend/10-erd-discrepancy-register.md) chỗ lệch lược đồ |
| [docs/uiux/](docs/uiux/) | Đặc tả từng màn ([mục lục](docs/uiux/dac-ta-man-hinh.md)), [danh mục màn](docs/uiux/danh-muc-man-hinh.md), [luồng người dùng](docs/uiux/luong-nguoi-dung.md) |
| [docs/nhat-ky-trien-khai.md](docs/nhat-ky-trien-khai.md) | Nhật ký triển khai giao diện |
| [demo-api/README.md](demo-api/README.md) | Endpoint và tài khoản của mock API |
| [frontend/README.md](frontend/README.md), [backend/CLAUDE.md](backend/CLAUDE.md) | Quy ước khi sửa mã |
