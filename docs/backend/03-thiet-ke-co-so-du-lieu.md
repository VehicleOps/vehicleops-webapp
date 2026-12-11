# 03. Thiết kế cơ sở dữ liệu

Trạng thái: **DRAFT**. ERD chưa được cả nhóm thống nhất; các điểm phụ thuộc ERD ghi mã `ERD-xx` (xem [10-erd-discrepancy-register.md](10-erd-discrepancy-register.md)). Không viết migration trước khi các mục liên quan được duyệt.

Cơ sở: `[REPORT]` Mục Thiết kế cơ sở dữ liệu (48 thực thể, 59 bảng), Phụ lục `tab:luocdo-quanhe`, `tab:rangbuoc-csdl`. Tài liệu này chỉ ghi phần bổ sung, phần đổi và phần cần quyết định; không chép lại 59 bảng.

## 1. Quy ước

| Hạng mục | Quy ước | Nguồn |
|---|---|---|
| Tên | `snake_case` ở CSDL, `camelCase` ở API; ánh xạ trong Prisma (`@map`) | `[REPORT]`, `[API]` |
| Khóa chính | Mã nghiệp vụ `text` (D-03) | `[DECISION]` đã chốt |
| Thời điểm | `timestamptz`; ngày nghiệp vụ tính theo `Asia/Ho_Chi_Minh` | `[REPORT]` |
| Tiền | `bigint`, đơn vị đồng; không số thực | `[REPORT]` |
| Tỷ lệ rủi ro | `numeric(5,4)` trong khoảng 0 đến 1, khớp θ (0,10–0,90) và API (0,45) | `[PROPOSED]`, ERD-09 |
| Phần trăm chính sách | `numeric(5,2)` | `[PROPOSED]` |
| Trạng thái FSM | `text` + `CHECK` trong tập trạng thái; đổi chỉ qua lệnh | `[REPORT]` |
| Phiên bản | `version integer not null default 0` ở 7 bảng FSM và các bảng có ETag ở API: `account`, `branch`, `vehicle_model`, `price_list`, `policy_parameter` (theo khóa), `policy_version`, `integration_setting` | `[REPORT]` + `[SOURCE]` mock |
| JSONB | Chỉ cho dữ liệu đổi theo phiên bản mô hình hoặc nhóm biên bản: `ai_proposal.input_snapshot/output`, `price_snapshot.policy_values`, `inspection_item` theo nhóm | `[REPORT]` |
| Không thêm mặc định | Không tự thêm `deleted_at`, `updated_by`, `metadata` vào mọi bảng; chỉ thêm khi có mục đích | Nguyên tắc |

### D-03. Định danh công khai

| Phương án | Mô tả | Ưu | Nhược |
|---|---|---|---|
| A. Khóa chính `text` là mã công khai | `rental_order.id = 'DT-000123'` sinh từ sequence riêng mỗi bảng; thực thể do thiết bị tạo (biên bản) dùng UUID thiết bị gửi | Không đổi front-end (42 tệp hiển thị `id`); không cần lớp dịch mã; nhật ký đọc được | Lệch với "khóa chính UUID" của báo cáo; mã đoán được (phải dựa vào phân quyền, vốn bắt buộc) |
| B. UUID nội bộ + cột `code` duy nhất, API trả `id = code` | Hai định danh | Giữ UUID | Mọi khóa ngoại trong thân yêu cầu phải dịch mã sang UUID; dễ sai, nhiều mã thừa |
| C. UUID ở cả CSDL và API, thêm `code` | Đúng báo cáo | Chuẩn | Sửa 42 tệp front-end và mọi test có mã cố định |

Đã chốt: **A**. Mã bất biến, không tái sử dụng, sinh từ sequence riêng của từng bảng; biên bản kiểm tra dùng UUID do thiết bị sinh; thực thể không hiển thị cho người (ví dụ `idempotency_record`, `domain_event`) dùng UUID hoặc `bigserial`. Vì mã đoán được, mọi truy cập theo `id` đều qua kiểm tra quyền. Sự cố ghi nhận ngoại tuyến chưa có mã cho tới khi đồng bộ; thiết bị nhận diện bản ghi chờ bằng `Idempotency-Key` và nhận mã `SC-` trong phản hồi.

## 2. Bảng theo nhóm

Danh sách gốc ở Phụ lục báo cáo. Cột "Thay đổi" ghi phần khác báo cáo.

| Nhóm | Bảng theo báo cáo | Thay đổi đề xuất | Trạng thái |
|---|---|---|---|
| Phân quyền, khách hàng | account, staff_account, customer_account, branch, role, permission, role_permission, role_assignment, policy, policy_version, consent_record, identity_document, rental_order_document | `staff_account.employee_code` (ERD-02); `account.version`, `last_login_at`, `failed_login_count`, `locked_until`; `identity_document.purge_after` không lưu (tính từ `rental_order.settled_at`, ERD-04); `consent_record.purpose` (bốn mục đích ở API) | CONDITIONAL |
| Phương tiện, bảng giá | vehicle_model, vehicle, vehicle_document, price_list, deposit_rate | `vehicle.version`, `maintenance_deferred_until`, `maintenance_deferral_reason`; `vehicle_model.vehicle_type` theo tập mã 12.3a (`XE_MAY`, `XE_MAY_DIEN`, `O_TO`, `O_TO_DIEN`) | READY |
| Đơn thuê | rental_order, vehicle_schedule_hold, renter_verification, renter_verification_document, price_snapshot, rental_contract, rental_extension, service_review | `rental_order.version`, `risk_score_id`, `handover_inspection_id` và `return_inspection_id` không lưu (truy vấn, C-60); Price Snapshot cho gia hạn theo ERD-05 | BLOCKED phần gia hạn; còn lại READY |
| Kiểm tra, sẵn sàng | accessory_type, accessory_type_model, inspection, inspection_item, inspection_photo, inspection_discrepancy, discrepancy_evidence, readiness_check | `inspection.version`, `signature_file_id`, `customer_objection`, `escalated_at`; `readiness_check` lưu kết quả máy chủ tính cho C2, C4, C5, C6 (ERD-07); bảng `cleaning_checklist` (bốn mục của TN-14) | CONDITIONAL |
| Sự cố, bảo dưỡng | incident, traffic_violation, incident_evidence, incident_assignment, ai_proposal, complaint, maintenance_order, maintenance_work_item, maintenance_assignment, garage_handover, garage_handover_photo | `ai_proposal` lưu hai tầng `baseline`, `ai` (19.14); `maintenance_order.rom_decision`, `actual_cost`, `odo_at_completion` | READY |
| Tài chính, ca | deposit, order_charge, shift, cash_float, payment, shift_handover, handover_assignee, handover_discrepancy | `deposit.version`; bảng `deposit_reminder` (19.16); `payment.gateway_payload` jsonb (bằng chứng IPN đã lọc), `payment.expires_at`; `shift_handover.cash_in_drawer`, `version`; `handover_discrepancy.counted_value`, ảnh | READY |
| AI, thông báo, cấu hình, lưu vết | risk_score, risk_score_factor, notification, policy_parameter, audit_event, demand_forecast | `demand_forecast` theo mẫu xe và loại xe (ERD-03); `audit_event` thêm `request_id` | CONDITIONAL |

### 2.1. Bảng kỹ thuật và bảng bổ sung

| Bảng | Mục đích | Nguồn |
|---|---|---|
| `reservation_request` | Theo dõi yêu cầu giữ lịch bất đồng bộ (`QUEUED`, `PROCESSING`, `SUCCEEDED`, `REJECTED`), loại (`CREATE`, `APPROVE`, `EXTEND`), người tạo, thân yêu cầu, kết quả | `[API]` `GET /reservation-requests/{id}` |
| `idempotency_record` | Khóa, phạm vi, dấu vân tay, trạng thái, phản hồi đã lưu | `[REPORT]` "bảng lưu khóa idempotency" |
| `refresh_session` | Phiên refresh: `id`, `account_id`, `family_id`, `token_hash`, `aud`, `active_role`, `expires_at`, `revoked_at`, `replaced_by` | `[PROPOSED]` |
| `password_reset_token` | Băm token, hạn, đã dùng | `[PROPOSED]` |
| `stored_file` | Tệp tải lên: `id`, `purpose`, `owner_account_id`, `bucket`, `object_key`, `content_type`, `size_bytes`, `status` (`PENDING_UPLOAD`, `UPLOADED`, `ATTACHED`, `DELETED`), `attached_to_type/id`, `created_at`, `delete_after` | `[PROPOSED]`; ERD chỉ có `object_key` rải ở từng bảng |
| `domain_event` | Nguồn SSE và `Last-Event-ID`, giữ 7 ngày | `[PROPOSED]` |
| `integration_setting` | Cấu hình VNPay, email, LLM; khóa bí mật mã hóa | `[API]` HT-07 đến HT-09 |
| `cleaning_checklist` | Bốn mục vệ sinh theo xe và lượt | `[API]` `PUT /vehicles/{id}/cleaning-checklist` |
| `deposit_reminder` | Nhắc nợ (`at`, `by`, `note`), `review_after` | `[API]` 19.16 |
| Lược đồ `pgboss` | Hàng đợi | `[REPORT]` |

Phân công (`/assignments`): báo cáo ánh xạ thành ba bảng liên kết (incident_assignment, maintenance_assignment, handover_assignee). API cần một danh sách thống nhất có `id` riêng (`POST /assignments/{id}/complete`). Đề xuất: một bảng `assignment (id, kind, target_id, staff_id, status, assigned_at, completed_at)` thay ba bảng liên kết. Thay đổi so với ERD: xem ERD-10.

## 3. Ràng buộc quan trọng (phác thảo)

```sql
-- Phác thảo minh họa; tên và kiểu chốt khi ERD được duyệt.
CREATE EXTENSION IF NOT EXISTS btree_gist;

ALTER TABLE vehicle_schedule_hold
  ADD CONSTRAINT hold_one_source CHECK (num_nonnulls(rental_order_id, maintenance_order_id) = 1),
  ADD CONSTRAINT hold_period CHECK (end_at > start_at),
  ADD CONSTRAINT hold_no_overlap EXCLUDE USING gist
    (vehicle_id WITH =, tstzrange(start_at, end_at) WITH &&) WHERE (is_active);

-- Mỗi đơn có tối đa một hold còn hiệu lực
CREATE UNIQUE INDEX hold_active_per_order ON vehicle_schedule_hold (rental_order_id) WHERE is_active AND rental_order_id IS NOT NULL;

ALTER TABLE price_list ADD CONSTRAINT price_list_no_overlap EXCLUDE USING gist
  (model_id WITH =, tstzrange(effective_from, effective_to) WITH &&);

CREATE UNIQUE INDEX payment_gateway_ref ON payment (gateway_txn_ref) WHERE gateway_txn_ref IS NOT NULL;
CREATE UNIQUE INDEX role_assignment_active ON role_assignment (staff_id, role_id, coalesce(branch_id, '')) WHERE revoked_at IS NULL;
CREATE UNIQUE INDEX deposit_per_order ON deposit (rental_order_id);

-- Lưu vết append-only (báo cáo, mục Lưu vết)
REVOKE UPDATE, DELETE ON audit_event FROM app_role;
GRANT INSERT, SELECT ON audit_event TO app_role;
CREATE TRIGGER audit_event_immutable BEFORE UPDATE OR DELETE ON audit_event
  FOR EACH ROW EXECUTE FUNCTION reject_change();
```

Ràng buộc liên bảng của Phụ lục (ví dụ "xe được phân bổ thuộc mẫu đã đặt", "ODO nhận lại ≥ ODO bàn giao", "tổng hoàn tác không vượt giao dịch gốc") kiểm ở tầng ứng dụng trong giao dịch có khóa. Chỉ dùng trigger cho bất biến mà vi phạm gây hậu quả khó đảo ngược và có thể bị ghi từ nhiều đường: `audit_event` bất biến, `price_snapshot` không sửa sau khi tạo, `policy_version` đã phát hành không sửa. Lý do: trigger ẩn logic, khó kiểm thử và khó trả mã lỗi nghiệp vụ.

Khóa ngoại tổ hợp `(vehicle_id, model_id) → vehicle(id, model_id)` được dùng cho `rental_order` vì rẻ và bảo đảm xe đúng mẫu ngay ở CSDL `[REPORT]` Phụ lục ERD.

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

Sau đó `INSERT` hold. Nếu `INSERT` vẫn vi phạm exclusion (`23P01`, chỉ xảy ra nếu có đường ghi khác chưa đi qua hàng đợi, ví dụ lệnh bảo dưỡng của ROM), giao dịch hủy và yêu cầu nhận `REJECTED` với `SCHEDULE_CONFLICT`; với lệnh đồng bộ (đổi xe, lập lệnh bảo dưỡng) trả HTTP 409 `SCHEDULE_CONFLICT` `[API]`.

"Xe khả dụng cho tương lai" dựa vào lịch, không dựa vào trạng thái hiện tại `[REPORT]` BR-S01; vì vậy chỉ loại xe `OUT_OF_SERVICE`, `RETIRED`, không loại `IN_USE`.

### 4.3. Vòng đời hold

| Sự kiện | Thao tác trên hold | Nguồn |
|---|---|---|
| R02 (tạo đơn, rủi ro dưới ngưỡng) | Chèn hold; đơn web có `hold_expires_at = now + P` | BR-S36 |
| R01 (vượt ngưỡng) | Không chèn hold | BR-S26, `[REPORT]` "lịch chưa được giữ" |
| R03 (ROM duyệt) | Qua hàng đợi, chèn hold; chọn lại xe | BR-S35 |
| D02 (cọc HELD) | Xóa `hold_expires_at` (hold trở thành vững) | BR-S36 |
| R05 hết hạn P, R05 hủy, R06 không đến, R04 | `is_active = false` | `[REPORT]` |
| R08 gia hạn | Qua hàng đợi, cập nhật `end_at` của hold hiện có; exclusion kiểm lại khi `UPDATE` | BR-S02 |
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
| Ảnh CCCD, GPLX | Bucket riêng, mã hóa phía máy chủ | NVVH chi nhánh của đơn, ROM, khi xử lý đơn hoặc sự cố hoặc khiếu nại liên quan; mỗi lượt cấp URL ghi lưu vết | `settled_at` + thời hạn lưu (mặc định 3 năm), trừ khi có khiếu nại hoặc sự cố chưa đóng (BR-P13, ERD-04) |
| Số giấy tờ | `doc_number_enc` mã hóa ở ứng dụng (AES-256-GCM) | Như trên | Cùng ảnh |
| Mật khẩu | Argon2id | — | — |
| Refresh token, token đặt lại mật khẩu | Chỉ lưu băm SHA-256 | — | Hết hạn thì dọn |
| Khóa bí mật tích hợp | Mã hóa ở ứng dụng | Không bao giờ trả về API | — |

Dịch vụ `ml` dùng vai trò `ml_reader` chỉ có quyền `SELECT` trên các view đã ẩn định danh khách `[REPORT]`.

## 7. Migration và dữ liệu mẫu

- Prisma Migrate cho bảng, cột, khóa; SQL thuần trong cùng migration cho exclusion constraint, chỉ mục có điều kiện, trigger, `GRANT` `[REPORT]`.
- Không chạy `migrate reset` hay migration hủy dữ liệu tự động ở môi trường nào ngoài `test`.
- Chưa có dữ liệu thật, nên khi ERD đổi trước Phase 1 thì sửa migration gốc thay vì thêm migration trung gian (xem [10](10-erd-discrepancy-register.md#5-quy-trình-đối-chiếu-khi-erd-mới-được-chốt)).
- Seed tách `dev` (tài khoản mẫu theo quy ước tên ở CLAUDE.md), `test` (dữ liệu tối thiểu cho từng kịch bản). Không có seed tài khoản mẫu ở production; tài khoản IT Admin đầu tiên tạo bằng lệnh CLI một lần.
- Sao lưu: `pg_dump` hằng ngày và WAL archiving nếu cần RPO thấp hơn; thử khôi phục ở Phase 8.
