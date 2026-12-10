# Đánh giá UI/UX app Khách hàng VehicleOps (localhost:5171)

Ngày duyệt: 10/12/2026. Trình duyệt: trình duyệt tích hợp của app Claude (Claude in Chrome không kết nối được). Viewport: 1024 và 375.

## Phạm vi và giới hạn

- Đã duyệt khoảng 15 màn của app Khách hàng: Trang chủ, Đăng ký, Đăng nhập, Tìm xe, Chi tiết xe, Xác nhận đặt xe, Kết quả đặt xe, Hợp đồng, Đơn của tôi, Thông báo, Tài khoản, 404.
- Đối chiếu với `CLAUDE.md` (đặc tả). Chưa mở Figma để so từng khung.
- Chưa mở các app Tác nghiệp, Quản trị, Chính sách, Hệ thống.
- Chưa chạy bước đặt cọc VNPay, hủy đơn, gia hạn, sự cố, đánh giá.
- Để chạy luồng đặt xe, đã tạo đơn thử `DT-002` bằng tài khoản `kh1` của mock (dữ liệu nằm trong bộ nhớ mock, giữ chỗ 15 phút).

## A. Lỗi thật, nên sửa trước

| # | Màn | Vấn đề | Đề xuất |
|---|---|---|---|
| A1 | Hợp đồng, điện thoại 375 px | Thanh nút cố định ở đáy chiếm khoảng 35% màn hình vì ba nút xếp dọc (Đồng ý hợp đồng, Hủy đơn, Quay lại), che ô tích "Tôi đã đọc và đồng ý". | `BottomActionBar` chỉ gồm nút chính và một nút phụ; "Hủy đơn" thành liên kết phụ trong nội dung. |
| A2 | Hợp đồng, mọi cỡ màn | Nút "Hủy đơn" đỏ đặt sát nút chính "Đồng ý hợp đồng", dễ bấm nhầm. AC-02 chỉ yêu cầu có nút Hủy đơn. | Hạ thành liên kết hoặc nút ghost; giữ dialog xác nhận danger khi bấm. |
| A3 | Thông báo, Tài khoản | Cột nội dung khoảng 620 px trong khi header rộng 724 px: nút "Đánh dấu tất cả đã đọc" không chạm lề phải, trạng thái rỗng bị lệch tâm. Các trang Đơn của tôi, Tìm xe, Xác nhận dùng toàn bề rộng. | Một container chung cho mọi trang của app Khách hàng. |
| A4 | Tìm xe, Chi tiết xe, Trang chủ | Ô nhập ngày giờ hiện `mm/dd/yyyy hh:mm AM`, còn Xác nhận và Hợp đồng hiện `09:00 12/12/2026`. Đặc tả Mục 11.8 yêu cầu `HH:mm dd/MM/yyyy`. | `datetime-local` theo ngôn ngữ hệ điều hành nên cần bộ chọn ngày riêng, hoặc ít nhất một dòng hiển thị lại thời gian theo định dạng Việt. |
| A5 | Xác nhận đặt xe | "Tổng 5.800.000 đ" cộng tiền thuê 800.000 với tiền cọc 5.000.000 (cọc được hoàn lại). | Tách "Thanh toán tiền thuê" và "Tiền cọc (hoàn lại)", hoặc đổi nhãn thành "Tổng cần thanh toán lúc nhận xe". |
| A6 | Hợp đồng | Chỉ có bốn dòng tiêu đề mục; khách đồng ý mà không thấy giá, cọc, mức mất cọc, hạn hủy. | Hiện các số chính (từ API) ngay trong khối tóm tắt hợp đồng. |

## B. Chưa hoàn thiện hoặc chưa thống nhất

- **Kết quả đặt xe ("Đã giữ chỗ"):** icon dấu tích màu xám, không phải màu `good`; không có mã đơn, xe, thời gian; không có đếm ngược 15 phút (đếm ngược chỉ hiện ở trang Hợp đồng).
- **Trang chủ:** ba lưới cột khác nhau (Loại xe 3 cột với 5 mẫu, Quy trình 4 cột với 5 thẻ, Chi nhánh 2 cột), mỗi lưới đều có thẻ lẻ ở hàng cuối; không có footer.
- **Ảnh xe** là placeholder xám; hero là thẻ trắng trơn. Chấp nhận được ở prototype nhưng trông chưa xong.
- **Chi tiết mẫu xe:** form thời gian thuê và nút "Đặt xe" nằm dưới màn hình đầu tiên; cột ảnh bên trái trống phần dưới; chính sách lặp với Trang chủ; không có ước tính giá.
- **Quay lại bị lặp** ở Xác nhận đặt xe (liên kết "← Chi tiết mẫu xe" và nút "Quay lại"). Ở Hợp đồng, liên kết "← Hợp đồng và đặt cọc" trùng tiêu đề trang nên không rõ dẫn về đâu (Figma KH-08a ghi như vậy, nên là lỗi của spec).
- **Chữ nhãn trường** khoảng 11 đến 12 px ở Đăng ký, Đăng nhập, Tìm xe; chữ phụ màu xám nhạt; nút bị tắt (Đăng nhập, Đồng ý hợp đồng) nhạt khó đọc. Cần kiểm tra lại tương phản WCAG AA (Mục 9.1).
- **Đăng nhập, Đăng ký:** form nằm lệch lên trên, để trống phần lớn màn hình. Mũi tên mở/đóng của Hỏi đáp và "Đọc điều khoản" là ▶ mặc định của trình duyệt, không cùng bộ biểu tượng Lucide.
- **Tải lại trang khi đã đăng nhập:** header nháy thành bản chưa đăng nhập (chỉ có "Tìm xe") cùng khung xương trong 1 đến 2 giây; phiên vẫn được khôi phục.
- **Console:** vài lỗi 401 khi mở trang lúc chưa đăng nhập, rất có thể là lần thử refresh phiên. Không ảnh hưởng người dùng nhưng nên chặn bớt.
- **Tài khoản:** "Đăng xuất" chỉ là liên kết chữ, ít nổi bật.

## C. Đã đúng

- Không thấy mã UC, FR hay giá trị FSM tiếng Anh trên giao diện.
- Có trạng thái rỗng, 404, khung xương, huy hiệu thông báo chưa đọc.
- Đếm ngược giữ chỗ chạy ở trang Hợp đồng.
- Tiền, chính sách, giờ mở cửa chi nhánh lấy từ API.
- Trang Đăng ký đã có liên kết đọc điều khoản (đúng quyết định C-68).

## D. Việc tiếp theo đề xuất

1. Sửa nhóm A (A1 đến A6) ở `frontend/apps/customer`. A1, A2 và A6 lệch khỏi Figma hiện tại, nên cần xác nhận thiết kế trước.
2. Duyệt các app còn lại và các luồng chưa chạy (cọc VNPay, hủy, gia hạn, sự cố, đánh giá).
3. So từng khung với Figma sau khi chốt nhóm A.
