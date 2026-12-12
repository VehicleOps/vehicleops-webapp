# 03. Thiết kế cơ sở dữ liệu

Trạng thái: **DRAFT**, đã đối chiếu với ERD mới, `DACN/schema.prisma` và `DACN/02_integrity_constraints.sql` ngày 11/12/2026. Các điểm phụ thuộc ERD ghi mã `ERD-xx` (xem [10-erd-discrepancy-register.md](10-erd-discrepancy-register.md)). Không viết migration trước khi các mục liên quan được duyệt.

Cơ sở: `[REPORT]` Mục Thiết kế cơ sở dữ liệu (48 thực thể, 59 bảng), Phụ lục `tab:luocdo-quanhe`, `tab:rangbuoc-csdl`; ERD 7 trang Mapping; `schema.prisma` và SQL ràng buộc của nhóm (59 model). Từ 11/12/2026 23:10 lược đồ theo ERD, ưu tiên hơn quyết định trước (quy tắc ở đầu [10](10-erd-discrepancy-register.md)); migration đầu lấy hai tệp của nhóm làm gốc, không viết lại lược đồ; chỉ thêm bảng, cột kỹ thuật mà API và NFR cần. Xung đột cần nhóm quyết định ở 10 mục 7. Tài liệu này chỉ ghi phần bổ sung, phần đổi và phần cần quyết định; không chép lại 59 bảng.

## 1. Quy ước

| Hạng mục | Quy ước | Nguồn |
|---|---|---|
| Tên | `snake_case` ở CSDL, `camelCase` ở API; ánh xạ trong Prisma (`@map`) | `[REPORT]`, `[API]` |
| Khóa chính | UUID cho mọi thực thể mạnh (ERD, C-74); thực thể yếu và quan hệ M:N khóa ghép theo ERD; `staff_code` là khóa ứng viên | ERD |
| Thời điểm | `timestamptz`; ngày nghiệp vụ tính theo `Asia/Ho_Chi_Minh` | `[REPORT]` |
| Tiền | `numeric(14,2)` như `schema.prisma`; giá trị luôn tròn đồng (hàm tính tiền làm tròn); API trả số nguyên. Chương 5 ghi `bigint` (ERD-18, nhỏ) | ERD |
| Tỷ lệ rủi ro | 0–100 `numeric(5,2)` ở CSDL, API và tham số θ (C-76) | ERD |
| Phần trăm chính sách | `numeric(5,2)` | `[PROPOSED]` |
| Trạng thái FSM | `text` + `CHECK` trong tập trạng thái; đổi chỉ qua lệnh | `[REPORT]` |
| Phiên bản | ERD chỉ có `version` ở `incident`, `maintenance_order`. Kế hoạch thêm `version integer not null default 1` như cột kỹ thuật cho các bảng có ETag (FSM, `account`, `branch`, `vehicle_model`, `price_list`, `policy_version`, `integration_setting`) vì hợp đồng API cần; báo nhóm (ERD-17) | `[API]` |
| JSONB | Chỉ cho dữ liệu đổi theo phiên bản mô hình hoặc nhóm biên bản: `ai_proposal.input_snapshot/output`, `price_snapshot.policy_values`, `inspection_item` theo nhóm | `[REPORT]` |
| Giá trị mã | Theo ERD và SQL của nhóm (`DIRECTOR`, `BRANCH_MANAGER`, `IT_ADMIN`, `SUCCESS`, `PICKUP`); ánh xạ sang mã API (`GIAM_DOC`, `ROM`, `SUCCEEDED`, `HANDOVER`) tại một chỗ mỗi module (ERD-20) | ERD |
| Không thêm mặc định | Không tự thêm `deleted_at`, `updated_by`, `metadata` vào mọi bảng; chỉ thêm khi có mục đích | Nguyên tắc |

### D-03. Định danh công khai

| Phương án | Mô tả | Ưu | Nhược |
|---|---|---|---|
| A. Khóa chính `text` là mã công khai | `rental_order.id = 'DT-000123'` sinh từ sequence riêng mỗi bảng; thực thể do thiết bị tạo (biên bản) dùng UUID thiết bị gửi | Không đổi front-end (42 tệp hiển thị `id`); không cần lớp dịch mã; nhật ký đọc được | Lệch với "khóa chính UUID" của báo cáo; mã đoán được (phải dựa vào phân quyền, vốn bắt buộc) |
| B. UUID nội bộ + cột `code` duy nhất, API trả `id = code` | Hai định danh | Giữ UUID | Mọi khóa ngoại trong thân yêu cầu phải dịch mã sang UUID; dễ sai, nhiều mã thừa |
| C. UUID ở cả CSDL và API, thêm `code` | Đúng báo cáo | Chuẩn | Sửa 42 tệp front-end và mọi test có mã cố định |

Đã chốt: **A**. Mã bất biến, không tái sử dụng, sinh từ sequence riêng của từng bảng; biên bản kiểm tra dùng UUID do thiết bị sinh; thực thể không hiển thị cho người (ví dụ `idempotency_record`, `domain_event`) dùng UUID hoặc `bigserial`. Vì mã đoán được, mọi truy cập theo `id` đều qua kiểm tra quyền. Sự cố ghi nhận ngoại tuyến chưa có mã cho tới khi đồng bộ; thiết bị nhận diện bản ghi chờ bằng `Idempotency-Key` và nhận mã `SC-` trong phản hồi.

**Cập nhật 11/12/2026:** nhóm chọn theo ERD và cho đổi API, nên áp dụng C (UUID ở CSDL và API, không thêm cột mã), xem C-74. Quyết định A không còn hiệu lực; báo cáo đã sửa đoạn "Định danh".

## 2. Bảng theo nhóm

Danh sách gốc ở Phụ lục báo cáo. Cột "Thay đổi" ghi phần khác báo cáo.

| Nhóm | Bảng theo báo cáo | Thay đổi đề xuất | Trạng thái |
|---|---|---|---|
| Phân quyền, khách hàng | account, staff_account, customer_account, branch, role, permission, role_permission, role_assignment, policy, policy_version, consent_record, identity_document, rental_order_document | `staff_account.staff_code` (ERD-02, đã có trong ERD); `account.version`, `last_login_at`, `failed_login_count`, `locked_until`; thời điểm xóa ảnh giấy tờ là view `v_identity_document_retention` (ERD-04); mỗi mục đích là một văn bản có phiên bản, sự đồng ý trỏ phiên bản (ERD-13, C-79); trạng thái phiên bản điều khoản như ERD (ERD-06) | CONDITIONAL |
| Phương tiện, bảng giá | vehicle_model, vehicle, vehicle_document, price_list, deposit_rate | `vehicle.version`, `maintenance_deferred_until`, `maintenance_deferral_reason`; `vehicle_model` giữ cột của ERD (`vehicle_type`, `energy_source`, `engine_cc`, `motor_power_kw`...), `type`, `fuel` của API suy ra; API theo ERD (C-80) | READY |
| Đơn thuê | rental_order, vehicle_schedule_hold, renter_verification, renter_verification_document, price_snapshot, rental_contract, rental_extension, service_review | `rental_order.version`, `risk_score_id`, `handover_inspection_id` và `return_inspection_id` không lưu (truy vấn, C-60); giá gia hạn ở `rental_extension.extension_amount`, Price Snapshot một bản mỗi đơn (ERD-05); kiểm hạng GPLX bằng `fn_license_covers` của nhóm khi có dữ liệu mẫu xe (ERD-16) | READY |
| Kiểm tra, sẵn sàng | accessory_type, accessory_type_model, inspection, inspection_item, inspection_photo, inspection_discrepancy, discrepancy_evidence, readiness_check | `inspection.version` (kỹ thuật); chữ ký và phản đối của khách lưu ở `inspection_item` nhóm "xác nhận của khách" + `inspection_photo`, không thêm cột (ERD-14); `inspection_type` lưu `PICKUP`, `RETURN`, API ánh xạ `HANDOVER` (ERD-12); không có bảng danh sách vệ sinh (C-82); `readiness_check` lưu kết quả máy chủ tính cho C2, C4, C5, C6 (ERD-07); C1–C6 lưu sáu cột như ERD, NVVH gửi cả sáu, máy chủ kiểm khớp (C-81) | READY |
| Sự cố, bảo dưỡng | incident, traffic_violation, incident_evidence, incident_assignment, ai_proposal, complaint, maintenance_order, maintenance_work_item, maintenance_assignment, garage_handover, garage_handover_photo | Hai tầng đề xuất (19.14) lưu trong `ai_proposal.output`, không thêm cột; `maintenance_order.cost` của ERD là chi phí thực tế; hẹn ngày bảo dưỡng là lệnh `OPEN` có hold bảo dưỡng tương lai (C-82); ODO khi hoàn tất chưa có trong ERD (ERD-14, chờ nhóm); phân công hai bảng như ERD (C-77) | CONDITIONAL |
| Tài chính, ca | deposit, order_charge, shift, cash_float, payment, shift_handover, handover_assignee, handover_discrepancy | `deposit.version`; bảng `deposit_reminder` (19.16); `payment.gateway_payload` jsonb (bằng chứng IPN đã lọc), `payment.expires_at`; `shift_handover.cash_in_drawer`, `version`; `handover_discrepancy.counted_value`, ảnh | READY |
| AI, thông báo, cấu hình, lưu vết | risk_score, risk_score_factor, notification, policy_parameter, audit_event, demand_forecast | `demand_forecast` hai mức theo ERD mới (ERD-03, đã xử lý); `audit_event` thêm `request_id` | READY |

### 2.1. Bảng kỹ thuật và bảng bổ sung

| Bảng | Mục đích | Nguồn |
|---|---|---|
| `reservation_request` | Theo dõi yêu cầu giữ lịch (`QUEUED`, `PROCESSING`, `SUCCEEDED`, `REJECTED`): `kind` (`CREATE`, `APPROVE`, `EXTEND`), người gửi, khách, mẫu xe, chi nhánh, thời gian; `target_order_id` là đơn được duyệt, gia hạn; `rental_order_id` chỉ là đơn do yêu cầu `CREATE` tạo ra | `[API]` `GET /reservation-requests/{id}` |
| `idempotency_record` | `(key, account_id)` duy nhất, `route` (phương thức + mẫu đường dẫn), `fingerprint`, phản hồi đã lưu; khóa dài tối đa 100 | `[REPORT]` "bảng lưu khóa idempotency" |
| `refresh_session` | Phiên refresh: `id`, `account_id`, `family_id`, `token_hash`, `aud`, `active_role`, `expires_at`, `revoked_at`, `replaced_by` | `[PROPOSED]` |
| `password_reset_token` | Băm token, hạn, đã dùng | `[PROPOSED]` |
| `stored_file` | `object_key` là khóa chính (các cột `object_key` nghiệp vụ trỏ khóa ngoại tới đây), `id` (là `fileId` trên API), `purpose` (CHECK: `INSPECTION_PHOTO`, `SIGNATURE`, `INCIDENT_PHOTO`, `GARAGE_PHOTO`, `IDENTITY_DOCUMENT`, `VEHICLE_DOCUMENT`, `CONTRACT`), `status` (`PENDING_UPLOAD`, `ATTACHED`), `content_type`, `size_bytes`, `checksum` (rỗng khi chưa tải xong), người tải, `created_at`, `deleted_at` | `[PROPOSED]` ERD-11 |
| `domain_event` | Nguồn SSE và `Last-Event-ID`, giữ 7 ngày | `[PROPOSED]` |
| `integration_setting` | Cấu hình VNPay, email, LLM; khóa bí mật mã hóa | `[API]` HT-07 đến HT-09 |
| `cleaning_checklist` | Bốn mục vệ sinh theo xe và lượt | `[API]` `PUT /vehicles/{id}/cleaning-checklist` |
| `deposit_reminder` | Nhắc nợ (`at`, `by`, `note`), `review_after` | `[API]` 19.16 |
| Lược đồ `pgboss` | Hàng đợi | `[REPORT]` |

Phân công (`/assignments`): theo ERD, giữ `incident_assignment`, `maintenance_assignment`; `handover_assignee` là chỉ định nhận ca, không thuộc `/assignments`. `id` trên API là chuỗi ghép từ khóa chính, `GET /assignments` đọc hợp hai bảng. Thuộc tính còn thiếu so với API ở ERD-10.

**Cập nhật 12/12/2026 (D-27, D-28):** cột kỹ thuật (`version`, `activated_at`, `failed_login_count`, `locked_until`, `last_login_at`, `audit_event.request_id`) và bảng hạ tầng nằm ngoài ERD nghiệp vụ, backend làm chủ định nghĩa. `version` có ở 13 bảng: `account`, `branch`, `policy_version`, `vehicle_model`, `vehicle`, `price_list`, `rental_order`, `inspection`, `incident`, `maintenance_order`, `deposit`, `shift_handover`, `integration_setting`. Ứng dụng tăng `version` khi ghi; `trg_zz_bump_version` tăng thay khi trigger khác sửa dòng (mọi bảng trên trừ `account`), nên ETag cũ vẫn hết hiệu lực.

## 3. Ràng buộc quan trọng

Ràng buộc CHECK, EXCLUDE, chỉ mục duy nhất có điều kiện, trigger và view dẫn xuất lấy nguyên từ `DACN/02_integrity_constraints.sql` của nhóm (theo ERD). Các lỗi và đề xuất phân loại trigger ở ERD-19 nhóm xem lại; tới khi nhóm quyết định, phần ứng dụng chạm trigger có ghi dữ liệu (lưu vết, nối hold khi gia hạn, số dư cọc, lưu trữ phiên bản điều khoản) là CONDITIONAL để không ghi trùng hay ghi ngược với trigger. Ứng dụng vẫn kiểm mọi quy tắc trước để trả mã lỗi nghiệp vụ; trigger là chốt chặn cuối, vi phạm trigger được ghi log và trả 500.

Kế hoạch chỉ thêm những gì tệp của nhóm chưa có:

```sql
-- Mỗi đơn có tối đa một hold còn hiệu lực
CREATE UNIQUE INDEX hold_active_per_order ON vehicle_schedule_hold (rental_order_id)
  WHERE is_active AND rental_order_id IS NOT NULL;

-- Lưu vết: quyền CSDL bổ sung cho trigger append-only của nhóm (báo cáo, mục Lưu vết)
REVOKE UPDATE, DELETE ON audit_event FROM app_role;
GRANT INSERT, SELECT ON audit_event TO app_role;
```

Bộ quản lý giao dịch đặt `set_config('app.staff_id', <account id>, true)` đầu mỗi giao dịch có người thực hiện, vì một số trigger của nhóm đọc biến này (ERD-19).

## 4. Toàn vẹn lịch đặt xe

Đây là bất biến có rủi ro cao nhất (BR-S02, NFR-06, PT-1).

### 4.1. Cơ chế

1. **Chốt chặn cuối ở CSDL**: exclusion constraint `hold_no_overlap` trên `[start_at, end_at)` của các hold còn hiệu lực cùng xe. `end_at` đã cộng khoảng đệm quay vòng tại thời điểm tạo hold `[REPORT]`.
2. **Tuần tự hóa theo mẫu xe**: tạo đơn, duyệt đơn chờ duyệt và gia hạn đi qua hàng đợi pg-boss `reservation` chính sách `key_strict_fifo`, `singletonKey = vehicle_model_id` `[REPORT]` BR-S35. Yêu cầu cùng mẫu xử lý lần lượt theo thời điểm máy chủ tiếp nhận; khác mẫu chạy song song.
3. **Giao dịch của bộ xử lý**: chọn xe, chèn hold, tạo đơn hoặc cập nhật đơn, chốt Price Snapshot, tạo cọc D01, đặt hạn giữ chỗ tạm, tất cả trong một giao dịch; bước nào không thỏa thì hủy toàn bộ `[REPORT]`.
4. **Kết quả bị từ chối là tác vụ hoàn tất**, không phải tác vụ lỗi, vì `key_strict_fifo` chặn cả khóa khi có tác vụ lỗi `[REPORT]`, đã xác minh với tài liệu pg-boss.
5. **Lỗi hạ tầng** (mất kết nối CSDL) để pg-boss thử lại có giới hạn; khi hết lần thử, tác vụ chuyển `failed`, khóa mẫu xe bị chặn. Bộ giám sát kiểm `getBlockedKeys('reservation')` mỗi phút, đánh dấu `reservation_request` liên quan là `REJECTED` với lý do `SYSTEM_ERROR` và gỡ tác vụ để mở khóa `[PROPOSED]`. Đây là rủi ro R-03 ở [09](09-quyet-dinh-va-van-de-mo.md).

Không dùng khóa Redis; không dựa vào kiểm tra khả dụng của client.

### 4.2. Thuật toán chọn xe

Trong giao dịch, với mẫu xe `m`, chi nhánh nhận `b`, khoảng `[s, e + đệm)`:

```sql
SELECT v.id FROM vehicle v
WHERE v.model_id = :m AND v.managing_branch_id = :b
  AND v.status NOT IN ('OUT_OF_SERVICE','RETIRED')
  AND NOT EXISTS (SELECT 1 FROM vehicle_schedule_hold h
                  WHERE h.vehicle_id = v.id AND h.is_active
                    AND tstzrange(h.start_at, h.end_at) && tstzrange(:s, :e_buf))
  AND giay_to_con_han_den(:e)  -- C6 cho lượt thuê này
ORDER BY v.id
LIMIT 1
FOR UPDATE OF v SKIP LOCKED;
```

Sau đó gán `rental_order.vehicle_id` rồi `INSERT` hold (trigger `trg_hold_vehicle_match` của nhóm đòi xe của hold bằng xe của đơn). Nếu `INSERT` vẫn vi phạm exclusion (`23P01`, chỉ xảy ra nếu có đường ghi khác chưa đi qua hàng đợi, ví dụ lệnh bảo dưỡng của ROM), giao dịch hủy và yêu cầu nhận `REJECTED` với `SCHEDULE_CONFLICT`; với lệnh đồng bộ (đổi xe, lập lệnh bảo dưỡng) trả HTTP 409 `SCHEDULE_CONFLICT` `[API]`.

"Xe khả dụng cho tương lai" dựa vào lịch, không dựa vào trạng thái hiện tại `[REPORT]` BR-S01; vì vậy chỉ loại xe `OUT_OF_SERVICE`, `RETIRED`, không loại `IN_USE`.

### 4.3. Vòng đời hold

| Sự kiện | Thao tác trên hold | Nguồn |
|---|---|---|
| R02 (tạo đơn, rủi ro dưới ngưỡng) | Chèn hold; đơn web có `hold_expires_at = now + P` | BR-S36 |
| R01 (vượt ngưỡng) | Không chèn hold | BR-S26, `[REPORT]` "lịch chưa được giữ" |
| R03 (ROM duyệt) | Qua hàng đợi, chèn hold; chọn lại xe | BR-S35 |
| D02 (cọc HELD) | Xóa `hold_expires_at` (hold trở thành vững) | BR-S36 |
| R05 hết hạn P, R05 hủy, R06 không đến, R04 | `is_active = false` | `[REPORT]` |
| R08 gia hạn | Qua hàng đợi; chèn `rental_extension`, nối `end_at` của hold tới giờ trả mới + đệm; exclusion kiểm lại. Ai nối hold (ứng dụng hay `trg_rental_extension_after`) chờ ERD-19 | BR-S02 |
| Đổi xe (V03 xe cũ) | Hủy hold cũ, chèn hold xe mới trong một giao dịch | `[API]` `vehicle-swap` |
| R10, R11 nhận lại | Thu hẹp `end_at = actual_return_at + đệm` (giải phóng lịch sớm) | `[PROPOSED]`, cần xác nhận Q-03 |
| Lệnh bảo dưỡng | Hold nguồn `maintenance_order_id`, từ lúc mở lệnh tới hạn dự kiến | `[REPORT]` |

### 4.4. Truy vấn khả dụng

`GET /availability` đếm theo mẫu xe các xe thỏa điều kiện ở 4.2 (không `FOR UPDATE`). Chỉ mục GiST của exclusion constraint phục vụ luôn truy vấn này `[REPORT]`. Kết quả chỉ để hiển thị; quyết định cuối nằm ở bộ xử lý.

### 4.5. Kiểm chứng

Bắt buộc có test tích hợp trên PostgreSQL thật (Testcontainers): 50 yêu cầu song song cho mẫu chỉ còn một xe, đúng một `SUCCEEDED`; gia hạn chồng đơn kế tiếp bị từ chối; lệnh bảo dưỡng chồng lịch nhận 409; hủy rồi đặt lại cùng khoảng thành công. Đây là PT-1 `[REPORT]`.

## 5. Chỉ mục

| Chỉ mục | Truy vấn phục vụ |
|---|---|
| GiST của `hold_no_overlap` | Khả dụng, xung đột lịch |
| `(branch_id, status)` trên `rental_order` (cả `pickup_branch_id`, `return_branch_id`), `inspection`, `incident`, `shift` | Việc hôm nay, danh sách theo chi nhánh |
| `(customer_id, created_at desc)` trên `rental_order` | Đơn của tôi |
| `(entity_type, entity_id, occurred_at)` trên `audit_event` | Dòng thời gian `[REPORT]` |
| `(recipient_account_id, read_at, sent_at desc)` trên `notification` | Thông báo, số chưa đọc |
| `(status, hold_expires_at)` có điều kiện `status = 'CONFIRMED'` | Tác vụ hết hạn giữ chỗ |
| `(status, return_at)` có điều kiện `status = 'IN_PROGRESS'` | Tác vụ quá hạn |
| `pg_trgm` trên tên khách, biển số (tùy chọn) | Tìm `q` ở `GET /rental-orders` |

Mục tiêu NFR-08: P95 ≤ 2 s với 100 xe và 10 người dùng đồng thời; đo ở Phase 8.

## 6. Dữ liệu nhạy cảm và thời hạn lưu

| Dữ liệu | Cách lưu | Truy cập | Xóa |
|---|---|---|---|
| Ảnh CCCD, GPLX | Bucket riêng, mã hóa phía máy chủ | NVVH chi nhánh của đơn, ROM, khi xử lý đơn hoặc sự cố hoặc khiếu nại liên quan; mỗi lượt cấp URL ghi lưu vết | `settled_at` + thời hạn lưu (mặc định 3 năm), trừ khi còn khiếu nại chưa giải quyết thuộc các đơn liên kết (BR-P13, ERD-04, view `v_identity_document_retention`) |
| Số giấy tờ | `doc_number_enc` mã hóa ở ứng dụng (AES-256-GCM) | Như trên | Cùng ảnh |
| Mật khẩu | Argon2id | — | — |
| Refresh token, token đặt lại mật khẩu | Chỉ lưu băm SHA-256 | — | Hết hạn thì dọn |
| Khóa bí mật tích hợp | Mã hóa ở ứng dụng | Không bao giờ trả về API | — |

Dịch vụ `ml` dùng vai trò `ml_reader` chỉ có quyền `SELECT` trên các view đã ẩn định danh khách `[REPORT]`.

## 7. Migration và dữ liệu mẫu

- Prisma Migrate cho bảng, cột, khóa; SQL thuần trong cùng migration cho exclusion constraint, chỉ mục có điều kiện, trigger, `GRANT` `[REPORT]`. Gốc là `schema.prisma` và `02_integrity_constraints.sql` của nhóm (migration `--create-only` rồi chép SQL vào, như ghi chú đầu tệp của nhóm); sửa đổi sau khi nhóm trả lời các xung đột (10 mục 7) áp trực tiếp vào bản gốc, không tách migration trung gian.
- Không chạy `migrate reset` hay migration hủy dữ liệu tự động ở môi trường nào ngoài `test`.
- Chưa có dữ liệu thật, nên khi ERD đổi trước Phase 1 thì sửa migration gốc thay vì thêm migration trung gian (xem [10](10-erd-discrepancy-register.md#5-quy-trình-đối-chiếu-khi-erd-mới-được-chốt)).
- Seed tách `dev` (tài khoản mẫu theo quy ước tên ở CLAUDE.md), `test` (dữ liệu tối thiểu cho từng kịch bản). Không có seed tài khoản mẫu ở production; tài khoản IT Admin đầu tiên tạo bằng lệnh CLI một lần.
- Sao lưu: `pg_dump` hằng ngày và WAL archiving nếu cần RPO thấp hơn; thử khôi phục ở Phase 8.
