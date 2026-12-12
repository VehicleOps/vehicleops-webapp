# 02. Kiến trúc back-end

Trạng thái: DRAFT. Quyết định công nghệ là baseline của báo cáo; các điểm bổ sung đánh dấu `[PROPOSED]` và cần nhóm duyệt.

## 1. Bối cảnh hệ thống

```mermaid
flowchart LR
  subgraph FE[Năm ứng dụng React]
    KH[customer]
    TN[ops PWA]
    QT[admin]
    GD[policy]
    HT[system]
  end
  NGINX[web: Nginx\ntệp tĩnh, HTTPS, /api]
  API[api: NestJS\nmột tiến trình: HTTP + SSE + pg-boss worker + định thời]
  DB[(db: PostgreSQL\nnghiệp vụ, lưu vết, hàng đợi pg-boss)]
  S3[(storage: MinIO / S3\nảnh, chữ ký, giấy tờ)]
  ML[ml: FastAPI\nRP-02]
  VNP[VNPay sandbox]
  LLM[Nhà cung cấp LLM]
  SMTP[SMTP]
  FE -->|HTTPS| NGINX -->|/api/v1| API
  TN -.URL ký sẵn.-> S3
  KH -.URL ký sẵn.-> S3
  API --> DB
  API --> S3
  API -->|HTTP nội bộ, timeout 1 s| ML
  ML -->|SQL chỉ đọc qua view ẩn danh| DB
  ML -->|/internal/ml/*| API
  API -->|tạo URL, querydr| VNP
  VNP -->|IPN| NGINX
  API -->|adapter, timeout| LLM
  API --> SMTP
```

`[REPORT]` Mục Kiến trúc hệ thống, hình "Kiến trúc VehicleOps với công nghệ đã chọn". Đây là một doanh nghiệp nhiều chi nhánh, không có tenant.

## 2. Quyết định công nghệ

| Công nghệ | Yêu cầu phục vụ | Vì sao cần | Phương án khác | Đánh đổi | Quyết định |
|---|---|---|---|---|---|
| NestJS + TypeScript | Modular Monolith, cùng ngôn ngữ với front-end (RB-01) | Module, DI, guard, interceptor có sẵn | Spring Boot, FastAPI | Quản lý giao dịch phải tự làm qua ORM | `[REPORT]` Giữ |
| PostgreSQL ≥ 16 | NFR-06, BR-S02, NFR-04 | Exclusion constraint trên `tstzrange`, `btree_gist`, JSONB, `SKIP LOCKED`, quyền theo bảng | MySQL | Không | `[REPORT]` Giữ; phiên bản tối thiểu `[PROPOSED]` |
| Prisma ORM + SQL thuần trong migration | Truy cập dữ liệu có kiểu | Sinh kiểu, migration | Drizzle, TypeORM | Không biểu diễn được exclusion constraint, trigger; lỗi `23P01` phải ánh xạ tay; giao dịch tương tác có thời gian chờ mặc định cần nâng | `[REPORT]` Giữ |
| pg-boss | Hàng đợi giữ lịch theo mẫu xe (BR-S35), định thời (UC-29), email, AI | Không thêm Redis; chính sách `key_strict_fifo` | BullMQ (cần Redis) | Đưa tác vụ vào hàng đợi trong cùng giao dịch Prisma cần adapter `db.executeSql` chạy trên client giao dịch; phải kiểm chứng ở PT-1 | `[REPORT]` Giữ |
| MinIO (dev), S3-compatible (prod) | Ảnh, chữ ký, giấy tờ (NFR-03) | URL ký sẵn, mã hóa phía máy chủ | Lưu đĩa, lưu CSDL | Thêm một container | `[REPORT]` Giữ |
| Argon2id | Băm mật khẩu | Khuyến nghị OWASP | bcrypt | Thư viện native | `[REPORT]` Giữ |
| JWT 15 phút + refresh token cookie httpOnly | Năm ứng dụng tách biệt | Không cần phiên phía máy chủ cho mỗi yêu cầu | Phiên cookie | Thu hồi tức thời cần kiểm phiên (xem [06](06-bao-mat-va-tich-hop.md#1-xác-thực-và-phiên)) | `[REPORT]` Giữ |
| CASL | Quyền theo vai trò có điều kiện | Biểu diễn chi nhánh, chủ sở hữu | Tự viết | Thêm một thư viện | `[REPORT]` Giữ, chỉ dùng cho kiểm tra quyền trên đối tượng; lọc truy vấn viết tay theo phạm vi (xem 5.4) |
| Nodemailer | Email đặt lại mật khẩu, khóa tài khoản, thông báo | SMTP chuẩn | API riêng nhà cung cấp | Không | `[REPORT]` Giữ |
| `@nestjs/swagger` | OpenAPI | Tài liệu khớp mã | Viết tay YAML | Phải khóa snapshot (ADR-06) | `[REPORT]` Giữ, kèm quy trình duyệt snapshot |
| class-validator, class-transformer | Kiểm dữ liệu vào | Tích hợp sẵn với `@nestjs/swagger` | Zod (front-end đang dùng) | Không dùng chung schema với front-end | `[PROPOSED]` Chọn bộ tích hợp sẵn của Nest để tránh lớp chuyển đổi |
| `openapi-typescript` | Kiểu dữ liệu cho `frontend/packages/api-client` | Chỉ sinh kiểu, giữ nguyên wrapper `fetch` hiện có | Sinh cả client (orval, openapi-generator) | Không có hàm gọi sinh sẵn | `[PROPOSED]` Xem [07](07-kiem-thu-va-tich-hop-frontend.md#4-chuyển-sang-kiểu-sinh-từ-openapi) |
| Vitest + Testcontainers (PostgreSQL thật) | Kiểm thử giao dịch, đồng thời | Cùng công cụ với front-end; CSDL thật | Jest (mặc định Nest), pg-mem | Cần SWC để chạy decorator | `[PROPOSED]` |
| Docker Compose | Triển khai một máy chủ | Đủ cho quy mô tham chiếu | Kubernetes | Không tự mở rộng ngang | `[REPORT]` Giữ |
| FastAPI (dịch vụ `ml`) | RP-02 | Hệ sinh thái Python | Viết bằng TypeScript | Thêm một ngôn ngữ | `[REPORT]` Giữ; nằm ngoài lõi giao dịch |

Không dùng: Redis, Kafka, microservices, event sourcing, CQRS đầy đủ, API Gateway riêng, workflow engine tổng quát, Row-Level Security của PostgreSQL `[REPORT]` (chi nhánh là thuộc tính quyền ở tầng ứng dụng).

## 3. Mô hình tiến trình

`[REPORT]` "api: NestJS (Node.js), một tiến trình" gồm lớp API, module nghiệp vụ và bộ xử lý tác vụ nền.

- Một image, một tiến trình chạy ba vai trò: HTTP và SSE, worker pg-boss, bộ định thời (pg-boss `schedule`). Giữ một tiến trình vì SSE phân phát sự kiện trong bộ nhớ (xem [06](06-bao-mat-va-tich-hop.md#7-sự-kiện-đẩy-sse)).
- Biến môi trường `RUN_HTTP`, `RUN_WORKER` (mặc định đều bật) cho phép tách worker ra tiến trình riêng khi cần, không đổi mã `[PROPOSED]`.
- Khi chạy nhiều bản API, phải chuyển phân phát SSE sang `LISTEN/NOTIFY`; ghi vào [09](09-quyet-dinh-va-van-de-mo.md) như rủi ro mở rộng, không làm trước (YAGNI).
- Tắt êm: ngừng nhận HTTP, đóng luồng SSE, `boss.stop({ graceful: true })`, đóng Prisma.

## 4. Ranh giới module

Theo `[REPORT]` Bảng `tab:module` (mười module nghiệp vụ và hai module nền), gộp hoặc tách như sau:

| Module | Trách nhiệm | Thực thể sở hữu | FSM | Phụ thuộc (gọi qua service công khai) |
|---|---|---|---|---|
| `identity` | Đăng ký, đăng nhập, phiên, mật khẩu, tài khoản nội bộ và khách, vai trò, kiêm nhiệm, chi nhánh, sự đồng ý, giấy tờ tùy thân, ca làm việc | account, staff_account, customer_account, branch, role, role_assignment, consent_record, identity_document, shift | — | `policy` (phiên bản điều khoản), `files`, `audit`, `notification` |
| `policy` | Tham số chính sách và AI, văn bản điều khoản, cấu hình dịch vụ bên ngoài | policy_parameter, policy, policy_version, integration_setting | — | `audit` |
| `fleet` | Mẫu xe, phương tiện, giấy tờ xe, bảng giá, mức cọc, lịch xe, chỉ số ODO và năng lượng | vehicle_model, vehicle, vehicle_document, price_list, deposit_rate | Vehicle | `policy`, `audit` |
| `rental` | Báo giá, yêu cầu giữ lịch, đơn thuê, giữ lịch, Price Snapshot, hợp đồng, gia hạn, hủy, quá hạn, one-way, chờ duyệt, đổi xe, đánh giá | rental_order, reservation_request, vehicle_schedule_hold, price_snapshot, rental_contract, rental_extension, renter_verification, service_review | RentalOrder | `fleet`, `finance`, `ai` (điểm rủi ro), `policy`, `identity` |
| `inspection` | Biên bản, nhóm thông tin, ảnh, Diff, vệ sinh, kiểm tra sẵn sàng C1–C6, phụ kiện | inspection, inspection_item, inspection_photo, inspection_discrepancy, readiness_check, accessory_type | Inspection | `rental`, `fleet`, `incident`, `maintenance`, `files` |
| `incident` | Sự cố, bằng chứng, khiếu nại, vi phạm giao thông, đối soát | incident, incident_evidence, complaint, traffic_violation, incident_assignment | Incident | `ai` (đề xuất), `finance` (khấu trừ), `fleet` |
| `maintenance` | Lệnh bảo dưỡng, garage, cờ bảo dưỡng, hẹn ngày | maintenance_order, maintenance_work_item, garage_handover, garage_handover_photo, maintenance_assignment | MaintenanceOrder | `fleet`, `rental` (giữ lịch bảo dưỡng) |
| `finance` | Cọc, khoản phí, thanh toán VNPay, tiền mặt, Cash Float, hoàn tiền, công nợ, nhắc nợ, đối soát | deposit, order_charge, payment, cash_float, deposit_reminder | Deposit | `policy`, `identity` (ca) |
| `shift` | Bản bàn giao ca, chênh lệch, quá hạn | shift_handover, handover_discrepancy, handover_assignee | ShiftHandover | `rental`, `incident`, `finance` (đọc tóm tắt ca), `identity` |
| `notification` | Thông báo trong ứng dụng, email, luồng SSE | notification, domain_event | — | — |
| `ai` | RP-01 (luật nền + LLM), gọi RP-02, lưu đề xuất, điểm rủi ro, dự báo, API nội bộ cho `ml` | ai_proposal, risk_score, risk_score_factor, demand_forecast | — | `policy` |
| `reporting` | Truy vấn chỉ đọc: báo cáo vận hành, đánh giá, dòng thời gian, lịch sử thuê, Hộp thư quyết định, Việc hôm nay, `GET /assignments` (hợp hai bảng phân công, ERD-10); lệnh phân công thuộc module sở hữu bảng | — | — | Đọc qua view hoặc service đọc của các module |
| `files` | Cấp URL tải lên, xác minh tệp, cấp URL đọc, dọn tệp mồ côi, xóa theo thời hạn | stored_file | — | `audit` |
| Nền `platform` | Giao dịch, OCC, idempotency, Problem Details, `Clock`, cấu hình, kiểm tra quyền, lưu vết, hàng đợi | idempotency_record, audit_event | — | — |

So với báo cáo: `files` tách khỏi `inspection` vì phục vụ năm loại mục đích tải lên; `reporting` gom Hộp thư quyết định và Việc hôm nay vì đều là tập hợp chỉ đọc. `[PROPOSED]`

### 4.1. Quy tắc giữa các module

- Chỉ module sở hữu được ghi bảng và đổi trạng thái thực thể của mình `[REPORT]`.
- Lệnh liên thực thể (ví dụ K04 kéo theo V04, R07) chạy trong một giao dịch: module điều phối gọi service công khai của module kia và truyền client giao dịch. Service công khai nhận `tx` làm tham số, không mở giao dịch riêng.
- `reporting` được đọc trực tiếp các bảng qua SQL chỉ đọc (view) để tránh N+1 qua service; không ghi.
- Không có phụ thuộc vòng. Chỗ có nguy cơ vòng: `rental` ↔ `inspection` (giao xe), `incident` ↔ `finance` (khấu trừ), `maintenance` ↔ `fleet`. Cách cắt: module điều phối (ví dụ `inspection` cho K04) gọi xuống `rental` và `fleet`; `rental` không gọi ngược `inspection`, chỉ đọc mã biên bản qua cột trên đơn (C-60).

```mermaid
flowchart TD
  platform[platform: tx, OCC, idempotency, audit, access, clock]
  files --> platform
  policy --> platform
  identity --> policy
  identity --> files
  notification --> platform
  ai --> policy
  fleet --> policy
  finance --> policy
  finance --> identity
  rental --> fleet
  rental --> finance
  rental --> ai
  rental --> identity
  maintenance --> fleet
  maintenance --> rental
  incident --> ai
  incident --> finance
  incident --> fleet
  inspection --> rental
  inspection --> fleet
  inspection --> incident
  inspection --> maintenance
  inspection --> files
  shift --> rental
  shift --> incident
  shift --> finance
  reporting -.đọc.-> rental
  reporting -.đọc.-> incident
  reporting -.đọc.-> finance
```

`notification` được mọi module gọi gián tiếp bằng cách ghi `domain_event` trong giao dịch (xem 5.6), nên không vẽ cạnh.

## 5. Cấu trúc bên trong module và năng lực dùng chung

### 5.1. Lớp trong một module

| Lớp | Nội dung | Không chứa |
|---|---|---|
| `*.controller.ts` | Định tuyến, DTO vào ra, decorator OpenAPI, header | Quy tắc nghiệp vụ |
| `*.service.ts` (ứng dụng) | Một hàm cho mỗi lệnh: mở giao dịch, nạp và khóa bản ghi, gọi kiểm tra quyền, gọi bảng chuyển trạng thái, ghi lưu vết, ghi sự kiện | SQL tổng hợp phức tạp |
| `*.fsm.ts` (miền) | Bảng chuyển trạng thái dạng dữ liệu, hàm guard thuần | Truy cập CSDL |
| `*.policy.ts` (miền) | Hàm thuần tính tiền, phí, hạn | — |
| `*.queries.ts` | Truy vấn Prisma hoặc SQL của module | Kiểm tra quyền |
| `adapters/*` | VNPay, LLM, SMTP, S3, ML | Quy tắc nghiệp vụ |

Không tạo repository tổng quát, interface cho mỗi service hay factory khi chỉ có một hiện thực. Adapter cho LLM và cổng thanh toán là ngoại lệ có căn cứ: báo cáo yêu cầu đổi nhà cung cấp LLM bằng cấu hình (`[REPORT]` RP-01) và đổi môi trường VNPay không đổi mã.

### 5.2. Thực thi chuyển trạng thái

`[REPORT]` Thuật toán "Thực thi một yêu cầu chuyển trạng thái": mỗi FSM khai báo dưới dạng dữ liệu; một thủ tục duy nhất thực thi.

Hiện thực tối thiểu `[PROPOSED]`:

```ts
// Hình dạng minh họa, không phải mã triển khai.
type Transition<S, C> = { code: string; from: S[]; to: S; command: C; roles: Role[]; guards: GuardFn[] };
function applyTransition(table, entity, command, ctx): { to, code } | GuardFailure | InvalidTransition
```

- Bảng là mảng hằng trong `*.fsm.ts`, không lưu CSDL, không có trình thông dịch.
- `applyTransition` chỉ quyết định; ghi CSDL, lưu vết và sự kiện do service thực hiện trong giao dịch.
- Cùng bảng sinh ca kiểm thử: mỗi dòng một ca hợp lệ, mỗi cặp (trạng thái, lệnh) không có trong bảng một ca 409 `[REPORT]`.
- Cùng bảng và cùng hàm quyền tính `allowedActions` (xem [06](06-bao-mat-va-tich-hop.md#2-phân-quyền)).

### 5.3. Giao dịch, khóa và OCC

- Mỗi lệnh ghi là một giao dịch `READ COMMITTED`. Bản ghi bị đổi được nạp bằng `SELECT ... FOR UPDATE` theo thứ tự khóa toàn cục ở [05](05-fsm-va-nghiep-vu.md#9-giao-dịch-liên-thực-thể-và-thứ-tự-khóa), sau đó so `version` với `If-Match`; lệch thì 412.
- Cập nhật tăng `version` và ETag là `"v<version>"` (C-57).
- Đầu mỗi giao dịch có người thực hiện, bộ quản lý giao dịch đặt `set_config('app.staff_id', <account id>, true)` vì một số trigger của nhóm đọc biến này. Việc ghi nào do trigger, việc nào do service chốt sau khi nhóm xem lại SQL (ERD-19); service không ghi lại những gì trigger đã ghi. Lỗi do trigger chỉ kiểm của nhóm (`check_violation`) không phải lỗi nghiệp vụ dự kiến: ứng dụng đã kiểm trước, nên ghi log có `requestId` và trả 500; `23P01` của exclusion vẫn ánh xạ 409 `SCHEDULE_CONFLICT`.
- Lý do khóa bi quan trong giao dịch kết hợp OCC qua HTTP: OCC của báo cáo phát hiện lost update giữa hai lần đọc của người dùng; khóa dòng trong giao dịch ngắn loại bỏ cửa sổ giữa kiểm tra guard và cập nhật khi lệnh chạm nhiều bảng. Không dùng `SERIALIZABLE` vì phải viết vòng thử lại ở mọi lệnh.
- Giao dịch không gọi dịch vụ ngoài (VNPay, LLM, S3, ML trừ điểm rủi ro, xem dưới). Tác vụ phát sinh vào pg-boss trong cùng giao dịch.
- Ngoại lệ có chủ ý: điểm rủi ro RP-02 được tính đồng bộ (timeout 1 s) **trước** khi mở giao dịch giữ lịch, trong bộ xử lý tác vụ, không trong giao dịch.

### 5.4. Phạm vi dữ liệu theo chi nhánh và chủ sở hữu

- `AccessScope` dựng từ phiên: `role` đang dùng, `branchIds` (toàn bộ với ROM, Giám đốc, IT Admin), `accountId`, `customerId`.
- Truy vấn danh sách nhận `scope` và tự thêm điều kiện `branch_id = ANY(...)` hoặc `customer_id = ...` trong hàm truy vấn của module. Mỗi hàm danh sách có test phân quyền theo ma trận NFR-01, NFR-02.
- Lệnh ghi: nạp và khóa bản ghi trước, sau đó CASL kiểm `can(action, subject)` trên chính bản ghi (chi nhánh, chủ sở hữu, tách biệt nhiệm vụ).
- `branchId` client gửi chỉ là bộ lọc `[REPORT]`.

### 5.5. Idempotency

Xem [06](06-bao-mat-va-tich-hop.md#5-idempotency). Hiện thực bằng interceptor dùng bảng `idempotency_record`, chỉ bật trên các route khai báo.

### 5.6. Sự kiện miền, thông báo và SSE

- Lệnh ghi thêm dòng `domain_event (id bigserial, type, entity_type, entity_id, status, audience, branch_id, customer_id, account_id, created_at)` trong cùng giao dịch. Bảng này là nguồn cho `Last-Event-ID`.
- Sau khi giao dịch cam kết, service gọi `EventBus.publish(eventIds)` trong bộ nhớ; kết nối SSE đọc sự kiện và lọc theo phạm vi.
- Nếu tiến trình chết giữa cam kết và phát, client nối lại bằng `Last-Event-ID` sẽ nhận sự kiện từ bảng; client mất kết nối quá 3 lần thì hỏi lại 60 giây (11.7). Không cần outbox relay riêng.
- Thông báo người dùng (`notification`) và email là tác vụ pg-boss đưa vào trong giao dịch.

### 5.7. Thời gian

- Lưu `timestamptz`, so sánh bằng đồng hồ máy chủ `[REPORT]`.
- Ngày nghiệp vụ (lọc `from`, `to` dạng `YYYY-MM-DD`, ngày hiệu lực điều khoản, báo cáo theo ngày) tính theo `Asia/Ho_Chi_Minh`.
- `Clock` là provider tiêm được; test dùng đồng hồ giả thay cho `/demo/clock/advance`.

## 6. Cấu trúc thư mục đề xuất

`[PROPOSED]` Đặt `backend/` ngang hàng `frontend/` và `demo-api/` trong `vehicleops-webapp`.

```
backend/
  src/
    main.ts
    app.module.ts
    platform/        tx, occ, idempotency, problem, access (CASL, scope), audit, clock, config, queue
    modules/
      identity/ policy/ fleet/ rental/ inspection/ incident/
      maintenance/ finance/ shift/ notification/ ai/ reporting/ files/
    test-support/    chỉ nạp khi NODE_ENV=test: reset, seed kịch bản, đồng hồ, giả lập VNPay
  prisma/
    schema.prisma
    migrations/      SQL sinh + SQL thuần (exclusion, trigger, quyền)
    seed/            dev.ts, test.ts (không dùng ở production)
  openapi/openapi.json   snapshot được duyệt (ADR-06)
  test/              integration, concurrency, contract
  Dockerfile
ml/                  dịch vụ FastAPI (Phase 7)
deploy/
  docker-compose.yml  web, api, db, storage, ml
  nginx.conf
```

Back-end không nằm trong pnpm workspace của `frontend/` để không ràng buộc vòng đời phụ thuộc; chỉ chia sẻ qua `openapi.json` `[PROPOSED]`.

## 7. Cấu hình

| Biến | Ý nghĩa | Kiểm tra lúc khởi động |
|---|---|---|
| `DATABASE_URL`, `DATABASE_URL_MIGRATE` | Vai trò `app_role` (không UPDATE, DELETE trên `audit_event`) và vai trò chạy migration | Bắt buộc |
| `JWT_SIGNING_KEY` (hoặc cặp khóa), `JWT_ISSUER` | Ký access token | Bắt buộc, độ dài tối thiểu |
| `COOKIE_SECURE`, `CORS_ORIGINS` | Cookie và CORS theo môi trường | Danh sách rõ, không `*` |
| `S3_ENDPOINT`, `S3_BUCKET_GENERAL`, `S3_BUCKET_IDENTITY`, khóa truy cập | Kho tệp | Bắt buộc |
| `APP_ENCRYPTION_KEY` | Mã hóa số giấy tờ và khóa bí mật tích hợp ở cấp ứng dụng | Bắt buộc |
| `ML_BASE_URL`, `ML_SERVICE_TOKEN` | Dịch vụ RP-02 và token cho `/internal/ml/*` | Tùy chọn khi RP-02 tắt |
| `NODE_ENV` | `test` mới nạp `test-support` | — |

Cấu hình VNPay, SMTP, LLM nằm trong CSDL (`integration_setting`) vì IT Admin sửa qua HT-07 đến HT-09 `[API]`; khóa bí mật mã hóa bằng `APP_ENCRYPTION_KEY`. Cấu hình được kiểm bằng schema khi khởi động, sai thì dừng.
