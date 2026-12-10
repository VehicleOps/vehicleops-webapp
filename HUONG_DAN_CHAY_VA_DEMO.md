# VehicleOps: hướng dẫn demo

Dành cho người chạy thử và trình bày sản phẩm. Cài đặt, cấu trúc mã và tình trạng dự án xem [README.md](README.md).

Mock API giữ dữ liệu trong bộ nhớ, không phải back-end thật: tắt đi bật lại thì dữ liệu về ban đầu. Thanh toán VNPay và đề xuất AI đều là giả lập.

## 1. Chuẩn bị

Lần đầu: cài **Node.js 20 trở lên**, **pnpm 10** (`npm install -g pnpm@10`), rồi chạy `pnpm install` trong thư mục `frontend`.

Ở thư mục gốc (PowerShell):

```powershell
.\chay-demo.ps1               # khởi động mock API và năm ứng dụng, mở trang khách hàng
.\chay-demo.ps1 -NoBrowser    # không mở trình duyệt
.\chay-demo.ps1 -Stop         # tắt tất cả
```

Nếu PowerShell chặn script: `powershell -ExecutionPolicy Bypass -File .\chay-demo.ps1`. Trên macOS hoặc Linux, chạy thủ công như trong README.

| Dịch vụ | Địa chỉ |
|---|---|
| Mock API | http://localhost:3000/api/v1 |
| Khách hàng | http://localhost:5171 |
| Tác nghiệp (nhân viên vận hành) | http://localhost:5172 |
| Quản trị (quản lý vận hành) | http://localhost:5173 |
| Quản trị chính sách (giám đốc) | http://localhost:5174 |
| Quản trị hệ thống (IT Admin) | http://localhost:5175 |

## 2. Tài khoản mẫu

Đăng nhập bằng `<mã>@vehicleops.local`, mật khẩu của mọi tài khoản: `Demo@12345`.

| Mã | Vai trò | Cổng | Ghi chú |
|---|---|---|---|
| `kh1` | Khách hàng | 5171 | Rủi ro thấp, đơn được xác nhận ngay |
| `kh2` | Khách hàng | 5171 | Rủi ro vượt ngưỡng, đơn phải chờ duyệt |
| `nvvh-q1`, `nvvh-q1b` | Nhân viên vận hành, Quận 1 | 5172 | Hai người, dùng cho bàn giao ca |
| `nvvh-q3` | Nhân viên vận hành, Quận 3 | 5172 | Không xem được dữ liệu chi nhánh khác |
| `rom1` | Quản lý vận hành | 5173 | |
| `gd1` | Giám đốc | 5174 | Người duy nhất đổi được chính sách |
| `it1` | Quản trị hệ thống | 5175 | |
| `rom-nvvh` | Kiêm quản lý và nhân viên | 5173 hoặc 5172 | Có màn chọn phân hệ |
| `gd-rom` | Kiêm giám đốc và quản lý | 5174 hoặc 5173 | Có màn chọn phân hệ |

> **Mỗi vai trò dùng một trình duyệt riêng** (ví dụ Chrome cho khách, Edge cho nhân viên, Firefox cho quản lý). Các cổng `localhost` dùng chung cookie trong cùng một trình duyệt, nên đăng nhập vai trò này sẽ làm hỏng phiên của vai trò kia. Hai cửa sổ ẩn danh cũng dùng chung cookie.

## 3. Dữ liệu demo

Đưa dữ liệu về ban đầu **trước mỗi lần diễn**:

```powershell
Invoke-RestMethod -Method Post http://localhost:3000/demo/reset
```

Dựng sẵn một tình huống:

```powershell
Invoke-RestMethod -Method Post http://localhost:3000/demo/scenarios/<tên>
```

| Tên | Tạo ra | Xem ở đâu |
|---|---|---|
| `pending-approval` | Đơn của `kh2` chờ duyệt | Quản trị: Hộp thư quyết định |
| `in-progress` | Đơn của `kh1` đang thuê, có biên bản bàn giao | Tác nghiệp, Khách hàng |
| `overdue` | Đơn quá hạn trả xe | Tác nghiệp |
| `returned` | Đã nhận lại xe, biên bản lệch một điểm | Tác nghiệp: đối chiếu, quyết toán |
| `incident-proposal` | Sự cố chờ quản lý quyết định | Quản trị: Hộp thư quyết định |
| `debt` | Công nợ quá hạn giữ cọc | Quản trị: Hộp thư quyết định |
| `maintenance-flag` | Xe chạm ngưỡng lệnh bảo dưỡng liên tiếp | Quản trị: Hộp thư quyết định |
| `vehicle-docs-expiring` | Giấy tờ xe sắp hết hạn | Quản trị: Đội xe |
| `settled`, `history` | Đơn đã tất toán | Khách hàng: Đơn của tôi |

## 4. Kịch bản demo (khoảng 15 phút)

Khởi động, reset dữ liệu, mở ba trình duyệt: **A** (khách), **B** (nhân viên), **C** (quản lý, giám đốc, IT Admin).

### Phần 1. Khách đặt xe và đặt cọc (A, `kh1`)

1. Có thể mở trang **Đăng ký** trước để chỉ ra khách đọc được điều khoản trước khi đồng ý.
2. Đăng nhập, vào **Tìm xe**, chọn Quận 1, **nhận xe hôm nay vài giờ nữa**, trả ngày hôm sau (chỉ đơn nhận trong ngày mới hiện ở Việc hôm nay của nhân viên).
3. Chọn **Toyota Vios**: giá, tiền thuê ước tính, cọc, chính sách hủy. Bấm **Đặt xe**, **Gửi yêu cầu đặt xe**.
4. Màn **Đã giữ chỗ** có đồng hồ đếm ngược. Bấm **Ký hợp đồng và đặt cọc**.
5. Xem khối **Điều kiện chính**, tích đồng ý, **Đồng ý hợp đồng**, **Thanh toán qua VNPay**.
6. Ở trang VNPay giả lập chọn **Thanh toán thành công**. Có thể diễn thêm **Thanh toán thất bại**, hoặc **Đóng cửa sổ (IPN chưa về)** để thấy trạng thái đang đối soát.

*Điểm nhấn:* kết quả thanh toán lấy theo IPN, không theo trang quay về.

### Phần 2. Nhân viên giao xe (B, `nvvh-q1`)

1. **Việc hôm nay** có đơn vừa đặt, hiện tên khách và biển số. Mở đơn, **Bắt đầu giao xe**.
2. **Tiếp: kiểm tra giấy tờ**: chọn ảnh bất kỳ cho CCCD và GPLX (mặt trước), nhập hạn GPLX, tích ba ô, **Tiếp: lập biên bản**.
3. Lập đủ sáu nhóm, mỗi nhóm bấm **Lưu nhóm**: Số km 12500 kèm 1 ảnh; Nhiên liệu 80; Ngoại thất kèm 4 ảnh; ba nhóm còn lại để "Bình thường". **Hoàn tất, chuyển khách xác nhận**.
4. Đưa máy cho khách: nút chốt chỉ bật sau khi khách tích đã xem và **ký** vào khung. **Đồng ý, chốt biên bản**, đơn sang **Đang thuê**.
5. Ở A, mở đơn, **Xem biên bản** để thấy khách xem được biên bản và ảnh của mình.

*Thêm, đơn tại quầy phải chờ duyệt:* vào **Tạo đơn**, tìm số `0900000002`. Màn hiện tỷ lệ rủi ro 45% (ngưỡng 30%) và báo trước; tạo xong thấy **Chờ duyệt**, đơn vào Hộp thư của quản lý.

### Phần 3. Nhận lại xe và quyết toán (B)

Chạy `scenarios/in-progress` rồi mở đơn đó trong Tác nghiệp.

1. **Nhận lại xe**: nhập số km nhỏ hơn lúc giao thì bị từ chối; nhập số hợp lệ (ví dụ 99999) và mức nhiên liệu.
2. Lập biên bản nhận lại, khách ký, xem **Kết quả đối chiếu**.
3. **Tiếp: quyết toán** (cọc, khấu trừ, phần giữ dự phòng, số hoàn), rồi **Kiểm tra sẵn sàng**.

### Phần 4. Quản lý quyết định (C, `rom1`)

1. Chạy `scenarios/pending-approval` và `scenarios/incident-proposal`.
2. Mở đơn chờ duyệt: khối đánh giá rủi ro (chỉ nhân viên thấy), **Duyệt đơn** hoặc **Từ chối** (bắt buộc lý do).
3. Mở sự cố: so **mức nền theo luật** với **đề xuất AI**, sửa nội dung thông báo gửi khách, **Phê duyệt** hoặc **Điều chỉnh**.
4. Ở A, mở `/su-co/<mã sự cố>` (mã do lệnh `incident-proposal` trả về), bấm **Khiếu nại**. Khiếu nại hiện ngay ở Hộp thư của quản lý **không cần tải lại trang**.

### Phần 5. Giám đốc đổi chính sách (`gd1`)

1. **Tham số chính sách**: đổi "Hạn khiếu nại kết quả sự cố" thành 6, **Lưu thay đổi**. Thử 10 (vi phạm ràng buộc chéo) và 99 (ngoài miền) để thấy bị chặn.
2. **Lịch sử thay đổi**: ai đổi, khi nào, giá trị trước và sau.
3. **Văn bản điều khoản**: soạn và phát hành phiên bản mới; khách đăng nhập lần sau được yêu cầu đồng ý lại.

### Phần 6. IT Admin (`it1`)

1. **Tạo tài khoản**: máy chủ tự cấp mã nhân viên.
2. **Gán vai trò**: gán quản trị hệ thống cùng vai trò nghiệp vụ thì bị từ chối.
3. **Khóa tài khoản** (bắt buộc lý do), xem **Nhật ký**.

### Phần 7. Ngoại tuyến (Tác nghiệp, bản build)

Service worker chỉ chạy ở bản build:

```powershell
cd frontend
pnpm --filter @vehicleops/ops build
pnpm --filter @vehicleops/ops exec vite preview --port 5182 --strictPort
```

1. Mở http://localhost:5182, đăng nhập `nvvh-q1`, **tải lại trang một lần**, mở **Việc hôm nay** và **Sự cố**.
2. Chrome DevTools, tab **Network**, chọn **Offline**: huy hiệu chuyển sang **Ngoại tuyến**.
3. **Ghi nhận sự cố** (mã xe `XE-01`, mô tả, ảnh), **Lưu, gửi khi có mạng**.
4. Chọn lại **No throttling**: huy hiệu về **Đã đồng bộ**, sự cố xuất hiện đúng một lần.

Nếu tải lại trang khi còn offline, ứng dụng về trang đăng nhập và báo số thao tác chưa đồng bộ. Đây là chủ ý bảo mật; hàng đợi không bị mất.

## 5. Xử lý sự cố

| Hiện tượng | Cách xử lý |
|---|---|
| Script báo cổng đã được dùng | Dịch vụ đó đang chạy sẵn. Muốn chạy lại: `.\chay-demo.ps1 -Stop` rồi chạy lại |
| Báo sai tên đăng nhập hoặc bị khóa tạm | Dùng đúng dạng `kh1@vehicleops.local`. Bị khóa thì reset dữ liệu (mục 3) |
| Đăng nhập vai trò này thì vai trò kia bị đẩy ra | Dùng trình duyệt riêng cho mỗi vai trò (mục 2) |
| Còn đơn cũ từ lần diễn trước | Reset dữ liệu |
| Việc hôm nay không thấy đơn vừa đặt | Giờ nhận xe phải là hôm nay |
| Báo "Dữ liệu vừa thay đổi" | Hai người cùng sửa một bản ghi; bấm Tải lại. Đây là hành vi đúng |
| Giao diện không đổi sau khi sửa mã | Tải lại bằng Ctrl+Shift+R, hoặc tắt rồi khởi động lại |
