# 01. Hệ thống thiết kế v2

Giá trị gốc nằm ở `tai-san/tokens-v2.css`. Sau giai đoạn 1, nguồn duy nhất là `frontend/packages/ui/src/styles.css`. Không viết mã màu ở nơi khác.

## Màu

| Nhóm | Token | Giá trị | Quy tắc |
|---|---|---|---|
| Khung | `--color-frame` | `#0B2239` | Header, thanh bên, hero, dải quy trình, footer, nửa minh họa của trang đăng nhập |
| | `--color-frame-2` | `#15324D` | Mục đang chọn trên khung |
| | `--color-on-frame-muted` | `#B9C7D3` | Chữ phụ trên khung |
| | `--color-frame-border` | `#6E8599` | Viền nút và ô chọn trên khung |
| Nhấn | `--color-accent` | `#16BEBA` | Teal của logo. Chỉ đặt trên khung navy |
| Hành động | `--color-primary` | `#0F5C4D` | Nút chính, liên kết, mục đang chọn trên nền sáng |
| Nội dung | `--color-bg`, `--color-surface` | `#F3F6F7`, `#FFFFFF` | |
| | `--color-border-strong` | `#7B8C99` | Viền ô nhập |
| Trạng thái | `--tone-*` | không đổi | Chỉ dùng cho trạng thái và cảnh báo |

Độ tương phản đã tính:

| Cặp | Tỷ lệ | Ngưỡng AA |
|---|---|---|
| Chữ chính trên nền | 14,90 | 4,5 |
| Chữ phụ trên nền | 5,89 | 4,5 |
| Trắng trên nút chính | 7,90 | 4,5 |
| Trắng trên khung | 16,13 | 4,5 |
| Chữ phụ trên khung | 9,35 | 4,5 |
| Teal trên khung | 7,00 | 4,5 |
| Viền ô nhập trên trắng | 3,47 | 3 |
| Viền nút trên khung | 4,21 | 3 |
| **Trắng trên teal** | **2,31** | **Không đạt, cấm dùng** |
| **Nút lục đậm trên khung** | **2,04** | **Không đạt, cấm dùng** |

Hai dòng cuối dẫn tới một quy tắc: trên khung navy, nút chính là nút trắng chữ navy, nút phụ là nút viền. Nút lục đậm chỉ nằm trên nền sáng.

## Chữ

- **Barlow Semi Condensed 600, 700** (`--font-display`): tiêu đề, giá, số liệu, biển số. Phông lấy cảm hứng từ biển số và biển báo đường ở California và có bộ dấu tiếng Việt ([Google Fonts](https://fonts.google.com/specimen/Barlow/about)). Gói `@fontsource/barlow-semi-condensed`, giấy phép OFL.
- **Be Vietnam Pro 400, 600** (`--font-family`): mọi chữ còn lại.

| Lớp | Cỡ và dòng | Dùng cho |
|---|---|---|
| `text-display` | 38 đến 64, dòng 1,14 | Chỉ hero trang chủ |
| `text-section` | 28 đến 36, dòng 1,22 | Tiêu đề khối của trang chủ |
| `text-h1` | 28/36 | Tiêu đề trang |
| `text-h2` | 20/28 | Tiêu đề khối trong trang |
| `text-title` | 15/22 | Tên mục, tên trường nhóm |
| nội dung | 14/22 trở lên | Khách hàng dùng 15/24 |
| `text-small` | 13/18 | Chú thích, thời gian |
| `text-num` | 32/40, chữ số đều | Giá, KPI, tham số |

Không đặt `overflow: hidden` sát dòng tiêu đề vì sẽ cắt dấu. Kiểm bằng chữ "Ấn định", "Đặt cọc", "Hỗ trợ". Trong tiêu đề hero, giữ "Thuê xe tự lái" trên một dòng bằng một `span` không ngắt dòng; văn bản không đổi.

## Bề mặt

Câu hỏi để quyết định: **thứ này có bấm được hoặc có nổi lên trên trang không?**

| Loại | Kiểu | Ví dụ |
|---|---|---|
| Bấm được | Thẻ, viền 1 px, bo 8, hover đổi màu viền | Thẻ mẫu xe, dòng việc |
| Nổi lên | Bo 10, `--shadow-float` | Khung tìm xe ở hero, popover, hộp thoại |
| Nhóm thông tin | Không thẻ. Tiêu đề, rồi danh sách hoặc bảng có đường kẻ | Thời gian, Thanh toán và cọc, Chính sách |
| Nội dung AI | Khung `ai`, giữ nhãn `AiLabel` | Tỷ lệ rủi ro, đề xuất xử lý, dự báo |

Lớp `.card` vẫn tồn tại vì nhiều màn đang dùng. Mỗi giai đoạn bỏ `.card` ở các khối thông tin của màn đang làm, không xóa lớp này trong một lần.

## Mô-típ

**Biển số** (`.plate`): chỉ bọc biển kiểm soát thật. Dùng ở Tác nghiệp, Quản trị, và ở chi tiết đơn của khách khi API đã trả `vehicle.plate`. Không đưa lên thẻ mẫu xe hay trang tìm xe, vì khách không được thấy xe cụ thể trước khi nhận (BR-S37). Không dùng cho mã đơn.

**Vạch kẻ đường** (`.lane`): hero, quy trình thuê, tiến trình đơn. Không dùng làm đường phân cách chung, không đặt ở màn nội bộ.

## Chuyển động

- Chỉ phản hồi thao tác: mở ngăn kéo, popover, hộp thoại, mở rộng dòng, hover.
- 110 đến 240 ms, `--ease`, chỉ đổi `transform` và `opacity`.
- Không hiệu ứng khi cuộn, không hiệu ứng khi tải trang.
- `prefers-reduced-motion` đã xử lý trong bản vá.

## Điều cấm

Gradient trang trí; kính mờ; quầng sáng; bóng dưới mọi thẻ; lưới ba thẻ biểu tượng giống nhau; nhãn chữ hoa giãn chữ phía trên tiêu đề; tô màu riêng một từ trong tiêu đề; mũi tên sau mọi liên kết; biểu tượng cảm xúc; nhãn thừa; em dash trang trí.

Không bịa nội dung: không số lượng khách, không đánh giá, không đối tác, không hotline. Hệ thống chưa có dữ liệu hotline nên không hiện số nào.

Chuỗi đang có dấu chấm giữa (ví dụ "Kênh · Ngày") giữ nguyên nếu test đang đọc chuỗi đó. Nội dung mới thì dùng dấu phẩy hoặc xuống dòng.

## Ảnh

| Tệp | Dùng ở | Nguồn, giấy phép |
|---|---|---|
| `hyundai-accent-tach-nen.webp` | Hero, lớp sau | RL GNZLZ, CC BY-SA 2.0 |
| `honda-vision-tach-nen.webp` | Hero, lớp trước | Millermaster, CC0 |
| `vinfast-vf-5-tach-nen.webp` | Trang đăng nhập khách | Bún bòa, CC0 |

Ảnh tách nền là bản phái sinh, nên vẫn phải ghi tác giả và giữ cùng giấy phép. Thêm ba dòng vào `assets/models/CREDITS.md`; ghi công ảnh xe hiện ở trang chi tiết mẫu xe. Ảnh VF 5 đang dùng là bản trong `frontend/apps/customer/src/assets/hero/`. Ảnh hero là phần tử lớn nhất khi tải trang: đặt `width`, `height`, `fetchPriority="high"`, không `loading="lazy"`. Ảnh minh họa dùng `alt=""`.
