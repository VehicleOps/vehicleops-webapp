# 06. Bảo mật và tích hợp

Trạng thái: DRAFT.

## 1. Xác thực và phiên

| Hạng mục | Thiết kế | Nguồn |
|---|---|---|
| Access token | JWT ký HS256 (một khóa) hoặc EdDSA; hạn 15 phút; claim `sub`, `aud` (`customer`, `internal`), `roles`, `activeRole`, `sid`, `iat`, `exp`, `iss` | `[REPORT]` |
| Refresh token | Chuỗi ngẫu nhiên 256 bit, lưu băm trong `refresh_session`; cookie `refresh_token` httpOnly, `Secure` (trừ dev), `SameSite=Strict`, `Path=/api/v1/auth`; hạn 7 ngày với khách, 12 giờ với nội bộ `[PROPOSED]` | `[REPORT]`, 19.8 |
| Xoay vòng | Mỗi lần refresh cấp token mới, đánh dấu token cũ đã thay; dùng lại token cũ thì thu hồi cả họ (`family_id`) | `[BEST_PRACTICE]` |
| Refresh đồng thời | Máy chủ không có thời gian châm chước. Trong một tab, `refreshOnce` gom các yêu cầu; giữa các tab cùng origin, `api-client` bọc refresh trong `navigator.locks.request('vehicleops-refresh', …)` để refresh lần lượt, tab sau gửi cookie mới (D-22) | `[DECISION]` D-22; Auth0, Okta có tùy chọn châm chước nhưng tắt mặc định ở Auth0 và bị IETF OAuth WG đánh giá là giảm bảo mật |
| Thu hồi tức thời | Guard kiểm mỗi yêu cầu: `account.status = ACTIVE` và `refresh_session(sid)` chưa thu hồi (một truy vấn có chỉ mục, không cache, D-07). Khóa tài khoản, đổi vai trò, đổi mật khẩu thu hồi mọi phiên và trả `sessionsRevoked` (C-58) | `[PROPOSED]`; báo cáo không quy định |
| Kiêm nhiệm | `POST /auth/switch-role` đổi `activeRole` trong phiên, cấp access token mới; quyền tính theo vai trò đang dùng; tách biệt nhiệm vụ tính theo người | 19.9, BR-S38 |
| `aud` | Token `customer` không dùng được ở endpoint nội bộ và ngược lại; đăng nhập có `audience` không khớp trả 401 như sai mật khẩu | 19.8 |
| Mật khẩu | Argon2id (m = 19 MiB, t = 2, p = 1 theo OWASP); khách ≥ 8, nội bộ ≥ 15, tối đa ≥ 64; chặn danh sách mật khẩu phổ biến; không quy tắc tổ hợp | `[REPORT]` C-16, AC-26 |
| Đăng nhập sai | Đếm theo tài khoản: sai 5 lần liên tiếp thì 429 với `Retry-After` tăng dần; 10 lần thì khóa 15 phút (403 `ACCOUNT_LOCKED`, `lockedUntil`) và gửi email; thêm giới hạn theo IP ở Nginx | `[REPORT]`, 19.8 |
| Đổi mật khẩu | Bắt buộc mật khẩu hiện tại; sai 5 lần liên tiếp trong một phiên thì thu hồi phiên đó, trả 401, không khóa tài khoản (D-25); thành công thì giữ phiên hiện tại, thu hồi mọi phiên khác | `[DECISION]` D-25; OWASP ASVS 2.1.6 |
| Chưa có vai trò dùng được | Đăng nhập trả 200, `accessToken: null`, không cấp phiên (D-21) | UC-02 4b |
| Đặt lại mật khẩu | Luôn 202; token một lần, băm, hạn 30 phút `[PROPOSED]`; dùng xong thu hồi mọi phiên | `[REPORT]` FR-21 |
| CSRF | Chỉ `/auth/refresh`, `/auth/logout` dùng cookie; `SameSite=Strict` + kiểm `Origin` thuộc danh sách cho phép. Các endpoint khác dùng Bearer nên không bị CSRF | `[BEST_PRACTICE]` |
| CORS | Danh sách origin theo môi trường, có credentials; không phản chiếu mọi `Origin` như mock | BE mock C10 |
| Origin | Production: khách ở một host, bốn phân hệ nội bộ ở host khác, để cookie tách tự nhiên (CLAUDE.md 11.1) | `[PROPOSED]` |

C-66 giữ nguyên: back-end không có phiên ngoại tuyến; ứng dụng mở lại khi mất mạng về trang đăng nhập.

### 1.1. Chiếm tài khoản qua đổi liên hệ và rủi ro còn lại

IT Admin sửa được email, điện thoại của tài khoản khác và gửi liên kết đặt lại mật khẩu, nên có thể chiếm tài khoản Giám đốc rồi đổi chính sách (trái BR-P10). Biện pháp đã hiện thực (12/12/2026, `account-security.service.ts`, `test/security.test.ts`):

- Mỗi lần email hoặc điện thoại đổi (IT Admin sửa tài khoản nội bộ, hoặc khách tự sửa): hủy mọi liên kết đặt lại chưa dùng, thu hồi mọi phiên (khách tự đổi thì giữ phiên hiện tại), gửi thư báo về email cũ không nêu địa chỉ mới đầy đủ, ghi `audit_event` `CONTACT_CHANGE` với giá trị cũ và mới đã che bớt.
- Mỗi lần gán vai trò Giám đốc (tạo tài khoản hoặc gán thêm): thông báo trong ứng dụng và thư cho các Giám đốc đang hoạt động khác.
- `POST /accounts/{id}/password-reset`: tối đa 3 liên kết mỗi giờ cho mỗi tài khoản (429 kèm `Retry-After`).
- Thư đặt lại mật khẩu mang token nguyên văn nên hàng đợi `email.send` và `identity.password-reset` chỉ giữ 30 phút (bằng hạn token), kể cả tác vụ đã xong hoặc lỗi; dữ liệu tác vụ không ghi log.

Rủi ro còn lại: IT Admin vẫn có thể tạo tài khoản Giám đốc mới rồi gửi liên kết đặt mật khẩu về email do mình chọn; việc này chỉ được báo cho các Giám đốc khác và ghi lưu vết, không bị chặn. Chặn hẳn cần hai người cùng duyệt (IT Admin đề xuất, Giám đốc xác nhận), nằm ngoài phạm vi đồ án. Dữ liệu tác vụ vẫn còn trong bản sao lưu cơ sở dữ liệu trong 30 phút gần nhất.

## 2. Phân quyền

### 2.1. Ba lớp kiểm tra

1. Route guard: `aud` và `activeRole` có quyền gọi endpoint (`@Roles(...)`).
2. Phạm vi truy vấn: hàm danh sách nhận `AccessScope`, thêm điều kiện chi nhánh hoặc chủ sở hữu.
3. Quyền trên bản ghi: sau khi nạp và khóa, CASL kiểm `can(action, record)`: chi nhánh, chủ sở hữu, tách biệt nhiệm vụ.

`allowedActions` và `blockedActions` được tính từ **cùng** bảng chuyển trạng thái và cùng hàm quyền lớp 3, không có bộ quy tắc thứ hai.

### 2.2. Ma trận quyền

`[REPORT]` `tab:rbac` và các BR. Ký hiệu: R đọc, W ghi, D quyết định, — không.

| Tài nguyên, hành động | Khách | NVVH | ROM | Giám đốc | IT Admin | Phạm vi, điều kiện |
|---|---|---|---|---|---|---|
| Mẫu xe, bảng giá, chi nhánh (đọc công khai) | R | R | R, W (mẫu xe, bảng giá) | R | R, W (chi nhánh) | Công khai chỉ chi nhánh ACTIVE |
| Phương tiện | — (chỉ khả dụng) | R | R, W, D (V01, V14, V16) | R | — | NVVH: chi nhánh quản lý |
| Đơn thuê: tạo | W (cho mình, đã đồng ý dữ liệu) | W (`customerId`, chi nhánh nhận được gán) | — | — | — | — |
| Đơn thuê: đọc | R của mình | R chi nhánh nhận hoặc trả | R | R (không `customerPhone`) | — | — |
| Đơn thuê: hủy | W của mình | W | W | — | — | — |
| Đơn thuê: duyệt, từ chối, đổi xe | — | — | D | — | — | Giám đốc kiêm ROM chỉ khi đang ở vai trò ROM |
| Biên bản: lập, gửi, hủy | — | W | — | — | — | Chi nhánh của đơn; sửa nhóm chỉ người lập |
| Biên bản: xác nhận, phản đối | D (trên thiết bị NVVH) | W thay mặt | — | — | — | Phiên NVVH + chữ ký khách |
| Biên bản: xác nhận kèm phản đối, yêu cầu chỉnh | — | — | D | — | — | — |
| Biên bản: đọc | R đơn của mình khi ≥ RECORDED | R | R | R | — | C-60, C-61 |
| Kiểm tra sẵn sàng | — | W, D | R; D (cờ bảo dưỡng) | R | — | — |
| Sự cố: ghi nhận | W (đơn đang thuê của mình) | W | — | — | — | — |
| Sự cố: xác minh | — | W | — | — | — | Chi nhánh |
| Sự cố: quyết định, giải quyết khiếu nại | — | — | D | — | — | Không phải người ghi nhận hoặc xác minh (BR-S14) |
| Sự cố: chấp nhận, khiếu nại | W của mình | — | — | — | — | Trong K ngày |
| Lệnh bảo dưỡng | — | W (được phân công) | W, D (hủy, phân công, đồng ý garage) | R | — | M04: ROM khác người gọi |
| Bàn giao ca | — | W | R, D (resolve), phân công | R | — | Người gửi không tiếp nhận |
| Cọc, thanh toán | W trực tuyến của mình | W tiền mặt | R, D (xóa nợ, nhắc nợ) | R | — | — |
| Báo cáo vận hành | — | — | R | R | — | — |
| Tài khoản, vai trò | Tài khoản của mình | Của mình | R | R | W | BR-S38; IT Admin không kiêm |
| Tham số chính sách, AI, điều khoản | R (tham số hiển thị cho khách, bản điều khoản hiện hành) | R | R | W | R | BR-P10 |
| Kết nối dịch vụ ngoài | — | — | — | R | W | Không trả khóa bí mật |
| Nhật ký lưu vết | — | — | R | R (chỉ tham số, điều khoản) | R | — |
| Ảnh giấy tờ tùy thân | — | R (chi nhánh của đơn, khi xử lý) | R | — | — | BR-P13; ghi lưu vết mỗi lần cấp URL |
| Ảnh biên bản, chữ ký | R đơn của mình khi ≥ RECORDED | R | R | R | — | C-61 |

### 2.3. Tách biệt nhiệm vụ

| Quy tắc | Kiểm ở | Nguồn |
|---|---|---|
| Người ghi nhận hoặc xác minh sự cố không quyết định sự cố đó | I04, I06 | BR-S14, 19.14 |
| Người gửi bàn giao ca không tiếp nhận | H03, H04 | `[SOURCE]` cảnh 8 |
| ROM kiêm NVVH không tự đồng ý chuyển garage cho lệnh của mình | M04 | 19.9 |
| IT Admin không kiêm vai trò khác; tổ hợp hợp lệ chỉ ROM + NVVH, Giám đốc + ROM | Gán vai trò | BR-S38 |
| IT Admin không tự khóa, không tự đổi vai trò | `lock`, `role-assignments` | `[SOURCE]` `CANNOT_LOCK_SELF`, `CANNOT_CHANGE_SELF` |
| Chỉ Giám đốc đổi tham số, điều khoản | `PUT /policy-parameters`, `/terms-versions` | BR-P10 |

## 3. Thanh toán VNPay

### 3.1. Tạo thanh toán (`POST /payments`)

1. Kiểm quyền, `Idempotency-Key`, hợp đồng đã chấp nhận, cọc `PENDING` (hoặc `DEBT` với `purpose = DEBT`).
2. Trong giao dịch: tạo `payment` (`IN`, `PENDING`, `gateway_txn_ref` duy nhất, `amount` do máy chủ tính, `expires_at ≤ hold_expires_at` của đơn) `[REPORT]` BR-S36.
3. Ngoài giao dịch: dựng URL ký HMAC-SHA512 với `vnp_ExpireDate`; trả `paymentUrl`.

### 3.2. IPN (`GET /payments/vnpay/ipn`)

Thứ tự kiểm `[REPORT]`: chữ ký (97) → tồn tại giao dịch (01) → số tiền (04) → đã xử lý chưa (02) → ghi nhận (00). Lỗi nội bộ tạm thời trả 99 để VNPay gọi lại. Trong một giao dịch: khóa `payment` theo `gateway_txn_ref`, rồi `deposit`, ghi kết quả và chuyển D02, D12 hoặc D14. Đối chiếu bảng mã phản hồi với tài liệu VNPay hiện hành trước Phase 4 vì báo cáo trích từ tài liệu tại thời điểm viết.

| Tình huống | Xử lý |
|---|---|
| IPN lặp | Đã `SUCCEEDED` hoặc `FAILED` thì trả 02, không ghi lại; chỉ mục duy nhất `gateway_txn_ref` là chốt chặn cuối |
| IPN đến muộn sau khi đơn hủy do hết P | Ghi `SUCCEEDED`, trả 00, tạo `payment` OUT hoàn toàn bộ, thông báo khách (BR-S36) |
| IPN sai thứ tự (thất bại đến sau thành công) | Trạng thái cuối không lùi; ghi nhận vào `gateway_payload` để đối soát |
| Return URL | Chỉ đưa khách về KH-08; không đổi trạng thái; giao diện hỏi `GET /payments/{id}` |
| Không có IPN sau 15 phút | Tác vụ gọi API truy vấn giao dịch (querydr) của VNPay; kết quả xử lý như IPN |

### 3.3. Hoàn tiền

Hoàn cọc là khoản chi riêng: `payment` OUT `purpose = DEPOSIT_REFUND`, **không** đặt `reversal_of_payment_id` (ERD-28; trigger đòi giao dịch hoàn tác cùng `purpose` với giao dịch gốc, nên hoàn tác chỉ dùng để sửa giao dịch ghi nhầm, FR-33).

**VNPay (hoãn, xem `00` mục 5.5):** hoàn tự động qua API hoàn tiền (Q-04), dòng chi `PENDING` → `SUCCEEDED`/`FAILED`; giao dịch gốc gửi sang cổng là dòng `DEPOSIT` IN `SUCCESS` của cùng cọc. Khoản `FAILED` được báo cho ROM và giữ nguyên; ROM hoàn bằng chuyển khoản và ghi mã chứng từ ở QT-15, tạo một dòng chi mới `method = 'BANK_TRANSFER'`, `gateway_txn_ref` = mã chứng từ, `SUCCEEDED`. Khả năng hoàn một phần nhiều lần và giới hạn thời gian hoàn phải thử trên sandbox ở WI-20. Không gọi cổng thanh toán trong giao dịch CSDL; hoàn tiền là tác vụ pg-boss có khóa idempotency theo `payment.id`.

**Tiền mặt (ERD-27):** không lưu dòng chi "đang chờ" vì ràng buộc đòi két và người chi. Hủy đơn đã cọc chỉ đóng cọc (D03, D04) và báo khách; khoản chờ hoàn `pendingCashRefund = held_amount − deducted_amount − refunded_amount` (cọc đã đóng, thu bằng tiền mặt) được tính ra. NVVH chi tại quầy bằng `POST /payments/cash` với `purpose = DEPOSIT_REFUND`, lúc đó mới ghi dòng OUT vào két của ca. Ứng dụng kiểm số chi không vượt khoản chờ (422 `AMOUNT_MISMATCH`), không thêm vào trigger.

### 3.4. Tiền mặt

`POST /payments/cash` ghi vào `cash_float` của ca hiện tại của người thu; số tiền cọc phải khớp `required_amount` (`AMOUNT_MISMATCH`); `Idempotency-Key` bắt buộc; điều chỉnh chỉ bằng giao dịch hoàn tác, không sửa giao dịch gốc (FR-33).

## 4. Tệp

| Bước | Thiết kế |
|---|---|
| Xin tải lên | `POST /uploads { purpose, contentType, sizeBytes }`; kiểm quyền theo mục đích; JPEG, PNG, WebP, PDF; ≤ 10 MB; tạo `stored_file` `PENDING_UPLOAD`; trả URL PUT ký sẵn hạn 10 phút `[PROPOSED]` với `Content-Type` và `Content-Length` bị ràng trong chữ ký. `purpose` thuộc `INSPECTION_PHOTO`, `SIGNATURE`, `INCIDENT_PHOTO`, `GARAGE_PHOTO`, `IDENTITY_DOCUMENT`, `VEHICLE_DOCUMENT`, `CONTRACT` (CHECK trong CSDL); API và CSDL dùng chung một danh sách, giao diện và mock đã gửi đúng `INCIDENT_PHOTO` |
| Gắn vào nghiệp vụ | Lệnh nghiệp vụ nhận `fileId`; trong giao dịch kiểm tệp thuộc người gọi, đúng mục đích, đã tồn tại trên kho (HEAD), đọc 12 byte đầu để kiểm chữ ký tệp; đặt `ATTACHED`; ghi `object_key` của tệp vào cột của bảng nghiệp vụ theo ERD (khóa ngoại tới `stored_file.object_key`, ERD-11) |
| Đọc | `GET /files/{id}` kiểm quyền theo bảng 2.2, trả `downloadUrl` hạn 5 phút; tệp giấy tờ tùy thân ghi `audit_event` mỗi lần cấp (NFR-03) |
| Dọn | `PENDING_UPLOAD` quá 24 giờ chưa gắn thì xóa (11.9) |
| Bucket | `general` (ảnh biên bản, sự cố, chữ ký, garage), `identity` (giấy tờ tùy thân); cả hai private, mã hóa phía máy chủ; khóa đối tượng dạng `{purpose}/{yyyy}/{mm}/{fileId}`, không chứa tên người |
| Xóa theo thời hạn | Tác vụ hằng ngày đọc view `v_identity_document_retention` của nhóm, xóa đối tượng có `delete_after` đã qua và đặt `DELETED`, giữ bản ghi lưu vết; view tự hoãn khi còn khiếu nại chưa giải quyết thuộc các đơn liên kết (BR-P13, ERD-04) |

Không lưu ảnh dạng Base64 trong JSON hay CSDL. Kết luận về tuân thủ Luật 91/2025/QH15 và Nghị định 356/2025/NĐ-CP không nằm trong phạm vi kế hoạch kỹ thuật này; các biện pháp trên là tối thiểu theo báo cáo.

### 4.1. Số giấy tờ tùy thân (D-40)

| Hạng mục | Thiết kế |
|---|---|
| Chuẩn hóa | Bỏ khoảng trắng và dấu gạch, viết hoa, trước khi mã hóa và khi tìm |
| Mã hóa | Tất định kiểu SIV: `iv = HMAC-SHA256(k_mac, số)[0..12)`, rồi AES-256-GCM với `k_enc`; lưu `v1:` + base64(`iv` ‖ bản mã ‖ tag) vào `identity_document.doc_number_enc`. Cùng số cho cùng bản mã, nên tìm khách theo số giấy tờ (UC-10 bước 1) bằng so khớp đúng, không thêm cột. Chỉ lộ việc hai bản ghi trùng số; IV chỉ lặp khi chính số lặp nên không phá an toàn của GCM. Dùng `node:crypto`, không thêm thư viện |
| Khóa | `IDENTITY_DOC_KEY`: 32 byte base64 trong `.env`, khác `JWT_SIGNING_KEY`; HKDF-SHA256 tách `k_enc` và `k_mac`. Thiếu hoặc sai độ dài thì dừng khi khởi động. `.env.example` để trống. Tiền tố `v1` để đổi khóa: thêm `v2`, giải mã theo tiền tố, mã hóa lại dần |
| Hiển thị | API trả `docNumberMasked` (giữ 4 ký tự cuối). Giải mã đầy đủ chỉ cho NVVH chi nhánh của đơn hoặc ROM khi cần, mỗi lần ghi `audit_event` (NFR-03) |
| Log | Không ghi số giấy tờ, kể cả đã che, vào log vận hành |
| Thời hạn lưu | Tác vụ BR-P13 xóa ảnh; số đã mã hóa ở lại trong bản ghi theo ERD |
| Kiểm điều kiện người thuê | Máy chủ tính `age_ok` và `license_class_checked` (luôn đặt `true` khi đã kiểm, để `trg_renter_verification_license` làm chốt chặn cuối); NVVH chỉ xác nhận `identity_match`. Xe gắn máy (hạng yêu cầu `NONE`) không cần GPLX nhưng cần ngày sinh (đủ 16 tuổi tại giờ nhận); hạng yêu cầu A1, A, B phải đủ 18 tuổi (BR-L03). Trigger của nhóm chỉ kiểm ngưỡng 16 của xe gắn máy nên ngưỡng 18 do ứng dụng giữ |

## 5. Idempotency

| Hạng mục | Thiết kế |
|---|---|
| Phạm vi khóa | (`account_id`, phương thức, mẫu đường dẫn, khóa) |
| Dấu vân tay | SHA-256 của thân yêu cầu đã chuẩn hóa và tham số đường dẫn |
| Vòng đời | Chèn `IN_PROGRESS` trong cùng giao dịch của lệnh; lưu mã HTTP, header cần thiết (`ETag`, `Location`, `Retry-After`) và thân phản hồi trước khi cam kết; giao dịch hủy thì bản ghi cũng hủy |
| Gửi lại cùng khóa, cùng thân | Trả phản hồi đã lưu; **không** kiểm lại `If-Match`, để client mất phản hồi sau khi giao dịch đã cam kết vẫn nhận kết quả cũ |
| Cùng khóa, thân khác | 422 `IDEMPOTENCY_KEY_REUSED` |
| Hai yêu cầu trùng khóa cùng lúc | `INSERT … ON CONFLICT DO NOTHING` trong giao dịch của lệnh: yêu cầu sau chờ yêu cầu đầu cam kết rồi trả phản hồi đã lưu; yêu cầu đầu hủy thì yêu cầu sau tự chạy. Không có mã 409 (D-26) |
| Hạn | 24 giờ `[REPORT]`; dọn hằng ngày. Tính duy nhất của giao dịch tiền không dựa vào hạn này mà dựa vào `gateway_txn_ref` và `payment.id` |

## 6. Tích hợp AI

### 6.1. RP-01

- I02 đưa tác vụ `rp01.propose` vào hàng đợi trong cùng giao dịch `[REPORT]`.
- Worker: tính mức nền bằng luật (hàm thuần, có test theo bảng); nếu `RP01_ENABLED`, gọi LLM qua adapter với timeout `RP01_TIMEOUT` (≤ 60 giây), đầu ra theo JSON schema có danh mục hướng xử lý cố định; kiểm schema; chặn đề xuất thấp hơn mức nền ở nhóm an toàn.
- Lưu `ai_proposal` với `baseline`, `ai` (null nếu lỗi, tắt, sai schema), `model_version`, `input_snapshot` đã lọc; thực hiện I03.
- Dữ liệu gửi đi: loại sự cố, hạng mục, mô tả đã lọc số điện thoại, số giấy tờ, email, họ tên; không gửi ảnh `[REPORT]`. Lọc bằng biểu thức chính quy trên mô tả tự do và danh sách tên khách của đơn.
- Không ghi prompt và phản hồi thô vào log ứng dụng.
- AI không chuyển FSM nào ngoài I03, không đụng tiền; I04 luôn do ROM (BR-P12, NFR-07).

### 6.2. RP-02

- Điểm rủi ro: bộ xử lý `reservation` gọi `ml` `POST /risk-score` với timeout `RP02_TIMEOUT` (≤ 3 s, mặc định 1 s) trước khi mở giao dịch giữ lịch; lỗi hoặc tắt thì dùng Bonus-Malus tính trong lõi `[REPORT]`. Lưu `risk_score` (`method`, `model_version`, yếu tố) và gắn vào đơn.
- Chưa đủ dữ liệu thì `customerRisk = null`, đơn không bị chuyển chờ duyệt (R02) `[REPORT]`.
- Dự báo nhu cầu: `ml` chạy định kỳ, ghi qua `/internal/ml/demand-forecasts` bằng token dịch vụ; endpoint này không mở qua Nginx `[REPORT]`. Lưu theo ERD mới: hai mức loại xe và mẫu xe, mỗi dòng đúng một mức (ERD-03).
- Không thêm vector database, RAG hay framework agent.
- Đồng ý `AI_PERSONALIZATION`: khách không đồng ý thì không dùng dữ liệu của khách cho gợi ý; điểm rủi ro vẫn tính theo căn cứ hợp đồng hay không là câu hỏi pháp lý mở (Q-08).

## 7. Sự kiện đẩy (SSE)

| Hạng mục | Thiết kế |
|---|---|
| Endpoint | `GET /events/stream`, `text/event-stream`, Bearer (client đọc bằng `fetch`) |
| Loại | `entity.updated` (`entityType`, `entityId`, `status`), `notification.created` (`id`) (C-64) |
| Lọc | Theo phạm vi của người nhận: chi nhánh, khách chủ sở hữu, người nhận thông báo |
| Phát | Sau khi giao dịch cam kết, từ `domain_event` (02 mục 5.6) |
| `Last-Event-ID` | `id` của sự kiện là `domain_event.id`; nối lại thì gửi các sự kiện sau id đó trong 7 ngày và thuộc phạm vi |
| Duy trì | Dòng chú thích mỗi 25 giây |
| Token hết hạn | Máy chủ đóng luồng khi `exp` đến; client refresh và nối lại |
| Tài nguyên | Giới hạn 5 luồng mỗi tài khoản; dọn khi đóng |

## 8. Ngoại tuyến

- Hàng đợi client gửi lần lượt theo bản ghi, mỗi lệnh có `Idempotency-Key`; ảnh tải trước, lệnh sau.
- Máy chủ phân biệt lỗi vĩnh viễn (400, 403, 409, 412, 422) và lỗi tạm (5xx, 429, mạng), đúng như `queue.ts` đang xử lý.
- Lệnh từ hàng đợi được kiểm quyền tại thời điểm đồng bộ, không tại thời điểm tạo.
- `PUT /inspections/{id}/sections/{group}` chỉ nhận khi biên bản `IN_PROGRESS`; sau K02 trả 409, dữ liệu ngoại tuyến không ghi đè biên bản đã khóa (NFR-05).
- Không thêm endpoint đồng bộ hàng loạt.

## 9. Thông báo và email

- `notification` ghi trong giao dịch qua tác vụ; email gửi bằng tác vụ pg-boss sau cam kết, thử lại với độ trễ tăng dần `[REPORT]`.
- Nội dung thông báo khách ở I04 lấy từ bản ROM đã sửa (`qt/notify-customer`).
- Không đưa số giấy tờ, ảnh vào email.

## 10. Quan sát và vận hành

| Hạng mục | Thiết kế |
|---|---|
| Log | JSON có cấu trúc (pino); `requestId` (header `X-Request-Id` hoặc sinh mới), `accountId`, `route`, mã HTTP, thời gian. Không log thân yêu cầu mặc định; không log token, mật khẩu, số giấy tờ, khóa bí mật, URL ký sẵn |
| Lưu vết nghiệp vụ | `audit_event` append-only, tách khỏi log vận hành; có `request_id` để đối chiếu |
| Health | `GET /health/live`, `GET /health/ready` (CSDL, kho tệp, pg-boss); không qua `/api/v1`, chỉ mạng nội bộ |
| Cảnh báo | Tác vụ lỗi hết lần thử, khóa `key_strict_fifo` bị chặn, IPN sai chữ ký liên tục, đối soát VNPay lệch, LLM lỗi liên tục |
| Hiệu năng | Đo P95 của `/availability`, `/vehicles/{id}`, `/vehicles/{id}/timeline` theo NFR-08 |

## 11. Đối chiếu OWASP API Security

| Rủi ro | Biện pháp |
|---|---|
| Broken object level authorization | Lớp 3 ở mục 2.1; test ma trận khách khác, chi nhánh khác cho mọi endpoint có `{id}` |
| Broken function level authorization | Route guard; test từng vai trò cho mọi lệnh |
| Mass assignment | DTO liệt kê trường cho phép (`whitelist`, `forbidNonWhitelisted`); PATCH không nhận `status`, `version`, `branchId` ngoài danh sách |
| SQL injection | Prisma có tham số; SQL thuần dùng `Prisma.sql` |
| SSRF | Chỉ HT-07 đến HT-09 nhận URL; kiểm lược đồ `https`, chặn địa chỉ nội bộ khi `test` kết nối; môi trường `PRODUCTION` của VNPay chỉ cho IT Admin bật |
| Tải tệp độc | Giới hạn loại, kích thước, kiểm chữ ký tệp, bucket private, không phục vụ từ cùng origin |
| Credential stuffing | Giới hạn theo tài khoản và IP, khóa tạm, danh sách mật khẩu phổ biến |
| Giả mạo IPN | HMAC-SHA512 so sánh thời gian hằng; kiểm số tiền, mã giao dịch |
| Lộ dữ liệu | Phép chiếu theo vai trò (04 mục 5); `no-store` |
| Sửa lưu vết | Quyền CSDL + trigger |
| Prompt injection RP-01 | Đầu ra theo schema, danh mục đóng; luật nền làm sàn; ROM quyết định |
