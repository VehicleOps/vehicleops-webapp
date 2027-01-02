# Nhật ký triển khai front-end VehicleOps

> Ghi theo thứ tự thời gian, để truy vết. Số liệu test và ghi chú "chưa làm" ở mỗi mục là tại thời điểm đó; tình trạng hiện tại xem `README.md` ở thư mục gốc.

Cập nhật: 06/12/2026, sau Phase 1 (phần ứng dụng Khách hàng). Trạng thái dùng: Not Started, In Progress, Blocked, Implemented, Tested, Completed.

"Tested" trong tài liệu này nghĩa là có test tự động chạy qua (Testing Library, `fetch` được giả lập theo hợp đồng của `demo-api`). Chưa có màn nào được mở trong trình duyệt để xem, và chưa màn nào được đối chiếu với khung Figma, nên chưa có màn nào ở trạng thái Completed.

## Phase

| Phase | Nội dung | Trạng thái |
|---|---|---|
| 0 | Nền tảng: monorepo, token, component nền, API client, lỗi, trang 403 và 404, test, build | Tested |
| 1 | Khách hàng (KH-00 đến KH-20) | Tested, còn thiếu: nội dung văn bản điều khoản và hợp đồng, KH-08j riêng, menu điện thoại; KH-10e, Hỏi đáp, lọc giá, nén ảnh, SSE đã làm ở Phase 6 |
| 2 | Đăng nhập nội bộ và Tác nghiệp (NB-00, TN-00 đến TN-19), PWA, offline | Tested; PWA và ngoại tuyến chưa thử trên trình duyệt hay iOS thật |
| 3 | Quản trị (QT-01 đến QT-23) | Tested |
| 4 | Quản trị chính sách (GD-01 đến GD-05) | Tested |
| 5 | Quản trị hệ thống (HT-01 đến HT-10) | Tested |
| 6 | Tích hợp và rà soát chất lượng | Tested: E2E 109 ca và PWA 4 ca qua; còn các giới hạn ghi ở "Phase 6, bước 4" (mở lại offline, iOS, trình đọc màn hình) |

## Phase 1: màn Khách hàng (`apps/customer`)

Cột Test: các tệp `src/screens/*.test.tsx` và `src/App.test.tsx`. Cột API là endpoint đã gọi (theo `demo-api/README.md` và CLAUDE.md Mục 12).

| Screen | Route | Biến thể đã làm | API | Status |
|---|---|---|---|---|
| KH-00 Trang chủ | `/` | a (tìm nhanh, loại xe, quy trình, chính sách, chi nhánh) | `/vehicle-models`, `/branches`, `/policy-parameters` | Implemented (chưa có test riêng); thiếu b, c, Hỏi đáp |
| KH-01 Đăng ký | `/dang-ky` | a, b, c, d, e | `/terms-versions`, `/auth/register` | Tested |
| KH-02 Đăng nhập | `/dang-nhap` | a, b, c (khóa tạm có thời điểm mở lại, khóa do cơ sở), 429 có đếm ngược; d là banner ở khung trang | `/auth/login`, `/auth/refresh`, `/me`, `/me/consents` | Tested |
| KH-03 Sự đồng ý dữ liệu | `/tai-khoan/dong-y` | a, b, c, d | `/me/consents`, `/me/consents/{purpose}/withdraw` | Implemented (chưa có test riêng) |
| KH-04 Tìm xe | `/tim-xe` | có kết quả, b (rỗng, gợi ý chi nhánh khác), lỗi, đang tải | `/availability`, `/branches` | Tested |
| KH-05 Chi tiết mẫu xe | `/mau-xe/:id` | bình thường, hết xe trong khung giờ | `/vehicle-models/{id}`, `/availability`, `/policy-parameters` | Implemented (chưa có test riêng) |
| KH-06 Xác nhận đặt xe | `/dat-xe` | mặc định, b (giá đổi), đang gửi, lỗi | `/rental-orders/quote`, `/rental-orders` | Tested |
| KH-07 Kết quả đặt xe | `/dat-xe/ket-qua/:requestId` | a, b, c, d, quá thời gian chờ | `/reservation-requests/{id}` | Tested |
| KH-08 Hợp đồng, đặt cọc | `/don/:id/hop-dong` | a, b, c, d, e, f, g, h | `/rental-orders/{id}`, `/contract`, `/contract/accept`, `/payments` | Tested (không gồm c vì chuyển trang ngoài) |
| KH-09 Đơn của tôi | `/don` | a, b, c, d | `/rental-orders` | Tested |
| KH-10 Chi tiết đơn | `/don/:id` | a, b, c, d, thanh toán công nợ (KH-08i) | `/rental-orders/{id}`, `/timeline`, `/incidents`, `/payments` | Implemented (hủy đã có test; công nợ chưa) |
| KH-11 Hủy đơn | hộp thoại; `/don/:id/da-huy` | unpaid, held, blocked, d, e | `/cancellation-quote`, `/cancel` | Tested |
| KH-12 Gia hạn | `/don/:id/gia-han` | a, b, c, d, e, f | `/rental-orders/quote`, `/extend`, `/reservation-requests/{id}` | Tested |
| KH-13 Kết quả sự cố, khiếu nại | `/su-co/:id` | a, b, c, d, e, f, g | `/incidents/{id}`, `/accept`, `/disputes`, `/uploads` | Tested |
| KH-14 Thông báo | `/thong-bao` | danh sách, Chưa đọc, đọc tất cả, rỗng; số chưa đọc ở thanh điều hướng | `/notifications`, `/read`, `/unread`, `/read-all` | Tested |
| KH-15 Đánh giá | `/don/:id/danh-gia` | a, b, c | `/rental-orders/{id}/reviews` | Tested |
| KH-16 Gửi sự cố | `/don/:id/su-co/moi` | a, b, c | `/uploads`, `/incidents` | Tested (chưa test tải ảnh) |
| KH-17 Hồ sơ tài khoản | `/tai-khoan` | mặc định | `/me`, `/auth/logout` | Implemented (đăng nhập có test, màn chưa) |
| KH-18 Chỉnh sửa thông tin | `/tai-khoan/sua` | a, b, c, d | `PATCH /me` (If-Match) | Implemented (chưa có test riêng) |
| KH-19 Đổi mật khẩu | `/tai-khoan/mat-khau` | a, b, c, d | `/me/password` | Implemented (chưa có test riêng) |
| KH-20 Khôi phục mật khẩu | `/quen-mat-khau`, `/dat-lai-mat-khau/:token` | a, b, c, d, e | `/auth/password-reset`, `/confirm` | Implemented (chưa có test riêng) |
| Trạng thái chung 403, 404 | `/403`, `*` | | | Tested |

### Chưa làm trong Phase 1

1. **KH-00b, KH-00c và khối "Gợi ý cho bạn".** `GET /availability` chỉ trả `suggestions` khi có `vehicleModelId` và đủ chi nhánh, thời gian; chưa có hợp đồng để lấy gợi ý cho trang chủ. Banner "đơn đang có" của KH-00b chưa làm.
2. **Khối Hỏi đáp của KH-00.** Nội dung không có trong đặc tả hay API; không tự soạn.
3. **KH-10e Biên bản bàn giao (chỉ xem).** Chưa xác nhận khách có đọc được `GET /inspections/{id}` hay không; chưa làm.
4. **KH-08j.** Thông báo đơn tự hủy mở trang chi tiết đơn (đã hủy) thay vì biến thể riêng.
5. **KH-04 khoảng giá.** US-01 nêu bộ lọc khoảng giá nhưng `GET /availability` không có tham số giá.
6. **Văn bản điều khoản và hợp đồng.** API chỉ trả số phiên bản và tiêu đề các phần của hợp đồng, không trả nội dung nên KH-01 không có liên kết mở văn bản và KH-08 chỉ liệt kê tiêu đề.
7. **Nén ảnh trước khi tải (Mục 11.9)** và **Server-Sent Events (Mục 11.7).** Cả hai là `[PROPOSED]`. Số chưa đọc ở thanh điều hướng chỉ cập nhật khi tải lại dữ liệu.
8. **Biến thể điện thoại.** Có CSS đáp ứng ở 768 px, nhưng menu điện thoại là danh sách thả xuống toàn chiều rộng, không phải menu trượt 300 px; `BottomActionBar` chỉ xấp xỉ khung Figma.

## Package

| Package | Nội dung đã có | Test |
|---|---|---|
| `domain` | Nhãn và nhóm màu trạng thái FSM (Mục 9.6), mức nghiêm trọng và ưu tiên, định dạng tiền và thời gian (Mục 11.8), ánh xạ mã lỗi và lỗi theo trường (Mục 13.1), vai trò, nhãn loại xe, nhiên liệu, hộp số, loại sự cố | 15 ca |
| `api-client` | Bearer, refresh một lần dùng chung, `If-Match`, `Idempotency-Key`, phản hồi 202, Problem Details, lỗi mạng | 10 ca đơn vị, 4 ca với demo-api |
| `ui` | Token (Mục 9.1 đến 9.3), `Button`, `StatusBadge`, `Banner`, `EmptyState`, `SkeletonList`, `Field` (`TextInput`, `PasswordInput`, `Select`, `TextArea`, `Checkbox`), `FormCard`, `BottomActionBar`, `ConfirmDialog`, `PhotoPicker`, trang 403 và 404 | 6 ca (component nền), phần còn lại được test qua các màn |
| `config` | Thiết lập test dùng chung | Không áp dụng |
| `internal-auth` | Chưa tạo | Tạo cùng NB-00 ở Phase 2 |
| `offline` | Chưa tạo | Tạo cùng TN-12 ở Phase 2 |

Các thành phần dùng cho nhiều màn ở Phase 1 nằm trong `apps/customer/src` (`session`, `api`, `queries.ts`, `lib.ts`, `photos.ts`). Khi Phase 2 cần phiên và hook thăm dò tương tự thì tách chung, không sao chép.

## Thư viện đã thêm ở Phase 1

- `@tanstack/react-query` (Mục 14.3): cache, thăm dò theo `Retry-After`, làm mới sau lệnh ghi.
- `lucide-react` cho `apps/customer` (đã có ở `ui`).
- Biểu mẫu dùng trạng thái cục bộ và kiểm tra thủ công thay vì React Hook Form và Zod, vì các biểu mẫu nhỏ và quy tắc kiểm tra đang nằm ở một nơi. Chưa cài hai thư viện đó.

## Kết quả kiểm tra

Chạy ngày 06/12/2026 trên Node 24.11.1, pnpm 10.24.0:

- `pnpm typecheck`: qua.
- `pnpm lint`: qua, 0 cảnh báo.
- `pnpm test`: 74 ca qua, 4 ca của demo-api bị bỏ qua khi không đặt `DEMO_API_URL`.
- `pnpm build`: cả năm ứng dụng build thành công.
- Chạy tay bằng curl qua proxy của Vite (`localhost:5171/api/v1`) với `demo-api` thật: `POST /auth/login` trả token và đặt cookie `refresh_token` (httpOnly, `Path=/api/v1/auth`), `POST /auth/refresh` với cookie đó trả token mới. Đây là kiểm tra phía HTTP, không phải kiểm tra giao diện.
- **Chưa mở trình duyệt** nên chưa thấy được bố cục, màu, đáp ứng điện thoại, hay luồng chuyển sang trang VNPay giả lập. Các test dùng `fetch` giả lập, không chạy ứng dụng với `demo-api` từ đầu đến cuối.
- Test tích hợp `api-client` với demo-api (41 ca) chưa chạy lại sau khi mock đổi.

## Vấn đề cần xác nhận

1. **Chưa đối chiếu Figma.** Token màu, chữ, khoảng cách lấy từ CLAUDE.md Mục 9; bố cục từng màn theo đặc tả chữ. Cần so với page Design system và các khung KH trước khi đóng Phase 1.
2. **Mã loại xe.** Mock dùng `O_TO_5_CHO`, `O_TO_DIEN` và thiếu mã xe máy; nhãn tiếng Việt trong `packages/domain/src/vehicle.ts` suy ra từ phạm vi sản phẩm. Cần danh sách mã chính thức.
3. **Tập loại sự cố khách được chọn** (`DAMAGE`, `ACCIDENT`, `BREAKDOWN`, `VEHICLE_LOST`, `OTHER`) lấy từ mock, UC-16 chưa liệt kê. Số ảnh tối đa mỗi sự cố (đang đặt 6) chưa có quy định.
4. **Điểm khác của mock so với đặc tả** cần nhóm chốt trước khi có back-end thật: lỗi theo trường chỉ có `code`, không có `message`; `vehicle` của đơn là `{ plate, modelName }`; `GET /payments/{id}` trả `id` còn `POST /payments` trả `paymentId`.
5. **Không có báo cáo LaTeX và phụ lục API trong thư mục.** Hợp đồng API đối chiếu với CLAUDE.md Mục 12 và `demo-api`.
6. **Thư mục không phải kho git**, nên không có lịch sử thay đổi để đối chiếu.
7. **Phiên bản công cụ.** TypeScript 5.9 và ESLint 9 (chưa chắc `typescript-eslint` hỗ trợ TypeScript 7). `esbuild` bị pnpm chặn chạy script cài đặt; build vẫn chạy bình thường.
8. **Font Be Vietnam Pro** lấy từ gói `@fontsource`, đóng gói cùng ứng dụng.
9. **Đã xử lý so với Phase 0:** `demo-api` nay có `/auth/*`, `/me`, `/availability`, `/vehicle-models`, `/branches`, `/price-lists`, `/uploads`, `/payments` (CLAUDE.md Mục 19.8, 19.9), nên hai điểm chặn của Phase 0 không còn.

## Cập nhật sau quyết định 19.10 và đối chiếu Figma (06/12/2026)

- Đã áp dụng: mã loại xe (`XE_MAY`, `XE_MAY_DIEN`, `O_TO`, `O_TO_DIEN`), tối đa 6 ảnh (`MAX_PHOTOS`), `POST /payments` trả `id`, thông báo lỗi `TOO_MANY`.
- Đã mở trình duyệt (Chrome headless) và so KH-02, KH-04 với Figma; token khớp biến Figma. Đã sửa `FormCard` (không viền, rộng 720, nút đầy chiều rộng) và tiêu đề KH-04. Lệch nằm ở Figma/đặc tả ghi tại Mục 19.11 (`docs/uiux/lich-su-thong-nhat.md`).
- Chưa đối chiếu bằng ảnh: các khung KH còn lại (KH-05, 06, 08, 09, 10, 12, 13, 14, 16, 17); cần đăng nhập trong trình duyệt.
- Kiểm tra: typecheck đạt, 74 test đạt (4 ca tích hợp bỏ qua khi không đặt `DEMO_API_URL`).
- Còn thiếu của Phase 1: KH-00b/c và khối gợi ý AI, hỏi đáp, KH-10e, KH-08j, lọc giá KH-04, nội dung hợp đồng, nén ảnh, SSE, test cho KH-00/03/05/17–20.

## Phase 2, bước 1: gói `internal-auth` và NB-00 (06/12/2026)

- Gói `packages/internal-auth`: phiên nội bộ (token trong bộ nhớ, cookie refresh dùng một lần), `InternalLoginPage` (NB-00a đăng nhập, b bị khóa, c chọn phân hệ khi kiêm nhiệm, d chưa gán vai trò hoặc chi nhánh), `RequireRole` (về NB-00 khi chưa đăng nhập, đặt lại phân hệ cho tài khoản kiêm nhiệm, token khách bị từ chối, 403/404 trong khung phân hệ), bảng vai trò → phân hệ → trang đầu.
- Bốn ứng dụng nội bộ (`ops`, `admin`, `policy`, `system`) đã nhúng đăng nhập và route có bảo vệ; trang đầu mới là `HomePlaceholder` (tên, nút Đăng xuất), chưa phải màn thật.
- NB-00d suy ra ở phía giao diện (không có vai trò nội bộ, hoặc NVVH/ROM chưa có chi nhánh) vì mock chưa có tài khoản mẫu cho trường hợp này.
- Chuyển giữa các ứng dụng khi kiêm nhiệm dùng `window.location.assign` tới địa chỉ trong `appUrls` (mặc định cổng dev 5172 đến 5175). Cookie refresh có `Path=/api/v1/auth` và SameSite=Strict, nên khi triển khai các ứng dụng phải cùng site; chưa thử luồng chuyển ứng dụng trên trình duyệt thật.
- Kiểm tra: typecheck, lint, 93 test, 5 bản build đều đạt.
- Chưa làm của Phase 2: khung Tác nghiệp (header, thanh bên, tab đáy, `SyncBadge`, Đăng xuất/Đổi phân hệ), `packages/offline` (IndexedDB, hàng đợi, đồng bộ), PWA, và các màn TN-00 đến TN-19.

## Phase 2, bước 2: khung Tác nghiệp, TN-00, TN-01, gói ngoại tuyến (06/12/2026)

- Khung `apps/ops`: header (tiêu đề, chi nhánh, tên người dùng, `SyncBadge`, đăng xuất trên điện thoại), thanh bên 240 với bốn mục + Đổi phân hệ (chỉ khi kiêm nhiệm) + Đăng xuất, tab đáy trên điện thoại. Chưa so ảnh với Figma.
- TN-01 Việc hôm nay: nhóm theo loại, nhóm rỗng ẩn, hạn xác minh sự cố và badge attention khi còn dưới 1 giờ hoặc quá hạn. TN-00 Ca của tôi: banner Tiếp nhận ca (không tự tiếp nhận ca mình gửi), dòng mở rộng tại chỗ, chỉ một dòng mở, nút Bàn giao ca.
- `GET /work-queue` của mock chỉ trả mã đơn, mã xe và thời gian, không có biển số, tên khách, người lập và thời điểm lập. Thẻ việc hiện mã xe thay biển số; thiếu các trường mà Mục 7.3 TN-01 yêu cầu cho mục "Mới lập" (cần bổ sung ở API).
- Các liên kết từ TN-00 và TN-01 đi tới `/don/:id`, `/su-co/:id`, `/bao-duong/:id`, `/xe/:id/san-sang`, `/ca/ban-giao`, `/ca/tiep-nhan/:id`, `/tao-don`, `/su-co`: các màn này chưa có nên hiện 404 trong khung.
- Gói `packages/offline`: hàng đợi IndexedDB (tải ảnh trước, gửi lệnh theo thứ tự, `Idempotency-Key` giữ nguyên qua các lần thử, lệnh cùng bản ghi chạy tuần tự, 412/409/4xx đánh dấu lỗi không ghi đè, mất mạng dừng và giữ thứ tự), kho bản nháp, hook `useSyncQueue` (đồng bộ khi mở, khi có sự kiện `online`, mỗi 30 giây). Có 8 test với fake-indexeddb.
- Chưa làm: PWA (service worker, manifest, cache dữ liệu tham chiếu), kho hàng đợi riêng theo tài khoản, màn `SyncQueueList` (OV-sync), và các màn TN-02 đến TN-19.
- Kiểm tra: typecheck, lint, 107 test, 5 bản build đều đạt.

## Phase 2, bước 3: luồng giao xe (06/12/2026)

- Màn mới ở `apps/ops`: TN-04 chi tiết đơn (hủy đơn có hộp thoại, If-Match, mẫu 412), TN-11 dòng thời gian, TN-19 kiểm tra trước giao (điều kiện từ `handover-readiness`, khách xác nhận hợp đồng tại quầy), TN-07 thu tiền tại quầy (cọc phải bằng số phải thu, công nợ cho nhận một phần, Idempotency-Key giữ nguyên khi thử lại), TN-06 giấy tờ (CCCD, GPLX, hạn GPLX, danh sách kiểm, không đạt thì chụp lại hoặc hủy đơn), TN-12 biên bản (sáu nhóm, ảnh tối thiểu theo nhóm, lưu vào hàng đợi ngoại tuyến, bản nháp IndexedDB, hủy biên bản lập nhầm, danh sách mục lỗi đồng bộ có Gửi lại hoặc Bỏ), TN-03 khách xác nhận (chữ ký vẽ tay `SignaturePad` tải lên rồi gửi kèm lệnh xác nhận, không đồng ý bắt buộc lý do, chỉnh lại hoặc báo quản lý, bảng so sánh cho biên bản nhận lại).
- Gói `ui` thêm `SignaturePad`; `PhotoPicker` thêm trạng thái "Đã lưu, chờ đồng bộ"; `ConfirmDialog` sửa lỗi cướp tiêu điểm.
- Khoảng trống giữa đặc tả, mock và Figma ghi ở Mục 19.12 của `docs/uiux/lich-su-thong-nhat.md`.
- Chưa làm: nhận lại xe và quyết toán (TN-08, TN-13, TN-07d/e), kiểm tra sẵn sàng (TN-14), sự cố (TN-15 đến TN-17), lệnh bảo dưỡng (TN-18), tạo đơn hộ (TN-02), gia hạn hộ (TN-05), bàn giao và tiếp nhận ca (TN-09, TN-10), PWA, kho hàng đợi riêng theo tài khoản, đối chiếu ảnh với Figma. Nút "Nhận lại xe" và "Gia hạn hộ" ở TN-04 chưa có vì các màn đích chưa làm.
- Kiểm tra: typecheck, lint, 125 test (chạy lặp 4 lần ổn định), 5 bản build đều đạt. Chưa chạy luồng giao xe trên trình duyệt với demo-api thật.

## Phase 2, bước 4: nhận lại xe, đối chiếu, quyết toán (06/12/2026)

- Màn mới ở `apps/ops`: TN-08a nhận lại xe (ODO, mức năng lượng, If-Match, phí trễ do API trả, báo trễ, mở lại không tạo biên bản thứ hai), TN-12 nhận lại (dùng lại màn biên bản, điền sẵn ODO và nhiên liệu), TN-03 nhận lại (khách xác nhận, xong sang TN-13), TN-13 kết quả đối chiếu, TN-08b/c/d quyết toán (bảng cọc, khấu trừ, giữ dự phòng, hoàn, còn thiếu; dẫn tới thu công nợ TN-07d/e hoặc kiểm tra sẵn sàng). TN-04 có nút Nhận lại xe, Tiếp tục lập biên bản nhận lại, Xem quyết toán theo trạng thái đơn.
- Đã chạy thử hợp đồng với demo-api thật bằng script: `return` → K01 → sáu nhóm → `submit` → `/uploads` → `confirm` → `diff` → `deposit`; các thân yêu cầu giống những gì giao diện gửi, mock chấp nhận. Chưa chạy qua trình duyệt.
- Khoảng trống bổ sung ở Mục 19.12 (ai tạo sự cố khi đối chiếu, bảng khấu trừ ngay sau xác nhận).
- Chưa làm: kiểm tra sẵn sàng TN-14 (nút "Kiểm tra sẵn sàng" ở quyết toán đang dẫn tới `/xe/:id/san-sang` chưa có màn), sự cố TN-15 đến TN-17 ("Xem sự cố" ở TN-13 đang dẫn tới `/su-co` chưa có màn), lệnh bảo dưỡng TN-18, tạo đơn hộ TN-02, gia hạn hộ TN-05, bàn giao và tiếp nhận ca TN-09 và TN-10, PWA.
- Kiểm tra: typecheck, lint, 134 test (chạy lặp 3 lần ổn định), 5 bản build đều đạt.

## Phase 2, bước 5: kiểm tra sẵn sàng và sự cố (06/12/2026)

- Màn mới ở `apps/ops`: TN-14 kiểm tra sẵn sàng (`/xe/:id/san-sang`: gửi vệ sinh, chuyển bảo dưỡng có lý do, danh mục vệ sinh, cập nhật mức năng lượng, C1–C6, kết quả đạt, chờ bảo dưỡng, hết hạn giấy tờ); TN-15 danh sách sự cố (`/su-co`, hạn xác minh, quá hạn); TN-16 ghi nhận sự cố (`/su-co/moi`, ảnh tối đa 6, Idempotency-Key, tạm giữ xe); TN-17 xác minh và xử lý (`/su-co/:id`: xác minh, chờ đề xuất, chờ quản lý duyệt kèm mức nền hoặc đề xuất AI, phương án đã duyệt, hoàn tất phương án).
- Gói `domain` thêm `severityPresentation`, `priorityPresentation` (mã API → nhãn và màu theo Mục 9.6).
- Khoảng trống giữa đặc tả và mock ghi ở Mục 19.12. Chưa chạy các màn này với demo-api thật qua script hay trình duyệt; test dùng `fetch` giả theo hình dạng phản hồi đọc từ mock.
- Chưa làm: lệnh bảo dưỡng TN-18 (`/bao-duong/:id` vẫn 404), tạo đơn hộ TN-02, gia hạn hộ TN-05, bàn giao và tiếp nhận ca TN-09, TN-10, OV-sync, PWA, ngoại tuyến cho sự cố.
- Kiểm tra: typecheck, lint, 146 test (chạy lặp 2 lần ổn định), 5 bản build đều đạt.

## Phase 2, bước 6: theo mock cập nhật, TN-18, TN-09, TN-10, OV-sync (06/12/2026)

- Đã đọc lại quyết định mới ở Mục 19.11 và mock cập nhật, sửa theo: TN-14 chỉ gửi C1, C3 (C2, C4, C5, C6 máy chủ tính, xem trước qua `GET /vehicles/{id}/readiness-checks`, ngưỡng năng lượng `ENERGY_MIN`); tạm giữ xe gửi `incidentId`; TN-15, TN-17 hiện `vehiclePlate`, `customerName`.
- Màn mới ở `apps/ops`: TN-18 lệnh bảo dưỡng (`/bao-duong/:id`: bắt đầu, gửi garage kèm ảnh và mã quản lý đồng ý, nhận lại từ garage, đóng lệnh, dẫn tới kiểm tra sẵn sàng); TN-09 bàn giao ca (`/ca/ban-giao`: lập, ghi chú, gửi; chặn gửi khi còn lệnh chưa đồng bộ); OV-sync (`SyncDialog`: danh sách lệnh chờ và "Đồng bộ ngay"); TN-10 tiếp nhận ca (`/ca/tiep-nhan/:id`: đối chiếu từng mục, tiếp nhận hoặc báo chênh lệch).
- Mọi liên kết trong Ca của tôi và Việc hôm nay giờ đều có màn, trừ `/tao-don` (TN-02).
- Khoảng trống còn lại ở Mục 19.12. Chưa chạy các màn này với demo-api thật qua script hay trình duyệt.
- Chưa làm: tạo đơn hộ TN-02, gia hạn hộ TN-05, PWA (service worker, manifest, cache), kho hàng đợi theo tài khoản, ngoại tuyến cho sự cố.
- Kiểm tra: typecheck, lint, 159 test (chạy lặp 3 lần ổn định), 5 bản build đều đạt.

## Phase 2, bước 7: theo quyết định 19.12 (06/12/2026)

- TN-18: đóng lệnh gửi `actualCost`, `odo`; chọn quản lý đồng ý chuyển garage từ `GET /assignable-users?role=ROM` thay vì gõ mã. TN-09: ô "Tiền mặt đếm trong két" (`cashInDrawer`) cạnh số hệ thống tổng hợp; TN-10 hiện cả hai để đối chiếu. TN-15, TN-17 hiện `returnedByName`.
- Ghi chú front-end bị mất khỏi `lich-su-thong-nhat.md` đã viết lại ở Mục 19.13.
- Còn lại: TN-16 ngoại tuyến, TN-02, TN-05, PWA, kho hàng đợi theo tài khoản; chưa chạy các màn Tác nghiệp với demo-api thật hay trình duyệt.
- Kiểm tra: typecheck, lint, 162 test (chạy lặp 2 lần ổn định) đạt.

## Phase 2, bước 8: tạo đơn hộ và gia hạn hộ (06/12/2026)

- Màn mới ở `apps/ops`: TN-02 tạo đơn hộ (`/tao-don`: tìm khách theo số điện thoại hoặc tạo hồ sơ, chọn xe và thời gian từ `/availability`, báo giá, gửi với Idempotency-Key, theo dõi 202, kết quả đơn, xe vừa bị giữ); TN-05 gia hạn hộ (`/don/:id/gia-han`, nút "Gia hạn hộ" ở TN-04 khi `allowedActions` có `extend`). Thăm dò tác vụ nền dùng chung `useReservationOutcome`.
- Mọi liên kết trong Tác nghiệp giờ đều có màn. Khoảng trống ghi ở Mục 19.14.
- Còn lại cho Phase 2: PWA (service worker, manifest, cache dữ liệu tham chiếu), kho hàng đợi theo tài khoản, ngoại tuyến cho ghi nhận sự cố (TN-16), so sánh Figma và chạy trình duyệt với demo-api thật.
- Kiểm tra: typecheck, lint, 171 test (chạy lặp 3 lần ổn định), 5 bản build đều đạt.

## Phase 2, bước 9: PWA và ngoại tuyến (06/12/2026)

- TN-16 ngoại tuyến: mất mạng thì ảnh (`enqueueUpload`) và lệnh `POST /incidents` vào hàng đợi, đồng bộ khi có mạng (ảnh trước, lệnh sau, Idempotency-Key giữ nguyên); tạm giữ xe tắt khi mất mạng.
- Kho ngoại tuyến theo tài khoản: `opsQueue`, `opsDrafts` trỏ tới cơ sở dữ liệu `vehicleops-ops-<mã người dùng>`; `OpsLayout` gọi `bindOpsUser` trước khi vẽ màn con.
- PWA: `vite-plugin-pwa` (generateSW) trong `apps/ops`: manifest, icon 192/512/maskable, precache vỏ ứng dụng, cache "mạng trước" cho dữ liệu tham chiếu (kho `ops-api`), xóa kho khi đăng xuất, đăng ký `sw.js` thủ công ở bản build (không cần `workbox-window`).
- `StaleNotice`: "Đang ngoại tuyến. Dữ liệu lúc HH:mm" ở Việc hôm nay và Chi tiết đơn; nút Hủy đơn tắt kèm lý do khi mất mạng.
- Khoảng trống ghi ở Mục 19.15. Chưa kiểm tra service worker, cài đặt và ngoại tuyến thật trên trình duyệt hoặc iOS.
- Phase 2 xong về mặt màn hình và logic; còn so Figma và chạy trình duyệt với demo-api thật.
- Kiểm tra: typecheck, lint, 176 test (chạy lặp 2 lần ổn định), 5 bản build đều đạt.

## Phase 2, bước 10: hiện thực quyết định ngoại tuyến 19.13 (06/12/2026)

- `discardUpload` trong hàng đợi; xóa cache `ops-api` khi mất phiên và khi đổi người đăng nhập; nút "Tạm giữ xe" ở TN-17. Chi tiết và phần chưa làm ở Mục 19.15.
- Kiểm tra: typecheck, lint, 178 test đạt.

## Phase 3, bước 1: khung Quản trị, QT-01, QT-02, QT-06 (06/12/2026)

- `apps/admin`: `AdminLayout` (thanh bên 256, bộ chọn chi nhánh trong URL, số việc chưa xử lý, Đổi phân hệ, Đăng xuất, menu trượt trên điện thoại), React Query, `lib.ts`, `ErrorBanner`.
- `packages/ui`: thêm `Drawer`, `AiLabel`, `AiPanel`; `packages/domain`: `inboxTypeLabel`, `inboxSummaryText`.
- QT-01 `/hop-thu/:loại~:mã`: lọc theo loại và chi nhánh, giờ gửi kèm thời gian tương đối, chuyển sang mục kế tiếp sau quyết định, mục đã bị xử lý thì báo.
- QT-02: khối AI (tỷ lệ rủi ro, yếu tố, nguồn), lịch sử thuê, duyệt bất đồng bộ (202 + thăm dò, hết xe thì chặn), từ chối bắt buộc lý do.
- QT-06: ngữ cảnh sự cố, mức độ phương án (thang mới), thông báo khách sửa được, phê duyệt/điều chỉnh/từ chối (ngăn kéo, lý do bắt buộc), người ghi nhận không tự duyệt, chỉ có mức nền.
- Chạy thử với demo-api thật: dạng phản hồi `decision-inbox`, `incidents`, `decision` khớp; chưa chạy qua trình duyệt.
- Kiểm tra: typecheck, lint, 191 test đạt, 5 bản build đều đạt (admin build lại sau cùng).
- Còn lại của Phase 3: QT-07, QT-08, QT-22, QT-23 (khung chi tiết Hộp thư), QT-03, QT-14, QT-15, QT-04, QT-05, QT-13, đội xe (QT-09 đến QT-11, QT-20, QT-21), sự cố (QT-12, QT-16, QT-17), báo cáo (QT-18, QT-19). Khoảng trống ở Mục 19.16.

## Phase 3, bước 2: các khung chi tiết còn lại của Hộp thư (06/12/2026)

- Cập nhật theo 19.14: QT-06 hai cột `baseline`/`ai`, `allowedActions`/`blockedActions`, tên người ghi nhận và xác minh; `typeLabel` của Hộp thư.
- Thêm QT-07 (khiếu nại), QT-08b (chạm ngưỡng lệnh liên tiếp), QT-22 (xóa nợ), QT-23 (biên bản bị phản đối) và màn kết quả dạng banner + "Tiếp tục".
- Kiểm tra với demo-api thật: dạng phản hồi `deposits/{id}` và Hộp thư khớp; khiếu nại, lệnh bảo dưỡng, biên bản dựa theo mã mock (chưa dựng kịch bản riêng).
- Test: 22 test cho `apps/admin`. Khoảng trống ở Mục 19.15.

## Phase 3, bước 3: theo 19.16 (06/12/2026)

- QT-08a `MaintenanceDuePane`, QT-22 nhắc nợ và lịch sử nhắc, `FilePhotos` (URL ký sẵn), dòng người và thời điểm quyết định ở QT-06, QT-07, QT-08, QT-22, QT-23.
- Test: 26 test cho `apps/admin`; toàn bộ 201 đạt. Chạy thử mock: `maintenance-deferral` và `reminders` cần If-Match (đã gửi).
- Còn lại của Phase 3: các mục thanh bên Đơn thuê, Ca làm việc, Đội xe, Sự cố, Báo cáo.

## Phase 3, bước 4: thanh bên Đơn thuê và Ca làm việc (06/12/2026)

- `DataTable` (bảng thành thẻ trên điện thoại) trong `packages/ui`; `DemandStrip` dùng ở QT-08a (và sẽ dùng ở QT-11).
- QT-03 `/don`, QT-15 `/don/:id`, QT-14 `/don/:id/doi-xe` (đổi cùng mẫu, mẫu cùng loại, hủy đơn qua hộp thoại danger); QT-04 `/ca`, QT-05 và QT-13 `/ca/:id` (chênh lệch hoặc quá hạn).
- Test: 34 test cho `apps/admin`, toàn bộ 209 đạt; typecheck, lint sạch. Chạy thử mock: dạng `timeline`, `assignable-users`, `shift-handovers`, `demand-forecasts` khớp.
- Còn lại của Phase 3: Đội xe (QT-09, QT-10, QT-11, QT-20, QT-21), Sự cố (QT-12, QT-16, QT-17), Báo cáo (QT-18, QT-19). Khoảng trống ở Mục 19.19.

## Phase 3, bước 5: Đội xe (QT-09, QT-10, QT-11, QT-20, QT-21)

- Route `/doi-xe` với hàng tab (`FleetLayout`): `phuong-tien`, `phuong-tien/:id`, `mau-xe`, `bang-gia`, `bao-duong`, `lich`.
- QT-10: bảng có badge nhắc hạn giấy tờ (tham số N từ API), ngăn kéo thêm xe, chi tiết (giấy tờ, dòng thời gian, đưa vào khai thác, khôi phục, thanh lý danger kèm lý do, sửa thông tin, cập nhật giấy tờ).
- QT-20, QT-21: mẫu xe (tạo, sửa với If-Match), bảng giá (đặt giá mới chặn ngày quá khứ, lịch sử). QT-09: lập lệnh định kỳ, phân công, hủy (tuỳ chọn thanh lý). QT-11: lưới xe × 7 ngày, dải dự báo, hàng ca nhân sự, lớp nổi đơn và thêm người vào ca.
- Thêm vào `packages/ui`: `Popover`, `ConfirmDialog.disabled`. Thêm nhãn điều kiện `VEHICLE_DOCUMENTS_INVALID`.
- Test: 9 test mới (`fleet.test.tsx`); toàn bộ 218 đạt; typecheck, lint, build sạch. Khoảng trống: Mục 19.21.

## Phase 3, bước 6: Sự cố và Báo cáo (hoàn tất Phase 3)

- `/su-co` có ba tab: danh sách (QT-12, "Quá hạn x phút" kèm "Phân công xác minh"), vi phạm giao thông (QT-16: đối chiếu, khớp đơn, ngoài thời gian thuê, biển số không khớp, soạn thông báo khách, không hiện "đã khấu trừ"), phân công (QT-17).
- Gói mới `packages/reports` dùng chung cho Quản trị và Giám đốc (GD-05a, GD-05b): `OperationsReport`, `ReviewsReport`, `KpiCard`, `TrendChart` (SVG, không thêm thư viện), `kpiTone` và `chartMarks` đúng quy tắc tô sáng 10% / 5 điểm phần trăm / 25%.
- `/bao-cao/van-hanh` (QT-18, tiền k/tr VNĐ, so sánh kỳ trước `compareTo=previous`), `/bao-cao/danh-gia` (QT-19).
- Test: 230 đạt (thêm 12), typecheck, lint, build sạch; đã gọi thử mock cho vehicles, price-lists, shifts, reports, incidents, maintenance-orders, traffic-violations. Khoảng trống: Mục 19.22.
- Phase 3 xong về chức năng; chưa kiểm tra trên trình duyệt thật hay so khung Figma.
- Tiếp theo: Phase 4 (Giám đốc, GD-01..GD-05, dùng lại `packages/reports`), Phase 5 (IT Admin, HT-01..HT-10).

## Phase 4: Quản trị chính sách (GD-01 đến GD-05)

Đã làm xong và đã chạy với mock thật (token `gd1`): tham số chính sách và tham số AI (kiểm tra miền, ràng buộc chéo, If-Match, hiệu lực), văn bản điều khoản (nháp, sửa, phát hành, chỉ loại điều khoản thuê xe), lịch sử thay đổi, báo cáo chỉ xem dùng gói `@vehicleops/reports`. Khoảng trống ở Mục 19.23, 19.24.

## Phase 5: Quản trị hệ thống (HT-01 đến HT-10)

Đã làm: `apps/system` có thanh bên bốn mục; HT-01 Tài khoản (tab Nội bộ và Khách hàng, tìm kiếm, phân trang, tạo, gán vai trò có kiểm tra tổ hợp kiêm nhiệm ngay phía giao diện và xử lý 422 từ máy chủ, khóa có lý do, mở khóa, hỗ trợ truy cập); HT-04 Chi nhánh (thêm, sửa, ngưng hoạt động); HT-07 đến HT-09 Dịch vụ bên ngoài (biểu mẫu theo từng nhà cung cấp, khóa bí mật không hiển thị lại, kiểm tra kết nối); HT-10 Nhật ký (chỉ đọc, lọc). 18 test của ứng dụng, typecheck, lint, build đều qua; đã chạy thử với mock thật.

Theo Mục 19.27 (C-52 đến C-59) đã nối lại: mã nhân viên do máy chủ cấp, cột đăng nhập gần nhất và ngày tạo, quản lý và số xe của chi nhánh, nhật ký lọc và phân trang phía máy chủ kèm tên và vai trò người thực hiện, hỗ trợ truy cập qua POST /accounts/{id}/password-reset, báo số phiên bị thu hồi, ETag lấy từ trường etag. Chưa so sánh trực quan với Figma và chưa thử trên trình duyệt thật.


## Phase 6: tích hợp và rà soát chất lượng (07/12/2026)

Phase 6 trong tài liệu này là bước tích hợp và kiểm tra; không thêm màn mới.

**Kiểm tra đã chạy và kết quả thật**

- `pnpm typecheck`, `pnpm lint`: qua.
- `pnpm test`: 261 ca qua, 4 ca tích hợp bỏ qua khi không đặt `DEMO_API_URL`. Chạy với `DEMO_API_URL=http://localhost:3000/api/v1` thì `packages/api-client` qua 14 ca.
- `pnpm build`: cả năm ứng dụng build thành công (chạy trước khi thêm test mới; không có mã ứng dụng nào đổi sau đó).
- `node demo.js --auto` (demo-api): chạy đủ 9 cảnh.
- **E2E trên Chrome thật** (`pnpm e2e`, Playwright, `channel: 'chrome'`, chạy với demo-api thật, tuần tự vì dữ liệu mock dùng chung): 38 ca qua trong khoảng 50 giây.
  - `e2e/customer-booking.spec.ts`: khách đăng nhập, tìm xe, đặt xe, ký hợp đồng, đặt cọc qua trang VNPay giả lập, thấy kết quả thành công.
  - `e2e/internal-apps.spec.ts`: đăng nhập từng phân hệ (ROM, Giám đốc, IT Admin, NVVH), sai mật khẩu, token khách không vào được ứng dụng nội bộ.
  - `e2e/management.spec.ts`: ROM duyệt đơn chờ duyệt trong Hộp thư; Giám đốc đổi tham số K trong miền, bị chặn khi vi phạm ràng buộc chéo và khi ngoài miền; IT Admin tạo tài khoản và máy chủ cấp mã `NV-xxxx`.
  - `e2e/ops.spec.ts`: NVVH mở đơn đang thuê và bắt đầu nhận lại xe; Việc hôm nay.
  - `e2e/responsive.spec.ts`: 24 trang của năm ứng dụng ở 375 px không tràn ngang (đã kiểm tra phép đo bằng cách chèn phần tử rộng 900 px thì phát hiện được).
  - Các ca khẳng định không có phản hồi HTTP lỗi hoặc lỗi chạy; bỏ qua `POST /auth/refresh` trả 401 khi chưa có phiên (thăm dò khôi phục phiên) và favicon.
- Test đơn vị mới `apps/customer/src/screens/account-forms.test.tsx` (9 ca) cho KH-18, KH-19, KH-20. Các màn KH-00, KH-03, KH-17 đã có test ở `account.test.tsx` (ghi chú "chưa có test riêng" ở bảng Phase 1 phía trên đã cũ). KH-05 vẫn chưa có test đơn vị riêng, chỉ đi qua E2E đặt xe.

**Phát hiện khi kiểm tra**

- Không có lỗi sản phẩm nào lộ ra từ E2E. Các ca hỏng ban đầu đều do ca kiểm tra: đường dẫn `/demo/*` nằm ngoài `/api/v1`; nút "Hiện mật khẩu" trùng nhãn; ràng buộc chéo K ≤ 7 của mock; màn kết quả duyệt đơn cần bấm "Tiếp tục" mới làm mới hộp thư (đúng đặc tả).
- `withSession` ở `apps/customer/src/test-utils.tsx` trả lời mọi yêu cầu tới `/me`, kể cả `PATCH`, nên handler của test không bao giờ chạy cho lệnh ghi này. `account-forms.test.tsx` có hàm `session` riêng để tránh; nên sửa `withSession` để chỉ trả lời `GET`.
- Dùng chung cookie `refresh_token` giữa các cổng `localhost` trong một trình duyệt: đăng nhập nội bộ rồi mở ứng dụng khách trong cùng trình duyệt làm ứng dụng khách nhận token nội bộ và `GET /me/consents` trả 403. Chỉ xảy ra khi phát triển với nhiều ứng dụng trên cùng host; khi triển khai khác site hoặc khác đường dẫn gốc (Mục 11.1) cần kiểm tra lại. Các ca E2E dùng ngữ cảnh trình duyệt riêng cho mỗi ca nên không gặp.

**Chưa làm, không thể coi là xong**

- Chưa so khung Figma bằng ảnh cho phần lớn màn; chỉ KH-02 và KH-04 đã đối chiếu (Mục "Cập nhật sau quyết định 19.10"). Phase 6 không thay đổi điều này.
- Các luồng chưa có E2E: giao xe có biên bản và chữ ký, quyết toán, sự cố từ ghi nhận đến khiếu nại, bàn giao ca, ngoại tuyến thật (service worker, cài PWA, iOS).
- Còn các khoảng trống của Phase 1: KH-10e, khối Hỏi đáp, lọc khoảng giá, nội dung hợp đồng và điều khoản, nén ảnh, SSE.
- Chưa kiểm tra bàn phím, tiêu điểm, độ tương phản bằng công cụ.

## Phase 6, bước 2: trợ năng và các khoảng trống Phase 1 (07/12/2026)

**Đã làm (thay cho các mục tương ứng ở "Chưa làm trong Phase 1")**

- KH-10e: `/don/:id/bien-ban`, nút "Xem biên bản" ở chi tiết đơn khi dòng thời gian có biên bản; chỉ đọc. Nhãn nhóm và mục kiểm chuyển vào `packages/domain/src/inspection.ts`, Tác nghiệp dùng chung.
- Khối Hỏi đáp của KH-00 (sáu câu, `details`/`summary`, mở bằng bàn phím); số giờ và phút lấy từ tham số chính sách, không viết cứng. Thêm mục "Hỏi đáp" vào dải liên kết cuộn.
- KH-04 lọc khoảng giá: hai ô giá thấp nhất và cao nhất mỗi ngày, lưu trên URL (`giaTu`, `giaDen`), lọc phía giao diện trên `dailyRate` của `/availability` vì API không có tham số giá; báo lỗi khi thấp nhất lớn hơn cao nhất; trạng thái rỗng riêng có nút "Bỏ lọc giá".
- Nén ảnh (Mục 11.9): `compressImage` ở `packages/ui/src/image.ts` (cạnh dài 1600 px, JPEG 0,8; bỏ qua PDF và chữ ký; lỗi thì giữ tệp gốc). Dùng ở `uploadFile` của khách và Tác nghiệp, và trước khi xếp hàng ngoại tuyến ở TN-12, TN-16.
- SSE (Mục 11.7): `startEventStream` và `createSseParser` ở `packages/api-client/src/events.ts` (đọc bằng `fetch` để gửi Bearer, nối lại với `Last-Event-ID`, làm mới token khi 401, sau 3 lần mất kết nối thì hỏi lại mỗi 60 giây), `client.subscribe`, hook `useServerEvents` ở `packages/ui`. Nối vào layout của Khách, Tác nghiệp, Quản trị: mỗi sự kiện làm mới các truy vấn đang hiển thị (gộp 400 ms). Không thêm thư viện. Chưa nối cho Quản trị chính sách và Quản trị hệ thống vì đặc tả (AC-29) chỉ nêu Hộp thư, Việc hôm nay và thông báo.
- Trợ năng bàn phím: `ConfirmDialog` và `Drawer` bẫy phím Tab trong hộp thoại (`packages/ui/src/focusTrap.ts`), ngăn kéo trả tiêu điểm về nút mở khi đóng.
- Độ tương phản: tính toàn bộ cặp màu token; chỉ cặp chữ và nền `warning` (#9A6200 trên #FBF0D6) dưới ngưỡng (4,499:1, axe báo). Đổi chữ `warning` sang #8F5A00 (5,11:1); khác giá trị trong Figma và Mục 9.1, cần cập nhật token ở Figma nếu nhóm đồng ý.

**Lỗi sản phẩm phát hiện và đã sửa trong lúc làm**

- Sau khi nối SSE, ROM duyệt đơn xong thì hộp thư làm mới, mục rời danh sách và khung chi tiết đổi thành "Mục này đã được xử lý", mất banner kết quả và nút "Tiếp tục". `InboxPage` nay giữ mục đang chọn khi chính người dùng vừa thao tác thành công; mục biến mất mà người dùng chưa thao tác thì vẫn báo "đã được xử lý". Ca E2E "ROM duyệt đơn" bắt được lỗi này.

**Kiểm tra đã chạy (07/12/2026)**

- `pnpm typecheck`, `pnpm lint`: qua. `pnpm test`: 278 ca qua, 4 ca tích hợp bỏ qua khi không đặt `DEMO_API_URL`. `pnpm build`: 5 ứng dụng qua.
- `pnpm e2e` với demo-api thật: 88 ca qua, gồm 42 ca quét axe (WCAG 2.0 và 2.1, A và AA, có độ tương phản) trên các trang chính của cả năm ứng dụng, 6 ca bàn phím, 2 ca SSE.
- Ca bàn phím có đối chứng: tắt bẫy tiêu điểm thì ca hộp thoại và ngăn kéo đều hỏng, nên các ca này có phát hiện được lỗi.
- E2E không dùng `networkidle` vì SSE giữ một kết nối mở; dùng `settle()` (chờ khung xương biến mất).

**Chưa làm hoặc chưa kiểm chứng**

- Axe chỉ quét trạng thái mặc định của từng trang, không quét các trạng thái lỗi, hộp thoại đang mở hay ngăn kéo. Quét tự động không thay được thử bằng trình đọc màn hình; chưa thử.
- Nén ảnh chưa thử với ảnh thật từ camera điện thoại; chỉ có test với canvas giả lập và E2E không tải ảnh.
- SSE chưa nối ở Quản trị chính sách và Quản trị hệ thống (AC-29 chỉ nêu Hộp thư, Việc hôm nay, thông báo). Tên loại sự kiện đã chốt là `entity.updated` và `notification.created` (Mục 19.29, C-64).
- Còn các điểm khác của Phase 1: nội dung văn bản điều khoản và hợp đồng (API chỉ trả số phiên bản và tiêu đề), KH-08j riêng, biến thể điện thoại của menu.

## Phase 6, bước 3: quyết định cho các khoảng trống Phase 1 (07/12/2026)

Mục 19.29 của `docs/uiux/lich-su-thong-nhat.md` chốt C-60 đến C-65. Mọi quyết định là `[PROPOSED]`.

**Đã làm**

- C-60: mock thêm `handoverInspectionId`, `returnInspectionId` vào đơn (khách chỉ nhận mã khi biên bản đã gửi cho khách). Kiểu `Order` của ứng dụng khách có hai trường mới; nút "Xem biên bản" ở chi tiết đơn và trang KH-10e dùng trường này thay cho việc đọc dòng thời gian.
- C-61: mock mở `GET /files/{id}` cho khách xem ảnh và chữ ký biên bản của đơn mình. KH-10e có nút "Ảnh n" mỗi nhóm, xin URL ký sẵn mỗi lần mở (`apps/customer/src/FilePhotos.tsx`). Đã gọi thử mock thật: chủ đơn 200, khách khác 403, biên bản nháp 403, giấy tờ tùy thân 403.
- C-62, C-64: giữ nguyên mã; chỉ ghi quyết định vào tài liệu.
- C-63: Mục 9.1 của CLAUDE.md ghi chữ `warning` là #8F5A00; token trong `styles.css` đã đúng từ trước.
- C-65: sửa hai câu Hỏi đáp cho khớp BR-P01 và nghĩa của tham số H (xem Mục 19.29).

**Kiểm tra đã chạy (07/12/2026, bản sao trên Linux vì `node_modules` của máy này cài cho Windows)**

- `tsc --noEmit` ứng dụng khách: qua. `vitest run apps/customer`: 63 ca qua (thêm 1 ca mở ảnh biên bản).
- Gọi tay mock thật bằng Node: các kết quả quyền xem tệp nêu trên.

**Chưa làm hoặc chưa kiểm chứng**

- Biến màu `warning` ở Figma (`status/warning-fg`) đã đổi sang #8F5A00 ngày 07/12/2026, khớp token và Mục 9.1.
- Chưa chạy lại toàn bộ `pnpm test`, `pnpm lint`, `pnpm e2e` trên máy Windows; hiện chưa có ca E2E nào cho KH-10e.
- Bản `CLAUDE.md` và `docs/uiux` trong thư mục DACN là bản riêng, chưa có các thay đổi này.


## Phase 6, bước 3: đối chiếu với quyết định 19.29 (07/12/2026)

Mục 19.29 của `docs/uiux/lich-su-thong-nhat.md` đã trả lời C-60 đến C-65; mock và một phần front-end đã được cập nhật. Đã xác minh lại sau khi khởi động lại demo-api bản mới:

- C-60: `GET /rental-orders/{id}` trả `handoverInspectionId`, `returnInspectionId`; KH-10 và KH-10e dùng trường này, không còn đọc dòng thời gian để tìm biên bản. Hai ghi chú ở bước 2 phía trên (KH-10e đọc dòng thời gian, khách không xem được ảnh) **không còn đúng**.
- C-61: KH-10e có nút ảnh theo từng nhóm qua `apps/customer/src/FilePhotos.tsx` (URL ký sẵn, không lưu lại). Chưa có ca tự động nào mở ảnh thật với khách trên trình duyệt: scenario `in-progress` không có ảnh trong biên bản; quyền 200/403 theo từng trường hợp do phía mock ghi nhận đã thử, tôi chưa tự tái hiện.
- C-62, C-64: không đổi mã. C-63: token `warning` #8F5A00 đã có ở Mục 9.1 và Figma. C-65: Hỏi đáp theo câu chữ đã duyệt.
- `e2e/customer-inspection.spec.ts` (3 ca): khách mở biên bản từ chi tiết đơn, đơn chưa có biên bản không có nút, khách khác nhận 403 khi đọc biên bản.

Kiểm tra: typecheck, lint qua; 279 test đơn vị qua (4 ca tích hợp bỏ qua khi không đặt `DEMO_API_URL`); build 5 ứng dụng qua; E2E 91 ca qua với demo-api bản mới; `node demo.js --auto` không có phản hồi 5xx.

## Phase 6, bước 4: luồng dài, PWA thật, trợ năng theo trạng thái (07/12/2026)

**Lỗi sản phẩm phát hiện bằng trình duyệt thật (test đơn vị với jsdom không bắt được) và đã sửa**

- Ghi nhận sự cố khi mất mạng (TN-16) kẹt ở "Đang ghi nhận..." mãi: TanStack Query mặc định tạm dừng mutation khi `navigator.onLine` là false. `apps/ops/src/main.tsx` nay đặt truy vấn `networkMode: 'offlineFirst'` (thử một lần qua service worker) và mutation `'always'`. Ca `e2e-pwa` tương ứng xác nhận sự cố được xếp hàng, đồng bộ khi có mạng và không tạo bản trùng.
- Sau khi nối SSE, màn kết quả duyệt đơn của ROM biến mất khi hộp thư tự làm mới: đã sửa ở bước 2.

**Đã làm**

- KH-08j: chi tiết đơn có banner "Đơn đã tự hủy vì hết thời hạn giữ chỗ..." kèm "Tìm xe" khi `cancelReason` là `HOLD_EXPIRED`.
- Menu trượt 300 px cho khách trên điện thoại (Mục 5.1): nền mờ, Tab bị giữ trong menu, Esc đóng và trả tiêu điểm, ẩn ở màn hình rộng.
- Test đơn vị mới cho KH-05 (`model-detail.test.tsx`, 4 ca), KH-08j và toàn văn điều khoản.
- Toàn văn điều khoản ở KH-08 và KH-03 (`apps/customer/src/TermsText.tsx`).

**Kiểm tra mới (E2E trên Chrome thật, demo-api thật)**

- `e2e/handover.spec.ts`: giao xe đầy đủ qua giao diện NVVH (kiểm tra trước giao, giấy tờ có tải ảnh, sáu nhóm biên bản với 5 ảnh, khách ký bằng chuột, nút chốt tắt cho đến khi ký), đơn sang Đang thuê; khách chủ đơn mở được ảnh biên bản (ảnh tải thật, `naturalWidth` lớn hơn 0), khách khác nhận 403.
- `e2e/return.spec.ts`: nhận lại xe, biên bản nhận lại, khách ký, đối chiếu, quyết toán; ODO nhỏ hơn lúc giao bị từ chối kèm thông báo "Số km không được nhỏ hơn số km đã ghi trước đó."
- `e2e/incident.spec.ts`: ROM phê duyệt, khách khiếu nại (bắt buộc lý do), khiếu nại hiện ở hộp thư ROM qua SSE, ROM giải quyết, khách thấy kết quả; NVVH ghi nhận sự cố và xác minh (nút tắt đến khi nhập kết quả xác minh).
- `e2e/shift.spec.ts`: bàn giao ca giữa hai NVVH; người gửi không thấy nút tiếp nhận.
- `e2e/offline-inspection.spec.ts`: lập biên bản sáu nhóm khi mất mạng, đồng bộ khi có mạng, đủ sáu nhóm và 4 ảnh ngoại thất trên máy chủ, không trùng.
- `e2e/a11y-states.spec.ts`: axe quét hộp thoại khóa tài khoản, ngăn kéo tạo tài khoản, lỗi đăng nhập, lỗi đăng ký, chi tiết và hộp thoại từ chối đơn, chi tiết đơn và biên bản của khách, kiểm tra trước giao xe và giấy tờ: không còn vi phạm.
- `e2e/mobile-menu.spec.ts`, `e2e/customer-inspection.spec.ts`.
- `e2e-pwa/` (cấu hình `playwright.pwa.config.ts`, chạy bằng `pnpm e2e:pwa`, cần bản build của `ops`): manifest và biểu tượng tải được, service worker cài và điều khiển trang sau lần tải lại, mất mạng khi đang làm việc hiện "Ngoại tuyến" và "Dữ liệu lúc HH:mm", ghi nhận sự cố khi mất mạng, đăng xuất xóa kho `ops-api`.
- Tính ổn định: các ca nhiều bên hay tương tác thời gian (bàn giao ca, biên bản ngoại tuyến, ca IT Admin) chạy lặp 8 đến 12 lần đều qua. Hai khẳng định đua trong test đã sửa (chữ "Đã tiếp nhận" chỉ thoáng hiện; biên bản có thể đã được tạo rỗng trước khi ngắt mạng).

**Giới hạn đã biết, cần quyết định hoặc chưa kiểm chứng được**

- **Mở lại ứng dụng khi đang offline rơi về trang đăng nhập**: vỏ ứng dụng tải được từ bộ nhớ đệm nhưng token chỉ nằm trong bộ nhớ và không làm mới được khi mất mạng (Mục 11.1), nên NVVH không vào lại được cho đến khi có mạng. Bản nháp và hàng đợi vẫn còn trên máy. Cách khắc phục (cho dùng chế độ chỉ xem bản lưu và bản nháp khi không làm mới được phiên) là quyết định bảo mật, ghi ở Mục 19.30, chưa làm.
- Toàn văn điều khoản: KH-08 và KH-03 đã có mục "Đọc toàn văn điều khoản" (từ `GET /terms-versions/{id}`, cần đăng nhập). KH-01 vẫn không có liên kết vì API trả 401 khi chưa đăng nhập; hợp đồng chỉ có tiêu đề các phần (Mục 19.30, C-68).
- Chưa thử iOS thật hay cài PWA lên màn hình chính; chỉ thử bằng Chrome. Chưa thử trình đọc màn hình. Chưa thử nén với ảnh từ camera điện thoại (ảnh thử là PNG 1x1).
- Lần tải đầu tiên chưa được service worker điều khiển; chỉ sau khi tải lại mới có bộ nhớ đệm (hành vi tiêu chuẩn của `generateSW` không bật `clientsClaim`).

**Kết quả kiểm tra cuối Phase 6 (07/12/2026)**: `pnpm typecheck`, `pnpm lint` qua; `pnpm test` 287 ca qua (4 ca tích hợp bỏ qua khi không đặt `DEMO_API_URL`); `pnpm build` 5 ứng dụng qua; `pnpm e2e` 109 ca qua trong 2,1 phút với demo-api thật; `pnpm e2e:pwa` 4 ca qua trên bản build. Một lần chạy trước đó có 1 ca IT Admin hỏng trùng với lúc máy treo (báo "3,1 giờ"); chạy riêng 8 lần và chạy lại cả bộ đều qua. Không chạy `POST /demo/reset` trong lúc E2E đang chạy vì các ca dùng chung dữ liệu mock.

## Sau Phase 6: thông tin hiển thị cho nhân viên (10/12/2026)

Rà lại theo AC-12 và đặc tả TN-00, TN-01, TN-02, TN-04, TN-11, TN-18: nhiều màn nhân viên đang in mã nội bộ (mã khách, mã xe, mã người dùng) vì mock không trả tên.

- TN-01: thẻ đơn có tên khách và biển số; mục mới lập (sự cố, lệnh bảo dưỡng) có thời điểm lập, nội dung một dòng, người lập (AC-12).
- TN-00c: dòng mở rộng hiện xe, khách, thời gian, việc tiếp theo; danh sách có thêm xe đang chờ kiểm tra sẵn sàng.
- TN-02, TN-04: hiện tỷ lệ rủi ro RP-02 kèm nhãn AI; TN-04 hiện tên và số điện thoại khách. Không hiện rủi ro ở các bước giao, nhận xe vì khách có thể nhìn màn hình.
- TN-11, QT-15, TN-18, TN-17: tên người thực hiện, người lập, người ghi nhận.
- Mock chỉ thêm trường, không đổi trường cũ (Mục 19.31 của `lich-su-thong-nhat.md`).
- Sửa một ca E2E đua thời gian (`offline-inspection.spec.ts`: chờ đủ sáu nhóm thay vì chờ mã 200).

Kiểm tra: typecheck, lint qua; `pnpm test` 291 ca qua (4 ca tích hợp bỏ qua); build 5 ứng dụng qua; `pnpm e2e` 109 ca qua; `pnpm e2e:pwa` 4 ca qua; `node demo.js --auto` chạy hết.

Còn chờ quyết định: C-66 (mở lại Tác nghiệp khi offline), C-68 (đọc điều khoản khi chưa đăng nhập), C-70; khối "Gợi ý cho bạn" và KH-00c chưa có hợp đồng API.

## Quyết định 19.32 (10/12/2026)

- TN-02: đơn tạo hộ vượt ngưỡng rủi ro hiện "Chờ duyệt", tỷ lệ rủi ro, nút "Về Việc hôm nay"; có cảnh báo trước khi bấm Tạo đơn.
- NB-00 (Tác nghiệp): "Có n thao tác chưa đồng bộ" khi hàng đợi trên thiết bị còn mục.
- KH-01: đọc toàn văn điều khoản khi chưa đăng nhập qua `GET /terms-versions/current`.

Kiểm tra: typecheck, lint qua; 295 test đơn vị qua (4 ca tích hợp bỏ qua); `pnpm e2e` 111 ca và `pnpm e2e:pwa` 5 ca qua.

## Sửa UI/UX theo bản đánh giá và thêm logo (10/12/2026)

Đã xử lý A1 đến A6 và phần lớn nhóm B; chi tiết ở Mục 19.33. Logo gốc `Logo.png` có nền ca-rô vẽ liền vào ảnh nên đã tách nền, sinh `packages/ui/src/assets/logo.png`, `favicon.png` và icon PWA.

Chưa làm: các lỗi 401 trong console khi mở trang lúc chưa đăng nhập (là lần thử khôi phục phiên bằng cookie; muốn bỏ phải đoán trước có phiên hay không). Ô `datetime-local` vẫn hiển thị theo ngôn ngữ trình duyệt, chỉ thêm dòng đọc lại bên dưới.

Kiểm tra: typecheck, lint, build qua; 296 test đơn vị, 112 ca E2E qua.

## Vòng sửa cuối trước demo (02/01/2027)

Đã sửa, mỗi lỗi một commit: thanh tab che nút chính ở điện thoại (`7f551d2`); mock từ chối nhân viên xác nhận hợp đồng tại quầy (`dce10f7`); màn Khách xác nhận tràn ngang do nhãn dài trong bảng `.kv`, không phải do khung chữ ký (`ff3cf2e`); mock thiếu đơn Đã nhận lại ở Việc hôm nay (`a88e2d7`).

Kiểm tra: typecheck, lint, build qua; test 452 qua, 4 bỏ qua; e2e 124 qua; e2e:pwa 5 qua; `node demo.js --auto` chạy hết 9 cảnh. Chỉ thử với mock, chưa chạy với back-end thật.

Lỗi còn lại, chưa sửa:

- Hộp thư quyết định và trang chi tiết biên bản hiện mã biên bản dạng UUID thay cho dạng `BB-xxxx`.
- Màn 375 × 600 (bàn phím mở): khi mới chạm vào ô Mô tả ở Ghi nhận sự cố, đáy ô nằm sau thanh nút khoảng 37 px. Con trỏ vẫn thấy, gõ thêm dòng thì ô tự lên trên.
- Mock chưa khớp back-end: `allowedActions` của đơn chỉ trả `contract/accept` cho khách; `GET /rental-orders/{id}/contract` từ chối ROM; ROM trong mock xem được đơn của mọi chi nhánh; mock tạo sự cố cho mọi khác biệt, back-end chỉ tạo khi hạng mục chuyển sang hư hỏng.

Ngoại lệ cuối cùng ngày 02/01/2027: mock ghi mô tả sự cố đúng dạng của back-end, nên Tác nghiệp, Quản trị và trang khách không còn hiện mã thô. Chạy lại test (452 qua, 4 bỏ qua), e2e (124 qua) và `demo.js --auto`. Sau đó dừng sửa mã.
