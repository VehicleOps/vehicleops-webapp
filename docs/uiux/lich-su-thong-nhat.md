# Mâu thuẫn, thiếu sót và lịch sử thống nhất (Mục 19 của CLAUDE.md)

> Tách từ CLAUDE.md ngày 06/12/2026 để CLAUDE.md dưới giới hạn độ dài. Quy ước nhãn nguồn (`[REPORT]`, `[FIGMA]`, `[SOURCE]`, `[API]`, `[PROPOSED]`, `[UNCONFIRMED]`) giống CLAUDE.md Mục 0.

## Mâu thuẫn, thiếu sót và câu hỏi mở

### 19.1. Đã thống nhất ngày 02/12/2026

Các mâu thuẫn dưới đây đã được xử lý trên cả báo cáo, đặc tả API và Figma. Giữ bảng này để truy vết.

| ID | Mâu thuẫn ban đầu | Cách xử lý |
|---|---|---|
| C-01 | Phụ lục API ghi tham số chính sách, văn bản điều khoản thuộc IT Admin; báo cáo chỉ ROM; kết nối dịch vụ thuộc UC-28. | `[REPORT]` Phụ lục: Giám đốc ghi tham số (GD-01, GD-02) và văn bản điều khoản (GD-03); báo cáo cho ROM và Giám đốc; kết nối dịch vụ thuộc UC-27; `/audit-events` cho IT Admin và Giám đốc (giới hạn ở GD-04). |
| C-02 | Mục Front-end viết "bốn ứng dụng ... ba phân hệ nội bộ". | `[REPORT]` Sửa thành năm ứng dụng, bốn phân hệ nội bộ (mục Front-end, mục Thiết kế API, bảng xác thực, bảng sitemap). Mục 14.2 theo báo cáo. |
| C-03 | Page Quản trị chính sách không có NB-00; NB-00c không có lựa chọn cho Giám đốc. | `[FIGMA]` Thêm NB-00a–d vào page Quản trị chính sách (máy tính, điện thoại); NB-00c ở đó cho tài khoản kiêm Giám đốc và ROM. Câu mô tả NB-00a trên mọi page nội bộ có thêm "giám đốc". |
| C-04 | "Lịch sử thay đổi" ở GD trỏ sang HT-10 của IT Admin. | `[FIGMA]` Thêm GD-04; nút ở GD-01, GD-02, GD-03 trỏ GD-04. `[REPORT]` Bảng sitemap và sitemap SM-5 có GD-04. `[API]` `/audit-events` cho Giám đốc. |
| C-05 | Mục "Báo cáo" của Giám đốc không có khung. | `[FIGMA]` Thêm GD-05a, GD-05b (chỉ xem). `[REPORT]` GD-05 thay cho dòng "QT-18 (chỉ xem)". |
| C-06 | Banner HT-02b thiếu Giám đốc; flow HT "UC-28 · Cổng thanh toán". | `[FIGMA]` Banner nêu đủ Giám đốc, Quản lý vận hành, Nhân viên vận hành; flow đổi thành UC-27. |
| C-07 | QT-22a, QT-23a trỏ nhầm màn kết quả. | `[FIGMA]` Thêm QT-22b, QT-23b (máy tính, điện thoại), nút quyết định trỏ tới đó. |
| C-08 | `dac-ta-man-hinh-figma.md` lỗi thời. | Đầu tệp đã ghi chú là bản cũ, trỏ về tài liệu này. |
| C-09 | TN-17b nêu thời hạn chờ AI trong khi góp ý yêu cầu bỏ thông báo về dịch vụ học máy. | Quyết định: góp ý áp dụng cho phân hệ Khách hàng. Với NVVH vẫn hiện thời hạn chờ ở dạng trung tính vì ảnh hưởng tới việc tiếp theo. |
| C-10 | Dữ liệu mẫu: ROM chi nhánh Thủ Đức "Lâm Tú" và IT Admin "Đặng Quân" không có trong danh sách tài khoản. | `[FIGMA]` HT-04: ROM Thủ Đức là Phạm Long (NV-0001), khớp phạm vi ở thanh bên ROM; HT-01: tài khoản IT Admin NV-0003 là Đặng Quân. |
| C-11 | Ký hiệu tham số V trùng tiền tố mã chuyển trạng thái V01–V16. | Giữ nguyên: mã không hiển thị trên giao diện; trong tài liệu, "V" đứng một mình là tham số, "V" kèm số là mã chuyển trạng thái. |
| C-12 | Khung `KH-09` không hậu tố ở bản điện thoại. | Là bảng tham chiếu thẻ đơn theo trạng thái, không phải màn (Mục 6.8). |
| C-13 | Thiếu endpoint cho giao diện. | `[API]` Thêm vào phụ lục và bảng API chính: `GET /work-queue`, `GET /rental-orders/{id}/contract`, `GET /rental-orders/{id}/cancellation-quote`, `POST /notifications/{id}/unread`, `POST /notifications/read-all`, số chưa đọc trong `GET /notifications`, `POST /customer-accounts` (NVVH), `POST /customer-accounts/{id}/identity-documents`, `POST /assignments/{id}/complete`, `GET /policy-parameters` (đọc theo vai trò), tham số `compareTo` của báo cáo, quy ước `allowedActions`. Đã có sẵn trong phụ lục và chỉ cần dùng đúng: `PATCH /me`, `GET /vehicles/schedule`, `POST /shift-handovers/{id}/resolve` cho H07. Quyết toán cọc do Hệ thống tự làm (R12, D05–D07), không cần lệnh. |
| C-22 | Hệ quả khi sự cố quá hạn V chưa xác minh. | `[REPORT]` UC-29: Bộ định thời báo ROM. |
| C-24 | Mã giả định "GD-01..03" trùng mã trang Quản trị chính sách. | `[REPORT]` Đổi mã giả định thành GT-01..GT-03 (giả thiết); bảng chữ viết tắt cập nhật. Mã GD-xx từ nay chỉ là mã trang. |
| C-25 | Bảng nhãn trạng thái của tài liệu này khác bảng nhóm màu của báo cáo. | Mục 9.6 theo `tab:uiux-mautrangthai`; warning không dùng cho trạng thái FSM. |
| C-26 | Số màn, số flow trong báo cáo cũ (242 màn, 122 flow; Tác nghiệp 34 flow). | `[REPORT]` Cập nhật theo Figma: 251 màn, 129 flow (đợt 7 ngày 06/12/2026: 260 màn, 129 flow); Tác nghiệp 35 flow; Quản trị 61 màn; Quản trị chính sách 6 trang, 15 màn, 10 flow. |

### 19.2. Đã xử lý ngày 02/12/2026 (đợt 2)

| ID | Vấn đề | Quyết định và nguồn | Đã cập nhật |
|---|---|---|---|
| C-14 | Mô hình ca làm việc cho "thêm người vào ca". | Theo góp ý của giảng viên: xếp người vào ca giống phân công xác minh sự cố. Ca = chi nhánh, ngày, giờ bắt đầu, giờ kết thúc; ROM tạo ca và xếp NVVH qua phân công (FR-31, UC-24). | `[REPORT]` FR-31, UC-24, phụ lục API `GET, POST /shifts`; Mục 7.4 QT-11; `[FIGMA]` QT-11c đã có. |
| C-15 | Khách xác nhận biên bản từ xa; giảng viên gợi ý ký số VNeID. | Nghiên cứu: VNeID cấp miễn phí dịch vụ chứng thực chữ ký số công cộng cho cá nhân, nhưng phạm vi được quy định là dịch vụ công trực tuyến và thủ tục hành chính (Nghị quyết 66.22/2026/NQ-CP, hiệu lực 15/8/2026); doanh nghiệp được kết nối nền tảng với VNeID "theo nhu cầu" nhưng chưa có quy trình công bố; hợp đồng dân sự hiện dùng chữ ký số của tổ chức cung cấp dịch vụ chứng thực công cộng. Quyết định: giữ xác nhận tại quầy bằng chữ ký vẽ trên thiết bị NVVH (chữ ký điện tử theo Luật Giao dịch điện tử 2023, Điều 22, 23); ký số VNeID là hướng mở rộng, dùng chung trường `customerSignatureFileId`. | `[REPORT]` ghi chú thiết kế của `POST /inspections/{id}/confirm`; `[FIGMA]` `signature-pad` trong TN-03a, TN-03b (máy tính, điện thoại). |
| C-16 | Mật khẩu, khóa đăng nhập, hình thức xác nhận biên bản. | Theo NIST SP 800-63B-4 (2025) và OWASP ASVS 5.0: khách tối thiểu 8 ký tự, nội bộ tối thiểu 15 (một yếu tố); tối đa ít nhất 64; không quy tắc tổ hợp, không đổi định kỳ; chặn mật khẩu phổ biến hoặc đã lộ; cho dán, hiện mật khẩu. Sai 5 lần liên tiếp: chờ tăng dần; 10 lần: khóa tạm 15 phút và báo email (NIST giới hạn trên 100 lần). Xác nhận biên bản: chữ ký vẽ tay (C-15). | `[REPORT]` bảng thành phần hỗ trợ back-end; Mục 7.1 KH-01, KH-02, KH-19, Mục 7.2 NB-00. |
| C-17 | Chưa có mã front-end. | Đúng kế hoạch: thiết kế UI/UX và thống nhất báo cáo, API xong mới viết mã. Trạng thái hiện thực của mọi màn giữ "Chưa có". | — |
| C-18 | Thiếu component bảng, tab, ngăn kéo, toast, skeleton, biểu đồ. | Đã thêm component (Mục 10.2). Biểu đồ vẫn vẽ trực tiếp ở QT-18a; phía code dùng thư viện biểu đồ. | `[FIGMA]` Design system. |
| C-19 | Chưa có Đăng xuất, Đổi phân hệ ở nội bộ. | Đã thêm vào cuối thanh bên Quản trị, Quản trị chính sách, Quản trị hệ thống, Tác nghiệp; Tác nghiệp điện thoại có biểu tượng ở header Ca của tôi; "Đổi phân hệ" hiện với tài khoản kiêm nhiệm (bật trên page Quản trị vì Phạm Long kiêm ROM và NVVH). | `[FIGMA]` component sidebar, `tn/header`; Mục 4.2. |
| C-20 | Chưa có trang 403, 404. | Đã thêm hai khung "Trạng thái chung" cho cả 10 page. Khung "Trạng thái chung" không tính vào số màn của báo cáo. | `[FIGMA]`; Mục 6.9. |
| C-21 | Cơ chế cập nhật gần thời gian thực. | Server-Sent Events: phù hợp đẩy một chiều, chạy trên HTTP, tự nối lại bằng `Last-Event-ID` (MDN, NestJS hỗ trợ sẵn qua `@Sse`); WebSocket dành cho giao tiếp hai chiều mà hệ thống không cần. Dự phòng: hỏi lại 60 giây. | `[REPORT]` quy ước API, phụ lục `GET /events/stream`; Mục 11.7. |
| C-22 | Sự cố quá hạn xác minh V. | Bộ định thời báo ROM (UC-29); danh sách sự cố hiện "Quá hạn x phút" màu attention kèm nút "Phân công xác minh". | `[FIGMA]` QT-12a (máy tính, điện thoại); Mục 7.4 QT-12. |
| C-23 | Phạm vi ngoại tuyến. | Chỉ xếp hàng thao tác ghi nhận quan sát tại chỗ, nhận muộn không đổi nghĩa và gửi lại an toàn (biên bản, sự cố, chỉ số và danh sách vệ sinh); thao tác cần máy chủ quyết định (lịch, điều kiện chuyển trạng thái, tiền) phải có mạng. iOS không hỗ trợ Background Sync nên đồng bộ khi mở ứng dụng và khi có sự kiện `online`. | `[REPORT]` mục Kiến trúc ngoại tuyến; Mục 11.4. |
| C-27 | Tên trường phản hồi API. | `/availability` trả `suggestions`; `/notifications` trả `meta.unreadCount`; `/shift-handovers?scope=current`. Tên loại sự kiện SSE ở Mục 11.7 là `[PROPOSED]`, chốt khi viết OpenAPI. | `[REPORT]` phụ lục API. |

### 19.3. Đã xử lý ngày 02/12/2026 (đợt 3)

| ID | Vấn đề | Xử lý |
|---|---|---|
| C-28 | `demo-api/` thiếu tài khoản và endpoint mới. | `[SOURCE]` `demo-api/server.js`: thêm token `gd1` (Giám đốc), `it1` (IT Admin); `allowedActions` ở GET đơn; `GET /rental-orders/{id}/contract`, `/cancellation-quote`; `POST /inspections/{id}/confirm` bắt buộc `customerAcknowledged` và `customerSignatureFileId`; thông báo (`meta.unreadCount`, read, unread, read-all) và tự tạo thông báo khi đơn được xác nhận, khi nhận cọc; `GET /events/stream` (SSE, `Last-Event-ID`, tín hiệu duy trì 25 giây); `GET /work-queue`; `GET, POST /shifts`; `GET /policy-parameters`, `GET, PUT /policy-parameters/{key}` (chỉ Giám đốc ghi, kiểm tra miền, `If-Match`); `GET /terms-versions`; `/audit-events` cho ROM, IT Admin, Giám đốc (Giám đốc chỉ thấy thay đổi chính sách); `GET /reports/operations?compareTo=previous`. `demo.js` thêm cảnh 9 (chính sách, thông báo) và gửi chữ ký ở cảnh 6; chạy `node demo.js --auto` đủ 9 cảnh không lỗi. README cập nhật. |
| C-29 | Xác nhận biên bản từ xa bằng ký số VNeID. | Đưa vào Định hướng mở rộng của báo cáo (`[REPORT]` Chương 1, mục Định hướng mở rộng, dẫn Nghị quyết 66.22/2026/NQ-CP). Không thiết kế màn trong phạm vi hiện tại; khi mở rộng, dùng chung trường `customerSignatureFileId`. |
| C-30 | Ngưỡng tô sáng báo cáo; bảng nhãn trạng thái. | Quy tắc tô sáng đưa vào bảng nguyên tắc giao diện của báo cáo và áp dụng ở QT-18a, GD-05a (máy tính, điện thoại); Mục 7.4 QT-18. Bảng 9.6 chốt theo báo cáo và nhãn trong Figma; đã chỉnh màu badge lệch nhóm trong Figma (Còn công nợ, Ngưng khai thác: attention; Đã tất toán: good; Đã xử lý: active; Bảo dưỡng: waiting; Mất cọc giữ chỗ, Không đến nhận: neutral); báo cáo thêm MAINTENANCE vào ví dụ nhóm Waiting. |

### 19.4. Đã xử lý ngày 02/12/2026 (đợt 4)

- Năm ảnh giao diện trong báo cáo đã xuất lại từ Figma (QT-01-d, QT-06a-d, KH-00a-d, TN-19b-m, TN-03a-m); báo cáo biên dịch lại.
- Badge "Đã xác nhận" của đơn ở TN-00c chuyển sang active cho đúng Mục 9.6.
- Các nhãn `[UNCONFIRMED]` còn lại ở Mục 2 đến Mục 7 đã chốt: theo báo cáo hoặc Figma nếu có căn cứ; còn lại là quyết định thiết kế `[PROPOSED]` theo cách làm thông dụng. Mock `PUT /policy-parameters/{key}` nhận thêm `effectiveFrom`.
- Hiện không còn câu hỏi mở.

---

### 19.5. Rà soát prototype ngày 03/12/2026 (đợt 5)

- Sửa khung bị co nội dung (màn trống khi mở trong prototype): KH-12, KH-13, KH-15, KH-18, KH-19 bản máy tính; TN-02a, TN-02g; các khung bị cắt đáy (KH-06b, KH-08a/b, TN-01, TN-06b, TN-12a, TN-12e, TN-17a, TN-17d, TN-18c, TN-00c, QT-02a/b/c, QT-06d).
- Thêm khung: KH-10e, KH-14b/c (KH-14d đã bỏ ở đợt 7), OV-c3, HT-03d; lớp phủ thông báo nhanh `OV-toast · ...` (tự đóng sau 2,5 giây) cho lưu cấu hình HT, gửi email thử, kiểm tra kết nối, lưu tham số AI, lưu lịch phân bổ, chuyển garage, tạo sự cố từ chênh lệch.
- Nối lại: Quay lại ở KH-08a/b về KH-07b; Hủy đơn ở KH-09a mở dạng lớp phủ; thẻ đơn KH-09; đọc, chưa đọc, đọc tất cả ở KH-14; Đăng xuất và Đổi phân hệ ở mọi trang nội bộ; Ca của tôi mở rộng (TN-00b/00c); kiểm tra sẵn sàng (TN-14); danh sách sự cố (TN-15); TN-17b → TN-17c → TN-17d tự chuyển sau 2,5 và 4 giây (mô phỏng AI trả kết quả, ROM duyệt); Sửa mẫu xe, Đặt giá mới, Chi tiết xe, Hủy lệnh, Phân công, Lịch phân bổ (QT); nút trong HT-01, HT-02, HT-03, GD-02, GD-03.
- Nút không còn ý nghĩa ở trạng thái đó chuyển sang `disabled`: KH-02c Đăng nhập, GD-01c Lưu thay đổi, GD-03d Phát hành, HT-02b Lưu thay đổi, QT-10b Sửa thông tin (xe đang cho thuê), QT-17c Đã phân công; ẩn Kiểm tra lại ở TN-14b, TN-14c.
- TN-00c: dòng DT-1033 đổi thành DT-1027 (đơn tạo tại quầy) để mở TN-19b.
- Giới hạn còn lại: Figma không cho liên kết giữa hai page, nên ở NB-00c nút chọn phân hệ khác page không có tương tác; QT-10d Sửa thông tin chưa có ngăn kéo sửa; trạng thái ngoại lệ (lỗi, hết hạn, thanh toán thất bại...) mở từ điểm bắt đầu flow riêng; ở KH-14 chỉ hai dòng đầu có đủ trạng thái đọc và chưa đọc.

### 19.6. Hoàn thiện màn và flow ngày 06/12/2026 (đợt 6)

- Thêm QT-10e (ngăn kéo sửa phương tiện trên QT-10d, lưu xong về QT-10d kèm thông báo nhanh); KH-08j (đích của thông báo đơn DT-0870 tự hủy); TN-17f, TN-17g, TN-17h (chi tiết SC-092, SC-088, SC-085) để mọi dòng ở TN-15 mở đúng sự cố. Ở TN-15, SC-089 hiện "hạn xác minh 20:20" cho khớp TN-17a.
- Mã đơn ở GD-05b đổi sang màu chữ thường vì Quản trị chính sách chỉ xem, không có màn chi tiết đơn.
- Bỏ các điểm bắt đầu flow bị sao chép theo khung mới; số flow giữ như báo cáo (129). Báo cáo cập nhật số màn bản máy tính: Khách hàng 83, Tác nghiệp 81, Quản trị 62, Quản trị chính sách 15, Quản trị hệ thống 20; tổng 261.
- Còn lại do giới hạn Figma: nút chọn phân hệ ở page khác trong NB-00c. Ở KH-14, trạng thái đọc và chưa đọc dựng đủ cho hai dòng đầu làm mẫu.

### 19.7. Đọc và chưa đọc trên trang Thông báo (đợt 7, 06/12/2026)

- Mỗi dòng thông báo ở KH-14, KH-14b, KH-14c là instance của component tương tác `kh/noti-row` (máy tính) và `kh/noti-row-mobile` (điện thoại) trong page Design system, hai biến thể `state=unread` và `state=read`; thuộc tính `title`, `body`, `time`, `ago` (máy tính), `icon`. Bấm "Đánh dấu đã đọc / chưa đọc" ở bất kỳ dòng nào đổi trạng thái ngay tại chỗ; bấm vào dòng mở nội dung liên quan.
- Số trên chip "Chưa đọc (n)" gắn biến `kh-chua-doc` (bộ biến Prototype): mỗi lần đổi trạng thái cộng hoặc trừ 1; khi vào KH-14, KH-14b biến đặt về 1, vào KH-14c đặt về 0. "Đánh dấu đã đọc tất cả" vẫn mở KH-14c.
- Bỏ KH-14d vì trạng thái này nay có ngay trên KH-14. Số màn bản máy tính: Khách hàng 82, tổng 260.
- Khi triển khai front-end: trạng thái đọc lấy từ `GET /notifications`, đổi bằng `POST /notifications/{id}/read|unread`, số chưa đọc lấy từ `meta.unreadCount` (Mục 12).

### 19.8. Mock API cho Giai đoạn 1 front-end (đợt 8, 06/12/2026)

- Phụ lục API (`11_phuluc.tex`) chỉ liệt kê endpoint, chưa quy định thân yêu cầu và phản hồi của `/auth/login`, `/auth/refresh`, `/me`. Quy ước chung chỉ nêu JWT 15 phút, refresh token trong cookie httpOnly và `aud` phân biệt khách với nội bộ. Vì vậy dạng thân do `demo-api` quyết định và ghi ở `demo-api/README.md`; báo cáo không đổi. `[SOURCE]` `demo-api/server.js`
- Xác thực: `POST /auth/login` nhận `{ identifier, password, audience? }`, trả `{ accessToken, tokenType, expiresIn: 900, aud, user }` và cookie `refresh_token` httpOnly, `Path` giới hạn ở `/auth`; `POST /auth/refresh` đọc cookie và xoay vòng; token hết hạn trả 401 kèm `reason: TOKEN_EXPIRED`. Sai 5 lần thì 429 kèm `Retry-After`, sai 10 lần thì 403 `ACCOUNT_LOCKED` kèm `lockedUntil` (khớp KH-02b, KH-02c). `aud` không khớp trả 401 như sai mật khẩu.
- Màn khách: thêm `GET /availability` (trường `suggestions`, `alternativeBranchIds`), `GET /vehicle-models`, `GET /price-lists`, `GET /branches`, đọc công khai `GET /policy-parameters` và `GET /terms-versions`, `POST /rental-orders/quote`, `GET /rental-orders`, `GET, POST /me/consents` và rút lại, `POST /uploads` kèm kho tệp giả lập, `POST /payments` và `GET /payments/{id}` kèm trang VNPay giả lập để chạy đủ các trạng thái KH-08c đến KH-08h. Mock bật CORS có thông tin xác thực để trình duyệt ở cổng khác dùng được cookie.
- Phần còn thiếu của đợt này được bổ sung ở Mục 19.9.
- `node demo.js --auto` vẫn chạy đủ chín cảnh; mock có thêm mẫu VF5 (xe điện, CN-Q3) để lọc theo loại xe.


### 19.9. Mock API bổ sung đủ Phụ lục API (đợt 9, 06/12/2026)

- Mock đã có hầu hết endpoint còn lại của Phụ lục API, chia theo `demo-api/extra-customer.js` (màn khách), `extra-ops.js` (Tác nghiệp), `extra-admin.js` (Quản trị, Giám đốc, IT Admin) và `domain.js` (quyết toán cọc, sự cố, bảo dưỡng, tác vụ định thời). Danh sách và dạng thân ở `demo-api/README.md`. Báo cáo không đổi. `[SOURCE]` `demo-api/`
- Quyết định của mock khi Phụ lục chưa quy định: xe mới tạo ở trạng thái ngưng khai thác cho tới khi có giấy tờ còn hạn và gọi `activate`; khiếu nại chỉ được điều chỉnh giảm; xóa nợ chỉ khi nợ quá thời hạn giữ cọc dự phòng (7 ngày) và không còn sự cố chờ xử lý; hủy đơn phía cơ sở hoàn toàn bộ cọc; `totalAmount` của báo giá bằng tiền thuê cộng tiền cọc; mỗi tài khoản một vai trò.
- Đối chiếu mã chuyển trạng thái của mock với bảng FSM của báo cáo (06/12/2026), đã sửa: kích hoạt xe là V01 (trước đó V16); khôi phục xe là V14 (trước đó V15) và về `CLEANING`; thanh lý xe chỉ từ `OUT_OF_SERVICE` là V16 (trước đó V14, cho cả xe sẵn sàng); hủy lệnh bảo dưỡng lập nhầm là M07 kèm V12 (xe về `CLEANING`, trước đó về `AVAILABLE`); thanh lý qua hủy lệnh là M08 kèm V15 (xe `RETIRED`), chọn bằng `retire: true`; `R03s` bỏ (đổi xe không phải chuyển trạng thái của đơn, chỉ V03 của xe cũ); `I04r` bỏ: ROM từ chối đề xuất AI vẫn là I04 sang `PROCESSED` và tự xác định phương án (BR-S12), nên `REJECT` bắt buộc `reason`, `action`, `severity`, `priority`; phạt nguội chỉ tạo sự cố ở I01 do Hệ thống ghi nhận rồi đi tiếp I02, I03, I04 như UC-21 bước 4 (trước đó nhảy thẳng RECORDED sang PROCESSED); hủy giữ chỗ quá hạn ghi D11 cho cọc `PENDING`.
- Quyết định cờ bảo dưỡng của mock đổi từ `CONTINUE`/`SUSPEND` sang `CONTINUE`/`RETIRE` cho khớp UC-22 ("tiếp tục sửa hay thanh lý"). Đã kiểm tra Figma ngày 06/12/2026: QT-08b đã là "Tiếp tục sửa" và "Thanh lý", QT-08a là "Bảo dưỡng ngay" và "Hẹn ngày", không có "Ngưng khai thác"; lựa chọn đó chỉ nằm trong văn bản đặc tả cũ và đã sửa theo Figma, nên không còn câu hỏi mở.
- Màn QT-08 dùng `POST /maintenance-orders/{id}/decision` do mock đặt tên vì Phụ lục chưa có endpoint riêng.
- Thêm `POST /demo/scenarios/{tên}` để dựng sẵn dữ liệu ở trạng thái cần thử giao diện (đơn đang thuê, quá hạn, đã nhận lại, sự cố chờ quyết định, công nợ quá hạn, đơn chờ duyệt...). Cảnh 8 của `demo.js` sửa thành tạo bản nháp, gửi, rồi tiếp nhận; `node demo.js --auto` vẫn chạy đủ chín cảnh, không có phản hồi 5xx.
- Bổ sung cùng ngày, tham số AI (GD-02): `GET /policy-parameters?group=AI` gồm `THETA`, `RP02_ENABLED`, `RP01_ENABLED`, `RP02_TIMEOUT`, `RP01_TIMEOUT`. Mock áp dụng thật θ, bật tắt RP-02 (đơn chờ duyệt theo rủi ro, gợi ý mẫu xe) và bật tắt RP-01 (đề xuất sự cố chỉ còn mức nền theo luật, khớp trạng thái QT-06c); hai tham số thời gian chờ chỉ lưu và kiểm miền. `POST /demo/ai/outage` giả lập AI không phản hồi. `[SOURCE]` `demo-api/`
- Bổ sung cùng ngày, dịch vụ bên ngoài (HT-07 đến HT-09): `GET /integrations`, `GET, PUT /integrations/{provider}`, `POST /integrations/{provider}/test` cho `vnpay`, `email`, `llm`; khóa bí mật ghi một chiều (`[PROPOSED]` trong đặc tả đã thành hành vi của mock), nhật ký chỉ ghi tên trường đã đổi, chỉ IT Admin xem và ghi. Ràng buộc chéo giữa tham số chính sách (GD-01b: G ≤ khoảng đệm, M < X, K ≤ thời gian giữ cọc) mock kiểm ở `PUT /policy-parameters/{key}` và trả 422 mã `CROSS_CONSTRAINT`; mock kiểm từng khoá một theo giá trị hiện tại của khoá kia.
- Bổ sung cùng ngày, kiêm nhiệm (BR-S38, UC-02 luồng 6b): token `rom-nvvh`, `gd-rom`; `POST /auth/switch-role` cho màn NB-00c; quyền tính theo phân hệ đang dùng; chỉ hai tổ hợp ROM với NVVH và Giám đốc với ROM, tổ hợp khác bị từ chối 422 và vai trò cũ giữ nguyên (HT-02b). Tách biệt nhiệm vụ vẫn tính theo người (BR-S14).

### 19.10. Quyết định ngày 06/12/2026 (từ báo cáo tiến độ của agent front-end, Phase 1)

- Loại phương tiện (`type` của mẫu xe, `[PROPOSED]`): `XE_MAY`, `XE_MAY_DIEN`, `O_TO`, `O_TO_DIEN`. Gắn nguồn năng lượng vào loại vì báo cáo xác định mức cọc, mẫu kiểm tra và ngưỡng năng lượng theo cả loại lẫn nguồn năng lượng; số chỗ nằm ở `seats` (ô tô từ 4 đến 7 chỗ). Mã cũ `O_TO_5_CHO` đổi thành `O_TO`. Mock có thêm hai mẫu xe máy (Honda Vision, VinFast Feliz S) và hai xe. Nhãn tiếng Việt do giao diện đặt trong `packages/domain` (Xe máy, Xe máy điện, Ô tô, Ô tô điện).
- Loại sự cố khách được chọn (`[PROPOSED]`): `DAMAGE` (hư hỏng, va quẹt), `ACCIDENT` (tai nạn), `BREAKDOWN` (xe hỏng, chết máy), `VEHICLE_LOST` (mất xe, bị tạm giữ), `OTHER`. `TRAFFIC_VIOLATION` không cho chọn vì do Hệ thống tạo ở UC-21 bước 4; mock từ chối với 400.
- Số ảnh tối đa mỗi lần gửi sự cố hoặc khiếu nại: 6 (`[PROPOSED]`, báo cáo không quy định). Mock trả 400 `TOO_MANY` kèm `max`. Phía giao diện đọc hằng số từ một nơi để đổi dễ.
- Lỗi theo trường chỉ có `code`, không có `message`: chốt giữ. Báo cáo (ví dụ lỗi 422) định nghĩa `errors[]` gồm `code` và `target`; mock dùng `field` cho 400 và `target` cho 422. Giao diện tự ánh xạ `code` sang câu tiếng Việt (Mục 9.7, 13.1); `detail` không dùng để hiển thị. Back-end thật giữ cùng hình dạng.
- `POST /payments` trả `id` (chính thức, khớp `GET /payments/{id}` và các tài nguyên khác); `paymentId` giữ tạm như bí danh trong mock, bỏ khi back-end thật. Ngoại lệ `rentalOrderId`, `requestId` ở phản hồi 202 giữ nguyên vì đó là tài nguyên được tạo bất đồng bộ.
- Thứ tự công việc: đối chiếu Figma (khung KH, page Design system) và sửa lệch trước khi đóng Phase 1, vì tiêu chí 17.1 mục 1 và 2 yêu cầu khớp bố cục và token. Sau đó sang Phase 2. Lệch nằm ở Figma thì ghi vào Mục 19 kèm `[UNCONFIRMED]`, không sửa Figma trong bước này.

### 19.11. Quyết định ngày 06/12/2026 (lệch đặc tả và mock từ báo cáo của agent front-end)

- Kiểm tra sẵn sàng: máy chủ tính C2 (mức năng lượng so với tham số `ENERGY_MIN`), C4, C5, C6; NVVH chỉ gửi C1 và C3 cùng `confirmed`. Giá trị client gửi cho C2, C4, C5, C6 bị bỏ qua. Phản hồi trả `checks` và `detail`; có `GET /vehicles/{id}/readiness-checks` để xem trước (`[PROPOSED]`). Khớp bảng điều kiện kiểm tra sẵn sàng của báo cáo. Giao diện không tự suy C4 từ danh sách sự cố và không gửi C5.
- Tham số `ENERGY_MIN` (Ngưỡng năng lượng khi bàn giao) thêm vào mock, mặc định 50, miền 25–100, khớp Mục 1.5. C2 do máy chủ so ngưỡng, không còn là ô NVVH tự đánh dấu.
- TN-17: bỏ nút "Không đủ căn cứ" khỏi đặc tả vì báo cáo không có chuyển trạng thái tương ứng; chỉ còn "Đủ căn cứ". Khung Figma TN-17 chưa kiểm tra, nếu có nút này thì sửa khi rà Figma.
- Tạm giữ xe: `POST /vehicles/{id}/out-of-service` nhận `incidentId` để liên kết sự cố đã ghi nhận ở TN-16b, không tạo sự cố thứ hai; nếu không gửi `incidentId` thì mock vẫn tự tạo sự cố mất xe như trước.
- `GET /incidents` và `GET /incidents/{id}` trả thêm `vehiclePlate`, `customerName` cho nhân viên và ROM (khách không nhận); TN-15 và TN-17 hiện biển số, tên khách mà không cần tra thêm.
- Phần còn thiếu ở front-end (TN-16, TN-17 ngoại tuyến, TN-18, TN-02, TN-05, TN-09, TN-10, OV-sync, PWA) là việc hiện thực, không cần thay đổi đặc tả hay mock.

### 19.12. Quyết định ngày 06/12/2026 (đợt lệch thứ hai từ báo cáo của agent front-end)

- Lệnh bảo dưỡng: `POST /maintenance-orders/{id}/complete` nhận thêm `actualCost` (số nguyên VNĐ không âm) và `odo` (không nhỏ hơn ODO hiện tại của xe, cập nhật ODO xe), cả hai tùy chọn; khớp đặc tả TN-18c.
- Chọn người: thêm `GET /assignable-users?role=ROM|NVVH&branchId=` (`[PROPOSED]`) cho NVVH và ROM. Dùng để chọn quản lý đồng ý chuyển garage (TN-18) và người tiếp nhận ca được chỉ định; không còn gõ mã tay.
- Bàn giao ca: `PATCH /shift-handovers/{id}` nhận thêm `cashInDrawer` (tiền mặt NVVH đếm trong két); `summary.cashCollected` giữ nguyên là số máy chủ tổng hợp. TN-09 hiện cả hai để đối chiếu; chênh lệch tiền vẫn do người tiếp nhận báo ở TN-10, mock không tự tạo chênh lệch.
- `GET /incidents` trả thêm `returnedByName` (nhân viên nhận xe lại, null nếu chưa nhận). Nếu "người trả xe" ở AC-13 nghĩa là khách thì dùng `customerName` đã có; cần nhóm xác nhận cách hiểu, chưa chốt.
- Ngoại tuyến: Mục 11.4 chỉ cho phép TN-16 (ghi nhận sự cố) xếp hàng ngoại tuyến; TN-17 (xác minh) cần mạng theo đúng bảng. Do đó chỉ TN-16 là phần chưa làm ở front-end, không phải lệch đặc tả.
- Ghi chú về lịch sử: người dùng báo hai đoạn do agent front-end thêm trước đó (đối chiếu Figma khách hàng; khoảng trống luồng giao xe, nhận lại) không còn trong tệp này; chưa rõ nguyên nhân và nội dung gốc không còn để phục hồi. Cần agent front-end viết lại và đánh số tiếp từ 19.13.

### 19.13. Quyết định ngày 06/12/2026 (khoảng trống ngoại tuyến từ báo cáo của agent front-end)

Các quyết định dựa trên khuyến nghị đăng xuất và dọn dữ liệu cục bộ của web.dev (https://web.dev/articles/sign-out-best-practices), mẫu hàng đợi gửi lại (outbox) và nguyên tắc không phát lại tự động khi chưa an toàn, và quy tắc dọn tệp tải dở theo vòng đời của kho lưu trữ (AWS S3 lifecycle, Supabase Storage). Toàn bộ là `[PROPOSED]`, chi tiết ở CLAUDE.md Mục 11.4 và 11.9.

- Thời hạn và danh sách bộ nhớ đệm: hạn 24 giờ, ghi thời điểm lưu và kiểm tra khi đọc; chỉ lưu GET của việc trong ngày, đơn, xe chi nhánh, bàn giao ca, lệnh bảo dưỡng, sự cố và danh sách tham chiếu. Không lưu xác thực, thanh toán, hồ sơ và giấy tờ khách, tệp tải lên; các đường dẫn này trả `Cache-Control: no-store`.
- Bộ nhớ đệm khóa theo URL: chuyển sang kho riêng cho từng người dùng (`ops-data-{mã người dùng}-v{n}`), xóa khi đăng xuất, khi làm mới phiên thất bại, khi đổi người đăng nhập và khi khôi phục trang mà phiên không còn hợp lệ. Máy chủ gửi `Clear-Site-Data: "cache"` khi đăng xuất. Không dùng `"storage"` hay `"*"` vì xóa luôn IndexedDB, làm mất hàng đợi chưa đồng bộ.
- Hàng đợi: mỗi lệnh lưu mã người dùng và Idempotency-Key; không xóa khi đăng xuất; khác người dùng thì không gửi và không tự xóa, chỉ bỏ khi người có quyền xác nhận. Lỗi máy chủ từ chối vĩnh viễn (400, 403, 409, 412, 422) chuyển sang trạng thái lỗi, không chặn bản ghi khác và không thử lại tự động; lỗi tạm thử lại với độ trễ tăng dần.
- Ảnh xếp hàng: cho bỏ ảnh chưa tải lên; ảnh đã tải mà chưa gắn do kho tự xóa sau 24 giờ; chỉ xin presigned URL lúc đồng bộ vì URL hết hạn nhanh; ảnh biên bản đã gửi không bỏ được. Mock chưa mô phỏng việc dọn này, không cần sửa mock.
- Sự cố ghi nhận ngoại tuyến không tạm giữ xe được: giữ nguyên, tạm giữ xe cần mạng. Đồng bộ xong thì hiện nút "Tạm giữ xe" dẫn tới TN-16b, gửi `incidentId` (mock đã hỗ trợ, 19.12).
- Ghi chú về đánh số: tệp này hiện kết thúc ở 19.13. Các mục 19.13 đến 19.15 mà agent front-end báo đã ghi không có trong tệp; nội dung khoảng trống ngoại tuyến được ghi ở đây. Agent front-end cần đối chiếu, viết lại các mục còn thiếu và đánh số tiếp từ 19.14.

### 19.14. Quyết định ngày 06/12/2026 (khoảng trống mới từ báo cáo của agent front-end: đề xuất hai tầng, allowedActions sự cố, hộp thư)

Ghi chú: các mục 19.14 đến 19.16 do agent front-end ghi chưa có trong tệp này; mục này đánh số lại theo trạng thái hiện tại, nếu agent đang sửa bản khác thì cần gộp.

- Đề xuất RP-01 trả hai tầng `baseline` (mức nền theo luật) và `ai` (null khi AI tắt hoặc không phản hồi); các trường cấp trên cùng giữ nguyên là phương án có hiệu lực để không phá giao diện cũ. QT-06 vẽ hai cột từ hai tầng này. Mock giả lập AI nâng một bậc mức độ cho sự cố hư hỏng có từ ba ảnh, chỉ để minh họa.
- `GET /incidents/{id}` trả `allowedActions` (verify, decision, resolve, accept, dispute) và `blockedActions` (`CONFLICT_OF_DUTY`), cùng `typeLabel`, `reportedByName` ("Hệ thống" nếu do hệ thống ghi nhận), `verifiedByName`. Giao diện không tự suy ra quyền và không hiện mã người dùng.
- Hộp thư quyết định: `summary` tiếng Việt (nhãn loại sự cố, biển số thay mã xe), thêm `typeLabel`; bỏ mục bàn giao ca vì đặc tả chỉ có sáu nhóm và ROM xử lý bàn giao ở QT-04, QT-05, QT-13. `[PROPOSED]`

### 19.16. Quyết định ngày 06/12/2026 (trả lời 19.15, khoảng trống Quản trị bước 2)

Căn cứ: nguyên tắc thiết kế API (lệnh có tên, không sửa trạng thái trực tiếp), URL ký sẵn có thời hạn ngắn cho tệp riêng tư (mẫu của AWS S3 presigned URL), và UC-22, D15 của báo cáo. Toàn bộ là `[PROPOSED]`, mock đã hiện thực.

- QT-08a: nguồn cờ đến hạn là quãng đường kể từ lần bảo dưỡng trước (xe máy 3.000 km, ô tô 5.000 km); mục Hộp thư `MAINTENANCE_FLAG` có thêm `flagKind` (`DUE` với `entityType` Vehicle, `CONSECUTIVE` giữ nguyên). "Bảo dưỡng ngay" dùng `POST /maintenance-orders` có sẵn. "Hẹn ngày" là `POST /vehicles/{id}/maintenance-deferral` (`deferUntil` trong 30 ngày, bắt buộc lý do) và ẩn cờ đến ngày đó; cờ đến hạn chưa quyết định làm C5 không đạt, đúng định nghĩa C5 của báo cáo. Ngưỡng km nên chuyển thành tham số chính sách nếu nhóm muốn Giám đốc chỉnh được.
- QT-22: "lịch sử nhắc" là `reminders[]` của khoản cọc. "Tiếp tục thu" là `POST /deposits/{id}/reminders`: ghi một lần nhắc, gửi thông báo cho khách, ẩn mục khỏi Hộp thư 7 ngày rồi hiện lại nếu vẫn còn nợ. Xóa nợ vẫn là `write-off`.
- Xem ảnh: `GET /files/{id}` trả `downloadUrl` ký sẵn sống 5 phút. NVVH, ROM xem mọi tệp; Giám đốc xem trừ giấy tờ tùy thân; khách chỉ xem tệp của mình. Giao diện xin URL mỗi lần mở ảnh, không lưu lại.
- Người và thời điểm quyết định (AC-25): `decision.decidedBy/decidedByName/decidedAt` của sự cố, `disputes[].resolvedBy/resolvedByName/resolvedAt`, `decision` trong phản hồi `confirm-with-objection` và `request-revision`, `romDecision.byName` của lệnh bảo dưỡng, `writtenOff` của cọc.
- Điều chỉnh khiếu nại chỉ được giảm: báo cáo không có quy tắc này (đã tìm trong các chương), đây là quyết định thiết kế của mock từ đợt 9. Giữ lại vì tăng mức phạt sau khi khách khiếu nại làm mất ý nghĩa của quyền khiếu nại; giao diện chặn trước. Nếu nhóm muốn cho phép tăng thì chỉ cần bỏ kiểm tra ở `/incidents/{id}/resolve` và bổ sung vào báo cáo UC-20.
- QT-23: giữ bảng khác biệt theo nhóm; so sánh ảnh ODO và nhiên liệu là việc giao diện, dùng `GET /files/{id}` cho ảnh của từng nhóm trong `GET /inspections/{id}`.

### 19.18. Quyết định ngày 06/12/2026 (trả lời 19.17)

- Lịch dự báo nhu cầu ở QT-08a: dùng `GET /demand-forecasts?branchId&days=30` (mock nâng `days` tối đa từ 14 lên 30 cho khớp hạn hẹn ngày). Không cần endpoint mới. Dạng hiển thị: dải ngày kế tiếp, mỗi ngày một ô; ngày `level` HIGH tô nổi, ngày NORMAL là ngày gợi ý; có nhãn AI và ghi "chỉ tham khảo". Đây là dữ liệu của chi nhánh, không theo mẫu xe. QT-11 dùng cùng endpoint nên dựng thành một component dùng chung. `[PROPOSED]`
- `romDecision.byName` của lệnh bảo dưỡng: lỗi của mock, trước đó chỉ phản hồi của lệnh quyết định có tên, còn `GET /maintenance-orders` và `GET /maintenance-orders/{id}` thì không. Đã sửa: cả ba đều trả `byName`. Giao diện bỏ cách dùng tạm tên tài khoản đang đăng nhập.
- README đã ghi rõ hai lệnh `maintenance-deferral` và `reminders` bắt buộc `If-Match` (thiếu thì 428).
- Mock thêm kịch bản `POST /demo/scenarios/maintenance-flag` (XE-04 có lệnh chạm ngưỡng liên tiếp, hiện ở Hộp thư với `flagKind` CONSECUTIVE) để thử QT-08b mà không phải dựng ba lệnh liên tiếp bằng tay.

### 19.20. Quyết định ngày 06/12/2026 (trả lời 19.19, khoảng trống Quản trị bước 3)

Mục 19.19 do agent front-end ghi chưa có trong tệp trên máy này; mục này đánh số tiếp từ 19.20 để không trùng. `[PROPOSED]`, mock đã hiện thực.

- `GET /rental-orders` lọc và tìm ở máy chủ: `branchId` (chi nhánh nhận hoặc trả), `from`, `to` (ngày `YYYY-MM-DD` tính theo giờ Việt Nam hoặc ISO; lấy đơn có thời gian thuê giao với khoảng), `q` (mã đơn, tên khách, điện thoại từ 3 chữ số, biển số), `customerId` (nhân viên), `sort` (`id`, `createdAt`, `pickupAt`, `returnAt`, tiền tố `-` giảm dần). Tham số sai trả 400. Giao diện bỏ lọc cục bộ trên trang đang tải.
- Đơn trả `customerName` cho nhân viên, ROM, Giám đốc; `customerPhone` chỉ cho NVVH, ROM (Giám đốc không cần số điện thoại). Khách không nhận hai trường này.
- Bàn giao ca trả sẵn tên: `branchName`, `submittedByName`, `ackByName`, `assigneeName`, `receiverName`, `reportedByName`, `resolvedByName`, `responsiblePersonName`. Giao diện không tra danh sách nhân viên nữa.
- Cột "Ca" của QT-04: `shift` ghép bản bàn giao với ca của người gửi trong ngày (`id`, `date`, `startTime`, `endTime`), `null` nếu người gửi không có ca khớp. Mock dựng sẵn ba ca của hôm nay. Lọc theo ngày: `GET /shift-handovers?date=`.
- Bảng so sánh của QT-05: mục chênh lệch nhận thêm `countedValue` và `photoFileIds`; phản hồi có `comparison[]` gồm `declaredValue` (tiền theo `cashInDrawer` hoặc `summary.cashCollected`, xe theo số xe trong tóm tắt, chìa khóa và khác không có số), `countedValue`, `difference`. Loại không có số thì giao diện chỉ hiện mô tả.

### 19.24. Quyết định ngày 06/12/2026 (trả lời C-44 ở mục 19.23, điều khoản GD-03 chưa chạy trên mock)

Mục 19.23 do agent front-end ghi chưa có trong tệp trên máy này; mục này đánh số tiếp từ 19.24 để không trùng.

- C-44 đã xử lý: mock có đủ vòng đời điều khoản. `POST /terms-versions` (Giám đốc, tạo Nháp), `GET /terms-versions/{id}` (kèm `content`), `PUT /terms-versions/{id}` (sửa Nháp, `If-Match`), `POST /terms-versions/{id}/publish` (`If-Match`). `GET /terms-versions` vẫn công khai nhưng khách chỉ thấy Hiện hành và Cũ, không kèm nội dung; Giám đốc, ROM, IT Admin thấy thêm Nháp và Chờ hiệu lực. `[PROPOSED]`
- Ngày hiệu lực ở quá khứ (theo ngày Việt Nam) bị từ chối với 400 `MUST_NOT_BE_PAST` ở cả lúc soạn và lúc phát hành: đây là trạng thái GD-03d. Phát hành với ngày hôm nay thì có hiệu lực ngay (bản cũ thành Cũ, khách đã đồng ý thấy `needsReaccept`); ngày tương lai thì ở trạng thái Chờ hiệu lực và tự thành Hiện hành khi đến ngày. Phản hồi phát hành có `effect` và `customersToReaccept`. `[PROPOSED]`
- Phát hành ghi nhật ký `TermsVersion`, Giám đốc xem được ở GD-04. Số phiên bản tự tăng (2.2, 2.3, ...). Chỉ Giám đốc soạn, sửa, phát hành (ROM, IT Admin nhận 403).
- Các khoảng trống khác trong 19.23 (C-31 đến C-43, C-45 đến C-50) chưa xử lý ở đợt này.

### 19.27. Quyết định ngày 06/12/2026 (trả lời 19.26, khoảng trống Phase 5: Quản trị hệ thống)

Mục 19.26 do agent front-end ghi chưa có trong tệp trên máy này; mục này đánh số tiếp từ 19.27. Mọi điểm dưới là `[PROPOSED]`.

| ID | Quyết định | Thay đổi ở mock |
|---|---|---|
| C-52 | Mã nhân viên do máy chủ cấp, đúng như đặc tả HT-01. `POST /accounts` bỏ qua `staffCode` nếu client gửi; mã là `NV-` và 4 chữ số kế tiếp mã lớn nhất hiện có, nên không trùng dù danh sách phân trang. Giao diện bỏ gợi ý mã, bỏ ô nhập, hiện mã sau khi tạo. Tài khoản mẫu có mã `NV-0001` đến `NV-0008` (mã đăng nhập như `NVVH-Q1` vẫn là `id`). | `staffCode` của tài khoản mẫu; `POST /accounts` tự cấp, `id` của tài khoản mới bằng mã |
| C-53 | `GET /accounts` và `GET /customer-accounts` trả `createdAt`, `lastLoginAt` (null nếu chưa từng đăng nhập; cập nhật khi đăng nhập thành công), `version`, `etag`. | Tài khoản mẫu có `createdAt` cố định; đăng nhập ghi `lastLoginAt` |
| C-54 | `GET /branches` trả cho nhân viên `managers[]` (các ROM được gán, có `staffCode`, `fullName`, `phone`) và `vehicleCount`; công khai không có. Không thêm `managerId` vì một chi nhánh có thể có nhiều ROM. | `branchView` |
| C-55 | `GET /audit-events` thêm lọc `actorId`, `entityType`, `from`, `to`, phân trang theo yêu cầu (`page`, `pageSize`, trả `{ items, meta }`), và `actorName`, `actorRole` ở mọi dòng. Không gửi `page` thì vẫn là mảng, để không hỏng GD-04. | |
| C-56 | Thêm `POST /accounts/{id}/password-reset` cho hỗ trợ truy cập (IT Admin): 202 kèm `sentTo` che một phần và `expiresInMinutes`; 422 `NO_EMAIL`, 422 `ACCOUNT_LOCKED`. `POST /auth/password-reset` giữ nguyên, luôn 202. Đặc tả HT-03 trước đây ghi không thêm endpoint riêng, nay sửa lại. | |
| C-57 | Mọi ETag của tài khoản và chi nhánh thống nhất dạng `"v<version>"` (trước đây tài khoản dùng `"<version>"`). Danh sách chi nhánh và tài khoản có trường `etag` từng dòng; thêm `GET /branches/{id}` trả header `ETag` (công khai được, bản không `ACTIVE` chỉ nhân viên thấy). | |
| C-58 | Khóa tài khoản và đổi vai trò trả thêm `sessionsRevoked` (số phiên bị thu hồi; mở khóa luôn 0). Giao diện báo trước ở hộp thoại và ghi chú ở thông báo thành công. | |
| C-59 | Giữ nguyên: mock không bao giờ trả giá trị khóa bí mật, chỉ cờ `...Set`; để trống khi lưu là giữ khóa cũ. | không đổi |

### 19.28. Phát hiện ngày 07/12/2026 (khoảng trống Phase 1 và trợ năng, từ phía front-end)

Mọi điểm dưới là `[PROPOSED]` hoặc quan sát từ mock; chưa có điểm nào được nhóm xác nhận. Quyết định cho C-60 đến C-65 ở Mục 19.29.

| ID | Phát hiện | Cách front-end đang xử lý | Cần nhóm quyết định |
|---|---|---|---|
| C-60 | Khách đọc được `GET /inspections/{id}` của đơn mình, nhưng phản hồi `GET /rental-orders/{id}` không có mã biên bản. Mã chỉ tìm được ở dòng thời gian (`entityType` `Inspection`). | KH-10e lấy mã từ `GET /rental-orders/{id}/timeline`, rồi đọc biên bản loại `HANDOVER`. | Có thêm `handoverInspectionId` vào đơn không (tránh phải đọc dòng thời gian). |
| C-61 | `GET /files/{id}` chỉ cho chủ tệp hoặc nhân viên (Mục 19.16); ảnh biên bản do NVVH tải lên nên khách nhận 403. | KH-10e hiện "n ảnh do nhân viên chụp", không có nút mở ảnh. Đặc tả KH-10e (Mục 6.3) ghi "Xem biên bản và ảnh". | Có cho khách xem ảnh của biên bản thuộc đơn của mình không (cần mở quyền ở `GET /files/{id}`). |
| C-62 | `GET /availability` không có tham số giá, trong khi US-01 nêu lọc khoảng giá. | KH-04 lọc phía giao diện trên `dailyRate` của danh sách đã nhận (danh sách không phân trang). | Nếu sau này phân trang kết quả thì phải chuyển bộ lọc sang API. |
| C-63 | Chữ `warning` #9A6200 trên nền #FBF0D6 chỉ đạt 4,499:1, dưới ngưỡng AA 4,5:1 (axe báo). Các cặp màu token khác đều đạt (thấp nhất `good` 4,57:1). | Đổi chữ `warning` sang #8F5A00 (5,11:1) trong `packages/ui/src/styles.css`. | Cập nhật biến màu `warning` ở Figma và Mục 9.1 cho khớp. |
| C-64 | Mock chỉ phát `entity.updated` và `notification.created`, không có `decision-inbox.changed`, `work-queue.changed` như Mục 11.7. | Giao diện làm mới mọi truy vấn đang hiển thị khi có bất kỳ sự kiện nào (gộp 400 ms), nên không phụ thuộc tên loại. | Chốt tên loại sự kiện khi viết OpenAPI; nếu chỉ có hai loại như mock thì giữ cách làm này. |
| C-65 | Nội dung Hỏi đáp của KH-00 không có trong báo cáo hay API (Mục 7.1 ghi là nội dung tĩnh của giao diện). | Sáu câu hỏi do front-end soạn từ các quy tắc đã có (giấy tờ, đặt cọc, hủy, trả trễ, gia hạn, sự cố); mọi con số lấy từ tham số chính sách. | Nhóm đọc lại câu chữ trước khi coi là nội dung chính thức. |

### 19.29. Quyết định ngày 07/12/2026 (trả lời 19.28)

Căn cứ: nguyên tắc "một API dùng chung, phân quyền ở lõi" và quy tắc ảnh bằng chứng (BR-S08, biên bản có "xác nhận của khách kèm ảnh"), tách quyền theo vai trò (Mục 2.3), tham số hiển thị cho khách và chuẩn WCAG AA (Mục 9.1), SSE chỉ mang loại và mã bản ghi (Chương 5, "Sự kiện đẩy"), và Mục 7.1 KH-00. Toàn bộ là `[PROPOSED]`; mock và front-end đã hiện thực C-60, C-61, C-63, C-65.

| ID | Quyết định | Lý do | Đã làm |
|---|---|---|---|
| C-60 | **Thêm** `handoverInspectionId` và `returnInspectionId` vào phản hồi `GET /rental-orders/{id}` (và danh sách). Giá trị là mã biên bản mới nhất chưa bị hủy của loại đó, `null` khi chưa có. Với khách, chỉ trả mã khi biên bản đã ở `RECORDED` trở đi (bản nháp của NVVH không lộ ra). | Biên bản là thực thể gắn trực tiếp với đơn nên khóa ngoại phải nằm trên đơn; suy ra từ dòng thời gian bắt giao diện đọc thêm một lệnh và phụ thuộc vào nhãn sự kiện. Dòng thời gian là nhật ký, không phải nguồn tham chiếu. Chi phí rất thấp ở API. | Mock `orderViewFor`; KH-10 dùng trường mới để hiện nút "Xem biên bản"; KH-10e đọc `/inspections/{id}` theo trường này, bỏ việc đọc dòng thời gian. |
| C-61 | **Mở quyền**: khách xem được ảnh và chữ ký của biên bản thuộc đơn của chính mình, khi biên bản ở `RECORDED` trở đi, qua `GET /files/{id}`. Vẫn **không** mở cho `IDENTITY_DOCUMENT`, cho tệp ngoài biên bản của đơn mình, và cho biên bản còn nháp hoặc đã hủy. Nhân viên và Giám đốc giữ nguyên quy tắc ở Mục 19.16. | Khách là bên xác nhận biên bản (K04) và là bên chịu khấu trừ nếu có chênh lệch; không cho xem ảnh thì quyền xác nhận và quyền khiếu nại (BR-S08, UC-20) chỉ còn là hình thức. Đặc tả KH-10e ghi "Xem biên bản và ảnh". Ảnh giấy tờ tùy thân là dữ liệu cá nhân (BR-L11) nên giữ chặn. | Mock `GET /files/{id}`; KH-10e có nút "Ảnh n" mỗi nhóm, xin URL ký sẵn mỗi lần mở và không lưu lại (cùng cách với `FilePhotos` của Quản trị). Đã thử trên mock: 200 cho khách chủ đơn, 403 cho khách khác, 403 cho bản nháp, 403 cho giấy tờ tùy thân. |
| C-62 | **Giữ lọc phía giao diện, không thêm tham số giá vào API.** Nếu sau này `GET /availability` phân trang thì thêm `minDailyRate`, `maxDailyRate` và chuyển bộ lọc sang API. | Kết quả là danh sách mẫu xe (đơn vị là mẫu xe, vài chục mục, không phải từng xe), nên lọc trên giao diện không tốn dữ liệu. Giá là giá niêm yết, chốt khi tạo đơn (BR-S31). Đổi hợp đồng API cho một bộ lọc chưa cần thì chưa đáng. | Không đổi mã. |
| C-63 | **Chấp nhận** chữ `warning` #8F5A00 (5,11:1) và đổi ở Figma, Mục 9.1. Nền `#FBF0D6` giữ nguyên. | Chuẩn AA là yêu cầu của báo cáo (nguyên tắc giao diện) và axe đã báo lỗi; chỉ đổi một token, không đổi nghĩa. Giá trị cũ chỉ thấp hơn ngưỡng 0,001 nhưng đo bằng công cụ vẫn tính là không đạt. | Mục 9.1 của CLAUDE.md đã sửa. Biến `status/warning-fg` ở Figma (file `UI_UX`, page Design system) đã đổi từ #9A6200 sang #8F5A00 ngày 07/12/2026; đã quét 12 page, không còn fill #9A6200 nào chưa gắn biến. |
| C-64 | **Chốt hai loại sự kiện**: `entity.updated` (`entityType`, `entityId`, `status`) và `notification.created` (`id`). Bỏ `decision-inbox.changed` và `work-queue.changed` khỏi Mục 11.7. Giao diện tiếp tục làm mới truy vấn đang hiển thị khi có sự kiện, gộp 400 ms. | Báo cáo chỉ nêu ví dụ, không quy định tên loại. Hộp thư và Việc hôm nay đều là tập hợp suy ra từ trạng thái các bản ghi, nên `entity.updated` đủ để biết cần tải lại; thêm loại theo màn buộc máy chủ biết giao diện đang hiển thị gì. Thêm loại mới khi một màn cần phân biệt thì mới thêm. | Mục 11.7 sửa theo hai loại. Không đổi mã. |
| C-65 | **Chấp nhận** sáu câu Hỏi đáp làm nội dung chính thức của KH-00, sau khi đối chiếu với báo cáo và sửa hai câu cho khớp: (1) giấy tờ nay ghi người nhận phải là người đứng tên hợp đồng, mang bản gốc CCCD hoặc hộ chiếu và GPLX, giấy tờ không đạt thì đơn bị hủy (BR-P01, UC-12); (3) "Hủy trước giờ nhận xe ít nhất H" thay cho "trước giờ nhận xe H" vì H là khoảng cách tới giờ nhận chứ không phải mốc. Số liệu vẫn lấy từ tham số, không viết cứng. | Nội dung tĩnh của giao diện là việc của front-end; cần đúng với quy tắc nghiệp vụ hơn là cần nhóm duyệt từng chữ. Mọi con số do API trả nên không lệch khi Giám đốc đổi tham số. | HomePage và test đã sửa. Đặc tả KH-00 bỏ nhãn chờ duyệt cho Hỏi đáp. |


### 19.30. Phát hiện ngày 07/12/2026 khi kiểm tra Phase 6 (từ phía front-end)

| ID | Phát hiện | Cách front-end đang xử lý | Cần nhóm quyết định |
|---|---|---|---|
| C-66 | Mở lại hoặc tải lại ứng dụng Tác nghiệp khi mất mạng thì rơi về NB-00: access token chỉ giữ trong bộ nhớ (Mục 11.1) và `POST /auth/refresh` không gọi được khi mất mạng. Vỏ ứng dụng, bộ nhớ đệm dữ liệu (`ops-api`), bản nháp và hàng đợi đều còn nhưng không truy cập được cho tới khi có mạng và đăng nhập lại. Mâu thuẫn một phần với kịch bản NVVH lập biên bản ở nơi không có sóng rồi đóng, mở lại trình duyệt (NFR-05, TN-12e). | Giữ nguyên: chỉ dùng được ngoại tuyến khi phiên đang mở (không tải lại). Hàng đợi và bản nháp không bị xóa. | Có cho phép "phiên ngoại tuyến" không: khi làm mới phiên thất bại vì mất mạng (không phải 401), vào ứng dụng ở chế độ dùng bản lưu và bản nháp của lần đăng nhập gần nhất, không gọi API, và đồng bộ sau khi làm mới phiên được. Đánh đổi: người cầm thiết bị mở khóa thấy dữ liệu đã lưu của người trước (đã giới hạn bởi hạn 24 giờ và xóa khi đăng xuất). Cần quyết định bảo mật. |
| C-67 | TanStack Query tạm dừng truy vấn và mutation khi `navigator.onLine` là false, làm thao tác lưu ngoại tuyến kẹt ở "đang xử lý" và trang chưa mở không đọc được bản lưu của service worker. | Đã sửa trong `apps/ops/src/main.tsx`: truy vấn `offlineFirst`, mutation `always`. Thao tác cần mạng thất bại ngay với thông báo kết nối thay vì quay mãi. | Không. Ghi để khi viết ứng dụng khác cần ngoại tuyến thì đặt cùng cấu hình. |
| C-68 | `GET /rental-orders/{id}/contract` chỉ trả `sections: string[]` (tiêu đề), không có nội dung. Toàn văn điều khoản có ở `GET /terms-versions/{id}` (trường `content`) nhưng chỉ khi đã đăng nhập; chưa đăng nhập nhận 401, danh sách công khai chỉ có `contentLength`. Nên KH-01 (đăng ký, chưa đăng nhập) không đọc được văn bản mà hộp kiểm đồng ý lại yêu cầu "liên kết mở văn bản". | KH-08 và KH-03 có mục "Đọc toàn văn điều khoản (phiên bản X)" lấy từ `GET /terms-versions/{id}` theo phiên bản của hợp đồng hoặc phiên bản hiện hành. KH-01 vẫn không có liên kết. | Có cho đọc `content` của phiên bản đang hiện hành không cần đăng nhập (để KH-01 có liên kết văn bản) không. Và có coi toàn văn điều khoản là nội dung hợp đồng ở KH-08, hay hợp đồng cần văn bản riêng. |

### 19.31. Trường hiển thị cho nhân viên (10/12/2026, từ phía front-end)

| ID | Phát hiện | Đã làm | Cần nhóm quyết định |
|---|---|---|---|
| C-69 | Đặc tả TN-00, TN-01, TN-02, TN-04, TN-11, TN-18 yêu cầu biển số, tên khách, người lập, thời điểm lập, tỷ lệ rủi ro, nhưng mock chỉ trả mã. | `[PROPOSED]` Mock thêm: `GET /work-queue` có `vehiclePlate`, `modelName`, `customerName`, `description`, `reason`, `createdAt`, `reportedByName`, `createdByName`; lệnh bảo dưỡng có `vehiclePlate`, `modelName`, `createdByName`; dòng thời gian có `actorName` (không gửi cho khách); `GET /customer-accounts?phone=` có `riskAssessment`, đơn có `customerRisk` cho NVVH và ROM (`null` là chưa đủ dữ liệu, không có trường là RP-02 đang tắt). | Đưa các trường này vào phụ lục API khi viết OpenAPI. |
| C-70 | Đặc tả TN-02 ghi "Đơn hộ vượt θ cũng chuyển chờ duyệt", còn mock chỉ áp dụng ngưỡng cho đơn khách tự đặt. | Chưa đổi; giao diện đã xử lý được cả hai kết quả. | Chốt theo đặc tả (sửa mock) hay theo mock (sửa đặc tả). |

### 19.32. Quyết định ngày 10/12/2026 (trả lời C-66, C-68, C-70)

| ID | Quyết định | Lý do | Đã làm |
|---|---|---|---|
| C-70 | Ngưỡng θ áp cho mọi đơn, không phân biệt kênh đặt. | Khách vãng lai tại quầy là nhóm rủi ro cao nhất, bỏ qua kiểm tra ở kênh này là hở. Hệ quả chấp nhận: đơn nằm ở Hộp thư quyết định, khách chờ tại quầy. | Mock `processBooking`; TN-02 báo trước ở bước xác nhận, kết quả "Chờ duyệt" kèm tỷ lệ rủi ro và nút "Về Việc hôm nay"; `demo.js` cảnh 2 và 3 cập nhật theo. |
| C-66 | Giữ nguyên: mở lại Tác nghiệp khi mất mạng vẫn về trang đăng nhập. | Token chỉ nằm trong bộ nhớ và ngoại tuyến không xác thực lại được; cho xem dữ liệu đã lưu nghĩa là ai cầm máy cũng đọc được đơn và thông tin khách. | NB-00 của Tác nghiệp hiện "Có n thao tác chưa đồng bộ" (chỉ số lượng, tính mọi tài khoản trên thiết bị); hàng đợi không bị xóa. |
| C-68 | Mở công khai, chỉ đọc, phiên bản đang hiệu lực: `GET /terms-versions/current`. Bản nháp và thao tác ghi vẫn cần quyền Giám đốc. | Khách phải xem được nội dung trước khi đồng ý cho thu thập dữ liệu cá nhân. | Mock; KH-01 có mục "Đọc điều khoản và chính sách dữ liệu" và gửi đúng phiên bản đã hiển thị. |

### 19.33. Sửa UI/UX app Khách hàng theo bản đánh giá ngày 10/12/2026

Nguồn: `docs/danh-gia-uiux-khach-hang-2026-12-10.md`. Ba điểm dưới đây khác khung Figma hiện tại, cần sửa Figma cho khớp.

| ID | Thay đổi | Lý do | Khung Figma cần sửa |
|---|---|---|---|
| C-71 | KH-08: thanh đáy chỉ còn "Quay lại" và nút chính, nằm ngang trên điện thoại; "Hủy đơn" thành nút phụ trong khối Tóm tắt đơn, vẫn qua hộp thoại xác nhận. | Ba nút xếp dọc che ô đồng ý; nút đỏ sát nút chính dễ bấm nhầm. | KH-08a, KH-08b |
| C-72 | KH-08: thêm khối "Điều kiện chính" (tiền thuê, cọc, mốc hủy, mức mất cọc, phí trễ) ngay trên ô đồng ý. | Khách phải thấy các con số trước khi đồng ý. | KH-08a |
| C-73 | KH-08: liên kết quay lại ghi "← Đơn DT-xxxx" thay cho tiêu đề trang. | Nhãn trùng tiêu đề nên không rõ dẫn về đâu. | KH-08a |

Thay đổi khác không đổi nghiệp vụ: logo mới ở mọi phân hệ, favicon và icon PWA; KH-06 tách tiền thuê và tiền cọc; KH-07 hiện mã đơn, xe, thời gian, đếm ngược; KH-05 đưa khối đặt xe lên đầu kèm tiền thuê ước tính; ô ngày giờ có dòng đọc lại theo định dạng Việt.

Logo dùng xanh navy và xanh ngọc, khác màu `primary` (#0F5C4D) của design system; chưa đổi token.

### 19.34. Quyết định ngày 11/12/2026: lược đồ và API theo ERD

Nhóm quyết định lấy ERD (kèm 7 trang Mapping, `DACN/schema.prisma`, `DACN/02_integrity_constraints.sql`) làm chuẩn, ưu tiên hơn các quyết định trước, và chỉnh API, báo cáo khi cần. Đối chiếu đầy đủ ở `docs/backend/10-erd-discrepancy-register.md` mục 7; hợp đồng mới ở `docs/backend/04-hop-dong-api.md` mục 7. Báo cáo đã sửa (Chương 4, Chương 5, Phụ lục). Front-end, mock và CLAUDE.md chưa sửa.

| ID | Quyết định | Lý do | Đã làm |
|---|---|---|---|
| C-74 | `id` của mọi thực thể mạnh là UUID; bỏ mã `DT-…`, `SC-…`, `XE-…`, `CN-…`; thiết bị sinh UUID cho biên bản và sự cố ghi ngoại tuyến; `staffCode` giữ. Thay C-52 ở phần mã làm `id` | ERD, `schema.prisma` | Báo cáo (Chương 5 "Định danh"). Chưa: front-end (khoảng 42 tệp hiển thị `id`, cần cách hiển thị ngắn `[UNCONFIRMED]`), mock, Figma |
| C-75 | Mỗi chi nhánh đang hoạt động có đúng một ROM; `/branches` trả `manager` thay `managers[]`; thêm `PUT /branches/{id}/manager`; ROM thứ hai trả 422 `BRANCH_MANAGER_EXISTS`. Thay C-54 | ERD Mapping 1 ràng buộc 4 | Báo cáo (Chương 4, Phụ lục). Chưa: HT-04, mock |
| C-76 | Tỷ lệ rủi ro và θ theo phần trăm 0–100 (θ 30, miền 10–90) | ERD Mapping 7 ràng buộc 1 | Báo cáo (`tab:thamso`, test case). Chưa: CLAUDE.md 1.5, `RiskScore`, GD-02, mock |
| C-77 | `/assignments`: bỏ `kind`, `dueAt`, `note`; POST `{ targetType, targetId, staffId }`; mỗi cặp một lần (409 `ALREADY_ASSIGNED`); `id` ghép | ERD Mapping 5 ràng buộc 3 | Báo cáo (Phụ lục API). Chưa: QT-11, QT-12, QT-17, TN-17, mock |
| C-78 | Loại biên bản `PICKUP`, `RETURN`; `handoverInspectionId` đổi thành `pickupInspectionId`. Sửa C-60 | ERD Mapping 4 ràng buộc 1 | Chưa: front-end, mock |
| C-79 | Mỗi mục đích xử lý dữ liệu là một văn bản có phiên bản riêng (`TermsVersion.kind` là mục đích, `versionNo` số nguyên, `id` = `{policyId}:{versionNo}`). `GET /terms-versions/current` thêm `consentDocuments[]` (mỗi phần tử là `TermsVersion` kèm `required`, `title`, `content`); đăng ký và `POST /me/consents` gửi `{ purpose, versionNo }` theo từng mục đích; `GET /me/consents` mỗi mục có `currentVersionNo`, bỏ `meta.currentTermsVersion`. Chi tiết ở `docs/backend/04-hop-dong-api.md` mục 7 | ERD (ConsentRecord trỏ PolicyVersion), UC-31 | Báo cáo đã đúng. Chưa: KH-01 (`RegisterPage`, `TermsText`), KH-03, GD-03 (chọn `kind`), kiểu `TermsVersion`, mock |
| C-80 | Mẫu xe theo ERD (`brand`, `modelName`, `modelYear`, `vehicleType`, `energySource`, `seatingCapacity`, `engineCc` hoặc `motorPowerKw`, `requiredLicenseClass`); bỏ tập mã `type` ở CLAUDE.md 12.3a, `fuel`, `transmission`. Thay 19.10 phần loại xe | ERD trang 2, Mapping 2; BR-L02, L03, L05 | Báo cáo đã đúng. Chưa: QT-20, KH-04, KH-05, mock, Figma |
| C-81 | Kiểm tra sẵn sàng gửi đủ C1–C6 (NVVH xác nhận cả sáu, giao diện điền sẵn C2, C4–C6); trái dữ liệu trả 422 `READINESS_CHECK_MISMATCH`. Sửa 19.11 | ERD Mapping 4 ràng buộc 6 | Chưa: TN-14, mock |
| C-82 | Bỏ `/vehicles/{id}/cleaning-checklist` (danh sách vệ sinh chỉ trên thiết bị, kết quả là C1) và `/vehicles/{id}/maintenance-deferral` (hẹn ngày là lệnh bảo dưỡng có `scheduledStartAt`); nhắc nợ giữ API, lưu là thông báo. Sửa 19.16 | ERD không có các thực thể này | Báo cáo (Phụ lục, Chương 5). Chưa: TN-14, QT-08, mock |

Còn chờ nhóm: cột `version` cho ETag ở các bảng FSM ngoài `incident`, `maintenance_order` (ERD-17); ODO khi hoàn tất bảo dưỡng để tính `last_maintenance_odo` (ERD-14); lỗi trong SQL ràng buộc (ERD-19, ERD-21).

### 19.35. Người trả xe (01/01/2027, chốt Q-05, BE-C11)

- "Người trả xe" ở AC-13 là người mang xe tới trả. NVVH ghi ở TN-08 (không bắt buộc, chỉ khi khác khách), gửi `returnedByName` trong `POST /rental-orders/{id}/return` (2 đến 100 ký tự).
- Không đổi ERD: tên lưu trong lưu vết của lệnh nhận lại xe, như kết quả xác minh sự cố. Lưu vết không sửa, không xóa được, nên tên người thứ ba cũng ở lại đó. `GET /audit-events` không trả nội dung này.
- API đơn thuê và sự cố trả cho nhân viên: `returnedByName`, `receivedByName` (nhân viên nhận xe lại); sự cố thêm `customerName`. Khách không nhận ba trường này.
- `returnedByName` trước đây ở mock là nhân viên nhận xe; nay đổi nghĩa như trên.
