# Đặc tả chi tiết từng màn (Mục 7 của CLAUDE.md)

> Mục lục và quy ước chung. Đặc tả từng màn chia theo phân hệ để mỗi tệp đủ nhỏ để đọc một lần. Nhãn nguồn (`[REPORT]`, `[FIGMA]`, `[SOURCE]`, `[API]`, `[PROPOSED]`, `[UNCONFIRMED]`) giống CLAUDE.md Mục 0.

| Tệp | Nội dung |
|---|---|
| `docs/uiux/dac-ta-man-hinh-khach-hang.md` | 7.1 Phân hệ Khách hàng (KH-00 đến KH-20, OV-cancel-*) |
| `docs/uiux/dac-ta-man-hinh-tac-nghiep.md` | 7.2 Đăng nhập nội bộ (NB-00), 7.3 Phân hệ Tác nghiệp (TN-00 đến TN-19, OV-sync, OV-c2, OV-c3) |
| `docs/uiux/dac-ta-man-hinh-quan-tri.md` | 7.4 Quản trị (QT-01 đến QT-23), 7.5 Quản trị chính sách (GD-01 đến GD-05), 7.6 Quản trị hệ thống (HT-01 đến HT-10) |

### 7.0. Quy ước chung cho mọi màn

Phần này áp dụng cho mọi màn ở 7.1 đến 7.6; đặc tả từng màn chỉ ghi điểm riêng.

- **Bố cục chuẩn.** Máy tính 1280 × 800, điện thoại 375 × 812 `[FIGMA]`. Khách hàng: thanh điều hướng trên, nội dung căn giữa tối đa 1184 px (lề 48). Tác nghiệp: header + thanh bên 240 + nội dung 720. Quản trị, Quản trị chính sách, Quản trị hệ thống: thanh bên 256 + vùng nội dung (lề 32).
- **Thao tác chính.** Trên điện thoại: nút chính đặt trong `bottom-bar` cố định ở đáy, cao 56, rộng hết màn, có dòng ghi chú phía trên khi cần. Trên máy tính: nhóm nút ở góc dưới bên phải của khối nội dung, nút chính ở ngoài cùng bên phải; ở khung chi tiết của Hộp thư quyết định, thanh nút nằm sát đáy khung chi tiết. `[FIGMA]` (góp ý "nút xác nhận dời xuống bên phải dưới cùng" đã áp dụng ở QT-02, QT-06, QT-07, QT-08, QT-22, QT-23).
- **Thao tác không đảo ngược** (hủy đơn, từ chối, khóa tài khoản, hủy biên bản, xóa nợ, ngưng khai thác) luôn qua `dialog` xác nhận; nút xác nhận dùng `kind=danger`. `[REPORT]` Bảng nguyên tắc thiết kế giao diện.
- **Không hiển thị mã nghiệp vụ** (UC, FR, BR, R05...). Mã nghiệp vụ hiển thị được là mã đối tượng: mã đơn `DT-xxxx`, mã sự cố `SC-xxx`, mã biên bản `BB-xxxx`, mã lệnh bảo dưỡng `LBD-xxx`, biển số, mã nhân viên `NV-xxx`. `[FIGMA]`
- **Thời gian.** Hiển thị `HH:mm dd/MM/yyyy` theo giờ Việt Nam; với sự kiện gần, kèm thời gian tương đối ("12 phút trước"). API trả ISO 8601 kèm múi giờ. `[FIGMA]` QT-01, KH-14; `[API]`.
- **Tiền.** Số nguyên VNĐ từ API. Trong màn nghiệp vụ hiển thị đầy đủ có dấu chấm phân cách nghìn và hậu tố "đ" (ví dụ `1.200.000 đ`). Trong báo cáo dùng dạng rút gọn `k VNĐ` hoặc `tr VNĐ`. `[FIGMA]` QT-18a; `[REPORT]` FR-20.
- **Đồng thời.** Mọi thao tác ghi gửi `If-Match` từ `ETag` đã đọc. Nhận 412 → hiện mẫu "Dữ liệu vừa thay đổi" (Mục 6.9) và không áp dụng thay đổi. `[API]`
- **Trạng thái chung.** Đang tải: khung xương (skeleton) cùng bố cục `[PROPOSED]`, Figma không vẽ. Rỗng, lỗi kết nối, xung đột, thành công: theo 6.9.
- **Responsive.** Bảng → danh sách thẻ; ngăn kéo phải → bottom sheet toàn màn; danh sách + chi tiết → hai màn nối tiếp; nhóm nút phải-dưới → `bottom-bar`. `[FIGMA]` cặp page máy tính / điện thoại.
- **Figma mapping.** Mỗi màn ghi tên khung; khung có cùng tên trên page điện thoại tương ứng.

---

