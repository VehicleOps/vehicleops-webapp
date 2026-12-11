# 10. Sổ đăng ký lệch ERD

Trạng thái: DRAFT. ERD đang được nhóm rà soát; mọi lược đồ đề xuất dưới đây phụ thuộc quyết định của nhóm. Không sửa ERD, báo cáo, draw.io, front-end hay mock trong giai đoạn lập kế hoạch.

Trạng thái mục: CONFIRMED (đã có quyết định rõ), PROVISIONAL (giả định tạm để lập kế hoạch), OPEN (chưa quyết định), BLOCKED (hạng mục cụ thể không làm được nếu chưa quyết định), RESOLVED (đã xử lý và đồng bộ tài liệu).

Nguồn ERD: `DACN/vehicleops_chen_erd.drawio.xml` (15 trang, trích văn bản ngày 11/12/2026), `11_phuluc.tex` (lược đồ quan hệ, ràng buộc bổ sung), Mục Thiết kế cơ sở dữ liệu của Chương 5.

## 1. Các mục do nhóm phát hiện

### ERD-01. Phân biệt Giám đốc và ROM

| Trường | Nội dung |
|---|---|
| Mô tả | ERD gọi vai trò soạn và công bố chính sách là ROM (ghi chú nhóm ghi "Giám đốc (ROM)"); báo cáo tách Giám đốc và ROM |
| Tham chiếu | ERD trang "1. Phân quyền & khách hàng", ghi chú ràng buộc 5: "Chỉ StaffAccount có RoleAssignment còn hiệu lực với Role ROM mới được làm author_staff_id hoặc chuyển status sang 'published'". Báo cáo: BR-P10, BR-S38, `tab:rbac`, CLAUDE.md 2.1 |
| Thiết kế hiện tại | Quyền soạn và công bố PolicyVersion gắn với Role ROM |
| Yêu cầu nghiệp vụ | Chỉ Giám đốc đổi tham số chính sách, tham số AI, văn bản điều khoản (BR-P10); Giám đốc và ROM là hai vai trò, được kiêm (BR-S38) |
| Mâu thuẫn | Ràng buộc của ERD cho ROM làm việc của Giám đốc |
| Phương án | (a) Sửa ghi chú ERD thành Role Giám đốc; (b) giữ ERD |
| Phương án tạm | Thiết kế theo báo cáo: hai vai trò `GIAM_DOC`, `ROM` (khớp `frontend/packages/domain/src/roles.ts`), quyền ghi `policy_version`, `policy_parameter` chỉ cho `GIAM_DOC`; vai trò cấp hệ thống không gắn chi nhánh |
| Khuyến nghị | (a) |
| Lý do | Báo cáo, front-end, mock và Figma đều đã tách; chỉ ghi chú ERD còn cũ |
| Module | `identity`, `policy`, nền `access` |
| Bảng, ràng buộc | `role` (dữ liệu), `role_assignment`, `policy_version.author_staff_id`, `policy_parameter.changed_by_staff_id` (kiểm ở ứng dụng, không trigger) |
| API, DTO | `/policy-parameters/{key}` PUT, `/terms-versions*` ghi; `GET /me` (`roles`) |
| Front-end | Không đổi |
| Test | AC-20; T-12 |
| Migration | Không (chưa có dữ liệu) |
| Rủi ro | Thấp |
| Cần xác nhận | Nhóm sửa ghi chú trên file draw.io |
| Trạng thái | Đã chốt: (a) |

### ERD-02. Thiếu mã nhân viên trong StaffAccount

| Trường | Nội dung |
|---|---|
| Mô tả | FR-18 yêu cầu mỗi tài khoản nội bộ có mã nhân viên; ERD và lược đồ quan hệ không có thuộc tính này |
| Tham chiếu | FR-18 (`04_hethongdexuat.tex`, Nhóm 8); `11_phuluc.tex` dòng `staff_account (account_id, home_branch_id)`; C-52 (mã do máy chủ cấp, dạng `NV-` + 4 chữ số); AC-19 |
| Thiết kế hiện tại | `staff_account(account_id, home_branch_id)` |
| Yêu cầu | Hiển thị và tìm theo mã nhân viên ở HT-01; mã do máy chủ cấp |
| Mâu thuẫn | Thiếu cột |
| Phương án | (a) Cột `employee_code text not null unique` trên `staff_account`, sinh từ sequence, bất biến; (b) dùng mã làm khóa chính của tài khoản |
| Phương án tạm | (a). Không dùng mã nhân viên làm khóa chính; tách khỏi định danh tài khoản (`account.id`) dù D-03 chọn mã công khai |
| Khuyến nghị | (a) |
| Lý do | Mã nhân viên là thuộc tính nghiệp vụ có thể đổi định dạng; khóa chính không được đổi. Front-end coi `account.id` là chuỗi không mang nghĩa và hiển thị `staffCode` |
| Module | `identity` |
| Bảng, ràng buộc | `staff_account.employee_code` UNIQUE NOT NULL; sequence `employee_code_seq` |
| API, DTO | `staffCode` ở `/accounts*`, `/branches` (`managers[].staffCode`), `/assignable-users`; `POST /accounts` bỏ qua `staffCode` client gửi |
| Front-end | Không đổi |
| Test | Tạo nhiều tài khoản song song không trùng mã |
| Migration | Không |
| Rủi ro | Thấp |
| Cần xác nhận | Nhóm thêm thuộc tính trên file draw.io |
| Trạng thái | Đã chốt: (a); định dạng `NV-` + 4 chữ số, do máy chủ cấp, không sửa sau khi cấp |

### ERD-03. Dự báo nhu cầu theo mẫu xe và loại xe

| Trường | Nội dung |
|---|---|
| Mô tả | FR-17 yêu cầu dự báo theo mẫu xe, loại xe và ngày; ERD chỉ lưu theo loại xe |
| Tham chiếu | FR-17; NFR-13 (đánh giá "dự báo nhu cầu theo loại xe"); BR-S25 (gợi ý mẫu xe, loại xe); ERD trang 7: "DemandForecast là duy nhất theo (Branch, vehicle_type, forecast_date, model_version)"; mock `GET /demand-forecasts?branchId&days` trả theo chi nhánh và ngày (19.18) |
| Thiết kế hiện tại | `demand_forecast(id, branch_id, vehicle_type, forecast_date, predicted_demand, model_version, created_at)` |
| Yêu cầu | Gợi ý mẫu xe cho khách (cần mức mẫu xe); lịch phân bổ của ROM theo ngày (mức chi nhánh hoặc loại xe); đánh giá theo loại xe |
| Mâu thuẫn | Không lưu được dự báo mức mẫu xe |
| Phương án | (a) Một bảng, thêm `vehicle_model_id` cho phép rỗng: rỗng là dự báo mức loại xe, có giá trị là mức mẫu xe; (b) chỉ lưu mức mẫu xe, cộng lên loại xe khi đọc; (c) hai bảng riêng cho hai mức |
| Phương án tạm | Chưa tạo bảng; WI-35 BLOCKED. API `GET /demand-forecasts` giữ dạng hiện có (theo chi nhánh, ngày) |
| Khuyến nghị | (a), với chỉ mục duy nhất trên (`branch_id`, `forecast_date`, `vehicle_type`, `coalesce(vehicle_model_id, '')`, `model_version`) và khóa ngoại tổ hợp (`vehicle_model_id`, `vehicle_type`) → `vehicle_model(id, vehicle_type)` để mẫu xe đúng loại |
| Lý do | Hai mức được dự báo độc lập (mô hình Croston, Poisson của báo cáo chạy theo chuỗi riêng), không mặc định tổng mức mẫu xe bằng mức loại xe; (b) làm mất dự báo độc lập mức loại xe mà NFR-13 đánh giá; (c) trùng cấu trúc |
| Module | `ai`, dịch vụ `ml`, `reporting` |
| Bảng, ràng buộc | `demand_forecast` |
| API, DTO | `POST /internal/ml/demand-forecasts` (thân thêm `vehicleModelId` tùy chọn); `GET /demand-forecasts` (giữ dạng cũ, có thể thêm `vehicleType`, `vehicleModelId` lọc); `/availability.suggestions` |
| Front-end | Không đổi nếu giữ dạng mặc định |
| Test | Ràng buộc mẫu xe đúng loại; duy nhất theo khóa |
| Migration | Không |
| Rủi ro | Trung bình: phạm vi dịch vụ `ml` tăng |
| Cần xác nhận | Có cần dự báo mức mẫu xe thật hay gợi ý mẫu xe chỉ dựa vào mức loại xe và lịch trống |
| Trạng thái | OPEN, BLOCKED cho WI-35 |

### ERD-04. Mốc tính thời hạn xóa ảnh giấy tờ

| Trường | Nội dung |
|---|---|
| Mô tả | BR-P13 tính 03 năm kể từ khi đơn chuyển SETTLED; ERD tính theo ngày chụp hoặc ngày kết thúc đơn |
| Tham chiếu | BR-P13; R13 ("bắt đầu tính thời hạn lưu ảnh giấy tờ"); NFR-03; ERD trang 1: `delete_after` là thuộc tính dẫn xuất của IdentityDocument; `rental_order.settled_at` ở lược đồ quan hệ |
| Thiết kế hiện tại | `identity_document.captured_at`, `delete_after` dẫn xuất (công thức theo ngày chụp hoặc ngày kết thúc theo ghi nhận của nhóm) |
| Yêu cầu | Lưu tối đa thời hạn tham số (1–3 năm, mặc định 3) kể từ SETTLED; nếu có khiếu nại hoặc tranh chấp thì giữ tới khi giải quyết xong; hết hạn tự xóa |
| Mâu thuẫn | Mốc tính khác; ảnh dùng cho nhiều đơn (bảng `rental_order_document` M:N) nên mốc phải là đơn SETTLED muộn nhất |
| Phương án | (a) Tính khi truy vấn: ảnh đủ điều kiện xóa khi mọi đơn liên kết đã SETTLED, `max(settled_at) + thời hạn` đã qua, và không đơn nào có sự cố DISPUTED hoặc khiếu nại chưa đóng; (b) lưu `purge_after` và cập nhật mỗi lần một đơn liên kết SETTLED |
| Phương án tạm | (a); tham số "Thời hạn lưu ảnh giấy tờ" đọc tức thời |
| Khuyến nghị | (a) |
| Lý do | Không có hai nguồn sự thật (đúng nguyên tắc thuộc tính dẫn xuất của báo cáo); đơn chưa tất toán, tất toán muộn hoặc có tranh chấp tự động được giữ |
| Module | `identity`, `files`, tác vụ định thời |
| Bảng, ràng buộc | `identity_document`, `rental_order_document`, `stored_file`; chỉ mục `rental_order(status, settled_at)` |
| API, DTO | Không |
| Front-end | Không |
| Test | Đơn chưa SETTLED không xóa; đơn có khiếu nại mở không xóa; hai đơn dùng chung ảnh lấy mốc muộn nhất; xóa xong vẫn còn `audit_event` |
| Migration | Không |
| Rủi ro | Trung bình (pháp lý) |
| Cần xác nhận | Định nghĩa "khiếu nại hoặc tranh chấp" gồm những trạng thái nào (đề xuất: incident DISPUTED, complaint chưa có `decided_at`) |
| Trạng thái | PROVISIONAL |

### ERD-05. Price Snapshot khi gia hạn

| Trường | Nội dung |
|---|---|
| Mô tả | ERD: mỗi đơn đúng một Price Snapshot, giá gia hạn nằm ở `RentalExtension.extension_amount`; FR-32, UC-08, UC-11, TC-ORD-009 yêu cầu lưu Price Snapshot cho phần gia hạn |
| Tham chiếu | FR-32 ("lưu Price Snapshot mà không ghi đè lịch sử giá đã chốt"); TC-ORD-009 ("có Price Snapshot mới cho phần gia hạn, Price Snapshot ban đầu không đổi"); Mục Thiết kế CSDL Chương 5 ("giá của mỗi lần gia hạn được chốt riêng trong RentalExtension"); ERD trang 3 ràng buộc 3 (`price_snapshot.rental_order_id` UNIQUE) và ràng buộc 6 của trang 6 (khoản phí gia hạn = `extension_amount`) |
| Thiết kế hiện tại | Phương án A bên dưới |
| Mâu thuẫn | Yêu cầu và test case nói "Price Snapshot mới"; ERD chỉ lưu một số tiền |

So sánh:

| Tiêu chí | A. Giữ ERD: snapshot ban đầu + `extension_amount` | B. Mỗi lần gia hạn có Price Snapshot riêng |
|---|---|---|
| FR-32, TC-ORD-009 | Đạt về số tiền; không đạt nguyên văn "Price Snapshot mới" | Đạt |
| Bất biến giá đã áp dụng | Đạt nếu `rental_extension` không sửa | Đạt |
| Giải thích số tiền | Thiếu đơn giá, bảng giá, tham số dùng cho lần gia hạn (trừ khi thêm cột, khi đó thành B trá hình) | Đủ: bảng giá, đơn giá, tham số |
| Nhiều lần gia hạn | Mỗi lần một dòng | Mỗi lần một dòng và một snapshot |
| Bảng giá đổi giữa hai lần | Không biết đơn giá cũ | Biết |
| Gia hạn bị từ chối | Không tạo dòng (gia hạn chỉ ghi khi R08 thành công trong giao dịch giữ lịch) | Như A |
| Thanh toán, hoàn, quyết toán | `order_charge` loại gia hạn = `extension_amount` | `order_charge` = `price_snapshot.rental_amount` của lần gia hạn |
| Ràng buộc CSDL | Đơn giản | Cần: một snapshot ban đầu mỗi đơn, một snapshot mỗi lần gia hạn |
| Độ phức tạp truy vấn | Thấp | Thấp: lọc theo `extension_id` |
| API, front-end | Không đổi | Không đổi (giá gia hạn trả trong `reservation-requests` và `timeline` như hiện tại) |
| Chi phí đổi sau này | Cao nếu cần giải trình giá cũ khi đã có dữ liệu | Thấp |

| Trường | Nội dung |
|---|---|
| Khuyến nghị | B, hiện thực không dùng tham chiếu đa hình: `price_snapshot` thêm `kind` (`INITIAL`, `EXTENSION`) và `extension_id` cho phép rỗng tham chiếu `rental_extension`; bỏ UNIQUE trên `rental_order_id`; chỉ mục duy nhất có điều kiện `(rental_order_id) WHERE kind = 'INITIAL'`; UNIQUE (`extension_id`); `CHECK ((kind = 'INITIAL') = (extension_id IS NULL))`. `rental_extension.extension_amount` bỏ hoặc giữ làm cột dẫn xuất không lưu |
| Lý do | Khớp yêu cầu và test case; giải trình được giá khi tranh chấp; chi phí thêm nhỏ |
| Phương án tạm | Hiện thực lịch và hàng đợi của gia hạn (WI-16); chưa viết phần lưu giá (WI-17 BLOCKED). Hàm tính giá gia hạn là hàm thuần trả cấu trúc đủ cho cả hai phương án |
| Module | `rental`, `finance` |
| Bảng | `price_snapshot`, `rental_extension`, `order_charge` |
| API | `POST /rental-orders/{id}/extend`, `GET /reservation-requests/{id}`, `/rental-orders/quote` (báo giá gia hạn) |
| Front-end | Không |
| Test | T-27; TC-ORD-009, 018, 019, 030 |
| Migration | Không (chưa có dữ liệu) |
| Rủi ro | Trung bình |
| Cần xác nhận | Nhóm chọn A hoặc B và cập nhật Chương 5 hoặc FR-32, TC-ORD-009 cho thống nhất |
| Trạng thái | OPEN, BLOCKED cho WI-17 |

## 2. Các mục phát hiện thêm khi khảo sát

| ID | Mô tả | Tham chiếu | Phương án tạm | Khuyến nghị | Ảnh hưởng | Trạng thái |
|---|---|---|---|---|---|---|
| ERD-06 | Trạng thái `policy_version` trong ERD là `draft`, `published`, `archived`; API có Nháp, Chờ hiệu lực, Hiện hành, Cũ | ERD trang 1 ràng buộc 4; 19.24 | Lưu `draft`, `published`; Chờ hiệu lực, Hiện hành, Cũ suy ra từ `effective_from` và phiên bản kế tiếp; `archived` không dùng | Ghi rõ trong ERD là trạng thái hiển thị dẫn xuất | `policy`; `/terms-versions*` | PROVISIONAL |
| ERD-07 | ERD ghi C1–C6 của `readiness_check` "do NVVH nhập"; quyết định 19.11 cho máy chủ tính C2, C4, C5, C6 | ERD trang 4 ràng buộc 6; 19.11 | Giữ sáu cột, ghi giá trị máy chủ tính cho C2, C4, C5, C6 và chi tiết vào `detail` jsonb | Sửa chú thích ERD | `inspection`; `/readiness-checks` | PROVISIONAL |
| ERD-08 | Phụ lục: "mỗi chi nhánh đang hoạt động có đúng một người quản lý"; C-54: một chi nhánh có thể có nhiều ROM (`managers[]`); FR-18: "mỗi chi nhánh có ROM phụ trách" | `tab:rangbuoc-csdl`; C-54 | Không ràng buộc "đúng một"; quản lý là `role_assignment` ROM gắn chi nhánh | Ít nhất một ROM còn hiệu lực cho mỗi chi nhánh `ACTIVE`; kiểm ở tầng ứng dụng khi mở hoạt động chi nhánh và khi gán lại vai trò (422 `BRANCH_WITHOUT_MANAGER`); chi nhánh mới tạo ở `INACTIVE` | `identity`; `/branches` | Đã chốt |
| ERD-09 | `risk_score.score` CHECK 0–100; θ và API dùng 0–1 | ERD trang 7 ràng buộc 1; `tab:thamso`; mock (0,45) | Lưu 0–1 `numeric(5,4)` | Sửa ERD | `ai`, `rental` | PROVISIONAL |
| ERD-10 | Phân công là ba bảng liên kết khóa ghép (incident, maintenance, handover), "không phân công lại sau khi đã gỡ"; API `/assignments` có `id` riêng và `POST /assignments/{id}/complete` | ERD trang 5 ràng buộc 3; Phụ lục API | Một bảng `assignment(id, kind, target_id, staff_id, status, assigned_at, completed_at)` | Nhóm duyệt; nếu giữ ba bảng thì API trả `id` ghép | `identity`, `incident`, `maintenance`, `shift`; WI-29 | OPEN |
| ERD-11 | Tệp lưu bằng `object_key` rải ở nhiều bảng; API dùng `fileId` thống nhất, có vòng đời tải lên và dọn mồ côi | Lược đồ quan hệ; `/uploads`, `/files/{id}` | Bảng `stored_file`; các bảng nghiệp vụ tham chiếu `file_id` | ADR-08 | `files` và mọi module có ảnh | PROVISIONAL |
| ERD-12 | ERD có `inspection_type` `PICKUP`, `RETURN`; API và mock dùng `HANDOVER`, `RETURN` | ERD trang 4 ràng buộc 1; mock | Lưu giá trị API (`HANDOVER`, `RETURN`) | Sửa ERD cho khớp API | `inspection` | PROVISIONAL |
| ERD-13 | `consent_record` không có mục đích; API có bốn mục đích (`SERVICE_PROCESSING`, `IDENTITY_DOCUMENTS`, `MARKETING`, `AI_PERSONALIZATION`) | Lược đồ quan hệ; mock README | Thêm cột `purpose` | Sửa ERD; FR-28 yêu cầu "mục đích" trong bằng chứng | `identity` | PROVISIONAL |
| ERD-14 | Thực thể phát sinh từ quyết định sau ERD chưa có trong ERD: danh sách vệ sinh, nhắc nợ, hẹn ngày bảo dưỡng, cấu hình dịch vụ ngoài, yêu cầu giữ lịch | 19.9, 19.16; Phụ lục API | Thêm `cleaning_checklist`, `deposit_reminder`, cột hẹn ngày trên `vehicle`, `integration_setting`, `reservation_request` | Bổ sung ERD | Nhiều module | PROVISIONAL |

Các điểm chỉ là ánh xạ tên, không phải mâu thuẫn: `payment.purpose` ở ERD (`DEPOSIT`, `DEPOSIT_REFUND`, `DEBT_PAYMENT`, `CHARGE_PAYMENT`) so với `purpose` ở API (`DEPOSIT`, `DEBT`); ánh xạ trong DTO.

## 3. Ma trận ảnh hưởng

| ERD | Yêu cầu | Module | API | Test | Hạng mục |
|---|---|---|---|---|---|
| ERD-01 | BR-P10, BR-S38, FR-19 | identity, policy | `/policy-parameters`, `/terms-versions`, `/me` | AC-20, T-12 | WI-08, WI-11, WI-12 |
| ERD-02 | FR-18 | identity | `/accounts`, `/branches`, `/assignable-users` | AC-19 | WI-09 |
| ERD-03 | FR-17, NFR-13, BR-S25 | ai, ml, reporting | `/demand-forecasts`, `/internal/ml/demand-forecasts`, `/availability` | NFR-13 | WI-35 |
| ERD-04 | BR-P13, NFR-03, R13 | identity, files | — | Tác vụ xóa | WI-25 |
| ERD-05 | FR-32, BR-S15, UC-08, UC-11 | rental, finance | `/extend`, `/reservation-requests`, `/quote` | TC-ORD-009, T-27 | WI-17 |
| ERD-06 | UC-31, FR-24, FR-28 | policy | `/terms-versions*` | AC-22 | WI-12 |
| ERD-07 | FR-08, BR-S05 | inspection | `/readiness-checks` | V09, V10 | WI-24 |
| ERD-08 | FR-18 | identity | `/branches` | AC-19 | WI-10 |
| ERD-09 | FR-16, BR-S26 | ai, rental | `/customer-accounts`, đơn | T-04 | WI-14, WI-34 |
| ERD-10 | FR-31 | identity, incident, maintenance, shift | `/assignments*` | AC-17 | WI-29 |
| ERD-11 | NFR-03 | files | `/uploads`, `/files/{id}` | T-22 | WI-22 |
| ERD-12 | FR-07 | inspection | `/inspections*` | — | WI-23 |
| ERD-13 | FR-28, BR-L11 | identity | `/me/consents*` | — | WI-12 |
| ERD-14 | Nhiều | Nhiều | Nhiều | — | Nhiều |

## 4. Thứ tự giải quyết đề xuất

1. ERD-01, ERD-02, ERD-08 (nền phân quyền và tài khoản, cần cho P1, P2).
2. ERD-09, ERD-11, ERD-12, ERD-13, ERD-14 (đổi tên, thêm cột, gần như không tranh luận).
3. ERD-05 (đường găng của gia hạn ở P3; có thể chốt muộn hơn phần đặt xe).
4. ERD-04, ERD-06, ERD-07 (P5).
5. ERD-10 (P6).
6. ERD-03 (P7; phụ thuộc phạm vi dịch vụ `ml`).

## 5. Quy trình đối chiếu khi ERD mới được chốt

1. So ERD mới với bản đã dùng ở đây (trích văn bản `.xml` bằng cùng script, so khác biệt thực thể, thuộc tính, quan hệ, bản số, ràng buộc).
2. Đối chiếu với báo cáo và lịch sử thống nhất mới nhất.
3. Cập nhật trạng thái từng mục ở tài liệu này; thêm mục mới nếu phát sinh.
4. Phân tích ảnh hưởng tới API, front-end, CSDL, quy tắc, test theo ma trận mục 3.
5. Chỉ sửa các tài liệu kế hoạch bị ảnh hưởng (03, 05, 08 và mục liên quan), không viết lại toàn bộ.
6. Xác nhận lại các hạng mục CONDITIONAL, BLOCKED ở [08](08-ke-hoach-trien-khai.md).
7. Sau khi được duyệt mới sửa `schema.prisma` và migration. Chưa có dữ liệu thật thì sửa migration gốc, không thêm migration trung gian. Khi đã có dữ liệu cần giữ: lập kế hoạch migration, backfill, kiểm tra sau khi chạy và cách khôi phục.
