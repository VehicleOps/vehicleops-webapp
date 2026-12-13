# 05. FSM, giao dịch và quy tắc nghiệp vụ

Trạng thái: DRAFT. Mã chuyển trạng thái, trạng thái và actor lấy nguyên từ `[REPORT]` Chương 4, mục Vòng đời các thực thể nghiệp vụ. Không đổi tên, không thêm, không bỏ trạng thái.

Quy ước cột "Lỗi": `409` là `INVALID_TRANSITION` khi trạng thái nguồn không khớp; `422` là `GUARD_FAILED` kèm mã điều kiện; `403` là `FORBIDDEN`. Mọi lệnh có `If-Match` đều có thể trả 412. Mọi chuyển trạng thái ghi một dòng `audit_event` mang mã chuyển trạng thái và phát `entity.updated`.

## 1. Vehicle

| Mã | Từ → Đến | Kích hoạt | Actor | Guard | Hệ quả | Lỗi |
|---|---|---|---|---|---|---|
| V01 | [*] → AVAILABLE | `POST /vehicles/{id}/activate` | ROM | Loại xe thuộc phạm vi (BR-L05); mỗi loại giấy tờ bắt buộc có một bản còn hiệu lực: đăng ký, BH TNDS, thêm đăng kiểm với ô tô (BR-L07, D-29) | Lịch nhắc hạn giấy tờ | 422 `VEHICLE_DOCUMENTS_INVALID` |
| V02 | AVAILABLE → RESERVED | Tác vụ định thời: đến cửa sổ chuẩn bị của đơn CONFIRMED | Hệ thống | Đúng mẫu, không trùng lịch | Khóa xe cho đơn | — |
| V03 | RESERVED → AVAILABLE | Trong R05, R06 hoặc đổi xe | Hệ thống, NVVH, ROM | — | Giải phóng | — |
| V04 | RESERVED → IN_USE | Trong K04 của biên bản bàn giao | NVVH, khách | Biên bản bàn giao CONFIRMED; giấy tờ người thuê đạt; hợp đồng đã xác nhận; cọc HELD; tiền thuê đã thu đủ (D-42) (BR-S08, S28, L01–L04) | Bắt đầu tính thời gian thuê | 422 |
| V05 | IN_USE, OUT_OF_SERVICE → RETURNED_INSPECTING | `POST /rental-orders/{id}/return` | NVVH | Đơn IN_PROGRESS hoặc OVERDUE. Với OUT_OF_SERVICE cần V06 của chính đơn và ROM đã xác nhận thu hồi | Ghi ODO, năng lượng và đổi chi nhánh khi trả khác nơi. Sau V06 lấy giờ thu hồi cho `actual_return_at` và phí trễ (D-47) | 409, 422 |
| V06 | IN_USE → OUT_OF_SERVICE | `POST /vehicles/{id}/out-of-service` | NVVH, ROM | — | Liên kết hoặc tạo sự cố; đơn vẫn mở | 409 |
| V07 | RETURNED_INSPECTING → CLEANING | `POST /vehicles/{id}/send-to-cleaning` | NVVH | Biên bản nhận lại COMPARED | Tạo việc vệ sinh | 422 `INSPECTION_NOT_COMPARED` |
| V08 | RETURNED_INSPECTING → MAINTENANCE | `POST /vehicles/{id}/send-to-maintenance` | NVVH, ROM | Hư hỏng ảnh hưởng an toàn (nhập lý do) | M01 | 409 |
| V09 | CLEANING → AVAILABLE | `POST /vehicles/{id}/readiness-checks` đạt | NVVH (HITL) | C1–C6 đều đạt; NVVH xác nhận (BR-S05) | Mở lịch | 422 `READINESS_CHECK_FAILED` khi C2, C3 không đạt |
| V10 | CLEANING → MAINTENANCE | Cùng lệnh, C1, C4 hoặc C5 không đạt | NVVH, ROM | — | M01 | — |
| V11 | AVAILABLE → MAINTENANCE | `POST /maintenance-orders` (định kỳ) | ROM | Không có đơn phân bổ trong khoảng bảo dưỡng | M01, hold bảo dưỡng | 409 `SCHEDULE_CONFLICT` |
| V12 | MAINTENANCE → CLEANING | Trong M05, M06, M07 | NVVH, ROM | — | Kiểm tra lại | — |
| V13 | AVAILABLE, RESERVED, CLEANING → OUT_OF_SERVICE | Tác vụ hằng ngày hoặc C6 không đạt | Hệ thống | Giấy tờ hết hạn | Đánh dấu đơn đã phân bổ cần đổi xe; báo ROM | — |
| V14 | OUT_OF_SERVICE → CLEANING | `POST /vehicles/{id}/restore` | ROM | Giấy tờ hợp lệ theo D-29, xe không còn đơn IN_PROGRESS hoặc OVERDUE. Áp dụng khi gia hạn giấy tờ hoặc tìm lại xe sau khi đóng đơn mất xe | — | 422 |
| V15 | MAINTENANCE → RETIRED | Trong M08 | ROM | — | Thanh lý | — |
| V16 | OUT_OF_SERVICE → RETIRED | `POST /vehicles/{id}/retire` | ROM | — | Thanh lý | 409 |

Xe mới tạo (`POST /vehicles`) không có mã chuyển trạng thái trong báo cáo; mock tạo ở `OUT_OF_SERVICE` rồi `activate`. Báo cáo ghi V01 là `[*] → AVAILABLE`. Đề xuất: bản ghi mới có trạng thái khởi tạo `OUT_OF_SERVICE` với nhật ký `-` như mock, để mọi xe vào khai thác đều qua V01 (Q-07). `schema.prisma` của nhóm đặt mặc định `'INACTIVE'`, không thuộc tập trạng thái Vehicle; theo D-09 khi nhóm chốt (ERD-20).

### 1.1. Kiểm tra sẵn sàng (guard V09)

| Điều kiện | Ai cung cấp | Máy chủ tính | Nguồn |
|---|---|---|---|
| C1 Vệ sinh, an toàn cơ bản | NVVH gửi | — | 19.11 |
| C2 Năng lượng ≥ ngưỡng `ENERGY_MIN` | — | Từ `energyLevel` NVVH đo và gửi kèm lệnh kiểm tra sẵn sàng (D-44); không lưu trên `vehicle` | 19.11 |
| C3 Phụ kiện đủ | NVVH gửi | — | 19.11 |
| C4 Không còn sự cố `RECORDED`, `VERIFIED`, `PROPOSAL` ảnh hưởng khai thác của xe; đề xuất RP-01 liên quan đã được ROM xử lý | — | Truy vấn `incident` | BR-S05 |
| C5 Không có cờ bảo dưỡng chưa quyết định (lệnh liên tiếp chạm L; đến hạn chưa hẹn ngày) | — | Truy vấn `maintenance_order`, `vehicle.maintenance_deferred_until` | 19.16 |
| C6 Đăng kiểm, BH TNDS còn hiệu lực đến hết lượt thuê kế tiếp | — | Từ `vehicle_document` (mỗi loại bắt buộc một bản còn hiệu lực đến ngày trả; bản cấp ở tương lai không tính, D-29) và hold kế tiếp | `[REPORT]` |

NVVH gửi đủ C1–C6 (C-81); máy chủ tính C2 từ `energyLevel` gửi kèm (D-44) và tính lại C4, C5, C6, giá trị gửi trái dữ liệu thì 422 `READINESS_CHECK_MISMATCH`. Kết quả: tất cả đạt → V09; C1, C4 hoặc C5 không đạt → V10 + M01; C6 không đạt → V13; C2 hoặc C3 không đạt → 422, xe giữ `CLEANING`. Bản ghi `readiness_check` lưu cả sáu kết quả tại thời điểm xác nhận (ERD-07).

## 2. RentalOrder

| Mã | Từ → Đến | Kích hoạt | Actor | Guard | Hệ quả | Lỗi |
|---|---|---|---|---|---|---|
| R01 | [*] → PENDING_APPROVAL | Bộ xử lý `reservation` (tạo đơn) | Hệ thống | Tỷ lệ rủi ro > θ, mọi kênh (C-70) | Không giữ lịch, không tạo cọc; vào Hộp thư | — |
| R02 | [*] → CONFIRMED | Bộ xử lý `reservation` | Hệ thống | Lịch trống (kể cả đệm); rủi ro ≤ θ hoặc chưa đủ dữ liệu | Chốt Price Snapshot; hold; D01; hạn giữ chỗ tạm P với đơn web | Yêu cầu `REJECTED` |
| R03 | PENDING_APPROVAL → CONFIRMED | `POST /approve` (202) | ROM | Kiểm lại khả dụng (FR-29) | Hold, Price Snapshot, D01 | Yêu cầu `REJECTED` |
| R04 | PENDING_APPROVAL → REJECTED | `POST /reject` | ROM | Có lý do | Thông báo khách | 409 |
| R05 | CONFIRMED → CANCELLED | `POST /cancel`; tác vụ hết hạn P; giấy tờ không đạt | Khách, NVVH, ROM, Hệ thống | — | D03, D04 hoặc D11 (ROM `cause = FACILITY`: luôn D03, không xét mốc H, D-37; `cause` ghi vào `payload` của lưu vết); hold `is_active = false`; K06 nếu có biên bản | 409 |
| R06 | CONFIRMED → NO_SHOW | Tác vụ: quá giờ nhận + W | Hệ thống | Chưa có giấy tờ người thuê gắn với đơn (`rental_order_document` hoặc `renter_verification`) và chưa có biên bản `PICKUP` chưa hủy (D-41) | D04 hoặc D11; giải phóng. Không đạt điều kiện: không chuyển, hiện đơn ở Việc hôm nay "Quá giờ nhận, đang làm thủ tục"; quá giờ nhận của đơn kế tiếp trên cùng xe (trừ khoảng đệm) thì đưa vào Hộp thư của ROM | — |
| R07 | CONFIRMED → IN_PROGRESS | Trong K04 bàn giao | NVVH | Như V04 | `actual_pickup_at` | — |
| R08 | IN_PROGRESS → IN_PROGRESS | `POST /extend` (202) | Khách, NVVH | Không trùng đơn kế tiếp (kể cả đệm); giấy tờ xe còn hạn đến giờ trả mới | Kéo dài hold; ghi `rental_extension` (giờ trả cũ, mới, `extension_amount`); Price Snapshot không đổi (FR-32) | Yêu cầu `REJECTED`; 422 `ORDER_OVERDUE` |
| R09 | IN_PROGRESS → OVERDUE | Tác vụ: quá giờ trả + G | Hệ thống | — | Thông báo; bắt đầu tính phí trễ | — |
| R10 | IN_PROGRESS → RETURNED | `POST /return` | NVVH | — | V05 | 409 |
| R11 | OVERDUE → RETURNED | `POST /return` | NVVH | — | V05; chốt phí trễ (BR-P03) | 409 |
| R12 | RETURNED → OPERATIONALLY_CLOSED | Trong K05 của biên bản nhận lại | Hệ thống | Diff hoàn tất; phụ phí đã tính (BR-S09) | D05 rồi D06, D07 hoặc D10 | — |
| R13 | OPERATIONALLY_CLOSED → SETTLED | Khi cọc đạt REFUNDED, CLEARED hoặc WRITTEN_OFF | Hệ thống | — | Ghi `settled_at`; bắt đầu tính thời hạn lưu ảnh giấy tờ (BR-P13) | — |

Đơn `PENDING_APPROVAL` không tự hết hạn (BR-S27). Đổi xe không là chuyển trạng thái của đơn (19.9).

## 3. Inspection

| Mã | Từ → Đến | Kích hoạt | Actor | Guard | Hệ quả | Lỗi |
|---|---|---|---|---|---|---|
| K01 | [*] → IN_PROGRESS | `PUT /inspections/{id}` | NVVH | Xe RESERVED (bàn giao) hoặc vừa trả (nhận lại); đơn thuộc chi nhánh | Tạo phiên | 409, 403 |
| — | IN_PROGRESS | `PUT /inspections/{id}/sections/{group}` | NVVH người lập | Trạng thái IN_PROGRESS | Ghi đè nhóm | 409 |
| K02 | IN_PROGRESS → RECORDED | `POST /submit` | NVVH | Đủ sáu nhóm; ảnh tối thiểu theo TN-12 (ODO 1, ngoại thất 4, mục hư hỏng kèm ghi chú và ảnh), mọi ảnh đã tải lên (BR-S08) | Khóa nội dung | 422 `INSPECTION_INCOMPLETE` |
| K03 | RECORDED → IN_PROGRESS | `POST /dispute` (khách trên thiết bị NVVH); `POST /request-revision` (ROM) | Khách, ROM | Có lý do | Lưu ý kiến khách | 409 |
| K04 | RECORDED → CONFIRMED | `POST /confirm` | Khách | `customerAcknowledged = true`; có `customerSignatureFileId` đã tải lên; với bàn giao: guard V04 | Lưu bất biến; bàn giao: V04 + R07; nhận lại: K05 | 422, 409 |
| K05 | CONFIRMED → COMPARED | Ngay sau K04 nhận lại | Hệ thống | Có biên bản bàn giao CONFIRMED cùng đơn | Tính Diff; mỗi sai lệch có ảnh tạo sự cố I01; R12 | — |
| K06 | IN_PROGRESS, RECORDED → VOIDED | `POST /void`; hoặc trong R05, R06 | NVVH, Hệ thống | Có lý do | — | 409 |
| K07 | RECORDED → CONFIRMED | `POST /confirm-with-objection` | ROM | Biên bản nhận lại; khách vẫn không đồng ý; NVVH đã báo quản lý (`escalate`) | Như K04 nhận lại, lưu ý kiến phản đối | 422 |

`POST /inspections/{id}/escalate` không đổi trạng thái; đặt `escalated_at` để mục vào Hộp thư "biên bản bị phản đối".

## 4. Incident

| Mã | Từ → Đến | Kích hoạt | Actor | Guard | Hệ quả | Lỗi |
|---|---|---|---|---|---|---|
| I01 | [*] → RECORDED | `POST /incidents`; K05; `POST /traffic-violations/{id}/confirm` | NVVH, khách, Hệ thống | Khách chỉ khi đơn IN_PROGRESS hoặc OVERDUE; loại không phải `TRAFFIC_VIOLATION`; tối đa 6 ảnh | Hạn xác minh V | 400, 422 |
| I02 | RECORDED → VERIFIED | `POST /verify` | NVVH | Thuộc chi nhánh | Đưa tác vụ RP-01 vào hàng đợi | 409 |
| I03 | VERIFIED → PROPOSAL | Tác vụ RP-01 | Hệ thống | — | Lưu `ai_proposal` (baseline, ai) | — |
| I04 | PROPOSAL → PROCESSED | `POST /decision` (`APPROVE`, `ADJUST`, `REJECT`) | ROM | Người quyết định khác người ghi nhận và người xác minh (BR-S14); `ADJUST`, `REJECT` bắt buộc lý do; `REJECT` bắt buộc phương án | Khấu trừ (D08, D13 hoặc tạo `order_charge`); phân công thực hiện; thông báo khách (nội dung ROM sửa được) | 403 `CONFLICT_OF_DUTY`, 422 |
| I05 | PROCESSED → DISPUTED | `POST /disputes` | Khách | Trong K ngày kể từ thông báo | Vào Hộp thư | 422 `DISPUTE_WINDOW_EXPIRED` |
| I06 | DISPUTED → CLOSED | `POST /resolve` (BE-C01) | ROM | `ADJUST` chỉ giảm (19.16) | Hoàn phần giảm hoặc trừ nợ | 422 `AMOUNT_INCREASE_NOT_ALLOWED` |
| I07 | PROCESSED → CLOSED | `POST /accept`; tác vụ hết K ngày | Khách, Hệ thống | — | — | 409 |

Sự cố quá hạn V chưa xác minh: tác vụ báo ROM, mục vào Hộp thư (C-22); không đổi trạng thái.

## 5. MaintenanceOrder

| Mã | Từ → Đến | Kích hoạt | Actor | Guard | Hệ quả | Lỗi |
|---|---|---|---|---|---|---|
| M01 | [*] → OPEN | Trong V08, V10, V11 | NVVH, ROM, Hệ thống | Nếu chuỗi lệnh liên tiếp đạt L: cần quyết định `CONTINUE` của ROM (BR-S32) | Liên kết lệnh trước; báo ROM | 422 |
| M02 | OPEN → IN_PROGRESS | `POST /start` | NVVH được phân công | Đã phân công cho người gọi | — | 422 `NOT_ASSIGNED` |
| M03 | OPEN → AT_GARAGE | `POST /send-to-garage` | NVVH | Biên bản giao kèm ảnh; thông tin garage | — | 422 |
| M04 | IN_PROGRESS → AT_GARAGE | `POST /send-to-garage` | NVVH + ROM đồng ý | `romApprovedBy` là ROM khác người gọi (19.9) | — | 422 `ROM_APPROVAL_REQUIRED` |
| M05 | IN_PROGRESS → COMPLETED | `POST /complete` | NVVH | Đã nhập kết quả | V12; cập nhật ODO, chi phí | 422 |
| M06 | AT_GARAGE → COMPLETED | `POST /complete` | NVVH | Biên bản nhận kèm ảnh; kết quả | V12 | 422 |
| M07 | OPEN, IN_PROGRESS → CANCELLED | `POST /cancel` | ROM | Lý do (lập nhầm, trùng) | V12 | 409 |
| M08 | OPEN, IN_PROGRESS, AT_GARAGE → CANCELLED | `POST /cancel` `retire: true`; `POST /decision` `RETIRE` | ROM | Lý do | V15 | 409 |

## 6. Deposit

| Mã | Từ → Đến | Kích hoạt | Actor | Guard | Hệ quả |
|---|---|---|---|---|---|
| D01 | [*] → PENDING | Trong R02, R03 | Hệ thống | — | `required_amount = price_snapshot.deposit_amount` |
| D02 | PENDING → HELD | IPN thành công; `POST /payments/cash` | VNPay, NVVH | Số tiền khớp; đơn chưa hủy | Xóa hạn giữ chỗ tạm của hold |
| D03 | HELD → REFUNDED | Trong R05 trước mốc H, hoặc ROM hủy với `cause = FACILITY` (D-37) | Hệ thống | — | Payment OUT hoàn toàn bộ |
| D04 | HELD → FORFEITED | Trong R05 sau mốc H (ROM: `cause = CUSTOMER_REQUEST`, D-37); R06 | Hệ thống | — | Giữ mức mất cọc (snapshot), hoàn phần còn lại |
| D05 | HELD → SETTLING | Trong R12 | Hệ thống | Diff đã tính | — |
| D06 | SETTLING → HOLDBACK | Trong R12 hoặc sau D08 | Hệ thống | Khấu trừ ≤ số dư | Không còn sự cố mở của đơn: hoàn phần vượt tỷ lệ giữ; còn sự cố mở: giữ toàn bộ số dư (D-43); `holdback_until` đặt ở R12, không đổi sau D08 |
| D07 | SETTLING → DEBT | Trong R12 | Hệ thống | Khấu trừ > số dư | Ghi công nợ, `holdback_until`, thông báo |
| D08 | HOLDBACK → SETTLING | Khi sự cố bất kỳ của đơn PROCESSED (D-43) | Hệ thống | Trong thời gian giữ; ROM đã duyệt mức | Khấu trừ (sau đó D06, D07 hoặc D10) |
| D09 | HOLDBACK → REFUNDED | Tác vụ hết thời gian giữ | Hệ thống | Không còn sự cố nào của đơn ở RECORDED, VERIFIED, PROPOSAL, DISPUTED (D-43) | Hoàn phần còn giữ; R13 |
| D10 | SETTLING → REFUNDED | Trong R12 | Hệ thống | Không áp dụng giữ dự phòng; tiền hoàn > 0 | Hoàn toàn bộ số dư; R13 |
| D11 | PENDING → CANCELLED | Trong R05, R06 khi chưa cọc | Hệ thống | — | Không nhận thanh toán mới |
| D12 | DEBT → DEBT | IPN công nợ; tiền mặt | Khách, NVVH | Số tiền < nợ còn lại | Giảm nợ, biên lai |
| D13 | DEBT → DEBT | Sự cố bất kỳ của đơn PROCESSED (D-43) | Hệ thống | Trong thời gian giữ | Cộng nợ |
| D14 | DEBT → CLEARED | Thanh toán đủ hoặc tác vụ hết thời gian giữ | Khách, NVVH, Hệ thống | Nợ = 0; hết giữ; không còn sự cố mở (D-43) | R13 |
| D15 | DEBT → WRITTEN_OFF | `POST /deposits/{id}/write-off` | ROM | Hết giữ; không còn sự cố mở (D-43); có lý do | R13; lưu số tiền, lý do, người quyết định |

Vi phạm giao thông (D-36): thời gian giữ cọc dự phòng dùng để chờ kết quả phạt. Tiền phạt ROM đã duyệt trừ vào khoản đang giữ qua D08, vượt thì ghi nợ qua D07 hoặc D13; tác vụ hết thời gian giữ (D09, D14) bỏ qua đơn còn vi phạm chưa xử lý xong. Kết quả phạt đến sau khi đã hoàn phần giữ: xem Q-10 ở `09`.

Thanh toán thành công đến sau khi cọc `CANCELLED` (BR-S36): ghi `payment` IN và tạo `payment` OUT hoàn toàn bộ trạng thái `PENDING`; không đổi trạng thái cọc; không phục hồi đơn.

## 7. ShiftHandover

| Mã | Từ → Đến | Kích hoạt | Actor | Guard | Hệ quả | Lỗi |
|---|---|---|---|---|---|---|
| H01 | [*] → DRAFT | `POST /shift-handovers` | NVVH ca trước | Không có bản nháp khác của ca | Tổng hợp tóm tắt từ dữ liệu gốc (BR-S20) | 409 |
| — | DRAFT | `PATCH` (`notes`, `cashInDrawer`) | NVVH ca trước | — | — | 409 |
| H02 | DRAFT → SUBMITTED | `POST /submit` | NVVH ca trước | Phía client: hàng đợi ngoại tuyến rỗng (AC-10) | Đặt hạn T (tác vụ H05) | 409 |
| H03 | SUBMITTED → ACKNOWLEDGED | `POST /acknowledge` | NVVH ca sau | Khác người gửi; cùng chi nhánh; mọi mục khớp | Đóng ca trước, mở ca sau | 403, 409 khi `ESCALATED`, 422 |
| H04 | SUBMITTED → DISCREPANCY | `POST /discrepancies` | NVVH ca sau | Khác người gửi | Vào danh sách ROM | 403 |
| H05 | SUBMITTED → ESCALATED | Tác vụ hết hạn T | Hệ thống | — | Báo ROM | — |
| H06 | DISCREPANCY → RESOLVED | `POST /resolve` | ROM | Ghi người chịu trách nhiệm | — | 409 |
| H07 | ESCALATED → RESOLVED | `POST /resolve` | ROM | Chỉ định người nhận hoặc tự nhận | — | 409 |

## 8. Tác vụ định thời

| Tác vụ | Kích hoạt | Quy tắc | Thực thể | Idempotent bằng | Khi lỗi |
|---|---|---|---|---|---|
| Hết hạn giữ chỗ tạm | Hẹn giờ tại `hold_expires_at` khi tạo đơn + quét mỗi phút | BR-S36, R05, D11 | rental_order, deposit, hold | Nạp và khóa đơn; chỉ hủy nếu còn CONFIRMED và cọc PENDING | Thử lại; lần quét sau bắt |
| Không đến nhận | Quét mỗi phút | R06, D04, D11 | như trên | Khóa đơn (`FOR UPDATE`), rồi kiểm trạng thái và điều kiện D-41 trong cùng giao dịch; lệnh ghi giấy tờ (TN-06) cũng khóa đơn trước | Thử lại |
| Chuẩn bị xe | Quét mỗi 5 phút | V02 | vehicle, đơn | Kiểm trạng thái | Thử lại |
| Quá hạn trả | Quét mỗi phút | R09 | rental_order | Kiểm trạng thái | Thử lại |
| Quá hạn xác minh sự cố | Quét mỗi 5 phút | C-22 | incident (không đổi trạng thái) | Cờ `overdue_notified_at` | Thử lại |
| Hết hạn khiếu nại | Quét hằng giờ | I07 | incident | Kiểm trạng thái | Thử lại |
| Quá hạn bàn giao ca | Hẹn giờ tại `submitted_at + T` | H05 | shift_handover | Kiểm trạng thái | Thử lại |
| Hết thời gian giữ cọc | Quét hằng giờ | D09, D14, R13 | deposit, đơn | Kiểm trạng thái, `holdback_until` | Thử lại |
| Hạn giấy tờ xe | Hằng ngày 01:00 giờ Việt Nam | BR-S07, V13, nhắc trước N ngày | vehicle | Cờ nhắc theo ngày | Thử lại |
| Hiệu lực điều khoản | Hằng ngày 00:05 | Bản "Chờ hiệu lực" thành "Hiện hành" | policy_version | Kiểm trạng thái | Thử lại |
| Xóa ảnh giấy tờ | Hằng ngày | BR-P13 | identity_document, stored_file | Bỏ qua đã xóa | Ghi lỗi, thử ngày sau |
| Dọn tệp mồ côi | Hằng giờ | 11.9 (24 giờ) | stored_file | Trạng thái | — |
| Dọn idempotency, phiên, sự kiện | Hằng ngày | 24 giờ, hạn phiên, 7 ngày | bảng kỹ thuật | — | — |
| Đối soát VNPay | Hằng ngày + 15 phút sau khi tạo lệnh chưa có IPN | FR-25 | payment | `gateway_txn_ref` | Ghi lỗi cho IT Admin |
| Mở khóa kẹt `key_strict_fifo` | Mỗi phút | 03 mục 4.1 | reservation_request | — | Cảnh báo |

Mỗi tác vụ quét mở một giao dịch cho mỗi bản ghi, khóa bản ghi, kiểm lại trạng thái hiện tại rồi mới chuyển. Vì vậy tác vụ chạy trùng với thao tác người dùng (ví dụ IPN và hết hạn P cùng lúc) được tuần tự hóa bằng khóa dòng: bên nào khóa trước thắng, bên sau thấy trạng thái mới và áp nhánh tương ứng (thanh toán muộn thì hoàn tiền).

## 9. Giao dịch liên thực thể và thứ tự khóa

Thứ tự khóa toàn cục (để tránh deadlock): `rental_order` → `deposit` → `vehicle` → `vehicle_schedule_hold` → `inspection` → `incident` → `maintenance_order` → `shift_handover` → `payment`. Trong một bảng, khóa theo `id` tăng dần.

| Lệnh | Thực thể đổi trong một giao dịch | Nguồn |
|---|---|---|
| Xử lý yêu cầu giữ lịch | rental_order (R01, R02, R03), hold, price_snapshot, deposit (D01), reservation_request | `[REPORT]` |
| K04 bàn giao | inspection (K04), vehicle (V04), rental_order (R07) | `[REPORT]` đặc tả `confirm` |
| K04 nhận lại | inspection (K04, K05), incident (I01 cho mỗi sai lệch), order_charge, rental_order (R12), deposit (D05 → D06, D07 hoặc D10), payment hoàn | `[REPORT]`, 19.9 |
| Nhận lại xe | rental_order (R10, R11), vehicle (V05), hold (thu hẹp), order_charge phí trễ | `[REPORT]` |
| Hủy đơn | rental_order (R05), deposit (D03, D04, D11), hold, inspection (K06), vehicle (V03 nếu RESERVED), payment hoàn | `[REPORT]` |
| I04 | incident, ai_proposal (quyết định), incident_assignment, order_charge, deposit (D08, D13 nếu đang giữ) | `[REPORT]` |
| Kiểm tra sẵn sàng | vehicle (V09, V10, V13), readiness_check, maintenance_order (M01), hold bảo dưỡng | `[REPORT]` |
| M05, M06, M07, M08 | maintenance_order, vehicle (V12, V15), hold bảo dưỡng | `[REPORT]` |
| IPN | payment, deposit (D02, D12, D14), rental_order (R13 nếu D14) | `[REPORT]` |
| H03 | shift_handover, shift (đóng, mở), cash_float | `[REPORT]` |

Không thực thể nào được ở trạng thái trung gian: lỗi ở bất kỳ bước nào thì hủy toàn bộ giao dịch.

## 10. Tham số chính sách: áp dụng tức thời hay chốt theo đơn

`[REPORT]` "giá trị mới có hiệu lực từ ngày hiệu lực được chọn và không áp dụng cho đơn đã chốt (BR-S15)". Đề xuất phân loại `[PROPOSED]`:

| Tham số | Áp dụng | Lưu ở đâu |
|---|---|---|
| H, mức mất cọc, W, G, M, X, tỷ lệ và thời gian giữ cọc dự phòng, khoảng đệm, phí one-way, P | Chốt khi đơn CONFIRMED | `price_snapshot.policy_values` |
| K | Chốt khi sự cố chuyển PROCESSED (khoản phí không căn cứ sự cố: khi tạo khoản phí) | Đọc tham số có hiệu lực tại `incident.processed_at` hoặc `order_charge.created_at`; không thêm cột |
| V | Chốt khi sự cố RECORDED | Đọc tham số có hiệu lực tại `incident.recorded_at` |
| T | Chốt khi bản bàn giao SUBMITTED | View `v_shift_handover_deadline` của nhóm (tham số có hiệu lực tại `submitted_at`) |
| N, L, ngưỡng năng lượng, thời hạn lưu ảnh, θ, bật tắt và thời gian chờ RP-01, RP-02 | Áp dụng tức thời tại thời điểm dùng | Đọc `policy_parameter` có hiệu lực |

`policy_parameter` chỉ thêm, không hồi tố (`effective_from ≥ changed_at`, trigger của nhóm), nên giá trị có hiệu lực tại một mốc đã qua không bao giờ đổi. Vì vậy "chốt" K, V, T bằng cách đọc tham số tại mốc (`fn_param(key, at)`), khớp ERD mới coi các hạn này là thuộc tính dẫn xuất; kế hoạch bỏ các cột `incident.dispute_deadline_at`, `incident.verify_deadline_at`, `shift_handover.deadline_at` đã đề xuất trước. Nhóm tham số chốt khi đơn CONFIRMED vẫn lưu `price_snapshot.policy_values` như ERD.

Ràng buộc chéo khi Giám đốc lưu (GD-01b): G ≤ khoảng đệm; M < X; K ≤ thời gian giữ cọc dự phòng; thời gian giữ ≥ K `[REPORT]` `tab:thamso`. Kiểm trên **bộ giá trị sau khi lưu** (khác mock vốn kiểm từng khóa một); nếu lưu nhiều khóa một lần thì kiểm tổng thể. Đổi tham số tạo bản ghi mới, không sửa bản cũ, ghi lưu vết trong cùng giao dịch.

## 11. Tiền

- Mọi số tiền do máy chủ tính; client chỉ hiển thị. Báo giá (`/rental-orders/quote`) trả `priceListVersion` để giao diện phát hiện giá đổi (KH-06b); tạo đơn kèm `quoteId` hoặc phiên bản bảng giá đã xem, lệch thì 422 `[REPORT]`.
- Công thức tiền thuê và phí trễ theo Q-01, Q-02 (FR-05, BR-P03); phí bù năng lượng và phụ kiện theo biểu công bố. Đặt trong `rental/pricing.policy.ts` dạng hàm thuần, có test theo bảng.
- Số dư cọc lưu sẵn trên `deposit` phải bằng tổng `payment` tương ứng `[REPORT]`; kiểm trong test tích hợp sau mỗi lệnh tiền.
