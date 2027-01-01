# VehicleOps mock API

Mock server minh họa hợp đồng API ở Mục "Thiết kế API" của báo cáo. Đây **không phải** prototype kỹ thuật PT-1 đến PT-4: dữ liệu nằm trong bộ nhớ, không có PostgreSQL, không có NestJS. Mục đích là cho thấy hành vi của API đúng như thiết kế: mã trạng thái, header, Problem Details và các quy tắc nghiệp vụ.

## Chạy

Cần Node.js 18 trở lên. Không cần `npm install`.

Cửa sổ terminal 1:

```
node server.js
```

Cửa sổ terminal 2:

```
node demo.js          # chạy 9 cảnh, dừng chờ Enter giữa các bước
node demo.js 6        # chỉ chạy cảnh 6 (mỗi cảnh tự reset dữ liệu)
node demo.js --auto   # chạy hết không dừng, để tập dượt
```

Nên chạy trong Windows Terminal hoặc terminal của VS Code để hiển thị màu và tiếng Việt. Nếu cổng 3000 bị chiếm, dùng cổng khác:

```
# PowerShell
$env:PORT=3001; node server.js
$env:API="http://localhost:3001"; node demo.js
```

## Chín cảnh demo

| Cảnh | Nội dung | Điểm cần chỉ ra |
|---|---|---|
| 1 | Đặt xe bất đồng bộ, idempotency | 202 + `Location` + `Retry-After`; gửi lại cùng `Idempotency-Key` nhận cùng `requestId` |
| 2 | Hai yêu cầu cùng lúc cho chiếc xe cuối | Đúng một `SUCCEEDED`; yêu cầu kia `REJECTED` kèm gợi ý mẫu cùng loại |
| 3 | Ngưỡng rủi ro | Khách rủi ro 0,45 thì `PENDING_APPROVAL`, chưa giữ lịch, chưa có cọc, dù tự đặt hay được tạo hộ tại quầy |
| 4 | IPN của VNPay | RspCode 97 (sai chữ ký), 04 (sai số tiền), 00 (thành công), 02 (gọi lặp) |
| 5 | Phân quyền | NVVH khác chi nhánh và khách khác nhận 403 |
| 6 | Giao xe | 422 liệt kê điều kiện; 428 khi thiếu `If-Match`; hai thiết bị cùng bấm thì một 200 (K04, V04, R07), một 412 |
| 7 | Đến muộn, sai trạng thái | ETag cũ 412; hủy đơn đã hủy 409; IPN đến sau khi hết hạn giữ chỗ trả 00 và tạo hoàn tiền |
| 8 | Tách biệt nhiệm vụ, lưu vết | Tạo bản nháp, gửi đi (H02), tự tiếp nhận ca của mình 403, người khác tiếp nhận 200; nhật ký ghi mã chuyển trạng thái |
| 9 | Chính sách, thông báo, sự kiện đẩy | ROM đổi tham số nhận 403; giá trị ngoài miền 400; Giám đốc đổi được và nhật ký chỉ hiện thay đổi chính sách; khách có thông báo kèm `meta.unreadCount` |

## Tài khoản giả lập

Có hai cách xác thực. Cách thứ nhất là token cố định, gửi trong header `Authorization: Bearer <token>`, dùng cho kịch bản demo và test nhanh. Cách thứ hai là đăng nhập thật qua `POST /auth/login` (mục "Xác thực và phiên" bên dưới) bằng email và mật khẩu `Demo@12345`; token cấp qua đăng nhập hết hạn sau 15 phút theo đồng hồ giả lập.

| Token cố định | Email đăng nhập | Vai trò (`aud`) | Ghi chú |
|---|---|---|---|
| `kh1` | `kh1@vehicleops.local` (điện thoại `0900000001`) | Khách hàng KH-1 (`customer`) | Tỷ lệ rủi ro 0,10; đã đồng ý cả bốn mục dữ liệu cá nhân |
| `kh2` | `kh2@vehicleops.local` (điện thoại `0900000002`) | Khách hàng KH-2 (`customer`) | Tỷ lệ rủi ro 0,45 (vượt θ = 0,30); chỉ đồng ý hai mục bắt buộc |
| `nvvh-q1`, `nvvh-q1b` | `nvvh-q1@vehicleops.local`, `nvvh-q1b@vehicleops.local` | NVVH chi nhánh CN-Q1 (`internal`) | Hai nhân viên cùng chi nhánh |
| `nvvh-q3` | `nvvh-q3@vehicleops.local` | NVVH chi nhánh CN-Q3 (`internal`) | Khác chi nhánh |
| `rom1` | `rom1@vehicleops.local` | ROM (`internal`) | Mọi chi nhánh |
| `gd1` | `gd1@vehicleops.local` | Giám đốc (`internal`) | Đổi tham số chính sách; xem báo cáo, nhật ký thay đổi chính sách |
| `it1` | `it1@vehicleops.local` | IT Admin (`internal`) | Xem nhật ký; quản lý tài khoản, cấu hình dịch vụ bên ngoài |
| `rom-nvvh` | `rom-nvvh@vehicleops.local` | Kiêm ROM và NVVH, CN-Q1 (`internal`) | Tài khoản kiêm nhiệm, xem mục "Kiêm nhiệm" |
| `gd-rom` | `gd-rom@vehicleops.local` | Kiêm Giám đốc và ROM, cả hai chi nhánh (`internal`) | Tài khoản kiêm nhiệm |

Dữ liệu mẫu: mẫu VIOS chỉ có XE-01 và mẫu ACCENT chỉ có XE-02, cả hai ở CN-Q1; mẫu VF5 (xe điện) chỉ có XE-03 ở CN-Q3; hai chi nhánh CN-Q1, CN-Q3; cọc 5.000.000 đ; thời hạn giữ chỗ tạm 15 phút; khóa bí mật VNPay giả lập `DEMO_SECRET_KEY`.

## Endpoint bổ sung theo báo cáo

Ngoài các lệnh của tám cảnh đầu, mock có các endpoint giao diện cần (Phụ lục API của báo cáo):

| Endpoint | Ghi chú |
|---|---|
| `GET /rental-orders/{id}` | Có `allowedActions` theo người gọi |
| `GET /rental-orders/{id}/contract`, `GET /rental-orders/{id}/cancellation-quote` | Hợp đồng; số tiền hoàn và mất cọc nếu hủy lúc này (theo H và mức mất cọc) |
| `POST /inspections/{id}/confirm` | Bắt buộc `customerAcknowledged` và `customerSignatureFileId` (chữ ký của khách) |
| `GET /notifications`, `POST /notifications/{id}/read`, `/unread`, `POST /notifications/read-all` | Trả `meta.unreadCount` |
| `GET /events/stream` | Server-Sent Events: `notification.created`, `entity.updated`; nối lại bằng `Last-Event-ID`; tín hiệu duy trì 25 giây |
| `GET, POST /shifts` | ROM tạo ca và xếp NVVH vào ca; NVVH xem ca của mình |
| `GET /policy-parameters`, `GET, PUT /policy-parameters/{key}` | Khách chỉ thấy tham số hiển thị cho khách; chỉ Giám đốc ghi |
| `GET /terms-versions` | Danh sách phiên bản điều khoản, không kèm nội dung (chưa đăng nhập chỉ thấy Hiện hành; khách đã đăng nhập thấy thêm Cũ; Giám đốc, ROM, IT Admin thấy thêm Nháp và Chờ hiệu lực; lọc `?status=`) |
| `POST /terms-versions` | Giám đốc soạn bản nháp `{ kind: "RENTAL_TERMS", content, effectiveFrom }`. 201 kèm `ETag`. 400: `content` rỗng, dưới 20 ký tự hoặc quá 50.000; `effectiveFrom` sai định dạng hoặc ở quá khứ (`MUST_NOT_BE_PAST`, theo ngày Việt Nam) |
| `GET /terms-versions/current` | Công khai, không cần đăng nhập: phiên bản đang hiệu lực kèm `content` (trang đăng ký đọc trước khi đồng ý) |
| `GET /terms-versions/{id}` | Chi tiết kèm `content` và `ETag`; chưa đăng nhập chỉ đọc được bản Hiện hành, khách đã đăng nhập đọc thêm bản Cũ (bản khác trả 404) |
| `PUT /terms-versions/{id}` | Giám đốc sửa bản nháp (`content`, `effectiveFrom`), cần `If-Match`; bản không phải Nháp trả 409 |
| `POST /terms-versions/{id}/publish` | Giám đốc phát hành, cần `If-Match`. Ngày hiệu lực là hôm nay: thành Hiện hành ngay, bản cũ thành Cũ, phản hồi `effect: IMMEDIATE` và `customersToReaccept`; ngày tương lai: trạng thái Chờ hiệu lực (`SCHEDULED`), `effect: SCHEDULED`, tự thành Hiện hành khi đến ngày. Khách đã đồng ý bản cũ thấy `needsReaccept` (KH-02d, KH-03b). Ghi nhật ký `TermsVersion`, Giám đốc xem được ở GD-04 |
| `GET /audit-events` | ROM, IT Admin; Giám đốc chỉ thấy thay đổi tham số và văn bản điều khoản. Lọc `actorId`, `entityType` (nhiều giá trị, phẩy), `from`, `to` (`YYYY-MM-DD`, giờ Việt Nam; sai định dạng 400). Mỗi dòng có `actorName`, `actorRole`. Có `page` hoặc `pageSize` thì trả `{ items, meta }` mới nhất trước (tối đa 100/trang); không có thì trả mảng |

## Xác thực và phiên

Quy ước theo bảng "Quy ước chung của API" của báo cáo: JWT hạn 15 phút trong header Bearer, refresh token trong cookie httpOnly, `aud` phân biệt khách hàng và tài khoản nội bộ. Báo cáo chưa quy định thân phản hồi, nên dạng dưới đây là quyết định của mock; app và `api-client` bám theo.

| Endpoint | Yêu cầu | Phản hồi |
|---|---|---|
| `POST /auth/login` | `{ identifier, password, audience? }`. `identifier` là email hoặc số điện thoại; `audience` (`customer` hoặc `internal`) nếu gửi mà không khớp tài khoản thì trả 401 như sai mật khẩu | 200 `{ accessToken, tokenType: "Bearer", expiresIn: 900, aud, user }` và `Set-Cookie: refresh_token=...; HttpOnly; Path=/api/v1/auth; SameSite=Strict`. `user` cùng dạng với `GET /me` |
| `POST /auth/refresh` | Không có thân; đọc cookie `refresh_token` | 200 `{ accessToken, tokenType, expiresIn, aud }` và cookie mới (xoay vòng: refresh token chỉ dùng một lần). Cookie sai hoặc hết hạn: 401 và xóa cookie |
| `POST /auth/logout` | Không có thân | 204, xóa cookie |
| `POST /auth/register` | `{ fullName, phone, email, password, termsVersion, consents? }` | 201 `{ id, status }`; không tự đăng nhập. 400 theo từng trường; 409 `ACCOUNT_ALREADY_EXISTS`; 422 `TERMS_VERSION_OUTDATED` |
| `POST /auth/password-reset`, `POST /auth/password-reset/confirm` | `{ identifier }`; `{ token, newPassword }` | Yêu cầu luôn trả 202, không tiết lộ tài khoản có tồn tại hay không. Mock không gửi email: lấy token ở `GET /demo/password-reset-token?identifier=` |
| `GET /me`, `PATCH /me` | PATCH kèm `If-Match`; khách sửa được `fullName`, `phone`, `email`; nội bộ chỉ sửa `fullName` | `{ id, role, roles, aud, displayName, email, phone, branchIds, status, version }` và `ETag` |
| `POST /me/password` | `{ currentPassword, newPassword }` | 204; sai mật khẩu hiện tại là 422 `CURRENT_PASSWORD_INCORRECT`; thu hồi mọi refresh token của tài khoản |
| `GET /me/consents`, `POST /me/consents`, `POST /me/consents/{purpose}/withdraw` | POST: `{ purpose | purposes[], termsVersion }` | Bốn mục: `SERVICE_PROCESSING`, `IDENTITY_DOCUMENTS` (bắt buộc), `MARKETING`, `AI_PERSONALIZATION`. Mỗi mục có `accepted`, `needsReaccept`; `meta.requiresAction`. Rút mục bắt buộc khi còn đơn hiệu lực: 422 `ACTIVE_ORDERS_EXIST` kèm `orderIds` |

Giới hạn đăng nhập: sai 5 lần liên tiếp thì trả 429 `RATE_LIMITED` kèm `Retry-After` tăng dần (5, 10, 15 giây...); sai 10 lần thì 403 `ACCOUNT_LOCKED` kèm `lockedUntil` (15 phút). Token hết hạn: 401 với `reason: "TOKEN_EXPIRED"`; thử bằng `POST /demo/clock/advance?minutes=16`. Mock bật CORS với `Access-Control-Allow-Credentials` cho mọi `Origin`, nên trình duyệt ở cổng khác (ví dụ 5173) gọi được cùng cookie.

Mật khẩu: từ 8 ký tự, không bắt buộc tổ hợp ký tự, từ chối mật khẩu phổ biến (400 `TOO_SHORT`, `TOO_LONG`, `TOO_COMMON`).

## Endpoint cho màn khách

Đọc công khai (không cần token; nếu gửi token thì phải hợp lệ): `GET /availability`, `GET /vehicle-models(/{id})`, `GET /price-lists`, `GET /branches`, `GET /policy-parameters(/{key})` (chỉ tham số hiển thị cho khách), `GET /terms-versions`.

| Endpoint | Ghi chú |
|---|---|
| `GET /availability?branchId&from&to&type&vehicleModelId` | `from` không ở quá khứ, `to` sau `from` (400 theo trường). Trả `{ items, suggestions, alternativeBranchIds }`: `items` chỉ gồm mẫu xe còn lịch (có tính khoảng đệm quay vòng), không lộ biển số; `suggestions` là mẫu cùng loại còn xe khi `vehicleModelId` đã hết; `alternativeBranchIds` là chi nhánh khác còn xe khi `items` rỗng |
| `GET /vehicle-models`, `GET /vehicle-models/{id}` | `{ id, name, type, seats, fuel, transmission, dailyRate, hourlyRate, depositAmount }`; `type` thuộc `XE_MAY` (xe máy xăng), `XE_MAY_DIEN`, `O_TO` (ô tô xăng hoặc dầu, 4 đến 7 chỗ), `O_TO_DIEN`, nhãn tiếng Việt do giao diện đặt; `POST` với `type` ngoài tập này trả 400 `INVALID_VALUE`; lọc `type`, `branchId`. `POST`, `PATCH` (kèm `If-Match`) chỉ ROM |
| `GET /price-lists` | Bảng giá hiện hành: `{ id, status, effectiveFrom, version, items[] }`, mỗi mục có `dailyRate`, `hourlyRate`, `depositAmount` (`hourlyRate` tùy chọn khi đặt giá). `POST`, `PATCH /price-lists/{id}` chỉ ROM; áp ngay lên mẫu xe và tăng `version` |
| `GET /branches`, `GET /branches/{id}` | Khách và công khai chỉ thấy chi nhánh `ACTIVE`, không có `managers`, `vehicleCount`. Nhân viên thấy thêm `managers[]` (`id`, `staffCode`, `fullName`, `phone`) và `vehicleCount`; mỗi dòng có `etag`, `GET {id}` trả header `ETag`. `POST`, `PATCH` chỉ IT Admin. Chi nhánh mới tạo ở `INACTIVE`; chuyển sang `ACTIVE` khi chưa có ROM còn hiệu lực trả 422 `BRANCH_WITHOUT_MANAGER` |
| `POST /rental-orders/quote` | `{ vehicleModelId, pickupBranchId, returnBranchId?, pickupAt, returnAt }` trả `{ days, extraHours, dailyRate, hourlyRate, rentalAmount, depositAmount, totalAmount, priceListId, priceListVersion, quotedAt, holdMinutes }`. Tiền thuê: số ngày đủ 24 giờ nhân giá ngày; giờ lẻ (làm tròn lên) không quá M thì nhân giá giờ, tối đa bằng giá ngày, quá M thì tính thêm một ngày. `totalAmount` là tiền thuê cộng tiền cọc; `priceListVersion` để giao diện nhận ra giá đổi (KH-06b) |
| `GET /rental-orders?status=A,B&branchId&from&to&q&customerId&sort&page&pageSize` | Theo phạm vi người gọi; `{ items, meta: { total, page, pageSize } }`. `branchId` khớp chi nhánh nhận hoặc trả; `from`, `to` (`YYYY-MM-DD` tính theo giờ Việt Nam, hoặc ISO) lọc đơn có thời gian thuê giao với khoảng; `q` tìm không phân biệt hoa thường theo mã đơn, tên khách, điện thoại (từ 3 chữ số) và biển số; `customerId` chỉ có tác dụng với nhân viên; `sort` là `id`, `createdAt`, `pickupAt`, `returnAt`, thêm `-` đầu để giảm dần (mặc định `-id`). Tham số sai trả 400. Phản hồi cho nhân viên và ROM có thêm `customerName`, `customerPhone` (NVVH, ROM; Giám đốc chỉ có tên); khách không nhận hai trường này. |
| `POST /uploads` | `{ purpose, contentType, sizeBytes }` (`INCIDENT_PHOTO`, `INSPECTION_PHOTO`, `SIGNATURE`, `IDENTITY_DOCUMENT`; JPEG, PNG, WebP, PDF; tối đa 10 MB). Trả 201 `{ fileId, uploadUrl, method: "PUT", headers, expiresAt }`; tải tệp bằng `PUT` thẳng vào `uploadUrl` (kho giả lập `/demo/storage/{fileId}`), sau đó chỉ gửi `fileId` cho API nghiệp vụ |
| `POST /payments` | Phản hồi có `id` (chính thức, cùng tên với `GET /payments/{id}`) và `paymentId` (bí danh giữ tạm, bỏ ở back-end thật). Bắt buộc `Idempotency-Key`. `{ rentalOrderId, purpose: "DEPOSIT", returnUrl? }`. 422 `CONTRACT_NOT_ACCEPTED` khi chưa đồng ý hợp đồng; 409 khi đơn đã hủy hoặc cọc đã giữ; `purpose: "DEBT"` trả 422 `NO_OUTSTANDING_DEBT` vì mock chưa có công nợ. Trả 201 `{ paymentId, status, amount, paymentUrl, expiresAt }` |
| `GET /payments/{id}` | Chỉ khách tạo lệnh. `status`: `PENDING`, `SUCCEEDED`, `FAILED`, `EXPIRED` (đơn hết hạn giữ chỗ), `REFUNDING` (tiền về sau khi đơn đã hủy); kèm `depositStatus`, `orderStatus`. Kết quả cuối chỉ đến từ IPN, không từ trang quay về |

Luồng đặt cọc đầu cuối: `POST /payments` → mở `paymentUrl` (trang VNPay giả lập) → chọn Thành công, Thất bại hoặc Đóng cửa sổ (IPN chưa về, để thử trạng thái "đang đối soát") → trình duyệt quay về `returnUrl?paymentId=...&vnp_ResponseCode=...` → giao diện hỏi `GET /payments/{id}`. Thanh toán thất bại có thể tạo lệnh mới cho cùng đơn.

## Kiêm nhiệm

Tài khoản có thể mang nhiều vai trò, nhưng chỉ hai tổ hợp được phép: ROM với NVVH, và Giám đốc với ROM (BR-S38). IT Admin không đi cùng vai trò nào khác; tổ hợp khác bị từ chối 422 `GUARD_FAILED` (mã `IT_ADMIN_CANNOT_COMBINE` hoặc `ROLE_COMBINATION_NOT_ALLOWED`), vai trò cũ giữ nguyên.

- Đăng nhập trả `user.roles` và `user.requiresRoleSelection`; `activeRole` mặc định là vai trò đầu tiên. Màn chọn phân hệ (NB-00c) gọi `POST /auth/switch-role` với `{ role }` (cần Bearer; 403 `ROLE_NOT_ASSIGNED` nếu tài khoản không có vai trò đó). `POST /auth/refresh` giữ phân hệ đang dùng.
- Quyền ở mọi endpoint tính theo phân hệ đang dùng, không phải hợp của các vai trò: tài khoản ROM kiêm NVVH đang ở phân hệ NVVH gọi lệnh của ROM sẽ nhận 403. Header `X-Active-Role` ghi đè phân hệ cho từng yêu cầu (tiện cho test với token cố định).
- Tách biệt nhiệm vụ vẫn tính theo người: người ghi nhận hoặc xác minh sự cố không quyết định được sự cố đó dù đang ở phân hệ ROM; ROM kiêm NVVH không tự đồng ý chuyển garage cho lệnh của chính mình; người gửi bàn giao ca không tự tiếp nhận.
- `GET, POST /accounts` và `POST /accounts/{id}/role-assignments` nhận `roles` (mảng) hoặc `role` (một vai trò); `GET /accounts?role=` lọc cả tài khoản kiêm nhiệm. Đổi vai trò thu hồi mọi phiên của tài khoản đó.

## Endpoint cho màn khách (đợt bổ sung)

| Endpoint | Ghi chú |
|---|---|
| `POST /rental-orders/{id}/extend` | `{ returnAt }`, 202 theo `/reservation-requests/{id}`; chạy trong hàng đợi giữ lịch của mẫu xe. Kết quả `REJECTED` kèm `ORDER_NOT_EXTENDABLE`, `VEHICLE_DOCUMENT_EXPIRES` hoặc `SCHEDULE_CONFLICT` (có `maxReturnAt`). Đơn `OVERDUE` nhận 422 `ORDER_OVERDUE`. NVVH bắt buộc `Idempotency-Key`. Báo giá gia hạn: `POST /rental-orders/quote` kèm `rentalOrderId`, trả `extraDays`, `extraHours`, `extensionAmount` tính cho riêng phần gia hạn theo đơn giá của Price Snapshot. Gia hạn thành công lưu một bản ghi gia hạn riêng; Price Snapshot không đổi, chi tiết đơn có `extensionAmount` là tổng phí gia hạn |
| `GET /rental-orders/{id}/timeline`, `/deposit` | Dòng thời gian (khách chỉ thấy "Bạn", "Hệ thống", "Nhân viên", không thấy mã nhân viên); trạng thái cọc, khấu trừ, hoàn tiền |
| `POST /rental-orders/{id}/reviews` | `rating` 1 đến 5; 422 `ORDER_NOT_RETURNED` khi xe chưa trả; 409 `ALREADY_REVIEWED` |
| `GET /me/deductions` | Khoản khấu trừ của khách; `meta.outstandingDebt` |
| `POST /incidents`, `GET /incidents`, `GET /incidents/{id}` | Nhân viên và ROM nhận thêm `vehiclePlate`, `customerName`, `returnedByName` (người trả xe khi khác khách; ghi tùy chọn ở `POST /rental-orders/{id}/return`), `receivedByName` (nhân viên nhận xe lại); đơn thuê trả cho nhân viên cũng có hai trường này trong mỗi sự cố, khách không nhận. Báo sự cố (`Idempotency-Key` bắt buộc; `type` thuộc `DAMAGE`, `ACCIDENT`, `BREAKDOWN`, `VEHICLE_LOST`, `OTHER`, còn `TRAFFIC_VIOLATION` do Hệ thống tạo ở UC-21 nên bị từ chối; tối đa 6 ảnh mỗi lần, quá thì 400 `TOO_MANY`); khách chỉ báo được khi đơn đang `IN_PROGRESS` hoặc `OVERDUE` và chỉ thấy sự cố của mình, không thấy biển số cho tới khi nhận xe |
| `POST /incidents/{id}/accept`, `/disputes` | Chấp nhận kết quả (I07) hoặc khiếu nại (I05, lý do từ 5 ký tự, trong K ngày, ngoài hạn 422 `DISPUTE_WINDOW_EXPIRED`) |
| Thanh toán công nợ | `POST /payments` với `purpose: "DEBT"` (số tiền không bắt buộc, tối đa bằng khoản nợ); IPN xử lý như cọc, thành công thì D12 hoặc D14 |

## Endpoint cho Tác nghiệp (NVVH)

| Endpoint | Ghi chú |
|---|---|
| `GET, POST /customer-accounts` | NVVH tìm theo `phone` đầy đủ, tạo hồ sơ khách tại quầy; IT Admin tìm theo `q` |
| `POST /customer-accounts/{id}/identity-documents` | `CCCD` hoặc `GPLX`, kèm `docNumber`; GPLX thêm `licenseClass` và `expiresAt` (trừ A1, A, A2); gửi `rentalOrderId` thì cần `identityMatch: true`; trả `docNumberMasked`. Mock không kiểm tuổi và hạng. Nếu gửi `rentalOrderId` và cả hai giấy tờ còn hạn thì `documentsVerified = true` trên đơn |
| `POST /rental-orders/{id}/return` | `{ odo, energyLevel }` kèm `If-Match`; V05, R10 hoặc R11, tính phí trả trễ thành khoản khấu trừ, nhả giữ chỗ. Phí trễ dùng cùng công thức tiền thuê cho phần trễ sau ân hạn G phút, đơn giá theo Price Snapshot |
| `POST /payments/cash` | Thu cọc hoặc công nợ bằng tiền mặt (D02, D12, D14); bắt buộc `Idempotency-Key`, số tiền cọc phải khớp |
| `GET /vehicles`, `GET /vehicles/{id}`, `/timeline` | Trong phạm vi chi nhánh; `GET /vehicles/schedule` (ROM) trả đơn và lệnh bảo dưỡng theo xe |
| `PATCH /vehicles/{id}/readings` | Ghi ODO và mức nhiên liệu; ODO không giảm |
| `POST /vehicles/{id}/out-of-service`, `/send-to-cleaning`, `/send-to-maintenance` | V06 (kèm sự cố mất xe; nếu thân yêu cầu có `incidentId` của sự cố đã ghi nhận cho đúng xe này thì liên kết sự cố đó, không tạo sự cố thứ hai), V07 (cần biên bản nhận lại đã đối chiếu, nếu không 422 `INSPECTION_NOT_COMPARED`), V08 kèm lệnh bảo dưỡng M01 |
| `GET, PUT /vehicles/{id}/cleaning-checklist` | Bốn mục vệ sinh |
| `GET /assignable-users?role=ROM\|NVVH&branchId=` | `[PROPOSED]` NVVH và ROM lấy danh sách người chọn được (quản lý đồng ý chuyển garage, người tiếp nhận ca được chỉ định): `{ role, branchId, items: [{ id, staffCode, name }] }`; loại chính người gọi và tài khoản bị khóa; role ROM không lọc theo chi nhánh, role NVVH lọc theo chi nhánh |
| `GET /vehicles/{id}/readiness-checks` | `[PROPOSED]` Xem trước kết quả máy chủ tính: `C2` (mức năng lượng so với tham số `ENERGY_MIN`, mặc định 50%), `C4` (không còn sự cố `RECORDED`, `VERIFIED`, `PROPOSAL` của xe), `C5` (không có lệnh bảo dưỡng đang chờ ROM quyết định), `C6` (giấy tờ xe còn hạn), kèm `detail` |
| `POST /vehicles/{id}/readiness-checks` | NVVH chỉ gửi `checks: { C1, C3 }` và `confirmed`; C2, C4, C5, C6 do máy chủ tính, giá trị client gửi cho bốn mã này bị bỏ qua; phản hồi trả `checks` và `detail`. Đạt thì V09; C1, C4 hoặc C5 không đạt thì V10 kèm lệnh bảo dưỡng; C6 không đạt thì V13; C2 hoặc C3 không đạt thì 422, xe ở lại `CLEANING` |
| `GET /inspections/{id}`, `PUT /inspections/{id}/sections/{group}`, `GET /inspections/{id}/diff` | Ghi từng nhóm (idempotent, dùng cho đồng bộ ngoại tuyến, không cần `If-Match`, chỉ người lập biên bản); đối chiếu biên bản nhận lại với biên bản bàn giao |
| `POST /inspections/{id}/void`, `/dispute`, `/escalate` | K06; K03 khi khách không đồng ý; báo quản lý |
| `POST /inspections/{id}/confirm` (biên bản nhận lại) | K04, K05, R12 và quyết toán cọc trong một lệnh: mỗi sai lệch tạo một sự cố; cọc sang `REFUNDED`, `HOLDBACK` hoặc `DEBT` |
| `POST /incidents/{id}/verify`, `GET /incidents/{id}/proposal` | I02 rồi I03. Đề xuất có hai tầng: `baseline` (mức nền theo luật) và `ai` (đề xuất RP-01, `null` khi AI tắt hoặc không phản hồi); các trường cấp trên cùng là phương án có hiệu lực. `GET /incidents/{id}` trả thêm `typeLabel`, `reportedByName`, `verifiedByName`, `allowedActions` (verify, decision, resolve, accept, dispute) và `blockedActions` (`CONFLICT_OF_DUTY` khi người ghi nhận hoặc xác minh là chính ROM) |
| `GET /assignments`, `POST /assignments/{id}/complete` | Việc xử lý sự cố được giao |
| `/shift-handovers` | Tạo bản nháp (H01), `PATCH` ghi chú `notes` và/hoặc tiền mặt trong két `cashInDrawer` (số nguyên VNĐ ≥ 0, ít nhất một trong hai; `summary.cashCollected` vẫn là số máy chủ tổng hợp để đối chiếu), `POST .../submit` (H02, hạn T phút), `.../acknowledge` (H03; người gửi nhận 403), `.../discrepancies` (H04), `.../resolve` (ROM, H06 hoặc H07). Quá hạn T mà chưa ai tiếp nhận thì H05 chạy khi đồng hồ giả lập chạy tới |
| `GET /maintenance-orders`, `GET .../{id}`, `POST .../start`, `.../send-to-garage`, `.../complete` | M02, M03 hoặc M04 (từ `IN_PROGRESS` cần `romApprovedBy`), M05 hoặc M06 (xe sang `CLEANING`, V12); `send-to-garage` cần tên, `garageContact` và ảnh bàn giao. `complete` cần `odo` nguyên từ số km hiện tại đến 2.000.000.000, `actualCost` tùy chọn |
| `GET /work-queue` | Đơn nhận, đơn trả, quá hạn, kiểm tra sẵn sàng, sự cố cần xác minh, lệnh bảo dưỡng, việc được giao |

## Endpoint cho Quản trị, Giám đốc và IT Admin

| Endpoint | Ghi chú |
|---|---|
| `POST /rental-orders/{id}/approve`, `/reject`, `/cancel` | ROM: duyệt 202 (kiểm lại khả dụng, R03), từ chối kèm lý do (R04), hủy phía cơ sở hoàn toàn bộ cọc (R05) |
| `GET /rental-orders/{id}/vehicle-swap-options`, `POST .../vehicle-swap` | Xe cùng mẫu hoặc mẫu cùng loại (kèm chênh giá); 409 `NO_VEHICLE_AVAILABLE` nếu không còn xe |
| `GET /customers/{id}/rental-history` | Tóm tắt lịch sử; ROM thấy thêm `riskAssessment` (điểm, ngưỡng, các yếu tố, nguồn Bonus-Malus) |
| `GET /decision-inbox?branchId&type&page` | Đơn chờ duyệt, đề xuất sự cố, khiếu nại, cờ bảo dưỡng, biên bản bị phản đối, công nợ quá hạn (sáu nhóm; bàn giao ca xử lý ở QT-04, QT-05, QT-13, không vào hộp thư). Mỗi mục có `typeLabel` và `summary` tiếng Việt; sắp theo ưu tiên rồi thời điểm gửi; `meta.countsByType` |
| `POST /incidents/{id}/decision` | `APPROVE`, `ADJUST` (lý do bắt buộc), `REJECT` (ROM bác đề xuất AI và tự xác định phương án: bắt buộc `reason`, `action`, `severity`, `priority`, `deductionAmount` mặc định 0; vẫn là I04, sự cố sang `PROCESSED`); người ghi nhận hoặc xác minh không được quyết định (BR-S14); khấu trừ áp ngay nếu cọc đang `HOLDBACK` hoặc `DEBT` |
| `POST /incidents/{id}/resolve` | Giải quyết khiếu nại (I06): `UPHOLD` hoặc `ADJUST` (chỉ giảm; phần giảm hoàn lại hoặc trừ vào nợ) |
| `POST /inspections/{id}/confirm-with-objection`, `/request-revision` | ROM quyết định biên bản bị khách phản đối (K07, K03) |
| `POST /vehicles`, `PATCH /vehicles/{id}`, `GET, POST /vehicles/{id}/documents`, `POST .../activate`, `/restore`, `/retire` | Xe mới ở trạng thái ngưng khai thác cho tới khi có giấy tờ còn hạn và `activate` (V01); `restore` (V14) đưa xe về `CLEANING`; `retire` (V16) chỉ từ `OUT_OF_SERVICE`, không đảo ngược (xe đang `MAINTENANCE` thì thanh lý bằng hủy lệnh bảo dưỡng kèm `retire: true`) |
| `POST /maintenance-orders`, `.../assign`, `.../cancel`, `.../decision` | Lập lệnh định kỳ (V11), giao việc, hủy: mặc định M07 (lập nhầm, xe `MAINTENANCE` sang `CLEANING`, V12), `retire: true` là M08 (thanh lý, xe sang `RETIRED`, V15; cho phép cả khi lệnh ở `AT_GARAGE`); quyết định cờ bảo dưỡng (`CONTINUE`, `RETIRE`; `RETIRE` là M08 và V15) |
| `GET /refunds?status=&rentalOrderId=`, `POST /refunds/{id}/complete` | Danh sách trả `{ items, total }`, lọc theo phạm vi chi nhánh. Khoản hoàn `{ channel: VNPAY \| CASH, status: PENDING \| SUCCEEDED \| FAILED }`. Tác vụ định thời gọi hoàn tiền VNPay cho khoản `PENDING`; thất bại thì `FAILED` và báo ROM. `complete` hoàn thủ công: `{ method: BANK_TRANSFER, reference }` cho khoản `FAILED` (ROM), `{ method: CASH }` cho cọc thu tiền mặt (NVVH, bắt buộc `Idempotency-Key`, ghi khoản chi âm vào Cash Float của ca). Khoản hoàn tiền mặt mới tạo được báo cho NVVH chi nhánh |
| `GET /deposits`, `GET /deposits/{id}`, `POST /deposits/{id}/write-off` | Xóa nợ (D15) chỉ khi nợ quá thời hạn giữ cọc dự phòng và không còn sự cố chờ xử lý |
| `POST /traffic-violations/reconciliations`, `POST .../{id}/confirm` | Đối soát bắt buộc `plate`, `violatedAt`, `location`, `violationCode`, `dueAt` như back-end. Đối chiếu biển số với thời gian thuê (`MATCHED`, `OUTSIDE_RENTAL`, `PLATE_NOT_FOUND`); xác nhận thì Hệ thống tạo sự cố `RECORDED` (I01, người ghi nhận `SYSTEM`, `suggestedDeductionAmount` là mức phạt) và báo khách; sự cố đi tiếp theo xác minh (I02), đề xuất (I03) và ROM quyết định (I04); khấu trừ (D08, D07, D13) xảy ra khi sự cố `PROCESSED` |
| `POST /assignments`, `GET /demand-forecasts?branchId&days` | Giao việc sự cố cho NVVH (thân `{ targetType: 'INCIDENT', targetId, staffId }` như back-end; loại việc suy từ trạng thái sự cố); dự báo nhu cầu theo ngày và chi nhánh (`days` 1 đến 30, mặc định 7; mỗi mục có `date`, `expectedOrders`, `level` NORMAL hoặc HIGH; chỉ tham khảo) |
| `GET /reports/operations?from&to&branchId&compare=previous`, `GET /reports/service-reviews` | ROM và Giám đốc; từng chỉ số kèm giá trị kỳ trước và % thay đổi, chuỗi theo ngày, danh sách chỉ số bất thường |
| `PUT /policy-parameters/{key}` (ràng buộc chéo) | Ngoài miền từng tham số (400), mock kiểm G ≤ khoảng đệm quay vòng (120 phút), M < X, K ≤ thời gian giữ cọc dự phòng (7 ngày); vi phạm trả 422 `GUARD_FAILED` với `errors[]` mã `CROSS_CONSTRAINT` kèm `target`, `rule` |
| `GET /policy-parameters?group=AI` | Tham số chức năng AI (GD-02), cùng cách ghi và nhật ký như GD-01: `THETA` (ngưỡng rủi ro), `RP02_ENABLED`, `RP01_ENABLED` (chỉ nhận 0 hoặc 1), `RP02_TIMEOUT`, `RP01_TIMEOUT` (giây). Mock áp dụng ngay: θ quyết định đơn có chờ duyệt hay không; tắt RP-02 thì đơn tự đặt không chờ duyệt theo rủi ro và `suggestions` của `/availability` rỗng; tắt RP-01 thì đề xuất sự cố chỉ có mức nền theo luật (`generatedBy: RULES`, `aiAvailable: false`). Hai tham số thời gian chờ chỉ được lưu và kiểm miền, mock không mô phỏng độ trễ AI; muốn thử trạng thái AI không phản hồi dùng `POST /demo/ai/outage?enabled=true|false`. `GET /policy-parameters` không có `group` trả cả hai nhóm (`BUSINESS`, `AI`) |
| `GET /integrations`, `GET, PUT /integrations/{provider}`, `POST /integrations/{provider}/test` | IT Admin (HT-07 đến HT-09), `provider` là `vnpay`, `email` hoặc `llm`. PUT kèm `If-Match`, chỉ gửi trường cần đổi. Khóa bí mật (`secretKey`, `password`, `apiKey`) ghi một chiều: phản hồi chỉ có `secretKeySet`, `passwordSet`, `apiKeySet`; gửi chuỗi rỗng thì giữ khóa cũ. Đổi khóa VNPay có hiệu lực thật với chữ ký IPN của mock. Nhật ký ghi tên trường đã đổi, không ghi giá trị, và ROM không xem được. Kiểm tra kết nối trả `{ ok, checks[] }`; môi trường `PRODUCTION` của VNPay, cổng email ngoài 25, 465, 587 và dịch vụ đang tắt cho kết quả không đạt để thử HT-07b |
| `POST /accounts/{id}/password-reset` | IT Admin hỗ trợ truy cập (tài khoản khách hoặc nội bộ): 202 kèm `sentTo` (email che một phần), `expiresInMinutes`; 422 `NO_EMAIL`, `ACCOUNT_LOCKED`. `POST /auth/password-reset` vẫn luôn 202 |
| `GET, POST /accounts`, `GET, PATCH /accounts/{id}`, `POST .../lock`, `.../unlock`, `.../role-assignments` (mã nhân viên `NV-xxxx` do máy chủ cấp, bỏ qua `staffCode` nếu gửi; mỗi dòng có `createdAt`, `lastLoginAt`, `etag` dạng `"v<version>"`; lock và role-assignments trả `sessionsRevoked`) | IT Admin; nhận `roles` hoặc `role`; IT Admin không đi kèm vai trò khác hoặc chi nhánh (422); khóa cần lý do, thu hồi phiên; không tự khóa mình; gán vai trò làm một chi nhánh đang hoạt động không còn ROM trả 422 `BRANCH_WITHOUT_MANAGER` |

## Kịch bản dựng sẵn dữ liệu

`POST /demo/scenarios/{tên}` (không cần token) dựng dữ liệu ở trạng thái cần thử giao diện và trả mã đơn: `pending-approval` (KH-2 đơn chờ duyệt), `in-progress` (KH-1 đang thuê XE-01), `overdue`, `returned` (đã nhận lại, có biên bản nhận lại với một sai lệch), `incident-proposal` (sự cố chờ ROM quyết định), `debt` (công nợ quá hạn 9 ngày), `settled`, `refund-failed` (khoản hoàn VNPay bị cổng từ chối, chờ ROM hoàn thủ công), `refund-cash` (đơn tại quầy có khoản hoàn tiền mặt chờ chi), `history` (bốn đơn đã tất toán), `maintenance-flag` (XE-04 có cờ chạm ngưỡng lệnh liên tiếp), `vehicle-docs-expiring` (giấy tờ XE-02 sắp hết hạn).

## Giới hạn đã biết

- Hai tham số thời gian chờ RP-01, RP-02 chỉ được lưu, không có độ trễ AI thật.
- Kết nối dịch vụ bên ngoài chỉ được kiểm tra theo cấu hình, mock không gọi mạng thật.
- Ràng buộc chéo của `PUT /policy-parameters/{key}` kiểm theo giá trị hiện tại của các tham số kia, từng khoá một: nếu muốn nâng M quá X hiện tại thì phải nâng X trước.
- `totalAmount` của báo giá bằng tiền thuê cộng tiền cọc (quyết định của mock).
- Hằng số hoàn cọc dự phòng (20%, 7 ngày) nằm trong `domain.js`, không thuộc bảng tham số chính sách. Mẫu xe tạo mới không nhập giá giờ thì giá giờ mặc định bằng giá ngày chia 8, làm tròn nghìn đồng.
- Mã chuyển trạng thái đã đối chiếu với bảng FSM của báo cáo (Mục 4.1.4, `04_hethongdexuat.tex`) ngày 06/12/2026. Chỗ báo cáo không đánh mã thì lưu vết bằng `-`: tạo xe mới (xe ở `OUT_OF_SERVICE` chờ `activate`), đổi xe (đơn vẫn `CONFIRMED`, xe cũ V03), thanh toán muộn sau khi cọc đã hủy.

## Endpoint chỉ dùng cho demo

Các đường dẫn `/demo/*` không thuộc thiết kế API, chỉ để dựng tình huống: `POST /demo/reset`, `POST /demo/clock/advance?minutes=16` (đồng hồ giả lập, chạy tác vụ định thời), `POST /demo/rental-orders/{id}/verify-documents` (thay cho bước NVVH kiểm tra giấy tờ), `GET /demo/vnpay/pay?paymentId=` (trang VNPay giả lập; thêm `&result=success|fail|abandon` để chọn kết quả không qua trang), `GET /demo/password-reset-token?identifier=` (thay cho email đặt lại mật khẩu), `POST /demo/terms/publish` (phát hành phiên bản điều khoản mới để thử banner đồng ý lại), `PUT /demo/storage/{fileId}` (kho tệp giả lập), `POST /demo/scenarios/{tên}` (xem trên). `POST /demo/clock/advance` trả thêm `events` (R06, R09, D09, I07, H05 đã chạy). `POST /demo/reset` cũng xóa tài khoản đăng ký thêm và mọi phiên.

## Gọi tay bằng curl

```
curl -i -X POST http://localhost:3000/api/v1/rental-orders -H "Authorization: Bearer kh1" -H "Idempotency-Key: abc-123" -H "Content-Type: application/json" -d "{\"vehicleModelId\":\"VIOS\",\"pickupBranchId\":\"CN-Q1\",\"pickupAt\":\"2026-12-10T09:00:00+07:00\",\"returnAt\":\"2026-12-12T09:00:00+07:00\"}"
curl -i http://localhost:3000/api/v1/reservation-requests/REQ-001 -H "Authorization: Bearer kh1"
```

### Bổ sung đợt Quản trị bước 2 (06/12/2026)

| Endpoint | Ghi chú |
|---|---|
| `GET /decision-inbox` | Mục `MAINTENANCE_FLAG` có `flagKind`: `CONSECUTIVE` (chạm ngưỡng lệnh liên tiếp, `entityType` MaintenanceOrder) hoặc `DUE` (đến hạn bảo dưỡng định kỳ, `entityType` Vehicle, `entityId` là mã xe). Đến hạn khi quãng đường từ lần bảo dưỡng trước đạt 3.000 km (xe máy) hoặc 5.000 km (ô tô); xe đang bảo dưỡng hoặc đang được hẹn ngày thì không có cờ. Cờ đến hạn chưa quyết định làm C5 không đạt. |
| `POST /maintenance-orders` | QT-08 và lập định kỳ gửi `{vehicleId, reason, scheduledStartAt?, assigneeId?}`. Bỏ ngày hoặc chọn hôm nay để làm ngay. Ngày hẹn tối đa 30 ngày tới, giữ lịch 24 giờ từ 0 giờ Việt Nam. Trùng lịch trả 409 `SCHEDULE_CONFLICT` tại `scheduledStartAt`, có lệnh đang mở trả 409 `MAINTENANCE_ALREADY_OPEN`. |
| `POST /deposits/{id}/reminders` | "Tiếp tục thu" (ROM, công nợ `DEBT`, bắt buộc `If-Match` của khoản cọc, thiếu thì 428): ghi một lần nhắc `{note?}`, gửi thông báo cho khách, ẩn mục khỏi Hộp thư 7 ngày (`reviewAfter`). Cọc trả `reminders[]` (`at`, `by`, `byName`, `note`), `writtenOff` (người, thời điểm, lý do) sau khi xóa nợ. |
| `GET /files/{id}` | URL ký sẵn sống 5 phút để xem ảnh (`downloadUrl`, `expiresAt`). NVVH, ROM xem mọi tệp; Giám đốc xem trừ giấy tờ tùy thân; khách xem tệp của mình và ảnh, chữ ký trong biên bản của đơn mình khi biên bản ở `RECORDED` trở đi (không xem được giấy tờ tùy thân, biên bản nháp hoặc đã hủy). Tệp chưa tải lên trả 409. Mock trả một ảnh PNG mẫu. |
| Người quyết định | `decision.decidedBy`, `decidedByName`, `decidedAt` của sự cố; `disputes[].resolvedBy`, `resolvedByName`, `resolvedAt`; phản hồi `confirm-with-objection` và `request-revision` có `decision` cùng ba trường; `romDecision.byName` của lệnh bảo dưỡng (có ở phản hồi quyết định, `GET /maintenance-orders` và `GET /maintenance-orders/{id}`); `writtenOff` của cọc. |

### Bổ sung đợt Quản trị bước 3 (06/12/2026)

| Endpoint | Ghi chú |
|---|---|
| `GET /shift-handovers?date=YYYY-MM-DD` | Lọc theo ngày gửi (hoặc ngày lập nếu chưa gửi), giờ Việt Nam. Mỗi bản ghi trả thêm `branchName`, `shift` (`id`, `date`, `startTime`, `endTime`, hoặc `null` nếu người gửi không có ca khớp), `submittedByName`, `ackByName`, `assigneeName`, `receiverName` (người đã tiếp nhận, nếu chưa thì người được chỉ định), `reportedByName`, `resolvedByName`, `responsiblePersonName`, và `comparison[]`. |
| `POST /shift-handovers/{id}/discrepancies` | Mỗi mục nhận thêm `countedValue` (số người nhận đếm, nguyên ≥ 0) và `photoFileIds` (tối đa 6). `comparison[]` có `type`, `description`, `declaredValue` (tiền: `cashInDrawer`, nếu chưa nhập thì `summary.cashCollected`; xe: số xe trong `summary.vehiclesAtBranch`; chìa khóa và khác: `null`), `countedValue`, `difference` (`countedValue - declaredValue`, `null` nếu thiếu một vế), `photoFileIds`. |
| `GET /shifts` | Mock dựng sẵn ba ca của hôm nay: `CA-S1` (CN-Q1, 07:00–15:00, NVVH-Q1), `CA-S2` (CN-Q1, 15:00–23:00, NVVH-Q1B), `CA-S3` (CN-Q3, 07:00–23:00, NVVH-Q3). |

### Bổ sung ngày 07/12/2026 (Mục 19.29 của `docs/uiux/lich-su-thong-nhat.md`)

- `GET /rental-orders` và `GET /rental-orders/{id}` có thêm `handoverInspectionId` và `returnInspectionId`: mã biên bản mới nhất chưa bị hủy của từng loại, `null` khi chưa có. Với khách chỉ trả mã khi biên bản đã ở `RECORDED` trở đi.
- `GET /files/{id}` mở cho khách xem ảnh và chữ ký của biên bản thuộc đơn của mình (xem bảng trên).
