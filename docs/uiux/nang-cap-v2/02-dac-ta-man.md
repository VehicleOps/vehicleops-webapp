# 02. Đặc tả từng màn

Chỉ mô tả phần nhìn. Trường dữ liệu, trạng thái, nhãn và luồng giữ nguyên theo mã hiện có. "Giữ" là chuỗi hoặc cấu trúc mà test đang đọc.

Điểm ngắt: dưới 768 là điện thoại; 768 đến 1023 là một cột rộng; từ 1024 là máy tính. Lề trang khách: 48 px ở máy tính, 16 px ở điện thoại, nội dung tối đa 1184 px. Màn nội bộ: lề 32 px, dùng hết bề rộng còn lại.

## Khung chung (giai đoạn 1, có sẵn trong bản vá)

**Header khách.** Nền navy, cao 64 (điện thoại 56). Logo bản nền tối cao 34.

```
Chưa đăng nhập  [logo] Loại xe  Quy trình  ...  Tìm xe          [Đăng nhập][Đăng ký]
Đã đăng nhập    [logo] Tìm xe  Đơn của tôi                       Thông báo (2)  Tài khoản
```

Giữ: `navigation "Điều hướng chính"`, nút "Mở menu", menu trượt rộng đúng 300 px. Menu trượt giữ nền trắng.

**Thanh bên nội bộ.** Nền navy, mục đang chọn có vạch teal 3 px bên trái, số đếm nền teal chữ navy. Ở Tác nghiệp, thanh bên chạy hết chiều cao, header chỉ nằm trên vùng nội dung.

## Giai đoạn 2. Khách, trước đăng nhập

### Trang chủ: `screens/HomePage.tsx`, `layout/CustomerLayout.tsx`, `app.css`

Mẫu: `anh/mau/trang-chu.jpg`, `anh/mau/trang-chu-dien-thoai.jpg`.

```
┌ navy, tràn hết bề rộng ─────────────────────────────┐
│ Thuê xe tự lái                     [xe máy][ô tô]   │
│ dễ dàng                                             │
│ ─  ─  ─  ─  ─  ─  ─  ─  ─  ─  ─  ─  ─  ─  ─  ─  ─  │
└──┌ khung tìm xe, nổi lên mép dưới hero ─────────┐───┘
   │ Chi nhánh | Nhận xe | Trả xe | Loại xe | Tìm │
   └──────────────────────────────────────────────┘
   Loại xe            [ rộng ][ rộng ]
                      [   ][   ][   ]
┌ navy ── Quy trình thuê: 1 ─ ─ 2 ─ ─ 3 ─ ─ 4 ─ ─ 5 ──┐
└─────────────────────────────────────────────────────┘
   Chính sách (7 phần)            Chi nhánh (5 phần)
   Hỏi đáp: hai cột câu hỏi
┌ navy ── logo, mô tả, chi nhánh, liên kết ───────────┐
```

- Hero và dải quy trình tràn hết bề rộng, trong khi `.page` đang giới hạn 1280 px. Cho trang chủ một biến thể `.page` không giới hạn, rồi bọc nội dung từng khối bằng một lớp mới `.wrap` (tối đa 1280 px, lề 48 px). Không dùng `margin` âm theo `100vw` vì gây tràn ngang khi có thanh cuộn.
- Khung tìm xe giữ nguyên bốn trường, nhãn, xử lý lỗi. Khi trường có dòng gợi ý hoặc lỗi, khung cao thêm, các trường căn theo mép trên.
- Chính sách: số lớn bên trái, câu đầy đủ bên phải. Số lấy từ cùng tham số với câu và đặt `aria-hidden="true"`, vì câu đã có số đó. Tham số nào API không trả thì bỏ cả dòng như hiện nay.
- Điện thoại: quy trình thành đường dọc; Hỏi đáp một cột.
- Footer navy: dữ liệu chi nhánh từ `useBranches()`; liên kết theo trạng thái đăng nhập. Không hiện dòng ghi công ảnh ở footer (01/01/2027).
- Giữ: heading "Thuê xe tự lái dễ dàng"; năm `id` để cuộn tới khối; `details.faq`; câu "Hủy trước giờ nhận xe ..."; nhãn `Chi nhánh`, `Nhận xe`, `Trả xe`, `Loại xe`; thứ tự khối.

### Đăng nhập, Đăng ký, Quên mật khẩu, Đặt lại mật khẩu

Tệp: `LoginPage`, `RegisterPage`, `ForgotPasswordPage`, `ResetPasswordPage`; khung dùng chung `packages/ui/src/Layout.tsx` (`FormCard`). Mẫu: `anh/mau/dang-nhap.jpg`.

- Từ 1024 px chia đôi: trái navy có một câu, xe, vạch đường; phải nền trắng, biểu mẫu rộng tối đa 420 px.
- Dưới 1024 px ẩn nửa minh họa. Biểu mẫu bắt đầu gần đầu trang, không căn giữa theo chiều dọc.
- Câu ở nửa trái: "Giá chốt khi tạo đơn. Nhận xe tại chi nhánh bạn chọn." Nửa trái có `aria-hidden="true"`.
- Tạo component `AuthSplit` trong `packages/ui`, nhận `aside` và `children`. `FormCard` vẫn còn vì nơi khác đang dùng.
- Nút đang tắt phải đọc được: nền `--color-surface-2`, chữ `--color-muted`.
- Trang của khách giữ footer. Từ 1024 px, `AuthSplit` có `min-height: calc(100dvh - chiều cao header)`: màn đầu chỉ thấy header và phần chia đôi, cuộn xuống mới tới footer. Biểu mẫu dài hơn (đăng ký) thì phần chia đôi giãn theo. Phần chia đôi chạm sát header và footer, không hở do padding của `.page`.
- Footer có `border-top: 1px solid var(--color-frame-line)` để không dính vào nửa trái cùng màu navy.
- Dưới 1024 px: cao theo nội dung, footer nằm ngay sau biểu mẫu.

### Đăng nhập nội bộ: `packages/internal-auth/src/LoginPage.tsx`

Cùng `AuthSplit`. Nửa trái: logo bản nền tối, tên phân hệ lấy từ `APP_LABEL[appRole]`, vạch đường. Không có ảnh xe. Áp cho cả ba trạng thái trong `Shell`: đăng nhập, chọn phân hệ, chưa được gán vai trò.
Giữ: mọi nhãn, thứ tự Tab (tên đăng nhập, mật khẩu, hiện mật khẩu, Đăng nhập).

### Tìm xe: `SearchPage.tsx`, `ModelCard.tsx`

- Từ 1024 px: cột lọc 280 px dính theo cuộn (`position: sticky`), không thẻ, nền `--color-bg`, mép phải có đường kẻ.
- Dưới 1024 px: bộ lọc gấp lại trong `details` có tiêu đề là khoảng thời gian đang chọn, mở sẵn khi chưa đủ thời gian. Hiện nay khách phải cuộn qua cả bộ lọc mới thấy xe.
- Thẻ xe: ảnh tỷ lệ 3:2; tên và giá dùng phông tiêu đề, giá ở phải. Loại xe chuyển từ nhãn màu sang chữ thường. Giữ nhãn "Còn xe trống".
- `object-position` lệch xuống khoảng 78% để không cắt bánh xe máy.
- Giữ: `a.model-card`, `heading "n mẫu xe còn trống"`, `complementary "Bộ lọc"`.

### Chi tiết xe: `ModelDetailPage.tsx`

- Từ 1024 px: trái 7 phần gồm ảnh cao 420, thông số, chính sách; phải 5 phần là khung đặt xe dính theo cuộn.
- Thông số là bảng hai cột có đường kẻ, không thẻ.
- Khung đặt: giá 32 px, thời gian, ước tính, nút. Đây là khối nổi duy nhất của trang.
- Điện thoại: ảnh, khung đặt, thông số, chính sách như hiện nay.
- Giữ: các vùng "Đặt xe", "Thông số", "Chính sách"; nút "Đặt xe".

## Giai đoạn 3. Khách, sau đăng nhập

### Đơn của tôi: `OrdersPage.tsx`

- Mỗi đơn là một dòng ngang: ảnh mẫu xe 160 × 107, tên xe và thời gian, trạng thái, nút. Điện thoại xếp dọc.
- Đơn đang cần khách làm gì đó (`Ký và đặt cọc`, quá hạn) có vạch trái 4 px theo màu trạng thái.
- Trạng thái rỗng: giữ tiêu đề, mô tả, nút "Tìm xe"; thêm bên dưới khối "Quy trình thuê" rút từ trang chủ (tách `STEPS` ra tệp dùng chung). Đây là nội dung có thật, không phải trang trí.
- Giữ: vùng "Đang hiệu lực", "Đã kết thúc", mọi nhãn nút.

### Chi tiết đơn: `OrderDetailPage.tsx`

- Từ 1024 px: trái 7 phần gồm tiến trình, thời gian, lịch sử, sự cố; phải 5 phần gồm ảnh xe, biển số (khi có), thanh toán và cọc.
- Tiến trình vẽ bằng vạch đường, `<ol aria-label="Tiến trình đơn">`, suy ra từ trạng thái đã có:

| Trạng thái | Bước hiện tại |
|---|---|
| `PENDING_APPROVAL` | 1. Đặt xe |
| `CONFIRMED`, cọc `PENDING` | 2. Đặt cọc |
| `CONFIRMED`, cọc khác `PENDING` | 3. Nhận xe |
| `IN_PROGRESS`, `OVERDUE` | 4. Trả xe |
| `RETURNED`, `OPERATIONALLY_CLOSED` | 5. Tất toán |
| `SETTLED` | Xong cả năm bước |
| `REJECTED`, `CANCELLED`, `NO_SHOW` | Không hiện tiến trình |

- Tiến trình chỉ để nhìn; nhãn trạng thái vẫn là nguồn chính. `OVERDUE` không đổi màu tiến trình vì nhãn và banner đã báo.
- Tên bước có thể trùng chữ với nút hoặc nhãn khác. Nếu test báo trùng, giới hạn truy vấn trong vùng của nó; nếu không được thì đổi tên bước, không đổi nhãn cũ.

### Đặt xe, Kết quả đặt xe, Hợp đồng

- Hai cột từ 1024 px: nội dung bên trái, tóm tắt tiền dính bên phải. Dòng tổng lớn nhất; tiền cọc luôn tách khỏi tiền thuê.
- Hợp đồng: bước hiện tại dùng cùng kiểu tiến trình. Không đổi thứ tự hay điều kiện bật nút.
- "Hủy đơn" là nút phụ, không đặt sát nút chính.

### Thông báo, Tài khoản, biểu mẫu con

- Từ 1024 px: cột trái 280 px là điều hướng tài khoản (ba liên kết hiện có và Đăng xuất), cột phải là nội dung. Trang Thông báo một cột, rộng tối đa 860 px, căn trái.
- Thông báo là danh sách có đường kẻ; mục chưa đọc đậm chữ và có chấm.
- Giữ: `navigation "Quản lý tài khoản"`, "Đánh dấu tất cả đã đọc".

## Giai đoạn 4. Tác nghiệp

Mẫu: `anh/mau/viec-hom-nay.jpg`. Ứng dụng chạy ngoại tuyến và dùng nhiều trên điện thoại, nên bản điện thoại được xem trước.

### Việc hôm nay: `WorkTodayPage.tsx`, `app.css`

- `.ops-main` bỏ giới hạn 720 px cho màn danh sách, tối đa 1240 px. Màn biểu mẫu (tạo đơn, biên bản, thu tiền) giữ tối đa 760 px nhưng căn trái, không căn giữa.
- Từ 1024 px: trái 320 px là ô tìm đơn chờ thu cọc, dính theo cuộn; phải là danh sách việc. Thứ tự trong DOM giữ nguyên nên thứ tự Tab khớp thứ tự nhìn.
- Dòng việc: biển số, nội dung, trạng thái. Chưa gán xe thì ô biển số viền đứt ghi "Chưa gán xe", chỉ khi dữ liệu thật sự không có biển.
- Các dòng cùng nhóm liền nhau thành một khối, không tách thành thẻ rời.
- Nhóm "Quá hạn" có vạch đỏ bên trái. **Không đổi thứ tự nhóm**; việc đưa Quá hạn lên đầu là đổi hành vi, cần nhóm duyệt riêng.
- Giữ: tên từng nhóm là tên vùng, `heading level 2 "Việc hôm nay"`, số đếm trong tiêu đề.

### Chi tiết đơn, kiểm tra, biên bản, bàn giao ca

- Từ 1024 px: thao tác chính ở cột phải dính theo cuộn; dữ liệu ở cột trái.
- Biên bản sáu nhóm: nhóm đã lưu có dấu xong và thu gọn. Giữ `button.expandable__head`, `aria-expanded`, chữ "Đã lưu", nút "Lưu nhóm".
- Ca của tôi: két tiền dùng `text-num`; danh sách mở rộng tại chỗ như cũ.
- Không chạm vào `packages/offline`, `offline.ts`, `pwa.ts`, hàng đợi, khung chữ ký.
- Phông mới chưa nằm trong phần lưu sẵn của service worker, giống phông cũ. Khi ngoại tuyến có thể rơi về phông hệ thống; bố cục phải chịu được. Muốn lưu sẵn thì thêm `woff2` vào `workbox.globPatterns` và chạy `pnpm e2e:pwa`; việc này nằm ngoài phạm vi bắt buộc.

## Giai đoạn 5. Quản trị, Chính sách, Hệ thống

### Hộp thư quyết định: `InboxPage.tsx` và các `*Pane.tsx`

Mẫu: `anh/mau/hop-thu.jpg`.

- Tự mở mục đầu khi rộng từ 1024 px đã có trong bản vá. API xếp theo mức khẩn rồi theo giờ gửi, nên mục đầu là mục cần xử lý trước.
- Danh sách 372 px, các dòng liền nhau có đường kẻ, dòng đang chọn nền trắng và vạch lục trái.
- Khung chi tiết nền trắng, dữ kiện xếp lưới ba cột, thanh quyết định dính ở đáy, nút chính ngoài cùng bên phải.
- Liên kết "← Hộp thư quyết định" chỉ cần ở điện thoại. Ẩn bằng CSS từ 1024 px, không xóa khỏi mã.
- Giữ: `a.inbox__row`, các vùng "Thông tin đơn", "Lịch sử thuê", "Mức nền theo luật", "Đề xuất của AI", "Thông báo gửi khách".

### Lịch phân bổ: `SchedulePage.tsx`, `DemandStrip.tsx`

Mẫu: `anh/mau/lich-phan-bo.jpg`.

- Cột đều và dải dự báo đã sửa trong bản vá. Cột đầu rộng 176 px, biển số dùng `.plate`.
- Khối đơn nhiều ngày nối liền nhau: bỏ lề ngang giữa các ngày liên tiếp, chỉ bo góc ở ngày đầu và ngày cuối, chữ chỉ hiện ở ngày đầu. Mỗi ngày vẫn là một nút có `aria-label` là mã đơn như hiện nay; không gộp thành `colspan`.
- Màu khối theo trạng thái đơn qua `statusPresentation`; khoảng đệm dùng nền gạch chéo nhạt, giữ chữ "Khoảng đệm".
- Thanh công cụ: chọn chi nhánh và chuyển tuần ở trái, "Thêm người vào ca" ở phải.
- Không thêm kéo thả.

### Báo cáo: `packages/reports`

Mẫu: `anh/mau/bao-cao.jpg`. Số trong mẫu là minh họa.

- Sáu chỉ số thành một dải liền, chia bằng đường kẻ; dưới 1280 px là 3 × 2; điện thoại là 2 × 3.
- Viền tô sáng đổi thành vạch trên 4 px. **Giữ lớp `kpi-card--good` và `kpi-card--attention`** vì test đọc.
- Biểu đồ và bảng theo chi nhánh đặt cạnh nhau từ 1280 px.
- Mọi ngày bằng 0: hiện trục và câu "Chưa có doanh thu trong kỳ này", không gắn nhãn "Cao nhất" như hiện nay.

### Bảng dữ liệu: `packages/ui/src/DataTable.tsx`

- Bỏ khung bo; đường kẻ dưới tiêu đề đậm hơn; hàng cao 48; cột tiền, số căn phải.
- Nhãn trạng thái không xuống dòng (`white-space: nowrap`), hiện đang vỡ thành ba dòng ở trang Tài khoản nội bộ.
- Trang Tài khoản nội bộ có bốn nút mỗi hàng. Giữ đủ bốn nút và nhãn, xếp trên một hàng bằng nút `ghost` nhỏ từ 1280 px.
- Thanh lọc: các ô trên một hàng, nút tạo mới ở phải, căn đáy.
- Giữ cấu trúc `table`, `tr`, `td[data-label]`.

### Tham số, điều khoản, dịch vụ ngoài

- Mỗi tham số một hàng: tên và miền giá trị ở trái, ô nhập 120 px kèm đơn vị cùng dòng ở phải.
- Nhóm tham số dùng tiêu đề và đường kẻ, không thẻ.
- Dịch vụ ngoài: biểu mẫu trái, trạng thái kết nối phải.
