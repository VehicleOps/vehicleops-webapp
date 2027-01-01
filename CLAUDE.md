# CLAUDE.md — Đặc tả UI/UX và kế hoạch Front-end của VehicleOps

Tài liệu này là nguồn tham chiếu chính để hiểu, lập kế hoạch và hiện thực toàn bộ giao diện người dùng (front-end) của VehicleOps. Đây là tài liệu đặc tả và lập kế hoạch, không phải mã nguồn. Khi bắt đầu một phiên làm việc về front-end trong thư mục này, đọc tài liệu này trước khi đọc báo cáo hay mở Figma.

## 0. Cách đọc tài liệu

Tài liệu tách thành nhiều tệp: CLAUDE.md (tệp này), `docs/uiux/dac-ta-man-hinh*.md` (Mục 7, đặc tả từng màn, chia theo phân hệ; mục lục ở `dac-ta-man-hinh.md`), `docs/uiux/lich-su-thong-nhat.md` (Mục 19, lịch sử thống nhất), `docs/uiux/cay-dieu-huong.md` (Mục 4.1), `docs/uiux/danh-muc-man-hinh.md` (Mục 6.2 đến 6.8), `docs/uiux/luong-nguoi-dung.md` (Mục 8). Chỗ nào ghi "Mục 7.x" hay "Mục 19.x" thì xem tệp tương ứng.

### 0.1. Nhãn nguồn

Mọi khẳng định quan trọng đều gắn nhãn nguồn:

| Nhãn | Ý nghĩa |
|---|---|
| `[REPORT]` | Lấy từ báo cáo LaTeX (`chapters/*.tex`). Ghi kèm mục, bảng hoặc mã yêu cầu khi có. |
| `[FIGMA]` | Lấy từ file Figma `UI_UX` (file key `07HYDPnnz8G8OJN0ILGRdA`). Ghi kèm page và tên khung. |
| `[SOURCE]` | Lấy từ mã nguồn có trong thư mục (hiện chỉ có `demo-api/`, là mock API, không phải front-end). |
| `[API]` | Lấy từ đặc tả API trong báo cáo (Mục Thiết kế API ở `05_phantichthietke.tex` và Phụ lục API ở `11_phuluc.tex`) hoặc từ `demo-api/`. |
| `[PROPOSED]` | Đề xuất của tài liệu này, chưa có trong nguồn nào. Cần nhóm xác nhận trước khi coi là yêu cầu. |
| `[UNCONFIRMED]` | Nguồn chưa nói rõ hoặc mâu thuẫn. Có câu hỏi tương ứng ở Mục 19. |

### 0.2. Quy ước mã

- Mã trang theo phân hệ: `KH-xx` (Khách hàng), `TN-xx` (Tác nghiệp), `QT-xx` (Quản trị), `GD-xx` (Quản trị chính sách, vai trò Giám đốc), `HT-xx` (Quản trị hệ thống), `NB-00` (đăng nhập nội bộ dùng chung). `[REPORT]` Mục Thiết kế sitemap; `[FIGMA]`.
- Chữ cái sau mã trang là biến thể trạng thái của cùng một trang, ví dụ `KH-08a` đến `KH-08i`. Một mã trang là một route; các biến thể là trạng thái của route đó, không phải route riêng, trừ khi Mục 6 ghi khác.
- `OV-*` là lớp phủ (hộp thoại, menu trượt, cảnh báo) trong Figma.
- Mã nghiệp vụ `UC-`, `FR-`, `NFR-`, `BR-`, `US-` và mã chuyển trạng thái (`R05`, `K04`, `V09`, ...) chỉ dùng để truy vết. **Không bao giờ hiển thị trên giao diện.** `[REPORT]` Bảng nguyên tắc thiết kế giao diện; `[FIGMA]` khung "Bìa".
- Giá trị trạng thái của FSM giữ nguyên tên tiếng Anh trong mã và API (`IN_PROGRESS`), còn trên giao diện luôn hiển thị nhãn tiếng Việt (Mục 9.6).

### 0.3. Tình trạng tài liệu nguồn tại thời điểm viết (02/12/2026)

| Nguồn | Vị trí | Tình trạng |
|---|---|---|
| Báo cáo | `main.tex`, `chapters/00_*.tex` đến `11_phuluc.tex`; bản PDF `main.pdf` | Đã cập nhật theo góp ý UI/UX và đã thống nhất với API và Figma ngày 02/12/2026 (vai trò Giám đốc, năm phân hệ, năm ứng dụng giao diện, thang mức độ và ưu tiên mới, thời hạn xác minh sự cố, các endpoint phục vụ giao diện). Danh sách thống nhất ở Mục 19.1. |
| Đặc tả API | Mục Thiết kế API ở `chapters/05_phantichthietke.tex`; Phụ lục API ở `chapters/11_phuluc.tex` (111 dòng, khoảng 140 cặp phương thức và đường dẫn); bản tách `thiet-ke-chung/api/api_section.tex` | `api_section.tex` là bản sao của mục Thiết kế API trong chương 5, được tạo lại ngày 02/12/2026. Khi sửa API, sửa chương 5 và phụ lục trước rồi sao lại. |
| Figma | https://www.figma.com/design/07HYDPnnz8G8OJN0ILGRdA/UI_UX | 12 page: Design system, Bìa, và 10 page prototype (5 phân hệ × 2 thiết bị). Bản máy tính có 291 khung, trong đó 277 màn mang mã trang (14 khung còn lại là trạng thái chung và ghi chú; đếm bằng Figma MCP ngày 13/12/2026: Khách hàng 87, Tác nghiệp 87, Quản trị 72, Quản trị hệ thống 27, Quản trị chính sách 18) và 129 flow (số flow chưa đếm lại). Đã truy cập đầy đủ qua Figma MCP. |
| Đặc tả màn cũ | `thiet-ke-chung/dac-ta-man-hinh-figma.md` | Viết trước khi có Figma và trước khi tách vai trò Giám đốc (25/11/2026); đầu tệp đã ghi chú là bản cũ. Chỉ dùng để hiểu ý đồ màn. |
| Sitemap | `thiet-ke-chung/sitemap/sitemap.drawio`, `images/sitemap/SM-0` đến `SM-5`; mã sinh ở `thiet-ke-chung/wireframes/src/sitemap.py` | Đã cập nhật năm phân hệ. |
| Wireframe cũ | `thiet-ke-chung/wireframes/` (W1 đến W6) | Thay thế bởi Figma; chỉ dùng tham khảo. |
| Mã front-end | Không có | **Chưa có dòng mã front-end nào.** Mọi màn trong tài liệu có trạng thái hiện thực "Chưa có". |
| Mock API | `demo-api/server.js` (cùng `domain.js`, `extra-customer.js`, `extra-ops.js`, `extra-admin.js`), `demo-api/README.md` | Node.js thuần, dữ liệu trong bộ nhớ, minh họa hợp đồng API cho 9 cảnh demo. Không phải back-end thật. |

---

## Quy ước dữ liệu mẫu

Tên người trong dữ liệu mẫu (Figma, mock API, dữ liệu thử) không dùng các tên Nguyệt, Minh, Chi, Châu. Tên đang dùng: ROM Phạm Long (NV-0001), Giám đốc Trần Hùng (NV-0002), IT Admin Đặng Quân (NV-0003), NVVH Nguyễn Văn, Lê Hoa, Mai Anh, Hồ Nam, Quốc Bảo; khách Lê Thảo, Ngô Tuấn, Trần Bảo, Đỗ Khang, Vũ Hà. Không ghi quy ước này vào báo cáo.

## 1. Tổng quan dự án

### 1.1. Mục đích

VehicleOps là hệ thống quản lý vận hành cho cơ sở cho thuê phương tiện tự lái (xe máy, xe máy điện, ô tô 4 đến 7 chỗ) quy mô siêu nhỏ và nhỏ tại Việt Nam, một doanh nghiệp có thể có nhiều chi nhánh (multi-branch, không phải multi-tenant). `[REPORT]` Chương 1, Mục 4.2.1.

### 1.2. Vấn đề cần giải quyết

`[REPORT]` Mục Tổng quan về hệ thống (`04_hethongdexuat.tex`):

1. Trạng thái phương tiện không nhất quán giữa các nhân viên, các ca và giữa giấy tờ với thực tế. Giải pháp: Vehicle FSM và bước kiểm tra sẵn sàng C1 đến C6.
2. Thông tin bị đứt giữa các ca làm việc. Giải pháp: quy trình bàn giao ca P4 và ShiftHandover FSM.
3. Khó truy xuất lịch sử khi tranh chấp (hư hỏng, khấu trừ cọc, vi phạm giao thông). Giải pháp: mọi biên bản kiểm tra, sự cố, khoản khấu trừ đều liên kết với phương tiện và đơn thuê, có ảnh bằng chứng và lưu vết không sửa được.

### 1.3. Hai chức năng AI

| Mã | Chức năng | Vai trò trên giao diện |
|---|---|---|
| RP-01 | AI Incident Triage: đề xuất mức độ phương án sự cố (mức độ nghiêm trọng, mức ưu tiên), hướng xử lý, có chặn khai thác hay không. Kết hợp luật nền và LLM. | Chỉ là đề xuất, đặt trong khung AI, cạnh mức nền theo luật. ROM phê duyệt, điều chỉnh hoặc từ chối (human-in-the-loop). `[REPORT]` FR-11, BR-P12 |
| RP-02 | Tỷ lệ rủi ro khách hàng và dự báo nhu cầu theo ngày. | Tỷ lệ rủi ro chỉ hiện cho NVVH, ROM; khách không bao giờ thấy. Dự báo nhu cầu hiện trên lịch phân bổ (tham khảo) và gợi ý mẫu xe cho khách. `[REPORT]` FR-16, FR-17, BR-S24 đến S26 |

### 1.4. Thực thể nghiệp vụ và bảy FSM

Bảy thực thể có vòng đời được mô hình hóa bằng FSM; mọi thay đổi trạng thái chỉ đi qua lệnh có tên (Mục 12). `[REPORT]` Mục 4.1.4.

| FSM | Trạng thái |
|---|---|
| Vehicle | `AVAILABLE`, `RESERVED`, `IN_USE`, `RETURNED_INSPECTING`, `CLEANING`, `MAINTENANCE`, `OUT_OF_SERVICE`, `RETIRED` |
| RentalOrder | `PENDING_APPROVAL`, `CONFIRMED`, `IN_PROGRESS`, `OVERDUE`, `RETURNED`, `OPERATIONALLY_CLOSED`, `SETTLED`, `REJECTED`, `CANCELLED`, `NO_SHOW` |
| Inspection (biên bản kiểm tra) | `IN_PROGRESS`, `RECORDED`, `CONFIRMED`, `COMPARED`, `VOIDED` |
| Incident (sự cố) | `RECORDED`, `VERIFIED`, `PROPOSAL`, `PROCESSED`, `DISPUTED`, `CLOSED` |
| MaintenanceOrder (lệnh bảo dưỡng) | `OPEN`, `IN_PROGRESS`, `AT_GARAGE`, `COMPLETED`, `CANCELLED` |
| Deposit (tiền cọc) | `PENDING`, `HELD`, `SETTLING`, `HOLDBACK`, `DEBT`, `REFUNDED`, `CLEARED`, `WRITTEN_OFF`, `FORFEITED`, `CANCELLED` |
| ShiftHandover (bàn giao ca) | `DRAFT`, `SUBMITTED`, `DISCREPANCY`, `ESCALATED`, `ACKNOWLEDGED`, `RESOLVED` |

Sáu điều kiện kiểm tra sẵn sàng (guard của V09): C1 vệ sinh và an toàn cơ bản; C2 mức nhiên liệu hoặc pin không thấp hơn ngưỡng; C3 phụ kiện đủ (xe điện có cáp sạc); C4 không còn sự cố mở ảnh hưởng khai thác và mọi đề xuất RP-01 liên quan đã được ROM xử lý; C5 không có cờ bảo dưỡng chưa được ROM quyết định; C6 đăng kiểm và BH TNDS còn hiệu lực đến hết lượt thuê kế tiếp. `[REPORT]` Bảng điều kiện kiểm tra sẵn sàng.

Sáu nhóm thông tin bắt buộc của biên bản kiểm tra: ODO; nhiên liệu hoặc pin; ngoại thất (vỏ, lốp, đèn); an toàn (phanh, còi, gương); giấy tờ xe và phụ kiện; xác nhận của khách kèm ảnh. `[REPORT]` BR-S08; `[FIGMA]` TN-12a.

### 1.5. Tham số chính sách hiển thị trên giao diện

Mọi con số dưới đây trên prototype chỉ là giá trị minh họa. Front-end luôn đọc giá trị thật từ API tham số chính sách, không viết cứng. `[REPORT]` Bảng miền giá trị tham số (`tab:thamso`); `[FIGMA]` khung "Ghi chú · giá trị cấu hình".

| Ký hiệu | Ý nghĩa | Mặc định | Miền |
|---|---|---|---|
| H | Mốc hủy được hoàn toàn bộ cọc, tính trước giờ nhận | 24 giờ | 1–72 giờ |
| W | Thời gian chờ khách đến nhận | 60 phút | 15–120 phút |
| — | Mức mất cọc giữ chỗ khi hủy muộn hoặc không đến | 20% | 0–50% |
| G | Ân hạn trả xe trễ | 30 phút | 0–60 phút |
| M | Trễ quá M giờ tính thêm một ngày | 4 giờ | 1–12 giờ |
| X | Trễ quá X giờ, không liên lạc được thì xử lý như mất xe | 24 giờ | 12–72 giờ |
| K | Hạn khiếu nại kết quả sự cố | 7 ngày | 3–14 ngày |
| V | Thời hạn xác minh sự cố, tính từ khi ghi nhận | 6 giờ | 1–24 giờ |
| N | Nhắc trước khi hết hạn đăng kiểm, bảo hiểm | 30 ngày | 15–60 ngày |
| T | Hạn xác nhận bàn giao ca | 60 phút | 15–120 phút |
| L | Ngưỡng lệnh bảo dưỡng liên tiếp | 3 lệnh | 2–5 lệnh |
| P | Giữ chỗ tạm chờ đặt cọc trực tuyến | 15 phút | 15–30 phút |
| — | Tỷ lệ giữ cọc dự phòng / thời gian giữ | 30% / 15 ngày | 10–50% / 15–30 ngày |
| — | Khoảng đệm quay vòng | 120 phút | 30–180 phút |
| — | Ngưỡng năng lượng khi bàn giao | 50% | 25–100% |
| — | Thời hạn lưu ảnh giấy tờ | 3 năm | 1–3 năm |
| θ | Ngưỡng rủi ro chuyển đơn sang chờ duyệt | 0,30 | 0,10–0,90 |

---

## 2. Phạm vi sản phẩm và vai trò người dùng

### 2.1. Năm vai trò có tài khoản

`[REPORT]` Mục 1.4.2, Bảng nhóm người dùng (`tab:user-groups-a`), ma trận quyền (`tab:rbac`).

| Vai trò | Tên trên giao diện | Phân hệ | Phạm vi dữ liệu | Trách nhiệm chính |
|---|---|---|---|---|
| Khách hàng | (không hiển thị vai trò) | Khách hàng | Chỉ dữ liệu của chính mình | Tìm và đặt xe theo mẫu xe, xác nhận hợp đồng, đặt cọc trực tuyến, gia hạn, hủy, gửi sự cố, khiếu nại, đánh giá, quản lý tài khoản và sự đồng ý dữ liệu cá nhân. |
| NVVH (Nhân viên vận hành) | "Nhân viên vận hành" | Tác nghiệp | Chỉ chi nhánh được gán | Tạo đơn hộ, kiểm tra trước giao xe, giấy tờ, biên bản kiểm tra, giao và nhận xe, thu tiền tại quầy, vệ sinh và kiểm tra sẵn sàng, ghi nhận và xác minh sự cố, lệnh bảo dưỡng, bàn giao và tiếp nhận ca. |
| ROM (Rental Operations Manager) | "Quản lý vận hành"; với chi nhánh: "Quản lý chi nhánh" | Quản trị | Các chi nhánh mình phụ trách (mỗi chi nhánh đang hoạt động có đúng một ROM, C-75); doanh nghiệp chỉ có một ROM thì là toàn bộ | Hộp thư quyết định: duyệt đơn chờ duyệt, xét duyệt đề xuất RP-01, khiếu nại, cờ bảo dưỡng, biên bản bị phản đối, công nợ quá hạn; xử lý vi phạm giao thông, chênh lệch và quá hạn bàn giao ca; quản lý đội xe, mẫu xe, bảng giá; phân công; báo cáo. |
| Giám đốc | "Giám đốc" | Quản trị chính sách | Toàn bộ chi nhánh | **Vai trò duy nhất được thay đổi chính sách**: tham số chính sách, tham số AI, phát hành văn bản điều khoản; xem báo cáo vận hành. |
| IT Admin | "Quản trị hệ thống" | Quản trị hệ thống | Toàn bộ chi nhánh | Tài khoản (kèm mã nhân viên), vai trò, chi nhánh (kèm ROM phụ trách), hỗ trợ truy cập, kết nối dịch vụ bên ngoài (VNPay, email, LLM), nhật ký thay đổi. Không quyết định nghiệp vụ, không đổi chính sách. |

Actor không phải người: Hệ thống (tác vụ nền, bộ định thời, AI), cổng thanh toán VNPay. Bên liên quan không có tài khoản: garage, cơ quan chức năng. `[REPORT]` Bảng `tab:user-groups-b`.

### 2.2. Quy tắc kiêm nhiệm

`[REPORT]` BR-S38, BR-S14, BR-P10.

- Một tài khoản có thể mang nhiều vai trò. Kiêm nhiệm được phép: ROM và NVVH; Giám đốc và ROM.
- Không được phép: IT Admin cùng bất kỳ vai trò Giám đốc, ROM, NVVH. Thao tác gán vi phạm bị từ chối toàn bộ, vai trò cũ giữ nguyên.
- Người ghi nhận một sự cố không được phê duyệt đề xuất của chính sự cố đó, kể cả khi tài khoản kiêm ROM.
- NVVH ca sau không được tự tiếp nhận ca do chính mình gửi. `[SOURCE]` `demo-api` cảnh 8.

### 2.3. Ma trận quyền (rút gọn cho giao diện)

`[REPORT]` Bảng `tab:rbac`. "Xem" là chỉ đọc; "Thực hiện" là tạo, cập nhật, thao tác; "Duyệt" là quyết định; "Cấu hình" là đổi tài khoản, vai trò, tham số hoặc kết nối.

| Nhóm chức năng | ROM | Giám đốc | IT Admin | NVVH | Khách hàng |
|---|---|---|---|---|---|
| Phương tiện | Xem; Thực hiện; Duyệt (khai thác, thanh lý) | Xem | — | Xem | Xem (xe khả dụng) |
| Mẫu xe, bảng giá | Thực hiện | Xem | — | Xem | Xem |
| Đơn thuê | Xem; Duyệt (đơn chờ duyệt) | Xem | — | Xem; Thực hiện (đơn hộ, hủy, gia hạn) | Thực hiện (đơn của mình) |
| Kiểm tra, bàn giao, nhận lại | Xem | Xem | — | Thực hiện | Duyệt (xác nhận biên bản) |
| Vệ sinh, kiểm tra sẵn sàng | Xem; Duyệt (cờ bảo dưỡng) | Xem | — | Thực hiện; Duyệt (xác nhận kết quả) | — |
| Sự cố, vi phạm | Xem; Duyệt; Phân công | Xem | — | Thực hiện (ghi nhận, xác minh, thực hiện) | Xem; Thực hiện (gửi, khiếu nại) |
| Lệnh bảo dưỡng | Thực hiện; Duyệt (hủy); Phân công | Xem | — | Thực hiện | — |
| Bàn giao ca | Xem; Duyệt; Phân công | Xem | — | Thực hiện | — |
| Cọc, phụ phí, thanh toán | Xem | Xem | — | Thực hiện (thu tại quầy) | Thực hiện (trực tuyến) |
| Báo cáo vận hành | Xem | Xem | — | — | — |
| Tài khoản, vai trò, chi nhánh | Xem | Xem | Cấu hình | — | Tài khoản của mình |
| Tham số chính sách, tham số AI, văn bản điều khoản | Xem | **Cấu hình** | Xem | — | Xem văn bản điều khoản |
| Kết nối dịch vụ bên ngoài | — | Xem | Cấu hình | — | — |
| Audit trail | Xem | Xem | Xem | — | — |

Quyền là thuộc tính của lõi nghiệp vụ, không phải của giao diện: front-end ẩn hoặc tắt thao tác theo quyền để người dùng không bấm nhầm, nhưng API luôn kiểm tra lại và có thể trả 403 (Mục 13). `[API]` Nguyên tắc "một API dùng chung, phân quyền ở lõi".

### 2.4. Ngoài phạm vi

- Chấm công, đi trễ, về sớm của nhân viên (nghiệp vụ nhân sự). `[REPORT]` qua `dac-ta-man-hinh-figma.md` mục QT-13.
- Ứng dụng di động cài đặt (native, Flutter). Toàn bộ là web responsive. `[REPORT]` RB-05, Mục Front-end.
- Render phía máy chủ, SEO. `[REPORT]` Mục Front-end.
- Nhiều doanh nghiệp độc lập (multi-tenant). `[REPORT]` Mục 4.1.2.
- Kế toán, hóa đơn điện tử. Không có yêu cầu chức năng nào trong báo cáo `[REPORT]` Chương 4; không thiết kế màn nào.

---

## 3. Các phân hệ chức năng

`[REPORT]` Mục 1.5 Phạm vi kỹ thuật; `[FIGMA]` page Bìa.

| Phân hệ | Người dùng | Đặc điểm | Page Figma |
|---|---|---|---|
| Khách hàng | Khách hàng, khách vãng lai | Website responsive tách biệt với bốn phân hệ nội bộ về giao diện, tài khoản và quyền; dùng chung lõi nghiệp vụ. Trang chủ là landing page giới thiệu dịch vụ. | Khách hàng · Máy tính (`106:2821`); Khách hàng · Điện thoại (`6:2`) |
| Tác nghiệp | NVVH | Progressive Web App, hoạt động ngoại tuyến khi lập biên bản, header có chi nhánh và huy hiệu đồng bộ. | Tác nghiệp · Máy tính (`106:2822`); Tác nghiệp · Điện thoại (`6:3`) |
| Quản trị | ROM | Mở đầu bằng Hộp thư quyết định; bộ lọc chi nhánh. | Quản trị · Máy tính (`6:4`); Quản trị · Điện thoại (`106:2823`) |
| Quản trị chính sách | Giám đốc | Tham số chính sách, tham số AI, văn bản điều khoản; báo cáo chỉ xem. | Quản trị chính sách · Máy tính (`277:6363`); · Điện thoại (`277:6364`) |
| Quản trị hệ thống | IT Admin | Tài khoản, chi nhánh, dịch vụ bên ngoài, nhật ký. | Quản trị hệ thống · Máy tính (`52:540`); · Điện thoại (`106:2824`) |

### 3.1. Quan hệ giữa các phân hệ

```mermaid
flowchart LR
  KH[Phân hệ Khách hàng] -- đặt đơn, cọc, sự cố, khiếu nại --> CORE[(Lõi nghiệp vụ / API dùng chung)]
  TN[Phân hệ Tác nghiệp] -- giao nhận xe, biên bản, sự cố, ca --> CORE
  QT[Phân hệ Quản trị] -- quyết định, đội xe, phân công, báo cáo --> CORE
  GD[Phân hệ Quản trị chính sách] -- tham số, văn bản điều khoản --> CORE
  HT[Phân hệ Quản trị hệ thống] -- tài khoản, chi nhánh, kết nối --> CORE
  CORE -- thông báo --> KH
  CORE -- việc được giao, sự cố cần xác minh --> TN
  CORE -- Hộp thư quyết định --> QT
  VNPay[(VNPay)] -- IPN --> CORE
```

Không phân hệ nào gọi sang phân hệ khác; mọi tương tác đi qua dữ liệu trong lõi. Ví dụ: khách gửi sự cố ở KH-16 làm xuất hiện mục "Sự cố cần xác minh" ở TN-01; NVVH xác nhận đủ căn cứ ở TN-17 làm xuất hiện đề xuất ở QT-01. `[REPORT]` Mục Kiến trúc hệ thống.

### 3.2. Các hành trình chính

| Hành trình | Phân hệ tham gia | Use case |
|---|---|---|
| Một lượt thuê trực tuyến: tìm xe → đặt → hợp đồng, cọc → nhận xe → sử dụng, gia hạn → trả xe → quyết toán → hoàn cọc dự phòng | KH, TN, (QT nếu chờ duyệt) | UC-04 đến UC-09, UC-12, UC-13 |
| Lượt thuê tại quầy | TN | UC-10, UC-12, UC-13 |
| Quay vòng phương tiện: nhận lại → đối chiếu → vệ sinh → kiểm tra sẵn sàng | TN, QT | UC-13, UC-15, UC-22 |
| Xử lý sự cố: ghi nhận → xác minh → RP-01 → ROM quyết định → thực hiện → khiếu nại | KH, TN, QT | UC-16, UC-20, UC-09 |
| Bàn giao ca | TN, QT | UC-18, UC-23 |
| Vi phạm giao thông | QT, TN, KH | UC-21 |
| Bảo dưỡng | QT, TN | UC-22, UC-17 |
| Thay đổi chính sách | GD | UC-28, UC-31 |
| Quản trị tài khoản | HT | UC-27 |

---

## 4. Kiến trúc thông tin

### 4.1. Cây điều hướng tổng thể

Đầy đủ ở `docs/uiux/cay-dieu-huong.md`. Tóm tắt: năm phân hệ (Khách hàng, Tác nghiệp, Quản trị, Quản trị chính sách, Quản trị hệ thống) cùng NB-00 đăng nhập nội bộ dùng chung; mỗi nút lá là một mã trang (route), biến thể là trạng thái của route. `[REPORT]` Mục Thiết kế sitemap; `[FIGMA]`.

### 4.2. Điểm vào và điểm ra của từng phân hệ

| Phân hệ | Điểm vào | Trang đầu sau đăng nhập | Điểm ra |
|---|---|---|---|
| Khách hàng | URL website; KH-00 cho khách vãng lai | Giữ trang đang ở; nếu đăng nhập từ KH-02 thì về trang trước đó, trường hợp cần cập nhật sự đồng ý thì hiện banner dẫn tới KH-03 `[FIGMA]` KH-02d | Đăng xuất ở KH-17 → KH-00 |
| Nội bộ | NB-00 | NVVH → TN-00; ROM → QT-01; Giám đốc → GD-01; IT Admin → HT-01; kiêm nhiệm → màn chọn phân hệ `[REPORT]` UC-02 bước 7 luồng 6b | Đăng xuất ở cuối thanh bên (máy tính, menu trượt điện thoại); Tác nghiệp trên điện thoại: biểu tượng đăng xuất ở header của Ca của tôi. Tài khoản kiêm nhiệm có thêm "Đổi phân hệ" ngay trên Đăng xuất, về NB-00c. `[FIGMA]` |

---

## 5. Cấu trúc điều hướng

### 5.1. Phân hệ Khách hàng

Màu, kích thước và vị trí trên thanh điều hướng theo Mục 9.0. Các mục và nhãn theo mục này.

`[FIGMA]` component `kh/nav-desktop` (biến thể `active=home|tim-xe|don|thong-bao|tai-khoan|out`), `kh/nav-mobile` (`auth=in|out`), `kh/menu` (`auth=in|out`).

- **Máy tính:** thanh ngang cao 64 px, nền `surface`, viền dưới `border`, lề ngang 48 px. Trái: logo chữ "VehicleOps" (về KH-00). Phải: Tìm xe, Đơn của tôi, Thông báo, Tài khoản; mục đang mở in đậm màu `primary`. Khi chưa đăng nhập: thay Đơn của tôi, Thông báo, Tài khoản bằng hai nút Đăng nhập, Đăng ký.
- **Trang chủ KH-00:** thêm các mục cuộn tới khối trong trang: Loại xe, Quy trình, Chính sách, Chi nhánh, Hỏi đáp. `[REPORT]` qua đặc tả màn KH-00.
- **Điện thoại:** thanh trên cao 56 px (logo, chuông thông báo, nút menu); menu trượt rộng 300 px chứa cùng các mục. Chưa đăng nhập: thanh trên có nút Đăng nhập.
- Không có breadcrumb. Các trang con có nút quay lại (mũi tên trái + tiêu đề) ở đầu nội dung, ví dụ "← Hợp đồng và đặt cọc". `[FIGMA]` KH-08a.

### 5.2. Phân hệ Tác nghiệp

Màu, vị trí header và bề rộng nội dung theo Mục 9.0. Các mục, nhãn và huy hiệu đồng bộ theo mục này.

`[FIGMA]` `tn/sidebar` (`active=viec|tao-don|ca|su-co`), `tn/tabbar` (cùng biến thể), `tn/header`, `sync-badge`.

- **Máy tính:** header trên cùng toàn chiều rộng: tiêu đề màn (h2), dòng phụ "CN Quận 1, Nguyễn Văn"; bên phải huy hiệu đồng bộ. Thanh bên trái 240 px, nhãn nhóm "TÁC NGHIỆP", bốn mục có biểu tượng: Việc hôm nay, Tạo đơn, Ca của tôi, Sự cố. Nội dung chính căn giữa, rộng 720 px.
- **Điện thoại:** header 64 px; thanh tab đáy 64 px với bốn mục trên.
- Trang con có nút quay lại trong header (ví dụ "← Sự cố SC-089").
- Huy hiệu đồng bộ luôn hiện, ba trạng thái: "Đã đồng bộ" (good), "Chờ đồng bộ n" (warning), "Ngoại tuyến" (neutral). `[FIGMA]` `sync-badge`; `[REPORT]` NFR-05.

### 5.3. Phân hệ Quản trị (ROM)

`[FIGMA]` `qt/sidebar` (`active=hop-thu|don-thue|ca|doi-xe|su-co|bao-cao`), `admin/topbar-mobile`.

- **Máy tính:** thanh bên 256 px: logo, dòng "Phạm Long, Quản lý vận hành"; bộ chọn chi nhánh "Tất cả chi nhánh (3)" có mũi tên; sáu mục: Hộp thư quyết định (kèm số đếm), Đơn thuê, Ca làm việc, Đội xe, Sự cố, Báo cáo; chân thanh bên "Phạm vi: Quận 1, Quận 3, Thủ Đức".
- Hộp thư quyết định dùng bố cục ba cột: thanh bên, danh sách mục (320 px), khung chi tiết (phần còn lại). Các trang khác dùng tiêu đề trang (h1) và hàng tab ngang ngay dưới.
- **Điện thoại:** thanh trên 56 px ("Quản trị", dòng phụ tên và chi nhánh), menu trượt chứa thanh bên. Bảng nhiều cột chuyển thành danh sách thẻ. Ở Hộp thư quyết định, danh sách và chi tiết là hai màn nối tiếp (chi tiết có liên kết "← Hộp thư quyết định").

### 5.4. Phân hệ Quản trị chính sách (Giám đốc)

`[FIGMA]` `gd/sidebar` (component đơn, chưa có biến thể active).

- **Máy tính:** thanh bên 256 px: logo, "Trần Hùng, Giám đốc"; hai mục Chính sách, tham số và Báo cáo; chân thanh bên "Phạm vi: toàn bộ chi nhánh; người duy nhất được thay đổi chính sách". Trang Chính sách có ba tab: Tham số chính sách, Tham số AI, Văn bản điều khoản; nút "Lịch sử thay đổi" (tới GD-04) và "Lưu thay đổi" ở đầu trang. Mục Báo cáo mở GD-05a, có hai tab Vận hành và Đánh giá dịch vụ, cùng nội dung với QT-18a và QT-19 nhưng chỉ xem.
- **Điện thoại:** thanh trên và menu trượt `OV-menu Quản trị chính sách`.

### 5.5. Phân hệ Quản trị hệ thống (IT Admin)

`[FIGMA]` `htside` (`active=tai-khoan|chi-nhanh|dich-vu|nhat-ky`).

- **Máy tính:** thanh bên 256 px: logo, "Đặng Quân, Quản trị hệ thống"; bốn mục Tài khoản, Chi nhánh, Dịch vụ bên ngoài, Nhật ký; chân thanh bên "Phạm vi: toàn hệ thống; không duyệt quyết định nghiệp vụ, không thay đổi chính sách".
- **Điện thoại:** thanh trên và menu trượt; bảng thành danh sách thẻ.

### 5.6. Khác biệt điều hướng theo vai trò

| Tình huống | Hành vi |
|---|---|
| Tài khoản kiêm ROM và NVVH | Sau NB-00 hiện màn chọn phân hệ (NB-00c) với hai nút "Phân hệ Quản trị", "Phân hệ Tác nghiệp". `[FIGMA]` |
| Tài khoản kiêm Giám đốc và ROM | NB-00c trên page Quản trị chính sách: "Tài khoản của bạn có vai trò Giám đốc và ROM", hai nút "Phân hệ Quản trị chính sách", "Phân hệ Quản trị". `[FIGMA]` Mỗi page Figma chỉ vẽ tổ hợp kiêm nhiệm liên quan tới page đó; ứng dụng thật hiện nút cho mọi phân hệ tài khoản được phép vào. |
| Tài khoản chưa được gán vai trò hoặc chi nhánh | NB-00d: không cấp phiên, banner hướng dẫn liên hệ IT Admin. |
| Tài khoản bị khóa | NB-00b (nội bộ) hoặc KH-02c (khách). |
| Người dùng nội bộ mở URL phân hệ không có quyền | `[PROPOSED]` Chuyển về phân hệ mặc định của vai trò kèm thông báo; nếu không có vai trò phù hợp thì về NB-00d. Chưa có khung Figma. |


---

## 6. Danh mục màn hình đầy đủ

### 6.1. Quy ước của danh mục

- Danh mục liệt kê **mọi khung** trên page máy tính của Figma. Mỗi khung máy tính có đúng một khung điện thoại cùng tên trên page điện thoại tương ứng (trừ các ngoại lệ ở 6.8). `[FIGMA]`; `[REPORT]` nguyên tắc "Một chức năng, hai bố cục".
- Cột **Loại**: `Trang` (route), `Biến thể` (trạng thái của route), `Hộp thoại`, `Ngăn kéo` (drawer bên phải trên máy tính, bottom sheet trên điện thoại), `Lớp phủ` (popover, menu).
- Cột **Vào từ / Đi tới** ghi theo liên kết prototype trong Figma (tên lớp `go:<mã>`) và theo luồng trong báo cáo. Liên kết không có trong prototype nhưng suy ra từ báo cáo được đánh dấu `*`.
- Cột **Hiện thực**: tất cả là "Chưa có" vì chưa có mã front-end (`[SOURCE]` không có thư mục ứng dụng giao diện). Không lặp lại cột này trong các bảng dưới.
- Chi tiết mục đích, thành phần, dữ liệu, quy tắc của từng mã trang nằm ở Mục 7.

### 6.2 đến 6.8. Danh mục theo phân hệ

Bảng khung (tên, loại, vào từ, đi tới, UC) của NB-00, Khách hàng, Tác nghiệp, Quản trị, Quản trị chính sách, Quản trị hệ thống và bảng chênh lệch máy tính / điện thoại nằm ở `docs/uiux/danh-muc-man-hinh.md`. Mục 6.2 là NB-00, 6.3 Khách hàng, 6.4 Tác nghiệp, 6.5 Quản trị, 6.6 Quản trị chính sách, 6.7 Quản trị hệ thống, 6.8 chênh lệch hai bản. Mở tệp đó khi cần tra mã khung hoặc luồng vào/ra của một màn.

### 6.9. Trạng thái dùng chung

`[FIGMA]` Khung `Trạng thái chung · Quản trị`, `Trạng thái chung · Quản trị hệ thống`, và bản điện thoại của Khách hàng, Tác nghiệp: năm mẫu trạng thái áp dụng cho mọi màn có thao tác ghi hoặc danh sách:

| Mẫu | Mô tả | Thành phần |
|---|---|---|
| Đang xử lý | Nút chuyển sang trạng thái chờ, không bấm lại được | Nút `disabled` có nhãn tiến trình |
| Thành công | Thông báo ngắn ở góc dưới, tự ẩn sau 4 giây; danh sách cập nhật tại chỗ | `toast` (tone good, attention, info) |
| Dữ liệu vừa thay đổi | Banner "Bản ghi vừa được cập nhật bởi người khác, vui lòng tải lại." và nút Tải lại | `banner tone=attention` + nút |
| Mất kết nối | Banner "Mất kết nối. Thao tác chưa được gửi; thử lại khi có mạng." và nút Thử lại | `banner tone=warning` + nút |
| Danh sách rỗng | Tiêu đề "Chưa có mục nào" và gợi ý thao tác | `empty-state` |
| Đang tải | Khung xương cùng bố cục, không dùng vòng quay toàn trang | `skeleton/list-row` |
| Không có quyền (403) | Trang trong khung điều hướng của phân hệ: "Bạn không có quyền xem trang này", lý do và nút "Về trang chính" (khách: "Về trang chủ") | `empty-state` với `icon/shield-x`; khung `Trạng thái chung · Không có quyền (403)` trên cả 10 page |
| Không tìm thấy (404) | "Không tìm thấy trang", gợi ý quay lại | `empty-state` với `icon/file-question`; khung `Trạng thái chung · Không tìm thấy (404)` trên cả 10 page |


---

## 7. Đặc tả chi tiết từng màn

Nội dung đầy đủ chia theo phân hệ (đọc tệp của phân hệ đang làm): `docs/uiux/dac-ta-man-hinh.md` (mục lục, 7.0 quy ước chung), `docs/uiux/dac-ta-man-hinh-khach-hang.md` (7.1), `docs/uiux/dac-ta-man-hinh-tac-nghiep.md` (7.2, 7.3), `docs/uiux/dac-ta-man-hinh-quan-tri.md` (7.4 đến 7.6). Mỗi màn có 10 mục: Mục đích, Truy cập, Bố cục, Thành phần, Dữ liệu (endpoint), Tương tác, Trạng thái, Quy tắc, Responsive, Figma. Các nhóm trong tệp:

- 7.0. Quy ước chung cho mọi màn
- 7.1. Phân hệ Khách hàng
- 7.2. Đăng nhập nội bộ
- 7.3. Phân hệ Tác nghiệp
- 7.4. Phân hệ Quản trị (ROM)
- 7.5. Phân hệ Quản trị chính sách (Giám đốc)
- 7.6. Phân hệ Quản trị hệ thống (IT Admin)

## 8. Luồng người dùng

Mười hai luồng (đặt xe và cọc, hủy và gia hạn, giao xe, nhận lại và quyết toán, sự cố, bàn giao ca, đơn chờ duyệt, vi phạm giao thông, bảo dưỡng, thay đổi chính sách, quản trị tài khoản, đăng nhập và tài khoản khách) kèm sơ đồ ở `docs/uiux/luong-nguoi-dung.md`, theo prototype `[FIGMA]` (flow: Khách hàng 45, Tác nghiệp 35, Quản trị 29, Quản trị hệ thống 10, Quản trị chính sách 4) và use case `[REPORT]`.

## 9. Hệ thống thiết kế

### 9.0. Giao diện v2 (từ 01/01/2027)

Phần nhìn theo `docs/uiux/nang-cap-v2/` (đọc `README.md` trước), theo góp ý của giảng viên về bố cục trống. Khi tài liệu khác nhau:

- **Theo v2:** màu, chữ, khoảng cách, bo góc, bóng, bề rộng, bố cục. Thay cho phần tương ứng ở Mục 5.1 đến 5.5, Mục 7.0, mô tả bố cục từng màn ở Mục 7.1 đến 7.6, Mục 9.1 đến 9.4 và tiêu chí 1 của Mục 17.1.
- **Theo Figma và tài liệu này:** nội dung, trường dữ liệu, trạng thái, nhãn, thứ tự khối và thứ tự bước, luồng. Mục 9.5 đến 9.7 giữ nguyên.
- **Không đổi:** nghiệp vụ, quyền, API, hành vi, ngoại tuyến, trợ năng.

Giá trị token đang dùng là `frontend/packages/ui/src/styles.css`. Màn chưa làm lại theo v2 thì giữ nguyên đến giai đoạn của nó, không sửa về Figma.

Mục 9.1 đến 9.4 là bản Figma, giữ để đối chiếu; khi khác v2 thì theo Mục 9.0. Toàn bộ lấy từ page "Design system" (`0:1`) và các biến Figma `[FIGMA]`. Front-end phải định nghĩa các giá trị này một lần dưới dạng design token (biến CSS) và chỉ tham chiếu token, không viết mã màu trực tiếp. `[PROPOSED]`

### 9.1. Màu

| Token | Giá trị | Dùng cho |
|---|---|---|
| `bg` | `#F6F7F5` | Nền trang |
| `surface` | `#FFFFFF` | Thẻ, bảng, thanh điều hướng, dialog |
| `border` | `#DCE0DA` | Viền, đường phân cách |
| `text` | `#1B2420` | Chữ chính |
| `muted` | `#5B665F` | Chữ phụ, nhãn |
| `primary` | `#0F5C4D` | Nút chính, mục đang chọn, liên kết |
| `primary-hover` | `#0B4A3E` | Hover / pressed của primary |
| `primary-soft` | `#E7EFEC` | Nền mục đang chọn ở thanh bên |
| `ai-bg` / `ai-border` / `ai-text` | `#EEF0F8` / `#C9CFE8` / `#35407A` | Khung nội dung AI, nhãn AI |
| `img-bg` | `#ECEEEB` | Nền ảnh chưa tải |
| `scrim` | `#1B2420` ở 40% | Nền mờ sau dialog, ngăn kéo, menu |

Sắc thái trạng thái (nền / chữ), dùng cho `badge` và `banner`:

| Tone | Nền | Chữ | Ý nghĩa |
|---|---|---|---|
| neutral | `#ECEEEB` | `#5B665F` | Đã kết thúc, không hoạt động |
| waiting | `#ECE6F7` | `#5B3FA0` | Chờ người khác xử lý |
| active | `#E2EDF9` | `#1F5FA8` | Đang diễn ra, thông tin |
| good | `#E3F3EA` | `#1E7B4F` | Hoàn tất, đạt |
| attention | `#FBE5E3` | `#B3261E` | Lỗi, quá hạn, cần xử lý ngay |
| warning | `#FBF0D6` | `#8F5A00` | Cảnh báo, sắp hết hạn |

Màu không phải kênh duy nhất truyền nghĩa: badge luôn có chữ, banner luôn có biểu tượng `[REPORT]` nguyên tắc giao diện; `[PROPOSED]` mọi cặp chữ và nền của token đạt WCAG AA (đã tính ngày 07/12/2026; thấp nhất `good` 4,57:1). Chữ `warning` là #8F5A00 (5,11:1) thay cho #9A6200 ở Figma (4,499:1, dưới ngưỡng); Mục 19.29, C-63.

### 9.2. Chữ

Phông Be Vietnam Pro `[FIGMA]`.

| Style | Trọng lượng | Cỡ / dòng | Dùng cho |
|---|---|---|---|
| display | SemiBold | 32 / 40 | Hero trang chủ |
| h1 | SemiBold | 22 / 28 | Tiêu đề trang |
| h2 | SemiBold | 17 / 24 | Tiêu đề khối, header Tác nghiệp |
| title | SemiBold | 15 / 22 | Tiêu đề thẻ |
| body | Regular | 14 / 20 | Nội dung |
| body-strong | SemiBold | 14 / 20 | Giá trị nhấn |
| small | Regular | 12 / 16 | Chú thích, thời gian |
| small-strong | SemiBold | 12 / 16 | Nhãn badge |
| overline | SemiBold | 11 / 16, giãn 4% | Nhãn nhóm thanh bên |
| button | SemiBold | 15 / 20 | Nhãn nút |
| num | SemiBold | 28 / 34 | Số liệu báo cáo |

### 9.3. Khoảng cách, bo góc, bóng

- Khoảng cách: 4, 8, 12, 16, 20, 24, 32, 48.
- Bo góc: sm 6, md 8 (nút, banner, input), lg 12 (thẻ, dialog), pill 999 (badge).
- Bóng: Figma không định nghĩa effect style; thẻ dùng viền `border` thay bóng. Dialog và ngăn kéo dùng `scrim`. `[FIGMA]`

### 9.4. Lưới và kích thước

- Khung tham chiếu: máy tính 1280 × 800, điện thoại 375 × 812.
- Breakpoint `[PROPOSED]` (Figma chỉ có hai khung): `< 768` bố cục điện thoại; `768–1023` bố cục điện thoại mở rộng (nội dung tối đa 720, thanh bên vẫn ẩn); `≥ 1024` bố cục máy tính.
- Vùng chạm tối thiểu 44 × 44 trên điện thoại; nút chính cao 56 (`lg`). `[FIGMA]`

### 9.5. Biểu tượng

Bộ Lucide, khoảng 55 biểu tượng đã đặt tên `icon/...` trong Figma. Dùng thư viện Lucide tương ứng, cỡ 20 trong nút và 24 trong thanh điều hướng `[PROPOSED]`.

### 9.6. Nhãn trạng thái tiếng Việt

Bảng chuẩn, thống nhất với báo cáo (`[REPORT]` Bảng nhóm màu trạng thái, `tab:uiux-mautrangthai`) và với nhãn đang dùng trong Figma (`badge`, đã rà và chỉnh màu ngày 02/12/2026). Năm nhóm cho trạng thái FSM: Neutral (mới tạo hoặc đã dừng, không cần hành động), Waiting (chờ người khác hoặc hệ thống), Active (đang diễn ra), Good (kết thúc tốt), Attention (cần người có thẩm quyền xử lý). Cùng một nhãn có thể khác màu khi thuộc FSM khác (ví dụ "Đã xác nhận" là active với đơn thuê, good với biên bản).

| FSM | Giá trị | Nhãn | Nhóm màu |
|---|---|---|---|
| RentalOrder | PENDING_APPROVAL | Chờ duyệt (khách đọc thêm "Chờ cơ sở xác nhận" ở KH-07c) | waiting |
| | CONFIRMED | Đã xác nhận | active |
| | IN_PROGRESS | Đang thuê | active |
| | OVERDUE | Quá hạn | attention |
| | RETURNED | Đã nhận lại | active |
| | OPERATIONALLY_CLOSED | Đã đóng vận hành | active |
| | SETTLED | Đã tất toán | good |
| | REJECTED, CANCELLED | Bị từ chối, Đã hủy | neutral |
| | NO_SHOW | Không đến nhận | neutral |
| Vehicle | AVAILABLE | Sẵn sàng | good |
| | RESERVED | Đã giữ cho đơn | active |
| | IN_USE | Đang cho thuê | active |
| | RETURNED_INSPECTING | Đang kiểm tra | waiting |
| | CLEANING | Vệ sinh, kiểm tra sẵn sàng | waiting |
| | MAINTENANCE | Bảo dưỡng | waiting |
| | OUT_OF_SERVICE | Ngưng khai thác | attention |
| | RETIRED | Đã thanh lý | neutral |
| Incident | RECORDED | Mới lập | neutral |
| | VERIFIED | Đã xác minh | active |
| | PROPOSAL | Chờ ROM duyệt | waiting |
| | PROCESSED | Đã xử lý | active |
| | DISPUTED | Đang khiếu nại | attention |
| | CLOSED | Đã đóng | good |
| Deposit | PENDING | Chờ đặt cọc | neutral |
| | HELD | Đang giữ cọc | active |
| | HOLDBACK | Giữ cọc dự phòng | active |
| | SETTLING | Đang quyết toán | waiting |
| | DEBT | Còn công nợ | attention |
| | REFUNDED | Đã hoàn cọc | good |
| | CLEARED | Đã thanh toán đủ | good |
| | WRITTEN_OFF | Đã xóa nợ | good |
| | FORFEITED | Mất cọc giữ chỗ | neutral |
| | CANCELLED | Đã hủy | neutral |
| MaintenanceOrder | OPEN | Mới lập | neutral |
| | IN_PROGRESS | Đang sửa nội bộ | active |
| | AT_GARAGE | Tại garage | active |
| | COMPLETED | Hoàn tất | good |
| | CANCELLED | Đã hủy | neutral |
| ShiftHandover | DRAFT | Nháp | neutral |
| | SUBMITTED | Đã gửi | waiting |
| | DISCREPANCY | Có chênh lệch | attention |
| | ESCALATED | Chuyển quản lý | attention |
| | ACKNOWLEDGED | Đã tiếp nhận | good |
| | RESOLVED | Đã giải quyết | good |
| Inspection | IN_PROGRESS | Đang ghi nhận | neutral |
| | RECORDED | Chờ khách xác nhận | waiting |
| | CONFIRMED | Đã xác nhận | good |
| | COMPARED | Đã đối chiếu | good |
| | VOIDED | Đã hủy | neutral |

Nhóm warning chỉ dùng cho tình trạng thiết bị và cảnh báo kỹ thuật ("Chờ đồng bộ", "Có sai lệch", "Sắp hết hạn"), không dùng cho trạng thái FSM. `[REPORT]`

Mức độ nghiêm trọng: Thấp (neutral), Trung bình (active), Cao (attention), Rất cao (attention, chữ đậm). Mức ưu tiên: Khẩn nhất (attention, chữ đậm), Khẩn (attention), Không khẩn (active), Không cần xử lý (neutral). `[REPORT]` FR-11 (thang); `[PROPOSED]` nhóm màu, tránh dùng warning theo quy định trên.

### 9.7. Giọng văn giao diện

`[REPORT]` Bảng nguyên tắc thiết kế giao diện; `[FIGMA]`.
- Tiếng Việt, câu ngắn, xưng hô trung tính ("bạn" với khách; không xưng hô với nhân viên).
- Nút là động từ cụ thể ("Duyệt đơn", "Ghi nhận khoản thu"), không dùng "OK", "Submit".
- Thông báo lỗi nói việc cần làm tiếp, không nói mã lỗi.
- Không dùng biểu tượng cảm xúc. Không nêu thuật ngữ kỹ thuật về AI với khách.

---

## 10. Danh mục component

### 10.1. Component có trong Figma

`[FIGMA]` page Design system. Tên trong code đề xuất dạng PascalCase `[PROPOSED]`.

| Figma | Code (đề xuất) | Thuộc tính | Dùng ở |
|---|---|---|---|
| `button` | `Button` | `kind`: primary, secondary, danger, ghost; `size`: lg (56), md (40); `disabled`; `loading` `[PROPOSED]`; `icon` | Mọi nơi |
| `badge` | `StatusBadge` | `tone` (6 tone), `label` | Danh sách, tiêu đề |
| `banner` | `Banner` | `tone`: info, warning, attention, good, waiting, ai; `text`; `action` `[PROPOSED]` | Trạng thái màn |
| `input` | `Field` (+ `TextInput`, `Select`, `DateTimeInput`, `NumberInput`, `TextArea`) | `label`, `value`, `error`, `hint`, `required` | Biểu mẫu |
| `sync-badge` | `SyncBadge` | `state`: synced, pending (count), offline | Header Tác nghiệp |
| `stepper` | `Stepper` | `steps`, `current` (1, 2, 3, done) | TN-02, KH-08 điện thoại |
| `bottom-bar` | `BottomActionBar` | `primary`, `secondary`, `note`, `disabled` | Điện thoại |
| `dialog` | `ConfirmDialog` | `title`, `body`, `action` (primary, danger), `confirmLabel` | Thao tác không đảo ngược |
| `kh/nav-desktop`, `kh/nav-mobile`, `kh/menu` | `CustomerNav` | `active`, `authenticated` | Khách hàng |
| `tn/header`, `tn/sidebar`, `tn/tabbar` | `OpsHeader`, `OpsNav` | `active`, `branch`, `syncState` | Tác nghiệp |
| `qt/sidebar` | `AdminSidebar` | `items`, `active`, `user`, `branchSelector`, `scopeNote` | Quản trị |
| `gd/sidebar` | `AdminSidebar` (cấu hình GD) | như trên | Quản trị chính sách |
| `htside` | `AdminSidebar` (cấu hình HT) | như trên | Quản trị hệ thống |
| `admin/topbar-mobile` | `AdminTopbar` | `title`, `subtitle`, `onMenu` | Nội bộ, điện thoại |
| `order-card` | `OrderCard` | đơn, hành động | KH-09 |
| `sync-queue` | `SyncQueueList` | danh sách bản ghi chờ | OV-sync |
| `ai-label` | `AiLabel` | `text` | Mọi nội dung AI |
| `photo` | `PhotoThumb` | `src`, `status` (uploading, done, failed) | Biên bản, sự cố |
| `photo-add` | `PhotoPicker` | `max`, `required` | Biên bản, sự cố |
| `seg2` | `SegmentedControl` | `options`, `value` | TN-07 |
| `qt/notify-customer` | `CustomerNotificationComposer` | `recipient`, `message` (sửa được), `note` | QT-06, QT-07, QT-14, QT-16 |
| `icon/*` | `Icon` (Lucide) | `name`, `size` | Mọi nơi |

### 10.2. Component bổ sung và mẫu còn lại

Ngày 02/12/2026 đã thêm vào Design system (section "Component bổ sung (12/2026)"): `tabs` (state active, inactive), `table-row` (kind header, row, row-selected; 5 cột văn bản, tách khi cần), `toast` (tone good, attention, info), `skeleton/list-row`, `empty-state` (icon, title, body, action), `popover`, `drawer` (480 px, header, nội dung, chân có hai nút), `signature-pad`, `kpi-card` (trend up-good, down-attention, flat), cùng biểu tượng `icon/log-out`, `icon/arrow-left-right`, `icon/shield-x`, `icon/file-question`. Các sidebar nội bộ có mục `account` (Đổi phân hệ, Đăng xuất) với thuộc tính boolean `Đổi phân hệ`; `tn/header` có thuộc tính boolean `Đăng xuất`. Các khung cũ vẫn vẽ trực tiếp bảng, tab, ngăn kéo; khi hiện thực dùng component tương ứng. Bảng dưới là tên component phía code.

| Component | Mô tả | Dùng ở |
|---|---|---|
| `DataTable` | Bảng có tiêu đề cột, sắp xếp, phân trang, hàng chọn được, chuyển thành thẻ trên điện thoại | QT-03, QT-09, QT-10, QT-12, HT-01, HT-04, HT-10, GD-01 |
| `FilterBar` | Nhóm bộ lọc + tìm kiếm | Các danh sách |
| `Tabs` | Hàng tab ngang | Đội xe, Sự cố, Báo cáo, GD, HT |
| `Drawer` | Ngăn kéo phải (máy tính) / bottom sheet (điện thoại) | QT-06b, QT-09c, QT-10c, QT-20, QT-21, HT-01c, HT-02, HT-04b, GD-03b |
| `Popover` | Lớp nổi gắn vào phần tử | QT-11b/c |
| `Toast` | Thông báo ngắn tự ẩn | Mẫu "Thành công" (6.9) |
| `EmptyState` | Khối danh sách rỗng | Mọi danh sách |
| `Skeleton` | Khung chờ tải | Mọi trang |
| `KeyValueList` | Cặp nhãn–giá trị | Chi tiết đơn, quyết toán |
| `Timeline` | Dòng thời gian | TN-11, QT-15, QT-10b |
| `ChecklistGroup` | Nhóm kiểm có trạng thái | TN-12, TN-14, TN-19 |
| `Accordion` | Khối thu gọn / mở rộng | TN-12, TN-00c |
| `ExpandableRow` | Dòng mở rộng tại chỗ | TN-00c |
| `DiffTable` | Bảng so sánh trước / sau | TN-03b, TN-13, QT-23 |
| `CountdownBanner` | Banner đếm ngược | KH-08, TN-17, TN-00a |
| `KpiCard` | Thẻ số liệu kèm so sánh kỳ trước | QT-18, QT-19 |
| `TrendChart` | Biểu đồ đường / cột | QT-18 |
| `ScheduleGrid` | Lưới lịch xe theo giờ | QT-11 |
| `DecisionInboxList`, `DecisionDetailPane` | Danh sách và khung chi tiết Hộp thư | QT-01 |
| `RelativeTime` | `HH:mm dd/MM/yyyy · x phút trước` | KH-14, QT-01, TN-01 |
| `Money` | Định dạng VNĐ đầy đủ hoặc rút gọn | Mọi nơi có tiền |
| `PolicyValue` | Hiển thị giá trị tham số kèm đơn vị | Văn bản có tham số |
| `RiskScore` | Hiển thị tỷ lệ rủi ro RP-02 với nhãn AI | TN-02, QT-02 |
| `SeverityPriorityPicker` | Hai nhóm chọn mức độ nghiêm trọng, mức ưu tiên | QT-06b |
| `BranchSelector` | Chọn chi nhánh | Thanh bên Quản trị |
| `RoleGate` | Ẩn / tắt theo quyền | Mọi phân hệ nội bộ |

---

## 11. Hành vi chức năng phía front-end

### 11.1. Xác thực và phiên

`[API]` JWT 15 phút trong bộ nhớ (không lưu localStorage), refresh token trong cookie httpOnly; `aud` phân biệt customer và internal.
- Khi API trả 401, client gọi `POST /auth/refresh` một lần rồi lặp lại yêu cầu; nếu refresh lỗi thì chuyển về trang đăng nhập của phân hệ và giữ đường dẫn quay lại. Các yêu cầu đồng thời chờ chung một lần refresh `[PROPOSED]`.
- Ứng dụng khách và ứng dụng nội bộ là hai origin hoặc hai đường dẫn gốc khác nhau `[PROPOSED]`; token của một bên không dùng ở bên kia.
- Tác nghiệp ngoại tuyến: không thể refresh khi mất mạng; hàng đợi giữ lệnh đến khi có mạng và phiên hợp lệ; nếu phiên hết, yêu cầu đăng nhập lại mà không xóa hàng đợi  Mở lại ứng dụng khi mất mạng vẫn về trang đăng nhập, kèm dòng "Có n thao tác chưa đồng bộ" nếu hàng đợi còn mục (Mục 19.30, C-67) `[PROPOSED]`.

### 11.2. Phân quyền trên giao diện

- Sau đăng nhập, `GET /me` trả vai trò, chi nhánh. Router chặn route không thuộc vai trò; `RoleGate` ẩn thao tác không có quyền.
- Thao tác mà quyền phụ thuộc dữ liệu (người ghi nhận không duyệt) hiển thị nút tắt kèm lý do, dựa trên trường `allowedActions` trong phản hồi GET của bản ghi có FSM `[API]`; API vẫn kiểm tra lại và có thể trả 403.

### 11.3. Lệnh trạng thái và đồng thời

- Không gửi trường `status` trong PATCH. Mọi chuyển trạng thái là `POST /{res}/{id}/{action}`. `[API]`
- Lưu `ETag` của từng bản ghi đã đọc; gửi `If-Match`. 412 → mẫu "Dữ liệu vừa thay đổi". 409 INVALID_TRANSITION → tải lại bản ghi và hiện thông báo thao tác không còn hợp lệ.
- Thao tác có `Idempotency-Key` (tạo đơn, thanh toán, mọi lệnh ghi ở Tác nghiệp): sinh UUID khi người dùng bấm lần đầu, giữ nguyên khi thử lại.

### 11.4. Ngoại tuyến (Tác nghiệp)

`[REPORT]` NFR-05, Mục Front-end; `[FIGMA]` TN-12d/e, OV-sync, `sync-badge`.
- Service worker cache vỏ ứng dụng và dữ liệu tham chiếu (danh sách đơn hôm nay, xe của chi nhánh) để xem khi mất mạng.
- Bản nháp biên bản và ảnh lưu IndexedDB; lệnh ghi vào hàng đợi có thứ tự theo bản ghi. Khi có mạng: tải ảnh trước, sau đó gửi lệnh theo thứ tự; mỗi lệnh có Idempotency-Key.
- Không dựa vào Background Sync (iOS không hỗ trợ); đồng bộ khi ứng dụng mở lại, khi có sự kiện `online`, và theo chu kỳ khi ứng dụng mở `[PROPOSED]` (30 s).
- Mục tiêu: đồng bộ trong ≤ 5 phút sau khi có mạng (NFR-05).
- Bộ nhớ đệm của service worker `[PROPOSED]`: chỉ lưu phản hồi GET của `/work-queue`, `/rental-orders` (đơn trong ngày và chi tiết đơn), `/vehicles` (xe của chi nhánh), `/shift-handovers`, `/maintenance-orders`, `/incidents` và danh sách tham chiếu (`/branches`, `/policy-parameters`). Không lưu `/auth/*`, `/me`, `/payments*`, `/customer-accounts*`, giấy tờ khách và `/uploads`; máy chủ gửi `Cache-Control: no-store` cho các đường dẫn này. Mỗi mục đệm ghi thời điểm lưu và có hạn 24 giờ (một ca làm việc kèm khoảng đệm); quá hạn thì bỏ, không hiển thị. Căn cứ: khuyến nghị web.dev về đăng xuất và về `no-store` cho dữ liệu nhạy cảm.
- Tách bộ nhớ đệm theo người dùng `[PROPOSED]`: mỗi người dùng có một kho riêng tên dạng `ops-data-{mã người dùng}-v{n}`, dữ liệu dùng chung (vỏ ứng dụng) ở kho riêng không chứa dữ liệu cá nhân. Xóa kho dữ liệu của người dùng khi đăng xuất, khi làm mới phiên thất bại (401 sau refresh), khi đăng nhập bằng người dùng khác lần trước, và khi trang được khôi phục từ bộ nhớ tiến lùi mà phiên không còn hợp lệ. Máy chủ trả `Clear-Site-Data: "cache"` ở phản hồi đăng xuất; không dùng giá trị `"storage"` hoặc `"*"` vì sẽ xóa luôn IndexedDB và làm mất hàng đợi chưa đồng bộ.
- Hàng đợi chưa đồng bộ gắn với người dùng `[PROPOSED]`: mỗi lệnh trong hàng đợi lưu mã người dùng tạo lệnh và Idempotency-Key. Hàng đợi không bị xóa khi đăng xuất hay hết phiên (Mục 11.1); chỉ gửi lại khi cùng người dùng đăng nhập. Nếu người đăng nhập khác, hiện thông báo "Có n thao tác chưa đồng bộ của người dùng khác", không gửi tự động và không xóa; chỉ xóa khi người dùng có quyền xác nhận bỏ. Lệnh bị máy chủ từ chối vĩnh viễn (400, 403, 409, 412, 422) chuyển sang trạng thái lỗi trong `SyncQueueList` kèm lý do, không chặn các lệnh của bản ghi khác và không thử lại tự động. Lỗi tạm (mạng, 5xx, 429) thử lại với độ trễ tăng dần.
- Ảnh trong hàng đợi `[PROPOSED]`: NVVH được bỏ ảnh chưa tải lên; thao tác này xóa ảnh khỏi IndexedDB và khỏi lệnh đang chờ, không tải lên khi đồng bộ. Ảnh đã tải lên nhưng chưa gắn vào bản ghi nào do máy chủ dọn sau 24 giờ. Ảnh của biên bản đã gửi không bỏ được.
- Sự cố ghi nhận ngoại tuyến `[PROPOSED]`: tạm giữ xe cần mạng (guard và FSM của xe do máy chủ kiểm tra). Khi sự cố đồng bộ xong, giao diện hiện thông báo kèm nút "Tạm giữ xe" dẫn tới TN-16b, gửi `incidentId` của sự cố vừa tạo.
- Xung đột khi đồng bộ (412, 409): đánh dấu mục lỗi trong `SyncQueueList`, không ghi đè, yêu cầu NVVH xem lại.
- Phạm vi ngoại tuyến `[REPORT]` mục Kiến trúc ngoại tuyến: chỉ xếp hàng thao tác ghi nhận quan sát tại chỗ, nhận muộn không đổi nghĩa và gửi lại an toàn.

| Thao tác | Ngoại tuyến | Màn |
|---|---|---|
| Lập biên bản (K01, từng nhóm thông tin, ảnh) | Được | TN-12 |
| Ghi nhận sự cố kèm ảnh (I01) | Được | TN-16 |
| Ghi ODO, mức năng lượng, danh sách vệ sinh | Được | TN-14 (OV-c2, danh sách vệ sinh) |
| Gửi biên bản (K02), khách xác nhận (K04), phản đối (K03) | Cần mạng | TN-12, TN-03 |
| Xác nhận kiểm tra sẵn sàng (V09, V10) | Cần mạng (C4 đến C6 do máy chủ kiểm tra) | TN-14 |
| Tạo đơn, gia hạn, hủy, giao xe, nhận xe | Cần mạng (lịch trống, điều kiện chuyển trạng thái) | TN-02, TN-05, TN-04, TN-19, TN-06, TN-08 |
| Thu tiền tại quầy | Cần mạng (tiền) | TN-07 |
| Xác minh sự cố, các bước lệnh bảo dưỡng, bàn giao và tiếp nhận ca | Cần mạng | TN-17, TN-18, TN-09, TN-10 |
| Xem Việc hôm nay, chi tiết đơn trong ngày, xe của chi nhánh | Bản lưu gần nhất, ghi "Dữ liệu lúc HH:mm" | TN-01, TN-04 |

Khi mất mạng, nút của thao tác cần mạng bị tắt kèm lý do "Cần kết nối mạng".

### 11.5. Tác vụ bất đồng bộ

- Tạo đơn, duyệt, gia hạn trả 202 + `Location`. Client thăm dò `GET /reservation-requests/{id}` theo `Retry-After`, giới hạn tổng thời gian 30 s `[PROPOSED]`, rồi chuyển sang trạng thái "đang xử lý, kiểm tra lại sau".
- Kết quả thanh toán VNPay: trang quay về chỉ để thăm dò `GET /payments/{id}`; trạng thái thật do IPN quyết định.
- Đề xuất RP-01: TN-17b thăm dò `GET /incidents/{id}/proposal` đến khi có hoặc hết thời hạn chờ RP-01.

### 11.6. Biểu mẫu

- Kiểm tra phía client khớp quy tắc trong tài liệu (bắt buộc, định dạng, miền tham số); lỗi từ API 400 `errors[]` gắn vào đúng trường theo `field`. `errors[]` chỉ có `code` (và `field` hoặc `target`), không có `message`; giao diện tự ánh xạ `code` sang câu tiếng Việt, không hiển thị `detail`.
- Không xóa dữ liệu đã nhập khi lỗi mạng (KH-13d, KH-16c).
- Rời trang có thay đổi chưa lưu → hỏi xác nhận (GD-01, biểu mẫu dài) `[PROPOSED]`.

### 11.7. Thời gian thực

`[REPORT]` Quy ước API, hàng "Sự kiện đẩy".
- Một kết nối Server-Sent Events mỗi ứng dụng tới `GET /events/stream`. Vì `EventSource` không gửi được header `Authorization`, giao diện đọc luồng bằng `fetch` (ví dụ thư viện `@microsoft/fetch-event-source`) để gửi Bearer token `[PROPOSED]`.
- Sự kiện chỉ mang loại, mã và phiên bản bản ghi, gồm hai loại `[PROPOSED]` (Mục 19.29, C-64): `entity.updated` (`entityType`, `entityId`, `status`) và `notification.created` (`id`). Giao diện dùng sự kiện để làm mới cache TanStack Query của các truy vấn đang hiển thị (gộp 400 ms), không lấy dữ liệu từ sự kiện; Hộp thư quyết định và Việc hôm nay là tập hợp suy ra từ trạng thái bản ghi nên không cần loại sự kiện riêng.
- Nối lại tự động với `Last-Event-ID`; máy chủ gửi tín hiệu duy trì mỗi 25 giây. Mất kết nối luồng quá 3 lần liên tiếp → chuyển sang hỏi lại định kỳ 60 giây cho Hộp thư quyết định, Việc hôm nay, số thông báo chưa đọc `[PROPOSED]` số lần.
- Không dùng Web Push trong phạm vi hiện tại.

### 11.8. Định dạng và bản địa hóa

- Chỉ tiếng Việt ở giai đoạn này; chuỗi giao diện tách ra tệp tài nguyên để dễ sửa `[PROPOSED]`.
- `Intl.DateTimeFormat('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })`, `Intl.NumberFormat('vi-VN')`.
- Rút gọn tiền trong báo cáo: dưới 1.000.000 → `x k VNĐ`; từ 1.000.000 → `x,y tr VNĐ` `[PROPOSED]` ngưỡng.

### 11.9. Ảnh

- Tải lên qua `POST /uploads` lấy presigned URL rồi PUT trực tiếp lên kho; đính kèm id ảnh vào lệnh. `[API]` Ở Tác nghiệp ngoại tuyến, chỉ xin presigned URL vào lúc đồng bộ, không xin khi xếp hàng, vì URL có hạn ngắn và sẽ hết hạn trước khi có mạng `[PROPOSED]`. Kho ảnh tự xóa ảnh chưa được gắn vào bản ghi sau 24 giờ (quy tắc vòng đời của kho, cùng cách dọn tệp tải dở của các dịch vụ lưu trữ phổ biến) `[PROPOSED]`.
- Nén ảnh phía client trước khi tải (cạnh dài 1600 px, JPEG 0,8) `[PROPOSED]`.
- Ảnh giấy tờ khách không lưu cache lâu trên thiết bị; xóa khỏi IndexedDB sau khi đồng bộ `[PROPOSED]`.

---

## 12. Tích hợp API và dữ liệu

### 12.1. Quy ước

`[API]` Mục Thiết kế API.

| Mục | Quy ước |
|---|---|
| Tiền tố | `/api/v1` |
| Tài nguyên | Danh từ số nhiều; đổi trạng thái bằng `POST /{res}/{id}/{action}` |
| JSON | camelCase; thời gian ISO 8601 có múi giờ; tiền là số nguyên VNĐ |
| Danh sách | `page`, `pageSize` (mặc định 20, tối đa 100), `sort`; trả tổng số |
| Xác thực | `Authorization: Bearer`; refresh cookie httpOnly |
| Lỗi | Problem Details: `type`, `title`, `status`, `detail`, `code`, `errors[]` |
| Đồng thời | `ETag` / `If-Match` (428 nếu thiếu, 412 `VERSION_CONFLICT`) |
| Lặp an toàn | `Idempotency-Key` cho Tác nghiệp và thanh toán (24 giờ) |
| Hành động được phép | GET một bản ghi có FSM trả `allowedActions`: các lệnh người gọi được thực hiện ở trạng thái hiện tại, đã tính quyền và tách biệt nhiệm vụ |
| Bất đồng bộ | 202 + `Location` + `Retry-After` |
| Tải tệp | `POST /uploads` → presigned URL |

### 12.2. Ánh xạ màn và endpoint

| Màn | Đọc | Ghi |
|---|---|---|
| KH-01, KH-02, KH-20 | `GET /terms-versions/current` (công khai, liên kết đọc điều khoản ở KH-01; Mục 19.30, C-68) | `/auth/register`, `/auth/login`, `/auth/refresh`, `/auth/logout`, `/auth/password-reset(+/confirm)` |
| KH-03, KH-17–19 | `/me`, `/me/consents` | `/me/consents`, `/me/consents/{purpose}/withdraw`, `/me/password`, `PATCH /me` |
| KH-00, KH-04, KH-05 | `/vehicle-models`, `/availability`, `/branches`, `/price-lists`, `/policy-parameters` | — |
| KH-06, KH-07 | `/rental-orders/quote`, `/reservation-requests/{id}` | `/rental-orders` |
| KH-08, TN-19c | `/rental-orders/{id}`, `/rental-orders/{id}/contract`, `/payments/{id}` | `/rental-orders/{id}/contract/accept`, `/payments` |
| KH-09, KH-10, KH-11 | `/rental-orders` (đơn có `handoverInspectionId`, `returnInspectionId`), `/rental-orders/{id}/timeline`, `/rental-orders/{id}/cancellation-quote`, `/me/deductions` | `/rental-orders/{id}/cancel` |
| KH-10e | `/rental-orders/{id}` (lấy `handoverInspectionId`), `/inspections/{id}`, `GET /files/{id}` (ảnh biên bản của đơn mình, URL ký sẵn 5 phút) | — |
| KH-12, TN-05 | — | `/rental-orders/{id}/extend` |
| KH-13 | `/incidents/{id}` | `/incidents/{id}/accept`, `/incidents/{id}/disputes` |
| KH-14 | `/notifications` | `/notifications/{id}/read`, `/notifications/{id}/unread`, `/notifications/read-all` |
| KH-15 | — | `/rental-orders/{id}/reviews` |
| KH-16, TN-16 | — | `/uploads`, `/incidents` |
| QT-06, QT-07, QT-23 (xem ảnh bằng chứng) | `GET /files/{id}` (URL ký sẵn 5 phút) | — |
| QT-08 | `/decision-inbox` (`flagKind` DUE, CONSECUTIVE) | `/vehicles/{id}/maintenance-deferral`, `/maintenance-orders` |
| TN-00, TN-01 | `/work-queue`, `/assignments` | — |
| TN-00, TN-09, TN-10, QT-04, QT-05, QT-13 | `/shift-handovers`, `/assignments` | `/shift-handovers`, `/{id}/submit`, `/{id}/acknowledge`, `/{id}/discrepancies`, `/{id}/resolve`, `PATCH` |
| TN-02 | `/customer-accounts`, `/availability` | `/customer-accounts`, `/rental-orders` |
| TN-03, TN-12, TN-13, QT-23 | `/inspections/{id}`, `/{id}/diff` | `PUT /inspections/{id}`, `/sections/{group}`, `/submit`, `/confirm`, `/dispute`, `/void`, `/confirm-with-objection`, `/request-revision` |
| TN-04, TN-19 | `/rental-orders/{id}`, `/handover-readiness` | — |
| TN-06 | — | `/uploads`, `/customer-accounts/{id}/identity-documents` |
| TN-07 | — | `/payments/cash` |
| TN-08 | `/rental-orders/{id}/deposit` | `/rental-orders/{id}/return` |
| TN-14 | `/vehicles/{id}/cleaning-checklist`, `/vehicles/{id}/readiness-checks` (GET, C2, C4, C5, C6 do máy chủ tính) | `/vehicles/{id}/readiness-checks` (chỉ gửi C1, C3), `/readings`, `/send-to-cleaning`, `/send-to-maintenance` |
| TN-17, QT-06, QT-07 | `/incidents/{id}`, `/proposal` | `/verify`, `/decision`, `/resolve`, `/assignments/{id}/complete` |
| TN-18, TN-10, QT-05 | `/assignable-users?role=ROM\|NVVH` (chọn quản lý đồng ý chuyển garage, người tiếp nhận ca; `[PROPOSED]`) | — |
| TN-18, QT-08, QT-09 | `/maintenance-orders` | `/maintenance-orders`, `/assign`, `/start`, `/send-to-garage`, `/complete`, `/cancel` |
| QT-01 | `/decision-inbox` (sáu nhóm mục, mỗi mục có `typeLabel` và `summary` tiếng Việt; bàn giao ca không vào hộp thư) | (theo loại mục) |
| Mọi ứng dụng | `/events/stream` (SSE) | — |
| QT-11, TN-00 | `/shifts` | `/shifts` |
| QT-02 | `/rental-orders/{id}`, `/customers/{id}/rental-history` | `/approve`, `/reject` |
| QT-03, QT-15 | `/rental-orders`, `/timeline` | — |
| QT-10 | `/vehicles`, `/{id}`, `/documents`, `/timeline`, `/schedule` | `/vehicles`, `/activate`, `/restore`, `/retire`, `/out-of-service` |
| QT-11 | `/vehicles/schedule`, `/demand-forecasts`, `/assignments` | `/assignments`, `/rental-orders/{id}/vehicle-swap` |
| QT-12, QT-17 | `/incidents` | `/assignments` |
| QT-14 | `/availability` | `/vehicle-swap`, `/cancel` |
| QT-16 | — | `/traffic-violations/reconciliations`, `/{id}/confirm` |
| QT-18, QT-19, GD-05 | `/reports/operations` (`compareTo`), `/reports/service-reviews` | — |
| QT-20, QT-21 | `/vehicle-models`, `/price-lists` | `/vehicle-models`, `/price-lists` |
| QT-22 | `/deposits`, `/deposits/{id}` (có `reminders`) | `/deposits/{id}/reminders`, `/deposits/{id}/write-off` |
| TN-04, TN-08, QT-15 (khối Hoàn tiền) | `/refunds?rentalOrderId=` | `/refunds/{id}/complete` (`CASH` kèm `Idempotency-Key` ở Tác nghiệp; `BANK_TRANSFER` kèm `reference` ở Quản trị) |
| GD-01, GD-02 | `/policy-parameters` | `PUT /policy-parameters/{key}` |
| GD-03 | `/terms-versions`, `/terms-versions/{id}` | `/terms-versions`, `PUT /{id}` (sửa nháp), `/{id}/publish` |
| GD-04 | `/audit-events` (lọc thay đổi tham số và văn bản điều khoản) | — |
| HT-01–03 | `/accounts`, `/customer-accounts` | `/accounts`, `/lock`, `/unlock`, `/role-assignments`, `/accounts/{id}/password-reset` |
| HT-04 | `/branches`, `/branches/{id}` | `/branches` |
| HT-07–09 | `/integrations/{provider}` | `PUT`, `/test` |
| HT-10 | `/audit-events` (lọc `actorId`, `entityType`, `from`, `to`; phân trang theo `page`) | — |

### 12.3. Mock API hiện có

`[SOURCE]` `demo-api/`: chạy `node server.js` (không cần cài gói), dữ liệu trong bộ nhớ, token cố định `kh1`, `kh2`, `nvvh-q1`, `nvvh-q1b`, `nvvh-q3`, `rom1`, `gd1`, `it1` (thêm `rom-nvvh`, `gd-rom` cho tài khoản kiêm nhiệm) (đăng nhập bằng email `<token>@vehicleops.local`, mật khẩu `Demo@12345`), chín cảnh demo (`node demo.js --auto`) và các endpoint trợ giúp `/demo/*`. Từ 06/12/2026 mock có thêm đăng nhập thật (`/auth/login`, `/auth/refresh`, `/auth/logout`, `/auth/register`, đặt lại mật khẩu, `/me`, `/me/consents`) và các endpoint màn khách (`/availability`, `/vehicle-models`, `/price-lists`, `/branches`, `/rental-orders/quote`, `GET /rental-orders`, `/uploads`, `/payments`), dạng thân phản hồi ghi ở `demo-api/README.md` và Mục 19.8. Có thể dùng làm back-end tạm cho phát triển front-end các luồng đã có trong mock. Từ đợt 9 (Mục 19.9) mock có thêm hầu hết endpoint còn lại của Phụ lục API, kể cả tham số AI, cấu hình dịch vụ bên ngoài và chọn phân hệ khi kiêm nhiệm: gia hạn, dòng thời gian, đánh giá, sự cố, nhận lại xe, thu tiền mặt, phương tiện, biên bản, bàn giao ca, lệnh bảo dưỡng, hộp thư quyết định, công nợ, báo cáo, tài khoản, cùng các kịch bản dựng sẵn dữ liệu (`POST /demo/scenarios/{tên}`). Danh sách endpoint bổ sung ở Mục 19.3, C-28.

### 12.3a. Tập mã dùng chung (chốt 06/12/2026)

`[PROPOSED]` Chi tiết và lý do ở `docs/uiux/lich-su-thong-nhat.md`, Mục 19.10.

| Mã | Giá trị | Nhãn giao diện |
|---|---|---|
| `type` của mẫu xe | `XE_MAY`, `XE_MAY_DIEN`, `O_TO`, `O_TO_DIEN` (số chỗ ở `seats`) | Xe máy, Xe máy điện, Ô tô, Ô tô điện |
| Loại sự cố khách được chọn | `DAMAGE`, `ACCIDENT`, `BREAKDOWN`, `VEHICLE_LOST`, `OTHER` | Hư hỏng, va quẹt; Tai nạn; Xe hỏng, chết máy; Mất xe, bị tạm giữ; Khác |
| Loại sự cố do Hệ thống tạo | `TRAFFIC_VIOLATION` (UC-21), khách không chọn được | Vi phạm giao thông |
| Số ảnh tối đa mỗi lần gửi sự cố hoặc khiếu nại | 6; vượt thì 400 `TOO_MANY` | — |
| Id lệnh thanh toán | `id` ở cả `POST` và `GET /payments`; `paymentId` chỉ là bí danh tạm của mock | — |

### 12.4. Kiểu dữ liệu

`[PROPOSED]` Sinh client TypeScript từ OpenAPI của back-end (báo cáo nêu "generated API client"); không tự viết tay kiểu dữ liệu song song. Khi chưa có OpenAPI, định nghĩa kiểu tạm theo bảng endpoint và đánh dấu để thay thế.

---

## 13. Xử lý lỗi và trường hợp biên

### 13.1. Ánh xạ mã lỗi

| HTTP / code | Hành vi giao diện |
|---|---|
| 400 `VALIDATION_ERROR` | Gắn lỗi vào trường theo `errors[].field`, nội dung câu do giao diện ánh xạ từ `code`; lỗi không gắn được hiện banner attention ở đầu biểu mẫu |
| 401 `UNAUTHENTICATED` | Refresh một lần; thất bại → trang đăng nhập |
| 403 `FORBIDDEN` | Banner "Bạn không có quyền thực hiện thao tác này"; không đăng xuất |
| 404 `NOT_FOUND` | Trang "Không tìm thấy" có liên kết về danh sách |
| 409 `INVALID_TRANSITION` | Tải lại bản ghi, banner "Thao tác không còn phù hợp với trạng thái hiện tại" |
| 409 `SCHEDULE_CONFLICT` | Hiện biến thể "vừa bị giữ" / "trùng đơn kế tiếp" của màn (KH-12d/e, TN-02d, QT-11) |
| 412 `VERSION_CONFLICT` | Mẫu "Dữ liệu vừa thay đổi", nút Tải lại |
| 422 `GUARD_FAILED` | Liệt kê từng điều kiện chưa đạt bằng nhãn tiếng Việt (ví dụ `DEPOSIT_NOT_HELD` → "Chưa giữ cọc") kèm thao tác khắc phục (TN-19b) |
| 428 `PRECONDITION_REQUIRED` | Lỗi lập trình; ghi log, hiện lỗi chung |
| 429 `RATE_LIMITED` | Banner "Thao tác quá nhiều lần, thử lại sau x giây" theo `Retry-After` |
| 5xx, lỗi mạng | Mẫu "Mất kết nối" với Thử lại; giữ dữ liệu đã nhập; ở Tác nghiệp chuyển vào hàng đợi nếu thao tác hỗ trợ ngoại tuyến |

### 13.2. Trường hợp biên theo nghiệp vụ

| Tình huống | Màn | Xử lý |
|---|---|---|
| Hết hạn giữ chỗ P khi đang ở KH-08 | KH-08h | Khóa nút, hiện trạng thái hết hạn |
| Khách thanh toán xong nhưng IPN đến chậm | KH-08g | Không báo thất bại; hướng dẫn kiểm tra Đơn của tôi |
| Khách quay lại trang VNPay sau khi đã thanh toán | KH-08d | Thăm dò, không tạo giao dịch mới (Idempotency) |
| Hai NVVH cùng giao một đơn | TN-04d | 412 → tải lại |
| Hai ROM cùng xử lý một mục | QT-01 | 412 / 409 → mục biến mất, banner |
| Mất mạng giữa biên bản | TN-12d | Lưu cục bộ, tiếp tục |
| Đóng trình duyệt giữa biên bản | TN-12e | Khôi phục bản nháp |
| Gửi bàn giao ca khi còn hàng đợi | TN-09b | Chặn, OV-sync |
| AI không phản hồi trong thời hạn | TN-17b, QT-06c | Dùng mức nền, không báo lỗi kỹ thuật |
| Người ghi nhận sự cố là ROM | QT-06d | Nút duyệt tắt |
| Gán IT Admin cùng vai trò khác | HT-02b | Từ chối toàn bộ |
| Tham số ngoài miền hoặc vi phạm ràng buộc chéo | GD-01b | Chặn lưu |
| Đổi giá khi khách đang ở KH-06 | KH-06b | Hiện giá mới, yêu cầu xác nhận lại |
| Giá trị chính sách đổi giữa chừng | Mọi màn | Đơn đã tạo giữ giá trị lúc tạo (do API); giao diện hiển thị giá trị API trả cho đơn, không đọc lại tham số hiện hành |
| Mẫu xe hết xe khi ROM duyệt | QT-02b | Chặn duyệt |
| Khách rút sự đồng ý khi có đơn | KH-03c | Chặn |
| Liên kết đặt lại mật khẩu hết hạn | KH-20d | Gửi lại |

---

## 14. Khuyến nghị kiến trúc front-end

### 14.1. Công nghệ đã chốt trong báo cáo

`[REPORT]` Mục Front-end, bảng chọn công nghệ: React + TypeScript + Vite; Tác nghiệp là PWA (service worker, IndexedDB); các phân hệ là ứng dụng riêng trong một monorepo, dùng chung thư viện component và API client sinh tự động.

### 14.2. Cấu trúc thư mục

Số ứng dụng theo báo cáo: năm phân hệ là năm ứng dụng riêng trong cùng một kho mã, dùng chung thư viện thành phần và lớp gọi API sinh từ đặc tả API (`[REPORT]` Mục Front-end). Bốn ứng dụng nội bộ dùng chung trang đăng nhập NB-00. Tên thư mục dưới đây là `[PROPOSED]`.

```
frontend/
  apps/
    customer/        Phân hệ Khách hàng
    ops/             Phân hệ Tác nghiệp (PWA)
    admin/           Phân hệ Quản trị (ROM)
    policy/          Phân hệ Quản trị chính sách (Giám đốc)
    system/          Phân hệ Quản trị hệ thống (IT Admin)
  packages/
    ui/              Design token, component (Mục 10), khung thanh bên dùng chung
    internal-auth/   NB-00, chọn phân hệ khi kiêm nhiệm, phiên đăng nhập nội bộ
    api-client/      Client sinh từ OpenAPI, interceptor auth, ETag, Idempotency
    domain/          Nhãn trạng thái, định dạng tiền và thời gian, ánh xạ mã lỗi
    offline/         Hàng đợi IndexedDB, đồng bộ (chỉ ops dùng)
    config/          tsconfig, eslint chung
```

NB-00 nằm trong gói `internal-auth` và được mỗi ứng dụng nội bộ nhúng; sau khi đăng nhập, người dùng được chuyển tới ứng dụng của vai trò, hoặc tới màn chọn phân hệ khi kiêm nhiệm. Báo cáo cho Giám đốc (GD-05) dùng lại component báo cáo của ứng dụng `admin` qua gói `ui` hoặc một gói `reports` dùng chung `[PROPOSED]`, không nhúng ứng dụng này vào ứng dụng kia.

### 14.3. Thư viện đề xuất

`[PROPOSED]` Báo cáo không chỉ định.

| Nhu cầu | Đề xuất | Ghi chú |
|---|---|---|
| Router | React Router | Route theo mã trang |
| Dữ liệu máy chủ | TanStack Query | Cache, thăm dò, refetch sau lệnh |
| Biểu mẫu | React Hook Form + Zod | Schema dùng chung với kiểm tra miền tham số |
| PWA | vite-plugin-pwa (Workbox) | |
| IndexedDB | Dexie hoặc idb | |
| Biểu đồ | Recharts hoặc tương đương | QT-18 |
| Biểu tượng | lucide-react | Khớp Figma |
| Kiểm thử | Vitest, Testing Library, Playwright | Playwright cho luồng 8.x |

### 14.4. Tổ chức route

`[PROPOSED]` Một mã trang một route; biến thể là state, không là route.

| Ứng dụng | Route mẫu |
|---|---|
| customer | `/`, `/dang-ky`, `/dang-nhap`, `/quen-mat-khau`, `/dat-lai-mat-khau/:token`, `/tim-xe`, `/mau-xe/:id`, `/dat-xe`, `/dat-xe/ket-qua/:requestId`, `/don/:id/hop-dong`, `/don`, `/don/:id`, `/don/:id/gia-han`, `/don/:id/su-co/moi`, `/su-co/:id`, `/don/:id/danh-gia`, `/thong-bao`, `/tai-khoan`, `/tai-khoan/sua`, `/tai-khoan/mat-khau`, `/tai-khoan/dong-y` |
| ops | `/ca`, `/viec-hom-nay`, `/tao-don`, `/don/:id`, `/don/:id/giao-xe/kiem-tra`, `/don/:id/giao-xe/giay-to`, `/don/:id/thu-tien`, `/bien-ban/:id`, `/bien-ban/:id/xac-nhan`, `/don/:id/nhan-lai`, `/don/:id/doi-chieu`, `/don/:id/quyet-toan`, `/don/:id/gia-han`, `/don/:id/dong-thoi-gian`, `/xe/:id/san-sang`, `/su-co`, `/su-co/moi`, `/su-co/:id`, `/bao-duong/:id`, `/ca/ban-giao`, `/ca/tiep-nhan/:id` |
| internal-auth | `/dang-nhap`, `/chon-phan-he` (dùng chung bốn ứng dụng nội bộ) |
| admin | `/hop-thu/:itemId?`, `/don`, `/don/:id`, `/don/:id/doi-xe`, `/ca`, `/ca/:id`, `/doi-xe/{phuong-tien,mau-xe,bang-gia,bao-duong,lich}`, `/su-co/{danh-sach,vi-pham,phan-cong}`, `/bao-cao/{van-hanh,danh-gia}` |
| policy | `/tham-so`, `/tham-so-ai`, `/dieu-khoan`, `/lich-su`, `/bao-cao/{van-hanh,danh-gia}` |
| system | `/tai-khoan`, `/chi-nhanh`, `/dich-vu/{vnpay,email,llm}`, `/nhat-ky` |

### 14.5. Nguyên tắc

- Logic nghiệp vụ (FSM, quy tắc cọc, phí trễ) ở back-end; front-end không tính lại tiền, chỉ hiển thị số API trả, trừ ước tính trước khi gửi có ghi rõ là ước tính.
- Không viết cứng tham số chính sách.
- Mọi nội dung AI đi qua `AiLabel` và khung `ai`.
- Mỗi màn có test cho các biến thể trạng thái liệt kê ở Mục 6.

---

## 15. Phân rã chức năng và lộ trình

`[REPORT]` Bảng ưu tiên FR (Must, Should, Could), Chương Kế hoạch. Thứ tự đợt là `[PROPOSED]`.

| Đợt | Nội dung | Màn | FR |
|---|---|---|---|
| 0. Nền tảng | Monorepo, token, component cơ bản (Mục 10.1), API client, auth, router, mẫu trạng thái chung, kết nối `demo-api` | — | NFR |
| 1. Lượt thuê trực tuyến | Đăng ký, đăng nhập, tìm xe, đặt, hợp đồng, cọc VNPay, đơn của tôi, hủy | KH-00–KH-11, KH-17–KH-20 | FR-01–FR-09 (Must) |
| 2. Giao nhận tại chi nhánh | NB-00, Việc hôm nay, chi tiết đơn, kiểm tra trước giao, giấy tờ, thu tiền, biên bản (có ngoại tuyến), xác nhận, nhận lại, đối chiếu, quyết toán, kiểm tra sẵn sàng | NB-00, TN-01, TN-03, TN-04, TN-06–TN-08, TN-11–TN-14, TN-19 | FR-12–FR-14 (Must), NFR-05 |
| 3. Quyết định của ROM | Hộp thư, đơn chờ duyệt, đơn thuê, đổi xe, hủy | QT-01, QT-02, QT-03, QT-14, QT-15 | FR-15, FR-16 |
| 4. Sự cố | Ghi nhận, xác minh, RP-01, xét duyệt, thực hiện, khiếu nại, kết quả phía khách | KH-13, KH-14, KH-16, TN-15–TN-17, QT-06, QT-07, QT-12, QT-17 | FR-10, FR-11, FR-27 |
| 5. Ca và đội xe | Ca của tôi, bàn giao, tiếp nhận, theo dõi, chênh lệch, quá hạn; phương tiện, mẫu xe, bảng giá, bảo dưỡng | TN-00, TN-09, TN-10, TN-18, QT-04, QT-05, QT-08–QT-10, QT-13, QT-20–QT-23 | FR-14, FR-22–FR-25 |
| 6. Quản trị hệ thống và chính sách | Tài khoản, vai trò, chi nhánh, kết nối, nhật ký; tham số, tham số AI, điều khoản, lịch sử thay đổi chính sách, báo cáo chỉ xem | HT-01–HT-10, GD-01–GD-05, KH-03 | FR-18, FR-19, FR-03, FR-20 |
| 7. Bổ sung Should, Could | Gia hạn, tạo đơn hộ, lịch phân bổ tương tác, báo cáo có so sánh, vi phạm giao thông, đánh giá | KH-12, KH-15, TN-02, TN-05, QT-11, QT-16, QT-18, QT-19 | FR-08, FR-17, FR-20, FR-21 |

---

## 16. Phụ thuộc và ưu tiên

### 16.1. Mức ưu tiên

| Mức | Định nghĩa | Thành phần |
|---|---|---|
| P0 | Không có thì không chạy được luồng nào | Đợt 0; NB-00; KH-01, KH-02; HT-01, HT-02, HT-04 (để có tài khoản nội bộ) |
| P1 | Luồng thuê lõi, FR Must | Đợt 1, 2, 3 |
| P2 | Kiểm soát vận hành, FR Must còn lại | Đợt 4, 5, phần còn lại của đợt 6 |
| P3 | FR Should, Could | Đợt 7 |

### 16.2. Đồ thị phụ thuộc

```mermaid
flowchart TD
  F0[Nền tảng: token, component, API client, auth] --> NB[NB-00]
  F0 --> KHA[KH-01, KH-02, KH-20]
  NB --> HT[HT-01, HT-02, HT-04]
  HT --> TN1[Tác nghiệp lõi]
  HT --> QT1[Hộp thư, đơn]
  QT20[QT-20, QT-21 mẫu xe, bảng giá] --> KH4[KH-04, KH-05]
  QT10[QT-10 phương tiện] --> KH4
  KHA --> KH6[KH-06 đến KH-11]
  KH4 --> KH6
  KH6 --> TN1
  OFF[Gói offline] --> TN12[TN-12 biên bản]
  TN1 --> TN12 --> TN3[TN-03, TN-13, TN-08]
  TN3 --> TN14[TN-14]
  QT1 --> QT2[QT-02]
  TN12 --> INC[Sự cố: TN-16, TN-17, QT-06, QT-07, KH-13]
  INC --> TN14
  GD[GD-01, GD-02] -.giá trị tham số.-> KH6
  GD -.-> TN3
  GD3[GD-03] --> KH3[KH-03, KH-02d]
  TN1 --> SHIFT[Ca: TN-00, TN-09, TN-10, QT-04, QT-05, QT-13]
  QT10 --> MAINT[Bảo dưỡng: QT-08, QT-09, TN-18]
  TN3 --> REP[QT-18, QT-19]
```

Ghi chú: trong phát triển, `demo-api` cung cấp sẵn dữ liệu mẫu xe, xe, tài khoản nên các màn khách có thể làm trước khi xong QT-10, QT-20, QT-21 và HT.

---

## 17. Tiêu chí chấp nhận

### 17.1. Tiêu chí chung cho mọi màn

1. Thứ tự khối, nhãn và trường dữ liệu khớp khung Figma tương ứng ở cả máy tính và điện thoại. Bố cục, khoảng cách và phần nhìn theo giao diện v2 (Mục 9.0), nghiệm thu theo `docs/uiux/nang-cap-v2/04-nghiem-thu.md`.
2. Chỉ dùng token trong `frontend/packages/ui/src/styles.css`; không mã màu trực tiếp.
3. Mọi biến thể trạng thái liệt kê ở Mục 6 cho màn đó tái hiện được (bằng dữ liệu mock hoặc API).
4. Không hiển thị mã UC, FR, BR, mã chuyển trạng thái hay giá trị FSM tiếng Anh.
5. Thời gian, tiền theo Mục 11.8; tham số đọc từ API.
6. Thao tác ghi gửi If-Match; 412 hiện mẫu "Dữ liệu vừa thay đổi".
7. Thao tác không đảo ngược có dialog với nút danger.
8. Điều hướng bàn phím được trên máy tính; mọi trường có nhãn; vùng chạm ≥ 44 px trên điện thoại `[PROPOSED]`.
9. Không có thông báo kỹ thuật về dịch vụ học máy trên phân hệ Khách hàng.

### 17.2. Tiêu chí theo luồng (dạng Given / When / Then)

| ID | Luồng | Tiêu chí |
|---|---|---|
| AC-01 | Đặt xe | Cho khách đã đăng nhập và mẫu xe còn trống, khi gửi ở KH-06, thì trong ≤ 2 s (P95) hiện KH-07b hoặc KH-07c; khách không thấy điểm rủi ro. (NFR-08, BR-S24) |
| AC-02 | Đặt cọc | Cho KH-08a, khi chưa đánh dấu đồng ý, thì nút thanh toán tắt; có nút Quay lại về KH-06 và Hủy đơn. |
| AC-03 | Giữ chỗ | Cho đơn đã giữ chỗ, khi quá P phút chưa cọc, thì KH-08 hiện trạng thái h và không cho thanh toán. |
| AC-04 | VNPay | Cho trang quay về từ VNPay, khi IPN chưa đến sau thời gian thăm dò, thì hiện KH-08g, không báo thất bại. |
| AC-05 | Hủy | Cho đơn đã cọc, khi hủy trong H giờ trước giờ nhận, thì dialog hiển thị số tiền mất theo tham số hiện hành do API trả. |
| AC-06 | Thông báo | Cho KH-14, mỗi mục hiện thời gian `HH:mm dd/MM/yyyy` và thời gian tương đối; người dùng đánh dấu đã đọc từng mục; số chưa đọc ở thanh điều hướng cập nhật. |
| AC-07 | Biên bản ngoại tuyến | Cho TN-12 khi mất mạng, NVVH lập đủ sáu nhóm và ảnh, đóng và mở lại ứng dụng vẫn còn bản nháp; khi có mạng, đồng bộ xong trong ≤ 5 phút và không tạo bản ghi trùng. (NFR-05) |
| AC-08 | Giao xe | Cho đơn chưa giữ cọc, TN-19 hiện "Chưa giữ cọc" và chặn sang TN-06. |
| AC-09 | Xác nhận biên bản | Cho TN-03a, khách chọn Không đồng ý thì bắt buộc lý do; NVVH chọn chỉnh lại hoặc báo quản lý. |
| AC-10 | Bàn giao ca | Cho hàng đợi còn mục, TN-09 không cho gửi và hiện OV-sync. |
| AC-11 | Ca của tôi | Cho TN-00b, bấm một dòng thì dòng mở rộng tại chỗ; bấm Thu gọn thì đóng. |
| AC-12 | Việc hôm nay | Mục mới lập hiện thời điểm lập, nội dung vấn đề, người lập; sự cố cần xác minh hiện hạn xác minh. |
| AC-13 | Sự cố | TN-15, TN-17, QT-06, QT-12 hiện xe, khách, người trả xe, đơn / hợp đồng của sự cố. |
| AC-14 | Đề xuất AI | QT-06 dùng nhãn "Mức độ phương án sự cố", thang Thấp–Rất cao và Khẩn nhất–Không cần xử lý; điều chỉnh bắt buộc lý do; nội dung thông báo khách sửa được trước khi phê duyệt; nút quyết định ở góc dưới phải. |
| AC-15 | Tự duyệt | Cho sự cố do chính ROM ghi nhận, QT-06 tắt nút Phê duyệt. (BR-S14) |
| AC-16 | Hộp thư | Mỗi mục QT-01 hiện "Gửi lúc" có ngày giờ và thời gian tương đối. |
| AC-17 | Lịch phân bổ | Bấm khối trên QT-11 mở popover điều chỉnh; thêm người vào ca từ lịch; xung đột hiện tại popover. |
| AC-18 | Báo cáo | QT-18 hiển thị tiền dạng k VNĐ / tr VNĐ, mỗi chỉ số có so sánh kỳ trước, có biểu đồ xu hướng, tô sáng giá trị bất thường. |
| AC-19 | Tài khoản | HT-01 có cột mã nhân viên; HT-04 hiện ROM phụ trách chi nhánh. |
| AC-20 | Vai trò | Gán IT Admin cùng vai trò khác bị từ chối (HT-02b); chỉ tài khoản Giám đốc sửa được GD-01, GD-02, GD-03; ROM và IT Admin không thấy nút Lưu. |
| AC-21 | Tham số | Giá trị ngoài miền hoặc vi phạm ràng buộc chéo chặn lưu ở GD-01b. |
| AC-22 | Điều khoản | Phát hành phiên bản mới ở GD-03 làm khách đăng nhập lần sau gặp KH-02d. |
| AC-23 | Lịch sử chính sách | GD-04 liệt kê mọi thay đổi tham số và văn bản điều khoản trong khoảng thời gian chọn, có giá trị trước và sau, người thay đổi, thời điểm; không có ô sửa. |
| AC-24 | Báo cáo Giám đốc | GD-05 hiển thị cùng số liệu với QT-18, QT-19 cho toàn bộ chi nhánh và không có nút hay liên kết thao tác nghiệp vụ. |
| AC-26 | Mật khẩu, đăng nhập sai | Mật khẩu khách dưới 8 ký tự, nội bộ dưới 15 ký tự, hoặc nằm trong danh sách phổ biến bị từ chối ở KH-01, KH-19, KH-20; sai 5 lần liên tiếp phải chờ, 10 lần khóa tạm 15 phút. |
| AC-27 | Chữ ký biên bản | TN-03 chỉ bật nút chốt khi khách đã ký vào khung chữ ký và đánh dấu đã xem; tệp chữ ký gửi kèm lệnh K04. |
| AC-28 | Ngoại tuyến | Khi mất mạng, TN-12, TN-16 và ghi chỉ số hoạt động bình thường; các nút cần mạng bị tắt kèm lý do. |
| AC-29 | Sự kiện đẩy | Mục mới trong Hộp thư quyết định, việc mới trong ngày và thông báo mới hiện trong vòng vài giây nhờ SSE mà không tải lại trang; khi luồng đứt, giao diện vẫn cập nhật sau tối đa 60 giây. |
| AC-30 | Đăng xuất, lỗi truy cập | Mọi phân hệ nội bộ có Đăng xuất; tài khoản kiêm nhiệm có Đổi phân hệ; URL không có quyền hiện trang 403, URL sai hiện trang 404 trong khung điều hướng của phân hệ. |
| AC-25 | Kết quả quyết định ngoại lệ | Sau khi ROM xác nhận ở QT-22a hoặc QT-23a, màn kết quả QT-22b, QT-23b hiện banner good mô tả kết quả, nhãn trạng thái mới và người, thời điểm quyết định. |

---

## 18. Truy vết nguồn

| Phần của tài liệu | Nguồn chính |
|---|---|
| 1. Tổng quan | `[REPORT]` `chapters/01_gioithieu.tex`, `04_hethongdexuat.tex` (tổng quan, FSM, C1–C6, `tab:thamso`) |
| 2. Vai trò, quyền | `[REPORT]` `tab:user-groups-a`, `tab:user-groups-b`, `tab:rbac`, BR-S14, BR-S38 |
| 3–5. Phân hệ, IA, điều hướng | `[REPORT]` Mục Thiết kế sitemap (`05_phantichthietke.tex`), `images/sitemap/SM-0..SM-5`; `[FIGMA]` component điều hướng |
| 6. Danh mục màn | `[FIGMA]` tên khung trên 10 page, liên kết `go:` trong prototype; `[REPORT]` bảng ánh xạ FSM và màn (`tab:uiux-fsm`) |
| 7. Đặc tả màn | `[FIGMA]` nội dung khung; `[REPORT]` UC-01..UC-31, FR, BR; `thiet-ke-chung/dac-ta-man-hinh-figma.md` (ý đồ màn, đã đối chiếu) |
| 8. Luồng | `[FIGMA]` flow trên từng page; `[REPORT]` đặc tả use case |
| 9–10. Design system, component | `[FIGMA]` page Design system, biến và text style |
| 11. Hành vi | `[REPORT]` Mục Front-end, NFR-05, NFR-06, NFR-08; `[API]` |
| 12. API | `[API]` Mục Thiết kế API (`05_phantichthietke.tex`), Phụ lục API (`11_phuluc.tex`), `thiet-ke-chung/api/api_section.tex`; `[SOURCE]` `demo-api/` |
| 13. Lỗi | `[API]` bảng mã lỗi |
| 14. Kiến trúc | `[REPORT]` bảng chọn công nghệ; còn lại `[PROPOSED]` |
| 15–16. Lộ trình, ưu tiên | `[REPORT]` mức ưu tiên FR, Chương Kế hoạch; thứ tự đợt `[PROPOSED]` |
| 17. Tiêu chí | `[REPORT]` NFR, BR; góp ý UI/UX của giảng viên (02/12/2026) đã áp dụng vào Figma và báo cáo |
| 19. Thống nhất nguồn | Đợt thống nhất báo cáo, API, Figma ngày 02/12/2026: `chapters/00_vietat.tex`, `04_hethongdexuat.tex` (mã giả thiết GT), `05_phantichthietke.tex` (năm ứng dụng, quy ước `allowedActions`, bảng API chính, bảng sitemap, số màn và flow), `11_phuluc.tex` (phụ lục API), `thiet-ke-chung/wireframes/src/sitemap.py` và ảnh sitemap; Figma page Quản trị, Quản trị chính sách, Quản trị hệ thống và câu NB-00 ở mọi page nội bộ |

Góp ý UI/UX của giảng viên và nơi đã thể hiện:

| Góp ý | Figma | Tài liệu này |
|---|---|---|
| Nút quay lại, hủy ở Hợp đồng và đặt cọc | KH-08a | 7.1 KH-08, AC-02 |
| Thông báo có thời gian chính xác, đánh dấu đã đọc | KH-14 | 7.1 KH-14, AC-06 |
| Khách chốt hoặc chỉnh biên bản | TN-03 | 7.1 sau KH-10, 7.3 TN-03 |
| Mới lập: thời gian, vấn đề, người lập | TN-01 | 7.3 TN-01, AC-12 |
| Ca của tôi mở rộng, thu gọn | TN-00c | 7.3 TN-00, AC-11 |
| Sự cố: xe, khách, người trả xe, hợp đồng | TN-15, TN-17, QT-06, QT-12 | AC-13 |
| Hộp thư: gửi lúc, cách đây bao lâu | QT-01 | AC-16 |
| Sửa nội dung thông báo gửi khách | `qt/notify-customer` | 7.4 QT-06, AC-14 |
| Bỏ thông báo về dịch vụ học máy | KH, QT-06c | 9.7, 17.1 mục 9 |
| Mức độ phương án sự cố, thang mới | QT-06a/b | 9.6, AC-14 |
| Nút quyết định dưới phải | QT-02, 06, 07, 08, 22, 23 | 7.0, AC-14 |
| Lịch phân bổ tương tác trực tiếp | QT-11b/c | 7.4 QT-11, AC-17 |
| Thời hạn xác minh sự cố | TN-01, TN-15, TN-17 | Bảng 1.5 (V), AC-12 |
| Báo cáo k VNĐ, so sánh, biểu đồ, tô sáng | QT-18a | AC-18 |
| Mã nhân viên, ROM chi nhánh | HT-01a, HT-04a | AC-19 |
| Tách quản trị chính sách, chỉ Giám đốc đổi chính sách | page Quản trị chính sách | 2.1, 3, AC-20 |

---

Nguồn bên ngoài dùng cho các quyết định ở Mục 19.2:

| Chủ đề | Nguồn |
|---|---|
| Mật khẩu, giới hạn đăng nhập sai | NIST SP 800-63B-4 (2025), https://pages.nist.gov/800-63-4/sp800-63b/authenticators ; OWASP ASVS 5.0, https://owasp.org/asvs |
| Chữ ký điện tử | Luật Giao dịch điện tử số 20/2023/QH15 (Điều 22, 23); Nghị định 23/2025/NĐ-CP về chữ ký điện tử và dịch vụ tin cậy |
| Ký số VNeID | Nghị quyết 66.22/2026/NQ-CP về phát triển công dân số (hiệu lực 15/8/2026), tóm tắt tại https://via.org.vn/Doanh-nghiep-duoc-tich-hop-nen-tang-dich-vu-so-voi-VNeID-tu-15-8-2026 ; phạm vi sử dụng chữ ký số VNeID tại https://www.cks.vn/tao-chu-ky-so/cach-tao-chu-ky-so-ca-nhan-to-chuc-cac-con-duong-2026/ |
| Server-Sent Events | MDN, https://developer.mozilla.org/en-US/docs/Web/API/Server-sent_events/Using_server-sent_events ; NestJS, https://docs.nestjs.com/techniques/server-sent-events |
| Ngoại tuyến PWA | MDN, https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Offline_and_background_operation ; hỗ trợ trên iOS, https://firt.dev/notes/pwa-ios/ |

## 19. Mâu thuẫn, thiếu sót và câu hỏi mở

Hiện không còn câu hỏi mở. Lịch sử thống nhất C-01 đến C-30 và các đợt rà soát prototype (19.1 đến 19.7) ở `docs/uiux/lich-su-thong-nhat.md`. Phát hiện mâu thuẫn mới thì ghi vào tệp đó kèm nhãn `[UNCONFIRMED]`, xử lý xong thì sửa mục tương ứng ở CLAUDE.md.

Giới hạn còn lại của prototype: Figma không liên kết giữa hai page, nên nút chọn phân hệ ở page khác trong NB-00c không có tương tác; trạng thái ngoại lệ mở từ điểm bắt đầu flow riêng.

## 20. Danh sách kiểm tra nhất quán

Dùng trước khi đóng một màn hoặc một đợt.

**Thiết kế**
- [ ] Màn có khung máy tính và điện thoại cùng tên trong Figma.
- [ ] Mọi biến thể trạng thái ở Mục 6 đã được hiện thực.
- [ ] Màu, chữ, khoảng cách chỉ dùng token trong `frontend/packages/ui/src/styles.css` (Mục 9.0).
- [ ] Nút chính: máy tính ở dưới phải; điện thoại trong `BottomActionBar`.
- [ ] Badge, banner dùng đúng tone theo Mục 9.1, 9.6.
- [ ] Nội dung AI có `AiLabel` và nền `ai`.

**Nội dung**
- [ ] Không có mã UC, FR, BR, mã chuyển trạng thái, giá trị FSM tiếng Anh trên giao diện.
- [ ] Không có thông báo kỹ thuật về dịch vụ học máy ở phân hệ Khách hàng.
- [ ] Không có biểu tượng cảm xúc.
- [ ] Thời gian có ngày giờ đầy đủ; nơi cần thì kèm thời gian tương đối.
- [ ] Tiền đúng định dạng; báo cáo dùng k VNĐ / tr VNĐ.
- [ ] Tham số chính sách lấy từ API.

**Hành vi**
- [ ] Lệnh trạng thái dùng `POST /{res}/{id}/{action}`, gửi If-Match.
- [ ] Lệnh ở Tác nghiệp và thanh toán có Idempotency-Key.
- [ ] 400, 403, 404, 409, 412, 422, 429, lỗi mạng xử lý theo Mục 13.
- [ ] Thao tác không đảo ngược có dialog danger.
- [ ] Quyền được ẩn / tắt theo vai trò và vẫn xử lý 403.
- [ ] Màn Tác nghiệp hoạt động đúng khi ngoại tuyến (nếu thuộc phạm vi).

**Truy vết**
- [ ] Màn ghi rõ UC và FR liên quan trong mô tả task hoặc PR (không ghi trên giao diện).
- [ ] Hành vi không có trong nguồn được ghi `[PROPOSED]` và đã được nhóm duyệt.
- [ ] Mâu thuẫn mới phát hiện được thêm vào Mục 19.

**Bảo trì tài liệu này**
- [ ] Khi Figma đổi tên khung hoặc thêm khung: cập nhật Mục 6 và 7.
- [ ] Khi báo cáo đổi tham số, quyền, FSM: cập nhật Mục 1.5, 2.3, 9.6.
- [ ] Khi phát hiện mâu thuẫn mới: ghi vào Mục 19 kèm nhãn `[UNCONFIRMED]`; khi chốt thì chuyển nội dung vào mục tương ứng và bỏ nhãn.
