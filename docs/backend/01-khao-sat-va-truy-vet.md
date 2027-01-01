# 01. Khảo sát kho mã và truy vết yêu cầu

Trạng thái: DRAFT, lập ngày 11/12/2026. Nhãn nguồn theo [README](README.md#nhãn-nguồn).

## 1. Phạm vi đã khảo sát

### 1.1. Nguồn đã đọc

| Nguồn | Đường dẫn thực tế | Trạng thái | Phát hiện chính | Ảnh hưởng tới back-end |
|---|---|---|---|---|
| Đặc tả front-end | `vehicleops-webapp/CLAUDE.md` (1027 dòng) | Đọc toàn bộ | Năm phân hệ, bảy FSM, ma trận quyền rút gọn, quy ước API (Mục 11 đến 13), tham số chính sách (Mục 1.5) | Là bản tóm tắt tin cậy nhất của hợp đồng đang dùng; nhiều điểm là `[PROPOSED]` chưa vào báo cáo |
| Lịch sử thống nhất | `docs/uiux/lich-su-thong-nhat.md` (C-01 đến C-73) | Đọc toàn bộ | Quyết định về mock, `allowedActions`, SSE hai loại sự kiện, C-60, C-61, C-66, C-68, C-70 | Nhiều hành vi phải giữ nguyên ở back-end thật; một số mục 19.15, 19.17, 19.19, 19.23, 19.26 bị thiếu trong tệp (tệp tự ghi chú) |
| Nhật ký triển khai | `docs/nhat-ky-trien-khai.md` | Đọc mục lục và các ghi chú vấn đề | Phase 0 đến 6 của front-end đã Tested; kiểu dữ liệu viết tay theo mock | Back-end phải tương thích với kiểu viết tay cho tới khi chuyển sang kiểu sinh từ OpenAPI |
| README, hướng dẫn chạy | `README.md`, `HUONG_DAN_CHAY_VA_DEMO.md` | Đọc README | 296 test đơn vị, 112 ca E2E, 5 ca PWA chạy trên mock | Bộ E2E là bộ hồi quy chính khi thay mock |
| Mock API | `demo-api/` (server.js 1136 dòng, domain.js, extra-*.js, demo.js, README.md 234 dòng) | Đọc README toàn bộ; đọc có chọn lọc mã (If-Match, sections, CORS) | Dạng thân yêu cầu và phản hồi thực tế; nhiều endpoint ngoài Phụ lục API; hằng số đơn giản hóa | Nguồn bằng chứng về hợp đồng; không dùng làm kiến trúc |
| Báo cáo, Chương 4 | `DACN/chapters/04_hethongdexuat.tex` | Đọc: bảng trạng thái và bảng chuyển trạng thái của bảy FSM, toàn bộ BR-S, BR-L, BR-P, FR-01 đến FR-34, NFR-01 đến NFR-14, bảng tham số `tab:thamso` | Mã chuyển trạng thái V01–V16, R01–R13, K01–K07, I01–I07, M01–M08, D01–D15, H01–H07 | Nguồn chính của nghiệp vụ |
| Báo cáo, Chương 5 | `DACN/chapters/05_phantichthietke.tex` | Đọc: Giải pháp công nghệ, AI (lựa chọn), Kiến trúc (a) đến (f), Thiết kế CSDL, Thiết kế API | Stack đã chốt: NestJS, PostgreSQL, Prisma, pg-boss, MinIO, Argon2, CASL, Nodemailer, Docker Compose, FastAPI cho ML | Baseline công nghệ |
| Phụ lục API, lược đồ quan hệ | `DACN/chapters/11_phuluc.tex` | Đọc bảng endpoint đầy đủ, 59 bảng, ràng buộc bổ sung | 109 dòng endpoint; lược đồ thiếu một số trường front-end đang dùng | Cơ sở của API inventory và thiết kế CSDL |
| Prototype kỹ thuật | `DACN/chapters/06_hienthuckiemthu.tex` | Đọc bảng PT-1 đến PT-4 | PT-1 (đặt xe, giữ lịch), PT-2 (ngoại tuyến), PT-3 (FSM, OCC, lưu vết), PT-4 (RP-01) | Tiêu chí nghiệm thu của Phase 1 đến 6 |
| ERD draw.io | `DACN/vehicleops_chen_erd.drawio.xml` (lần 1: 15 trang; lần 2, 22:36 ngày 11/12: 14 trang gồm 7 trang ERD và 7 trang Mapping) | Trích văn bản toàn bộ bằng script; bản trích lần 2 lưu ở `erd-snapshots/` | Lần 2: `DIRECTOR` tách ROM, `staff_code`, dự báo hai mức, mốc xóa ảnh giấy tờ, quy tắc hạng GPLX theo luật 2024, "đúng 1 BRANCH_MANAGER" | Đối chiếu ở [10](10-erd-discrepancy-register.md) mục 6 |
| Lược đồ vật lý của nhóm | `DACN/schema.prisma` (59 model), `DACN/02_integrity_constraints.sql` (1.185 dòng), lưu 22:50 ngày 11/12 | Đọc toàn bộ | UUID cho mọi khóa, tiền `Decimal(14,2)`, `version` chỉ ở hai bảng, nhiều trigger kiểm liên bảng và vài trigger ghi dữ liệu ngầm | Gốc của migration đầu sau khi áp ERD-15 đến ERD-21 |
| Front-end | `frontend/packages/api-client`, `offline`, `domain`, các `apps/*/src` | Đọc `client.ts`, `error.ts`, `events.ts`, `queue.ts`; quét toàn bộ lời gọi API bằng script | 172 cặp phương thức và đường dẫn; hàng đợi ngoại tuyến không gửi `If-Match`; 42 tệp hiển thị `id` như mã nghiệp vụ | Ràng buộc tương thích cứng |
| E2E | `frontend/e2e/*.spec.ts`, `helpers.ts`, `playwright.config` | Đọc helpers và cấu hình | Dùng token cố định `kh1`, `/demo/reset`, `/demo/scenarios/*`, `/demo/vnpay/pay` | Cần test harness thay cho `/demo/*` |
| Tài liệu tham khảo bên ngoài | Tài liệu pg-boss về `key_strict_fifo` | Đã xác minh | Chính sách tồn tại; chặn cả khóa khi có tác vụ lỗi | Khẳng định thiết kế hàng đợi giữ lịch của báo cáo khả thi |

### 1.2. Nguồn chưa đọc hoặc chỉ đọc một phần

| Nguồn | Lý do | Phần bị ảnh hưởng |
|---|---|---|
| Chương 5, Mô hình hóa tương tác (đặc tả UC-01 đến UC-31, dòng 363 đến 1426) | Khối lượng lớn; đã dùng bảng FSM và FR thay thế | Luồng ngoại lệ chi tiết của từng UC; được đánh dấu `[UNCONFIRMED]` ở những chỗ suy ra |
| Chương 5, lược đồ lớp, lược đồ tuần tự, Thiết kế mô hình AI, Thiết kế test case | Chỉ đọc mục lục | Đặc trưng RP-02, giao thức đánh giá AI; không ảnh hưởng tới API |
| Chương 4, User Story, Ma trận truy vết đầy đủ | Đọc dòng FR-32 trong ma trận | Truy vết TC đầy đủ cần đọc lại khi viết test |
| `docs/uiux/dac-ta-man-hinh-*.md`, `luong-nguoi-dung.md`, `danh-muc-man-hinh.md` | Không cần cho hợp đồng API vì đã có mã front-end thực tế | Không |
| `DACN/thiet-ke-chung/test-case/*.md`, `thiet-ke-chung/api/ke-hoach-thiet-ke-api.md` | Chưa đọc | Có thể chứa chi tiết test case; cần đọc ở Phase 0 khi lập bộ test |
| Ảnh ERD (`.png`, `.pdf`) | Chỉ trích văn bản từ `.xml` | Không tìm thấy nguyên văn chú thích "Giám đốc (ROM)" trong `.xml`; ERD-01 dựa vào ghi chú "Role ROM soạn PolicyVersion" tìm được |
| Thư mục `DACN/VehicleOps-report-cap-nhat-2026-12-10/` | Chỉ có `chapters/` cùng tên tệp; chưa so khác biệt từng tệp | Nếu đây là bản mới hơn thì cần đối chiếu lại Chương 4, 5, 11 |

Kết luận: các bảng FSM, BR, FR, NFR, tham số, công nghệ, API và lược đồ quan hệ đã đọc đủ để lập kế hoạch. Không có tài liệu nào thiếu ở mức chặn toàn bộ kế hoạch.

## 2. Truy vết yêu cầu sang module

Chi tiết module ở [02-kien-truc-backend.md](02-kien-truc-backend.md#4-ranh-giới-module).

| Nhóm FR | FR | Module chính | Nguồn |
|---|---|---|---|
| 1. Phương tiện | FR-01, FR-02, FR-03, FR-34 | `fleet` (FR-02 ở `inspection`, FR-34 ở `reporting`) | `[REPORT]` `tab:module` |
| 2. Đơn thuê | FR-04, FR-05, FR-06, FR-32 | `rental` | `[REPORT]` |
| 3. Kiểm tra, bàn giao | FR-07, FR-08, FR-09 | `inspection` | `[REPORT]` |
| 4. Sự cố, vi phạm | FR-10, FR-11, FR-12 | `incident`, `ai` | `[REPORT]` |
| 5. Bảo dưỡng, bàn giao ca | FR-13, FR-14 | `maintenance`, `shift` | `[REPORT]` |
| 6. Tiền | FR-15, FR-25, FR-33 | `finance` | `[REPORT]` |
| 7. AI | FR-16, FR-17 | `ai` (đọc), dịch vụ `ml` | `[REPORT]` |
| 8. Tài khoản, cấu hình | FR-18, FR-19, FR-21, FR-28, FR-31 | `identity`, `policy` | `[REPORT]` |
| 9. Báo cáo, phân công | FR-20, FR-31, FR-34 | `reporting`, `identity` (phân công) | `[REPORT]` |
| 10. Khách hàng | FR-21 đến FR-28 | `identity`, `rental`, `finance`, `notification` | `[REPORT]` |
| 11. Chờ duyệt, one-way | FR-29, FR-30 | `rental` | `[REPORT]` |
| NFR-01, 02 | Cô lập chi nhánh, khách | Nền `access` | `[REPORT]` |
| NFR-03 | Mã hóa, xóa ảnh giấy tờ | `files`, `identity` | `[REPORT]` |
| NFR-04 | Lưu vết append-only | Nền `audit` | `[REPORT]` |
| NFR-05 | Ngoại tuyến | `inspection`, `incident`, nền `idempotency` | `[REPORT]` |
| NFR-06 | Nguyên tử, OCC, không trùng lịch | Nền `fsm`, `rental` | `[REPORT]` |
| NFR-07, 12 đến 14 | AI an toàn khi lỗi | `ai` | `[REPORT]` |
| NFR-08 | P95 ≤ 2 s | Chỉ mục, truy vấn | `[REPORT]` |
| NFR-09 | Diff và đối soát độc lập nguồn | `inspection`, `incident` | `[REPORT]` |
| NFR-10 | Tham số không cần triển khai lại | `policy` | `[REPORT]` |

## 3. Phân loại hành vi của mock

| Hành vi | Loại | Cách xử lý ở back-end thật |
|---|---|---|
| Đường dẫn, phương thức, tên trường, `{ items, meta }`, `allowedActions`, `blockedActions`, ETag `"v<n>"` | Hợp đồng đang dùng | Giữ nguyên (xem [04-hop-dong-api.md](04-hop-dong-api.md)) |
| Mã chuyển trạng thái trong nhật ký (đã đối chiếu báo cáo ngày 06/12) | Quy tắc nghiệp vụ | Giữ nguyên |
| Kiểm tra sẵn sàng: máy chủ tính C2, C4, C5, C6 (19.11) | Quy tắc nghiệp vụ đã quyết định | Giữ nguyên |
| θ áp cho mọi kênh (C-70) | Quy tắc nghiệp vụ đã quyết định | Giữ nguyên |
| Khiếu nại chỉ điều chỉnh giảm (19.16) | Quyết định của mock, chưa có trong báo cáo | Giữ, đánh dấu cần cập nhật UC-20 |
| `totalAmount` của báo giá = tiền thuê + tiền cọc | Quyết định tương thích với front-end | Giữ |
| Hằng số giữ cọc dự phòng 20%, 7 ngày; phí trả trễ 10% giá ngày mỗi giờ | Đơn giản hóa để demo, trái báo cáo | Thay bằng tham số chính sách (30%, 15 ngày) và đơn giá từ Price Snapshot |
| Cờ đến hạn bảo dưỡng 3.000 km, 5.000 km | Quyết định của mock, chưa vào FR-19 | Hằng số cấu hình; xem D-11 ở [09](09-quyet-dinh-va-van-de-mo.md) |
| Token cố định (`kh1`, `rom1`...), header `X-Active-Role` | Không an toàn nếu đưa vào production | Không có trong production; chỉ test harness |
| CORS cho mọi `Origin` kèm credentials | Không an toàn | Danh sách origin cho phép theo môi trường |
| `/demo/*` (reset, clock, scenarios, vnpay, storage, password-reset-token, terms/publish) | Chỉ phục vụ demo | Thay bằng module kiểm thử chỉ nạp khi `NODE_ENV=test` |
| `paymentId` bí danh của `id` | Tạm thời | Bỏ (C-19.10) |
| Đồng hồ giả lập chạy tác vụ định thời | Chỉ phục vụ demo | Back-end dùng `Clock` tiêm được, test dùng đồng hồ giả |
| Một tiến trình, dữ liệu trong bộ nhớ, `Map` idempotency | Kiến trúc demo | Thay bằng PostgreSQL |

## 4. Sổ mâu thuẫn và khoảng trống (ngoài ERD)

Các mâu thuẫn của ERD nằm riêng ở [10-erd-discrepancy-register.md](10-erd-discrepancy-register.md).

| ID | Báo cáo hoặc API | Front-end | Mock | Lịch sử thống nhất | Đề xuất xử lý | Ảnh hưởng | Trạng thái |
|---|---|---|---|---|---|---|---|
| BE-C01 | Phụ lục: `POST /incidents/{id}/disputes/{disputeId}/resolve` (I06) | Gọi `POST /incidents/{id}/resolve` | Có `/incidents/{id}/resolve` | 19.16 dùng `/resolve` | Lấy `/incidents/{id}/resolve` làm đường dẫn chính thức (mỗi sự cố có tối đa một khiếu nại đang mở); cập nhật Phụ lục | Không đổi front-end | Đã chốt (D-04) |
| BE-C02 | "Mọi lệnh ghi phải gửi `If-Match`", 428 nếu thiếu | Hàng đợi ngoại tuyến gửi `PUT /inspections/{id}`, `PUT /inspections/{id}/sections/{group}`, `POST /incidents` chỉ kèm `Idempotency-Key` | Không bắt `If-Match` ở các lệnh này | C-23, 19.13 | Miễn `If-Match` cho ba lệnh ghi quan sát tại chỗ; bù lại bằng điều kiện trạng thái (`IN_PROGRESS`), chủ sở hữu bản nháp (người lập) và `Idempotency-Key` bắt buộc. Nếu client gửi `If-Match` thì vẫn kiểm | Không đổi front-end; cần ghi vào báo cáo | Đã chốt (D-05) |
| BE-C03 | Phụ lục không có | Đang dùng | Có | 19.8 đến 19.32 | Đưa vào OpenAPI và Phụ lục: `POST /auth/switch-role`, `GET /assignable-users`, `GET /files/{id}`, `GET /terms-versions/current`, `GET /rental-orders/{id}/vehicle-swap-options`, `POST /maintenance-orders/{id}/decision`, `POST /vehicles/{id}/maintenance-deferral`, `POST /deposits/{id}/reminders`, `POST /accounts/{id}/password-reset`, `GET /vehicles/{id}/readiness-checks`, `GET /maintenance-orders(/{id})`, `GET /deposits/{id}`, `GET /integrations`, `GET /branches/{id}`, `GET /vehicle-models/{id}`, `GET /vehicles/{id}/cleaning-checklist` (16 nhóm) | Không | Confirmed (C-xx) |
| BE-C04 | Báo cáo: OpenAPI sinh từ decorator (`@nestjs/swagger`) | Kiểu viết tay | Không có OpenAPI | 19.29 C-69 "đưa vào khi viết OpenAPI" | Xem ADR-06 ở [09](09-quyet-dinh-va-van-de-mo.md): snapshot OpenAPI được duyệt trước khi hiện thực mỗi module, sinh từ mã nhưng so với snapshot trong CI | Quy trình | Đã chốt (D-06) |
| BE-C05 | Khóa chính UUID | 42 tệp hiển thị `id` như mã nghiệp vụ (`Đơn {o.id}`), đường dẫn dùng mã | Mã dạng `DT-1027`, `SC-089`, `NV-0001` | C-52: mã nhân viên là `id` | Xem D-03: mã công khai dạng tiền tố là định danh API | Nếu chọn UUID thuần thì phải sửa 42 tệp | Thay bởi quy tắc "theo ERD" (UUID, 11/12 23:10); xung đột với `id` trên API: ERD-15 |
| BE-C06 | Giữ cọc dự phòng 30%, 15 ngày (tham số) | Hiển thị theo API | 20%, 7 ngày cứng trong `domain.js` | README mock "Giới hạn đã biết" | Dùng tham số; cập nhật kịch bản E2E dựa trên số ngày (ví dụ kịch bản công nợ quá hạn 9 ngày) | E2E có thể phải đổi mốc thời gian | Confirmed theo báo cáo |
| BE-C07 | BR-P03: phí trễ theo giờ, quá M giờ tính một ngày | Hiển thị theo API | Như công thức chốt | Cùng công thức tiền thuê cho phần trễ sau G phút, đơn giá theo Price Snapshot | Hàm thuần trong `rental/pricing.policy.ts`, test theo bảng | Không đổi front-end | Đã chốt (Q-02) |
| BE-C08 | Báo cáo không quy định công thức tiền thuê (giờ, ngày, làm tròn) | Hiển thị thời gian tính tiền (ngày, giờ lẻ), đơn giá ngày và giờ, `rentalAmount` | Như công thức chốt | Ngày đủ 24 giờ × giá ngày; giờ lẻ ≤ M × giá giờ, không vượt giá ngày; > M thêm một ngày | Hàm thuần trong `rental/pricing.policy.ts`, test theo bảng | Hiển thị giờ lẻ và giá giờ (đã làm) | Đã chốt (Q-01) |
| BE-C09 | Mật khẩu nội bộ tối thiểu 15 ký tự (C-16, AC-26) | KH-19 kiểm 8 ký tự cho khách | Chỉ kiểm 8 ký tự cho mọi tài khoản | C-16 | Back-end kiểm theo `aud`: 8 với khách, 15 với nội bộ | Cần kiểm lại form đổi mật khẩu nội bộ nếu có | Confirmed |
| BE-C10 | Báo cáo: `/me/deductions` (FR-26) | Không có màn nào gọi | Có | — | Giữ endpoint vì có trong Phụ lục; ưu tiên thấp | Không | Confirmed |
| BE-C11 | AC-13 "người trả xe" | Dùng `customerName` và `returnedByName` | Trả cả hai | Chốt 01/01/2027 | `returnedByName` là người trả xe, thêm `receivedByName` | Không | Closed |
| BE-C12 | Phụ lục: "mỗi chi nhánh đang hoạt động có đúng một người quản lý" | `managers[]` | Nhiều ROM mỗi chi nhánh | C-54 | Xem ERD-08 | — | Theo ERD (đúng một ROM, 11/12 23:10); trái báo cáo và C-54, đã báo nhóm (ERD-08) |
| BE-C13 | FR-29: ROM có thể chọn mẫu xe cùng loại khi duyệt | Màn QT-02 | Chưa rõ thân lệnh `approve` có nhận mẫu thay thế | — | Kiểm lại mã QT-02 và mock ở Phase 3; nếu cần, `approve` nhận `vehicleModelId` tùy chọn | Có thể thêm trường tùy chọn | Open (Q-06) |
| BE-C14 | Báo cáo: refresh token cookie httpOnly | Năm ứng dụng trên `localhost` dùng chung cookie `refresh_token` (README khuyên dùng trình duyệt riêng) | Một tên cookie | 11.1: hai origin ở production | Production: khách và nội bộ ở hai host khác nhau nên cookie tách tự nhiên; dev: giữ khuyến nghị. Không đổi tên cookie | Không | Proposed |
| BE-C15 | Báo cáo: "lớp vào API xác thực token" | — | — | — | Nginx chỉ định tuyến; xác thực JWT trong NestJS để có một nơi kiểm tra | Không | Proposed |
| BE-C16 | Phụ lục TC-VEH-044 bắt đầu ở OVERDUE nhưng ghi R10. Chương 4 quy định OVERDUE → RETURNED là R11 | — | — | D-47 | [PROPOSED] Sửa mã trong ca thử thành R11, giữ thời điểm thu hồi | Back-end đã ghi R11 cho OVERDUE | Chờ người dùng sửa báo cáo Đã sửa báo cáo 12/12/2026: TC-VEH-044 ghi R11. |
