# 03. Prompt cho Claude Code

Cách dùng:

1. Mở Claude Code ở thư mục gốc của kho.
2. Mỗi giai đoạn mở một phiên mới. Dán **Phần chung**, rồi dán đúng **một** giai đoạn.
3. Xem ảnh agent chụp, chấp nhận rồi tự commit, sau đó mới sang giai đoạn kế tiếp.

Không dán cả sáu giai đoạn cùng lúc. Làm gộp thì agent dễ bỏ sót màn, và khi test hỏng khó biết do đâu.

## Phần chung (dán ở đầu mọi phiên)

```text
Bạn nâng cấp phần nhìn của front-end VehicleOps. Chức năng phải giữ nguyên tuyệt đối.

ĐỌC TRƯỚC, theo thứ tự:
1. AGENTS.md
2. docs/uiux/nang-cap-v2/README.md
3. docs/uiux/nang-cap-v2/01-he-thong-thiet-ke.md
4. Phần của giai đoạn này trong docs/uiux/nang-cap-v2/02-dac-ta-man.md
5. docs/uiux/nang-cap-v2/04-nghiem-thu.md
Mở xem ảnh của giai đoạn này trong docs/uiux/nang-cap-v2/anh/mau/ và đọc mau/index.html, mau/mau.css.

THỨ TỰ ƯU TIÊN KHI TÀI LIỆU KHÁC NHAU
Màu, chữ, khoảng cách, bố cục: theo nang-cap-v2, không theo Figma hay Mục 9 của CLAUDE.md.
Nội dung, trường dữ liệu, trạng thái, nhãn, luồng, quyền: theo mã hiện có và CLAUDE.md.
mau/ là mẫu để nhìn, không phải mã để chép: dùng component và token sẵn có của kho.

KHÔNG ĐƯỢC ĐỔI
- Route, lời gọi API, thân yêu cầu, khóa cache, điều kiện bật tắt nút, xử lý lỗi, hàng đợi ngoại tuyến.
- Văn bản nút, nhãn trường, heading, aria-label, tên vùng đang có.
- Các lớp CSS mà test đọc (danh sách ở 04-nghiem-thu.md).
- backend/, demo-api/, packages/offline, packages/api-client, packages/domain.
- Tệp test. Test hỏng nghĩa là giao diện sai: sửa giao diện. Nếu thấy buộc phải sửa test thì dừng và hỏi.

CHỈ ĐƯỢC
- Sửa CSS, cấu trúc JSX phần trình bày, thêm component trình bày trong packages/ui.
- Dùng token trong packages/ui/src/styles.css. Thiếu token thì thêm vào đó, không viết mã màu ở nơi khác.
- Không thêm thư viện.

CHẤT LƯỢNG
- Chỉ thứ bấm được mới là thẻ. Nhóm thông tin dùng tiêu đề và đường kẻ.
- Không có các mục trong "Điều cấm" của 01-he-thong-thiet-ke.md.
- Không bịa số liệu, đánh giá, hotline, đối tác. Dữ liệu nào API không trả thì không hiện.
- Kiểm ở 1440, 1024 và 375 px. Kiểm với dữ liệu nhiều, ít và rỗng.

CÁCH LÀM
1. Chạy git status. Nếu còn thay đổi chưa commit thì báo và dừng.
2. Với từng màn: đọc mã màn đó và tìm trong test các chuỗi, lớp liên quan trước khi sửa.
3. Viết kế hoạch ngắn: tệp sẽ sửa, bố cục ở 1440 và 375, chỗ có thể làm hỏng test. Chờ tôi duyệt.
4. Làm từng màn. Xong một màn thì chụp ảnh, tự mở ảnh ra xem, so với mẫu và sửa chỗ lệch trước khi sang màn sau.
5. Cuối giai đoạn chạy đủ lệnh ở 04-nghiem-thu.md.
6. Báo cáo: tệp đã đổi, kết quả từng lệnh, đường dẫn ảnh, chỗ chưa giống mẫu và lý do. Không nói đã đạt khi chưa chạy.
Không commit. Giữ nguyên kiểu xuống dòng của từng tệp.
```

## Giai đoạn 0. Mốc so sánh (tự làm, không cần agent)

Commit hoặc cất mọi thay đổi đang dở trước, kể cả thư mục tài liệu này.

```powershell
git status
git switch -c ui-v2
.\chay-demo.ps1 -NoBrowser
cd frontend
pnpm test
pnpm e2e
node ../docs/uiux/nang-cap-v2/chup-man-hinh.mjs truoc
Copy-Item -Recurse test-results/anh-truoc ../../anh-truoc
```

Dòng cuối chép ảnh ra ngoài kho, vì Playwright xóa `test-results` mỗi lần chạy e2e.

## Giai đoạn 1. Nền tảng

```text
GIAI ĐOẠN 1: NỀN TẢNG.

1. Áp bản vá đã kiểm: git apply --check docs/uiux/nang-cap-v2/tai-san/nen-tang-v2.patch, sạch thì git apply.
   Nếu không áp được, đọc bản vá và làm tay đúng các thay đổi đó.
2. Trong frontend chạy pnpm install.
3. Kiểm CLAUDE.md đã có Mục 9.0. Không sửa CLAUDE.md.
4. Rà các khối bản vá chưa phủ: menu trượt, hộp thoại, ngăn kéo, popover, banner, trạng thái rỗng, trang 403 và 404.
   Popover, hộp thoại dùng --radius-overlay và --shadow-float.
5. Trạng thái nút tắt: nền --color-surface-2, chữ --color-muted.
Chưa đổi bố cục của màn nào.
```

## Giai đoạn 2. Khách, trước đăng nhập

```text
GIAI ĐOẠN 2: trang chủ, footer, đăng nhập khách, đăng ký, quên và đặt lại mật khẩu, đăng nhập nội bộ, tìm xe, chi tiết xe.
Ảnh mẫu: trang-chu.jpg, trang-chu-dien-thoai.jpg, dang-nhap.jpg.

- Chép ba ảnh *-tach-nen.webp vào apps/customer/src/assets/hero/ và ghi vào assets/models/CREDITS.md.
- Làm theo thứ tự: trang chủ, footer, AuthSplit và các trang dùng nó, tìm xe, chi tiết xe.
- Trang chủ là màn quan trọng nhất. Làm xong trang chủ ở cả 1440 và 375 px thì dừng, cho tôi xem ảnh, tôi duyệt rồi mới làm tiếp.
- Ảnh hero có width, height, fetchPriority="high", không lazy, và không làm trang tràn ngang ở 375 px.
- Giá ở thẻ xe và số ở khối Chính sách phải lấy từ API như hiện nay.
```

## Giai đoạn 3. Khách, sau đăng nhập

```text
GIAI ĐOẠN 3: đặt xe, kết quả đặt xe, hợp đồng và đặt cọc, đơn của tôi, chi tiết đơn, gia hạn, sự cố, đánh giá, biên bản, thông báo, tài khoản.

- Chưa có ảnh mẫu. Áp cùng ngôn ngữ với trang chủ và đặc tả chữ trong 02-dac-ta-man.md.
- Tiến trình đơn suy ra từ trạng thái đúng theo bảng trong đặc tả, viết thành một hàm thuần và có test đơn vị cho đủ mười trạng thái.
- Kiểm tài khoản kh1 và kh2, và các kịch bản của demo-api để có đơn ở nhiều trạng thái (xem demo-api/README.md).
- Tiền thuê và tiền cọc luôn tách riêng.
```

## Giai đoạn 4. Tác nghiệp

```text
GIAI ĐOẠN 4: toàn bộ apps/ops. Ảnh mẫu: viec-hom-nay.jpg.

- Làm bản 375 px trước, rồi 1024, rồi 1440.
- Không sửa packages/offline, src/offline.ts, src/pwa.ts, khung chữ ký, hàng đợi.
- Không đổi thứ tự các nhóm việc.
- Dựng dữ liệu bằng kịch bản của demo-api để danh sách việc không rỗng khi chụp ảnh.
- Ngoài bộ kiểm tra chung, chạy pnpm e2e:pwa.
- Vùng chạm từ 44 px. Nút chính ở điện thoại vẫn nằm trong thanh đáy.
```

## Giai đoạn 5. Quản trị, Chính sách, Hệ thống

```text
GIAI ĐOẠN 5: apps/admin, apps/policy, apps/system, packages/reports, DataTable. Ảnh mẫu: hop-thu.jpg, lich-phan-bo.jpg, bao-cao.jpg.

Chia ba lượt, mỗi lượt dừng cho tôi xem ảnh:
a) DataTable, FilterBar, Tabs và các màn bảng ở cả ba ứng dụng.
b) Hộp thư quyết định và mọi khung chi tiết; lịch phân bổ.
c) Báo cáo; tham số, điều khoản, dịch vụ ngoài, nhật ký.

- Giữ các lớp kpi-card--good, kpi-card--attention, a.inbox__row và cấu trúc table, tr, td[data-label].
- Nội dung AI luôn trong khung ai và có AiLabel.
- Hộp thư: duyệt xong một mục phải còn thấy kết quả và nút "Tiếp tục" như hiện nay, không tự nhảy sang mục khác.
```

## Giai đoạn 6. Rà soát

```text
GIAI ĐOẠN 6: RÀ SOÁT. Không thêm tính năng hay thiết kế mới.

1. Chụp lại toàn bộ bằng chup-man-hinh.mjs, mở từng ảnh ở cả 1440 và 375 px.
2. Với mỗi ảnh ghi một dòng: đạt, hoặc lệch ở đâu. Tìm: vùng trống không có lý do, thẻ thừa, tiêu đề sai cỡ, nút chính không rõ,
   chữ bị cắt dấu, nhãn vỡ dòng, màu viết cứng, cách làm khác nhau cho cùng một loại khối.
3. Sửa các chỗ lệch, rồi chạy đủ bộ kiểm tra.
4. Tìm mã màu ngoài packages/ui/src/styles.css và CSS không còn nơi dùng; xóa nếu chắc chắn không dùng.
5. Soạn phần cập nhật cho báo cáo theo mục "Việc cần làm trong báo cáo" của README, để ở docs/uiux/nang-cap-v2/05-cap-nhat-bao-cao.md.
```

## Khi kết quả chưa đẹp

Đừng chỉ nói "làm đẹp hơn". Gửi ảnh chụp và chỉ một chỗ:

```text
Ảnh đính kèm là /don ở 1440 px. Vùng bên phải từ giữa màn trở đi trống vì danh sách chỉ rộng 620 px.
So với đặc tả "Đơn của tôi" thì sai ở đâu? Sửa đúng chỗ đó, chụp lại và so với ảnh cũ. Không đổi phần khác.
```
