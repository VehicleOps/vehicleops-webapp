# Mục 6. Danh mục màn hình đầy đủ (6.2 đến 6.8)

Tách từ CLAUDE.md để giảm kích thước. Quy ước danh mục (6.1) và trạng thái dùng chung (6.9) vẫn ở CLAUDE.md. Chỗ nào ghi "Mục 6.x" (x từ 2 đến 8) thì xem tệp này.

### 6.2. Dùng chung nội bộ

| Khung | Tên | Loại | Vai trò | Vào từ | Đi tới | UC |
|---|---|---|---|---|---|---|
| NB-00a | Đăng nhập nội bộ | Trang | NVVH, ROM, Giám đốc, IT Admin | URL nội bộ | TN-00, QT-01, GD-01, HT-01, NB-00c | UC-02 |
| NB-00b | Tài khoản bị khóa | Biến thể | như trên | NB-00a | — | UC-02 |
| NB-00c | Chọn phân hệ khi kiêm nhiệm | Biến thể | Tài khoản kiêm nhiệm | NB-00a | QT-01, TN-00 (page QT, TN); GD-01a (page GD) | UC-02 |
| NB-00d | Chưa được gán vai trò | Biến thể | như trên | NB-00a | — | UC-02 |

NB-00 có trên page Tác nghiệp (a, b, c, d), Quản trị (a, b, c, d), Quản trị chính sách (a, b, c, d) và Quản trị hệ thống (a, b, d). Câu mô tả ở NB-00a: "Dành cho nhân viên vận hành, quản lý, giám đốc và quản trị hệ thống."

### 6.3. Phân hệ Khách hàng

| Khung | Tên | Loại | Vào từ | Đi tới | UC |
|---|---|---|---|---|---|
| KH-00a | Trang chủ | Trang | URL, logo | KH-04, KH-05, KH-01a*, KH-02a* | UC-04 |
| KH-00b | Trang chủ · đã đăng nhập | Biến thể | KH-02 | KH-09c, KH-04, KH-05 | UC-04 |
| KH-00c | Trang chủ · chưa đủ dữ liệu gợi ý | Biến thể | URL | KH-04 | UC-04 |
| KH-01a | Đăng ký tài khoản | Trang | Nút Đăng ký | KH-01e | UC-01 |
| KH-01b | Đăng ký · lỗi từng trường | Biến thể | KH-01a | — | UC-01 |
| KH-01c | Đăng ký · thông tin đã được dùng | Biến thể | KH-01a | KH-02a*, KH-20a* | UC-01 |
| KH-01d | Đăng ký · lỗi hệ thống | Biến thể | KH-01a | Thử lại | UC-01 |
| KH-01e | Đăng ký thành công | Biến thể | KH-01a | KH-02a | UC-01 |
| KH-02a | Đăng nhập | Trang | Nút Đăng nhập | KH-02d, KH-20a, KH-01a | UC-02 |
| KH-02b | Đăng nhập · sai thông tin | Biến thể | KH-02a | KH-20a, KH-01a | UC-02 |
| KH-02c | Đăng nhập · tài khoản bị khóa | Biến thể | KH-02a | — | UC-02 |
| KH-02d | Đăng nhập thành công · cần cập nhật sự đồng ý | Biến thể (hiện trên KH-04) | KH-02a | KH-03b, KH-05 | UC-02, UC-03 |
| KH-03a | Sự đồng ý dữ liệu cá nhân | Trang | KH-17 | — | UC-03 |
| KH-03b | Sự đồng ý · phiên bản mới | Biến thể | KH-02d | — | UC-03 |
| KH-03c | Sự đồng ý · rút lại khi có đơn hiệu lực | Biến thể | KH-03a | — | UC-03 |
| KH-03d | Sự đồng ý · ghi nhận thất bại | Biến thể | KH-03a | — | UC-03 |
| KH-04 | Tìm xe | Trang | KH-00, thanh điều hướng | KH-05 | UC-04 |
| KH-04b | Tìm xe · không có kết quả | Biến thể | KH-04 | — | UC-04 |
| KH-05 | Chi tiết xe (mẫu xe) | Trang | KH-04, KH-00 | KH-06, KH-04 | UC-04 |
| KH-06 | Xác nhận đặt xe | Trang | KH-05, KH-07d | KH-07a, KH-05 | UC-05 |
| KH-06b | Xác nhận đặt xe · giá vừa thay đổi | Biến thể | KH-06 | KH-07a | UC-05 |
| KH-07a | Đang xử lý yêu cầu | Biến thể | KH-06 | KH-07b/c/d (tự động) | UC-05 |
| KH-07b | Đã xác nhận | Biến thể | KH-07a | KH-08a, KH-09a | UC-05 |
| KH-07c | Chờ cơ sở xác nhận | Biến thể | KH-07a | KH-09a, KH-04 | UC-05 |
| KH-07d | Mẫu xe vừa hết xe | Biến thể | KH-07a | KH-06, KH-04 | UC-05 |
| KH-08a | Hợp đồng, đặt cọc | Trang | KH-07b, KH-09a | KH-08b, KH-18a, KH-07b (Quay lại) | UC-06 |
| KH-08b | Đã đồng ý hợp đồng | Biến thể | KH-08a | KH-08c, KH-07b | UC-06 |
| KH-08c | Đang chuyển sang VNPay | Biến thể | KH-08b | VNPay (ngoài hệ thống) | UC-06 |
| KH-08d | Đang chờ kết quả thanh toán | Biến thể | Quay về từ VNPay | KH-08e/f/g (tự động) | UC-06 |
| KH-08e | Đặt cọc thành công | Biến thể | KH-08d | KH-09b | UC-06 |
| KH-08f | Thanh toán thất bại | Biến thể | KH-08d | KH-08c, KH-09a | UC-06 |
| KH-08g | Đang đối soát | Biến thể | KH-08d | KH-09a | UC-06 |
| KH-08h | Hết thời hạn giữ chỗ | Biến thể | KH-08a (hết P) | KH-04 | UC-06 |
| KH-08i | Đã thanh toán công nợ | Biến thể | KH-10d | KH-09b | UC-09 |
| KH-08j | Đơn đã tự hủy · mở từ thông báo | Biến thể | KH-14 (thông báo DT-0870) | KH-04 | UC-06, UC-09 |
| KH-09a | Đơn của tôi · chờ đặt cọc | Trang | Thanh điều hướng | KH-08a, OV-cancel-unpaid*, KH-10* | UC-09 |
| KH-09b | Đơn của tôi · đã giữ cọc | Biến thể | KH-08e | OV-cancel-held*, KH-10* | UC-09 |
| KH-09c | Đơn của tôi · đang thuê | Biến thể | KH-00b | KH-16a, KH-12a*, KH-10* | UC-09 |
| KH-09d | Đơn của tôi · rỗng | Biến thể | Thanh điều hướng | KH-04 | UC-09 |
| KH-10a | Chi tiết đơn · đã kết thúc | Trang | KH-09, KH-14 | KH-13a*, KH-15a* | UC-09 |
| KH-10b | Chi tiết đơn · chưa nhận xe | Biến thể | KH-09 | OV-cancel-held* | UC-09 |
| KH-10c | Chi tiết đơn · đang thuê | Biến thể | KH-09 | KH-12a | UC-09 |
| KH-10d | Chi tiết đơn · còn công nợ | Biến thể | KH-09, KH-14 | KH-08i | UC-09 |
| KH-10e | Biên bản bàn giao (chỉ xem) | Biến thể | KH-10c ("Xem biên bản và ảnh") | Quay lại | UC-09 |
| OV-cancel-unpaid | Hủy đơn · chưa đặt cọc | Hộp thoại | KH-09a, KH-10 | KH-11e | UC-07 |
| OV-cancel-held | Hủy đơn · đã giữ cọc | Hộp thoại | KH-09b, KH-10b | KH-11d | UC-07 |
| OV-cancel-blocked | Không thể hủy đơn | Hộp thoại | KH-09, KH-10 | Đóng | UC-07 |
| KH-11d | Đã hủy · hoàn tiền chờ xác nhận | Trang kết quả | OV-cancel-held | KH-04 | UC-07 |
| KH-11e | Đã hủy · không phát sinh hoàn tiền | Trang kết quả | OV-cancel-unpaid | KH-04 | UC-07 |
| KH-12a | Gia hạn đơn | Trang | KH-09c, KH-10c | KH-12f | UC-08 |
| KH-12b | Gia hạn · đơn đã quá hạn | Biến thể | KH-12a | — | UC-08 |
| KH-12c | Gia hạn · xe không đủ điều kiện | Biến thể | KH-12a | — | UC-08 |
| KH-12d | Gia hạn · trùng đơn kế tiếp | Biến thể | KH-12a | KH-12f | UC-08 |
| KH-12e | Gia hạn · vừa bị giữ | Biến thể | KH-12a | KH-12f (thử lại) | UC-08 |
| KH-12f | Gia hạn thành công | Biến thể | KH-12a | KH-09c | UC-08 |
| KH-13a | Kết quả sự cố | Trang | KH-14, KH-10 | KH-10a, KH-13b | UC-09 |
| KH-13b | Gửi khiếu nại | Biến thể | KH-13a | KH-13e | UC-09 |
| KH-13c | Khiếu nại · thiếu lý do | Biến thể | KH-13b | — | UC-09 |
| KH-13d | Khiếu nại · mất kết nối | Biến thể | KH-13b | KH-13e | UC-09 |
| KH-13e | Đã tiếp nhận khiếu nại | Biến thể | KH-13b | KH-09a | UC-09 |
| KH-13f | Kết quả khiếu nại | Biến thể | KH-14 | KH-10a | UC-09 |
| KH-13g | Kết quả sự cố · hết hạn khiếu nại | Biến thể | KH-14 | — | UC-09 |
| KH-14 | Thông báo | Trang | Thanh điều hướng, chuông | KH-16b, KH-09b, KH-10a, KH-13a | UC-09 |
| KH-14b | Thông báo · Chưa đọc | Biến thể | KH-14 (chip Chưa đọc) | KH-14, KH-14c | UC-09 |
| KH-14c | Thông báo · đã đọc tất cả | Biến thể | KH-14 (Đánh dấu đã đọc tất cả) | KH-14 | UC-09 |
| KH-15a | Đánh giá dịch vụ | Trang | KH-09, KH-10a | KH-15b | UC-09 |
| KH-15b | Đã gửi đánh giá | Biến thể | KH-15a | KH-10a | UC-09 |
| KH-15c | Đánh giá · đã đánh giá | Biến thể | KH-10a | — | UC-09 |
| KH-16a | Gửi sự cố | Trang | KH-09c | KH-16b, KH-09c | UC-16 |
| KH-16b | Đã tiếp nhận sự cố | Biến thể | KH-16a | KH-09c | UC-16 |
| KH-16c | Gửi sự cố · mất kết nối | Biến thể | KH-16a | KH-16b | UC-16 |
| KH-17 | Hồ sơ tài khoản | Trang | Thanh điều hướng | KH-18a, KH-19a*, KH-03a*, KH-00a | UC-03 |
| KH-18a | Chỉnh sửa thông tin | Trang | KH-17, KH-08a | KH-18d | UC-03 |
| KH-18b | Chỉnh sửa · lỗi từng trường | Biến thể | KH-18a | — | UC-03 |
| KH-18c | Chỉnh sửa · email đã được dùng | Biến thể | KH-18a | — | UC-03 |
| KH-18d | Chỉnh sửa · đã lưu | Biến thể | KH-18a | KH-17 | UC-03 |
| KH-19a | Đổi mật khẩu | Trang | KH-17 | KH-19d | UC-03 |
| KH-19b | Đổi mật khẩu · sai mật khẩu hiện tại | Biến thể | KH-19a | — | UC-03 |
| KH-19c | Đổi mật khẩu · chưa đủ mạnh | Biến thể | KH-19a | — | UC-03 |
| KH-19d | Đổi mật khẩu · thành công | Biến thể | KH-19a | KH-17 | UC-03 |
| KH-20a | Khôi phục mật khẩu | Trang | KH-02 | KH-20b, KH-02a | UC-02 |
| KH-20b | Đã gửi liên kết | Biến thể | KH-20a | KH-02a | UC-02 |
| KH-20c | Đặt mật khẩu mới | Trang (mở từ email) | Liên kết email | KH-20e | UC-02 |
| KH-20d | Liên kết đã hết hạn | Biến thể | Liên kết email | KH-20a | UC-02 |
| KH-20e | Đặt lại mật khẩu thành công | Biến thể | KH-20c | KH-02a | UC-02 |

Điện thoại thêm `OV-menu-in`, `OV-menu-out` (menu trượt) và `Trạng thái chung · Khách hàng`.

### 6.4. Phân hệ Tác nghiệp

| Khung | Tên | Loại | Vào từ | Đi tới | UC |
|---|---|---|---|---|---|
| TN-00a | Ca của tôi · đầu ca | Trang | NB-00, tab | TN-10a | UC-18 |
| TN-00b | Ca của tôi · trong ca | Biến thể | tab, TN-10c, TN-10d | TN-09a, TN-00c | UC-18 |
| TN-00c | Ca của tôi · mở rộng danh sách | Biến thể | TN-00b | TN-04*, TN-17* | UC-18 |
| TN-01 | Việc hôm nay | Trang | tab | TN-04a/b/c, TN-14a, TN-15, TN-18a, TN-17a | — (FR-31) |
| TN-02a | Tạo đơn hộ · khách hàng | Trang (bước 1) | tab | TN-02b, TN-02f* | UC-10 |
| TN-02b | Tạo đơn hộ · xe và thời gian | Biến thể (bước 2) | TN-02a | TN-02c | UC-10 |
| TN-02c | Tạo đơn hộ · xác nhận | Biến thể (bước 3) | TN-02b | TN-01 | UC-10 |
| TN-02d | Tạo đơn hộ · xe vừa bị giữ | Biến thể | TN-02c | TN-02b | UC-10 |
| TN-02e | Tạo đơn hộ · không có xe phù hợp | Biến thể | TN-02b | — | UC-10 |
| TN-02f | Tạo đơn hộ · tạo hồ sơ khách | Biến thể | TN-02a | TN-02b* | UC-10 |
| TN-02g | Tạo đơn hộ · khách mới, chưa đủ dữ liệu rủi ro | Biến thể | TN-02a | TN-02b | UC-10 |
| TN-03a | Khách xác nhận biên bản bàn giao | Trang | TN-12a | TN-03c, TN-03d* | UC-12, UC-14 |
| TN-03b | Khách xác nhận biên bản nhận lại | Trang | TN-12c | TN-13, TN-03f* | UC-13, UC-14 |
| TN-03c | Đã bàn giao xe | Biến thể | TN-03a | TN-01 | UC-12 |
| TN-03d | Khách không đồng ý biên bản | Biến thể | TN-03a | TN-12a*, TN-03e | UC-14 |
| TN-03e | Đã báo quản lý · chờ quyết định | Biến thể | TN-03d | TN-01 | UC-12 |
| TN-03f | Khách không đồng ý biên bản nhận lại | Biến thể | TN-03b | TN-12c*, TN-03g | UC-14 |
| TN-03g | Đã báo quản lý · chờ xác nhận biên bản nhận lại | Biến thể | TN-03f | TN-01 | UC-13 |
| TN-04a | Chi tiết đơn · đã xác nhận | Trang | TN-01, TN-00c | TN-19a | UC-12, UC-30 |
| TN-04b | Chi tiết đơn · quá hạn | Biến thể | TN-01 | TN-08a, TN-05*, TN-11 | UC-13 |
| TN-04c | Chi tiết đơn · đang thuê | Biến thể | TN-01 | TN-08a*, TN-05a | UC-11, UC-13 |
| TN-04d | Chi tiết đơn · vừa được cập nhật | Biến thể | Mọi thao tác ghi | TN-04a (tải lại) | — |
| TN-04e | Chi tiết đơn · khách không đến | Biến thể | TN-01 | — | UC-29 (kết quả) |
| TN-05a | Gia hạn đơn hộ | Trang | TN-04c | TN-05f | UC-11 |
| TN-05b..e | Gia hạn hộ · đơn đã quá hạn / xe không đủ điều kiện / trùng đơn kế tiếp / vừa bị giữ | Biến thể | TN-05a | TN-05f (d, e) | UC-11 |
| TN-05f | Gia hạn hộ thành công | Biến thể | TN-05a | TN-04c | UC-11 |
| TN-06a | Giao xe: giấy tờ, cọc | Trang | TN-19a | TN-12a | UC-12 |
| TN-06b | Giấy tờ không đạt | Biến thể | TN-06a | TN-06a, hủy đơn | UC-12 |
| TN-07a | Thu tiền tại quầy | Trang | TN-19b*, TN-19c* | TN-07c | UC-12 |
| TN-07b | Thu tiền · đã ghi trước đó | Biến thể | TN-07a | — | UC-12 |
| TN-07c | Đã ghi nhận khoản thu | Biến thể | TN-07a | TN-19a | UC-12 |
| TN-07d | Thu tiền tại quầy · công nợ sau quyết toán | Biến thể | TN-08d | TN-07c, TN-07e | UC-13 |
| TN-07e | Đã ghi nhận khoản thu · công nợ | Biến thể | TN-07d | TN-01 | UC-13 |
| TN-08a | Nhận lại xe | Trang | TN-04b, TN-04c | TN-12b | UC-13 |
| TN-08b | Quyết toán cọc | Biến thể | TN-13 | TN-08c | UC-13 |
| TN-08c | Đã quyết toán, chờ hoàn tiền | Biến thể | TN-08b | TN-14b, TN-01 | UC-13 |
| TN-08d | Quyết toán · khách còn thiếu tiền | Biến thể | TN-13 | TN-07d* | UC-13 |
| TN-09a | Bàn giao ca | Trang | TN-00b | TN-09c, OV-sync* | UC-18 |
| TN-09b | Bàn giao ca · còn biên bản chưa đồng bộ | Biến thể | TN-09a | OV-sync | UC-18 |
| TN-09c | Bàn giao ca · đã gửi | Biến thể | TN-09a, OV-sync | — | UC-18 |
| OV-sync | Cảnh báo chưa đồng bộ | Hộp thoại | TN-09b | Đồng bộ ngay, TN-09c | UC-18 |
| TN-10a | Tiếp nhận ca | Trang | TN-00a | TN-10b, TN-00b | UC-18 |
| TN-10b | Báo chênh lệch | Biến thể | TN-10a | TN-10c | UC-18 |
| TN-10c | Đã gửi báo chênh lệch | Biến thể | TN-10b | TN-00b | UC-18 |
| TN-10d | Tiếp nhận ca · đã đối chiếu đủ | Biến thể | TN-10a | TN-00b | UC-18 |
| TN-11 | Dòng thời gian đơn | Trang | TN-04b | — | UC-30 |
| TN-12a | Biên bản bàn giao | Trang | TN-06a | TN-03a, TN-01 (hủy biên bản lập nhầm) | UC-14 |
| TN-12b | Biên bản nhận lại · thiếu ảnh | Biến thể | TN-08a | — | UC-14 |
| TN-12c | Biên bản nhận lại · đủ ảnh | Biến thể | TN-12b | TN-03b | UC-14 |
| TN-12d | Biên bản · ngoại tuyến | Biến thể | TN-12a/c | TN-01 | UC-14 |
| TN-12e | Biên bản · khôi phục bản nháp | Biến thể | Mở lại ứng dụng | TN-03a | UC-14 |
| TN-13 | Kết quả đối chiếu | Trang | TN-03b | TN-08b, TN-17a | UC-13 |
| TN-14a | Kiểm tra sẵn sàng · không đạt C1 | Trang | TN-01 | OV-c2*, chuyển bảo dưỡng | UC-15 |
| TN-14b | Kiểm tra sẵn sàng · chờ ROM | Biến thể | TN-08c | TN-17c | UC-15 |
| TN-14c | Kiểm tra sẵn sàng · đủ điều kiện | Biến thể | TN-14a | TN-01 | UC-15 |
| TN-17f | Xác minh sự cố · khách gửi (SC-092) | Biến thể | TN-15, TN-00c, TN-01 | TN-15 | UC-16 |
| TN-17g | Chờ quản lý duyệt (SC-088) | Biến thể | TN-15 | TN-15 | UC-16, UC-20 |
| TN-17h | Đã xử lý (SC-085) | Biến thể | TN-15 | TN-15 | UC-20 |
| OV-c2 | Cập nhật mức năng lượng | Hộp thoại | TN-14 | TN-14 | UC-15 |
| OV-c3 | Cập nhật kiểm đếm phụ kiện | Hộp thoại | TN-14 | TN-14 | UC-15 |
| TN-15 | Danh sách sự cố | Trang | tab, TN-17e | TN-16a, TN-17a | UC-16 |
| TN-16a | Ghi nhận sự cố | Trang | TN-15 | TN-17a | UC-16 |
| TN-16b | Ghi nhận · xe bị tạm giữ | Biến thể | TN-16a | TN-17a* | UC-16 |
| TN-17a | Xác minh sự cố | Trang | TN-15, TN-01, TN-13 | TN-17b | UC-16 |
| TN-17b | Chờ AI đề xuất | Biến thể | TN-17a | TN-17c (tự động) | UC-16 |
| TN-17c | Chờ quản lý duyệt | Biến thể | TN-17b, TN-14b | TN-17d (khi ROM duyệt) | UC-20 |
| TN-17d | Thực hiện phương án | Biến thể | Thông báo | TN-17e | UC-20 |
| TN-17e | Đã xử lý, đã báo khách | Biến thể | TN-17d | TN-15 | UC-20 |
| TN-18a | Lệnh bảo dưỡng được giao | Trang | TN-01 | TN-18b, TN-18e | UC-17 |
| TN-18b | Lệnh bảo dưỡng · mới lập | Biến thể | TN-18a | TN-18c, TN-18e | UC-17 |
| TN-18c | Lệnh bảo dưỡng · đang sửa | Biến thể | TN-18b | TN-18d, TN-18e | UC-17 |
| TN-18d | Đã đóng lệnh bảo dưỡng | Biến thể | TN-18c | TN-01 | UC-17 |
| TN-18e | Lệnh bảo dưỡng · garage | Biến thể | TN-18a/b/c | TN-18f* | UC-17 |
| TN-18f | Lệnh bảo dưỡng · nhận lại từ garage | Biến thể | TN-18e | Đóng lệnh | UC-17 |
| TN-19a | Kiểm tra trước giao xe | Trang | TN-04a, TN-07c | TN-06a | UC-12 |
| TN-19b | Kiểm tra trước giao xe · chưa đạt | Biến thể | TN-04a | TN-19c*, TN-07a* | UC-12 |
| TN-19c | Khách xác nhận hợp đồng tại quầy | Biến thể | TN-19b | TN-07a* | UC-12 |

### 6.5. Phân hệ Quản trị

| Khung | Tên | Loại | Vào từ | Đi tới | UC |
|---|---|---|---|---|---|
| QT-01 | Hộp thư quyết định | Trang | NB-00, thanh bên | QT-02a/b/c, QT-06a, QT-07a, QT-08a, QT-22a, QT-23a* | UC-19, UC-20, UC-22 |
| QT-02a | Xét duyệt đơn chờ duyệt | Biến thể của QT-01 | QT-01 | QT-01, OV-reject* | UC-19 |
| QT-02b | Mẫu xe hết xe trống | Biến thể | QT-01 | QT-01 | UC-19 |
| QT-02c | Nguồn Bonus-Malus | Biến thể | QT-01 | QT-01 | UC-19 |
| OV-reject | Từ chối đơn | Hộp thoại | QT-02 | QT-01 | UC-19 |
| QT-03a | Danh sách đơn thuê | Trang | Thanh bên | QT-14a, QT-15 | UC-30 |
| QT-03b | Danh sách đơn thuê · rỗng | Biến thể | QT-03a | QT-03a | UC-30 |
| QT-04 | Theo dõi bàn giao ca | Trang | Thanh bên | QT-05a, QT-13a | UC-23 |
| QT-05a | Xử lý chênh lệch bàn giao ca | Trang | QT-04, thông báo | QT-05b, QT-04 | UC-23 |
| QT-05b | Chênh lệch đã giải quyết | Biến thể | QT-05a | QT-04 | UC-23 |
| QT-06a | Xét duyệt đề xuất AI | Biến thể của QT-01 | QT-01, QT-12a | QT-06b, QT-06e | UC-20 |
| QT-06b | Điều chỉnh phương án | Ngăn kéo | QT-06a | QT-06a, QT-06e | UC-20 |
| QT-06c | Chỉ có mức nền | Biến thể | QT-01 | QT-06b | UC-20 |
| QT-06d | Người ghi nhận không tự duyệt | Biến thể | QT-01 | Chuyển quản lý khác | UC-20 |
| QT-06e | Đã phê duyệt | Biến thể | QT-06a, QT-06b | — | UC-20 |
| QT-07a | Giải quyết khiếu nại | Biến thể của QT-01 | QT-01, QT-12a | QT-07b | UC-20 |
| QT-07b | Khiếu nại đã giải quyết | Biến thể | QT-07a | QT-12a | UC-20 |
| QT-08a | Quyết định bảo dưỡng | Biến thể của QT-01 | QT-01 | QT-01 | UC-22 |
| QT-08b | Quyết định · chạm ngưỡng lệnh liên tiếp | Biến thể | QT-09a | QT-09a | UC-22 |
| QT-09a | Lệnh bảo dưỡng | Trang (tab Đội xe) | Thanh bên | QT-09b, QT-09c, QT-08b | UC-22, UC-24 |
| QT-09b | Hủy lệnh bảo dưỡng | Hộp thoại trên QT-09a | QT-09a | QT-09a | UC-22 |
| QT-09c | Lập lệnh bảo dưỡng định kỳ | Ngăn kéo trên QT-09a | QT-09a | QT-09a | UC-22 |
| QT-10a | Hồ sơ phương tiện | Trang (tab Đội xe) | Thanh bên | QT-10b, QT-10c | UC-25 |
| QT-10b | Chi tiết phương tiện | Trang | QT-10a | QT-10a | UC-25, UC-30 |
| QT-10c | Thêm phương tiện | Ngăn kéo trên QT-10a | QT-10a | QT-10a | UC-25 |
| QT-10d | Chi tiết phương tiện · ngưng khai thác | Biến thể | QT-10a | QT-10a | UC-25 |
| QT-10e | Sửa thông tin phương tiện | Ngăn kéo trên QT-10d | QT-10d | QT-10d | UC-25 |
| QT-11a | Lịch phân bổ, bảo dưỡng | Trang (tab Đội xe) | Thanh bên | QT-11b, QT-11c | UC-22 |
| QT-11b | Lịch phân bổ · điều chỉnh trực tiếp | Lớp phủ (popover) | QT-11a | QT-11a | UC-22 |
| QT-11c | Lịch phân bổ · thêm người vào ca | Lớp phủ (popover) | QT-11a | QT-11a | Phân công tương tự UC-24; `POST /shifts` (Mục 19.2, C-14) |
| QT-12a | Danh sách sự cố | Trang (tab Sự cố) | Thanh bên | QT-17a, QT-06a, QT-07a | UC-20, UC-24 |
| QT-12b | Danh sách sự cố · rỗng | Biến thể | QT-12a | QT-12a | UC-24 |
| QT-13a | Xử lý quá hạn ca | Trang | QT-04 | QT-13b | UC-23 |
| QT-13b | Đã chỉ định người tiếp nhận | Biến thể | QT-13a | QT-04 | UC-23 |
| QT-14a | Đổi xe · cùng mẫu | Trang | QT-03a, thông báo | — | UC-12 |
| QT-14b | Đổi xe · mẫu cùng loại | Biến thể | QT-14a | — | UC-12 |
| QT-14c | Hủy đơn | Biến thể | QT-14a | — | UC-12 |
| QT-15 | Chi tiết đơn thuê | Trang | QT-03a | QT-03a | UC-30 |
| QT-16a | Xử lý vi phạm giao thông | Trang (tab Sự cố) | Thanh bên | QT-16c | UC-21 |
| QT-16b | Vi phạm ngoài thời gian thuê | Biến thể | QT-16a | QT-16a | UC-21 |
| QT-16c | Đã thông báo khách hàng | Biến thể | QT-16a | — | UC-21 |
| QT-16d | Biển số không khớp phương tiện | Biến thể | QT-16a | QT-16a | UC-21 |
| QT-17a | Phân công công việc | Trang (tab Sự cố) | QT-12a | QT-17c | UC-24 |
| QT-17b | Phân công bị từ chối | Biến thể | QT-17a | — | UC-24 |
| QT-17c | Đã phân công | Biến thể | QT-17a | — | UC-24 |
| QT-18a | Báo cáo vận hành | Trang (tab Báo cáo) | Thanh bên | QT-19 | UC-26 |
| QT-18b | Báo cáo · không có dữ liệu | Biến thể | QT-18a | — | UC-26 |
| QT-19 | Đánh giá dịch vụ | Trang (tab Báo cáo) | QT-18a | QT-18a | UC-26 |
| QT-20a | Mẫu xe | Trang (tab Đội xe) | Thanh bên | QT-20b, QT-20c | UC-25 |
| QT-20b | Sửa mẫu xe | Ngăn kéo | QT-20a | QT-20a | UC-25 |
| QT-20c | Tạo mẫu xe | Ngăn kéo | QT-20a | QT-20a | UC-25 |
| QT-21a | Bảng giá, mức cọc | Trang (tab Đội xe) | Thanh bên | QT-21b, QT-21c | UC-25 |
| QT-21b | Đặt giá mới | Ngăn kéo | QT-21a | QT-21a | UC-25 |
| QT-21c | Lịch sử giá | Ngăn kéo | QT-21a | QT-21a | UC-25 |
| QT-21d | Đặt giá mới · ngày hiệu lực ở quá khứ | Biến thể | QT-21b | — | UC-25 |
| QT-22a | Xử lý công nợ quá hạn giữ cọc | Biến thể của QT-01 | QT-01 | QT-22b | UC-20 |
| QT-22b | Đã xóa nợ, chuyển thu ngoài hệ thống | Biến thể | QT-22a | QT-01 | UC-20 |
| QT-23a | Xác nhận biên bản nhận lại bị phản đối | Biến thể của QT-01 | QT-01* | QT-23b | UC-13, UC-14 |
| QT-23b | Đã xác nhận biên bản có phản đối | Biến thể | QT-23a | QT-01 | UC-13, UC-14 |

Page máy tính còn có `Trạng thái chung · Quản trị` (mẫu đang xử lý, thành công, dữ liệu vừa thay đổi, mất kết nối, danh sách rỗng) và `Ghi chú · giá trị cấu hình`. Điện thoại thêm `OV-menu`.

### 6.6. Phân hệ Quản trị chính sách

| Khung | Tên | Loại | Vào từ | Đi tới | UC |
|---|---|---|---|---|---|
| NB-00a–d | Đăng nhập nội bộ (như 6.2) | Trang, biến thể | URL nội bộ | GD-01a; NB-00c: GD-01a hoặc Phân hệ Quản trị | UC-02 |
| GD-01a | Tham số chính sách | Trang (tab 1) | NB-00, thanh bên | GD-01c, GD-02, GD-03a, GD-04 | UC-28 |
| GD-01b | Tham số · không hợp lệ | Biến thể | GD-01a | — | UC-28 |
| GD-01c | Tham số · đã lưu | Biến thể | GD-01a | — | UC-28 |
| GD-02 | Tham số chức năng AI | Trang (tab 2) | GD-01a | — | UC-28 |
| GD-03a | Văn bản điều khoản | Trang (tab 3) | GD-01a | GD-03b | UC-31 |
| GD-03b | Soạn phiên bản mới | Ngăn kéo | GD-03a | GD-03a (lưu nháp), GD-03c (phát hành) | UC-31 |
| GD-03c | Đã phát hành phiên bản mới | Biến thể | GD-03b | — | UC-31 |
| GD-03d | Phiên bản mới · ngày hiệu lực ở quá khứ | Biến thể | GD-03b | — | UC-31 |
| GD-04 | Lịch sử thay đổi chính sách | Trang | Nút "Lịch sử thay đổi" ở GD-01, GD-02, GD-03 | GD-01a ("Quay lại chính sách") | UC-28, UC-31 |
| GD-05a | Báo cáo vận hành (chỉ xem) | Trang (tab 1) | Thanh bên mục Báo cáo | GD-05b | UC-26 |
| GD-05b | Đánh giá dịch vụ (chỉ xem) | Trang (tab 2) | GD-05a | GD-05a | UC-26 |

Điện thoại thêm `OV-menu Quản trị chính sách` (mục Chính sách, tham số → GD-01a; Báo cáo → GD-05a).

### 6.7. Phân hệ Quản trị hệ thống

| Khung | Tên | Loại | Vào từ | Đi tới | UC |
|---|---|---|---|---|---|
| HT-01a | Tài khoản nội bộ | Trang (tab Nội bộ) | NB-00, thanh bên | HT-01c, HT-02a/b, HT-03a/b, HT-01b | UC-27 |
| HT-01b | Tài khoản khách hàng | Trang (tab Khách hàng) | HT-01a | HT-03 (Khóa, Hỗ trợ)* | UC-27 |
| HT-01c | Tạo tài khoản nội bộ | Ngăn kéo | HT-01a | HT-01a | UC-27 |
| HT-02a | Gán vai trò, chi nhánh | Ngăn kéo | HT-01a | HT-01a (HT-02c) | UC-27 |
| HT-02b | Gán vai trò bị từ chối | Biến thể | HT-02a | — | UC-27 |
| HT-02c | Đã lưu phân quyền | Biến thể (HT-01a + banner) | HT-02a | — | UC-27 |
| HT-03a | Khóa tài khoản | Hộp thoại | HT-01a | HT-03c | UC-27 |
| HT-03b | Hỗ trợ truy cập | Hộp thoại | HT-01a | HT-01a | UC-27 |
| HT-03c | Đã khóa tài khoản | Biến thể (HT-01a + banner) | HT-03a | — | UC-27 |
| HT-03d | Đã mở khóa tài khoản | Biến thể (HT-01a + banner) | Nút Mở khóa ở HT-01a, HT-01b | — | UC-27 |
| HT-04a | Danh sách chi nhánh | Trang | Thanh bên | HT-04b | UC-27 |
| HT-04b | Thêm chi nhánh | Ngăn kéo | HT-04a | HT-04a | UC-27 |
| HT-07a | Cổng thanh toán | Trang (tab Dịch vụ) | Thanh bên | HT-07b, HT-08, HT-09 | UC-27 |
| HT-07b | Cổng thanh toán · kiểm tra kết nối | Biến thể | HT-07a | — | UC-27 |
| HT-08 | Dịch vụ email | Trang (tab) | HT-07a | — | UC-27 |
| HT-09 | Nhà cung cấp LLM | Trang (tab) | HT-07a | — | UC-27 |
| HT-10 | Nhật ký thay đổi | Trang | Thanh bên | — | UC-27 |

Page máy tính có thêm `Trạng thái chung · Quản trị hệ thống`, `Ghi chú · giá trị cấu hình`. Điện thoại thêm `OV-menu`.

### 6.8. Chênh lệch giữa bản máy tính và bản điện thoại

`[FIGMA]` So sánh tên khung hai page của từng phân hệ:

- Khách hàng · Điện thoại có thêm khung `KH-09 Thẻ đơn theo trạng thái (tham chiếu)`: bảng tham chiếu thẻ đơn ở sáu trạng thái (chờ cọc, đã giữ cọc, đang thuê, quá hạn, chờ duyệt, đã kết thúc) với nút đúng theo trạng thái. Đây là tài liệu tham chiếu cho `OrderCard`, không phải một màn. Ngoài ra có `OV-menu-in`, `OV-menu-out`, `Trạng thái chung`.
- Tác nghiệp · Điện thoại có `Trạng thái chung`; bản máy tính không có.
- Các phân hệ nội bộ trên điện thoại có `OV-menu`.
- Ngoài các khung trên, tên khung trùng khớp giữa hai bản.
