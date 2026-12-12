# 12. Đồng bộ ERD, SQL và schema của nhóm (12/12/2026)

Lập 12/12/2026 sau khi nhóm cập nhật ERD (`DACN/vehicleops_chen_erd.drawio`), `DACN/02_integrity_constraints.sql` và `DACN/schema.prisma`. Quyết định gốc ghi ở [09](09-quyet-dinh-va-van-de-mo.md) mục 2 (D-27 đến D-32); trạng thái lệch ERD ở [10](10-erd-discrepancy-register.md) mục 9. Làm theo nguyên tắc ở [00](00-tong-hop-va-nguyen-tac.md) mục 6: không mã thừa, comment chỉ giải thích lý do, test trên PostgreSQL thật, dừng sau mỗi việc để review.

**Trạng thái:** S-1 xong ngày 12/12/2026, chờ review. Migration `20261212020000_erd_sync`; cấu trúc CSDL sau migration khớp (`pg_dump`) với CSDL dựng từ `schema.prisma` và SQL của nhóm, chỉ hơn `staff_code_seq`; `lint`, `typecheck` sạch, 137/137 test đạt. Đã làm kèm trong S-1 vì thiếu thì không build được hoặc lỗi: phần `idempotency.ts` của S-2 (cột `route`, khóa `(key, account_id)`, khóa dài tối đa 100); phần mã của S-3 (đăng nhập không mật khẩu, `NO_EMAIL`, thư và lưu vết khi không có email); `created_at` của `refresh_session`, `password_reset_token`, `idempotency_record` lấy theo đồng hồ ứng dụng (CHECK mới so với `used_at`, `expires_at`; lệch đồng hồ với CSDL gây lỗi 500). S-2 đến S-5 xong cùng ngày, chờ review: 140/140 test đạt; OpenAPI chỉ đổi mô tả `validUntil`. Ngoài kế hoạch: `docsExpireAt` tính theo bản xa nhất của từng loại giấy tờ (hệ quả D-29), bản không hạn thì không tính. Mốc "hôm nay" của trigger theo múi giờ phiên nên còn chờ S-7. S-6 đến S-8 xong cùng ngày, chờ review: 141/141 test đạt. 429 và `BranchView` vốn đã đúng; 409 khai báo bằng `@ApiConflict` ở handler, `test/helpers.ts` báo lỗi nếu test nào nhận mã 4xx không có trong OpenAPI (đã bổ sung cả 401, 403 của đăng nhập); múi giờ đặt ở CSDL bằng migration `20261212030000_platform_timezone` (không cần sửa chuỗi kết nối hay Docker Compose). Cột còn thiếu của `reservation_request`, `stored_file` đã được nhóm chốt ([13-gui-nhom](13-gui-nhom/README.md)) và đưa vào migration S-1 (143/143 test đạt); `DACN/` đã chép bản mới nhất. CSDL đã chạy bản S-1 cũ phải dựng lại. Mục đích tải lên dùng `INCIDENT_PHOTO` như API và giao diện (đã sửa trong migration `20261212020000_erd_sync`, CSDL đã chạy bản trước phải dựng lại). Bản trước khi sửa của nhóm ở `DACN/_backup_2026-12-12/`.

## 1. Quyết định (tóm tắt)

| Mã | Nội dung |
|---|---|
| D-27 | OCC dùng cột kỹ thuật `version` trong CSDL, **không vẽ trên ERD** (theo nhận xét của giảng viên: thuộc tính trên ERD phải mang nghĩa nghiệp vụ). Có ở 13 bảng: `account`, `branch`, `policy_version`, `vehicle_model`, `vehicle`, `price_list`, `rental_order`, `inspection`, `incident`, `maintenance_order`, `deposit`, `shift_handover`, `integration_setting`. Ứng dụng tăng `version` khi ghi; `trg_zz_bump_version` tăng thay khi dòng bị trigger khác sửa (mọi bảng trên trừ `account`). Hàng đợi chỉ dùng cho giữ lịch theo mẫu xe (BR-S35), không thay OCC. |
| D-28 | Cột kỹ thuật (`version`, `activated_at`, `failed_login_count`, `locked_until`, `last_login_at`, `audit_event.request_id`) và bảng hạ tầng (`refresh_session`, `password_reset_token`, `idempotency_record`, `stored_file`, `domain_event`, `reservation_request`, `integration_setting`) nằm ngoài ERD nghiệp vụ. **Backend là chủ định nghĩa bảng hạ tầng**; `schema.prisma` của nhóm chép lại. |
| D-29 | Giấy tờ xe (ERD-22): mỗi loại bắt buộc có ít nhất một bản còn hiệu lực, bản cũ hết hạn không chặn xe. Bắt buộc: đăng ký và BH TNDS với mọi xe; đăng kiểm chỉ với ô tô (BR-L07). "Còn hiệu lực" = `issued_at` trống hoặc ≤ hôm nay, và `valid_until` trống hoặc ≥ mốc: hôm nay khi chuyển `AVAILABLE`; ngày trả khi phân bổ xe cho đơn hoặc gia hạn (C6). |
| D-30 | Giờ mở cửa dùng chung cho mọi chi nhánh: chuỗi cấu hình của ứng dụng khách, không thêm cột (ERD-23). |
| D-31 | Khóa tham số thống nhất với SQL của nhóm: `K` → `COMPLAINT_WINDOW_DAYS` (ngày), `T` → `HANDOVER_ACK_MINUTES` (phút, miền 15–120). `ONE_WAY_FEE` thêm ở P3 khi báo cáo có miền. |
| D-32 | `hourlyRate` bắt buộc khi tạo bảng giá (Mapping: `hourly_rate` không rỗng); bỏ giá mặc định 1/8 giá ngày ở máy chủ. Giao diện QT-21 điền sẵn 1/8 làm gợi ý cho ROM sửa (P8). |

## 2. Việc backend (làm trước P3)

| Việc | Nội dung | Nơi sửa | Đổi hợp đồng API |
|---|---|---|---|
| S-1 | Migration đồng bộ với schema và SQL của nhóm | `backend/prisma` | Không |
| S-2 | Bảng hạ tầng theo định nghĩa mới | `platform/idempotency`, `identity/session` | Không |
| S-3 | `account.email`, `password_hash` cho phép rỗng | `identity` | Không |
| S-4 | Phương tiện: giấy tờ, `activated_at` | `fleet` | Không |
| S-5 | Đổi khóa tham số K, T | `policy` | Có: khóa trong `/policy-parameters` |
| S-6 | Việc còn lại của P2 | `fleet`, `openapi` | Có: `hourlyRate` bắt buộc, khai báo 409 |
| S-7 | Múi giờ CSDL | `platform/config`, Docker Compose | Không |
| S-8 | Cập nhật tài liệu | `docs/backend` | — |
| S-9 | Bổ sung cột cho `reservation_request`, `stored_file` (D-33) | `backend/prisma`, rồi nhóm chép sang `DACN` | Không |

Thứ tự: S-1 (gộp cả S-9 vào cùng migration), rồi S-2 đến S-5 (cùng một lượt review), rồi S-6, S-7, S-8. Xong và được review thì sang P3.

### S-1. Migration đồng bộ

- Chép `DACN/schema.prisma` vào `backend/prisma/schema.prisma`; giữ phần chú thích đầu tệp của backend.
- Tạo **một migration mới**, không sửa migration đã chạy. Phần bảng, cột, chỉ mục: sinh bằng `prisma migrate diff --from-migrations prisma/migrations --to-schema-datamodel prisma/schema.prisma --script`, rồi đọc lại từng câu.
- Phần ràng buộc: tệp SQL của nhóm là bản đầy đủ, chạy lại sẽ lỗi ở các `ADD CONSTRAINT` và `CREATE TRIGGER` đã có. Viết phần chênh lệch bằng tay so với `20261211000001_team_integrity_constraints`:
  - `CREATE OR REPLACE` mọi hàm đã đổi: `fn_vehicle_docs_valid` (chữ ký mới có `p_until`, cần `DROP FUNCTION fn_vehicle_docs_valid(uuid)` trước), `trg_rental_order_vehicle`, `trg_rental_extension_after`, `trg_payment_before`, `trg_incident_branch`, `fn_entity_exists`, `trg_notification_ref`, `trg_audit_event_ref`.
  - Trigger mới hoặc đổi điều kiện: `trg_staff_account_credentials`, `trg_account_staff_credentials`, `trg_vehicle_activated`, `trg_maintenance_completed_odometer`, `trg_refresh_session_rotation`, `trg_domain_event_append_only`, `trg_zz_bump_version` (12 bảng); tạo lại `trg_rental_order_vehicle` với `return_at`, `trg_incident_branch` với `occurred_at`.
  - CHECK tập trạng thái của 7 FSM và `payment`, CHECK `completed_odometer`, chỉ mục `ux_hold_active_order`, `ix_rental_order_hold_expiry`, `ix_rental_order_overdue`, view `v_vehicle_last_maintenance`, `v_shift_handover_deadline`, `v_identity_document_retention`.
  - CHECK của bảng hạ tầng ở cuối tệp SQL.
- Cột `vehicle.status`: bỏ mặc định `'INACTIVE'`; dữ liệu cũ (nếu có) phải ở một trạng thái của Vehicle FSM trước khi thêm `ck_vehicle_status`.
- Test: CSDL rỗng chạy toàn bộ migration sạch; test hiện có (130) vẫn đạt; thêm test cho từng trigger mới ở mục S-4 và:
  - `trg_zz_bump_version`: trigger khác sửa dòng thì `version` tăng; ứng dụng tự tăng thì không tăng hai lần; ETag cũ sau gia hạn nhận 412.
  - Gia hạn qua ngày hết hạn bảo hiểm bị chặn.

### S-2. Bảng hạ tầng

- `idempotency_record`: một cột `route` = phương thức + mẫu đường dẫn (ví dụ `POST /rental-orders`), `fingerprint`, `status_code`, `headers`, `body`; khóa duy nhất `(key, account_id)`. Cùng khóa khác `route` hoặc khác thân: 422 `IDEMPOTENCY_KEY_REUSED`.
- `refresh_session`: cột `replaced_by` (giữ tên), thêm `user_agent`, `ip` (cho phép rỗng, chưa bắt buộc ghi). Trigger mới đòi phiên thay thế cùng `family_id` và `account_id`: kiểm lại thứ tự ghi khi xoay vòng (tạo dòng mới trước, cập nhật `replaced_by` của dòng cũ sau).
- `password_reset_token`: `token_hash` dài 128, CHECK `used_at >= created_at`.

### S-3. Email và mật khẩu có thể rỗng

- Khách tạo tại quầy (P5) có thể không có email, mật khẩu. Trigger của nhóm bắt nhân viên phải có cả hai.
- Sửa các chỗ đang giả định luôn có email: đăng nhập (tài khoản không có mật khẩu: 401 như sai mật khẩu, vẫn chạy băm giả), đặt lại mật khẩu (không có email: 422 `NO_EMAIL`), thư báo đổi liên hệ (không có email cũ thì không gửi), `toMeView`.

### S-4. Phương tiện

- Bỏ đoạn tự gán `activated_at` trong V01; trigger `trg_vehicle_activated` gán lần đầu xe sang `AVAILABLE`. V01 và V14 vẫn đọc `activated_at` để phân biệt.
- Kiểm giấy tờ ở ứng dụng khớp D-29 (để trả 422 `VEHICLE_DOCUMENTS_INVALID` kèm loại thiếu, không ra 500): xe máy không cần đăng kiểm, có điều kiện `issued_at`, mốc ngày trả khi gán xe (P3).
- DTO giấy tờ: `validUntil` bắt buộc với `TECHNICAL_INSPECTION`, `LIABILITY_INSURANCE`.
- Test: xe máy có bảo hiểm cũ hết hạn và bản mới còn hạn vào khai thác được; ô tô thiếu đăng kiểm bị 422; giấy tờ cấp ở tương lai không được tính.

### S-5. Khóa tham số

- `parameters.registry.ts`: `K` → `COMPLAINT_WINDOW_DAYS`, `T` → `HANDOVER_ACK_MINUTES`. Cập nhật dữ liệu mẫu và test.
- `policy_parameter` chỉ cho thêm mới (trigger), nên không đổi tên dòng cũ bằng `UPDATE`. Môi trường dev dựng lại dữ liệu; chưa có dữ liệu thật.
- Giao diện GD-01 và mock đọc theo khóa: ghi vào danh sách việc P8; tạm thời ánh xạ ở `frontend/packages/domain` nếu cần chạy thử trước.

### S-6. Việc còn lại của P2

- Bỏ `defaultHourly` ở `prices.service.ts`; `hourlyRate` bắt buộc trong DTO và OpenAPI (D-32).
- Khai báo 409 trong OpenAPI cho mọi thao tác có thể trả 409 (`INVALID_TRANSITION`, `ACCOUNT_ALREADY_EXISTS`, `MODEL_ALREADY_EXISTS`, `PLATE_ALREADY_EXISTS`, `VIN_ALREADY_EXISTS`); `contract.test` kiểm mỗi mã trạng thái service trả ra đều có trong khai báo phản hồi.
- 429 cho `/auth/password-reset` và `/accounts/{id}/password-reset`.
- `BranchView`: `manager`, `vehicleCount` không bắt buộc (người dùng chưa đăng nhập không nhận). Không có `openHours` (D-30).

### S-7. Múi giờ

- Kết nối CSDL đặt `timezone=Asia/Ho_Chi_Minh` (tham số kết nối hoặc `ALTER DATABASE … SET timezone`), vì `return_at::date` và `current_date` trong trigger đổi ngày theo múi giờ phiên. Test: đơn trả 23:30 giờ Việt Nam lấy đúng ngày.

### S-8. Tài liệu

- `03`: danh sách bảng hạ tầng và cột kỹ thuật theo D-28; thêm `trg_zz_bump_version` vào mô tả OCC.
- `04`: `hourlyRate` bắt buộc; khóa tham số mới; `NO_EMAIL`.
- `05`: điều kiện giấy tờ của V01, V14, C6 theo D-29.
- `00` mục 5.2: bỏ "giá giờ 1/8" khỏi danh sách quyết định kỹ thuật.

### S-9. Cột cho `reservation_request` và `stored_file` (D-33)

Theo D-28, backend định nghĩa bảng hạ tầng; xong thì gửi nhóm phần chênh lệch để chép vào `DACN/schema.prisma` và `02_integrity_constraints.sql`.

Bản gửi nhóm: [13-gui-nhom/](13-gui-nhom/README.md) (chưa gửi). Thiết kế cuối:

`reservation_request`:

| Thay đổi | Lý do |
|---|---|
| `kind` (`CREATE`, `APPROVE`, `EXTEND`), CHECK `ck_reservation_request_kind` | Ba lệnh 202 dùng chung một bảng và một `GET /reservation-requests/{id}` |
| `created_by_account_id` → `account` | Người gửi có thể khác khách của đơn (NVVH đặt hộ, ROM duyệt); dùng để kiểm quyền đọc kết quả |
| `target_order_id` → `rental_order` (1:N), CHECK `(kind = 'CREATE') = (target_order_id IS NULL)` | Đơn đầu vào của duyệt, gia hạn; một đơn gia hạn được nhiều lần |
| `rental_order_id` giữ duy nhất, chỉ là đơn kết quả của `CREATE`; CHECK `(status = 'SUCCEEDED' AND kind = 'CREATE') = (rental_order_id IS NOT NULL)` | Tách rõ đơn kết quả và đơn đích |

`stored_file`:

| Thay đổi | Lý do |
|---|---|
| `id uuid UNIQUE` (là `fileId`); `object_key` vẫn là khóa chính, dạng `{purpose}/{yyyy}/{mm}/{id}` | API dùng `fileId` ngắn; khóa ngoại nghiệp vụ theo ERD giữ nguyên |
| `purpose`, CHECK trong danh sách cố định | Kiểm quyền khi xin tải lên, chọn bucket, kiểm đúng mục đích khi gắn |
| `status` (`PENDING_UPLOAD`, `ATTACHED`) | Tác vụ dọn xóa tệp chưa gắn quá 24 giờ; đã xóa xem `deleted_at` |
| `checksum` cho phép rỗng khi `PENDING_UPLOAD` | Lúc xin URL tải lên chưa có nội dung tệp |
| Chỉ mục `(status, created_at)` | Tác vụ dọn |

Test: hai yêu cầu gia hạn cho cùng đơn; yêu cầu duyệt bị từ chối vẫn giữ `target_order_id`; tệp gắn sai mục đích bị 422; tệp người khác tải bị 403; tệp chưa gắn quá 24 giờ bị dọn.

## 3. Việc giao diện (P8, chưa làm)

- Bỏ "Giờ mở cửa" ở HT-04 và trường `openHours` trong mock; KH-00 hiện một chuỗi giờ mở cửa chung (D-30). Sửa `customer/HomePage.tsx` đang gọi `b.openHours.replace`.
- Thêm ô số điện thoại (tài khoản nội bộ, chi nhánh) và số khung VIN (xe) (ERD-24).
- QT-21: ô giá giờ bắt buộc, điền sẵn 1/8 giá ngày.
- `errors.ts`: nhãn `VIN_ALREADY_EXISTS` ("Số khung đã tồn tại"), `NO_EMAIL`.
- Gửi `If-Match` khi khóa, mở khóa, gán vai trò (HT-01, HT-02).
- Đặc tả `CLAUDE.md`, Figma KH-00 và HT-04 cập nhật theo D-30 (nhóm làm).

## 4. Việc của nhóm (không chặn backend)

- ERD trang Mapping 2, ràng buộc 6: viết lại khớp D-29 ("đăng kiểm với ô tô"; mốc ngày trả khi phân bổ, gia hạn). Câu hiện tại liệt kê đăng kiểm cho mọi xe và chỉ so với ngày hiện tại.
- ERD: bỏ `version` ở Incident, MaintenanceOrder và `entity_version` ở AuditEvent cho nhất quán với D-27 (nên làm, không bắt buộc).
- Báo cáo Chương 5, dòng 2707–2714: thay câu "bảy bảng … đều có cột `version`" bằng đoạn ngắn: cột `version` là cột kỹ thuật cho OCC, không thể hiện trên ERD; các bảng hạ tầng nằm ngoài mô hình nghiệp vụ (D-27, D-28).
