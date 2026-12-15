# 08. Kế hoạch triển khai

Trạng thái: DRAFT. Thứ tự theo phụ thuộc và rủi ro nghiệp vụ. Mức sẵn sàng mỗi hạng mục:

- **READY**: làm được ngay sau khi kế hoạch được duyệt.
- **CONDITIONAL**: lập kế hoạch theo giả định ghi rõ; cần xác nhận trước khi viết phần bị ảnh hưởng.
- **BLOCKED**: chưa viết schema hoặc quy tắc cụ thể cho tới khi nhóm quyết định.

Quyết định D-xx, câu hỏi Q-xx, rủi ro R-xx ở [09](09-quyet-dinh-va-van-de-mo.md); ERD-xx ở [10](10-erd-discrepancy-register.md).

> Tiến độ thực tế không ghi ở tệp này: xem [00 mục 5](00-tong-hop-va-nguyen-tac.md#5-lộ-trình-và-việc-tiếp-theo) và `HANDOFF.md` ở gốc.

## Tổng quan

```mermaid
flowchart LR
  P0[P0 Khảo sát, hợp đồng] --> P1[P1 Nền tảng, xác thực]
  P1 --> P2[P2 Dữ liệu tham chiếu, chính sách, đội xe]
  P2 --> P3[P3 Đặt xe, đơn thuê]
  P3 --> P4[P4 Hợp đồng, cọc, thanh toán]
  P4 --> P5[P5 Giao nhận, biên bản, sẵn sàng]
  P5 --> P6[P6 Sự cố, bảo dưỡng, RP-01]
  P5 --> P7[P7 Ca, hộp thư, thông báo, báo cáo, RP-02]
  P6 --> P7
  P7 --> P8[P8 Tích hợp, phát hành]
```

Bảo mật (phân quyền, lưu vết, idempotency, OCC) làm ngay ở P1 và dùng cho mọi Phase sau, không để cuối.

## Phạm vi làm trước: phần đã chốt (11/12/2026)

Nhóm chốt ngày 11/12/2026: làm trước những phần đã hoàn thiện; các điểm còn mở nhóm sửa và chốt sau. Mục này là kế hoạch thực thi cho phần đã chốt. Các bảng P0 đến P8 bên dưới vẫn là phạm vi đầy đủ của từng Phase.

### Nguyên tắc

1. Chỉ viết mã cho phần đã chốt. Với hạng mục CONDITIONAL, chỉ làm phần không chạm điểm còn mở; phần chạm điểm mở không viết mã, cũng không viết sẵn mã chờ.
2. Lược đồ: migration gốc lấy nguyên `DACN/schema.prisma` và `DACN/02_integrity_constraints.sql` (cả 59 bảng, đúng như nhóm viết), thêm bảng, cột kỹ thuật theo [03](03-thiet-ke-co-so-du-lieu.md#21-bảng-kỹ-thuật-và-bảng-bổ-sung). Khi nhóm sửa ERD hoặc SQL, sửa thẳng migration gốc vì chưa có dữ liệu thật; không thêm migration trung gian.
3. Hành vi của trigger hiện có giữ nguyên tới khi nhóm xem lại SQL. Lệnh nào trigger đã tự ghi (lưu vết khi công bố điều khoản, đổi tham số, đổi chi nhánh quản lý xe; số dư cọc) thì ứng dụng không ghi trùng.
4. Hợp đồng API theo [04](04-hop-dong-api.md), đã gồm C-74 đến C-82. Front-end và mock chưa đổi, nên bảng hình dạng ở P0 lấy từ mock rồi áp các thay đổi C-74 đến C-82.

### Điểm còn mở: không làm cho tới khi nhóm chốt

| Điểm mở | Phần không làm | Hạng mục bị ảnh hưởng | Chi phí khi chốt |
|---|---|---|---|
| ERD-14: ODO khi hoàn tất bảo dưỡng | Cờ đến hạn bảo dưỡng theo km | WI-28 | Một cột, một truy vấn |
| ERD-19: phân chia ghi giữa trigger và ứng dụng, lỗi SQL | Gia hạn đơn (R08: ai nối hold); hoàn tiền thủ công sau khi VNPay trả `FAILED`; công bố điều khoản có hiệu lực ở tương lai | WI-16, WI-17, một phần WI-12, WI-20 | Theo quyết định của nhóm |
| ERD-21: chi nhánh của sự cố | Ghi vi phạm giao thông sau khi xe đã đổi chi nhánh quản lý | Một phần WI-26 | Một điều kiện |
| Hai lỗi của `schema.prisma` (`Account.email`, `password_hash` bắt buộc; `vehicle.status` mặc định `INACTIVE`) | Tạo hồ sơ khách tại quầy không có email hoặc mật khẩu | Một phần WI-25 (khách tại quầy, P5) | Đổi hai cột sang cho phép rỗng; ứng dụng đã đặt trạng thái xe tường minh nên lỗi thứ hai không ảnh hưởng |
| Q-09: công thức KPI | Báo cáo vận hành QT-18, GD-05 | WI-33 | — |

ERD-17 (cột `version` cho ETag) cũng chưa được nhóm chốt, nhưng hợp đồng API (đã chốt) bắt buộc `If-Match` cho mọi lệnh ghi. Kế hoạch dùng cột `version` kỹ thuật ở các bảng có ETag (`[PROPOSED]`). Nếu nhóm chọn cách khác thì chỉ đổi nguồn của ETag ở một chỗ trong `platform`, và sửa migration gốc.

Các quyết định D-07 (kiểm phiên mỗi yêu cầu), D-10 (thời hạn refresh token), D-12 (nhận xe sớm thì giải phóng lịch) làm theo khuyến nghị ở [09](09-quyet-dinh-va-van-de-mo.md). Thời hạn token là cấu hình nên đổi được mà không sửa mã.

### Thứ tự và phạm vi làm

| Đợt | Hạng mục | Làm | Không làm (chờ nhóm) |
|---|---|---|---|
| P0 | — | Bảng hình dạng phản hồi theo mock đã áp C-74 đến C-82; danh sách TC từ Phụ lục | — |
| P1 | WI-01 đến WI-08 | Toàn bộ; WI-04: lưu vết do ứng dụng ghi, trừ ba lệnh trigger đã tự ghi | — |
| P2 | WI-09 đến WI-13 | Tài khoản, chi nhánh (đúng một ROM, C-75), tham số, điều khoản và sự đồng ý (C-79), mẫu xe (C-80), xe, giấy tờ, bảng giá, mức cọc, nhật ký | Công bố điều khoản có hiệu lực ở tương lai |
| P3 | WI-14, WI-15, WI-18 | Khả dụng, báo giá, hàng đợi giữ lịch, tạo, duyệt, từ chối, hủy đơn, Price Snapshot, công thức tiền, điểm rủi ro Bonus-Malus (phần trăm, C-76) | Gia hạn (WI-16, WI-17) |
| P4 | WI-19, WI-20, WI-21 | Hợp đồng, cọc, VNPay, IPN, đối soát, hoàn tiền tự động, tiền mặt, Cash Float, xóa nợ | Hoàn tiền thủ công sau khi VNPay trả `FAILED` |
| P5 | WI-22 đến WI-25 | Tệp, biên bản (C-78, chữ ký ở nhóm "xác nhận của khách"), Diff, giao nhận, kiểm tra sẵn sàng (C-81, C-82), giấy tờ, kiểm hạng GPLX, tác vụ xóa ảnh | Khách tại quầy không có email hoặc mật khẩu |
| P6 | WI-26 đến WI-29 | Sự cố, khiếu nại, RP-01, bảo dưỡng (hẹn ngày theo C-82), phân công (C-77) | Vi phạm ghi sau khi xe đổi chi nhánh; cờ bảo dưỡng theo km |
| P7 | WI-30 đến WI-32, WI-34 đến WI-36 | Ca, bàn giao ca, Việc hôm nay, Hộp thư, thông báo, SSE, dòng thời gian, đánh giá dịch vụ, nhắc nợ, RP-02, dự báo nhu cầu, cấu hình dịch vụ ngoài | Báo cáo vận hành (WI-33) |
| P8 | WI-37, WI-38 | Sau khi front-end và mock đổi theo C-74 đến C-82 | — |

Chuyển một ứng dụng front-end sang back-end thật chỉ khi mọi endpoint ứng dụng đó gọi đã xong, kể cả phần đang chờ nhóm.

### P1 chi tiết (làm đầu tiên)

| Mục | Nội dung |
|---|---|
| Mục tiêu | Khung back-end có đủ cơ chế xuyên suốt; năm ứng dụng đăng nhập được bằng tài khoản seed |
| Ngoài phạm vi | Nghiệp vụ của P2 trở đi (bảng đã có trong migration nhưng chưa có service, endpoint) |
| Phụ thuộc | P0 xong bảng hình dạng cho nhóm endpoint xác thực; Docker trên máy phát triển |
| Module | `platform`, `identity` (phần xác thực, vai trò), `policy` (đọc điều khoản hiện hành), `files` chưa có |
| Thực thể | `account`, `staff_account`, `customer_account`, `role`, `role_assignment`, `branch` (đọc), `policy`, `policy_version` (đọc), `consent_record` (ghi khi đăng ký), `audit_event`; kỹ thuật: `idempotency_record`, `refresh_session`, `password_reset_token`, `domain_event` |
| Endpoint | `/auth/register`, `/auth/login`, `/auth/refresh`, `/auth/logout`, `/auth/switch-role`, `/auth/password-reset(/confirm)`, `GET, PATCH /me`, `POST /me/password`, `GET /terms-versions/current`, `/health` |
| Quy tắc | C-16 mật khẩu và khóa đăng nhập; BR-S38 khi đọc vai trò; `aud` khách và nội bộ; C-79 khi đăng ký (đồng ý theo từng mục đích, phiên bản đang hiện hành) |

Các task, mỗi task một pull request, người còn lại review:

| Task | Nội dung | Kiểm chứng |
|---|---|---|
| P1-1 (WI-01) | Dự án `backend/` NestJS, TypeScript strict, ESLint, Vitest; cấu hình đọc biến môi trường có kiểm tra khi khởi động; `deploy/docker-compose.dev.yml` (PostgreSQL 16, MinIO); CI chạy lint, typecheck, test | CI xanh trên nhánh rỗng |
| P1-2 (WI-01) | Prisma: chép `schema.prisma` của nhóm, thêm bảng, cột kỹ thuật P1; migration gốc gồm SQL của nhóm (`--create-only` rồi chép SQL vào) | Migration chạy sạch trên PostgreSQL 16 trong Testcontainers; mọi trigger, view của nhóm tạo được |
| P1-3 (WI-02) | Problem Details; ánh xạ lỗi Prisma, `23505`, `23P01` (409 `SCHEDULE_CONFLICT`), `check_violation` (log + 500); `Clock` thay được trong test | Test đơn vị ánh xạ lỗi; không lộ SQL, tên ràng buộc |
| P1-4 (WI-02) | Bộ quản lý giao dịch: `READ COMMITTED`, timeout riêng, đặt `app.staff_id`, khóa theo thứ tự toàn cục; OCC: ETag `"v<n>"`, thiếu `If-Match` 428, lệch 412 | T-08, T-09 trên `PATCH /me` |
| P1-5 (WI-05) | Spike: gửi tác vụ pg-boss trong cùng giao dịch Prisma; ghi kết luận vào [09](09-quyet-dinh-va-van-de-mo.md) R-02 | Tác vụ biến mất khi giao dịch rollback; nếu không được thì dùng bảng `pending_job` |
| P1-6 (WI-03) | Interceptor idempotency và bảng: lưu phản hồi 24 giờ, cùng khóa khác thân 422 `IDEMPOTENCY_KEY_REUSED`, gửi lại không kiểm `If-Match` | T-02 trên một lệnh mẫu; hai yêu cầu song song cùng khóa chỉ ghi một lần |
| P1-7 (WI-04) | Dịch vụ lưu vết ghi trong giao dịch lệnh, kèm `request_id`; `GRANT INSERT, SELECT`; trigger chỉ thêm của nhóm | T-26 |
| P1-8 (WI-06) | Đăng ký, đăng nhập, refresh xoay vòng theo họ token, phát hiện dùng lại, đăng xuất, đặt lại mật khẩu; Argon2id; chậm sau 5 lần sai, khóa 15 phút sau 10 lần; kiểm phiên mỗi yêu cầu (D-07); cookie `Path=/api/v1/auth`, `SameSite=Strict` | T-17, T-24; dùng lại refresh token cũ thu hồi cả họ |
| P1-9 (WI-07, WI-08) | Khóa UUID (C-74); ánh xạ vai trò `DIRECTOR`, `BRANCH_MANAGER` sang `GIAM_DOC`, `ROM` tại một chỗ; `AccessScope`, CASL, route guard; `switch-role`; `GET /me` trả `roles`, `branchIds` | Ma trận quyền tối thiểu theo NFR-01, NFR-02; T-10 với tài nguyên mẫu |
| P1-10 | Module `test-support` (chỉ nạp ở môi trường test): đặt lại dữ liệu, chỉnh đồng hồ, seed tài khoản theo quy ước tên của CLAUDE.md | Không có trong bản build production (test kiểm danh sách route) |
| P1-11 (D-06) | Sinh `openapi.json` từ decorator; CI so với snapshot đã duyệt | Snapshot có đủ endpoint xác thực, khớp bảng hình dạng P0 |

| Mục | Nội dung |
|---|---|
| Tiến độ thực tế (12/12/2026) | P1-1 đến P1-11 IMPLEMENTED / AWAITING REVIEW; xem [00](00-tong-hop-va-nguyen-tac.md) mục 5.1. Chưa kiểm chứng: năm ứng dụng front-end đăng nhập với back-end thật. Bảng "P1 chi tiết" không có `/events/stream` và `stored_file` trong khi mục P1 cũ có; đã theo bảng chi tiết. |
| Tiêu chí chấp nhận | Năm ứng dụng front-end đăng nhập, refresh, đăng xuất được với back-end thật bằng tài khoản seed (chỉ phần xác thực); AC-26; lưu vết không sửa được; mọi test tích hợp chạy trên PostgreSQL thật |
| Rủi ro | R-02 (spike P1-5); thời gian chờ giao dịch Prisma (R-04) |
| Definition of Done | Test xanh trong CI; snapshot OpenAPI được người không viết module duyệt; không có mã cho Phase sau; cập nhật [00](00-tong-hop-va-nguyen-tac.md) mục 4, 5 |

P2 đến P7 sẽ được tách task chi tiết như P1 khi Phase trước kết thúc, để dùng được bài học thực tế, và khi đó nhóm có thể đã chốt thêm các điểm mở.

## P0. Khảo sát và chốt hợp đồng

| Mục | Nội dung |
|---|---|
| Mục tiêu | Chốt các quyết định chặn kiến trúc và bảng hình dạng API |
| Phạm vi | Duyệt bộ tài liệu này; quyết định D-01 đến D-06; đối chiếu ERD lần 2 ngày 11/12/2026 (ERD-01 đến ERD-05 đã xử lý); hợp đồng theo ERD ở 04 mục 7; ghi phản hồi thực của mock cho mọi endpoint ở [04](04-hop-dong-api.md) bằng script chạy cùng E2E; lập danh sách TC từ Phụ lục báo cáo |
| Ngoài phạm vi | Viết mã back-end |
| Phụ thuộc | Nhóm có mặt để duyệt |
| Sản phẩm | `docs/backend/*` đã duyệt; `docs/backend/shapes/*.json` (bảng hình dạng) |
| Tiêu chí chấp nhận | Mọi D-xx có trạng thái; mọi endpoint ở 04 có hình dạng phản hồi mẫu |
| Rủi ro | ERD chậm thống nhất (R-01) |
| Definition of Done | Người dùng phê duyệt kế hoạch |

## P1. Nền tảng

| Mục | Nội dung |
|---|---|
| Mục tiêu | Khung NestJS có đủ cơ chế xuyên suốt và xác thực |
| Phạm vi | Dự án `backend/`, cấu hình, Prisma + migration đầu lấy từ `DACN/schema.prisma` và `02_integrity_constraints.sql` của nhóm, theo ERD; phần chia việc ghi giữa trigger và ứng dụng chờ ERD-19 (account, staff_account, customer_account, branch, role, role_assignment, refresh_session, password_reset_token, audit_event, idempotency_record, domain_event, stored_file, policy_parameter, policy, policy_version, consent_record; đăng ký cần phiên bản điều khoản hiện hành); Problem Details; `Clock`; giao dịch (đặt `app.staff_id` cho trigger của nhóm) và OCC; interceptor idempotency; route guard, `AccessScope`, CASL; lưu vết append-only; pg-boss khởi động; SSE khung (chuyển sang P7 theo D-26); `/health`; module `test-support`; CI (lint, typecheck, test, so snapshot OpenAPI) |
| Endpoint | `/auth/register`, `/auth/login`, `/auth/refresh`, `/auth/logout`, `/auth/switch-role`, `/auth/password-reset(/confirm)`, `GET, PATCH /me`, `POST /me/password`, `GET /terms-versions/current` |
| Quy tắc | C-16 mật khẩu, khóa đăng nhập; BR-S38 (đọc vai trò); `aud` |
| Tệp dự kiến | `backend/src/platform/*`, `modules/identity/*` (auth), `prisma/schema.prisma`, `prisma/migrations/0001_*`, `deploy/docker-compose.yml` |
| Test | Đơn vị: chính sách mật khẩu, tính khóa; tích hợp: xoay vòng refresh, dùng lại token cũ, khóa sau 10 lần, T-08, T-09 trên một tài nguyên mẫu, T-17, T-24, T-26 |
| Tiêu chí chấp nhận | Đăng nhập năm ứng dụng bằng tài khoản seed; AC-26; lưu vết không sửa được |
| Rủi ro | pg-boss gửi trong giao dịch Prisma (R-02): làm spike ngay đầu Phase. ERD-19 chặn phần lưu vết của WI-04; ERD-17 (`version` ngoài hai bảng) chờ nhóm |
| DoD | Test xanh; OpenAPI có các endpoint xác thực khớp hình dạng P0 |

## P2. Dữ liệu tham chiếu, chính sách, đội xe

| Mục | Nội dung |
|---|---|
| Mục tiêu | Có tài khoản, chi nhánh, tham số, điều khoản, mẫu xe, xe, bảng giá để các luồng sau chạy |
| Phạm vi | Tài khoản nội bộ (mã nhân viên, khóa, vai trò), khách tại quầy (một phần), chi nhánh, sự đồng ý, tham số chính sách và AI (ràng buộc chéo), văn bản điều khoản, mẫu xe, xe, giấy tờ xe, bảng giá, mức cọc, V01, V14, V16, nhật ký |
| Endpoint | `/accounts*`, `/branches*`, `/me/consents*`, `/policy-parameters*`, `/terms-versions*` (gồm `current`), `/vehicle-models*`, `/vehicles` (CRUD, `activate`, `restore`, `retire`, `documents`), `/price-lists*`, `/audit-events` |
| Quy tắc | BR-S38, BR-P10, FR-18, FR-19, FR-28, BR-L05, BR-L07, NFR-10 |
| Test | Ràng buộc chéo GD-01b; IT Admin kiêm vai trò bị từ chối; chỉ Giám đốc ghi tham số; phát hành điều khoản hôm nay và ngày tương lai; khách cần đồng ý lại |
| Tiến độ thực tế (12/12/2026) | WI-09 đến WI-13 IMPLEMENTED / AWAITING REVIEW (trừ công bố điều khoản có hiệu lực tương lai, chờ ERD-19); xem [00](00-tong-hop-va-nguyen-tac.md) mục 5.2. Chưa chạy E2E Quản trị hệ thống và Quản trị chính sách với back-end thật. |
| Tiêu chí chấp nhận | AC-19, AC-20, AC-21, AC-22, AC-23; Quản trị hệ thống và Quản trị chính sách (trừ báo cáo) chạy E2E với back-end thật |
| Rủi ro | ERD-16 (ghi mẫu xe), ERD-06 và ERD-13 (điều khoản, sự đồng ý); ERD-08: ERD và trigger của nhóm còn "đúng một ROM", kế hoạch theo quyết định đã chốt |
| DoD | Như P1 |

## P3. Đặt xe và vòng đời đơn

| Mục | Nội dung |
|---|---|
| Mục tiêu | PT-1: đặt xe không trùng lịch dưới tải đồng thời |
| Phạm vi | Khả dụng, báo giá, `reservation_request`, hàng đợi `reservation` (`key_strict_fifo`), chọn xe, hold + exclusion, Price Snapshot ban đầu, R01, R02, R03, R04, R05 (người dùng), R06, R08 (lịch), hạn giữ chỗ P, đổi tham số không hồi tố, rủi ro RP-02 dạng Bonus-Malus (chưa có `ml`), lịch sử thuê |
| Endpoint | `/availability`, `/rental-orders/quote`, `POST /rental-orders`, `/reservation-requests/{id}`, `GET /rental-orders(/{id})`, `/approve`, `/reject`, `/cancel`, `/cancellation-quote`, `/extend`, `/customers/{id}/rental-history` |
| Quy tắc | BR-S01, S02, S15, S24, S26, S27, S29, S35, S36, S37, P02; C-70 |
| Test | T-01 đến T-05, T-20, T-25 (cùng P4), T-27 |
| Tiêu chí chấp nhận | AC-01, AC-03, AC-05; PT-1 đạt |
| Rủi ro | R-03 (khóa FIFO bị chặn) |
| DoD | Như P1 |

## P4. Hợp đồng, cọc, thanh toán

| Mục | Nội dung |
|---|---|
| Mục tiêu | Luồng tiền đúng và không ghi trùng |
| Phạm vi | Hợp đồng (nội dung theo phiên bản điều khoản), chấp nhận; D01 đến D04, D11; `POST /payments`, IPN, `GET /payments/{id}`, đối soát querydr; tiền mặt và Cash Float (cần `shift` tối thiểu); hoàn tiền dạng payment OUT; danh sách cọc; xóa nợ D15 |
| Endpoint | `/rental-orders/{id}/contract(/accept)`, `/rental-orders/{id}/deposit`, `/payments*`, `/payments/vnpay/ipn`, `/payments/cash`, `/deposits(/{id})`, `/deposits/{id}/write-off` |
| Quy tắc | BR-S16, S36, S39, L08, L12, P02, P07, P09 |
| Test | T-13 đến T-16, T-25; số dư cọc bằng tổng payment sau mỗi lệnh |
| Tiêu chí chấp nhận | AC-02, AC-04; Khách hàng chạy luồng đặt xe đến cọc với sandbox VNPay |
| Rủi ro | VNPay giới hạn hoàn một phần nhiều lần hoặc thời gian hoàn; tài liệu VNPay đổi |
| DoD | Như P1; thử với sandbox VNPay thật ít nhất một lần |

## P5. Giao nhận, biên bản, kiểm tra sẵn sàng

| Mục | Nội dung |
|---|---|
| Mục tiêu | PT-2 phía máy chủ và PT-3 cho Inspection, Vehicle |
| Phạm vi | Tải lên và đọc tệp; khách tại quầy, giấy tờ tùy thân; `handover-readiness`; K01 đến K07; Diff; K04 kéo V04, R07; nhận lại R10, R11, V05; K05 kéo I01 cho sai lệch, R12, D05 đến D07, D10; V02, V03, V06, V07, V08; vệ sinh; kiểm tra sẵn sàng C1 đến C6, V09, V10, V13; chỉ số; đổi xe; tác vụ hết hạn P, không đến, quá hạn, chuẩn bị xe |
| Endpoint | `/uploads`, `/files/{id}`, `/customer-accounts*`, `/inspections*`, `/rental-orders/{id}/handover-readiness`, `/return`, `/vehicle-swap(-options)`, `/vehicles/{id}/readings`, `/send-to-cleaning`, `/send-to-maintenance`, `/cleaning-checklist`, `/readiness-checks`, `/out-of-service`, `/recover` |
| Quy tắc | BR-S04 đến S10, S28, S30, S34, L01 đến L04, P01, P08, P13 (ghi), NFR-03, NFR-05 |
| Test | T-06, T-10, T-21, T-22, T-23; mỗi dòng bảng Inspection và Vehicle |
| Tiêu chí chấp nhận | AC-07 (phía máy chủ), AC-08, AC-09, AC-27, AC-28 |
| Rủi ro | ERD-07 (readiness_check); ERD-16 (kiểm hạng GPLX ở xác minh người thuê); ERD-12 (mã loại biên bản) |
| DoD | Như P1 |

## P6. Sự cố, bảo dưỡng, RP-01

| Mục | Nội dung |
|---|---|
| Mục tiêu | PT-4 và vòng đời sự cố, bảo dưỡng |
| Phạm vi | I01 đến I07; đề xuất hai tầng; adapter LLM; phân công; vi phạm giao thông; khấu trừ D08, D13; khiếu nại; M01 đến M08; cờ lệnh liên tiếp, đến hạn, hẹn ngày; hold bảo dưỡng; tác vụ quá hạn V, hết K |
| Endpoint | `/incidents*`, `/traffic-violations*`, `/maintenance-orders*`, `/vehicles/{id}/maintenance-deferral`, `/assignments*`, `/assignable-users` |
| Quy tắc | BR-S10 đến S14, S17, S19, S32, S33, P04, P11, P12; NFR-07, NFR-12, NFR-14 |
| Quyết định bổ sung | D-43 (D08, D13 cho mọi sự cố), D-49 (chốt mất xe đi R10/R11, R12 không cần Diff), D-50 (findings trong lưu vết I02, che dữ liệu cá nhân trước khi gửi LLM, ẩn ở HT-10/GD-04), D-51 (bảng mức nền RP-01 dạng hằng số) |
| Test | T-07, T-12, T-19; luật nền theo bảng D-51; LLM giả trả sai schema; T-57 đến T-62 |
| Tiêu chí chấp nhận | AC-12, AC-13, AC-14, AC-15, AC-25 |
| Rủi ro | Chất lượng LLM tiếng Việt (đo ở PT-4); ERD-10 (thuộc tính phân công); ERD-21 (chi nhánh của sự cố ghi muộn) |
| DoD | Như P1; Khách hàng chạy E2E sự cố với back-end thật |

## P7. Ca, hộp thư, thông báo, báo cáo, RP-02, cấu hình ngoài

| Mục | Nội dung |
|---|---|
| Mục tiêu | Hoàn tất bề mặt API |
| Phạm vi | Ca làm việc, bàn giao ca H01 đến H07; Việc hôm nay; Hộp thư quyết định; thông báo, email, SSE đầy đủ; dòng thời gian; báo cáo vận hành và đánh giá; đánh giá dịch vụ; nhắc nợ; `/me/deductions`; tích hợp VNPay, email, LLM (HT-07 đến HT-09); dịch vụ `ml` (RP-02 thật, dự báo nhu cầu) và `/internal/ml/*`; tác vụ giấy tờ xe, hiệu lực điều khoản, xóa ảnh, dọn |
| Endpoint | `/shifts`, `/shift-handovers*`, `/work-queue`, `/decision-inbox`, `/notifications*`, `/events/stream`, `/rental-orders/{id}/timeline`, `/vehicles/{id}/timeline`, `/vehicles/schedule`, `/reports/*`, `/rental-orders/{id}/reviews`, `/deposits/{id}/reminders`, `/me/deductions`, `/integrations*`, `/demand-forecasts`, `/internal/ml/*` |
| Quy tắc | BR-S20 đến S23, S25, P13 (xóa), FR-14, FR-16, FR-17, FR-20, FR-27, FR-31, FR-34; NFR-13 |
| Test | Phân quyền SSE theo chi nhánh; `Last-Event-ID`; báo cáo khớp dữ liệu nguồn; tác vụ xóa ảnh bỏ qua đơn có khiếu nại |
| Tiêu chí chấp nhận | AC-06, AC-10, AC-11, AC-16, AC-17, AC-18, AC-24, AC-29, AC-30 |
| Rủi ro | Công thức KPI chưa đủ chi tiết (Q-09) |
| DoD | Như P1; cả năm ứng dụng chạy với back-end thật |

## P8. Tích hợp và phát hành

| Mục | Nội dung |
|---|---|
| Mục tiêu | Sẵn sàng demo và phát hành |
| Phạm vi | E2E 112 ca và PWA 5 ca với back-end thật; chuyển kiểu sinh từ OpenAPI; đo NFR-08, NFR-14; kiểm thử bảo mật theo [06](06-bao-mat-va-tich-hop.md#11-đối-chiếu-owasp-api-security); Docker Compose production (Nginx HTTPS, hai host); sao lưu và thử khôi phục; tài liệu vận hành |
| Tiêu chí chấp nhận | Toàn bộ AC-01 đến AC-30 đạt; P95 ≤ 2 s; khôi phục từ bản sao lưu thành công |
| DoD | Cập nhật báo cáo (Chương 6) bằng số liệu thật |

### Checklist phát hành GD-03

- [ ] Mỗi lần phát hành, người phát hành rà soát điều khoản thay thế phương tiện theo D-46 trên bản đã duyệt và ghi nhận đúng cặp `(policy_id, version_no)` của môi trường đích.
- [ ] Cấu hình `TERMS_SUBSTITUTION_VERSIONS` ở môi trường đích theo D-48. Ghi các cặp `policyId:versionNo` được phép thay mẫu, cách nhau bằng dấu phẩy. Giữ các phiên bản cũ còn áp dụng cho hợp đồng đã ký. Loại các phiên bản thiếu điều khoản. Nếu biến trống hoặc chưa đặt, hợp đồng đã ký chỉ được đổi cùng mẫu. Khởi động lại back-end sau khi đổi cấu hình.
- [ ] Chạy `pnpm vitest run test/readiness.test.ts` từ `backend/`. Trên môi trường đích, kiểm tra riêng hợp đồng đã ký thuộc danh sách và ngoài danh sách. Với cặp ngoài danh sách, xác minh đổi cùng mẫu vẫn được và đổi khác mẫu trả 422 `SUBSTITUTION_NOT_IN_CONTRACT`.

## Danh sách hạng mục và mức sẵn sàng

| Mã | Hạng mục | Phase | Mức | Phụ thuộc |
|---|---|---|---|---|
| WI-01 | Khung dự án, cấu hình, CI, Docker Compose dev | 1 | READY | — |
| WI-02 | Problem Details, `Clock`, giao dịch, OCC, ETag | 1 | READY | ERD-17: `version` cho các bảng FSM còn chờ nhóm thêm vào ERD; làm cơ chế OCC trên `incident`, `maintenance_order` trước |
| WI-03 | Idempotency interceptor và bảng | 1 | READY | — |
| WI-04 | Lưu vết append-only, quyền CSDL | 1 | CONDITIONAL | ERD-19 (trigger `fn_audit`, `trg_audit_event_ref` của nhóm: chia việc ghi lưu vết sau khi nhóm xem lại) |
| WI-05 | Spike pg-boss trong giao dịch Prisma | 1 | READY | — |
| WI-06 | Xác thực, phiên, khóa đăng nhập, đặt lại mật khẩu | 1 | READY | — |
| WI-07 | Khóa chính UUID theo ERD | 1 | READY | ERD-15 đã xử lý (C-74) |
| WI-08 | Vai trò, kiêm nhiệm, `switch-role`, CASL | 1–2 | READY | ERD-01; ERD-20 (tên vai trò theo ERD, ánh xạ sang mã API) |
| WI-09 | Tài khoản nội bộ có mã nhân viên | 2 | READY | ERD-02 đã xử lý (`staff_code`) |
| WI-10 | Chi nhánh và người quản lý | 2 | READY | ERD-08 đã xử lý (C-75, đúng một ROM) |
| WI-11 | Tham số chính sách, AI, ràng buộc chéo | 2 | READY | — |
| WI-12 | Văn bản điều khoản, sự đồng ý | 2 | CONDITIONAL | ERD-13 đã xử lý (C-79); ERD-19 (trigger công bố tự `archived`) |
| WI-13 | Mẫu xe, xe, giấy tờ, bảng giá, mức cọc | 2 | READY | ERD-16 đã xử lý (C-80) |
| WI-14 | Hàng đợi giữ lịch, chọn xe, exclusion | 3 | READY | WI-05 |
| WI-15 | Price Snapshot ban đầu | 3 | READY | — |
| WI-16 | Gia hạn: lịch và hàng đợi | 3 | CONDITIONAL | WI-14; ERD-19 (`trg_rental_extension_after` nối hold) |
| WI-17 | Gia hạn: lưu giá vào `rental_extension` | 3 | CONDITIONAL | ERD-05 đã xử lý; WI-16; ERD-19 |
| WI-18 | Công thức tiền thuê, phí trễ | 3 | READY | Q-01, Q-02 đã chốt |
| WI-19 | Thanh toán VNPay, IPN, đối soát | 4 | READY | — |
| WI-20 | Hoàn tiền tự động qua VNPay | 4 | CONDITIONAL | Q-04; ERD-19 (`trg_payment_before` tính cả khoản `FAILED`) |
| WI-21 | Tiền mặt, Cash Float | 4 | READY | — |
| WI-22 | Tệp, URL ký sẵn, dọn tệp mồ côi | 5 | READY | ERD-11 (`stored_file` là bảng kỹ thuật, cột ERD giữ nguyên) |
| WI-23 | Biên bản, Diff, K01 đến K07 | 5 | READY | D-05; chữ ký, phản đối của khách lưu ở nhóm "xác nhận của khách" theo ERD (ERD-14); `PICKUP` ánh xạ `HANDOVER` (ERD-12) |
| WI-24 | Kiểm tra sẵn sàng C1 đến C6 | 5 | READY | ERD-07 (C-81), ERD-14 (C-82) đã xử lý |
| WI-25 | Giấy tờ tùy thân, thời hạn lưu, kiểm hạng GPLX | 5, 7 | READY | ERD-04, ERD-16 đã xử lý |
| WI-26 | Sự cố, khiếu nại | 6 | CONDITIONAL | D-04; ERD-21 (trigger chi nhánh của sự cố, nhóm xem lại) |
| WI-27 | RP-01 luật nền và adapter LLM | 6 | READY | — |
| WI-28 | Bảo dưỡng, cờ, hẹn ngày | 6 | CONDITIONAL | ERD-14 phần ODO khi hoàn tất (cờ đến hạn theo km); D-11. Hẹn ngày theo C-82 |
| WI-29 | Phân công (hai bảng của ERD) | 6 | READY | ERD-10 đã xử lý (C-77) |
| WI-30 | Bàn giao ca | 7 | READY | — |
| WI-31 | Việc hôm nay, Hộp thư | 7 | READY | — |
| WI-32 | Thông báo, email, SSE | 7 | READY | — |
| WI-33 | Báo cáo vận hành, đánh giá | 7 | CONDITIONAL | Q-09 |
| WI-34 | RP-02 điểm rủi ro qua `ml` | 7 | READY | ERD-09 (lưu 0–100, API 0–1) |
| WI-35 | Dự báo nhu cầu: lưu và API | 7 | READY | ERD-03 đã xử lý; WI-34 (dịch vụ `ml`) |
| WI-36 | Cấu hình dịch vụ ngoài | 7 | READY | — |
| WI-37 | Kiểu sinh từ OpenAPI ở front-end | 8 | READY | WI-01 |
| WI-38 | Triển khai production, sao lưu | 8 | READY | — |
| WI-39 | Bổ sung hợp đồng D-63: tên người ghi nhận, xác minh sự cố; `allowedActions` của xe; enum `RefundView.reason`; `oneOf` cho `/audit-events`; OpenAPI 3.0.3 | 8 | DONE 15/12/2026 (T-76 đến T-78; snapshot OpenAPI chờ người không viết module duyệt) | — |

Sau khi chỉnh API và báo cáo theo ERD (11/12/2026, 23:14): 30 READY, 8 CONDITIONAL (WI-04, WI-12, WI-16, WI-17, WI-20, WI-26 chờ nhóm xem lại SQL ERD-19, ERD-21; WI-28 theo ERD-14 phần ODO; WI-33 theo Q-09), 0 BLOCKED. Hợp đồng mới ở [04 mục 7](04-hop-dong-api.md#7-thay-đổi-hợp-đồng-theo-erd-nhóm-duyệt-11122026-2314); front-end và mock cần cập nhật theo C-74 đến C-82 trước khi chuyển từng ứng dụng sang back-end thật (P8).
