# 09. Quyết định kiến trúc, giả định, câu hỏi mở và rủi ro

Trạng thái: DRAFT. Mục "Cần nhóm quyết định" chỉ gồm những điểm ảnh hưởng thật tới kiến trúc, nghiệp vụ, bảo mật hoặc hợp đồng API.

## 1. Quyết định kiến trúc (ADR)

| Mã | Quyết định | Lý do | Phương án bị loại | Trạng thái |
|---|---|---|---|---|
| ADR-01 | Modular Monolith NestJS, một tiến trình (HTTP, SSE, worker, định thời); dịch vụ `ml` Python tách riêng | `[REPORT]`; quy mô siêu nhỏ, nhỏ; SSE trong bộ nhớ | Microservices; tách worker ngay từ đầu | Theo báo cáo |
| ADR-02 | Mỗi FSM là bảng hằng trong mã + một hàm `applyTransition`; service ghi CSDL | `[REPORT]` Thuật toán FSM; sinh test từ bảng; tính `allowedActions` | Workflow engine; lưu FSM trong CSDL | Đề xuất |
| ADR-03 | Lệnh ghi: `SELECT ... FOR UPDATE` theo thứ tự khóa toàn cục, so `version` với `If-Match`, cập nhật tăng `version`; `READ COMMITTED` | Loại cửa sổ giữa guard và ghi khi chạm nhiều bảng; không cần vòng thử lại `SERIALIZABLE` | Chỉ `UPDATE ... WHERE version` (thiếu cho lệnh nhiều bảng); `SERIALIZABLE` | Đề xuất |
| ADR-04 | Giữ lịch: hàng đợi pg-boss `key_strict_fifo` theo mẫu xe + exclusion constraint | `[REPORT]` BR-S35, NFR-06 | Khóa Redis; chỉ dựa vào exclusion và thử lại | Theo báo cáo |
| ADR-05 | Bảng `domain_event` ghi trong giao dịch làm nguồn SSE và `Last-Event-ID`; phát trong bộ nhớ sau cam kết | Không lệch dữ liệu và sự kiện khi tiến trình lỗi; nối lại được | Outbox relay riêng; WebSocket | Đề xuất |
| ADR-06 | OpenAPI sinh từ decorator nhưng **snapshot được duyệt trước** khi hiện thực từng module; CI chặn khác biệt chưa duyệt; bảng hình dạng từ mock làm chuẩn | Báo cáo chọn `@nestjs/swagger`; yêu cầu contract-first; tránh duy trì hai bản đặc tả | Viết tay YAML 140 endpoint trước | Đã chốt (D-06) |
| ADR-07 | Module `test-support` chỉ nạp ở môi trường test, giữ đường dẫn `/demo/*` cho E2E | Không sửa nhiều test; không lộ ở production | Viết lại E2E | Đề xuất |
| ADR-08 | Bảng kỹ thuật `stored_file` cho vòng đời tải lên (quyền, dọn mồ côi, xóa theo hạn); cột `object_key` của ERD giữ nguyên và là khóa ngoại tới `stored_file.object_key` | Một nơi kiểm quyền và vòng đời mà không đổi cột của ERD | Thay `object_key` bằng `file_id` ở mọi bảng (đề xuất cũ); chỉ dùng `object_key` không có bảng | Đề xuất (ERD-11) |
| ADR-10 | Migration đầu lấy nguyên `DACN/schema.prisma` và `02_integrity_constraints.sql` của nhóm (lược đồ theo ERD, ưu tiên hơn quyết định trước); chỉ thêm bảng, cột kỹ thuật API và NFR cần; chia việc ghi giữa trigger và ứng dụng sau khi nhóm xem lại SQL (ERD-19) | Không viết lại lược đồ nhóm đã có; một nguồn sự thật cho lược đồ | Viết lược đồ riêng; theo quyết định cũ khi trái ERD | Đã chốt 11/12/2026 23:10 (nhóm); ERD-19 chờ nhóm |
| ADR-09 | Back-end ở `backend/` cùng kho `vehicleops-webapp`, ngoài pnpm workspace của `frontend/`; chia sẻ qua `openapi.json` | Một kho cho hai thành viên; không ràng phụ thuộc | Kho riêng; gộp workspace | Đã chốt (D-02) |

## 2. Đã chốt

| Mã | Nội dung chốt | Chặn trước đây |
|---|---|---|
| D-01 | Chấp nhận: NestJS, Prisma, PostgreSQL 16 trở lên, pg-boss; class-validator; Vitest và Testcontainers; `openapi-typescript` sinh kiểu cho `packages/api-client` | P1 |
| D-02 | `vehicleops-webapp/backend/`, ngoài pnpm workspace của `frontend/`; hai bên chia sẻ qua `openapi.json` | P1 |
| D-03 | Thay bởi C-74 (11/12/2026): UUID ở CSDL và API theo ERD | WI-07 |
| D-04 | `POST /incidents/{id}/resolve`; mỗi sự cố có tối đa một khiếu nại đang mở | WI-26 |
| D-05 | Miễn `If-Match` cho `PUT /inspections/{id}`, `PUT /inspections/{id}/sections/{group}` và lệnh tạo mới; bù bằng điều kiện trạng thái, chỉ người lập, `Idempotency-Key` | WI-23 |
| D-06 | Như ADR-06; người không viết module duyệt snapshot trong pull request | P1 |
| D-07 | Kiểm phiên mỗi yêu cầu (`refresh_session` của `sid` chưa thu hồi, tài khoản `ACTIVE`), **không cache**, để khóa tài khoản và đổi vai trò có hiệu lực ngay | WI-06 |
| D-20 | `GET /terms-versions/current` trả `consentDocuments[]` (mỗi mục đích một `TermsVersion` kèm `required`, `title`, `content`, `versionNo`); khách gửi lại `{ purpose, versionNo }`. Lý do: mỗi mục đích một văn bản có phiên bản, bản ghi đồng ý trỏ đúng phiên bản đã hiển thị (thực hành ghi đồng ý theo GDPR, ICO) | C-79 |
| D-21 | Tài khoản nội bộ chưa có vai trò hoặc chi nhánh dùng được: `POST /auth/login` trả 200, `accessToken: null`, không đặt cookie, không tạo `refresh_session` (UC-02 4b). Front-end hiện NB-00d dựa vào `user.roles`, `branchIds`. OpenAPI ghi `accessToken` nullable; có test | WI-06 |
| D-22 | Refresh đồng thời: máy chủ **giữ nghiêm**, không có thời gian châm chước; dùng lại token đã thay thì thu hồi cả họ. Front-end bọc lời gọi refresh trong `navigator.locks.request('vehicleops-refresh', …)` ở `packages/api-client` để các tab cùng origin refresh lần lượt; trình duyệt không có Web Locks thì gọi như cũ | WI-06; thay đổi front-end nhỏ |
| D-23 | Phạm vi dữ liệu của ROM là các chi nhánh người đó phụ trách (`BRANCH_MANAGER`), khớp C-75 và câu "các chi nhánh được gán" của báo cáo. Giám đốc xem toàn bộ. Đơn one-way hiện với ROM của chi nhánh nhận hoặc trả. Không tách "người phụ trách" khỏi "phạm vi ROM" trong phạm vi đề tài; sửa câu "thường toàn bộ" ở CLAUDE.md 2.1 thành "các chi nhánh mình phụ trách" | WI-08, WI-10 |
| D-24 | Thư đặt lại mật khẩu và thư khóa tạm gửi qua `SMTP_URL` tới khi có WI-36; không ghi nội dung thư ra log; test dùng `memory-mailer` | WI-06 |
| D-25 | `POST /me/password`: đếm số lần sai mật khẩu hiện tại theo phiên (cột kỹ thuật trên `refresh_session`); sai 5 lần liên tiếp thì thu hồi họ phiên đó, trả 401, ghi `audit_event` `PASSWORD_CHANGE_LOCKOUT`; đúng thì đặt lại bộ đếm. Không khóa tài khoản, để người chiếm phiên không khóa được chủ tài khoản; muốn thử tiếp phải đăng nhập lại và chịu giới hạn đăng nhập | WI-06 |
| D-26 | Phạm vi P1 theo bảng "P1 chi tiết": `/events/stream` ở P7, `stored_file` ở P5, tác vụ dọn bảng kỹ thuật ở P7. Bỏ hẳn mã 409 cho khóa idempotency đang chạy: `INSERT … ON CONFLICT DO NOTHING` trong giao dịch đã làm yêu cầu trùng chờ rồi trả phản hồi đã lưu | P1 |
| D-27 | OCC dùng cột kỹ thuật `version` trong CSDL, không vẽ trên ERD (nhận xét của giảng viên); 13 bảng có `version`; `trg_zz_bump_version` tăng thay khi trigger khác sửa dòng (trừ `account`). Hàng đợi chỉ cho giữ lịch (BR-S35). Chi tiết [12](12-dong-bo-erd-12-12.md) | ERD-17 |
| D-28 | Cột kỹ thuật và bảng hạ tầng nằm ngoài ERD nghiệp vụ; backend là chủ định nghĩa bảng hạ tầng, `schema.prisma` của nhóm chép lại | ERD-17 |
| D-29 | Giấy tờ xe: mỗi loại bắt buộc có ít nhất một bản còn hiệu lực; đăng kiểm chỉ với ô tô (BR-L07); mốc ngày trả khi phân bổ xe hoặc gia hạn (C6); bản cấp ở tương lai không tính | ERD-22, WI-13, WI-24 |
| D-30 | Giờ mở cửa dùng chung mọi chi nhánh, là chuỗi cấu hình của ứng dụng khách; không thêm cột | ERD-23 |
| D-31 | Khóa tham số theo SQL của nhóm: `K` → `COMPLAINT_WINDOW_DAYS`, `T` → `HANDOVER_ACK_MINUTES` (phút) | WI-11 |
| D-32 | `hourlyRate` bắt buộc khi tạo bảng giá; bỏ mặc định 1/8 giá ngày ở máy chủ | WI-13 |
| D-33 | `reservation_request` thêm `kind`, `created_by_account_id`, `target_order_id` (đơn đầu vào của duyệt, gia hạn; `rental_order_id` chỉ là đơn kết quả của tạo); `stored_file` thêm `id` (là `fileId`), `purpose`, `status` (`PENDING_UPLOAD`, `ATTACHED`), `checksum` cho phép rỗng khi chưa tải. Chi tiết [12](12-dong-bo-erd-12-12.md) S-9, bản gửi nhóm [13-gui-nhom](13-gui-nhom/README.md) | WI-14 đến WI-18, WI-22 |
| D-34 | `ONE_WAY_FEE`: VNĐ, miền 0 đến 2.000.000, mặc định 0, khách đọc được; lấy giá trị lúc tạo đơn, ghi `price_snapshot.one_way_fee`. `[PROPOSED]`: nhóm xác nhận miền và thêm vào `tab:thamso` | WI-18 |
| D-35 | Thang Bonus-Malus (phần trăm): khởi điểm 20; duyệt các lượt thuê đã xong theo thứ tự `actual_return_at`, lượt có sự cố quy trách nhiệm +20 cho mỗi sự cố, lượt không sự cố −5; giới hạn 0 đến 100 **sau mỗi lượt** (hạng sàn, điểm sạch không để dành được). Chưa có lượt thuê xong và chưa có sự cố thì "chưa đủ dữ liệu" (không chờ duyệt, giao diện hiện rõ). Sự cố quy trách nhiệm = sự cố `CLOSED` có khoản phí `INCIDENT` số tiền > 0 trên đơn của khách, **kể cả vi phạm giao thông** (D-36); sự cố tính vào lượt thuê của đơn đó, không theo ngày đóng sự cố. `[PROPOSED]` các con số 20, +20, −5: báo cáo không nêu, nhóm xác nhận | WI-14 |
| D-36 | Vi phạm giao thông là sự cố (`incident_type = TRAFFIC_VIOLATION`, UC-21): tính vào Bonus-Malus như sự cố khác. Thời gian giữ cọc dự phòng (`HOLDBACK_RATE`, `HOLDBACK_DAYS`) là để chờ kết quả phạt: tiền phạt ROM đã duyệt trừ vào khoản đang giữ (D08 HOLDBACK → SETTLING); vượt khoản giữ thì ghi công nợ (D07, D13). Chưa hoàn phần giữ khi còn vi phạm `RECORDED`, `VERIFIED`, `PROPOSAL` của đơn (guard D09, D14, D15). Người dùng chốt 12/12/2026 | WI-14, WI-26, WI-20 |
| D-37 | ROM hủy đơn (QT-14) bắt buộc chọn nguyên nhân: `FACILITY` (từ phía cơ sở) thì hoàn toàn bộ cọc, không xét mốc H (BR-L08); `CUSTOMER_REQUEST` thì theo BR-P02 như khách tự hủy. Không có mặc định. Khách và NVVH luôn theo BR-P02; NVVH gặp lỗi phía cơ sở thì đổi xe hoặc báo ROM. `cause` lưu ở `payload` của `audit_event`, không thêm cột. Đã cập nhật báo cáo (R05, BR-P02, UC-07 luồng 1a, bảng API) và Figma QT-14c ngày 12/12/2026 | WI-18 |
| D-38 | Kho đối tượng dev và test dùng image `cgr.dev/chainguard/minio` (ghim digest) vì `minio/minio` không còn phát hành công khai; vẫn là MinIO, giao thức S3. Ở dev chạy `user: root` để ghi được volume. Production: bucket do hạ tầng cấp, bật mã hóa phía máy chủ. `[PROPOSED]` | WI-22 |
| D-39 | Bản hợp đồng đã ký lưu dạng văn bản thuần (không phải PDF); PDF làm sau nếu cần in. `[PROPOSED]` | WI-22 |
| D-40 | Giấy tờ khi giao xe (TN-06): thêm số giấy tờ (bắt buộc), hạng GPLX (bắt buộc với GPLX), ngày sinh (chỉ khi hồ sơ chưa có, ghi lưu vết). NVVH chỉ tích "khớp người" (`identity_match`); "đủ tuổi" (`age_ok`) và "đúng hạng" (`license_class_checked`) do máy chủ tính từ ngày sinh, hạng, hạn GPLX và loại xe của đơn, tuổi tối thiểu theo hạng mẫu xe yêu cầu (BR-L03: 16 với xe gắn máy, 18 với A1, A, B), không đạt thì 422 (`UNDERAGE`, `LICENSE_CLASS_INSUFFICIENT`, `LICENSE_EXPIRED`). Số giấy tờ mã hóa tất định (kiểu SIV: IV = 12 byte đầu HMAC-SHA256 của số đã chuẩn hóa, AES-256-GCM) để tìm khách theo số giấy tờ (UC-10 bước 1) mà không thêm cột; khóa `IDENTITY_DOC_KEY` trong `.env`. Chi tiết [06](06-bao-mat-va-tich-hop.md) mục 4.1 | WI-23 |
| D-41 | R06 (không đến nhận) chỉ chạy khi khách chưa có mặt: bỏ qua đơn đã có giấy tờ người thuê gắn với đơn (tín hiệu chính, vì TN-06 cần mạng) hoặc có biên bản `PICKUP` chưa hủy (tín hiệu phụ, biên bản có thể còn nằm ngoại tuyến). Đơn bị bỏ qua không tự chuyển trạng thái: hiện ở Việc hôm nay; chạm giờ nhận của đơn kế tiếp trên cùng xe thì vào Hộp thư ROM. Khách có mặt nhưng giấy tờ không đạt: NVVH hủy theo R05 (G1-2), áp chính sách hủy. Kiểm trong giao dịch có khóa đơn. `[PROPOSED]` diễn giải BR-P02 "khách không đến"; nhóm cân nhắc thêm điều kiện vào R06 và BR-P02 của báo cáo | WI-18, WI-30 |
| D-42 | Tiền thuê thu tại quầy trước khi giao xe, cọc giữ nguyên làm bảo đảm. Số phải thu = `rental_amount + one_way_fee` của Price Snapshot. `POST /payments/cash { purpose: RENTAL }` tạo trong một giao dịch một `order_charge` loại `OTHER` (không căn cứ) và một `payment` `CHARGE_PAYMENT` cùng số tiền; ERD không đổi. Phân biệt với phí trễ (cũng `OTHER`) theo thời điểm: khoản `OTHER` tạo khi đơn còn `CONFIRMED` (trước `actual_pickup_at`) là tiền thuê, mỗi đơn tối đa một khoản; khoản `OTHER` tạo ở R12 là phí trễ. API trả `kind` `RENTAL` hoặc `LATE_FEE` suy ra theo quy tắc này (lệch thì 422 `AMOUNT_MISMATCH`). Guard V04/R07 thêm "tiền thuê đã thu đủ" (`RENTAL_FEE_NOT_PAID`, nhãn "Chưa thu tiền thuê"). Khách đặt trực tuyến cũng trả tiền thuê tại quầy (VNPay chỉ cho cọc). Phí gia hạn (`order_charge` `EXTENSION`, đã có) và phí trễ (`OTHER`) trả tại quầy khi trả xe hoặc trừ vào cọc ở R12 nếu chưa trả. Trả sớm không hoàn tiền thuê. `[PROPOSED]` | FR-33, BR-L08 |
| D-43 | Giữ cọc khi còn sự cố chưa xong: ở R12, nếu đơn còn sự cố (mọi loại) ở `RECORDED`, `VERIFIED`, `PROPOSAL` hoặc `DISPUTED`, D06 không hoàn phần vượt tỷ lệ giữ mà giữ toàn bộ số dư. D08/D13 áp dụng cho mọi sự cố của đơn chuyển `PROCESSED` (không chỉ vi phạm giao thông); sau khấu trừ, nếu không còn sự cố mở thì hoàn phần vượt tỷ lệ giữ. D09, D14, D15 chờ không còn sự cố mở nào. Mốc `holdback_until` giữ nguyên; quá mốc mà sự cố còn mở thì chỉ chờ, không thêm loại mục Hộp thư (sự cố đã hiện cho ROM qua hạn xác minh V, đề xuất và khiếu nại). Khách thấy "Giữ cọc dự phòng" kèm dòng "Đang chờ xử lý sự cố". `[PROPOSED]` | BR-S16, S17, S19, P05 |
| D-44 | Mức năng lượng cho C2 không lưu trên `vehicle` (ERD không đổi): NVVH đo lúc kiểm tra sẵn sàng (sau khi sạc, đổ xăng) và gửi `energyLevel` kèm `POST /vehicles/{id}/readiness-checks`; máy chủ so với `ENERGY_MIN`, lưu kết quả vào `c2_energy`, giá trị đo ghi trong `audit_event`. Đúng với báo cáo (C2: "NVVH ghi chỉ số"). `GET` để trống C2 đến khi NVVH nhập. Mức năng lượng lúc giao xe lấy từ biên bản bàn giao (`inspection.energy_level`), không lấy từ lần kiểm tra sẵn sàng. `[PROPOSED]` | BR-S04, S05 |
| D-45 | Hủy đơn đã thu tiền thuê (R05 trước bàn giao): hoàn đủ tiền thuê tại quầy bằng `payment` `CHARGE_PAYMENT` chiều `OUT`, `reversal_of_payment_id` trỏ khoản thu, vào Cash Float của ca đang mở; `order_charge` chuyển `status = REFUNDED`; cọc theo chính sách hủy (BR-P02, D-37). Hoàn trong cùng giao dịch với R05, thiếu ca đang mở thì 422 `NO_OPEN_SHIFT`. TN-19 thu tiền thuê sau khi giấy tờ đạt (TN-06) để giảm số ca phải hoàn. `[PROPOSED]` | BR-P02, FR-33 |
| Q-01 | Tiền thuê: ngày đủ 24 giờ × `daily_rate`; giờ lẻ (làm tròn lên) ≤ M thì × `hourly_rate`, không vượt `daily_rate`; > M thì tính thêm một ngày | WI-18 |
| Q-02 | Phí trễ: cùng công thức với phần trễ sau ân hạn G phút, đơn giá theo Price Snapshot, không có hệ số phạt | WI-18 |
| Q-04 | Hoàn tiền tự động qua API hoàn tiền của VNPay (toàn phần hoặc một phần); `FAILED` thì báo ROM, ROM hoàn bằng chuyển khoản và ghi mã chứng từ; cọc tiền mặt hoàn tại quầy | WI-20 |

## 3. Cần nhóm quyết định

| Mã | Câu hỏi | Khuyến nghị | Ảnh hưởng nếu chậm | Chặn |
|---|---|---|---|---|
| D-08 | Phân loại tham số chốt theo đơn và áp dụng tức thời ([05](05-fsm-va-nghiep-vu.md#10-tham-số-chính-sách-áp-dụng-tức-thời-hay-chốt-theo-đơn))? Cách lưu đã theo ERD: đọc tham số có hiệu lực tại mốc, không thêm cột hạn | Như bảng | Có thể áp chính sách hồi tố | WI-15 |
| D-09 | Xe mới tạo ở `OUT_OF_SERVICE` rồi V01 (như mock) hay tạo thẳng `AVAILABLE`? `schema.prisma` của nhóm đặt mặc định `INACTIVE`, không thuộc FSM (ERD-20) | Như mock: mọi xe vào khai thác đều qua V01 có kiểm giấy tờ (trigger `trg_vehicle_available_docs` của nhóm cũng kiểm khi chuyển `AVAILABLE`) | — | WI-13 |
| D-10 | Thời hạn refresh token: 7 ngày với khách, 12 giờ với nội bộ? | Có | — | WI-06 |
| D-11 | Ngưỡng km cờ đến hạn bảo dưỡng: hằng số cấu hình hay tham số chính sách của Giám đốc? | Hằng số cấu hình vì FR-19 không liệt kê; nếu muốn Giám đốc chỉnh thì bổ sung FR-19 và `tab:thamso` | — | WI-28 |
| D-12 | Nhận lại xe sớm có giải phóng phần lịch còn lại không (thu hẹp hold)? | Có, giải phóng tới `actual_return_at + đệm` | Mất khả năng cho thuê lại phần lịch còn lại | WI-23 |
| D-13 | `id` của phiên bản văn bản (PolicyVersion là thực thể yếu, khóa (`policy_id`, `version_no`)) trên API có dạng `{policyId}:{versionNo}`? | Có; trùng định dạng SQL của nhóm dùng khi ghi lưu vết | Đường dẫn `/terms-versions/{id}` chưa cố định | WI-12 |

Các xung đột phát sinh khi làm theo ERD (ERD-07, 08, 10, 13, 14, 15, 16, 17 mức lớn; ERD-09, 12, 18, 20 mức nhỏ) và lỗi SQL nhóm xem lại (ERD-19, 21) ghi ở [10 mục 7](10-erd-discrepancy-register.md#7-áp-dụng-theo-erd-và-xung-đột-cần-báo-nhóm), không chép lại ở đây.

## 4. Câu hỏi nghiệp vụ còn mở

| Mã | Câu hỏi | Giả định tạm thời | Nơi cần ghi khi chốt |
|---|---|---|---|
| Q-03 | Như D-12 | — | — |
| Q-05 | AC-13 "người trả xe" là khách hay nhân viên nhận lại? | Trả cả `customerName`, `returnedByName` | CLAUDE.md AC-13 |
| Q-06 | ROM duyệt đơn chờ duyệt có được chọn mẫu xe thay thế (FR-29)? Thân lệnh `approve` có `vehicleModelId`? | Kiểm mã QT-02; nếu có thì nhận trường tùy chọn | Phụ lục API |
| Q-07 | Như D-09 | — | — |
| Q-08 | Khách rút đồng ý `AI_PERSONALIZATION` thì có tính điểm rủi ro không (BR-L11 nêu đánh giá rủi ro trong mục đích xin đồng ý)? | Không dùng cho gợi ý; điểm rủi ro theo Bonus-Malus từ lịch sử nội bộ vẫn tính | BR-L11, FR-16 |
| Q-09 | Công thức chi tiết từng KPI của QT-18 (doanh thu ghi nhận lúc nào, tỷ lệ sử dụng theo giờ hay ngày, ngưỡng bất thường) | Theo FR-20 và mock | FR-20 |
| Q-10 | Kết quả phạt nguội đến **sau** khi đã hết thời gian giữ cọc và đã hoàn phần giữ (D09): thu thế nào? Cọc đã đóng nên không trừ được, cũng không quay lại DEBT | Vẫn ghi sự cố và khoản phí (tính vào Bonus-Malus); ROM liên hệ khách thu ngoài hệ thống, ghi chú vào sự cố; không mở lại cọc | 05 Deposit FSM, UC-21 |

## 5. Giả định đang dùng

| Mã | Giả định | Căn cứ |
|---|---|---|
| A-01 | Một máy chủ, một bản API | `[REPORT]` Docker Compose một máy chủ |
| A-02 | Tối đa vài chục chi nhánh, vài trăm xe, hàng chục nghìn đơn mỗi năm | `[REPORT]` Yêu cầu dữ liệu |
| A-03 | Chưa có dữ liệu thật cần di chuyển | Chưa có back-end |
| A-04 | `demo-api` vẫn là hợp đồng tham chiếu cho tới khi OpenAPI được duyệt | CLAUDE.md 12.3 |
| A-05 | `DACN/chapters` (bản 22:35 ngày 11/12/2026) là báo cáo hiện hành; ERD, `schema.prisma`, SQL ràng buộc (22:36–22:50) mới hơn và là nguồn lược đồ. Phụ lục báo cáo chưa đồng bộ `staff_code`, `demand_forecast` với ERD mới | Thời điểm sửa tệp |

## 6. Rủi ro

| Mã | Rủi ro | Khả năng | Ảnh hưởng | Giảm thiểu |
|---|---|---|---|---|
| R-01 | Nhóm chậm xử lý phần còn lại của ERD (ERD-17 `version`, ERD-14 ODO) và lỗi SQL (ERD-19, 21) | Trung bình | 8 hạng mục CONDITIONAL | Làm trước các hạng mục READY |
| R-02 | Không đưa được tác vụ pg-boss vào giao dịch Prisma | Đã loại trừ | Mất tính nguyên tử giữa lệnh và tác vụ | Đã kiểm chứng (spike P1-5, 12/12/2026): đưa được. pg-boss 12 nhận `db` tùy chỉnh `executeSql` chạy trên client giao dịch Prisma (`$queryRawUnsafe`); `test/pgboss-spike.test.ts`: rollback thì tác vụ mất, commit thì tác vụ có. Không cần bảng `pending_job`. Ứng dụng chạy `migrate: false` bằng tài khoản không có quyền DDL; schema `pgboss` cài ở bước migrate (`scripts/install-queue`). Phương án dự phòng (`pending_job`) không còn cần. |
| R-03 | Tác vụ lỗi làm khóa `key_strict_fifo` của mẫu xe bị chặn | Trung bình | Không đặt được mẫu xe đó | Kết quả nghiệp vụ không ném lỗi; bộ giám sát `getBlockedKeys` |
| R-04 | Giao dịch tương tác Prisma vượt thời gian chờ mặc định (5 s) | Trung bình | Lệnh lớn (K04 nhận lại) thất bại | Đặt `timeout` riêng; không gọi dịch vụ ngoài trong giao dịch |
| R-05 | Lệch hình dạng phản hồi so với kiểu viết tay | Cao | Lỗi giao diện khi chuyển | Bảng hình dạng P0, test hợp đồng, E2E |
| R-06 | Tài liệu VNPay khác mô tả trong báo cáo | Trung bình | IPN sai | Đối chiếu tài liệu chính thức trước P4; thử sandbox |
| R-07 | Chất lượng LLM với mô tả tiếng Việt chưa đo | Trung bình | Đề xuất kém | Luật nền làm sàn; ROM quyết định; PT-4 |
| R-08 | Nhiều bản API trong tương lai làm SSE trong bộ nhớ không đủ | Thấp | Mất sự kiện thời gian thực | `LISTEN/NOTIFY` khi cần; client có hỏi lại 60 giây |
| R-09 | Lịch sử thống nhất thiếu các mục 19.15, 19.17, 19.19, 19.23, 19.26 (tệp tự ghi chú) | Đã xảy ra | Có thể sót quyết định | Hỏi agent front-end bổ sung trước P0 kết thúc |
| R-10 | ERD, `schema.prisma`, SQL của nhóm và báo cáo bị sửa riêng rẽ, lệch nhau (đã xảy ra: kiểu khóa, kiểu tiền, cột `version`, số ROM mỗi chi nhánh) | Cao | Migration theo một nguồn, báo cáo và API theo nguồn khác | Mỗi lần nhóm sửa: đối chiếu theo [10 mục 5](10-erd-discrepancy-register.md#5-quy-trình-đối-chiếu-khi-erd-mới-được-chốt), lưu bản trích ở `erd-snapshots/`; quyết định đã chốt chỉ đổi khi nhóm xác nhận |
| R-11 | Front-end và mock còn theo hợp đồng cũ sau C-74 đến C-82 | Chắc chắn | E2E hiện có không chạy với back-end thật | Cập nhật front-end, mock theo `lich-su-thong-nhat.md` 19.34 trước khi chuyển từng ứng dụng (P8); bảng hình dạng P0 ghi theo hợp đồng mới |
