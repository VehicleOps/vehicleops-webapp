# 10. Sổ đăng ký lệch ERD

Trạng thái: DRAFT, đã đối chiếu với ERD mới ngày 11/12/2026 (lịch sử ở mục 6). Lược đồ đề xuất dưới đây phụ thuộc quyết định của nhóm. Không sửa ERD, báo cáo, draw.io, `schema.prisma`, SQL ràng buộc, front-end hay mock trong giai đoạn lập kế hoạch.

Trạng thái mục: CONFIRMED (đã có quyết định rõ), PROVISIONAL (giả định tạm để lập kế hoạch), OPEN (chưa quyết định), BLOCKED (hạng mục cụ thể không làm được nếu chưa quyết định), RESOLVED (đã xử lý và đồng bộ tài liệu), CONFLICT (ERD mới hoặc `schema.prisma` trái với quyết định đã chốt hay với báo cáo; kế hoạch giữ quyết định đã chốt cho tới khi nhóm xác nhận khác).

**Quy tắc nguồn từ 11/12/2026, 23:10 (nhóm quyết định):** lược đồ theo ERD (kèm 7 trang Mapping, `schema.prisma`, SQL ràng buộc của nhóm), ưu tiên hơn các quyết định trước đó (D-03, ERD-08...). Giới hạn (lúc 23:10): không tự đổi hợp đồng API của front-end, giới hạn này bỏ từ 23:14 khi nhóm cho chỉnh API và báo cáo (mục 8); bảng và cột kỹ thuật không phải thực thể nghiệp vụ (`version`, `idempotency_record`, `stored_file`, phiên, `domain_event`, `reservation_request`, `integration_setting`) vẫn giữ vì API và NFR cần; xung đột lớn với phần khác của báo cáo hoặc với hợp đồng API thì báo nhóm (mục 7). Các lỗi trong SQL của nhóm (ERD-19, ERD-21) nhóm xem lại và quyết định sau. Từ 23:14 nhóm cho chỉnh API và báo cáo theo ERD; trạng thái hiện hành ở mục 8 (mục 7 ghi xung đột trước khi chỉnh, mục 1, 2, 2.1 ghi kết quả lần 2).

Nguồn ERD (đối chiếu lần 2, 11/12/2026 22:50): `DACN/vehicleops_chen_erd.drawio.xml` sửa lúc 22:36, 14 trang (7 trang ERD và 7 trang "Mapping" lược đồ quan hệ có khung ràng buộc toàn vẹn bổ sung; trang "0. Tổng quan" không còn); `DACN/schema.prisma` (59 model) và `DACN/02_integrity_constraints.sql` (CHECK, EXCLUDE, trigger, view), lưu lúc 22:50, nhóm sinh từ 7 trang Mapping. Đối chiếu thêm với `11_phuluc.tex` (`tab:luocdo-quanhe`, `tab:rangbuoc-csdl`, bản 22:21) và Mục Thiết kế cơ sở dữ liệu của Chương 5 (bản 22:35). Lần 1 (sáng 11/12) trích từ bản `.xml` 15 trang; không còn bản sao của bản đó, nên so sánh dựa trên nội dung đã ghi ở từng mục.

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
| Cần xác nhận | Không. Tên vai trò lưu trong CSDL: xem ERD-20 |
| Trạng thái | RESOLVED: ERD mới (trang 1, Mapping 1 ràng buộc 7) tách `DIRECTOR` (SYSTEM) và `BRANCH_MANAGER` (ROM, BRANCH), được kiêm (BR-S38); SQL kiểm bằng `fn_is_director` |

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
| Bảng, ràng buộc | `staff_account.staff_code` UNIQUE NOT NULL, `CHECK (btrim(staff_code) <> '')` (tên cột theo ERD mới); sequence cấp `NV-` + 4 chữ số |
| API, DTO | `staffCode` ở `/accounts*`, `/branches` (`managers[].staffCode`), `/assignable-users`; `POST /accounts` bỏ qua `staffCode` client gửi |
| Front-end | Không đổi |
| Test | Tạo nhiều tài khoản song song không trùng mã |
| Migration | Không |
| Rủi ro | Thấp |
| Cần xác nhận | Không. Phụ lục báo cáo (`tab:luocdo-quanhe`, `tab:rangbuoc-csdl`) còn ghi `employee_code`; nhóm đồng bộ tên khi sửa báo cáo |
| Trạng thái | RESOLVED: ERD mới có `staff_code` là khóa ứng viên (FR-18); định dạng `NV-` + 4 chữ số, máy chủ cấp, không sửa. API giữ `staffCode` |

### ERD-03. Dự báo nhu cầu theo mẫu xe và loại xe

| Trường | Nội dung |
|---|---|
| Mô tả | FR-17 yêu cầu dự báo theo mẫu xe, loại xe và ngày; ERD chỉ lưu theo loại xe |
| Tham chiếu | FR-17; NFR-13 (đánh giá "dự báo nhu cầu theo loại xe"); BR-S25 (gợi ý mẫu xe, loại xe); ERD trang 7: "DemandForecast là duy nhất theo (Branch, vehicle_type, forecast_date, model_version)"; mock `GET /demand-forecasts?branchId&days` trả theo chi nhánh và ngày (19.18) |
| Thiết kế hiện tại | `demand_forecast(id, branch_id, vehicle_type, forecast_date, predicted_demand, model_version, created_at)` |
| Yêu cầu | Gợi ý mẫu xe cho khách (cần mức mẫu xe); lịch phân bổ của ROM theo ngày (mức chi nhánh hoặc loại xe); đánh giá theo loại xe |
| Mâu thuẫn | Không lưu được dự báo mức mẫu xe |
| Phương án | (a) Một bảng, thêm `vehicle_model_id` cho phép rỗng: rỗng là dự báo mức loại xe, có giá trị là mức mẫu xe; (b) chỉ lưu mức mẫu xe, cộng lên loại xe khi đọc; (c) hai bảng riêng cho hai mức |
| Phương án nhóm chọn | Biến thể của (a): một bảng, hai mức loại trừ nhau. Mức loại xe chỉ có `vehicle_type`; mức mẫu xe chỉ có `model_id`, loại xe suy ra qua `vehicle_model`. `CHECK ((model_id IS NULL) <> (vehicle_type IS NULL))`; `UNIQUE NULLS NOT DISTINCT (branch_id, vehicle_type, model_id, forecast_date, model_version)` |
| Khuyến nghị | Theo phương án nhóm chọn; không cần khóa ngoại tổ hợp vì mức mẫu xe không lưu `vehicle_type`. `GET /demand-forecasts` giữ dạng hiện có: mỗi dòng (chi nhánh, ngày) cộng các dòng mức loại xe của `model_version` mới nhất; mức mẫu xe phục vụ `/availability.suggestions` |
| Lý do | Hai mức được dự báo độc lập (mô hình Croston, Poisson của báo cáo chạy theo chuỗi riêng), không mặc định tổng mức mẫu xe bằng mức loại xe; (b) làm mất dự báo độc lập mức loại xe mà NFR-13 đánh giá; (c) trùng cấu trúc |
| Module | `ai`, dịch vụ `ml`, `reporting` |
| Bảng, ràng buộc | `demand_forecast` |
| API, DTO | `POST /internal/ml/demand-forecasts` (thân thêm `vehicleModelId` tùy chọn); `GET /demand-forecasts` (giữ dạng cũ, có thể thêm `vehicleType`, `vehicleModelId` lọc); `/availability.suggestions` |
| Front-end | Không đổi nếu giữ dạng mặc định |
| Test | Ràng buộc mẫu xe đúng loại; duy nhất theo khóa |
| Migration | Không |
| Rủi ro | Trung bình: phạm vi dịch vụ `ml` tăng |
| Cần xác nhận | Không. Phụ lục báo cáo còn ghi `demand_forecast` không có `model_id` và khóa duy nhất (chi nhánh, loại xe, ngày, phiên bản); nhóm đồng bộ khi sửa báo cáo |
| Trạng thái | RESOLVED (ERD trang 7, Mapping 7 ràng buộc 4). WI-35 chuyển READY |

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
| Cần xác nhận | Không. ERD Mapping 1 ràng buộc 9 chốt: hoãn khi còn `complaint` có `decided_at IS NULL` thuộc các đơn liên kết; không xét riêng trạng thái sự cố vì tranh chấp sự cố luôn đi qua khiếu nại (D-04). Tham số `DOCUMENT_RETENTION_DAYS` đọc tại thời điểm chạy tác vụ |
| Trạng thái | RESOLVED: ERD và view `v_identity_document_retention` của nhóm đúng phương án (a). WI-25 chuyển READY |

### ERD-05. Price Snapshot khi gia hạn

| Trường | Nội dung |
|---|---|
| Mô tả | ERD: mỗi đơn đúng một Price Snapshot, giá gia hạn nằm ở `RentalExtension.extension_amount`; bản cũ của FR-32, UC-08, UC-11, TC-ORD-009 yêu cầu lưu Price Snapshot cho phần gia hạn (đã sửa theo ERD) |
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
| Quyết định | **A** (nhóm chốt 11/12/2026). Báo cáo đã sửa FR-32, US-28, UC-08, UC-11, TC-ORD-009: giá, phí phần gia hạn lưu trong một bản ghi `rental_extension` (giờ trả cũ, giờ trả mới, `extension_amount`); Price Snapshot của đơn giữ nguyên. Khuyến nghị B trước đây không còn áp dụng |
| Hiện thực | `price_snapshot.rental_order_id` UNIQUE (một snapshot mỗi đơn); `rental_extension` chỉ thêm, không sửa; `CHECK (new_return_at > old_return_at)`, `CHECK (extension_amount >= 0)`; `order_charge` loại gia hạn có `amount = extension_amount` (ràng buộc Phụ lục). Bản ghi chỉ được tạo trong giao dịch R08 thành công của bộ xử lý `reservation`, nên gia hạn bị từ chối không để lại bản ghi. `extension_amount` bằng đúng số tiền đã báo giá cho khách (báo giá gia hạn qua `/rental-orders/quote` kèm `rentalOrderId`) |
| Rủi ro còn lại | `extension_amount` không kèm đơn giá và bảng giá đã dùng, nên khi tranh chấp chỉ giải trình được số tiền, không giải trình được cách tính. Có thể lưu thêm đơn giá vào `audit_event.payload` của R08 (không đổi ERD). Không bắt buộc |
| Module | `rental`, `finance` |
| Bảng | `price_snapshot`, `rental_extension`, `order_charge` |
| API | `POST /rental-orders/{id}/extend`, `GET /reservation-requests/{id}`, `/rental-orders/quote` (báo giá gia hạn) |
| Front-end | Không |
| Test | T-27; TC-ORD-009, 018, 019, 030 |
| Migration | Không (chưa có dữ liệu) |
| Rủi ro | Trung bình |
| Cần xác nhận | Không |
| Trạng thái | RESOLVED (báo cáo đã đồng bộ ngày 11/12/2026). ERD mới giữ nguyên (`price_snapshot.rental_order_id` UNIQUE; khoản phí `EXTENSION` có `amount = extension_amount`, trigger `trg_order_charge_basis`). Không dùng trigger `trg_rental_extension_after` của nhóm, xem ERD-19 |

## 2. Các mục phát hiện thêm khi khảo sát

| ID | Mô tả | Tham chiếu | Phương án tạm | Khuyến nghị | Ảnh hưởng | Trạng thái |
|---|---|---|---|---|---|---|
| ERD-06 | Trạng thái `policy_version` trong ERD là `draft`, `published`, `archived`; API có Nháp, Chờ hiệu lực, Hiện hành, Cũ. SQL mới tự chuyển bản `published` cũ sang `archived` ngay khi công bố bản mới, và chỉ cho `consent_record`, `rental_contract` tham chiếu bản `published` | ERD Mapping 1 ràng buộc 5 đến 8; `trg_policy_version_published`, `trg_ref_published_policy_version`; 19.24 | Lưu `draft`, `published`; Chờ hiệu lực, Hiện hành, Cũ suy ra từ `effective_from` và phiên bản kế tiếp; `archived` không dùng | Lỗi khi công bố bản có `effective_from` ở tương lai: bản đang hiện hành bị `archived` ngay, nên trong thời gian Chờ hiệu lực không ký được hợp đồng hay ghi được sự đồng ý theo bản hiện hành. Đề xuất: bỏ việc tự `archived` lúc công bố; điều kiện tham chiếu thành "không phải `draft` và đang có hiệu lực tại thời điểm ghi" | `policy`; `/terms-versions*`, `/me/consents*`, hợp đồng | CONFLICT; WI-12 CONDITIONAL |
| ERD-07 | ERD ghi C1–C6 của `readiness_check` "do NVVH nhập" (ERD mới không đổi); quyết định 19.11 cho máy chủ tính C2, C4, C5, C6 | ERD trang 4, Mapping 4 ràng buộc 6; 19.11 | Giữ sáu cột, ghi giá trị máy chủ tính cho C2, C4, C5, C6. Bỏ đề xuất cột `detail`: chi tiết từng điều kiện trả trong phản hồi lệnh, không cần lưu | Sửa chú thích ERD: C1, C3 do NVVH nhập; C2, C4, C5, C6 do hệ thống tính lúc xác nhận | `inspection`; `/readiness-checks` | PROVISIONAL |
| ERD-08 | ERD mới (Mapping 1 ràng buộc 4) và trigger `trg_branch_manager` ghi "đúng 1 `BRANCH_MANAGER`" cho chi nhánh đang hoạt động; quyết định ERD-08, Chương 4 ("ít nhất một ROM phụ trách"), Phụ lục `tab:rangbuoc-csdl` bản 22:21 và C-54 (`managers[]`) cho phép nhiều ROM | ERD Mapping 1; `02_integrity_constraints.sql` mục (4); C-54 | Theo quyết định đã chốt: ít nhất một ROM còn hiệu lực cho mỗi chi nhánh đang hoạt động; chi nhánh mới tạo ở trạng thái ngưng (`is_active = false`, khớp mặc định của schema) | Nhóm sửa chú thích ERD và điều kiện trigger từ `n <> 1` thành `n < 1`. Ứng dụng vẫn kiểm trước để trả 422 `BRANCH_WITHOUT_MANAGER` | `identity`; `/branches` | CONFLICT (giữ quyết định đã chốt); không chặn WI-10 |
| ERD-09 | `risk_score.score` CHECK 0–100 (ERD và SQL mới giữ, kiểu `Decimal(5,2)`); θ ở `tab:thamso` và API dùng 0–1 | ERD Mapping 7 ràng buộc 1; `ck_risk_score_range`; `tab:thamso`; mock (0,45) | Lưu 0–1 `numeric(5,4)` | Sửa ERD và CHECK thành 0–1 để CSDL, θ và API dùng một thang. Nếu nhóm giữ 0–100 thì quy đổi ở một hàm duy nhất của `ai`; hợp đồng không đổi trong cả hai cách | `ai`, `rental` | PROVISIONAL; không chặn |
| ERD-10 | ERD mới giữ bảng liên kết `incident_assignment`, `maintenance_assignment`, khóa chính (đối tượng, `staff_id`), "không phân công lại sau khi đã gỡ (chỉ đổi `status`)"; API `/assignments` có `id`, `kind` (`INCIDENT_ACTION`, `INCIDENT_VERIFICATION`), `dueAt`, `note`, `createdBy`, `POST /assignments/{id}/complete` | ERD Mapping 5 ràng buộc 3; Phụ lục API; mock `extra-admin.js` | Theo ERD, bỏ đề xuất một bảng `assignment` | Nhóm duyệt thêm thuộc tính của mối kết hợp: `kind`, `due_at`, `note`, `assigned_by_staff_id`, `completed_at`; khóa chính `incident_assignment` thành (`incident_id`, `staff_id`, `kind`) để một NVVH được giao cả xác minh lẫn thực hiện cùng một sự cố. `id` trên API là chuỗi ghép không đổi từ khóa chính (ví dụ `SC-089.INCIDENT_ACTION.NV-0003`), front-end chỉ gửi lại nguyên chuỗi; `GET /assignments` đọc hợp hai bảng. `handover_assignee` là chỉ định nhận ca, không thuộc `/assignments` | `incident`, `maintenance`; WI-29 | OPEN |
| ERD-11 | Tệp lưu bằng `object_key` ở sáu bảng (ERD mới giữ nguyên); API dùng `fileId`, có vòng đời tải lên, dọn mồ côi, quyền xem theo tệp (C-61) | Mapping 1 đến 5; `/uploads`, `/files/{id}` | Bảng kỹ thuật `stored_file` (như `idempotency_record`, không phải thực thể nghiệp vụ). Cột `object_key` của ERD giữ nguyên tên và là khóa ngoại tới `stored_file.object_key` (UNIQUE); `fileId` trên API là `stored_file.id` | ADR-08 (đã sửa: không thay cột của ERD) | `files` và mọi module có ảnh | PROVISIONAL; không chặn WI-22 |
| ERD-12 | ERD có `inspection_type` `PICKUP`, `RETURN`; API và mock dùng `HANDOVER`, `RETURN`. SQL mới dùng `'PICKUP'` ở `trg_inspection_consistency`, `trg_discrepancy_consistency` và enum `InspectionType` | ERD Mapping 4 ràng buộc 1; mock | Lưu giá trị API (`HANDOVER`, `RETURN`) | Sửa ERD và SQL cho khớp API (ERD-20). `GarageDirection` (`HANDOVER`, `RECEIVE`) là miền khác, không đổi | `inspection` | PROVISIONAL |
| ERD-13 | `consent_record` không có mục đích (ERD mới không đổi; sự đồng ý gắn với (`policy_id`, `version_no`)); API có bốn mục đích cho cùng một `termsVersion` | Mapping 1 ràng buộc 8; mock README | Thêm cột `purpose` | Sửa ERD; FR-28 yêu cầu "mục đích" trong bằng chứng. Không dùng `policy.policy_type` làm mục đích vì bốn mục đích thuộc cùng một văn bản điều khoản | `identity` | PROVISIONAL; WI-12 CONDITIONAL |
| ERD-14 | Thực thể, cột phát sinh từ quyết định sau ERD, ERD mới vẫn chưa có: danh sách vệ sinh, nhắc nợ, hẹn ngày bảo dưỡng, cấu hình dịch vụ ngoài, yêu cầu giữ lịch, chữ ký và phản đối của khách trên biên bản, ODO lúc hoàn tất bảo dưỡng (Mapping 2 nêu `last_maintenance_odo` dẫn xuất từ MaintenanceOrder nhưng MaintenanceOrder không có cột ODO) | 19.9, 19.16; Phụ lục API; Mapping 2 ràng buộc 2 | `cleaning_checklist`, `deposit_reminder`, `vehicle.maintenance_deferred_until`, `integration_setting`, `reservation_request`, `inspection.signature_object_key`, `inspection.customer_objection`, `maintenance_order.odo_at_completion` | Bổ sung ERD. Bỏ các đề xuất không còn cần: hai tầng đề xuất AI nằm trong `ai_proposal.output` (jsonb có sẵn); hạn khiếu nại, hạn xác minh, hạn bàn giao ca suy ra từ tham số có hiệu lực tại mốc ([05](05-fsm-va-nghiep-vu.md#10-tham-số-chính-sách-áp-dụng-tức-thời-hay-chốt-theo-đơn)) | Nhiều module | PROVISIONAL |

Các điểm chỉ là ánh xạ, không phải mâu thuẫn: `payment.purpose` ở ERD (`DEPOSIT`, `DEPOSIT_REFUND`, `DEBT_PAYMENT`, `CHARGE_PAYMENT`) so với `purpose` ở API (`DEPOSIT`, `DEBT`), ánh xạ trong DTO; hoàn tiền thủ công khi VNPay trả `FAILED` (Q-04) là một `payment` OUT mới `method = 'BANK_TRANSFER'`, `gateway_txn_ref` = mã chứng từ ROM nhập (thỏa `ck_payment_gateway_ref`), khoản `FAILED` giữ nguyên; thuộc tính `Vehicle.last_maintenance_at`, `ReadinessCheck.result`, `ShiftHandover.deadline_at` là view, API trả như trường thường.

## 2.1. Các mục phát sinh ở lần đối chiếu 11/12/2026 (ERD mới, `schema.prisma`, SQL ràng buộc)

### ERD-15. Kiểu khóa chính trong `schema.prisma`

| Trường | Nội dung |
|---|---|
| Mô tả | `schema.prisma` dùng UUID (`gen_random_uuid()`) làm khóa chính cho mọi thực thể. D-03 và Chương 5 bản 22:35 (đoạn "Định danh") chốt mã nghiệp vụ `text` (`DT-000123`, `SC-089`) là khóa chính và là `id` trên API; tài khoản và bảng kỹ thuật dùng UUID; biên bản dùng UUID do thiết bị sinh |
| Tham chiếu | `schema.prisma`; D-03; Chương 5 "Định danh"; 42 tệp front-end dùng `id` dạng mã; mock (`CN-Q1`, `XE-01`, `NV-0001`) |
| Hệ quả nếu theo `schema.prisma` | Phải thêm cột mã và dịch mã sang UUID ở mọi khóa ngoại trong thân yêu cầu (phương án B của D-03, đã loại), hoặc đổi `id` trên API sang UUID (phương án C, đổi hợp đồng, không được phép) |
| Đề xuất | Giữ D-03. Chỉ đổi kiểu cột khóa của bảng thực thể người dùng thấy sang `text` sinh từ sequence riêng; `account`, `staff_account`, `customer_account`, `inspection`, bảng liên kết và bảng kỹ thuật giữ UUID như `schema.prisma`. Không đổi tên bảng, cột hay quan hệ. SQL của nhóm không phụ thuộc kiểu khóa, trừ `fn_current_staff()` ép `uuid` (đúng, vì tài khoản dùng UUID) |
| Module | Mọi module |
| Test | Mã sinh song song không trùng; truy cập theo mã đoán được vẫn bị chặn (T-10, T-11) |
| Trạng thái | CONFLICT (giữ D-03). Cần nhóm xác nhận UUID trong `schema.prisma` chỉ là mặc định khi sinh; WI-07 CONDITIONAL tới khi xác nhận |

### ERD-16. Thuộc tính mẫu xe

| Trường | Nội dung |
|---|---|
| Mô tả | ERD mới (trang 2, Mapping 2) mô tả mẫu xe bằng `brand`, `model_name`, `model_year`, `vehicle_type` (`MOPED`, `MOTORCYCLE`, `CAR`), `energy_source` (`GASOLINE`, `ELECTRIC`), `seating_capacity`, `engine_cc`, `motor_power_kw`, và suy ra `required_license_class` (BR-L02, BR-L03, BR-L05). API và front-end (CLAUDE.md 12.3a, QT `ModelsPage`) dùng `name`, `type` (`XE_MAY`, `XE_MAY_DIEN`, `O_TO`, `O_TO_DIEN`), `seats`, `fuel` (`XANG`, `DIEN`, `DAU`), `transmission` (`AT`, `MT`) |
| Mâu thuẫn | (1) `POST /vehicle-models` không gửi `brand`, `model_year`, `engine_cc` hay `motor_power_kw`, trong khi ERD bắt buộc và có CHECK theo `energy_source`; (2) ERD không có hộp số và nhiên liệu dầu; (3) `XE_MAY` không phân biệt xe gắn máy với mô tô, mà hạng GPLX và tuổi 16 cần phân biệt (BR-L02, BR-L03) |
| Chiều đọc | Ánh xạ được, không đổi API: `type` từ `vehicle_type` (`MOPED`, `MOTORCYCLE` → `XE_MAY`; `CAR` → `O_TO`) thêm `_DIEN` khi `ELECTRIC`; `seats` = `seating_capacity`; `fuel` từ `energy_source`; `name` = `brand` + `model_name` |
| Phương án | (a) Thêm trường tùy chọn vào API ghi mẫu xe (`brand`, `modelYear`, `engineCc`, `motorPowerKw`) và thêm vào ERD `transmission`, giá trị nhiên liệu dầu: thay đổi cộng thêm, phải sửa form QT; (b) nới ERD (cho rỗng các cột trên): mất khả năng tự xác định hạng GPLX, BR-L02, L03 thành kiểm tay của NVVH; (c) bỏ `DAU`, `transmission` khỏi API: đổi hợp đồng đọc, không khuyến nghị |
| Khuyến nghị | (a). ERD đúng với BR-L02, L03, L05 của báo cáo; API hiện thiếu dữ liệu để kiểm hạng GPLX. Đây là đổi hợp đồng ghi (cộng thêm) nên cần nhóm duyệt trước khi làm |
| Module | `fleet`, `rental` (xác minh người thuê) |
| API | `GET, POST, PATCH /vehicle-models`; `/availability?type`; kiểm hạng GPLX ở xác minh người thuê (UC-12) |
| Test | Ánh xạ `type` hai chiều; mẫu xe điện không có `engine_cc`; GPLX A1 không thuê được mô tô trên 125 cm³; xe gắn máy cần đủ 16 tuổi |
| Trạng thái | OPEN. WI-13 CONDITIONAL (đọc làm được; ghi mẫu xe chờ quyết định); phần kiểm hạng GPLX của WI-23 phụ thuộc |

### ERD-19. Cách dùng tệp ràng buộc SQL của nhóm

Kế hoạch trước ([03](03-thiet-ke-co-so-du-lieu.md#3-ràng-buộc-quan-trọng-phác-thảo)) chỉ dùng trigger cho vài bất biến và kiểm ràng buộc liên bảng ở ứng dụng. Nhóm đã viết sẵn 1.185 dòng SQL cho toàn bộ khung "Ràng buộc toàn vẹn bổ sung"; báo cáo cho phép kiểm liên bảng "bằng trigger hoặc ở tầng ứng dụng". Đề xuất dùng tệp này làm phần SQL của migration đầu, phân loại như sau:

| Nhóm | Thành phần trong `02_integrity_constraints.sql` | Đề xuất |
|---|---|---|
| Giữ nguyên (chỉ kiểm, không ghi) | Mọi CHECK, EXCLUDE, chỉ mục duy nhất có điều kiện; `trg_account_*` (DEFERRABLE); `trg_role_assignment_scope`, `trg_role_scope_locked`; `trg_policy_version_insert`, `trg_policy_version_update`, `trg_policy_version_no_delete`; `trg_renter_verification_license`, `trg_vehicle_available_docs`, `trg_hold_vehicle_match`, `trg_rental_order_vehicle`, `trg_rental_extension_before`, `trg_price_snapshot`, `trg_rvd_owner`; `trg_inspection_*`, `trg_discrepancy_*`; `trg_traffic_violation`, `trg_maintenance_previous`, `trg_garage_handover`; `trg_payment_before`, `trg_deposit_before`, `trg_order_charge_basis`, `trg_shift_handover`; `trg_policy_parameter_insert`, `trg_append_only` (`policy_parameter`, `audit_event`); các view dẫn xuất | Chốt chặn cuối. Ứng dụng vẫn kiểm trước để trả mã lỗi nghiệp vụ (409, 422); trigger báo lỗi nghĩa là lỗi lập trình: ghi log, trả 500, có test |
| Giữ, sửa điều kiện | `trg_branch_manager` (`n < 1`, ERD-08); `trg_ref_published_policy_version`, `trg_policy_version_published` (ERD-06); `trg_incident_branch` (ERD-21); `trg_complaint` (hạn K tính từ lúc thông báo kết quả với tham số có hiệu lực tại mốc đó, không tại lúc gửi); `trg_payment_before` (tổng hoàn tác phải bỏ khoản `FAILED`, nếu không thì hoàn lại sau một lần VNPay lỗi bị chặn); literal `'PICKUP'`, `'SUCCESS'`, `'DIRECTOR'`, `'BRANCH_MANAGER'` (ERD-12, ERD-20) | Nhóm duyệt từng sửa đổi |
| Không dùng: ghi dữ liệu ngầm | `trg_rental_extension_after` (nối hold, đổi `return_at`); `trg_payment_sync_deposit` (cập nhật số dư cọc); lời gọi `fn_audit` trong `trg_policy_version_published`, `trg_policy_parameter_audit`, `trg_vehicle_branch_change` (phần kiểm của trigger này giữ) | Ứng dụng làm trong cùng giao dịch, theo thứ tự khóa, tăng `version`, ghi `audit_event` (có `request_id`) và `domain_event`. Trigger ghi ngầm không tăng `version` (ETag sai), không phát sự kiện SSE và ghi lưu vết trùng. Riêng `trg_rental_extension_after` tìm hold theo `end_at = old_return_at`, trong khi `end_at` đã cộng khoảng đệm ([03](03-thiet-ke-co-so-du-lieu.md#41-cơ-chế)), nên không nối được hold mà không báo lỗi |
| Không dùng: kiểm tham chiếu đa hình | `trg_audit_event_ref`, `trg_notification_ref` | Kiểm ở ứng dụng như báo cáo cho phép. `fn_entity_exists` trả `false` với bảng khóa ghép (ví dụ `incident_assignment`) và với mã `policy_id:version_no` khác định dạng API, làm hủy cả giao dịch nghiệp vụ khi ghi lưu vết |
| Cần biến phiên | Trigger dùng `fn_current_staff()` (`trg_policy_director_only`, nhánh ROM của `trg_vehicle_branch_change`, nhánh công bố của `trg_policy_version_update`) | Bộ quản lý giao dịch (WI-02) đặt `set_config('app.staff_id', <account id>, true)` đầu mỗi giao dịch có người thực hiện; tác vụ hệ thống để trống. Quyền vẫn kiểm chính ở ứng dụng (CASL); trigger là lớp thứ hai |

Trạng thái: OPEN, cần nhóm duyệt cách phân loại. Ảnh hưởng: 02 mục 5.3, 03 mục 3, WI-02, WI-04 và migration của mọi module. Không thêm hạ tầng mới.

### Các mục ngắn

| ID | Mô tả | Tham chiếu | Đề xuất | Ảnh hưởng | Trạng thái |
|---|---|---|---|---|---|
| ERD-17 | `schema.prisma` chỉ có `version` ở `incident`, `maintenance_order`; Chương 5 ghi bảy bảng FSM đều có `version`; API cần ETag cho thêm vài bảng (03 mục 1) | `schema.prisma`; Chương 5 đoạn "Bảy bảng của các thực thể có FSM" | Theo báo cáo và 03: thêm `version integer not null default 1` (khớp mặc định của schema và mock) cho `vehicle`, `rental_order`, `inspection`, `deposit`, `shift_handover` và các bảng có ETag | Mọi module có lệnh ghi; WI-02 | CONFLICT (theo báo cáo); không chặn |
| ERD-18 | `schema.prisma` lưu tiền `Decimal(14,2)`; Chương 5 và 03 chốt `bigint` đơn vị đồng; API trả số nguyên đồng | `schema.prisma`; Chương 5 "số tiền dùng `bigint`" | `bigint`; SQL của nhóm không phải sửa (phép so sánh, tổng vẫn đúng) | `rental`, `finance`, `fleet`, `inspection`, `incident` | CONFLICT (theo báo cáo); không chặn |
| ERD-20 | Mã giá trị trong SQL và schema của nhóm khác mã API đã chốt: vai trò `DIRECTOR`, `BRANCH_MANAGER` (API `GIAM_DOC`, `ROM`; NVVH chưa có tên); `'SUCCESS'` trong `fn_payment_counts` (API `SUCCEEDED`); `vehicle.status` mặc định `'INACTIVE'`, không thuộc FSM Vehicle (D-09); `inspection_type` `PICKUP` (ERD-12) | SQL mục 0, Mapping 2, 6; `roles.ts`; 04 mục 4 | Một bộ mã cho CSDL, API, lưu vết: CSDL lưu đúng mã API (`GIAM_DOC`, `ROM`, `NVVH`, `IT_ADMIN`; `SUCCEEDED`; `HANDOVER`); trạng thái khởi tạo của xe theo D-09. Nhóm sửa khoảng mười literal trong SQL. Nếu nhóm giữ tên trong ERD thì ánh xạ tại một chỗ trong `identity` và `finance` | `identity`, `finance`, `fleet`, `inspection` | OPEN |
| ERD-21 | `trg_incident_branch` so `incident.branch_id` với chi nhánh quản lý **hiện tại** của xe; ERD (trang 5, Mapping 5 ràng buộc 1) định nghĩa là chi nhánh quản lý tại thời điểm xảy ra. Vi phạm giao thông thường được ghi sau nhiều ngày; nếu xe đã đổi chi nhánh (đơn one-way, BR-S30) thì không ghi được sự cố | SQL Mapping 5 (1) | Ứng dụng xác định chi nhánh: sự cố có đơn thì lấy chi nhánh nhận của đơn; không có đơn thì chi nhánh quản lý hiện tại. Bỏ trigger hoặc chỉ kiểm khi sự cố không gắn đơn | `incident`; WI-26 | PROVISIONAL; không chặn |


### Các mục phát sinh khi hiện thực P2 (12/12/2026)

| ID | Mô tả | Tham chiếu | Cách backend đang xử lý | Cần nhóm quyết định | Trạng thái |
|---|---|---|---|---|---|
| ERD-22 | `fn_vehicle_docs_valid` đòi mọi giấy tờ của xe chưa hết hạn, kể cả bản cũ đã được thay bằng bản mới. Gia hạn đăng kiểm, bảo hiểm bằng cách thêm giấy tờ mới thì xe vẫn không đưa vào khai thác được (V01, V14) cho tới khi xóa bản cũ | `02_integrity_constraints.sql` Mapping 2 (6); `trg_vehicle_available_docs` | Ứng dụng kiểm giống hệt trigger (mọi giấy tờ hết hạn đều trả `DOCUMENT_EXPIRED`) để không ra 500; chưa có API xóa giấy tờ | Sửa trigger chỉ xét bản mới nhất của từng loại, hoặc cho phép đánh dấu bản cũ đã thay | OPEN; ảnh hưởng WI-13, C6 ở WI-24 |
| ERD-23 | `branch` không có giờ mở cửa; API, giao diện (HT-04, KH-00 "Giờ mở cửa") và mock có `openHours` | `schema.prisma` Branch; `frontend/apps/system`, `customer/HomePage.tsx` | `/branches` không trả `openHours`, trả `phone`; giao diện khách đang gọi `b.openHours.replace` sẽ lỗi khi chuyển sang back-end thật | Thêm cột vào ERD hoặc bỏ khỏi giao diện | OPEN; ảnh hưởng P8 |
| ERD-24 | Cột bắt buộc theo ERD mà giao diện hiện không gửi: `account.phone` (tài khoản nội bộ), `branch.phone`, `vehicle.vin`. Phía khách tại quầy không có email, mật khẩu là điểm mở đã ghi ở `08` | `schema.prisma`; `AccountsPage`, `BranchesPage`, `VehiclesPage` | API bắt buộc các trường này (400 `REQUIRED`); giao diện phải thêm ô nhập ở P8 | Giữ ERD (thêm ô nhập) hoặc cho phép rỗng | OPEN; ảnh hưởng P8 |


## 3. Ma trận ảnh hưởng

| ERD | Yêu cầu | Module | API | Test | Hạng mục |
|---|---|---|---|---|---|
| ERD-01 | BR-P10, BR-S38, FR-19 | identity, policy | `/policy-parameters`, `/terms-versions`, `/me` | AC-20, T-12 | WI-08, WI-11, WI-12 |
| ERD-02 | FR-18 | identity | `/accounts`, `/branches`, `/assignable-users` | AC-19 | WI-09 |
| ERD-03 | FR-17, NFR-13, BR-S25 | ai, ml, reporting | `/demand-forecasts`, `/internal/ml/demand-forecasts`, `/availability` | NFR-13 | WI-35 |
| ERD-04 | BR-P13, NFR-03, R13 | identity, files | — | Tác vụ xóa | WI-25 |
| ERD-05 | FR-32, BR-S15, UC-08, UC-11 | rental, finance | `/extend`, `/reservation-requests`, `/quote` | TC-ORD-009, T-27 | WI-17 |
| ERD-06 | UC-31, FR-24, FR-28 | policy, rental | `/terms-versions*`, `/me/consents*`, `/rental-orders/{id}/contract` | AC-22 | WI-12, WI-19 |
| ERD-07 | FR-08, BR-S05 | inspection | `/readiness-checks` | V09, V10 | WI-24 |
| ERD-08 | FR-18 | identity | `/branches` | AC-19 | WI-10 |
| ERD-09 | FR-16, BR-S26 | ai, rental | `/customer-accounts`, đơn | T-04 | WI-14, WI-34 |
| ERD-10 | FR-31 | incident, maintenance | `/assignments*` | AC-17 | WI-29 |
| ERD-11 | NFR-03 | files | `/uploads`, `/files/{id}` | T-22 | WI-22 |
| ERD-12 | FR-07 | inspection | `/inspections*` | — | WI-23 |
| ERD-13 | FR-28, BR-L11 | identity | `/me/consents*` | — | WI-12 |
| ERD-14 | Nhiều | Nhiều | Nhiều | — | Nhiều |
| ERD-15 | D-03 | Mọi module | Mọi `id` | T-10, T-11 | WI-07 |
| ERD-16 | BR-L02, BR-L03, BR-L05, UC-12 | fleet, rental | `/vehicle-models*`, `/availability` | Kiểm hạng GPLX | WI-13, WI-23 |
| ERD-17 | NFR-06 (OCC) | Mọi module có lệnh ghi | Mọi `ETag`, `If-Match` | T-08, T-09 | WI-02 |
| ERD-18 | Chương 5 (tiền) | rental, finance | Mọi số tiền | Tiền khớp tổng payment | WI-15, WI-19 |
| ERD-19 | `tab:rangbuoc-csdl` | platform, mọi module | — (lỗi trigger là 500) | Mỗi trigger giữ lại có một ca vi phạm | WI-02, WI-04, mọi migration |
| ERD-20 | BR-S38, FR-25 | identity, finance, fleet, inspection | Không đổi | — | WI-08, WI-19, WI-13, WI-23 |
| ERD-21 | BR-S13, BR-S30 | incident | `/traffic-violations*`, `/incidents` | Ghi vi phạm sau khi xe đổi chi nhánh | WI-26 |

## 4. Thứ tự giải quyết đề xuất

Sau lần 4 (mục 8), còn ba việc của nhóm: ERD-17 (thêm `version` vào Mapping và `schema.prisma` cho các bảng FSM), ERD-14 phần ODO khi hoàn tất bảo dưỡng, và lỗi SQL ERD-19, ERD-21.

## 5. Quy trình đối chiếu khi ERD mới được chốt

1. So ERD mới với bản đã dùng ở đây (trích văn bản `.xml`, so khác biệt thực thể, thuộc tính, quan hệ, bản số, ràng buộc). Từ lần này lưu bản trích văn bản vào `docs/backend/erd-snapshots/` để lần sau so trực tiếp; nếu nhóm cập nhật `schema.prisma`, `02_integrity_constraints.sql` thì so cả hai tệp.
2. Đối chiếu với báo cáo và lịch sử thống nhất mới nhất.
3. Cập nhật trạng thái từng mục ở tài liệu này; thêm mục mới nếu phát sinh.
4. Phân tích ảnh hưởng tới API, front-end, CSDL, quy tắc, test theo ma trận mục 3.
5. Chỉ sửa các tài liệu kế hoạch bị ảnh hưởng (03, 05, 08 và mục liên quan), không viết lại toàn bộ.
6. Xác nhận lại các hạng mục CONDITIONAL, BLOCKED ở [08](08-ke-hoach-trien-khai.md).
7. Migration đầu của back-end lấy `DACN/schema.prisma` và `02_integrity_constraints.sql` của nhóm làm gốc, áp các sửa đổi đã duyệt ở ERD-15 đến ERD-21, không viết lại từ đầu. Sau khi được duyệt mới sửa `schema.prisma` và migration. Chưa có dữ liệu thật thì sửa migration gốc, không thêm migration trung gian. Khi đã có dữ liệu cần giữ: lập kế hoạch migration, backfill, kiểm tra sau khi chạy và cách khôi phục.

## 6. Lịch sử đối chiếu

### Lần 2: 11/12/2026, 22:50

So với giả định của kế hoạch (lần 1), ERD mới:

- Thêm 7 trang Mapping (lược đồ quan hệ có khung ràng buộc), khớp 59 bảng của báo cáo; nhóm sinh `schema.prisma` và SQL ràng buộc từ đó.
- Đã đồng bộ quyết định: `DIRECTOR` tách ROM (ERD-01); `staff_code` (ERD-02); dự báo hai mức (ERD-03); mốc xóa ảnh giấy tờ theo `settled_at` muộn nhất và khiếu nại chưa giải quyết (ERD-04); Price Snapshot một bản mỗi đơn, giá gia hạn ở `rental_extension` (ERD-05).
- Giữ nguyên, chưa theo đề xuất: trạng thái `archived` (ERD-06), C1–C6 "NVVH nhập" (ERD-07), thang 0–100 (ERD-09), hai bảng phân công khóa ghép (ERD-10), `object_key` rải từng bảng (ERD-11), `PICKUP` (ERD-12), sự đồng ý không có mục đích (ERD-13), các thực thể sau ERD (ERD-14).
- Quay lại "đúng một quản lý chi nhánh", trái quyết định ERD-08 và báo cáo.
- `schema.prisma` lệch báo cáo ở kiểu khóa (ERD-15), cột `version` (ERD-17), kiểu tiền (ERD-18).
- Mới: thuộc tính mẫu xe theo luật GPLX (ERD-16); SQL ràng buộc của nhóm cần phân loại (ERD-19); bộ mã (ERD-20); chi nhánh của sự cố (ERD-21).

Kết quả: RESOLVED 5 (ERD-01 đến 05); CONFLICT 5 (ERD-06, 08, 15, 17, 18); OPEN 4 (ERD-10, 16, 19, 20); PROVISIONAL 7 (ERD-07, 09, 11, 12, 13, 14, 21). Báo cáo (Phụ lục) chưa đồng bộ với ERD mới ở `staff_code` và `demand_forecast`; nhóm tự sửa khi cập nhật báo cáo.

### Lần 3: 11/12/2026, 23:10 (áp quy tắc "theo ERD")

Không có tệp nguồn nào đổi; chỉ đổi quy tắc ưu tiên. Kết quả ở mục 7.

## 7. Áp dụng "theo ERD" và xung đột cần báo nhóm

Mức "Lớn": theo ERD sẽ trái một phần khác của báo cáo hoặc phải đổi hợp đồng API, nên cần nhóm quyết định. Mức "Nhỏ": xử lý bằng ánh xạ ở DTO, không đổi hợp đồng, chỉ cần nhóm biết.

| Mục | Kế hoạch làm theo ERD | Xung đột còn lại | Mức | Trạng thái, hạng mục |
|---|---|---|---|---|
| ERD-01 đến 05 | Như ERD (đã khớp ở lần 2) | — | — | RESOLVED |
| ERD-06 | Lưu `draft`, `published`, `archived` như ERD; Nháp, Chờ hiệu lực, Hiện hành, Cũ của API suy ra từ trạng thái và `effective_from` | Việc tự `archived` lúc công bố thuộc lỗi SQL (ERD-19) | — | Theo ERD-19 |
| ERD-07 | Sáu cột C1–C6 như ERD; máy chủ tính C2, C4, C5, C6 và NVVH xác nhận kết quả khi gửi (giữ API) | ERD ghi C1–C6 "do NVVH nhập"; quyết định 19.11 và API (TN-14 chỉ gửi C1, C3) cho máy chủ tính. Làm đúng chữ ERD thì phải đổi API và màn TN-14 | Lớn (API) | Báo nhóm; lược đồ không đổi |
| ERD-08 | Mỗi chi nhánh đang hoạt động có đúng một `BRANCH_MANAGER`; gán ROM thứ hai cho cùng chi nhánh bị từ chối; `managers[]` trên API còn tối đa một phần tử | Trái Chương 4 ("ít nhất một ROM phụ trách"), Phụ lục `tab:rangbuoc-csdl` và C-54. Từ chối ROM thứ hai cần mã lỗi mới (thêm vào hợp đồng) | Lớn (báo cáo) | Báo nhóm; WI-10 CONDITIONAL |
| ERD-09 | Lưu điểm 0–100 (`numeric(5,2)`) như ERD; API trả 0–1; so với θ qua một hàm quy đổi duy nhất trong `ai` | θ ở `tab:thamso` là 0–1 | Nhỏ | READY |
| ERD-10 | Hai bảng `incident_assignment`, `maintenance_assignment` khóa (đối tượng, `staff_id`), chỉ `status`, `assigned_at` | API cần `kind`, `dueAt`, `note`, `createdBy`, thời điểm hoàn tất và `id`; khóa ghép không cho giao cùng một NVVH cả xác minh lẫn thực hiện trên một sự cố | Lớn (API) | Báo nhóm; WI-29 BLOCKED |
| ERD-11 | `object_key` ở bảng nghiệp vụ như ERD; `stored_file` là bảng kỹ thuật | — | — | READY |
| ERD-12 | Lưu `PICKUP`, `RETURN` như ERD; API trả `HANDOVER`, `RETURN` (ánh xạ ở DTO) | — | Nhỏ | READY |
| ERD-13 | Sự đồng ý theo (`policy_id`, `version_no`), không có mục đích | API có bốn mục đích trên cùng một `termsVersion`, rút từng mục (FR-28 yêu cầu mục đích trong bằng chứng); ERD không lưu được | Lớn (API, báo cáo) | Báo nhóm; WI-12 BLOCKED |
| ERD-14 | Không thêm thực thể nghiệp vụ ngoài ERD. Chữ ký và phản đối của khách lưu bằng `inspection_item` nhóm "xác nhận của khách" (BR-S08 nhóm 6), ảnh chữ ký ở `inspection_photo`, lý do ở `note`; hai tầng đề xuất AI trong `ai_proposal.output`; `reservation_request`, `integration_setting` là bảng kỹ thuật | Bốn nhu cầu nghiệp vụ API đang dùng mà ERD không có: danh sách vệ sinh (TN-14), nhắc nợ (QT-22), hẹn ngày bảo dưỡng (QT-08, C5), ODO khi hoàn tất bảo dưỡng (`last_maintenance_odo` của chính ERD không tính được) | Lớn (API) | Báo nhóm; WI-24, WI-28 CONDITIONAL |
| ERD-15 | Khóa chính UUID như `schema.prisma` | API, URL và 42 tệp front-end dùng `id` là mã nghiệp vụ (`DT-…`, `SC-…`, `CN-…`); Chương 5 đoạn "Định danh" chốt mã làm khóa. Giữ hợp đồng thì phải thêm cột mã và dịch mã sang UUID ở mọi khóa ngoại trong thân yêu cầu (cột không có trong ERD); trả UUID thì đổi hợp đồng | Lớn (báo cáo, API) | Báo nhóm; WI-07 BLOCKED, chặn migration đầu |
| ERD-16 | Cột mẫu xe như ERD; chiều đọc ánh xạ sang `type`, `fuel`, `seats` | API ghi không gửi `brand`, `model_year`, `engine_cc`, `motor_power_kw` mà ERD bắt buộc; ERD không có hộp số và nhiên liệu dầu mà API, form QT có | Lớn (API) | Báo nhóm; ghi mẫu xe BLOCKED, WI-13 và WI-25 CONDITIONAL |
| ERD-17 | ERD chỉ có `version` ở `incident`, `maintenance_order`. Kế hoạch coi `version` là cột kỹ thuật và thêm cho các bảng có ETag | Hợp đồng API dùng ETag, `If-Match` cho mọi bản ghi FSM; Chương 5 ghi bảy bảng có `version`. Nếu nhóm không chấp nhận cột kỹ thuật thì phải đổi cơ chế OCC của API | Lớn (API) | Báo nhóm; WI-02 READY với cột kỹ thuật |
| ERD-18 | Tiền `numeric(14,2)` như `schema.prisma`; API số nguyên đồng; hàm tính tiền làm tròn tới đồng | Chương 5 ghi `bigint` | Nhỏ | READY |
| ERD-19 | Dùng nguyên `02_integrity_constraints.sql`; việc chia ghi dữ liệu giữa trigger và ứng dụng (lưu vết, nối hold khi gia hạn, số dư cọc, lưu trữ phiên bản điều khoản) chốt sau khi nhóm xem lại | Các lỗi đã liệt kê ở mục 2.1 | Nhóm xem lại | DEFERRED; WI-04, WI-12, WI-16, WI-17, WI-20 CONDITIONAL |
| ERD-20 | Mã trong CSDL theo ERD và SQL (`DIRECTOR`, `BRANCH_MANAGER`, `IT_ADMIN`, `SUCCESS`, `PICKUP`); ánh xạ sang mã API (`GIAM_DOC`, `ROM`, `SUCCEEDED`, `HANDOVER`) tại một chỗ mỗi module | ERD chưa đặt tên vai trò NVVH; `schema.prisma` đặt `vehicle.status` mặc định `INACTIVE`, không thuộc FSM Vehicle của Chương 4 (V01 là [*] → `AVAILABLE`) | Nhỏ | Báo nhóm; ứng dụng luôn đặt trạng thái khởi tạo tường minh |
| ERD-21 | Thuộc lỗi SQL | Như mục 2.1 | Nhóm xem lại | DEFERRED; WI-26 CONDITIONAL |

## 8. Lần 4: chỉnh API và báo cáo theo ERD (11/12/2026, 23:14)

Nhóm cho chỉnh API và báo cáo khi cần. Hợp đồng mới ở [04 mục 7](04-hop-dong-api.md#7-thay-đổi-hợp-đồng-theo-erd-nhóm-duyệt-11122026-2314) (C-74 đến C-82, cũng ghi ở `docs/uiux/lich-su-thong-nhat.md` 19.34). Báo cáo đã sửa: Chương 4 (UC-27 "đúng một ROM", `tab:thamso` θ theo phần trăm), Chương 5 (đoạn "Định danh" theo UUID, kiểu tiền `numeric(14,2)`, kiến trúc ngoại tuyến bỏ danh sách vệ sinh, θ và TC-ORD-025 theo phần trăm), Phụ lục (API: thêm `PUT /branches/{id}/manager`, sửa `/assignments`, bỏ `cleaning-checklist`; lược đồ: `staff_code`, `demand_forecast.model_id`; `tab:rangbuoc-csdl`; test case theo phần trăm). Bản trước khi sửa ở `DACN/_backup_2026-12-10/truoc-theo-erd/`; báo cáo biên dịch lại được (184 trang, không còn tham chiếu chưa định nghĩa).

| Mục | Kết quả | Trạng thái |
|---|---|---|
| ERD-01 đến 05 | Như lần 2 | RESOLVED |
| ERD-06 | Lưu như ERD; trạng thái hiển thị suy ra. Lỗi tự `archived` thuộc ERD-19 | Theo ERD-19 |
| ERD-07 | C-81: NVVH gửi đủ C1–C6, máy chủ kiểm khớp dữ liệu | RESOLVED |
| ERD-08 | C-75: đúng một ROM; báo cáo đã sửa | RESOLVED |
| ERD-09 | C-76: phần trăm 0–100 ở CSDL, API, tham số | RESOLVED |
| ERD-10 | C-77: hai bảng khóa ghép, API bỏ thuộc tính không có trong ERD | RESOLVED |
| ERD-11 | `stored_file` kỹ thuật, cột ERD giữ | RESOLVED |
| ERD-12 | C-78: `PICKUP`, `RETURN` | RESOLVED |
| ERD-13 | C-79: mỗi mục đích một văn bản có phiên bản (đúng UC-31 của báo cáo) | RESOLVED |
| ERD-14 | C-82: bỏ danh sách vệ sinh, hẹn ngày bảo dưỡng là lệnh bảo dưỡng có giữ lịch, nhắc nợ lưu là thông báo; chữ ký và phản đối ở nhóm "xác nhận của khách". Còn: ODO khi hoàn tất bảo dưỡng (`last_maintenance_odo` của ERD không tính được vì MaintenanceOrder không có ODO) | OPEN phần ODO; chờ nhóm sửa ERD |
| ERD-15 | C-74: UUID, báo cáo đã sửa | RESOLVED |
| ERD-16 | C-80: mẫu xe theo ERD | RESOLVED |
| ERD-17 | ERD Mapping chỉ có `version` ở hai bảng; Chương 5 ghi bảy bảng; API cần ETag. Không thể giải bằng chỉnh API mà không bỏ OCC (NFR, PT-3) | OPEN; chờ nhóm thêm `version` vào Mapping và `schema.prisma` |
| ERD-18 | `numeric(14,2)`; báo cáo đã sửa | RESOLVED |
| ERD-19, 21 | Nhóm xem lại | DEFERRED |
| ERD-20 | Mã CSDL theo ERD, ánh xạ một chỗ; API không đổi | RESOLVED |

## 9. Lần 5: đồng bộ ERD, SQL, schema của nhóm (12/12/2026, 13:57)

Nguồn: `DACN/vehicleops_chen_erd.drawio` (13:48), `DACN/02_integrity_constraints.sql`, `DACN/schema.prisma` (13:5x, đã chạy thử sạch trên PostgreSQL 16). Việc backend ở [12](12-dong-bo-erd-12-12.md).

| ERD | Giải quyết | Trạng thái |
|---|---|---|
| ERD-14 | `maintenance_order.completed_odometer` có trong Mapping 5, schema và SQL (CHECK, trigger cập nhật ODO của xe) | RESOLVED; backend đồng bộ ở S-1, dùng ở P6 |
| ERD-17 | D-27: `version` là cột kỹ thuật trong CSDL, không vẽ trên ERD; `trg_zz_bump_version` | RESOLVED; nhóm nên bỏ `version`, `entity_version` khỏi hình ERD |
| ERD-21 | `trg_incident_branch` so với chi nhánh của xe tại `occurred_at` qua `fn_vehicle_branch_at` | RESOLVED |
| ERD-22 | D-29: `fn_vehicle_docs_valid(p_vehicle, p_until)` theo loại giấy tờ; gia hạn cũng kiểm lại | RESOLVED ở SQL; câu ràng buộc 6 trên ERD cần viết lại khớp D-29 |
| ERD-23 | D-30: giờ mở cửa chung, không thêm cột | RESOLVED; giao diện sửa ở P8 |
| ERD-24 | Giữ bắt buộc `vin`, `phone` như ERD | RESOLVED; giao diện thêm ô nhập ở P8 |
| Mới | Tên tham số trong SQL khác backend (`COMPLAINT_WINDOW_DAYS`, `HANDOVER_ACK_MINUTES`) | RESOLVED theo D-31; backend đổi ở S-5 |
| Mới | Bảng hạ tầng của nhóm khác backend (`refresh_session`, `idempotency_record`) | RESOLVED theo D-28; nhóm đã chép định nghĩa backend |

## 10. Phát hiện khi làm tiền mặt (12/12/2026)

| Mã | Nội dung | Đang làm | Cần nhóm |
|---|---|---|---|
| ERD-27 | `ck_payment_cash_float` và `ck_payment_cash_collector` đòi mọi dòng `CASH` có két và người thu ngay khi tạo, nên khoản hoàn tiền mặt đang chờ không lưu được thành dòng `payment` | Không lưu: khoản chờ hoàn tính từ cọc, NVVH chi thì mới ghi dòng (`06` mục 3.3) | Không cần đổi lược đồ. RESOLVED 12/12/2026 |
| ERD-28 | `trg_payment_before` đòi giao dịch hoàn tác cùng `purpose` với giao dịch gốc, trong khi số dư cọc tính khoản hoàn theo `DEPOSIT_REFUND` | Hoàn cọc là khoản chi riêng, không đặt `reversal_of_payment_id` | Lược đồ thiết kế như vậy. RESOLVED 12/12/2026 |
