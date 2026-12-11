# 04. Hợp đồng API

Trạng thái: DRAFT. Nguyên tắc: back-end thật giữ nguyên đường dẫn, phương thức, tên trường, enum, mã lỗi, header và dạng phản hồi mà năm ứng dụng đang dùng với `demo-api`, trừ các mục ghi "Breaking" cần duyệt.

## 1. Quy ước đã chốt

| Mục | Quy ước | Nguồn |
|---|---|---|
| Tiền tố | `/api/v1` | `[REPORT]` |
| JSON | camelCase; thời gian ISO 8601 có múi giờ; tiền là số nguyên đồng | `[REPORT]` |
| Danh sách | `page`, `pageSize` (mặc định 20, tối đa 100), `sort`; phản hồi `{ items, meta: { total, page, pageSize } }` | `[REPORT]`, `[SOURCE]` mock |
| Ngoại lệ dạng danh sách | `GET /audit-events` không có `page` thì trả mảng (giữ GD-04); `GET /notifications` có `meta.unreadCount`; `GET /decision-inbox` có `meta.countsByType`; `GET /me/deductions` có `meta.outstandingDebt` | `[DECISION]` C-27, C-55 |
| Xác thực | `Authorization: Bearer`; refresh token cookie `refresh_token` httpOnly, `Path=/api/v1/auth`, `SameSite=Strict` | `[REPORT]`, 19.8 |
| Đổi trạng thái | Chỉ qua `POST /{tài nguyên}/{id}/{lệnh}`; PATCH không nhận `status` | `[REPORT]` |
| ETag | Chuỗi mạnh `"v<version>"` ở GET một bản ghi có phiên bản và ở phản hồi lệnh ghi thành công; danh sách có trường `etag` từng dòng ở tài khoản, chi nhánh | `[DECISION]` C-57 |
| `If-Match` | Bắt buộc với lệnh ghi lên bản ghi có phiên bản, trừ ngoại lệ ở 3.2; thiếu thì 428, lệch thì 412 | `[REPORT]`, BE-C02 |
| `Idempotency-Key` | Bắt buộc ở 3.3 | `[REPORT]` |
| Bất đồng bộ | `202` + `Location` + `Retry-After` cho tạo đơn, duyệt đơn, gia hạn; `GET /reservation-requests/{id}` luôn 200 | `[REPORT]` |
| Hành động được phép | `allowedActions: string[]` ở GET một bản ghi có FSM; `blockedActions: { action, code }[]` khi bị chặn do tách biệt nhiệm vụ | `[REPORT]`, 19.14 |
| Sự kiện đẩy | `GET /events/stream`, hai loại `entity.updated` và `notification.created` | `[DECISION]` C-64 |
| Lỗi | Problem Details, `application/problem+json` | `[REPORT]` |

## 2. Danh mục endpoint

Ký hiệu cột Ứng dụng: KH khách, TN tác nghiệp, QT quản trị, GD Giám đốc, HT IT Admin, Hệ thống (VNPay, `ml`). Cột Nguồn: PL Phụ lục API của báo cáo, M chỉ có ở mock, C-xx quyết định trong lịch sử thống nhất. Cột Trạng thái: **OK** có trong Phụ lục và đang dùng; **Bổ sung** đang dùng nhưng chưa có trong Phụ lục, phải đưa vào OpenAPI và Phụ lục (BE-C03); **Lệch** có mâu thuẫn; **Chưa dùng** có trong Phụ lục, chưa có màn gọi. Cột Phase theo [08](08-ke-hoach-trien-khai.md).

Mọi endpoint đều có lý do tồn tại ở cột Nguồn hoặc cột Ứng dụng; không có endpoint thêm chỉ để đủ CRUD.

### 2.1. Định danh, phiên, tài khoản, chi nhánh, phân công

| Phương thức | Đường dẫn | Ứng dụng | Nguồn | Trạng thái | Phase |
|---|---|---|---|---|---|
| POST | `/auth/register` | KH | PL UC-01 | OK | 1 |
| POST | `/auth/login` | Tất cả | PL UC-02 | OK | 1 |
| POST | `/auth/refresh`, `/auth/logout` | Tất cả | PL | OK | 1 |
| POST | `/auth/switch-role` | QT, GD, TN (kiêm nhiệm) | M, 19.9 | Bổ sung | 1 |
| POST | `/auth/password-reset`, `/auth/password-reset/confirm` | KH | PL | OK | 1 |
| GET, PATCH | `/me` | Tất cả | PL | OK | 1 |
| POST | `/me/password` | KH, nội bộ | PL | OK | 1 |
| GET, POST | `/me/consents`; POST `/me/consents/{purpose}/withdraw` | KH | PL | OK | 2 |
| GET, POST | `/customer-accounts` | TN (tìm theo `phone`, tạo tại quầy), HT (tìm `q`) | PL | OK | 5 |
| POST | `/customer-accounts/{id}/identity-documents` | TN | PL | OK | 5 |
| GET, POST | `/accounts`; GET, PATCH `/accounts/{id}` | HT | PL | OK | 2 |
| POST | `/accounts/{id}/lock`, `/unlock` | HT | PL | OK | 2 |
| POST, DELETE | `/accounts/{id}/role-assignments` | HT | PL | OK | 2 |
| POST | `/accounts/{id}/password-reset` | HT | M, C-56 | Bổ sung | 2 |
| GET, POST, PATCH | `/branches`, `/branches/{id}` | Công khai (đọc), HT (ghi), QT | PL, C-54, C-57 | OK (`GET /{id}` Bổ sung) | 2 |
| GET, POST | `/shifts` | QT, TN | PL | OK | 7 |
| GET, POST | `/assignments`; POST `/assignments/{id}/complete` | QT, TN | PL | OK | 6 |
| GET | `/assignable-users?role&branchId` | TN, QT | M, 19.12 | Bổ sung | 6 |

### 2.2. Phương tiện, bảng giá, khả dụng

| Phương thức | Đường dẫn | Ứng dụng | Nguồn | Trạng thái | Phase |
|---|---|---|---|---|---|
| GET | `/availability` | KH, TN (công khai) | PL | OK | 3 |
| GET, POST, PATCH | `/vehicle-models`, `/vehicle-models/{id}` | Công khai (đọc), QT | PL | OK (`GET /{id}` Bổ sung) | 2 |
| GET, POST, PATCH | `/price-lists` (`PATCH /price-lists/{id}`) | Công khai (đọc), QT | PL | OK | 2 |
| GET, POST, PATCH | `/vehicles`, `/vehicles/{id}` | QT, TN (đọc) | PL | OK | 2 |
| POST | `/vehicles/{id}/activate` (V01), `/restore` (V14), `/retire` (V16), `/out-of-service` (V06) | QT, TN (V06) | PL | OK | 2 (V06 ở 5) |
| GET, POST | `/vehicles/{id}/documents` | QT | PL | OK | 2 |
| GET | `/vehicles/{id}/timeline` | TN, QT | PL | OK | 7 |
| PATCH | `/vehicles/{id}/readings` | TN | PL | OK | 5 |
| GET | `/vehicles/schedule` | QT | PL | OK | 7 |
| POST | `/vehicles/{id}/maintenance-deferral` | QT | M, 19.16 | Bổ sung | 6 |

### 2.3. Đơn thuê

| Phương thức | Đường dẫn | Ứng dụng | Nguồn | Trạng thái | Phase |
|---|---|---|---|---|---|
| POST | `/rental-orders/quote` | KH, TN | PL | OK | 3 |
| POST | `/rental-orders` (202) | KH, TN | PL | OK | 3 |
| GET | `/reservation-requests/{id}` | KH, TN, QT | PL | OK | 3 |
| GET | `/rental-orders`, `/rental-orders/{id}` | Tất cả theo phạm vi | PL, 19.20, C-60 | OK | 3 |
| GET | `/rental-orders/{id}/contract`; POST `/contract/accept` | KH, TN | PL | OK | 4 |
| GET | `/rental-orders/{id}/cancellation-quote` | KH, TN | PL | OK | 3 |
| POST | `/rental-orders/{id}/approve` (202, R03), `/reject` (R04) | QT | PL | OK | 3 |
| POST | `/rental-orders/{id}/cancel` (R05) | KH, TN, QT | PL | OK | 3 |
| POST | `/rental-orders/{id}/extend` (202, R08) | KH, TN | PL | OK; thân phụ thuộc ERD-05 | 3 |
| POST | `/rental-orders/{id}/return` (R10, R11, V05) | TN | PL | OK | 5 |
| POST | `/rental-orders/{id}/reviews` | KH | PL | OK | 7 |
| GET | `/rental-orders/{id}/handover-readiness` | TN | PL | OK | 5 |
| GET | `/rental-orders/{id}/vehicle-swap-options` | QT | M | Bổ sung | 5 |
| POST | `/rental-orders/{id}/vehicle-swap` (V03) | QT | PL | OK | 5 |
| GET | `/rental-orders/{id}/timeline` | KH, TN, QT | PL | OK | 7 |
| GET | `/customers/{id}/rental-history` | TN, QT | PL | OK | 3 |

### 2.4. Kiểm tra phương tiện, tệp

| Phương thức | Đường dẫn | Ứng dụng | Nguồn | Trạng thái | Phase |
|---|---|---|---|---|---|
| POST | `/uploads` | KH, TN | PL | OK | 5 |
| GET | `/files/{id}` | KH, TN, QT, GD | M, 19.16, C-61 | Bổ sung | 5 |
| GET | `/inspections/{id}` | KH, TN, QT | PL (ngầm) | OK | 5 |
| PUT | `/inspections/{id}` (K01, id do thiết bị sinh) | TN (hàng đợi) | PL | Miễn `If-Match` (D-05) | 5 |
| PUT | `/inspections/{id}/sections/{group}` | TN (hàng đợi) | PL | Miễn `If-Match` (D-05) | 5 |
| POST | `/inspections/{id}/submit` (K02), `/void` (K06), `/escalate` | TN | PL | OK | 5 |
| POST | `/inspections/{id}/confirm` (K04 + V04, R07 hoặc K05, R12) | TN (khách ký trên thiết bị NVVH) | PL | OK | 5 |
| POST | `/inspections/{id}/dispute` (K03) | TN | PL | OK | 5 |
| POST | `/inspections/{id}/confirm-with-objection` (K07), `/request-revision` (K03) | QT | PL | OK | 5 |
| GET | `/inspections/{id}/diff` | KH, TN, QT | PL | OK | 5 |
| POST | `/vehicles/{id}/send-to-cleaning` (V07), `/send-to-maintenance` (V08 + M01) | TN, QT | PL | OK | 5 |
| GET, PUT | `/vehicles/{id}/cleaning-checklist` | TN | PL (PUT), M (GET) | OK | 5 |
| GET | `/vehicles/{id}/readiness-checks` | TN | M, 19.11 | Bổ sung | 5 |
| POST | `/vehicles/{id}/readiness-checks` (V09, V10, V13) | TN | PL, 19.11 | OK | 5 |

### 2.5. Sự cố, vi phạm, bảo dưỡng

| Phương thức | Đường dẫn | Ứng dụng | Nguồn | Trạng thái | Phase |
|---|---|---|---|---|---|
| POST | `/incidents` (I01) | KH, TN (hàng đợi ngoại tuyến) | PL | OK; ngoại lệ `If-Match` không áp dụng vì là tạo mới | 6 |
| GET | `/incidents`, `/incidents/{id}` | KH, TN, QT | PL, 19.11, 19.14 | OK | 6 |
| POST | `/incidents/{id}/verify` (I02 → I03 bất đồng bộ) | TN | PL | OK | 6 |
| GET | `/incidents/{id}/proposal` | TN, QT | PL, 19.14 | OK | 6 |
| POST | `/incidents/{id}/decision` (I04) | QT | PL | OK | 6 |
| POST | `/incidents/{id}/accept` (I07), `/disputes` (I05) | KH | PL | OK | 6 |
| POST | `/incidents/{id}/resolve` (I06) | QT | M, 19.16 | Chốt (D-04) | 6 |
| POST | `/traffic-violations/reconciliations`, `/traffic-violations/{id}/confirm` | QT | PL | OK | 6 |
| GET | `/maintenance-orders`, `/maintenance-orders/{id}` | TN, QT | M | Bổ sung | 6 |
| POST | `/maintenance-orders` (M01, V11) | QT | PL | OK | 6 |
| POST | `/maintenance-orders/{id}/assign`, `/start` (M02), `/send-to-garage` (M03, M04), `/complete` (M05, M06), `/cancel` (M07, M08) | QT, TN | PL, 19.12 | OK | 6 |
| POST | `/maintenance-orders/{id}/decision` (cờ lệnh liên tiếp, BR-S32) | QT | M, 19.9 | Bổ sung | 6 |

### 2.6. Tiền cọc, thanh toán

| Phương thức | Đường dẫn | Ứng dụng | Nguồn | Trạng thái | Phase |
|---|---|---|---|---|---|
| GET | `/rental-orders/{id}/deposit` | KH, TN, QT | PL | OK | 4 |
| POST | `/payments` | KH | PL, 19.10 | OK (bỏ bí danh `paymentId`) | 4 |
| GET | `/payments/{id}` | KH | PL | OK | 4 |
| GET | `/payments/vnpay/ipn` | VNPay | PL | OK | 4 |
| POST | `/payments/cash` | TN | PL | OK | 4 |
| GET | `/deposits`, `/deposits/{id}` | QT | PL (danh sách), M (chi tiết) | OK | 4 |
| POST | `/deposits/{id}/write-off` (D15) | QT | PL | OK | 4 |
| POST | `/deposits/{id}/reminders` | QT | M, 19.16 | Bổ sung | 7 |
| GET | `/me/deductions` | KH | PL | Chưa dùng | 7 |

### 2.7. Bàn giao ca

| Phương thức | Đường dẫn | Ứng dụng | Nguồn | Trạng thái | Phase |
|---|---|---|---|---|---|
| POST | `/shift-handovers` (H01) | TN | PL | OK | 7 |
| GET | `/shift-handovers`, `/shift-handovers/{id}` (`scope=current`, `date`) | TN, QT | PL, 19.20 | OK | 7 |
| PATCH | `/shift-handovers/{id}` (`notes`, `cashInDrawer` khi DRAFT) | TN | PL, 19.12 | OK | 7 |
| POST | `/shift-handovers/{id}/submit` (H02), `/acknowledge` (H03), `/discrepancies` (H04), `/resolve` (H06, H07) | TN, QT | PL | OK | 7 |

### 2.8. Báo cáo, hộp thư, thông báo, AI, cấu hình

| Phương thức | Đường dẫn | Ứng dụng | Nguồn | Trạng thái | Phase |
|---|---|---|---|---|---|
| GET | `/work-queue` | TN | PL, C-69 | OK | 7 |
| GET | `/decision-inbox` | QT | PL, 19.14, 19.16 | OK | 7 |
| GET | `/reports/operations?compareTo`, `/reports/service-reviews` | QT, GD | PL | OK | 7 |
| GET | `/notifications`; POST `/notifications/{id}/read`, `/unread`, `/read-all` | Tất cả | PL | OK | 7 |
| GET | `/events/stream` | Tất cả | PL, C-64 | OK | 7 |
| GET | `/demand-forecasts?branchId&days` | QT | PL, 19.18 | OK; dạng phụ thuộc ERD-03 | 7 |
| POST | `/internal/ml/demand-forecasts`, `/internal/ml/risk-scores` | `ml` | PL | Chưa dùng (chỉ dịch vụ nội bộ) | 7 |
| GET | `/policy-parameters` (`group=AI`), GET, PUT `/policy-parameters/{key}` | Tất cả đọc theo vai trò, GD ghi | PL, 19.9 | OK | 2 |
| GET, POST | `/terms-versions`; GET, PUT `/terms-versions/{id}`; POST `/{id}/publish` | GD, công khai đọc | PL, C-44 (19.24) | OK | 2 |
| GET | `/terms-versions/current` | KH (chưa đăng nhập) | M, C-68 | Bổ sung | 1 |
| GET | `/integrations`; GET, PUT `/integrations/{provider}`; POST `/{provider}/test` | HT | PL, 19.9 | OK (`GET /integrations` Bổ sung) | 7 |
| GET | `/audit-events` | HT, GD, QT | PL, C-55 | OK | 2 |

### 2.9. Không đưa vào production

`/demo/reset`, `/demo/clock/advance`, `/demo/scenarios/{tên}`, `/demo/rental-orders/{id}/verify-documents`, `/demo/vnpay/pay`, `/demo/password-reset-token`, `/demo/terms/publish`, `/demo/ai/outage`, `/demo/storage/{fileId}`; header `X-Active-Role`; token cố định. Thay thế ở [07](07-kiem-thu-va-tich-hop-frontend.md#3-test-harness-thay-cho-demo).

## 3. Header

### 3.1. ETag

GET một bản ghi có phiên bản trả `ETag: "v<version>"`. Lệnh ghi thành công trả `ETag` mới của bản ghi chính; lệnh liên thực thể (K04) trả thêm trạng thái và `etag` của các bản ghi bị đổi trong thân `[REPORT]` đặc tả `confirm`.

### 3.2. `If-Match`

Bắt buộc với mọi `POST /{res}/{id}/{lệnh}`, `PATCH`, `PUT` trên bản ghi đã tồn tại có phiên bản. Ngoại lệ (D-05):

| Lệnh | Vì sao miễn | Bảo vệ thay thế |
|---|---|---|
| `PUT /inspections/{id}` (K01) | Tạo mới bằng id thiết bị; gọi lại trả bản ghi cũ | Idempotent theo id; chỉ người lập; chỉ khi đơn và xe đúng trạng thái |
| `PUT /inspections/{id}/sections/{group}` | Gửi từ hàng đợi ngoại tuyến, client không có ETag mới nhất | Chỉ khi biên bản `IN_PROGRESS`; chỉ người lập; `Idempotency-Key` bắt buộc; ghi đè trọn nhóm (last write wins trong bản nháp của chính người lập) |
| `POST /incidents`, `POST /rental-orders`, `POST /payments`, các `POST` tạo mới khác | Không có bản ghi trước | `Idempotency-Key` |

Nếu client gửi `If-Match` ở các lệnh miễn thì máy chủ vẫn kiểm.

### 3.3. `Idempotency-Key`

Bắt buộc: `POST /rental-orders`, `POST /rental-orders/{id}/extend` (khi NVVH gọi), `POST /payments`, `POST /payments/cash`, `POST /incidents`, mọi lệnh ghi do Phân hệ Tác nghiệp gửi qua hàng đợi (`PUT /inspections/*`), `POST /inspections/{id}/confirm`, `POST /shift-handovers/{id}/acknowledge` `[REPORT]`, `[SOURCE]`. Tùy chọn ở các lệnh khác; nếu có thì máy chủ tôn trọng.

### 3.4. Bộ nhớ đệm và đăng xuất

`Cache-Control: no-store` cho `/auth/*`, `/me*`, `/payments*`, `/customer-accounts*`, `/files/*`, `/uploads`. Phản hồi `POST /auth/logout` kèm `Clear-Site-Data: "cache"`, không dùng `"storage"` hay `"*"` `[DECISION]` 19.13.

## 4. Lỗi

Thân lỗi:

```json
{ "type": "https://vehicleops.local/problems/guard-failed", "title": "...", "status": 422,
  "code": "GUARD_FAILED", "detail": "chỉ cho người phát triển",
  "errors": [ { "code": "DEPOSIT_NOT_HELD", "target": "deposit" } ] }
```

- `errors[]` gồm `code` và `field` (400) hoặc `target` (422); không có `message`; giao diện tự ánh xạ `code` `[DECISION]` 19.10.
- Trường bổ sung theo mã được giữ: `orderIds` (`ACTIVE_ORDERS_EXIST`), `lockedUntil` (`ACCOUNT_LOCKED`), `reason: "TOKEN_EXPIRED"` (401), `max` (`TOO_MANY`), `maxReturnAt` (`SCHEDULE_CONFLICT` của gia hạn), `rule` (`CROSS_CONSTRAINT`).
- Không trả stack, SQL, tên ràng buộc, khóa bí mật.

Mã `code` cấp trên cùng (đúng như mock đang trả, `[SOURCE]`):

| HTTP | `code` | Khi nào |
|---|---|---|
| 400 | `VALIDATION_ERROR` | Dữ liệu vào sai |
| 401 | `UNAUTHENTICATED` | Thiếu token, hết hạn, sai `aud` |
| 403 | `FORBIDDEN`, `ACCOUNT_LOCKED` | Sai vai trò, ngoài phạm vi, tách biệt nhiệm vụ; tài khoản khóa |
| 404 | `NOT_FOUND` | Không tồn tại |
| 409 | `INVALID_TRANSITION`, `SCHEDULE_CONFLICT`, `ACCOUNT_ALREADY_EXISTS`, `MODEL_ALREADY_EXISTS`, `PLATE_ALREADY_EXISTS`, `ALREADY_REVIEWED`, `NO_VEHICLE_AVAILABLE` | Trạng thái không có lệnh; trùng lịch; trùng |
| 412 | `VERSION_CONFLICT` | `If-Match` lệch |
| 422 | `GUARD_FAILED`, `IDEMPOTENCY_KEY_REUSED` | Điều kiện nghiệp vụ chưa thỏa; cùng khóa khác thân `[REPORT]` |
| 428 | `PRECONDITION_REQUIRED` | Thiếu `If-Match` |
| 429 | `RATE_LIMITED` + `Retry-After` | Đăng nhập, đăng ký, tìm xe công khai, đặt lại mật khẩu |
| 5xx | `INTERNAL` | Lỗi nội bộ hoặc dịch vụ ngoài |

Mã chi tiết trong `errors[].code` (danh mục hiện có ở mock, phải giữ): `REQUIRED`, `INVALID_FORMAT`, `INVALID_VALUE`, `INVALID_DATE`, `INVALID_URL`, `TOO_SHORT`, `TOO_LONG`, `TOO_MANY`, `TOO_COMMON`, `OUT_OF_RANGE`, `LESS_THAN_PREVIOUS`, `MUST_NOT_BE_PAST`, `MUST_BE_FUTURE`, `IN_PAST`, `BEFORE_FROM`, `BEFORE_PICKUP`, `BEFORE_CURRENT_RETURN`, `DEPOSIT_NOT_HELD`, `DEPOSIT_HELD`, `DEPOSIT_ALREADY_SETTLED`, `CONTRACT_NOT_ACCEPTED`, `CONTRACT_ACCEPTED`, `RENTER_DOCUMENTS_INVALID`, `RENTER_DOCUMENTS_VALID`, `VEHICLE_DOCUMENTS_INVALID`, `DOCUMENT_EXPIRED`, `INSPECTION_INCOMPLETE`, `INSPECTION_RECORDED`, `INSPECTION_NOT_COMPARED`, `HANDOVER_INSPECTION_MISSING`, `HANDOVER_REPORT_REQUIRED`, `READINESS_CHECK_FAILED`, `ROM_APPROVAL_REQUIRED`, `NOT_ASSIGNED`, `ASSIGNEE_NOT_ELIGIBLE`, `NOT_ELIGIBLE`, `NOT_EDITABLE`, `CONFLICT_OF_DUTY`, `ROLE_NOT_ASSIGNED`, `NOT_ALLOWED_FOR_ROLE`, `IT_ADMIN_CANNOT_COMBINE`, `ROLE_COMBINATION_NOT_ALLOWED`, `CANNOT_LOCK_SELF`, `CANNOT_CHANGE_SELF`, `DEBT_WITHIN_HOLD_PERIOD`, `PENDING_INCIDENTS`, `OUTSTANDING_DEBT`, `NO_OUTSTANDING_DEBT`, `AMOUNT_MISMATCH`, `AMOUNT_INCREASE_NOT_ALLOWED`, `CROSS_CONSTRAINT`, `CURRENT_PASSWORD_INCORRECT`, `TERMS_VERSION_OUTDATED`, `ACTIVE_ORDERS_EXIST`, `ORDER_NOT_ACTIVE`, `ORDER_OVERDUE`, `ORDER_NOT_RETURNED`, `DISPUTE_WINDOW_EXPIRED`, `NO_EMAIL`, `INVALID_OR_EXPIRED`, `UNKNOWN_FILE`, `UNSUPPORTED`, `WRONG_KIND`, `DIFFERENT_TYPE`.

Danh mục phải khớp `frontend/packages/domain/src/errors.ts`. Mã mới thêm ở back-end phải thêm nhãn ở đó trong cùng PR. Tách biệt nhiệm vụ: HTTP 403 `FORBIDDEN` với `errors[].code = CONFLICT_OF_DUTY`; GET bản ghi báo trước qua `blockedActions`.

## 5. Phản hồi theo vai trò

| Trường | Ai nhận | Ai không nhận | Nguồn |
|---|---|---|---|
| `customerRisk`, `riskAssessment` | NVVH, ROM | Khách, Giám đốc | BR-S24, C-69 |
| `customerName` | Nhân viên, ROM, Giám đốc | Khách | 19.20 |
| `customerPhone` | NVVH, ROM | Giám đốc, khách | 19.20 |
| `vehiclePlate` của đơn | Nhân viên; khách sau khi nhận xe | Khách trước khi nhận xe | README mock |
| `actorName` trên dòng thời gian | Nhân viên | Khách (chỉ "Bạn", "Hệ thống", "Nhân viên") | C-69 |
| `handoverInspectionId`, `returnInspectionId` | Nhân viên; khách khi biên bản ≥ `RECORDED` | — | C-60 |
| Khóa bí mật tích hợp | Không ai | Mọi vai trò (chỉ `...Set`) | C-59 |
| `managers[]`, `vehicleCount` của chi nhánh | Nhân viên | Công khai | C-54 |

Mỗi phép chiếu là một hàm DTO riêng theo vai trò trong module, không dựa vào việc ẩn trường ở giao diện.

## 6. Chiến lược OpenAPI

Xem ADR-06 ở [09](09-quyet-dinh-va-van-de-mo.md). Tóm tắt:

1. Phase 0: lập **bảng hình dạng** cho từng endpoint đang dùng, lấy từ `demo-api/README.md`, kiểu viết tay `apps/*/src/types.ts` và phản hồi thực của mock khi chạy E2E (ghi bằng script). Đây là hợp đồng tham chiếu.
2. Mỗi module viết DTO có decorator, sinh `openapi.json` bằng `@nestjs/swagger` (OpenAPI 3.1).
3. CI so `openapi.json` với snapshot đã duyệt; mọi khác biệt phải được duyệt trong PR. Thay đổi phá vỡ cần nhãn "Breaking".
4. Test hợp đồng: test tích hợp kiểm từng phản hồi theo schema trong `openapi.json`.
5. Front-end sinh kiểu bằng `openapi-typescript` vào `packages/api-client/src/generated.ts`, thay dần kiểu viết tay (xem [07](07-kiem-thu-va-tich-hop-frontend.md)).

Swagger UI chỉ bật ở môi trường phát triển `[REPORT]`.
