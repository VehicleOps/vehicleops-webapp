# 07. Kiểm thử và tích hợp front-end

Trạng thái: DRAFT.

## 1. Chiến lược kiểm thử

Kiểm theo rủi ro, không theo phần trăm độ phủ.

| Mức | Công cụ | Đối tượng | Chạy trên |
|---|---|---|---|
| Đơn vị | Vitest | Bảng FSM, guard, tính tiền, kiểm miền tham số và ràng buộc chéo, quyền, luật nền RP-01, Bonus-Malus | Không cần CSDL |
| Tích hợp | Vitest + Testcontainers PostgreSQL 16 + MinIO | Giao dịch, ràng buộc, đồng thời, idempotency, phiên, IPN, tác vụ định thời, quyền xem tệp, lưu vết | CSDL thật; không dùng CSDL giả để khẳng định tính đúng đồng thời |
| Hợp đồng | Vitest + `openapi.json` | Mỗi phản hồi trong test tích hợp được kiểm theo schema; snapshot OpenAPI so với bản đã duyệt | CI |
| Đầu cuối | Playwright (bộ `frontend/e2e`, `e2e-pwa` hiện có) | Năm ứng dụng với back-end thật | Docker Compose môi trường test |
| Hiệu năng | k6 hoặc autocannon | NFR-08 (100 xe, 10 người dùng đồng thời), NFR-14 | Phase 8 |

Bảng chuyển trạng thái sinh ca tự động: mỗi dòng một ca hợp lệ; mỗi cặp (trạng thái, lệnh) không có trong bảng một ca 409 `[REPORT]` PT-3.

## 2. Ma trận truy vết các kịch bản bắt buộc

| Mã | Yêu cầu | API | Bất biến | Mức | Kỳ vọng |
|---|---|---|---|---|---|
| T-01 | BR-S02, S35, NFR-06 | `POST /rental-orders` × 50 song song, mẫu còn 1 xe | Không trùng lịch | Tích hợp | Đúng 1 `SUCCEEDED`; còn lại `REJECTED` kèm gợi ý cùng loại |
| T-02 | `[REPORT]` idempotency | `POST /rental-orders` cùng khóa | Không tạo hai yêu cầu | Tích hợp | Cùng `requestId` |
| T-03 | `[REPORT]` | Cùng khóa, thân khác | — | Tích hợp | 422 `IDEMPOTENCY_KEY_REUSED` |
| T-04 | BR-S26, C-70 | Khách rủi ro 0,45 tự đặt và NVVH tạo hộ | Không giữ lịch | Tích hợp | Cả hai `PENDING_APPROVAL`, không có hold, không có cọc |
| T-05 | FR-29 | ROM duyệt khi xe vừa bị giữ | Không trùng lịch | Tích hợp | Yêu cầu `REJECTED`, đơn vẫn `PENDING_APPROVAL` |
| T-06 | NFR-06 | Hai NVVH cùng `POST /inspections/{id}/confirm` cùng ETag | Một lần V04, R07 | Tích hợp | Một 200, một 412 |
| T-07 | NFR-06 | Hai ROM cùng `POST /incidents/{id}/decision` | Một quyết định | Tích hợp | Một 200, một 412 hoặc 409 |
| T-08 | `[REPORT]` | Lệnh ghi thiếu `If-Match` | — | Tích hợp | 428 |
| T-09 | `[REPORT]` | `If-Match` cũ | — | Tích hợp | 412 |
| T-10 | NFR-02 | Khách đọc đơn, biên bản, tệp, sự cố của khách khác | — | Tích hợp | 403 |
| T-11 | NFR-01 | NVVH CN-Q3 đọc, ghi đơn CN-Q1 | — | Tích hợp | 403; danh sách không chứa |
| T-12 | BR-S14, BR-S38 | Người ghi nhận quyết định sự cố; người gửi tiếp nhận ca; gán IT Admin kiêm ROM | — | Tích hợp | 403; 422 và vai trò cũ giữ nguyên |
| T-13 | FR-25 | IPN sai chữ ký | Không ghi nhận | Tích hợp | `RspCode 97` |
| T-14 | FR-25 | IPN sai số tiền | Không ghi nhận | Tích hợp | `04` |
| T-15 | FR-25 | IPN gọi lặp | Một payment | Tích hợp | `00` rồi `02` |
| T-16 | BR-S36 | IPN thành công sau khi hết P | Đơn không phục hồi | Tích hợp | `00`; đơn `CANCELLED`; có payment OUT hoàn |
| T-17 | NFR-05 | Lệnh thành công, client mất phản hồi, gửi lại cùng khóa | Không làm hai lần | Tích hợp | Cùng phản hồi, không 412 |
| T-18 | `[REPORT]` pg-boss | Tiến trình dừng giữa tác vụ giữ lịch | Không có đơn dở dang | Tích hợp | Tác vụ chạy lại; kết quả duy nhất |
| T-19 | NFR-07 | LLM quá thời gian chờ | I03 vẫn xảy ra | Tích hợp | Đề xuất chỉ có `baseline`, `ai = null` |
| T-20 | BR-S15 | Giám đốc đổi H sau khi đơn chốt | Đơn cũ không đổi | Tích hợp | `cancellation-quote` dùng H của snapshot |
| T-21 | NFR-05 | Gửi nhóm biên bản sau khi đã K02 | Không ghi đè | Tích hợp | 409 |
| T-22 | NFR-03, C-61 | Khách xem ảnh giấy tờ của mình; khách xem ảnh biên bản nháp | — | Tích hợp | 403; 403 |
| T-23 | BR-S34 | Sửa biên bản đã CONFIRMED | Bất biến | Tích hợp | 409 |
| T-24 | C-58 | Khóa tài khoản khi phiên còn hạn | Mất quyền ngay | Tích hợp | Yêu cầu kế tiếp 401 |
| T-25 | NFR-06 | Tác vụ hết hạn P và IPN cùng lúc | Một kết quả nhất quán | Tích hợp | Hoặc HELD và đơn CONFIRMED, hoặc CANCELLED kèm hoàn tiền |
| T-26 | NFR-04 | `UPDATE`, `DELETE` trên `audit_event` | Bất biến | Tích hợp | Lỗi CSDL |
| T-27 | FR-32, ERD-05 | Hai lần gia hạn, đổi bảng giá giữa hai lần | Giá đã chốt không đổi | Tích hợp | Mỗi lần gia hạn có một `rental_extension` với giờ trả cũ, mới và `extension_amount` bằng giá đã báo; `price_snapshot` của đơn không đổi (TC-ORD-009) |
| T-28 | NFR-08 | Truy vấn khả dụng, trạng thái xe, dòng thời gian | — | Hiệu năng | P95 ≤ 2 s |
| T-29 | ERD-19 | Mỗi trigger chỉ kiểm được giữ lại: một ca ghi vi phạm thẳng bằng SQL, một ca qua API | Bị chặn | Tích hợp | SQL: lỗi CSDL; API: ứng dụng chặn trước với mã nghiệp vụ, không ra 500 |
| T-30 | ERD-21, BR-S13, BR-S30 | Ghi vi phạm giao thông sau khi xe đã đổi chi nhánh nhờ đơn one-way | Ghi được | Tích hợp | Chi nhánh của sự cố là chi nhánh nhận của đơn |
| T-31 | ERD-06 | Công bố điều khoản có hiệu lực từ ngày mai, rồi đăng ký và ký hợp đồng hôm nay | Dùng bản hiện hành | Tích hợp | Sự đồng ý, hợp đồng tham chiếu bản hiện hành; ngày mai tham chiếu bản mới |
| T-32 | Q-04, ERD-28 | Hoàn qua VNPay trả `FAILED`, ROM hoàn thủ công cùng số tiền | Được | Tích hợp | Hai `payment` OUT `DEPOSIT_REFUND` (một `FAILED`, một `SUCCEEDED`), không đặt `reversal_of_payment_id`; `refunded_amount` chỉ tính khoản thành công |
| T-33 | D-35 | Bonus-Malus theo thứ tự: 8 lượt sạch rồi 2 lượt có sự cố; 20 lượt sạch rồi 4 lượt có sự cố; 1 sự cố rồi 3 lượt sạch; khách mới | 40; 80; 25; `null` | Đơn vị | Giới hạn 0–100 sau mỗi lượt; với θ = 30 hai ca đầu chờ duyệt, ca thứ ba không |
| T-34 | D-35, D-36 | Đơn có vi phạm giao thông đã `CLOSED`, có khoản phí `INCIDENT` | Tính là sự cố quy trách nhiệm của lượt thuê đó | Tích hợp | Sự cố đóng sau lượt thuê kế tiếp vẫn tính vào đúng lượt của đơn vi phạm |
| T-35 | D-36 | Hết `holdback_until` khi đơn còn vi phạm `VERIFIED` | Không hoàn phần giữ | Tích hợp | Sau khi vi phạm `PROCESSED`, tiền phạt trừ vào khoản giữ (D08) rồi mới hoàn phần còn lại |
| T-36 | D-37, BR-L08 | ROM hủy đơn đã cọc sau mốc H với `cause = FACILITY` | Cọc D03, hoàn toàn bộ | Tích hợp | `cancellation-quote?cause=FACILITY` trả cùng số tiền; lưu vết có `cause` |
| T-37 | D-37, BR-P02 | ROM hủy sau mốc H với `cause = CUSTOMER_REQUEST`; ROM hủy không gửi `cause`; khách gửi `cause = FACILITY` | D04 mất phần cọc giữ chỗ; 400 `REQUIRED`; khách: 400 `NOT_ALLOWED_FOR_ROLE` | Tích hợp | Khách và NVVH không chọn được hoàn đủ |
| T-38 | D-40 | Lưu cùng số giấy tờ hai lần với cách viết khác (khoảng trắng, chữ thường); tìm khách theo số | Cùng bản mã; tìm thấy | Đơn vị, tích hợp | Phản hồi chỉ có số đã che; log không có số |
| T-39 | D-40 | Khởi động thiếu hoặc sai độ dài `IDENTITY_DOC_KEY` | Không khởi động | Đơn vị | Thông báo lỗi không in giá trị khóa |
| T-40 | D-40, BR-L03 | Khách 15 tuổi thuê xe gắn máy; khách 16 tuổi thuê xe gắn máy | 422 `UNDERAGE`; đạt | Tích hợp | Tính tuổi tại giờ nhận |
| T-43 | D-40, BR-L03 | Khách 17 tuổi thuê xe cần hạng A1; đúng 18 tuổi tại giờ nhận | 422 `UNDERAGE`, không lưu giấy tờ; đạt | Tích hợp | Ngưỡng theo hạng mẫu xe yêu cầu |
| T-41 | D-40, BR-L02 | GPLX A1 thuê xe trên 125 cc; GPLX hết hạn trước giờ nhận; GPLX B2 cũ thuê ô tô 5 chỗ | 422 `LICENSE_CLASS_INSUFFICIENT`; 422 `LICENSE_EXPIRED`; đạt | Tích hợp | Quy đổi hạng cũ theo `fn_license_covers` |
| T-42 | D-40 | NVVH gửi `ageOk = true` cho khách chưa đủ tuổi | Máy chủ bỏ qua giá trị gửi lên, vẫn 422 | Tích hợp | Hai ô kiểm tuổi và hạng chỉ do máy chủ tính |
| T-44 | D-41, BR-P02 | Quá giờ nhận + W, đơn đã có giấy tờ người thuê ghi tại quầy | Đơn vẫn `CONFIRMED`, cọc không đổi; đơn hiện ở Việc hôm nay "Quá giờ nhận, đang làm thủ tục" | Tích hợp | Tương tự khi chỉ có biên bản `PICKUP` chưa hủy |
| T-45 | D-41, R06 | Quá giờ nhận + W, đơn không có giấy tờ, không có biên bản | `NO_SHOW`; cọc D04 mất phần giữ chỗ (D11 nếu chưa cọc); lịch giữ được giải phóng | Tích hợp | Đồng hồ giả lập |
| T-46 | D-41 | Ghi giấy tờ (TN-06) đồng thời với tác vụ không đến nhận | Chỉ một kết quả: hoặc giấy tờ ghi được và đơn vẫn `CONFIRMED`, hoặc đơn `NO_SHOW` và lệnh ghi giấy tờ nhận 409 `INVALID_TRANSITION` | Tích hợp | Không có trạng thái vừa có giấy tờ vừa `NO_SHOW` |
| T-47 | D-41 | Đơn bị bỏ qua vẫn `CONFIRMED` khi tới giờ nhận của đơn kế tiếp trên cùng xe (trừ khoảng đệm) | Mục mới trong Hộp thư ROM; không tự chuyển trạng thái | Tích hợp | — |
| T-48 | D-42 | Giao xe khi cọc HELD nhưng chưa thu tiền thuê | 422 `GUARD_FAILED` có `RENTAL_FEE_NOT_PAID`; đơn vẫn `CONFIRMED` | Tích hợp | — |
| T-49 | D-42 | Thu tiền thuê lệch số phải thu; thu đúng; gửi lại cùng Idempotency-Key | 422 `AMOUNT_MISMATCH`; một `order_charge` `OTHER` và một `payment` `CHARGE_PAYMENT` vào Cash Float; khoản thứ hai khi đơn còn `CONFIRMED` bị từ chối 409; chi tiết đơn trả khoản này với `kind = RENTAL`, phí trễ tạo ở R12 với `kind = LATE_FEE`; lần gửi lại trả kết quả cũ, không tạo dòng mới | Tích hợp | — |
| T-50 | D-42 | Đơn có phí gia hạn chưa trả, trả xe không hư hỏng | R12 trừ phí gia hạn vào cọc cùng phí trễ; nếu đã trả tại quầy thì không trừ | Tích hợp | — |
| T-51 | D-43 | Trả xe có sự cố hư hỏng `VERIFIED`, cọc 5.000.000, giữ 30% | D06: giữ toàn bộ 5.000.000, không hoàn; khách thấy "Đang chờ xử lý sự cố" | Tích hợp | — |
| T-52 | D-43 | Tiếp T-51: ROM duyệt đền 2.000.000 trong thời gian giữ | D08 trừ 2.000.000; D06 hoàn 1.500.000, giữ 1.500.000 đến `holdback_until` cũ | Tích hợp | Tỷ lệ tính trên cọc gốc |
| T-53 | D-43 | Hết `holdback_until`, sự cố còn `PROPOSAL`; sau đó ROM duyệt mức 0 | Tác vụ không chạy D09; sau khi duyệt: D08 rồi D09 ở lần chạy kế tiếp, hoàn phần còn giữ | Tích hợp | — |
| T-54 | D-44 | Kiểm tra sẵn sàng thiếu `energyLevel`; `energyLevel` dưới `ENERGY_MIN`; đạt ngưỡng | 400; 422 `READINESS_CHECK_FAILED` có C2, xe ở lại `CLEANING`; V09 khi C1–C6 đạt, audit có giá trị đo | Tích hợp | — |
| T-55 | D-45 | Đơn đã thu tiền thuê bị hủy trước bàn giao (giấy tờ không đạt; ROM hủy do cơ sở) | Một dòng chi `CHARGE_PAYMENT` `OUT` bằng khoản thu, vào Cash Float ca đang mở; cọc theo chính sách hủy (do cơ sở thì hoàn đủ) | Tích hợp | — |
| T-56 | D-45 | Hủy khi chi nhánh không có ca mở | 422 `NO_OPEN_SHIFT`; đơn vẫn `CONFIRMED` | Tích hợp | — |
| T-57 | D-50 | NVVH xác minh sự cố có `findings`; đọc chi tiết bằng NVVH, ROM cùng chi nhánh, ROM khác chi nhánh, khách, IT Admin | NVVH và ROM đúng chi nhánh thấy `findings`; ROM khác chi nhánh 403; khách và IT Admin không có trường `findings`; nhật ký HT-10, GD-04 không chứa nội dung `findings` | Tích hợp | — |
| T-58 | D-50 | `findings` có số điện thoại, số CCCD, email, họ tên khách; gọi RP-01 với LLM giả | Nội dung gửi LLM và `ai_proposal.input_snapshot` không còn các giá trị đó; bản gốc trong lưu vết I02 không đổi | Tích hợp | Kiểm bằng chuỗi gốc |
| T-59 | D-51 | Mỗi loại sự cố trong bảng, LLM giả không phản hồi | Đề xuất dùng đúng mức nền, ưu tiên và cờ chặn theo bảng; không báo lỗi kỹ thuật (TN-17b, QT-06c) | Đơn vị và tích hợp | — |
| T-60 | D-51 | Sai lệch nhóm an toàn (phanh) phát hiện khi nhận lại | Mức nền Rất cao, Khẩn, chặn khai thác; C4 không đạt đến khi ROM xử lý | Tích hợp | — |
| T-61 | D-51, AC-14 | ROM điều chỉnh mức khác mức nền không nhập lý do; có lý do | 400 ở trường lý do; có lý do thì ghi `ai_proposal.decision = ADJUST` kèm lý do | Tích hợp | — |
| T-62 | D-51 | Đề xuất RP-01 có cờ chặn khai thác, ROM chưa duyệt | Không có thay đổi trạng thái xe hay tiền nào do đề xuất; chỉ sau I04 mới tác động | Tích hợp | Human-in-the-loop |
| T-63 | D-53 | ROM hẹn ngày bảo dưỡng trùng lịch giữ của đơn; không trùng | 409 `SCHEDULE_CONFLICT` tại `scheduledStartAt`; không trùng: lệnh `OPEN`, lịch giữ 24 giờ từ 00:00 ngày đó, xe vẫn `AVAILABLE` tới giờ bắt đầu | Tích hợp | — |
| T-64 | D-53 | Xe hỏng (V08) khi còn đơn nhận sau 6 giờ | Lệnh được lập, lịch giữ kết thúc tại giờ nhận của đơn, quản lý nhận `VEHICLE_SWAP_REQUIRED` | Tích hợp | — |
| T-65 | D-53 | V08 ngay sau khi trả xe | Lịch giữ bảo dưỡng bắt đầu khi hết khoảng đệm của lượt vừa trả; không vi phạm chống trùng | Tích hợp | — |
| T-66 | D-53, BR-S32 | Chuỗi chạm L; NVVH bắt đầu, gửi garage; ROM `CONTINUE` rồi bắt đầu lại | 422 `CONSECUTIVE_DECISION_REQUIRED`; sau `CONTINUE` thì đạt | Tích hợp | — |
| T-67 | D-53, BR-S32 | Ba sự cố từ cùng lần nhận lại, lần lượt ba lệnh | Không lệnh nào có `previous_order_id`; không bật cờ liên tiếp | Tích hợp | — |
| T-68 | D-53, C-82 | Gọi `POST /vehicles/{id}/maintenance-deferral` | 404 | Hợp đồng | Đường dẫn đã bỏ |
| T-69 | D-49 | Xe mất ghi nhận lúc t0 (đơn đã quá hạn); ROM chốt mất hẳn lúc t0 + 3 ngày | `actual_return_at = t0`; phí trễ tính đến t0, bằng với khi ROM chốt ngay tại t0 | Tích hợp | So hai lần chốt |
| T-70 | D-54 | Xe hoàn tất lệnh từ V08 (có sự cố), rồi lệnh từ V10, rồi lệnh định kỳ | Mốc km chỉ đổi sau lệnh định kỳ; cờ đến hạn vẫn bật sau hai lệnh sửa nếu quãng đường đã vượt | Tích hợp | — |
| T-71 | D-54 | Xe nhập với ODO 40.000, chưa có lệnh định kỳ, đi thêm dưới ngưỡng | Không bật cờ đến hạn; mốc là 40.000 | Tích hợp | — |
| T-72 | D-54 | Quyết định "Bảo dưỡng ngay" cho xe `RESERVED` | Back-end từ chối, xe và đơn không đổi; lỗi có nhãn tiếng Việt | Tích hợp | — |
| T-73 | D-62 | Ca mở 0 đ, chi hoàn 1.500.000 đ | 422 `INSUFFICIENT_CASH`; két không đổi; khoản hoàn vẫn chờ | Tích hợp | — |
| T-74 | D-62 | Ca mở với số đếm 2.000.000 đ, chi hoàn 1.500.000 đ | Chi được; số dư két 500.000 đ | Tích hợp | — |
| T-75 | D-62 | Két còn 1.000.000 đ, hai lệnh chi 700.000 đ đồng thời, lặp 100 lần | Mỗi lần chỉ một lệnh thành công; lệnh còn lại 422 `INSUFFICIENT_CASH`; số dư không âm | Đồng thời | — |
| T-76 | D-63 | Đọc chi tiết sự cố bằng ROM và bằng khách | ROM có `recordedByName`, `verifiedByName`; khách không có hai trường này | Tích hợp | — |
| T-77 | D-63 | `allowedActions` của xe ở các trạng thái: mới, ngưng khai thác còn hoặc không còn lượt thuê mở, sau V06 chưa và đã xác nhận thu hồi, đang cho thuê; gọi bằng ROM và NVVH | Đúng danh sách lệnh theo vai trò; mỗi lệnh có trong danh sách gọi được, lệnh không có thì bị từ chối | Tích hợp | Đối chiếu với guard |
| T-78 | D-63 | Snapshot OpenAPI | `openapi` là 3.0.3; `RefundView.reason` có hai giá trị; `/audit-events` có `oneOf` hai dạng | Hợp đồng | — |

Mỗi test case TC-xxx ở Phụ lục báo cáo được gắn vào ít nhất một test tự động ở Phase tương ứng; danh sách đầy đủ lập ở Phase 0 từ `11_phuluc.tex` và `thiet-ke-chung/test-case/`.

## 3. Test harness thay cho `/demo/*`

E2E hiện dùng token cố định (`Authorization: Bearer kh1`), `POST /demo/reset`, `POST /demo/scenarios/{tên}` (`in-progress`, `pending-approval`, `incident-proposal`...), `/demo/vnpay/pay`.

Đề xuất `[PROPOSED]`:

- Module `test-support` chỉ nạp khi `NODE_ENV=test` **và** biến `ENABLE_TEST_SUPPORT=1`; không có trong image production (loại khỏi build bằng điều kiện nạp module và kiểm tra khởi động: nếu `NODE_ENV=production` mà biến bật thì dừng).
- Giữ cùng đường dẫn `/demo/reset`, `/demo/scenarios/{tên}`, `/demo/vnpay/pay`, `/demo/clock/advance` trong môi trường test để không phải sửa `e2e/helpers.ts` ở bước đầu.
- Kịch bản dựng dữ liệu bằng service nghiệp vụ thật (gọi lệnh), không chèn SQL thẳng, để dữ liệu luôn hợp lệ với FSM.
- Token cố định: `helpers.ts` đổi sang đăng nhập `POST /auth/login` và giữ token trong bộ nhớ test; đây là thay đổi nhỏ ở test, không ở ứng dụng.
- Giả lập VNPay: endpoint test tự ký IPN bằng khóa sandbox của môi trường test và gọi vào `/payments/vnpay/ipn` thật.
- Đồng hồ: `Clock` giả của môi trường test, đẩy bằng `/demo/clock/advance`, đồng thời kích hoạt tác vụ định thời.

## 4. Chuyển sang kiểu sinh từ OpenAPI

| Bước | Việc | Thay đổi front-end |
|---|---|---|
| 1 | Back-end xuất `openapi.json` | Không |
| 2 | `packages/api-client` thêm script `openapi-typescript` sinh `generated.ts`; `client.ts` giữ nguyên | Thêm tệp sinh |
| 3 | Từng app thay kiểu viết tay trong `apps/*/src/types.ts` bằng kiểu sinh, theo từng màn | Đổi import; lỗi biên dịch chỉ ra chỗ lệch |
| 4 | Xóa kiểu viết tay khi không còn dùng | Xóa |

Không viết lại `api-client`: wrapper hiện có đã xử lý refresh một lần, `If-Match`, `Idempotency-Key`, Problem Details, SSE.

## 5. Bảng thay thế mock

| API, tính năng | Hành vi mock | Back-end thật | Ảnh hưởng front-end | Cách chuyển | Kiểm chứng |
|---|---|---|---|---|---|
| Đăng nhập, refresh | Cookie `refresh_token`, đồng hồ giả | Như mock, Argon2id, phiên trong CSDL | Không | Trỏ `VITE_API_BASE` | E2E đăng nhập, T-24 |
| Định danh | `DT-1027`, `SC-089` | Mã nghiệp vụ (D-03) | Không | — | E2E |
| Đặt xe | Xử lý trong bộ nhớ, tuần tự | pg-boss `key_strict_fifo`, exclusion | Không; `Retry-After` có thể khác | — | T-01, AC-01 |
| Cọc dự phòng | 20%, 7 ngày | Tham số 30%, 15 ngày | Không; kịch bản `debt` (quá hạn 9 ngày) cần đổi mốc | Sửa kịch bản test | E2E công nợ |
| Phí trễ | Theo BR-P03, Q-02 | Theo BR-P03, Q-02 | Không | — | Test đơn vị |
| IPN, VNPay | Trang giả lập | Sandbox VNPay; test dùng giả lập ký IPN | Không | — | T-13 đến T-16 |
| Tệp | Kho giả lập `/demo/storage` | MinIO, URL ký sẵn | Không; URL có host khác, cần CORS ở MinIO | Cấu hình CORS bucket | E2E sự cố có ảnh |
| `/incidents/{id}/resolve` | Có | Giữ (D-04) | Không | — | E2E QT-07 |
| `If-Match` ở lệnh hàng đợi | Không bắt | Miễn theo D-05 | Không | — | `e2e-pwa` |
| Ràng buộc chéo tham số | Kiểm từng khóa | Kiểm bộ giá trị | Không | — | Test GD-01b |
| `paymentId` trong thân | Bí danh của `id` | Bỏ | Không (front-end đọc `id`) | — | E2E KH-08 |
| Trang quay về từ VNPay | Mock tự thêm `?paymentId=` vào `returnUrl` | VNPay thật nối tham số `vnp_*` vào `vnp_ReturnUrl` | Trang quay về đang đọc tham số `paymentId` | Back-end đặt `vnp_ReturnUrl = returnUrl?paymentId={id}`; kiểm trên sandbox rằng chuỗi truy vấn được giữ. Nếu không giữ được: đặt `vnp_TxnRef` bằng `payment.id` và trang quay về đọc `vnp_TxnRef` (thay đổi nhỏ ở front-end, cần duyệt) | Sandbox VNPay, E2E KH-08 |
| `X-Active-Role` | Ghi đè vai trò | Không có | Kiểm không có app nào gửi | — | Quét mã |
| SSE | Hai loại sự kiện | Như mock | Không | — | `realtime.spec.ts` |

Thay đổi phá vỡ chỉ thực hiện sau khi duyệt; mỗi thay đổi ghi file và nơi gọi bị ảnh hưởng.

## 6. Thứ tự chuyển

Một ứng dụng không thể dùng nửa mock nửa back-end thật vì dữ liệu ở hai nơi không khớp (đơn tạo ở mock không có ở CSDL). Vì vậy:

1. Trong Phase 1 đến 7, mỗi Phase được kiểm bằng test tích hợp và test hợp đồng của back-end, với bảng hình dạng phản hồi lập ở Phase 0 làm chuẩn so sánh. Front-end vẫn chạy với mock.
2. Một ứng dụng chuyển sang back-end thật khi mọi endpoint nó gọi đã xong: Quản trị hệ thống và Quản trị chính sách sau Phase 2 (trừ báo cáo, nhật ký đầy đủ ở Phase 7); Khách hàng sau Phase 4 và 6 (sự cố) và 7 (thông báo); Tác nghiệp và Quản trị sau Phase 7. Biến `VITE_API_BASE` chọn đích theo ứng dụng.
3. Khi cả năm ứng dụng chạy E2E với back-end thật thì đóng băng `demo-api` (giữ cho demo báo cáo), không xóa.
