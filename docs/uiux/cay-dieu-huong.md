# Mục 4.1. Cây điều hướng tổng thể (VehicleOps)

Tách từ CLAUDE.md để giảm kích thước. Chỗ nào CLAUDE.md ghi "Mục 4.1" thì xem tệp này.

`[REPORT]` Mục Thiết kế sitemap; `[FIGMA]` sidebar, tab bar và thanh điều hướng của từng page. Mỗi nút lá là một mã trang (route); dấu `(hộp thoại)` là lớp phủ trên trang cha.

```
VehicleOps
├── Phân hệ Khách hàng (website, thanh điều hướng 4 mục)
│   ├── KH-00 Trang chủ giới thiệu dịch vụ (landing, một trang nhiều khối)
│   │   ├── KH-01 Đăng ký tài khoản
│   │   ├── KH-02 Đăng nhập
│   │   │   └── KH-20 Khôi phục mật khẩu (gửi liên kết; đặt mật khẩu mới từ email)
│   ├── Tìm xe (mục 1)
│   │   └── KH-04 Tìm xe, xem gợi ý
│   │       └── KH-05 Chi tiết mẫu xe
│   │           └── KH-06 Xác nhận đặt xe
│   │               └── KH-07 Kết quả đặt xe (đang xử lý / đã xác nhận / chờ cơ sở xác nhận / mẫu xe vừa hết xe)
│   │                   └── KH-08 Hợp đồng, đặt cọc (VNPay)
│   ├── Đơn của tôi (mục 2)
│   │   └── KH-09 Đơn của tôi
│   │       ├── KH-11 Hủy đơn (hộp thoại)
│   │       ├── KH-12 Gia hạn đơn
│   │       ├── KH-08 Hợp đồng, đặt cọc (khi còn hạn giữ chỗ)
│   │       ├── KH-16 Gửi sự cố
│   │       └── KH-10 Chi tiết đơn thuê
│   │           ├── KH-13 Kết quả sự cố, khiếu nại
│   │           └── KH-15 Đánh giá dịch vụ
│   ├── Thông báo (mục 3)
│   │   └── KH-14 Thông báo
│   └── Tài khoản (mục 4)
│       └── KH-17 Hồ sơ tài khoản
│           ├── KH-18 Chỉnh sửa thông tin
│           ├── KH-19 Đổi mật khẩu
│           └── KH-03 Sự đồng ý dữ liệu cá nhân
│
├── NB-00 Đăng nhập nội bộ (dùng chung bốn phân hệ nội bộ; chọn phân hệ khi kiêm nhiệm)
│
├── Phân hệ Tác nghiệp (PWA; thanh bên trên máy tính, tab đáy trên điện thoại)
│   ├── Việc hôm nay (tab 1, trang chủ sau đăng nhập là Ca của tôi)
│   │   └── TN-01 Việc hôm nay
│   │       ├── TN-04 Chi tiết đơn thuê
│   │       │   ├── TN-05 Gia hạn đơn hộ
│   │       │   ├── TN-11 Dòng thời gian đơn
│   │       │   ├── TN-19 Kiểm tra trước giao xe
│   │       │   │   └── TN-06 Giao xe: giấy tờ
│   │       │   │       ├── TN-07 Thu tiền tại quầy
│   │       │   │       └── TN-12 Biên bản kiểm tra (bàn giao)
│   │       │   │           └── TN-03 Khách xác nhận biên bản
│   │       │   └── TN-08 Nhận lại xe, quyết toán cọc
│   │       │       ├── TN-12 Biên bản kiểm tra (nhận lại)
│   │       │       ├── TN-03 Khách xác nhận biên bản nhận lại
│   │       │       ├── TN-13 Kết quả đối chiếu
│   │       │       └── TN-07 Thu tiền (công nợ)
│   │       ├── TN-14 Kiểm tra sẵn sàng C1–C6
│   │       └── TN-18 Lệnh bảo dưỡng
│   ├── Tạo đơn (tab 2)
│   │   └── TN-02 Tạo đơn hộ (3 bước)
│   ├── Ca của tôi (tab 3)
│   │   └── TN-00 Ca của tôi
│   │       ├── TN-10 Tiếp nhận ca
│   │       └── TN-09 Bàn giao ca
│   └── Sự cố (tab 4)
│       └── TN-15 Danh sách sự cố
│           ├── TN-16 Ghi nhận sự cố
│           └── TN-17 Xác minh, xử lý sự cố
│
├── Phân hệ Quản trị (ROM; thanh bên 6 mục, bộ chọn chi nhánh)
│   ├── Hộp thư quyết định (mục 1, trang chủ)
│   │   └── QT-01 Hộp thư quyết định (danh sách + khung chi tiết)
│   │       ├── QT-02 Xét duyệt đơn chờ duyệt
│   │       ├── QT-06 Xét duyệt đề xuất AI (RP-01)
│   │       ├── QT-07 Giải quyết khiếu nại
│   │       ├── QT-08 Quyết định bảo dưỡng
│   │       ├── QT-23 Biên bản nhận lại bị phản đối
│   │       └── QT-22 Công nợ quá hạn giữ cọc
│   ├── Đơn thuê (mục 2)
│   │   └── QT-03 Danh sách đơn thuê
│   │       ├── QT-14 Đổi xe hoặc hủy đơn
│   │       └── QT-15 Chi tiết đơn thuê
│   ├── Ca làm việc (mục 3)
│   │   └── QT-04 Theo dõi bàn giao ca
│   │       ├── QT-05 Xử lý chênh lệch bàn giao ca
│   │       └── QT-13 Xử lý quá hạn ca
│   ├── Đội xe (mục 4, có tab)
│   │   ├── QT-10 Phương tiện (tab)  → chi tiết, thêm
│   │   ├── QT-20 Mẫu xe (tab)
│   │   ├── QT-21 Bảng giá, mức cọc (tab)
│   │   ├── QT-09 Lệnh bảo dưỡng (tab)
│   │   └── QT-11 Lịch phân bổ, bảo dưỡng (tab)
│   ├── Sự cố (mục 5, có tab)
│   │   ├── QT-12 Danh sách sự cố (tab)
│   │   ├── QT-16 Vi phạm giao thông (tab)
│   │   └── QT-17 Phân công (tab)
│   └── Báo cáo (mục 6, có tab)
│       ├── QT-18 Vận hành (tab)
│       └── QT-19 Đánh giá dịch vụ (tab)
│
├── Phân hệ Quản trị chính sách (Giám đốc; thanh bên 2 mục)
│   ├── Chính sách, tham số (mục 1, trang chủ; có tab)
│   │   ├── GD-01 Tham số chính sách (tab)
│   │   ├── GD-02 Tham số AI (tab)
│   │   ├── GD-03 Văn bản điều khoản (tab)
│   │   └── GD-04 Lịch sử thay đổi chính sách (nút "Lịch sử thay đổi")
│   └── Báo cáo (mục 2)
│       └── GD-05 Báo cáo, chỉ xem (tab Vận hành: GD-05a; tab Đánh giá dịch vụ: GD-05b)
│
└── Phân hệ Quản trị hệ thống (IT Admin; thanh bên 4 mục)
    ├── Tài khoản (mục 1, trang chủ; tab Nội bộ / Khách hàng)
    │   └── HT-01 Danh sách tài khoản
    │       ├── HT-01c Tạo tài khoản nội bộ (ngăn kéo)
    │       ├── HT-02 Gán vai trò, chi nhánh (ngăn kéo)
    │       └── HT-03 Khóa, mở khóa, hỗ trợ truy cập (hộp thoại)
    ├── Chi nhánh (mục 2)
    │   └── HT-04 Danh sách chi nhánh (+ ngăn kéo thêm, sửa)
    ├── Dịch vụ bên ngoài (mục 3, có tab)
    │   ├── HT-07 Cổng thanh toán
    │   ├── HT-08 Dịch vụ email
    │   └── HT-09 Nhà cung cấp LLM
    └── Nhật ký (mục 4)
        └── HT-10 Nhật ký thay đổi
```
