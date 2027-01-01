# 04. Nghiệm thu

## Mốc đã đo ngày 01/01/2027

Đo trên bản sao của kho lúc 15 giờ, gồm cả các thay đổi ảnh xe, Linux, Node 22, Chrome, với `demo-api`. Chưa chạy trên Windows và chưa chạy với back-end thật.

| Kiểm tra | Trước bản vá | Sau `nen-tang-v2.patch` |
|---|---|---|
| `pnpm typecheck`, `pnpm lint` | không đo riêng | sạch |
| `pnpm test` | 417 qua, 4 bỏ qua | 417 qua, 4 bỏ qua |
| `pnpm e2e` | 123 qua | 123 qua |
| `pnpm e2e:pwa` | không đo riêng | 5 qua |
| `pnpm build` | không đo riêng | cả năm ứng dụng |

Sau lượt e2e đầy đủ, bản vá còn thêm `text-num`, `text-small-strong` và đổi cỡ số của thẻ KPI; phần này được kiểm lại bằng 75 ca trợ năng và responsive, đều qua.

## Lệnh chạy cuối mỗi giai đoạn (trong `frontend/`)

```powershell
pnpm typecheck
pnpm lint
pnpm test
pnpm build
pnpm e2e
pnpm e2e:pwa     # bắt buộc ở giai đoạn 1 và 4
node ../docs/uiux/nang-cap-v2/chup-man-hinh.mjs sau
```

Số ca qua không được thấp hơn mốc. Ca mới được cộng thêm. Script chụp ảnh in `TRÀN NGANG` nếu trang tràn.

## Những thứ test đang đọc

Tìm trước khi sửa một màn:

```powershell
git grep -n -E "getBy|findBy|queryBy|locator\(|closest\(" -- "frontend/e2e/*" "frontend/**/*.test.tsx" | Select-String "chuỗi cần tìm"
```

Lớp và cấu trúc không được đổi tên:

| Chỗ | Dùng bởi |
|---|---|
| `a.inbox__row`, `a.model-card`, `button.expandable__head`, `details.faq` | e2e |
| `.field__note--error`, `.skeleton` | e2e |
| `.dialog`, `.banner`, `.tone-attention`, `.kpi-card--good` | test đơn vị |
| `tr`, `td` của bảng dữ liệu | test đơn vị |
| `input[type=file]`, `canvas` chữ ký | e2e và test đơn vị |
| Menu trượt của khách rộng đúng 300 px | `mobile-menu.spec.ts` |

Heading và vùng đang được tìm theo tên: "Thuê xe tự lái dễ dàng", "Hộp thư quyết định", "Biên bản bàn giao", "Việc hôm nay" (cấp 2), "Chính sách, tham số", "Tài khoản", "Quyết toán cọc", "Điều hướng chính", "Điều hướng Tác nghiệp", "Thanh bên Quản trị chính sách", "Quản lý tài khoản", "Mức nền theo luật", "Đề xuất của AI", "Thông báo gửi khách", "Hoàn tiền", "Nhận lại", "Đã kết thúc", "Tổng hợp ca". Danh sách này không đầy đủ, vẫn phải tìm trước khi sửa.

## Nghiệm thu bằng mắt

Mỗi màn, ở 1440 và 375 px:

- [ ] Nhìn hai giây biết đang ở màn nào và nút chính là nút nào.
- [ ] Vùng trống có lý do; không có cột hay hàng bỏ dở.
- [ ] Không có thẻ bọc thông tin chỉ để đọc.
- [ ] Trên nền navy không có nút lục đậm, không có chữ trắng trên teal.
- [ ] Tiêu đề không bị cắt dấu; nhãn trạng thái không vỡ dòng.
- [ ] Trạng thái rỗng, đang tải, lỗi đều đúng kiểu mới.
- [ ] Không có nội dung nào API hoặc mã cũ không có.
- [ ] Tab đi đúng thứ tự nhìn thấy; viền tiêu điểm rõ trên cả nền sáng và nền navy.

Toàn bộ:

- [ ] Trang chủ: header, hero và khung tìm xe nằm trọn trong màn đầu ở 1440 × 900.
- [ ] Lưới xe không lẻ thẻ với 2, 3, 4, 5, 6 và 7 mẫu.
- [ ] Hộp thư ở máy tính mở sẵn mục đầu; ở 375 px vẫn là danh sách trước.
- [ ] Duyệt một đơn từ đầu đến cuối, kết quả và nút "Tiếp tục" còn nguyên.
- [ ] Lập biên bản khi mất mạng vẫn lưu được.
- [ ] Chạy thử với back-end thật: trang chủ, đặt xe, Hộp thư, Việc hôm nay.

## Lỗi có sẵn, ghi nhận trong lúc khảo sát

Không do đợt này gây ra. Hai lỗi đầu đã sửa trong bản vá.

| Lỗi | Xử lý |
|---|---|
| Tab ở trang Tài khoản nội bộ hiện viền nút mặc định của trình duyệt | Đã sửa |
| Ô dự báo nhu cầu bị lồng ba khung trong một ngày; lớp `text-num` được dùng nhưng chưa từng khai báo | Đã sửa |
| Biểu đồ gắn nhãn "Cao nhất" khi mọi ngày bằng 0 | Giai đoạn 5 |
| Hàm `settle()` của e2e chờ lớp `.skeleton`, nhưng ứng dụng dùng `.skeleton-row`, nên thực tế không chờ gì | Ngoài phạm vi; nhóm quyết có sửa test không |
| Ô ngày giờ hiện theo ngôn ngữ của trình duyệt (`mm/dd/yyyy` trên Chrome tiếng Anh) | Ngoài phạm vi; khi demo nên đặt Chrome tiếng Việt |
