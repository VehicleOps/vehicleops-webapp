# 08. Kế hoạch triển khai

Trạng thái: DRAFT. Thứ tự theo phụ thuộc và rủi ro nghiệp vụ. Mức sẵn sàng mỗi hạng mục:

- **READY**: làm được ngay sau khi kế hoạch được duyệt.
- **CONDITIONAL**: lập kế hoạch theo giả định ghi rõ; cần xác nhận trước khi viết phần bị ảnh hưởng.
- **BLOCKED**: chưa viết schema hoặc quy tắc cụ thể cho tới khi nhóm quyết định.

Quyết định D-xx, câu hỏi Q-xx, rủi ro R-xx ở [09](09-quyet-dinh-va-van-de-mo.md); ERD-xx ở [10](10-erd-discrepancy-register.md).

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

## P0. Khảo sát và chốt hợp đồng

| Mục | Nội dung |
|---|---|
| Mục tiêu | Chốt các quyết định chặn kiến trúc và bảng hình dạng API |
| Phạm vi | Duyệt bộ tài liệu này; quyết định D-01 đến D-06; ERD-01 đến ERD-05; ghi phản hồi thực của mock cho mọi endpoint ở [04](04-hop-dong-api.md) bằng script chạy cùng E2E; lập danh sách TC từ Phụ lục báo cáo |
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
| Phạm vi | Dự án `backend/`, cấu hình, Prisma + migration đầu (account, staff_account, customer_account, branch, role, role_assignment, refresh_session, password_reset_token, audit_event, idempotency_record, domain_event, stored_file, policy_parameter, policy, policy_version, consent_record; đăng ký cần phiên bản điều khoản hiện hành); Problem Details; `Clock`; giao dịch và OCC; interceptor idempotency; route guard, `AccessScope`, CASL; lưu vết append-only; pg-boss khởi động; SSE khung; `/health`; module `test-support`; CI (lint, typecheck, test, so snapshot OpenAPI) |
| Endpoint | `/auth/register`, `/auth/login`, `/auth/refresh`, `/auth/logout`, `/auth/switch-role`, `/auth/password-reset(/confirm)`, `GET, PATCH /me`, `POST /me/password`, `GET /terms-versions/current` |
| Quy tắc | C-16 mật khẩu, khóa đăng nhập; BR-S38 (đọc vai trò); `aud` |
| Tệp dự kiến | `backend/src/platform/*`, `modules/identity/*` (auth), `prisma/schema.prisma`, `prisma/migrations/0001_*`, `deploy/docker-compose.yml` |
| Test | Đơn vị: chính sách mật khẩu, tính khóa; tích hợp: xoay vòng refresh, dùng lại token cũ, khóa sau 10 lần, T-08, T-09 trên một tài nguyên mẫu, T-17, T-24, T-26 |
| Tiêu chí chấp nhận | Đăng nhập năm ứng dụng bằng tài khoản seed; AC-26; lưu vết không sửa được |
| Rủi ro | pg-boss gửi trong giao dịch Prisma (R-02): làm spike ngay đầu Phase |
| DoD | Test xanh; OpenAPI có các endpoint xác thực khớp hình dạng P0 |

## P2. Dữ liệu tham chiếu, chính sách, đội xe

| Mục | Nội dung |
|---|---|
| Mục tiêu | Có tài khoản, chi nhánh, tham số, điều khoản, mẫu xe, xe, bảng giá để các luồng sau chạy |
| Phạm vi | Tài khoản nội bộ (mã nhân viên, khóa, vai trò), khách tại quầy (một phần), chi nhánh, sự đồng ý, tham số chính sách và AI (ràng buộc chéo), văn bản điều khoản, mẫu xe, xe, giấy tờ xe, bảng giá, mức cọc, V01, V14, V16, nhật ký |
| Endpoint | `/accounts*`, `/branches*`, `/me/consents*`, `/policy-parameters*`, `/terms-versions*` (gồm `current`), `/vehicle-models*`, `/vehicles` (CRUD, `activate`, `restore`, `retire`, `documents`), `/price-lists*`, `/audit-events` |
| Quy tắc | BR-S38, BR-P10, FR-18, FR-19, FR-28, BR-L05, BR-L07, NFR-10 |
| Test | Ràng buộc chéo GD-01b; IT Admin kiêm vai trò bị từ chối; chỉ Giám đốc ghi tham số; phát hành điều khoản hôm nay và ngày tương lai; khách cần đồng ý lại |
| Tiêu chí chấp nhận | AC-19, AC-20, AC-21, AC-22, AC-23; Quản trị hệ thống và Quản trị chính sách (trừ báo cáo) chạy E2E với back-end thật |
| Rủi ro | Không còn điểm ERD chặn |
| DoD | Như P1 |

## P3. Đặt xe và vòng đời đơn

| Mục | Nội dung |
|---|---|
| Mục tiêu | PT-1: đặt xe không trùng lịch dưới tải đồng thời |
| Phạm vi | Khả dụng, báo giá, `reservation_request`, hàng đợi `reservation` (`key_strict_fifo`), chọn xe, hold + exclusion, Price Snapshot ban đầu, R01, R02, R03, R04, R05 (người dùng), R06, R08 (lịch), hạn giữ chỗ P, đổi tham số không hồi tố, rủi ro RP-02 dạng Bonus-Malus (chưa có `ml`), lịch sử thuê |
| Endpoint | `/availability`, `/rental-orders/quote`, `POST /rental-orders`, `/reservation-requests/{id}`, `GET /rental-orders(/{id})`, `/approve`, `/reject`, `/cancel`, `/cancellation-quote`, `/extend`, `/customers/{id}/rental-history` |
| Quy tắc | BR-S01, S02, S15, S24, S26, S27, S29, S35, S36, S37, P02; C-70 |
| Test | T-01 đến T-05, T-20, T-25 (cùng P4), T-27 (khi ERD-05 chốt) |
| Tiêu chí chấp nhận | AC-01, AC-03, AC-05; PT-1 đạt |
| Rủi ro | R-03 (khóa FIFO bị chặn); Q-01 công thức tiền thuê |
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
| Rủi ro | Q-04 hoàn tiền tự động hay thủ công; tài liệu VNPay đổi |
| DoD | Như P1; thử với sandbox VNPay thật ít nhất một lần |

## P5. Giao nhận, biên bản, kiểm tra sẵn sàng

| Mục | Nội dung |
|---|---|
| Mục tiêu | PT-2 phía máy chủ và PT-3 cho Inspection, Vehicle |
| Phạm vi | Tải lên và đọc tệp; khách tại quầy, giấy tờ tùy thân; `handover-readiness`; K01 đến K07; Diff; K04 kéo V04, R07; nhận lại R10, R11, V05; K05 kéo I01 cho sai lệch, R12, D05 đến D07, D10; V02, V03, V06, V07, V08; vệ sinh; kiểm tra sẵn sàng C1 đến C6, V09, V10, V13; chỉ số; đổi xe; tác vụ hết hạn P, không đến, quá hạn, chuẩn bị xe |
| Endpoint | `/uploads`, `/files/{id}`, `/customer-accounts*`, `/inspections*`, `/rental-orders/{id}/handover-readiness`, `/return`, `/vehicle-swap(-options)`, `/vehicles/{id}/readings`, `/send-to-cleaning`, `/send-to-maintenance`, `/cleaning-checklist`, `/readiness-checks`, `/out-of-service` |
| Quy tắc | BR-S04 đến S10, S28, S30, S34, L01 đến L04, P01, P08, P13 (ghi), NFR-03, NFR-05 |
| Test | T-06, T-10, T-21, T-22, T-23; mỗi dòng bảng Inspection và Vehicle |
| Tiêu chí chấp nhận | AC-07 (phía máy chủ), AC-08, AC-09, AC-27, AC-28 |
| Rủi ro | ERD-07 (readiness_check), ERD-04 (thời hạn lưu) |
| DoD | Như P1 |

## P6. Sự cố, bảo dưỡng, RP-01

| Mục | Nội dung |
|---|---|
| Mục tiêu | PT-4 và vòng đời sự cố, bảo dưỡng |
| Phạm vi | I01 đến I07; đề xuất hai tầng; adapter LLM; phân công; vi phạm giao thông; khấu trừ D08, D13; khiếu nại; M01 đến M08; cờ lệnh liên tiếp, đến hạn, hẹn ngày; hold bảo dưỡng; tác vụ quá hạn V, hết K |
| Endpoint | `/incidents*`, `/traffic-violations*`, `/maintenance-orders*`, `/vehicles/{id}/maintenance-deferral`, `/assignments*`, `/assignable-users` |
| Quy tắc | BR-S10 đến S14, S17, S19, S32, S33, P04, P11, P12; NFR-07, NFR-12, NFR-14 |
| Test | T-07, T-12, T-19; luật nền theo bảng; LLM giả trả sai schema |
| Tiêu chí chấp nhận | AC-12, AC-13, AC-14, AC-15, AC-25 |
| Rủi ro | Chất lượng LLM tiếng Việt (đo ở PT-4) |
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
| Rủi ro | ERD-03 (dự báo); công thức KPI chưa đủ chi tiết (Q-09) |
| DoD | Như P1; cả năm ứng dụng chạy với back-end thật |

## P8. Tích hợp và phát hành

| Mục | Nội dung |
|---|---|
| Mục tiêu | Sẵn sàng demo và phát hành |
| Phạm vi | E2E 112 ca và PWA 5 ca với back-end thật; chuyển kiểu sinh từ OpenAPI; đo NFR-08, NFR-14; kiểm thử bảo mật theo [06](06-bao-mat-va-tich-hop.md#11-đối-chiếu-owasp-api-security); Docker Compose production (Nginx HTTPS, hai host); sao lưu và thử khôi phục; tài liệu vận hành |
| Tiêu chí chấp nhận | Toàn bộ AC-01 đến AC-30 đạt; P95 ≤ 2 s; khôi phục từ bản sao lưu thành công |
| DoD | Cập nhật báo cáo (Chương 6) bằng số liệu thật |

## Danh sách hạng mục và mức sẵn sàng

| Mã | Hạng mục | Phase | Mức | Phụ thuộc |
|---|---|---|---|---|
| WI-01 | Khung dự án, cấu hình, CI, Docker Compose dev | 1 | READY | — |
| WI-02 | Problem Details, `Clock`, giao dịch, OCC, ETag | 1 | READY | — |
| WI-03 | Idempotency interceptor và bảng | 1 | READY | — |
| WI-04 | Lưu vết append-only, quyền CSDL | 1 | READY | — |
| WI-05 | Spike pg-boss trong giao dịch Prisma | 1 | READY | — |
| WI-06 | Xác thực, phiên, khóa đăng nhập, đặt lại mật khẩu | 1 | READY | — |
| WI-07 | Khóa chính và mã công khai | 1 | READY | D-03 đã chốt |
| WI-08 | Vai trò, kiêm nhiệm, `switch-role`, CASL | 1–2 | READY | ERD-01 đã chốt |
| WI-09 | Tài khoản nội bộ có mã nhân viên | 2 | READY | ERD-02 đã chốt |
| WI-10 | Chi nhánh và người quản lý | 2 | READY | ERD-08 đã chốt |
| WI-11 | Tham số chính sách, AI, ràng buộc chéo | 2 | READY | — |
| WI-12 | Văn bản điều khoản, sự đồng ý | 2 | CONDITIONAL | ERD-06 (trạng thái phiên bản) |
| WI-13 | Mẫu xe, xe, giấy tờ, bảng giá, mức cọc | 2 | READY | — |
| WI-14 | Hàng đợi giữ lịch, chọn xe, exclusion | 3 | READY | WI-05 |
| WI-15 | Price Snapshot ban đầu | 3 | READY | — |
| WI-16 | Gia hạn: lịch và hàng đợi | 3 | READY | WI-14 |
| WI-17 | Gia hạn: lưu giá và snapshot | 3 | BLOCKED | ERD-05 |
| WI-18 | Công thức tiền thuê, phí trễ | 3 | CONDITIONAL | Q-01, Q-02 (dùng công thức mock làm mặc định) |
| WI-19 | Thanh toán VNPay, IPN, đối soát | 4 | READY | — |
| WI-20 | Hoàn tiền tự động qua VNPay | 4 | CONDITIONAL | Q-04 |
| WI-21 | Tiền mặt, Cash Float | 4 | READY | — |
| WI-22 | Tệp, URL ký sẵn, dọn tệp mồ côi | 5 | READY | — |
| WI-23 | Biên bản, Diff, K01 đến K07 | 5 | READY | D-05 đã chốt |
| WI-24 | Kiểm tra sẵn sàng C1 đến C6 | 5 | CONDITIONAL | ERD-07 |
| WI-25 | Giấy tờ tùy thân, thời hạn lưu | 5, 7 | CONDITIONAL | ERD-04 |
| WI-26 | Sự cố, khiếu nại | 6 | READY | D-04 đã chốt |
| WI-27 | RP-01 luật nền và adapter LLM | 6 | READY | — |
| WI-28 | Bảo dưỡng, cờ, hẹn ngày | 6 | READY | D-11 chỉ ảnh hưởng nơi lưu ngưỡng km |
| WI-29 | Phân công thống nhất | 6 | CONDITIONAL | ERD-10 |
| WI-30 | Bàn giao ca | 7 | READY | — |
| WI-31 | Việc hôm nay, Hộp thư | 7 | READY | — |
| WI-32 | Thông báo, email, SSE | 7 | READY | — |
| WI-33 | Báo cáo vận hành, đánh giá | 7 | CONDITIONAL | Q-09 |
| WI-34 | RP-02 điểm rủi ro qua `ml` | 7 | READY | — |
| WI-35 | Dự báo nhu cầu: lưu và API | 7 | BLOCKED | ERD-03 |
| WI-36 | Cấu hình dịch vụ ngoài | 7 | READY | — |
| WI-37 | Kiểu sinh từ OpenAPI ở front-end | 8 | READY | WI-01 |
| WI-38 | Triển khai production, sao lưu | 8 | READY | — |

Phần làm được ngay mà không chờ ERD cuối: WI-01 đến WI-06, WI-11, WI-13 đến WI-16, WI-19, WI-21, WI-22, WI-27, WI-30 đến WI-32, WI-34, WI-36 đến WI-38. Không hạng mục BLOCKED nào nằm trên đường găng của P1 đến P3.
