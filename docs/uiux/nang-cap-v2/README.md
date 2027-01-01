# Nâng cấp giao diện VehicleOps v2

Ngày 01/01/2027. Bộ tài liệu này dùng để giao cho coding agent (Claude Code) làm lại phần nhìn của năm ứng dụng mà không đổi chức năng. Người thực hiện đọc tệp này trước.

## Kết quả cần đạt

| Trước | Sau |
|---|---|
| ![Trang chủ hiện tại](anh/hien-trang/trang-chu.jpg) | ![Trang chủ mẫu](anh/mau/trang-chu.jpg) |

Xem đủ sáu màn mẫu: mở `mau/index.html` bằng trình duyệt, không cần cài gì. Ảnh chụp sẵn ở `anh/mau/`.

## Vì sao giao diện hiện tại trông trống

Nhận xét của cô đúng, nhưng nguyên nhân không phải là thiếu trang trí. Mình chạy cả năm ứng dụng ở 1440 px và thấy năm nguyên nhân cụ thể:

| Nguyên nhân | Thấy ở đâu | Cách sửa |
|---|---|---|
| Khung giao diện lệch với logo. Logo là navy và teal, còn giao diện là trắng, xám lục và lục đậm. | Mọi màn | Đưa navy của logo vào header, thanh bên, hero, footer |
| Header dồn về một phía, không có điểm nhấn | Ứng dụng khách | Điều hướng đặt cạnh logo, nhóm tài khoản đẩy về lề phải |
| Mọi khối đều là thẻ trắng viền mảnh, tiêu đề cùng cỡ 22 px | Trang chủ, chi tiết đơn, báo cáo | Chỉ thứ bấm được mới là thẻ; phần còn lại là vùng phẳng, bảng, danh sách có đường kẻ |
| Vùng trống do bố cục: lưới 5 xe lẻ 1 thẻ, Hộp thư không chọn mục nào, cột Tác nghiệp khóa 720 px | Trang chủ, Hộp thư, Tác nghiệp | Lưới 2 + 3; tự mở mục đầu; bố cục hai cột |
| Trang ít dữ liệu không dẫn người dùng đi tiếp | Đăng nhập, Đơn của tôi, Thông báo | Đăng nhập chia đôi màn; trạng thái rỗng kèm nội dung thật |

**Logo vẫn đặt bên trái.** NN/g đo được mức nhớ thương hiệu 39% khi logo ở trái và 21% khi ở phải, và thấy logo đặt giữa làm việc quay về trang chủ khó hơn ([vị trí logo](https://www.nngroup.com/articles/logo-placement-brand-recall/), [logo giữa](https://www.nngroup.com/articles/centered-logos/)). Nếu cô hỏi, trả lời rằng nhóm đã xử lý phần trống bên phải bằng nội dung chứ không dời logo.

## Hướng thiết kế: mặt đường và biển số

Nền navy là mặt đường. Trên đó có đúng hai mô-típ lấy từ công việc cho thuê xe:

1. **Vạch kẻ đường**: ở hero, quy trình thuê 5 bước, tiến trình đơn thuê.
2. **Biển số**: biển kiểm soát trong các màn nội bộ được vẽ như biển số thật, để nhân viên tìm xe bằng mắt nhanh hơn.

Mọi thứ khác giữ yên. Lục đậm `#0F5C4D` vẫn là màu nút chính, sáu sắc thái trạng thái không đổi, nên phần mô tả màu trạng thái trong báo cáo còn đúng.

## Các tệp

| Tệp | Nội dung |
|---|---|
| [01-he-thong-thiet-ke.md](01-he-thong-thiet-ke.md) | Màu, chữ, khoảng cách, thành phần, điều cấm |
| [02-dac-ta-man.md](02-dac-ta-man.md) | Bố cục từng màn, tệp mã liên quan, chuỗi phải giữ |
| [03-prompt.md](03-prompt.md) | Prompt dán vào Claude Code, theo sáu giai đoạn |
| [04-nghiem-thu.md](04-nghiem-thu.md) | Ràng buộc từ test, lệnh kiểm tra, danh sách nghiệm thu |
| `tai-san/nen-tang-v2.patch` | Bản vá giai đoạn 1, đã chạy qua toàn bộ test |
| `tai-san/tokens-v2.css` | Token và thang chữ, để đối chiếu |
| `tai-san/*.webp`, `logo-on-dark.png` | Ảnh xe tách nền, logo cho nền navy |
| `mau/` | Trang mẫu tham chiếu |
| `chup-man-hinh.mjs` | Chụp 26 màn ở hai cỡ để so trước và sau |

## Thứ tự làm

| Giai đoạn | Phạm vi | Rủi ro |
|---|---|---|
| 0. Mốc so sánh | Commit phần đang dở, chụp ảnh, chạy test | Không |
| 1. Nền tảng | Áp `nen-tang-v2.patch`: token, phông, logo, header, thanh bên, Hộp thư tự mở mục đầu, lịch đều cột | Thấp, đã kiểm |
| 2. Khách, trước đăng nhập | Trang chủ, footer, đăng nhập, đăng ký, tìm xe, chi tiết xe | Trung bình |
| 3. Khách, sau đăng nhập | Đặt xe, hợp đồng, đơn, thông báo, tài khoản | Trung bình |
| 4. Tác nghiệp | Hai cột, biển số, biên bản; kiểm cả ngoại tuyến | Cao nhất |
| 5. Quản trị, Chính sách, Hệ thống | Hộp thư, đơn, lịch, báo cáo, bảng | Trung bình |
| 6. Rà soát | So ảnh, sửa chỗ lệch, cập nhật tài liệu | Thấp |

Sắp gặp cô mà chưa kịp làm hết thì làm giai đoạn 1 và 2: hai phần này tạo khác biệt lớn nhất.

## Việc cần nhóm quyết trước khi chạy

1. **Ảnh xe thật.** Bốn ảnh hiện có lấy từ Wikimedia Commons và VinFast Feliz S chưa có ảnh. Ảnh Toyota Vios để lộ biển số thật của người khác, ảnh VF 5 có mặt người; nên làm mờ hoặc thay. Có ảnh xe của cơ sở thì thay vào là tốt nhất. Cập nhật 01/01/2027: đã thay ảnh VF 5 (Bún bòa, CC0), làm mờ biển số ảnh Vios và thêm ảnh Feliz S.

Thứ tự ưu tiên giữa Figma và v2 đã ghi ở Mục 9.0 của `CLAUDE.md` (01/01/2027).

## Việc cần làm trong báo cáo sau khi xong

- Chương 5, đoạn "Design system": thêm màu khung `#0B2239`, phông tiêu đề Barlow Semi Condensed, và lý do đổi so với Figma (góp ý của giảng viên về bố cục trống).
- Chương 6: thêm một dòng vào bảng thay đổi thiết kế; chụp lại sáu ảnh trong `images/hienthuc/`.
- Chương 7: đo lại dung lượng tải và số trang axe nếu có thay đổi.
- Figma: cập nhật biến màu và các màn chính, hoặc ghi rõ trong báo cáo rằng prototype là vòng 2, giao diện hiện thực là vòng 3.
