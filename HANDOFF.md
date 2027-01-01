# HANDOFF: VehicleOps back-end

## Chạy lại 15 ca chưa qua trên API thật (01/01/2027)

- 14 qua, 1 bỏ qua (`refund.spec.ts`: hoàn qua cổng bị từ chối, back-end chưa có cổng nên không sinh được khoản `FAILED`). Nguyên nhân đều ở bộ chạy thử: thiếu 5 kịch bản dữ liệu, kỳ vọng còn theo mock (mã `XE-01`, token giả, điểm 45%, VNPay) và kịch bản cũ bỏ bước ngày sinh, thu tiền thuê. Không sửa mã sản phẩm.
- Gói chạy đã sửa: `review-p8-local-01-01-2027-v3.zip` (chỉ dùng local, không commit); cách chạy như gói 15/12.
- Đã sửa tiếp trong ngày: TN-16 chọn xe theo biển số và tự điền đơn đang thuê; người trả xe ghi ở TN-08 (`docs/uiux/lich-su-thong-nhat.md`, mục người trả xe). Bộ chính chạy lại đạt 122/122, loại 6 ca thuộc cổng thanh toán và AI.

## Điểm tiếp tục 15/12/2026 · Review API nối với giao diện

Nhánh `main`, HEAD `ef53718`, có nhiều thay đổi chưa commit từ trước. Đọc [AGENTS.md](AGENTS.md), [kết quả và các ca chưa qua](review-p8-15-12-2026.md), [bảng 148 thao tác API và 128 ca trình duyệt](review-p8-api-15-12-2026.md). Người dùng yêu cầu tập trung vào API đang kết nối với năm ứng dụng, bỏ đối chiếu Figma. Đợt review không sửa thêm mã sản phẩm. Không hoàn tác thay đổi của nhóm.

- Hai P1 đã sửa và kiểm lại trên Chrome với NestJS, PostgreSQL và MinIO. Tìm đơn từ 3 ký tự qua `GET /rental-orders?q=…&status=CONFIRMED`, ưu tiên điện thoại, giữ nguyên hợp đồng. Nháp cũ nhận 412 sau phát sinh, tải lại thấy 10.890.000 đ, H03 chuyển đúng số mở két. Không cần mở lại quyết định tra cứu.
- Đã tìm thấy nơi gọi cho 144/148 thao tác. Ghi nhận 101 từ trình duyệt trong lượt này, 100 có 2xx. Lượt đầy đủ trên API thật qua 109/128, có 19 ca cần phân loại. Đã kiểm bổ sung nhiều ca trong số này, chưa chạy lại nguyên bộ sau điều chỉnh. Không dùng số E2E mock để kết luận nghiệm thu.
- **Việc đầu tiên phiên sau** là đọc các dòng dấu — trong phụ lục, ưu tiên ca 59, 61, 75–79. Dựng công nợ, đề xuất sự cố, cờ bảo dưỡng bằng fixture thật. Thay mã mẫu, Bearer giả và dữ liệu ảnh mẫu bằng dữ liệu từ API. Kiểm tiếp vòng xử lý ngoại lệ biên bản, quyết định sự cố, xóa nợ và quản lý đội xe. Chạy lại bộ đầy đủ, đối chiếu phản hồi và ghi số thực tế. Chưa duyệt sửa các P2, thay đổi DTO, mock hay OpenAPI.
- Phát hiện cần giữ khi kiểm lại gồm 3 màn chỉ lấy 100 bản ghi đầu, khôi phục xe chưa kích hoạt trả 409, dự phòng SSE sau 65,6 giây, 403 lặp 4 lần, hợp đồng phân trang audit, enum hoàn cọc và trường nhận null. T-20 có một lần 412 trong bộ backend, chạy riêng qua. Chưa đủ bằng chứng kết luận nguyên nhân.

### P2 đã sửa phía giao diện (15/12/2026, chưa commit, chưa chạy lại trên API thật)

- Phân trang (20 bản ghi/trang, giữ bộ lọc): TN-15 `ops/IncidentListPage.tsx`, QT-04 `admin/ShiftsPage.tsx`. QT-17 `admin/incidents/AssignPage.tsx` phân trang ô chọn (50/trang) và nạp sự cố trong liên kết theo `GET /incidents/{id}`.
- 403, 404 và các 4xx đã rõ nguyên nhân không còn bị thử lại 3 lần: `shouldRetryQuery` trong `packages/api-client/src/error.ts`, dùng ở `main.tsx` của admin, policy, customer, ops (system vốn đã `retry: false`).
- SSE: khi chuyển sang hỏi định kỳ, bắn một lượt làm mới ngay (`packages/api-client/src/events.ts`), nên hộp thư cập nhật khoảng 6 giây sau khi luồng đứt thay vì 65 giây. Cần đo lại trên Chrome với API thật.
- Có test mới cho từng mục. Frontend 414 qua, lint và typecheck sạch.
- D-63 (WI-39) đã làm cả backend và giao diện: `recordedByName`, `verifiedByName` ở chi tiết sự cố (QT-06); `allowedActions` của xe ở `GET /vehicles` và `GET /vehicles/{id}` (QT-10 thêm nút Xác nhận thu hồi); enum `RefundView.reason`; `oneOf` cho `/audit-events`; OpenAPI 3.0.3 và snapshot mới. Backend 325/325, frontend 416 qua. Chưa chạy lại trên Chrome với API thật.

### Kết quả chạy lại trên API thật sau P2 và D-63 (15/12/2026, cùng ngày)

- Bộ chính `real.config.ts`: **113/128 qua** (lượt trước 109/128). 15 ca chưa qua đều là ca cần fixture thật hoặc còn kỳ vọng của mock (VNPay 51, 52; ngưỡng 45% ở 57; công nợ 59; bảo dưỡng 75–79; đề xuất sự cố 61, 62; kịch bản cũ bỏ bước thu tiền 60, 88; hoàn tiền 94, 95). Các ca 58, 90, 125, 127 nay qua.
- Bộ `drill.config.ts`: 19/19 qua sau khi sửa kỳ vọng ca "fleet activate" (xe chưa kích hoạt không còn nút Khôi phục). Đo SSE đứt: hộp thư cập nhật sau 5,9 giây kể từ lúc đặt xe (trước 65,6 giây). 403: 1 GET thay vì 4. 101 sự cố và 101 biên bản: có nút trang sau, bản ghi thứ 101 chọn được ở QT-17, ô người thực hiện không bị khóa.
- Gói đã chỉnh: `review-p8-local-15-12-2026-v2.zip` (nguồn thử, không có nhật ký). Chỉ dùng local, không commit.

### Chạy lại cục bộ

Đã tắt máy chủ thử và lưu [bộ chạy tạm](review-p8-local-15-12-2026.zip) để tránh phải dựng lại từ đầu. Chỉ dùng local với dữ liệu thử, không commit gói hoặc đưa vào bản phát hành. Gói gồm 3 tệp trong `backend/test/p8-*.ts` và thư mục `frontend/p8tmp`. Không chứa dữ liệu phiên hay cấu hình .env. Đã kiểm tra Playwright liệt kê 128 ca và 19 ca bổ sung. Gói tổng hợp có chỉnh fixture cho lần chạy tiếp, chưa chạy toàn bộ sau khi đóng gói.

1. Từ gốc, kiểm tra không trùng tên rồi chạy `Expand-Archive -LiteralPath .\review-p8-local-15-12-2026.zip -DestinationPath .` không dùng Force. Cần Docker, Chrome và các phụ thuộc đã cài. Trong `frontend` chạy `pnpm build` ở chế độ thật.
2. Cửa sổ 1 trong `backend` chạy `pnpm vitest run test/p8-review-temp.test.ts --reporter=verbose`. Chờ `P8 READY`. Vitest giữ môi trường tối đa 60 phút. Chỉ dùng Testcontainers riêng, không trỏ reset vào dữ liệu dev. Không chạy bộ backend chung khi còn tệp giữ máy chủ này.
3. Cửa sổ 2 trong `frontend` chạy `node p8tmp/serve3.cjs`. API cổng 34500, điều khiển fixture 34501, năm giao diện 34511–34515 trên 127.0.0.1. Không đổi cổng riêng lẻ vì kiểm tra Origin khi refresh.
4. Cửa sổ 3 trong `frontend` chạy tuần tự `pnpm exec playwright test -c p8tmp/drill.config.ts` và `pnpm exec playwright test -c p8tmp/real.config.ts`. Dùng `-g "P1 browser"` để chỉ kiểm hai P1. Mỗi ca reset cùng CSDL thử. Ghi nhận HTTP trong `p8tmp/http.log`, kết quả bộ chính trong `p8tmp/p8tmp/real.json`. Bản sao còn các kỳ vọng của mock nên sẽ có ca chưa đạt.
5. Dừng bằng hai lệnh PowerShell `Invoke-RestMethod -Method Post http://127.0.0.1:34511/_finish` và `Invoke-RestMethod -Method Post http://127.0.0.1:34501/stop`. Chờ Vitest thoát để dọn container. Tách tệp thử khỏi thư mục nguồn trước khi lint và chạy bộ chung. Giữ riêng thay đổi nếu có chỉnh fixture.

## Lịch sử ngày 13/12/2026

Mã nền ở commit `4b17ea6`, cộng các sửa đổi **chưa commit** ở mục ngay dưới.

## Rà soát và sửa sau khi chạy với back-end thật (13/12/2026, sau 4b17ea6, chưa commit)

Người dùng ủy quyền chốt các điểm còn mở theo thông lệ hệ thống tương tự. Quyết định: `09` ADR-02, D-35, D-55 đến D-61, Q-09; lý do ở `DACN/quyet-dinh-13-12-2026.md`.

- Chạy back-end thật (Docker Compose dev, `seed:dev`) với ứng dụng khách và Quản trị bằng kịch bản Playwright. Xác nhận và sửa: trang chủ khách trắng vì thiếu `openHours` (dùng `VITE_BRANCH_OPEN_HOURS`, D-30); QT-16 thiếu `location`, `violationCode`, `dueAt`; QT-17 sai thân lệnh và `GET /incidents?status=A,B` không trả gì (D-59, D-60). Sau sửa ba màn chạy được. Mock và `14` (F-40, F-41, F-45) cập nhật theo.
- Back-end thêm D-56 (thiếu phụ kiện báo quản lý) và D-57 (nhắc trước N ngày hết hạn giấy tờ). Không đổi lược đồ, không đổi snapshot OpenAPI.
- Giao diện sửa bốn lỗi ghi nhận ngày 11/12: màu liên kết `.link` đưa vào `packages/ui`; ô tham số chỉ ghi "Giá trị" (tên ở `aria-label`); `DataTable` cuộn ngang, nút thao tác xuống dòng; thẻ KPI không tô màu khi chưa có kỳ trước.
- Kiểm (một lần, Linux, PostgreSQL 16): back-end `pnpm test` 307/307 trong 28 tệp, typecheck, lint đạt; front-end typecheck, lint, build đạt, unit 350 đạt 4 bỏ qua, E2E với mock 123/123, PWA 5/5, `demo-api` `demo.js --auto` chạy hết. Chưa chạy trên Windows.
- Còn lại: bộ máy FSM khai báo (ADR-02) chưa có; chưa kiểm đầu cuối trọn luồng với back-end thật; snapshot OpenAPI chờ duyệt chéo (D-61).
- Tệp đổi: `backend/src/modules/incident/incident.service.ts`, `backend/src/modules/inspection/readiness.service.ts`, `backend/test/incident.test.ts`, `backend/test/readiness.test.ts`, `demo-api/extra-admin.js`, `demo-api/README.md`, `docs/backend/09`, `docs/backend/14`, `CLAUDE.md` (số màn Figma), các màn `AssignPage`, `TrafficViolationPage`, `HomePage`, `ParamsPage`, `AccountsPage`, gói `reports/KpiCard`, `ui/DataTable`, `ui/styles.css` và test liên quan.

## Sửa D-49 và thêm D-54 (13/12/2026, sau 7005f17)

- D-49: `actual_return_at` là `occurred_at` của sự cố mất xe, phí trễ dừng ở đó. Tiền thuê đã chốt không đổi.
- D-54: mốc km chỉ đặt lại sau lệnh định kỳ (lệnh V08 không sự cố được đánh dấu `repair` trong lưu vết). Chưa có thì lấy ODO lúc V01, rồi lúc tạo xe; xe không có lưu vết thì chưa bật cờ. "Bảo dưỡng ngay" chỉ cho xe `AVAILABLE`. Thay các mô tả ở mục dưới. Mock chưa đổi theo.

## Cờ bảo dưỡng và xe mất (13/12/2026, sau a25e47e)

- Đã nối API thật với Hộp thư, chi tiết xe và kiểm tra sẵn sàng. Cờ `DUE` tính từ ODO lần hoàn tất gần nhất, dùng 0 nếu chưa có mốc. Ngưỡng là 3.000 km cho xe hai bánh và 5.000 km cho ô tô. Lệnh hẹn tương lai ẩn cờ, đến giờ thì lệnh chặn C5. Không cần migration.
- D-49 thực hiện tại I04. ROM chọn Điều chỉnh, xác nhận xe mất không thu hồi được và nhập lý do. Gửi `unrecoverable: true` cùng `blocksOperation: true`. Chỉ áp dụng cho sự cố mất xe đúng V06 chưa thu hồi. Tính phí trễ đến khi chốt, R10/R11 rồi R12 không qua biên bản nhận lại, quyết toán cọc và ghi nợ phần vượt. Chặn V14, giữ V16 độc lập theo TC-VEH-017 kể cả khi đã thanh lý trước I04.
- Chưa làm VNPay, email, mô hình thật, dự báo nhu cầu và cấu hình dịch vụ ngoài. Các ghi chú dưới đây là lịch sử trước lượt này.

## Điểm dừng cho phiên sau (13/12/2026)

- Đã làm xong năm nhóm người dùng duyệt (bàn giao ca; phân công, vi phạm, quá hạn V; gia hạn; dòng thời gian, đánh giá, nhắc nợ, báo cáo; sự kiện đẩy). Đã commit trên nhánh `feat/backend-operations`, chưa push (người dùng tự push). Cần review. Các dòng "chưa commit" ở mục cũ bên dưới ghi theo thời điểm đó.
- Còn `[PROPOSED]`: `00` mục 5.9 đến 5.13.
- Còn thiếu so với giao diện: VNPay (`/payments`), `/integrations`, `/demand-forecasts`, `cleaning-checklist` (đã bỏ theo C-82), `/refunds/{id}/complete` (F-10). Thêm email, LLM, RP-02 thật, cờ đến hạn, D-49. Nhóm VNPay, email, mô hình cần khóa hoặc môi trường thử.
- Chưa chạy front-end với back-end thật (P8). Việc lệch ở `14` F-38 đến F-43.

## Năm nhóm ngày 13/12/2026

- Xem `00` mục 5.13. `pnpm lint`, `pnpm typecheck`, `pnpm build`, `git diff --check` đạt; `pnpm test` 299/299 trong 28 tệp (PostgreSQL 16). Snapshot OpenAPI 145 thao tác, chờ duyệt. Chưa chạy trên CSDL phát triển. Các tác vụ định thời mới được kiểm bằng gọi thẳng hàm.

## P7 lớp 1 ngày 13/12/2026

- Xem `00` mục 5.12. `pnpm lint`, `pnpm typecheck`, `pnpm build`, `git diff --check` đạt; `pnpm test` 290/290 trong 27 tệp. Snapshot OpenAPI 124 thao tác, chờ duyệt. Chưa chạy trên CSDL phát triển hay với front-end.

## P6 lớp 5 ngày 13/12/2026

- Xem `00` mục 5.11. Không đổi lược đồ, không sửa front-end.
- `pnpm lint`, `pnpm typecheck`, `pnpm build`, `git diff --check` đạt; `pnpm test` 286/286 trong 26 tệp (PostgreSQL 16). Snapshot OpenAPI 118 thao tác, chờ duyệt. Chưa chạy trên CSDL phát triển hay với front-end.
- Chưa làm: vi phạm giao thông, phân công (C-77), cờ đến hạn theo km, cảnh báo quá hạn V, D-49, Hộp thư quyết định. Tác vụ đóng sự cố mới kiểm bằng gọi thẳng hàm.

## P6 lớp 4 ngày 13/12/2026

- Xem `00` mục 5.10. Không đổi lược đồ, không sửa front-end.
- `pnpm lint`, `pnpm typecheck`, `pnpm build`, `git diff --check` đạt; `pnpm test` 283/283 trong 26 tệp, gồm T-63 đến T-68. Snapshot OpenAPI 115 thao tác, chờ duyệt.
- Tác vụ lịch bảo dưỡng chạy mỗi 5 phút khi bật worker; mới kiểm bằng cách gọi thẳng hàm.
- Chưa làm: cờ đến hạn theo km, Hộp thư quyết định. Chưa chạy trên CSDL phát triển.

## P6 lớp 3 ngày 13/12/2026

- Đã làm `POST /incidents/{id}/decision`, D08, D13, phân công, thông báo khách, `decision` và `allowedActions` ở chi tiết sự cố, C4 cho phương án chặn khai thác. Xem `00` mục 5.9, `09` D-52, `14` F-32. Không đổi lược đồ.
- Kiểm trên Windows, Docker, PostgreSQL 16: `pnpm lint`, `pnpm typecheck`, `pnpm build`, `git diff --check` đạt; `pnpm test` 274/274 trong 25 tệp (362 giây). Ba ca mới trong `test/proposal.test.ts` (T-07, T-12, T-52, D07, D13).
- Snapshot OpenAPI có 105 thao tác, chờ duyệt. Front-end chưa sửa và chưa chạy; ngăn "Điều chỉnh" của QT-06 cần sửa trước khi nối back-end thật (F-32). Chưa chạy trên CSDL phát triển.
- Chưa làm: T-53 bằng test riêng, I05 đến I07, D-49, hoàn tất phân công, Hộp thư quyết định.

## Review P6 lớp 1 và 2 ngày 13/12/2026

- Phiên mới đã review mã P6 lớp 1, 2 và đối chiếu năm thao tác sự cố trong snapshot OpenAPI (đường dẫn, mã phản hồi, header, DTO) với mã: khớp. Người dùng vẫn cần duyệt.
- Sửa hai lỗi, mỗi lỗi có test fail trước khi sửa (`backend/test/proposal.test.ts`):
  - D-51: đèn, lốp hỏng được K05 ghi ở `NGOAI_THAT` nên mức nền là Trung bình, không chặn. Nay tính vào nhóm an toàn. Mục hư hỏng lấy từ mô tả sai lệch (`NHÓM.MỤC`) vì ảnh chỉ gắn theo nhóm.
  - Họ tên chứa `{` hoặc `}` làm `redact` ném lỗi, tác vụ RP-01 hỏng và sự cố kẹt ở `VERIFIED`.
- Kết quả: `pnpm lint`, `pnpm typecheck`, `pnpm build`, `git diff --check` đạt; `pnpm test` 271/271 trong 25 tệp. Chưa commit, chưa push.
- Còn lại, chưa sửa:
  - Tác vụ `rp01.propose` hết lần thử lại hoặc nằm chờ quá 24 giờ (worker tắt) thì sự cố kẹt ở `VERIFIED`, chưa có lệnh hay tác vụ quét để chạy lại. `[PROPOSED]` thêm tác vụ quét cùng nhóm với cảnh báo quá hạn V.
  - `description` và `findings` chưa giới hạn độ dài (đổi hợp đồng, cần duyệt).
  - Sự cố NVVH tự ghi không có mục hư hỏng có cấu trúc nên hỏng phanh, đèn, lốp ghi tay chỉ ra mức nền `DAMAGE` thường.

## P6 lớp 2 ngày 13/12/2026

- Đã triển khai I02, hàng đợi RP-01 và I03 theo D-50, D-51. Bản gốc nằm trong lưu vết I02. NVVH và ROM đúng chi nhánh xem kết quả xác minh ở chi tiết sự cố. Đề xuất dùng đầu vào đã che thông tin cá nhân và có mức nền khi AI không dùng được. Xem `00` mục 5.8, `14` F-30 và F-31.
- Khi cập nhật môi trường đã có, chạy `pnpm build` rồi `pnpm db:migrate` bằng tài khoản chủ CSDL theo README để cài hàng đợi `rp01.propose`. Cần bật worker để thực hiện I03. Không có migration mới. Chưa chạy trên CSDL phát triển của người dùng.
- Chỉ thử mô hình giả qua adapter LOCAL. Chưa kiểm tra mô hình thật, độ trễ hoặc độ bao phủ khi che tên tự do. Chưa làm I04, tiền hoặc D-49. Chưa commit, chưa push.

## P6 lớp 1 ngày 13/12/2026

- Đã triển khai ghi nhận I01 và đọc danh sách, chi tiết sự cố. Khách báo theo đơn đang thuê của mình. NVVH báo theo đơn hoặc xe. NVVH và ROM tra cứu theo chi nhánh, có hạn xác minh dựa trên V khi ghi. Đã kiểm tra ảnh, giới hạn sáu tệp, phát lại cùng khóa và liên kết với V06.
- Xem `00` mục 5.7 về các điểm `[PROPOSED]` cần xác nhận và `14` F-29 về tích hợp giao diện. Chưa có I02, RP-01, cảnh báo quá hạn V hay Việc hôm nay. Không triển khai tiền hoặc D-49. Quy tắc P5 giữ cọc khi có sự cố mở vẫn áp dụng.
- Chưa commit, chưa push. Kết quả kiểm tra ở mục 5.

## Review độc lập P5 và sửa (13/12/2026)

- Đã review độc lập P5 và sửa các điểm dưới đây trong bản làm việc. Chưa commit, chưa push. Sau đó người dùng duyệt riêng lớp đầu P6 về sự cố.
  - Nhận lại xe thu hồi: khoảng đệm quay vòng tính từ lúc NVVH nhận xe, phí trễ và `actual_return_at` vẫn theo lúc ROM xác nhận thu hồi. Test mới trong `return.test.ts` (fail với mã cũ).
  - D-45: ROM hủy không chi từ két ca khác; để `REFUND_PENDING`, NVVH chi bằng `purpose = RENTAL_REFUND`. Bỏ `ShiftsService.anyOpen`.
  - K07 đi đúng từ `RECORDED`: báo quản lý chốt lại biên bản (K02); đang chờ ROM thì không phản đối lại được.
  - D-48 đọc `TERMS_SUBSTITUTION_VERSIONS` theo môi trường và kiểm phiên bản trên hợp đồng đã ký (`confirmed_at`). Không cấu hình thì hợp đồng đã ký chỉ được đổi cùng mẫu. Xem `08` mục P8 trước khi phát hành.
  - So sánh mã đơn dạng `uuid` trong truy vấn lưu vết; nhãn "Chưa đánh giá" cho `UNASSESSED` ở front-end.
- Lần kiểm trước trong môi trường riêng đạt 243 test ở 22 tệp với PostgreSQL 16. Chưa chạy được `storage.test.ts` vì thiếu Docker. `tsc` và ESLint back-end đạt, snapshot OpenAPI đã cập nhật. Kết quả chạy lại ở mục 5.
- Đối chiếu phụ lục ngày 13/12/2026 thấy TC-VEH-044 đã sửa thành R11 (BE-C16) và có TC-VEH-047. D-49 vẫn là `[PROPOSED]`, chưa triển khai. P6 cần xử lý xe mất không thu hồi được tại I04.

## Rà soát P5 ngày 12/12/2026

- Đã rà soát các bản sửa P5, tập trung vào lớp 5c, D-46 đến D-48 và OpenAPI. Chờ review độc lập trước khi duyệt P6. Chưa commit, chưa push.
- Tái hiện trên PostgreSQL trường hợp hai đơn khác giờ dùng chung xe. K01 của đơn sau trả 201 khi xe đang giữ cho đơn trước. Đã bổ sung `backend/src/modules/fleet/vehicle-reservation.ts` để K01 bàn giao, V04 và V03 đối chiếu đơn của lần V02 gần nhất. Nếu thiếu lưu vết V02 thì không cho lập biên bản, giao hoặc giải phóng xe theo đơn. V13 vẫn xử lý giấy tờ hết hạn.
- V16 trả 409 khi ROM đã xác nhận thu hồi và đơn đang chờ V05. Xe mất chưa thu hồi vẫn được thanh lý theo TC-VEH-017. Ghi việc giao diện tại `14` F-25.
- Đã đối chiếu chương 4 và phụ lục LaTeX bên ngoài kho. V05, V14, endpoint thu hồi và TC-VEH-044 đến 046 đã có. TC-VEH-044 ghi R10 cho đơn OVERDUE, khác bảng FSM (R11). Xem `01` BE-C16. Không sửa báo cáo.

## Bàn giao trước khi rà soát ngày 12/12/2026

- Đã triển khai P5 lớp 5c và hai quyết định bổ sung D-47, D-48. Chưa commit, chưa push. Giữ các thay đổi tài liệu từ trước. Hai tệp mã mới chưa được Git theo dõi là `backend/src/modules/fleet/vehicle-recovery.ts` và `backend/src/platform/terms-versions.ts`.
- V06 nhận sự cố sẵn có hoặc tạo I01 khi chỉ gửi lý do. ROM xác nhận bằng `POST /vehicles/{id}/recover` kèm If-Match. V05 kiểm đúng lần V06 của đơn, R10/R11 và phí trễ dùng thời điểm thu hồi. V14 bị chặn khi còn lượt thuê. Chưa triển khai xử lý chi phí sự cố của P6.
- GD-03 tra cặp `(policy_id, version_no)` theo hợp đồng đã ký. Dữ liệu mẫu mới dùng UUID cố định. Đã ghi checklist ở `docs/backend/08` mục P8. Đã bổ sung nhãn 422 trong `frontend/packages/domain/src/errors.ts` và test QT-14. Người dùng tự sửa báo cáo.
- Đã đạt 10 ca chọn lọc về thu hồi và GD-03, OpenAPI 5/5 (99 thao tác), ESLint và TypeScript back-end. Front-end đạt 9/9 test `orders-shifts.test.tsx`, lint hai tệp đã sửa và typecheck admin, domain. Chưa chạy E2E giao diện với API thật.
- Bản cuối đạt `pnpm test` 243/243 test ở 23 tệp (PostgreSQL 16), `pnpm lint`, `pnpm typecheck`, `pnpm build` và `git diff --check`. Snapshot OpenAPI đã khớp sau khi bổ sung recover.
- Tiếp theo review P5, chờ duyệt trước P6. Các quyết định D-47 và D-48 đã chốt, không cần hỏi lại.

## 1. Mục tiêu và phạm vi

- Xây back-end thật (NestJS, PostgreSQL) thay mock `demo-api/`, theo hợp đồng ở [docs/backend/04](docs/backend/04-hop-dong-api.md) và kế hoạch [08](docs/backend/08-ke-hoach-trien-khai.md).
- Đang ở **sau năm nhóm, chờ review**. Dừng sau mỗi lớp để review.
- Ngoài phạm vi hiện tại gồm các lớp còn lại của P6, D-49, VNPay, gia hạn đơn và P7 đến P8. Front-end chưa nối với back-end thật.

## 2. Đã hoàn thành

Bằng chứng kiểm thử ở mục 5. CI trên `0f80fd6` chưa bao gồm các thay đổi trong bản làm việc. Đường dẫn dưới đây tính từ `backend/`.

| Phần | Nội dung | Mã | Test |
|---|---|---|---|
| P1 Nền tảng | Phiên, phân quyền, lưu vết, idempotency, ETag, hàng đợi, lỗi | `src/platform/`, `src/modules/identity/` | `auth`, `access`, `security`, `me`, `migration`, `triggers`, `pgboss-spike`, `unit` |
| P2 Dữ liệu tham chiếu | Tài khoản, chi nhánh, tham số, điều khoản, đồng ý, mẫu xe, giá, xe, giấy tờ | `modules/identity`, `policy`, `fleet` | `admin`, `policy`, `fleet`, `contract` |
| P3 Đặt xe (trừ gia hạn) | Xe trống, báo giá, hàng đợi giữ lịch, đơn, duyệt, từ chối, hủy, hết hạn giữ chỗ, rủi ro | `modules/rental` (`reservation.*`, `quote`, `orders`, `risk*`) | `rental`, `orders`, `pricing` |
| P4 Cọc, hợp đồng (trừ VNPay) | Ca tối thiểu, thu và hoàn tiền mặt, kho tệp, hợp đồng | `modules/finance`, `files`, `rental/contract.service.ts` | `payments`, `files`, `storage` |
| P5 lớp 1 | V02, K01 đến K03, K06, báo quản lý, ảnh | `modules/inspection/inspection.*` | `inspection` |
| P5 lớp 2 | Khách tại quầy, giấy tờ (mã hóa), tuổi và hạng GPLX, `handover-readiness` | `rental/renter*`, `identity/customer-accounts.service.ts`, `identity-doc.ts` | `renter` |
| P5 lớp 3 | K04 bàn giao (V04, R07), R06 | `rental/handover*`, `order-commands.service.ts` | `handover` |
| P5 lớp 4 | Nhận lại (V05, R09 đến R11), K05, K07, R12, D05 đến D07, D09, R13 | `rental/return*`, `finance/settlement.service.ts`, `modules/incident/` | `return` |
| P5 lớp 5a | Tiền thuê và hoàn tiền thuê (D-42, D-45), công nợ, xóa nợ, danh sách cọc | `finance/payments.service.ts`, `rental-fee.ts`, `deposits.*` | `return`, `handover` |
| P5 lớp 5b | V07 đến V10, V13, C1 đến C6, số km | `inspection/readiness.*`, `modules/maintenance/`, `fleet/vehicles.service.ts` | `readiness` |
| P5 lớp 5c | Đổi xe D-46, V06, xóa ảnh BR-P13 | `rental/order-commands.service.ts`, `inspection/readiness.service.ts`, `files/files.service.ts` | `readiness`, `renter` |
| P6 lớp 1 | I01, danh sách và chi tiết sự cố, ảnh, hạn V | `modules/incident/`, `files/files.service.ts` | `incident` |
| P6 lớp 2 | I02, RP-01 và I03, đọc đề xuất | `modules/incident/`, `modules/ai/`, `platform/queue.ts` | `incident`, `proposal` |
| Năm nhóm 13/12 | Bàn giao ca, phân công, vi phạm, gia hạn, báo cáo, SSE | `finance/handovers.*`, `incident/assignments.*`, `violations.*`, `rental/extension.service.ts`, `workspace/` | `operations` |
| P7 lớp 1 | Hộp thư, Việc hôm nay, Thông báo | `modules/workspace/` | `workspace`, `proposal` |
| P6 lớp 5 | Khiếu nại I05 đến I07 | `incident/dispute.service.ts`, `finance/settlement.service.ts` | `proposal` |
| P6 lớp 4 | Lệnh bảo dưỡng M01 đến M08, lịch giữ, chọn người | `modules/maintenance/`, `identity/assignable-users.controller.ts` | `maintenance`, `proposal` |
| P6 lớp 3 | I04, D08, D13 | `modules/incident/decision.service.ts`, `finance/settlement.service.ts` | `proposal` |

OpenAPI có 145 thao tác trong `backend/openapi/openapi.json`.

## 3. Việc dang dở và thay đổi chưa commit

**Chưa commit:** P6 lớp 1 đến 3, P5 lớp 5c, các bản sửa sau review, cấu hình mẫu, test, snapshot OpenAPI, nhãn giao diện và tài liệu D-45 đến D-51.

**Lớp 5c đã triển khai và review. Snapshot OpenAPI còn chờ duyệt độc lập.**

| Hạng mục | Ghi chú |
|---|---|
| Đổi xe: `GET /rental-orders/{id}/vehicle-swap-options`, `POST .../vehicle-swap` (V03) | QT-14, D-46 và D-48. Đối chiếu cặp mã chính sách và số phiên bản đã ký với biến môi trường `TERMS_SUBSTITUTION_VERSIONS` |
| `POST /vehicles/{id}/out-of-service` (V06) | Xe đang thuê bị tạm giữ, mất. `05` mục Vehicle; `ops` TN-16b gửi kèm `incidentId`. Chỉ gửi lý do thì tạo I01 trong cùng giao dịch (TC-VEH-007) |
| `POST /vehicles/{id}/recover` và V05 (D-47) | ROM xác nhận thu hồi xe cùng đơn V06. NVVH nhận lại qua R10/R11. Phí trễ tính đến thời điểm ROM xác nhận. V14 chặn đơn còn mở. |
| Tác vụ xóa ảnh giấy tờ (BR-P13) | Đọc view `v_identity_document_retention`; `06` mục 4 |

**Phần của quyết định đã chốt nhưng để phase sau:** T-53 (chưa có test riêng); T-50 phí gia hạn (cùng gia hạn); T-47 và nửa sau T-44 (P7, Việc hôm nay và Hộp thư).

## 4. Quyết định và đề xuất đang áp dụng

Danh sách đầy đủ: [docs/backend/09](docs/backend/09-quyet-dinh-va-van-de-mo.md). Kiến trúc: [00 mục 2](docs/backend/00-tong-hop-va-nguyen-tac.md). Các quyết định mà mã P5 dựa vào:

| Mã | Quyết định | Lý do |
|---|---|---|
| D-05 | `PUT /inspections/*` miễn `If-Match`, bắt `Idempotency-Key` | Gửi từ hàng đợi ngoại tuyến, client không có ETag mới |
| D-40 | Số giấy tờ mã hóa tất định (AES-256-GCM, IV từ HMAC); máy chủ tính tuổi, hạng | Tìm được theo số mà không thêm cột; nhân viên không tự xác nhận điều kiện |
| D-41 | R06 bỏ qua đơn khách đã tới quầy | Không tịch thu cọc khi khách đang có mặt |
| D-42 | Thu tiền thuê trước khi giao xe (`order_charge` `OTHER`) | FR-33; cọc còn nguyên để bảo đảm; không đổi ERD |
| D-43 | Còn sự cố mở thì giữ toàn bộ cọc | Chưa biết mức khấu trừ |
| D-44 | Mức năng lượng gửi kèm lệnh kiểm tra sẵn sàng | ERD không có cột lưu |
| D-45 | `[PROPOSED]` NVVH hủy thì hoàn từ ca của mình trong R05. ROM hủy thì để `REFUND_PENDING` cho NVVH chi sau bằng `RENTAL_REFUND`. | Ghi đúng két và người thực chi |

Cách làm đáng biết trong mã:

- Ảnh ở `PENDING_UPLOAD` tới khi nội dung được đọc và có checksum (ràng buộc CSDL). Việc đọc kho nằm **ngoài** giao dịch: K02 đọc trước `db.run`; K04 đọc trong `SignatureUploadedGuard` vì interceptor idempotency bọc cả handler trong giao dịch.
- D14 và D09 do tác vụ quét mỗi phút làm, không làm ngay trong lệnh thu nợ, để module `finance` không đổi trạng thái đơn.
- Đơn được đổi trước xe khi nhận lại, vì trigger đổi chi nhánh xe đọc `actual_return_at`.

## 5. Lệnh và kết quả kiểm tra gần nhất

P6 lớp 2, ngày 13/12/2026 trên Windows, Docker và PostgreSQL 16

- `pnpm lint`, `pnpm typecheck`, `pnpm build` và `git diff --check` đạt. `pnpm openapi` đạt 5/5, snapshot 104 thao tác, chờ duyệt độc lập.
- `pnpm test` đạt 269/269 trong 25 tệp (387,45 giây). T-57 đến T-60 và T-62 kiểm quyền, bản gốc và bản đã che, mức nền, C4 và bất biến xe, tiền. Có kiểm tra xác minh đồng thời, hủy giao dịch và phản hồi AI sai lược đồ.
- Trong lúc bộ đầy đủ chạy, đã bổ sung trường hợp tên không dấu và UUID chữ hoa ở V06. Sau chỉnh sửa, chạy lại ESLint, TypeScript cho cả kiểm kiểu và build, cùng `pnpm vitest run test/proposal.test.ts` đạt 17/17.

P6 lớp 1, ngày 13/12/2026 trên Windows, Docker và PostgreSQL 16:

- `pnpm lint`, `pnpm typecheck`, `pnpm build`, `git diff --check` đạt. `pnpm openapi` đạt 5/5, snapshot 102 thao tác. Chưa duyệt độc lập snapshot.
- `pnpm test` đạt 252/252 trong 24 tệp (308 giây). Bảy ca ở `test/incident.test.ts` kiểm quyền theo đơn và chi nhánh, phát lại, UUID ngoại tuyến, V06, quá hạn và trả xe, ảnh dùng đồng thời, dọn tệp khi kho lỗi, hạn V khi đổi chính sách và phân trang.
- Test I01 dùng PostgreSQL thật và kho ảnh trong bộ nhớ. Test riêng của bộ lưu trữ dùng MinIO. Chưa chạy E2E giao diện với API sự cố.

Ngày 13/12/2026, kiểm tra lại bản làm việc sau review P5 trên Windows với Docker:

- Back-end đạt `pnpm test` 245/245 ca trong 23 tệp (349 giây), gồm PostgreSQL 16, `storage.test.ts` trên MinIO và kiểm tra snapshot OpenAPI (99 thao tác). `pnpm exec eslint .` và `pnpm exec tsc -p tsconfig.json --noEmit` đạt.
- Front-end đạt `pnpm --filter @vehicleops/domain typecheck`. Kiểm tra trực tiếp `severityPresentation` và `priorityPresentation` với `UNASSESSED` đều nhận “Chưa đánh giá” và `neutral`. Chưa kiểm tra trên màn hình hoặc chạy E2E.
- Đã đối chiếu D-45, D-48, D-49 và F-26 đến F-28. `git diff --check` đạt. Chưa kiểm tra cấu hình GD-03 trên môi trường phát hành.

Sau rà soát ngày 12/12/2026, bản làm việc trên Windows và PostgreSQL 16 qua Testcontainers:

- Trước khi sửa V02, ca hồi quy trong `test/handover.test.ts` nhận 201 thay vì 409. Sau khi sửa, đơn sau bị từ chối lập biên bản, hủy đơn sau không giải phóng xe và đơn trước vẫn lập được biên bản.
- Bản cuối đạt `pnpm test` 245/245 trong 23 tệp (319 giây), gồm kiểm tra V16 trước và sau thu hồi, mã R10/R11 trong lưu vết và snapshot OpenAPI (99 thao tác). `pnpm lint`, `pnpm typecheck`, `pnpm build` và `git diff --check` đạt. Không đổi endpoint hay DTO trong lượt rà soát này.
- Chưa chạy lại front-end, E2E hoặc kiểm tra trên môi trường phát hành GD-03.

Kết quả lớp 5c trước khi bổ sung D-47 và D-48 ngày 12/12/2026 trên Windows, Docker và PostgreSQL 16:

- `pnpm test` đạt 237/237 trong 23 tệp. Riêng `readiness` và `renter` đạt 21/21 với ca đổi xe sau ký, giá thấp hơn, kiểm GPLX, ký biên bản mới, V06 và thử lại sau lỗi kho ảnh.
- `pnpm openapi` đạt 5/5, snapshot có 98 thao tác. `pnpm lint`, `pnpm typecheck`, `pnpm build` và `git diff --check` đạt.
- BR-P13 dùng kho tệp trong bộ nhớ khi kiểm thử. Tác vụ khóa truy cập bằng `deleted_at` trước khi xóa ngoài giao dịch. Lần quét sau thử lại nếu thiếu lưu vết hoàn tất. Chưa xác minh chu kỳ 24 giờ trên MinIO thật.

Bản làm việc sau khi sửa ba điểm P5, kiểm ngày 12/12/2026 trên Windows, Docker và PostgreSQL 16:

- Trước khi sửa, bốn ca kiểm thử tái hiện lỗi phân bổ, R05, R06 và thiếu dấu vết đơn cần đổi xe ở V13.
- Sau khi sửa, `pnpm test` đạt 233/233 test trong 23 tệp. Chạy riêng `test/rental.test.ts`, `test/handover.test.ts`, `test/readiness.test.ts` đạt 30/30.
- `pnpm lint`, `pnpm typecheck`, `pnpm build` đều đạt.

Lệnh chạy ứng dụng: [AGENTS.md](AGENTS.md) mục Lệnh. Chạy ngày 12/12/2026 trên commit `0f80fd6`, Windows, Docker:

| Nơi | Lệnh | Kết quả |
|---|---|---|
| `backend/` | `pnpm lint`, `pnpm typecheck`, `pnpm build` | Đạt |
| `backend/` | `pnpm test` | 23 tệp, 230 test đạt (khoảng 5 phút) |
| `frontend/` | `pnpm typecheck`, `pnpm lint`, `pnpm build` | Đạt |
| `frontend/` | `pnpm test` | 307 đạt, 4 bỏ qua (test tích hợp cần `DEMO_API_URL`) |
| `frontend/` | `pnpm e2e` | 114/114 đạt (với mock API) |
| `frontend/` | `pnpm e2e:pwa` | 5/5 đạt |
| GitHub Actions `backend` | lint, typecheck, test | `success` cho `0f80fd6` và ba lần đẩy trước |

## 6. Lỗi đã biết và điểm chưa xác minh

**Ba điểm đã tái hiện trên PostgreSQL và xử lý trong bản làm việc:**

1. Cả tra cứu xe trống và hàng đợi phân bổ đều loại xe `MAINTENANCE`. Lịch bảo dưỡng có thời điểm bắt đầu và kết thúc thuộc P6.
2. Khi R05 hoặc R06 giải phóng xe `RESERVED`, hệ thống khóa xe và kiểm giấy tờ bằng cùng hàm với trigger. Giấy tờ còn hạn thì chuyển V03, hết hạn thì chuyển V13. Đơn kết thúc và lịch giữ được giải phóng trong cùng giao dịch.
3. V13 ghi mã các đơn `CONFIRMED` còn gắn với xe vào lưu vết và tạo thông báo `VEHICLE_SWAP_REQUIRED` tham chiếu từng đơn cho quản lý chi nhánh. Đơn vừa hủy hoặc vừa chuyển `NO_SHOW` không nằm trong danh sách. Thao tác đổi xe thực tế thuộc lớp 5c.

**Hành vi tạm (`[PROPOSED]`), cần người dùng hoặc nhóm xác nhận** (chi tiết ở `00` mục 5.6):

- D-45 cần xác nhận quy tắc hủy tại quầy cho khách đã trả tiền thuê và quy trình chi khoản chờ hoàn sau khi ROM hủy.
- Phí trễ tạo lúc nhận lại xe, trong khi D-42 và T-49 ghi "tạo ở R12".
- C5 mới chỉ kiểm "không còn lệnh bảo dưỡng đang mở"; cờ chuỗi lệnh chạm L và đến hạn làm ở P6.
- C4 bỏ qua vi phạm giao thông.
- Sự cố do Hệ thống ghi có mức độ `UNASSESSED`.

**Chưa làm vì thiếu dữ liệu:** phí bù nhiên liệu, pin, phụ kiện (BR-P08, chưa có biểu phí).

**Chưa xác minh:**

- Chạy back-end đã build trên Docker Compose dev sau các thay đổi P5 (test dùng container riêng).
- Năm ứng dụng front-end với back-end thật: **không chạy được** khi chưa sửa các việc ở [14](docs/backend/14-viec-front-end.md).
- Các tác vụ định thời được test bằng cách gọi thẳng hàm, chưa chạy theo chu kỳ thật.
- Snapshot OpenAPI chưa được người không viết module duyệt.
- Báo cáo LaTeX đã cập nhật theo D-40 đến D-45 hay chưa: chưa kiểm.

**Việc treo từ trước:** danh sách mật khẩu phổ biến còn khoảng 80 mục; các câu hỏi mở ở `00` mục 4.2 và ERD-14, 17, 19, 21 ở [10](docs/backend/10-erd-discrepancy-register.md).

## 7. Bước tiếp theo

1. Người dùng review P6 lớp 1 đến 3, snapshot OpenAPI và các điểm `[PROPOSED]` ở `00` mục 5.7 đến 5.9.
2. Phần P6 còn lại: vi phạm giao thông, phân công, cờ đến hạn, tác vụ quá hạn V và hết K. Chờ duyệt trước khi làm. Trước khi dùng mô hình thật, xác nhận giao thức LOCAL, dữ liệu đã che và thời gian đáp ứng.
3. Xác nhận các mục `[PROPOSED]` ở mục 6 và D-49. Đối chiếu trình tự I04, R12 và V16 ở TC-VEH-047 với TC-VEH-017 vì P5 vẫn cho thanh lý xe mất chưa thu hồi.
4. Khi phát hành GD-03, thực hiện checklist ở `08` mục P8 và kiểm tra cặp mã chính sách, phiên bản trên môi trường đích.
