# Bản nháp cập nhật báo cáo theo giao diện v2 (01/01/2027)

Đây là bản nháp để chép vào báo cáo. Mã nguồn LaTeX không nằm trong kho này, nên vị trí chèn và số liệu cũ cần đối chiếu lại trong báo cáo.

## Chương 5, đoạn "Design system"

> Sau vòng góp ý của giảng viên về bố cục còn trống, giao diện hiện thực được điều chỉnh so với prototype Figma ở phần nhìn, giữ nguyên nội dung, trạng thái, nhãn và luồng. Navy của logo (`#0B2239`) được dùng làm màu khung cho header, thanh bên, phần đầu trang chủ và chân trang; màu lục đậm `#0F5C4D` vẫn là màu nút chính và sáu sắc thái trạng thái không đổi. Tiêu đề và số liệu dùng phông Barlow Semi Condensed, chữ đọc vẫn là Be Vietnam Pro. Hai mô-típ lấy từ công việc cho thuê xe là vạch kẻ đường (quy trình thuê, tiến trình đơn) và biển số (các màn nội bộ, đơn đã nhận xe).

## Chương 6, bảng thay đổi thiết kế

| Vấn đề | Thay đổi | Màn |
|---|---|---|
| Bố cục trống, mọi khối đều là thẻ trắng giống nhau (góp ý của giảng viên) | Khung navy, chỉ thứ bấm được mới là thẻ, phần còn lại là vùng phẳng và danh sách có đường kẻ; bố cục hai cột ở máy tính | Trang chủ, đơn của khách, Việc hôm nay, chi tiết đơn, Hộp thư quyết định, lịch phân bổ, báo cáo, tham số |

### Sáu ảnh hiện thực cần chụp lại

Gợi ý, chọn đúng sáu màn đang có trong báo cáo: trang chủ khách, chi tiết đơn của khách, Việc hôm nay, Hộp thư quyết định, lịch phân bổ, báo cáo vận hành.

## Chương 7, dung lượng tải

Đo trên bản build ngày 01/01/2027 (`pnpm build`), tổng JavaScript và CSS của mỗi ứng dụng sau khi nén gzip:

| Ứng dụng | JS và CSS nén gzip |
|---|---|
| Khách hàng | 138 KB |
| Tác nghiệp | 149 KB |
| Quản trị | 150 KB |
| Quản trị chính sách | 120 KB |
| Quản trị hệ thống | 118 KB |

Số này là tổng mọi tệp trong bản build, không gồm phông và ảnh, và chưa đo cùng cách cho bản trước v2. Nếu chương 7 dùng cách đo khác (ví dụ Lighthouse hoặc chỉ tải lần đầu) thì phải đo lại theo cách đó. Số trang kiểm axe lấy từ kết quả `pnpm e2e` mới nhất.

## Figma

Nhóm chọn một trong hai: cập nhật biến màu và các màn chính trong Figma, hoặc ghi trong báo cáo rằng prototype là vòng 2 và giao diện hiện thực là vòng 3.
