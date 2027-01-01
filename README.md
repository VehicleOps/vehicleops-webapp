<p align="center">
  <img src="frontend/packages/ui/src/assets/logo.png" alt="VehicleOps" height="72">
</p>

# VehicleOps

Hệ thống quản lý vận hành cho cơ sở cho thuê phương tiện tự lái (xe máy, ô tô) nhiều chi nhánh. Kho mã gồm ba phần:

| Thư mục | Nội dung | Trạng thái |
|---|---|---|
| `frontend/` | Năm ứng dụng web (React) | Đủ màn; kiểm thử với mock API; kiểm trình duyệt với back-end thật đạt 113/128 ca (15/12/2026), còn các nhánh cần VNPay và dữ liệu dựng riêng |
| `demo-api/` | Mock API bằng Node.js, dữ liệu trong bộ nhớ | Dùng để trình diễn giao diện và chạy E2E |
| `backend/` | API thật (NestJS, PostgreSQL) | Đủ phần lõi nghiệp vụ; còn tích hợp dịch vụ ngoài |

Ba cách chạy:

- [A. Giao diện với mock API](#a-chạy-giao-diện-với-mock-api): xem sản phẩm, không cần cơ sở dữ liệu.
- [B. Back-end thật](#b-chạy-back-end): phát triển và gọi API.
- [C. Giao diện với back-end thật](#c-chạy-giao-diện-với-back-end-thật): kiểm tích hợp.

Thiết lập thêm: [cơ sở dữ liệu](#cơ-sở-dữ-liệu), [dịch vụ bên thứ ba](#dịch-vụ-bên-thứ-ba), [AI](#ai).

## Tiến độ (cập nhật 15/12/2026)

### Back-end

| Phần | Nội dung | Trạng thái |
|---|---|---|
| P1 Nền tảng | Đăng nhập, phiên, đặt lại mật khẩu, phân quyền, lưu vết, idempotency, ETag, hàng đợi | Xong |
| P2 Dữ liệu tham chiếu | Tài khoản, chi nhánh, tham số chính sách, điều khoản, đồng ý dữ liệu, mẫu xe, bảng giá, phương tiện, giấy tờ | Xong |
| P3 Đặt xe | Tra xe trống, báo giá, hàng đợi giữ lịch, đơn thuê, duyệt, từ chối, hủy, gia hạn, điểm rủi ro Bonus-Malus | Xong |
| P4 Hợp đồng, cọc | Thu và hoàn cọc tiền mặt, kho tệp, hợp đồng | Xong, trừ VNPay |
| P5 Giao nhận | Biên bản kiểm tra, giao và nhận xe, đổi xe, thu hồi xe, kiểm tra sẵn sàng, quyết toán, công nợ | Xong |
| P6 Sự cố, bảo dưỡng | Sự cố, đề xuất phương án (RP-01), quyết định và khấu trừ, khiếu nại, lệnh bảo dưỡng, phân công, vi phạm giao thông | Xong |
| P7 Vận hành | Bàn giao ca, việc hôm nay, hộp thư quyết định, thông báo, sự kiện đẩy, dòng thời gian, đánh giá, báo cáo | Xong, trừ cấu hình dịch vụ ngoài và dự báo nhu cầu |
| P8 Tích hợp | Chạy năm ứng dụng với back-end thật, đóng gói phát hành | Đang làm: đã chạy năm ứng dụng với back-end thật và sửa các lỗi tìm thấy (xem bên dưới); chưa đóng gói, chưa kiểm VNPay |

Lần kiểm 15/12/2026: OpenAPI 3.0.3 có 123 đường dẫn, 148 thao tác; 325 test trên PostgreSQL 16 thật đạt. Ở một lần chạy trước (13/12), test hủy đơn sau giờ nhận (`orders.test.ts`, T-20) trượt một lần và qua khi chạy riêng; chưa xác định được nguyên nhân, lần này không tái hiện.

**Chưa làm**

| Phần | Hiện có | Còn thiếu | Cần trước khi làm |
|---|---|---|---|
| Thanh toán VNPay | Cọc và phụ phí thu, hoàn bằng tiền mặt tại quầy | `POST /payments`, IPN, đối soát, hoàn tiền tự động, `POST /refunds/{id}/complete` | Tài khoản sandbox VNPay, địa chỉ HTTPS công khai nhận IPN |
| Email | Gửi qua `SMTP_URL` | Cấu hình trên giao diện (HT-08), địa chỉ gửi cấu hình được, thử với nhà cung cấp thật | Tài khoản SMTP |
| AI đề xuất phương án (RP-01) | Luật nền; adapter gọi máy chủ mô hình nội bộ | Máy chủ mô hình thật, adapter cho nhà cung cấp cần khóa API, chạy lại khi tác vụ hỏng hẳn | Chọn mô hình và nơi chạy |
| Điểm rủi ro, dự báo nhu cầu (RP-02) | Điểm rủi ro tính bằng Bonus-Malus | Dịch vụ học máy, `GET /demand-forecasts` | Dữ liệu huấn luyện, dịch vụ riêng |
| Cấu hình dịch vụ ngoài (HT-07 đến HT-09) | Bảng `integration_setting` | `GET, PUT /integrations/{provider}`, `POST .../test` | Cách lưu khóa bí mật |
| Đóng gói và triển khai (P8) | Compose cho máy phát triển | Ảnh Docker của API và giao diện, HTTPS, sao lưu, giám sát, kiểm đầu cuối năm ứng dụng | Chọn nơi triển khai |

**Chờ xác nhận hoặc duyệt**

- Các điểm `[PROPOSED]` ở [docs/backend/00](docs/backend/00-tong-hop-va-nguyen-tac.md) mục 5.9 đến 5.13.
- Snapshot OpenAPI (`backend/openapi/openapi.json`) chưa có người không viết module duyệt. Bản 15/12 có thêm hợp đồng D-63: `allowedActions` của xe, `recordedByName` và `verifiedByName` của sự cố, enum lý do hoàn cọc, `oneOf` cho `/audit-events`.

### Kiểm tích hợp với back-end thật (15/12/2026)

Chạy năm ứng dụng đã build trên Chrome với NestJS, PostgreSQL 16 và MinIO dựng riêng; dữ liệu thử, không dùng dữ liệu phát triển.

| Bộ kiểm | Kết quả |
|---|---|
| Bộ chính (128 ca, gồm 5 ca PWA) | 113 qua, 15 chưa qua (lượt trước 109/128) |
| Bộ bổ sung (19 ca: hai lỗi P1, SSE, 403, phân trang, hồ sơ, đội xe, sự cố, bảo dưỡng) | 19/19 qua |
| Hộp thư khi luồng SSE đứt | Cập nhật sau 5,9 giây (trước 65,6 giây; mốc yêu cầu 60 giây) |
| Lỗi 403 | 1 yêu cầu GET thay vì 4 |

15 ca chưa qua đều dừng ở bước dựng dữ liệu hoặc còn kỳ vọng của mock: VNPay giả lập, điểm rủi ro 45%, kịch bản công nợ, fixture bảo dưỡng và đề xuất sự cố, kịch bản hoàn tiền. Phần lớn đã kiểm bằng quy trình thật ở bộ bổ sung. **Hai nhánh VNPay (đặt cọc, hoàn qua cổng) chưa kiểm được** vì chưa hiện thực. Kết quả chi tiết, bằng chứng và việc còn lại: [HANDOFF.md](HANDOFF.md).

### Front-end

Cả năm phân hệ đã có màn hình và test. Lần kiểm 15/12/2026: 417 test đơn vị (4 test tích hợp bỏ qua); với mock API lần 13/12: 123 ca E2E và 5 ca PWA đạt (chưa chạy lại sau các sửa 15/12).

Đã sửa trong đợt 15/12: phân trang danh sách sự cố và bàn giao ca (trước đây chỉ thấy 100 bản ghi đầu), chọn đúng sự cố từ liên kết phân công, không thử lại lỗi 403 và các lỗi 4xx đã rõ, làm mới hộp thư ngay khi luồng sự kiện đứt, nút của trang xe theo `allowedActions` của máy chủ, hiện tên người ghi nhận sự cố. Chưa làm: ảnh xe thật, khối gợi ý ở trang chủ, đối chiếu bố cục với Figma, thử trên iOS và trình đọc màn hình. Việc front-end còn lại: [docs/backend/14](docs/backend/14-viec-front-end.md).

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

API ở `http://localhost:3000/api/v1`; danh sách đầy đủ trong `backend/openapi/openapi.json`. Đặt lại mật khẩu cần `SMTP_URL` (xem [Email](#email-bắt-buộc-ở-production)), chưa cấu hình thì thư không gửi được.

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
- Các luồng nghiệp vụ trên giao diện đã được kiểm đầu cuối ngày 15/12/2026 (113/128 ca, xem mục Tiến độ), **trừ các nhánh cần VNPay**. Các việc còn lại ở [docs/backend/14](docs/backend/14-viec-front-end.md).

## Cơ sở dữ liệu

PostgreSQL 16, lược đồ quản lý bằng Prisma migration trong `backend/prisma/migrations`. Migration cần extension `btree_gist`.

| Tài khoản | Dùng cho | Biến |
|---|---|---|
| Chủ sở hữu (`vehicleops` ở máy phát triển) | Migration, dữ liệu mẫu | `DATABASE_URL_MIGRATE` |
| Ứng dụng (`vehicleops_app`, thuộc `app_role`) | API và tác vụ nền | `DATABASE_URL` |

Ở máy phát triển, `deploy/db-init.sql` tự tạo tài khoản ứng dụng khi volume còn trống. Với CSDL khác (máy chủ riêng hoặc dịch vụ quản lý), tạo CSDL do tài khoản chủ sở hữu quản lý rồi chạy một lần trước migration, thay mật khẩu bằng mật khẩu riêng:

```sql
CREATE ROLE app_role NOLOGIN;
CREATE ROLE vehicleops_app LOGIN PASSWORD '<mật khẩu mạnh>' IN ROLE app_role;
```

Sau đó đặt `DATABASE_URL_MIGRATE` bằng tài khoản chủ sở hữu và chạy `pnpm db:migrate` (lệnh này cũng tạo các hàng đợi `pg-boss`). `pnpm seed:dev` chỉ dành cho máy phát triển, từ chối chạy khi `NODE_ENV=production`; **chưa có công cụ tạo tài khoản IT Admin đầu tiên cho production**.

Sao lưu và phục hồi chưa được tự động hóa. Sao lưu tay ở máy phát triển:

```powershell
docker compose -f deploy/docker-compose.dev.yml exec -T db pg_dump -U vehicleops -Fc -f /tmp/vehicleops.dump vehicleops
docker compose -f deploy/docker-compose.dev.yml cp db:/tmp/vehicleops.dump .
```

Tệp sao lưu chứa dữ liệu cá nhân; không đưa vào kho mã. Ảnh và hợp đồng nằm ở kho tệp, phải sao lưu riêng.

## Dịch vụ bên thứ ba

### Kho tệp (bắt buộc)

Bất kỳ dịch vụ tương thích S3 nào. Máy phát triển dùng MinIO trong compose.

| Biến | Ý nghĩa |
|---|---|
| `S3_ENDPOINT`, `S3_REGION` | Địa chỉ dịch vụ (vùng mặc định `us-east-1`). Trình duyệt tải tệp thẳng lên địa chỉ này nên nó phải truy cập được từ máy người dùng |
| `S3_ACCESS_KEY`, `S3_SECRET_KEY` | Khóa truy cập |
| `S3_BUCKET_GENERAL`, `S3_BUCKET_IDENTITY` | Ảnh giấy tờ tùy thân nằm ở bucket riêng |

Ngoài production, API tự tạo bucket khi khởi động. Ở production phải tạo sẵn bucket, bật mã hóa phía máy chủ và cho phép CORS từ địa chỉ các ứng dụng.

### Email (bắt buộc ở production)

Dùng cho đặt lại mật khẩu và báo khóa tạm. Đặt `SMTP_URL` trong `backend/.env`, ví dụ `smtps://user:password@smtp.example.com:465`. `CUSTOMER_APP_URL` và `INTERNAL_APP_URL` quyết định liên kết trong thư. Địa chỉ gửi đang cố định là `noreply@vehicleops.local`, nhiều nhà cung cấp sẽ từ chối địa chỉ này.

Để xem thư ở máy phát triển mà không gửi ra ngoài, có thể dùng Mailpit (chưa thử với dự án này), đặt `SMTP_URL=smtp://localhost:1025`, mở http://localhost:8025:

```powershell
docker run --rm -p 1025:1025 -p 8025:8025 axllent/mailpit
```

### VNPay

Chưa hiện thực nên chưa có biến nào để cấu hình. Đặt cọc hiện chỉ thu tại quầy (`POST /payments/cash`). Thiết kế dự kiến ở [docs/backend/06](docs/backend/06-bao-mat-va-tich-hop.md) mục 3.

## AI

Không cấu hình gì thì hệ thống vẫn chạy đủ: đề xuất phương án sự cố lấy từ luật, điểm rủi ro lấy từ Bonus-Malus. AI chỉ đề xuất, quản lý vận hành luôn là người quyết định.

### RP-01 với máy chủ mô hình nội bộ

Adapter chỉ gọi một máy chủ **HTTPS không cần khóa** (chứng chỉ phải được Node tin cậy), nên không trỏ thẳng tới API của nhà cung cấp LLM được. Máy chủ nhận `POST` với thân `{ "model", "input", "schema" }`:

- `input`: `type`, `groups`, `description`, `findings`, `suspended`, `vehicleType`, `energySource`, `odometer`, `previousIncidents90Days`. Họ tên, số điện thoại, email và số giấy tờ trong nội dung chữ được che trước khi gửi (che theo mẫu, không bảo đảm hết).
- Trả về đúng sáu trường: `severity` (`LOW`, `MEDIUM`, `HIGH`, `VERY_HIGH`), `priority` (`NOT_NEEDED`, `NOT_URGENT`, `URGENT`, `MOST_URGENT`), `suggestedAction` (một giá trị trong `schema`), `blocksOperation`, `rationale` (tối đa 500 ký tự), `confidence` (0 đến 1).

Đề xuất bị bỏ, dùng mức nền, khi sai lược đồ, thấp hơn mức nền, quá `RP01_TIMEOUT` (mặc định 30 giây) hoặc `RP01_ENABLED` bằng 0. Chưa có giao diện cấu hình, ghi thẳng vào CSDL:

```powershell
@'
INSERT INTO integration_setting(key, value) VALUES ('llm',
  '{"enabled":true,"vendor":"LOCAL","endpoint":"https://model.example.internal/rp01","model":"ten-mo-hinh"}')
ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value;
'@ | docker compose -f deploy/docker-compose.dev.yml exec -T db psql -U vehicleops -d vehicleops
```

Tắt: đổi `"enabled"` thành `false` rồi chạy lại.

### RP-02

Chưa có dịch vụ học máy. Điểm rủi ro dùng Bonus-Malus từ lịch sử thuê; dự báo nhu cầu chưa có.

## Kiểm tra

Kiểm thử hiệu năng API bằng Grafana k6 theo [hướng dẫn chạy smoke và tải](performance/README.md).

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

### Kiểm đầu cuối với back-end thật

Bộ kiểm này không nằm trong kho mã: gói tạm `review-p8-local-15-12-2026-v2.zip` chỉ dùng cục bộ, không commit và không đưa vào bản phát hành. Cần Docker, Chrome và các phụ thuộc đã cài; môi trường thử tối đa 60 phút, dùng Testcontainers riêng nên không chạm dữ liệu phát triển. Các bước (build thật, dựng môi trường, chạy hai bộ Playwright, tắt môi trường) ở mục "Chạy lại cục bộ" của [HANDOFF.md](HANDOFF.md). Không chạy bộ test back-end chung khi môi trường thử đang chạy, và tách tệp thử khỏi cây mã trước khi chạy `lint`.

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
