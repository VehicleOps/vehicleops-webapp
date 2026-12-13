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
| GET, POST | `/me/consents`; POST `/me/consents/{purpose}/withdraw` | KH | PL | Đổi thân (C-79): mỗi mục đích là một văn bản điều khoản riêng, gửi `versionNo` theo mục đích | 2 |
| GET, POST | `/customer-accounts` | TN (tìm theo `phone`, tạo tại quầy), HT (tìm `q`) | PL | OK | 5 |
| POST | `/customer-accounts/{id}/identity-documents` | TN | PL | OK; thân thêm `docNumber` (bắt buộc), `licenseClass` (bắt buộc khi GPLX; A1, A, B1, B, C1, C, D1, D2, D, A2, B2), `dateOfBirth` (khi hồ sơ chưa có), `identityMatch`; phản hồi trả `ageOk`, `licenseOk` do máy chủ tính và `docNumberMasked`, không trả số đầy đủ; 422 `UNDERAGE`, `LICENSE_CLASS_INSUFFICIENT`, `LICENSE_EXPIRED` (D-40) | 5 |
| GET, POST | `/accounts`; GET, PATCH `/accounts/{id}` | HT | PL | OK | 2 |
| POST | `/accounts/{id}/lock`, `/unlock` | HT | PL | OK | 2 |
| POST, DELETE | `/accounts/{id}/role-assignments` | HT | PL | OK | 2 |
| POST | `/accounts/{id}/password-reset` | HT | M, C-56 | Bổ sung | 2 |
| GET, POST, PATCH | `/branches`, `/branches/{id}`; PUT `/branches/{id}/manager` | Công khai (đọc), HT (ghi), QT | PL, C-57, C-75 | Đổi (C-75): `manager` (một ROM hoặc `null`) thay `managers[]`; thêm lệnh thay ROM | 2 |
| GET, POST | `/shifts` | QT, TN | PL | OK | 7 |
| GET, POST | `/assignments`; POST `/assignments/{id}/complete` | QT, TN | PL | Đổi (C-77): bỏ `kind`, `dueAt`, `note`; POST `{ targetType, targetId, staffId }`; `id` là chuỗi ghép từ khóa ERD | 6 |
| GET | `/assignable-users?role&branchId` | TN, QT | M, 19.12 | Bổ sung | 6 |

### 2.2. Phương tiện, bảng giá, khả dụng

| Phương thức | Đường dẫn | Ứng dụng | Nguồn | Trạng thái | Phase |
|---|---|---|---|---|---|
| GET | `/availability` | KH, TN (công khai) | PL | OK | 3 |
| GET, POST, PATCH | `/vehicle-models`, `/vehicle-models/{id}` | Công khai (đọc), QT | PL | Đổi (C-80): thuộc tính theo ERD, thêm `requiredLicenseClass` (dẫn xuất) | 2 |
| GET, POST, PATCH | `/price-lists` (`PATCH /price-lists/{id}`) | Công khai (đọc), QT | PL | OK | 2 |

`hourlyRate` bắt buộc khi tạo bảng giá, kể cả giá đầu tiên trong `POST /vehicle-models` (D-32).
| GET, POST, PATCH | `/vehicles`, `/vehicles/{id}` | QT, TN (đọc) | PL | OK | 2 |
| POST | `/vehicles/{id}/recover` | QT (ROM) | D-47 | `If-Match`, xác nhận thời điểm thu hồi sau V06, trả tham chiếu xe và ETag mới | 5 |
| POST | `/vehicles/{id}/activate` (V01), `/restore` (V14), `/retire` (V16), `/out-of-service` (V06) | QT, TN (V06) | PL | OK | 2 (V06 ở 5) |
| GET, POST | `/vehicles/{id}/documents` | QT | PL | OK | 2 |
| GET | `/vehicles/{id}/timeline` | TN, QT | PL | OK | 7 |
| PATCH | `/vehicles/{id}/readings` | TN | PL | OK | 5 |
| GET | `/vehicles/schedule` | QT | PL | OK | 7 |
| — | ~~`/vehicles/{id}/maintenance-deferral`~~ | QT | M, 19.16 | Bỏ (C-82). Hẹn ngày là `POST /maintenance-orders { …, scheduledStartAt }`: lệnh `OPEN` kèm lịch giữ bảo dưỡng; xem `00` mục 5.10 | 6 |

### 2.3. Đơn thuê

| Phương thức | Đường dẫn | Ứng dụng | Nguồn | Trạng thái | Phase |
|---|---|---|---|---|---|
| POST | `/rental-orders/quote` | KH, TN | PL | OK | 3 |

Lát 1 của P3 `[PROPOSED]`:

- `priceListId` là thời điểm hiệu lực (như `GET /price-lists`). `priceListVersion` là số bản ghi `price_list` cộng số bản ghi `deposit_rate` của mẫu xe đã hiệu lực đến lúc báo giá, dùng để phát hiện giá hoặc mức cọc mới. Nó khác `version` của bảng giá (dùng cho ETag, luôn 1 vì bảng giá không sửa tại chỗ).
- Khi tạo đơn (lát 2), máy chủ tính lại `priceListVersion`; khác số khách gửi thì 422 `GUARD_FAILED`, `errors: [{ code: 'PRICE_CHANGED', target: 'priceListVersion' }]`, giao diện hiện KH-06b.
- `returnBranchId` khác chi nhánh nhận được chấp nhận; báo giá trả `oneWayFee` (tham số `ONE_WAY_FEE`, D-34), cộng vào `totalAmount`; `price_snapshot.one_way_fee` ghi giá trị tại lúc tạo đơn.
- `GET /availability` nhận `vehicleModelId` và trả `suggestions`: mẫu cùng `vehicleType` còn xe tại chi nhánh nhận trong khung giờ đang hỏi. Luôn có, không phụ thuộc `RP02_ENABLED`; cờ này chỉ quyết định việc sắp theo dự báo nhu cầu (P7).
- Báo giá gia hạn (`rentalOrderId`) làm cùng `/extend`, dùng chung hàm tính tiền.
- `POST /rental-orders` `[PROPOSED]`: thân như báo giá, thêm `customerId` (bắt buộc khi NVVH đặt hộ) và `priceListVersion` (tùy chọn, giao diện khách gửi). 422 `CONSENT_REQUIRED` khi khách chưa đồng ý mục bắt buộc.
- `GET /reservation-requests/{id}`: `reason` là `NO_VEHICLE_AVAILABLE` (kèm `suggestions` cùng dạng với `/availability`), `SCHEDULE_CONFLICT`, `INVALID_TRANSITION` (duyệt đơn đã được xử lý) hoặc `SYSTEM_ERROR`. Đơn chờ duyệt là `SUCCEEDED` với `orderStatus = PENDING_APPROVAL`. Người xem: người gửi, khách của yêu cầu, NVVH và ROM của chi nhánh nhận.
- Đơn thuê `[PROPOSED]`: `priceSnapshot` và `deposit` là `null` khi đơn chưa chốt giá (chờ duyệt, bị từ chối), khác mock; giao diện phải xử lý ở P8. `allowedActions` chỉ gồm lệnh đã có (`cancel`, `approve`, `reject`). `customerRisk` chỉ ở chi tiết đơn, `null` là chưa đủ dữ liệu. Khách không thấy `cancelReason` của đơn `REJECTED` (BR-S24). `lateFee` thêm khi có nhận lại xe.
- `approve` (202) đi qua hàng đợi giữ lịch, giá và tham số chốt lúc duyệt; 422 `IN_PAST` khi thời gian thuê đã qua. `cancel` nhận `reason` tùy chọn; 422 `PICKUP_TIME_PASSED` khi khách tự hủy sau giờ nhận, `DEPOSIT_HELD` khi đơn đã giữ cọc (tới P4). `reject` cần `reason` 5 đến 300 ký tự.
- Hết hạn giữ chỗ P: máy chủ quét mỗi 15 giây, hủy đơn web còn `CONFIRMED` và cọc `PENDING` (BR-S36).
- Ca và tiền mặt `[PROPOSED]`: `POST /shifts { branchId, date, startTime, endTime, staffIds }` (ROM). `POST /payments/cash` nhận `purpose` `DEPOSIT` (thu cọc, đúng mức cọc), `RENTAL` (thu tiền thuê, đúng `rental_amount + one_way_fee`, chỉ khi đơn `CONFIRMED`; D-42), `CHARGE` kèm `orderChargeId` (trả phí gia hạn, phí trễ, khoản đền tại quầy) hoặc `DEPOSIT_REFUND` (chi hoàn, không vượt khoản chờ), `method = CASH`; 422 `NO_OPEN_SHIFT`, `AMOUNT_MISMATCH`. Hủy đơn đã cọc tiền mặt không tạo dòng chi: chi tiết đơn và `GET /rental-orders/{id}/deposit` trả `rentalFeeDue` (0 khi đã thu), `pendingCashRefund` (lớn hơn 0 thì giao diện hiện "Chờ nhận tiền hoàn tại quầy"), `GET /refunds` trả khoản đó với `status = PENDING` bên cạnh khoản đã chi. Không có `/refunds/{id}/complete`: giao diện (`RefundPanel`) chuyển sang `POST /payments/cash` ở P8.
- Tệp `[PROPOSED]`: `POST /uploads` trả `{ fileId, uploadUrl, method, headers, expiresAt }`; khách chỉ tải `INCIDENT_PHOTO`, NVVH tải ảnh biên bản, chữ ký, sự cố, garage, giấy tờ. `GET /files/{id}` trả `{ fileId, purpose, contentType, downloadUrl, expiresAt }`: người tải và, với hợp đồng, người xem được đơn (khách của đơn, NVVH, ROM chi nhánh nhận).
- Hợp đồng `[PROPOSED]`: `GET /rental-orders/{id}/contract` trả `{ rentalOrderId, termsVersion, accepted, acceptedAt, fileId, sections }`; đơn chưa chốt giá trả 404. `POST .../contract/accept { termsVersion? }` (If-Match; khách, hoặc NVVH, ROM làm tại quầy) lưu bản đã ký dạng văn bản UTF-8 kèm SHA-256 (BR-L12); 422 `TERMS_VERSION_OUTDATED` khi điều khoản đã đổi. `allowedActions` thêm `contract/accept`.
| POST | `/rental-orders` (202) | KH, TN | PL | OK | 3 |
| GET | `/reservation-requests/{id}` | KH, TN, QT | PL | OK | 3 |
| GET | `/rental-orders`, `/rental-orders/{id}` | Tất cả theo phạm vi | PL, 19.20, C-60 | OK | 3 |
| GET | `/rental-orders/{id}/contract`; POST `/contract/accept` | KH, TN | PL | OK | 4 |
| GET | `/rental-orders/{id}/cancellation-quote` | KH, TN, QT | PL | OK; ROM truyền `?cause=FACILITY\|CUSTOMER_REQUEST` (D-37) | 3 |
| POST | `/rental-orders/{id}/approve` (202, R03), `/reject` (R04) | QT | PL | OK | 3 |
| POST | `/rental-orders/{id}/cancel` (R05) | KH, TN, QT | PL | OK; ROM bắt buộc `cause` (`FACILITY`, `CUSTOMER_REQUEST`) và `reason`, thiếu `cause` thì 400 `REQUIRED`; khách và NVVH gửi `cause` thì 400 `NOT_ALLOWED_FOR_ROLE` (luôn theo BR-P02) (D-37) | 3 |
| POST | `/rental-orders/{id}/extend` (202, R08) | KH, TN | PL | OK | 3 |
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
| — | ~~`/vehicles/{id}/cleaning-checklist`~~ | TN | PL, M | Bỏ (C-82): danh sách vệ sinh chỉ giữ trên thiết bị, kết quả là C1 | 5 |
| GET | `/vehicles/{id}/readiness-checks` | TN | M, 19.11 | Bổ sung | 5 |
| POST | `/vehicles/{id}/readiness-checks` (V09, V10, V13) | TN | PL, 19.11 | Đổi (C-81): gửi đủ `c1` đến `c6` và `energyLevel` (0–100, bắt buộc; D-44); giá trị C2, C4–C6 trái dữ liệu thì 422 | 5 |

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
| POST | `/deposits/{id}/reminders` | QT | M, 19.16 | OK; lưu là `notification` gửi khách có `ref_type = 'Deposit'` (ERD), hình dạng không đổi | 7 |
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
| GET | `/demand-forecasts?branchId&days` | QT | PL, 19.18 | OK; giữ dạng hiện có, cộng các dòng mức loại xe (ERD-03 đã xử lý) | 7 |
| POST | `/internal/ml/demand-forecasts`, `/internal/ml/risk-scores` | `ml` | PL | Chưa dùng (chỉ dịch vụ nội bộ) | 7 |
| GET | `/policy-parameters` (`group=AI`), GET, PUT `/policy-parameters/{key}` | Tất cả đọc theo vai trò, GD ghi | PL, 19.9 | OK | 2 |

Khóa theo SQL của nhóm (D-31): `COMPLAINT_WINDOW_DAYS` (K, ngày), `HANDOVER_ACK_MINUTES` (T, phút); các khóa khác giữ ký hiệu.
| GET, POST | `/terms-versions`; GET, PUT `/terms-versions/{id}`; POST `/{id}/publish` | GD, công khai đọc | PL, C-44 (19.24), C-79 | Đổi (C-79): `kind` gồm `RENTAL_TERMS` và bốn mục đích; `versionNo` số nguyên; `id` = `{policyId}:{versionNo}` | 2 |
| GET | `/terms-versions/current` | KH (chưa đăng nhập) | M, C-68, C-79 | Bổ sung; thêm `consentDocuments[]` (C-79) | 1 |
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

Bắt buộc: `POST /rental-orders`, `POST /rental-orders/{id}/extend` (khi NVVH gọi), `POST /payments`, `POST /payments/cash`, `POST /incidents`, mọi lệnh ghi do Phân hệ Tác nghiệp gửi qua hàng đợi (`PUT /inspections/*`), `POST /inspections/{id}/confirm`, `POST /shift-handovers/{id}/acknowledge` `[REPORT]`, `[SOURCE]`. Tùy chọn ở các lệnh khác; nếu có thì máy chủ tôn trọng. Khóa dài tối đa 100 ký tự (cột `idempotency_record.key`).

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
| 409 | `INVALID_TRANSITION`, `SCHEDULE_CONFLICT`, `ACCOUNT_ALREADY_EXISTS`, `MODEL_ALREADY_EXISTS`, `PLATE_ALREADY_EXISTS`, `VIN_ALREADY_EXISTS`, `ALREADY_REVIEWED`, `NO_VEHICLE_AVAILABLE` | Trạng thái không có lệnh; trùng lịch; trùng |
| 412 | `VERSION_CONFLICT` | `If-Match` lệch |
| 422 | `GUARD_FAILED`, `IDEMPOTENCY_KEY_REUSED` | Điều kiện nghiệp vụ chưa thỏa; cùng khóa khác thân `[REPORT]` |
| 428 | `PRECONDITION_REQUIRED` | Thiếu `If-Match` |
| 429 | `RATE_LIMITED` + `Retry-After` | Đăng nhập, đăng ký, tìm xe công khai, đặt lại mật khẩu |
| 5xx | `INTERNAL` | Lỗi nội bộ hoặc dịch vụ ngoài |

Mã mới theo mục 7: `BRANCH_MANAGER_EXISTS`, `ALREADY_ASSIGNED`, `READINESS_CHECK_MISMATCH`.

Mã chi tiết trong `errors[].code` (danh mục hiện có ở mock, phải giữ): `REQUIRED`, `INVALID_FORMAT`, `INVALID_VALUE`, `INVALID_DATE`, `INVALID_URL`, `TOO_SHORT`, `TOO_LONG`, `TOO_MANY`, `TOO_COMMON`, `OUT_OF_RANGE`, `LESS_THAN_PREVIOUS`, `MUST_NOT_BE_PAST`, `MUST_BE_FUTURE`, `IN_PAST`, `BEFORE_FROM`, `BEFORE_PICKUP`, `BEFORE_CURRENT_RETURN`, `DEPOSIT_NOT_HELD`, `DEPOSIT_HELD`, `DEPOSIT_ALREADY_SETTLED`, `CONTRACT_NOT_ACCEPTED`, `CONTRACT_ACCEPTED`, `RENTER_DOCUMENTS_INVALID`, `RENTER_DOCUMENTS_VALID`, `VEHICLE_DOCUMENTS_INVALID`, `DOCUMENT_EXPIRED`, `INSPECTION_INCOMPLETE`, `INSPECTION_RECORDED`, `INSPECTION_NOT_COMPARED`, `HANDOVER_INSPECTION_MISSING`, `HANDOVER_REPORT_REQUIRED`, `READINESS_CHECK_FAILED`, `ROM_APPROVAL_REQUIRED`, `NOT_ASSIGNED`, `ASSIGNEE_NOT_ELIGIBLE`, `NOT_ELIGIBLE`, `NOT_EDITABLE`, `CONFLICT_OF_DUTY`, `ROLE_NOT_ASSIGNED`, `NOT_ALLOWED_FOR_ROLE`, `IT_ADMIN_CANNOT_COMBINE`, `ROLE_COMBINATION_NOT_ALLOWED`, `CANNOT_LOCK_SELF`, `CANNOT_CHANGE_SELF`, `DEBT_WITHIN_HOLD_PERIOD`, `PENDING_INCIDENTS`, `OUTSTANDING_DEBT`, `NO_OUTSTANDING_DEBT`, `AMOUNT_MISMATCH`, `AMOUNT_INCREASE_NOT_ALLOWED`, `CROSS_CONSTRAINT`, `BRANCH_WITHOUT_MANAGER`, `CURRENT_PASSWORD_INCORRECT`, `TERMS_VERSION_OUTDATED`, `ACTIVE_ORDERS_EXIST`, `ORDER_NOT_ACTIVE`, `ORDER_OVERDUE`, `ORDER_NOT_RETURNED`, `DISPUTE_WINDOW_EXPIRED`, `NO_EMAIL`, `INVALID_OR_EXPIRED`, `UNKNOWN_FILE`, `UNSUPPORTED`, `WRONG_KIND`, `DIFFERENT_TYPE`.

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

## 7. Thay đổi hợp đồng theo ERD (nhóm duyệt 11/12/2026, 23:14)

Nhóm quyết định lược đồ theo ERD và chỉnh API, báo cáo khi cần. Các thay đổi dưới đây là hợp đồng mới; ghi ở `docs/uiux/lich-su-thong-nhat.md` mục 19.34 (C-74 đến C-82) để front-end và mock cập nhật. Báo cáo đã sửa phần liên quan ngày 11/12/2026.

| Mã | ERD | Thay đổi | Trước | Báo cáo |
|---|---|---|---|---|
| C-74 | ERD-15 | Mọi `id` của thực thể mạnh là UUID; bỏ mã dạng `DT-…`, `SC-…`, `XE-…`, `CN-…`. Biên bản và sự cố ghi ngoại tuyến: thiết bị sinh UUID, gửi trong thân lệnh tạo. `staffCode` (`NV-0001`) giữ | Mã nghiệp vụ `text` (D-03) | Chương 5 "Định danh" |
| C-75 | ERD-08 | `GET /branches*` trả `manager` (`{ id, staffCode, fullName }` hoặc `null`); `PUT /branches/{id}/manager { staffId }` thay ROM trong một giao dịch; gán `ROM` thứ hai cho cùng chi nhánh qua `role-assignments` trả 422 `BRANCH_MANAGER_EXISTS`; mở hoạt động khi chưa có ROM trả 422 `BRANCH_WITHOUT_MANAGER` | `managers[]`, nhiều ROM | Chương 4 (UC-27), Phụ lục API và `tab:rangbuoc-csdl` |
| C-76 | ERD-09 | `riskScore` và tham số θ theo phần trăm 0–100 (θ mặc định 30, miền 10–90) | 0–1 (0,30) | `tab:thamso`, TC-ORD-001 đến 003, 025, 031, 032 |
| C-77 | ERD-10 | `POST /assignments { targetType: INCIDENT \| SHIFT_HANDOVER, targetId, staffId }`; mỗi cặp (nhân viên, việc) một lần, lặp lại trả 409 `ALREADY_ASSIGNED`; bỏ `kind`, `dueAt`, `note`; `id` = `{targetType}:{targetId}:{staffId}`; phân công lệnh bảo dưỡng qua `POST /maintenance-orders/{id}/assign` | `kind`, `dueAt`, `note`, `id` riêng | Phụ lục API |
| C-78 | ERD-12 | `type` của biên bản là `PICKUP`, `RETURN`; trường đơn `handoverInspectionId` đổi tên `pickupInspectionId` | `HANDOVER` | Không có trong báo cáo |
| C-79 | ERD-13 | Mỗi mục đích xử lý dữ liệu là một văn bản (`Policy`, `policyType` = mục đích) có phiên bản riêng, như UC-31. Chi tiết: (1) `TermsVersion` có `kind` ∈ {`RENTAL_TERMS`, `SERVICE_PROCESSING`, `IDENTITY_DOCUMENTS`, `MARKETING`, `AI_PERSONALIZATION`}, `versionNo` (số nguyên, tăng 1 theo từng văn bản) thay `version` dạng chuỗi, `id` = `{policyId}:{versionNo}` vì PolicyVersion là thực thể yếu (cần nhóm xác nhận); `POST /terms-versions` nhận đủ năm `kind`. (2) `GET /terms-versions/current` giữ nguyên các trường của bản `RENTAL_TERMS` hiện hành và thêm `consentDocuments[]`: mỗi phần tử là một `TermsVersion` (cùng schema, `kind` là mục đích) kèm `required`, `title`, `content`. (3) `POST /auth/register` nhận `consents: [{ purpose, versionNo }]`; `POST /me/consents { items: [{ purpose, versionNo }] }`; `versionNo` không phải bản hiện hành của mục đích đó trả 422 `TERMS_VERSION_OUTDATED`, `target` = `consents[i].versionNo` (hoặc `items[i].versionNo`); thiếu mục đích bắt buộc trả 400 `REQUIRED`. (4) `GET /me/consents` trả mỗi mục `{ purpose, title, required, accepted, versionNo, currentVersionNo, acceptedAt, withdrawnAt, needsReaccept }`; bỏ `meta.currentTermsVersion`, giữ `meta.requiresAction`. (5) Bản hiện hành của một văn bản là bản đã công bố mới nhất có `effectiveFrom` không muộn hơn hôm nay (không dựa vào cột trạng thái, xem ERD-19). (6) Hợp đồng thuê tham chiếu phiên bản `RENTAL_TERMS`. Dữ liệu seed phải có ít nhất một bản đã công bố cho mỗi mục đích bắt buộc | Một `termsVersion` dạng chuỗi cho mọi mục đích | Báo cáo đã đúng (UC-31) |
| C-80 | ERD-16 | Mẫu xe: `brand`, `modelName`, `modelYear`, `vehicleType` (`MOPED`, `MOTORCYCLE`, `CAR`), `energySource` (`GASOLINE`, `ELECTRIC`), `seatingCapacity`, `engineCc` (xe xăng) hoặc `motorPowerKw` (xe điện); đọc thêm `requiredLicenseClass` (`NONE`, `A1`, `A`, `B`). Bỏ `name`, `type` (`XE_MAY`…), `seats`, `fuel`, `transmission`. `/availability` lọc theo `vehicleType`, `energySource` | Tập mã 12.3a | Báo cáo đã đúng (BR-L02, L03, L05) |
| C-81 | ERD-07 | `POST /vehicles/{id}/readiness-checks` gửi đủ `c1` đến `c6` (NVVH xác nhận cả sáu; `GET` điền sẵn C2, C4–C6 từ dữ liệu); giá trị gửi trái dữ liệu trả 422 `READINESS_CHECK_MISMATCH` với `errors[].target` | Chỉ gửi C1, C3 | Không đổi |
| C-82 | ERD-14 | Bỏ `PUT/GET /vehicles/{id}/cleaning-checklist` (danh sách vệ sinh chỉ giữ trên thiết bị, kết quả là C1); bỏ `/vehicles/{id}/maintenance-deferral`, hẹn ngày bảo dưỡng là `POST /maintenance-orders { …, scheduledStartAt }`; nhắc nợ giữ đường dẫn, lưu là thông báo | Bảng riêng | Phụ lục API (bỏ dòng `cleaning-checklist`), Chương 5 (kiến trúc ngoại tuyến) |

Không đổi hợp đồng: tiền vẫn là số nguyên đồng (CSDL `numeric(14,2)`, ERD-18); mã vai trò trên API giữ `GIAM_DOC`, `ROM`, `NVVH`, `IT_ADMIN` (CSDL theo ERD `DIRECTOR`, `BRANCH_MANAGER`, ánh xạ một chỗ, ERD-20); ETag giữ cột `version` kỹ thuật (ERD-17, chờ nhóm).
