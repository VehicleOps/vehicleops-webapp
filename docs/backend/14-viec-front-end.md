# 14. Việc cần sửa ở front-end và mock trước khi nối back-end thật (P8)

Cập nhật: 13/12/2026. Mỗi khi một lớp back-end làm lệch giao diện thì thêm một dòng ở đây. Đối chiếu thêm C-74 đến C-82 ([04 mục 7](04-hop-dong-api.md#7-thay-đổi-hợp-đồng-theo-erd-nhóm-duyệt-11122026-2314)).

## 1. Chặn: không sửa thì lệnh bị từ chối

| # | Việc | Nơi sửa | Vì sao |
|---|---|---|---|
| F-01 | Mã biên bản sinh bằng UUID thay `INSP-xxxxxxxx` | `DocumentsPage`, `ReturnPage`, mock | `PUT /inspections/{id}` chỉ nhận UUID (C-74) |
| F-02 | `type` biên bản là `PICKUP` thay `HANDOVER` | `DocumentsPage`, `InspectionPage`, `CustomerConfirmPage`, `customer/api/types.ts`, mock | C-78 |
| F-03 | Bỏ `groups: []` khỏi thân `PUT /inspections/{id}` | `InspectionPage` | Back-end từ chối trường lạ (400) |
| F-04 | Gửi `Idempotency-Key` khi `POST /inspections/{id}/confirm`, giữ nguyên khóa khi bấm lại | `CustomerConfirmPage` | Bắt buộc (04 mục 3.3) |
| F-05 | Đơn dùng `pickupInspectionId` thay `handoverInspectionId` | `customer`: `OrderDetailPage`, `InspectionViewPage`, `api/types.ts`; mock | C-78 |
| F-06 | Gửi `If-Match` khi khóa, mở khóa, gán vai trò | `system` | Bắt buộc từ P2 |
| F-07 | `POST /auth/register` gửi `consents`; màn đồng ý theo từng mục đích | `customer` KH-01, KH-03 | C-79 |
| F-08 | Mẫu xe theo thuộc tính mới (`vehicleType`, `energySource`...) | `customer`, `admin`, mock | C-80 |
| F-09 | Kiểm tra sẵn sàng gửi đủ `checks.C1` đến `C6` (xem thêm F-21); bỏ gọi `cleaning-checklist` | `ops` TN-14, mock | C-81, C-82 |
| F-10 | Hoàn tiền tại quầy gọi `POST /payments/cash` (`DEPOSIT_REFUND`) thay `/refunds/{id}/complete` | `ops` `RefundPanel` | Back-end không có lệnh `complete` |

## 2. Hiển thị sai hoặc thiếu

| # | Việc | Nơi sửa |
|---|---|---|
| F-11 | Thêm nhãn tiếng Việt cho mã `errors[]` mới: `INSPECTION_ALREADY_EXISTS`, `ODOMETER_BELOW_PICKUP`, `FILE_NOT_UPLOADED`, `FILE_TYPE_MISMATCH`, `UNKNOWN_FILE`, `VIN_ALREADY_EXISTS`, `BRANCH_MANAGER_EXISTS`, `NO_OPEN_SHIFT`, `PICKUP_TIME_PASSED`; rà các mã còn lại so với `backend/src` | `packages/domain/src/errors.ts` |
| F-12 | Xe gắn máy không bắt ảnh, số, hạng GPLX (theo `requiredLicenseClass`, sau F-08) | `ops` TN-06 |
| F-13 | `priceSnapshot`, `deposit` có thể `null` (đơn chờ duyệt, bị từ chối) | mọi app đọc đơn |
| F-14 | Tìm khách theo số giấy tờ (`GET /customer-accounts?docNumber=`, UC-10) chưa có ô nhập | `ops` TN-02 |
| F-15 | `GET /rental-orders/{id}/deposit` trả phẳng (`status`, `amount`, `holdbackAmount`, `deductions[]`...), không lồng `deposit`; `lateFee` đọc từ đơn | `ops` TN-08b, `types.ts`, mock |
| F-16 | Quyết toán trả xe không hư hỏng vẫn giữ cọc dự phòng; kiểm lại câu chữ TN-08 và kịch bản E2E | `ops`, mock, `return.spec.ts` |
| F-17 | Nhãn cho mức độ, ưu tiên `UNASSESSED` ("Chưa đánh giá") và mã `HANDOVER_INSPECTION_MISSING`, `ORDER_NOT_RETURNED`, `LESS_THAN_PREVIOUS` | `packages/domain` |
| F-18 | Màn thu tiền thuê trước khi giao (`purpose: RENTAL`, số lấy từ `rentalFeeDue`); TN-19 thêm điều kiện "Đã thu tiền thuê"; nhãn `RENTAL_FEE_NOT_PAID`, `RENTAL_FEE_PAID` (**chặn**: chưa có thì không giao được xe) | `ops` TN-07, TN-19, mock, E2E giao xe |
| F-19 | Bảng quyết toán: dòng `kind = RENTAL` là tiền thuê đã trả, không phải khoản khấu trừ; thu khoản đang chờ tại quầy bằng `purpose: CHARGE`, `orderChargeId` | `ops` TN-08b, mock |
| F-20 | `deposit.awaitingIncident`: hiện dòng "Đang chờ xử lý sự cố" cạnh "Giữ cọc dự phòng" | `ops`, `customer` |
| F-21 | Kiểm tra sẵn sàng: nhập mức năng lượng (`energyLevel`), gửi `checks.C1` đến `C6`; `GET` trả `C2 = null` (hiện "Chờ đo"); bỏ mức năng lượng trong thông tin xe (**chặn**: thiếu thì 400) | `ops` TN-14, mock, `types.ts` |
| F-22 | Hộp thoại hủy đơn hiện tiền thuê được hoàn (`rentalRefund`); khách đã trả tiền thuê thì báo hủy tại quầy; TN-19 thu tiền thuê sau khi giấy tờ đạt | `ops`, `customer` |
| F-23 | Hiện `handoverVehicle` trên biên bản tại quầy trước khi ký, cho khách từ chối và chuyển ROM hủy với `FACILITY`. QT-14 hiển thị nâng hạng miễn phí, xử lý GPLX và lịch hết chỗ. TN-16b gửi `incidentId` của đúng lượt thuê khi đã ghi sự cố, hoặc chỉ gửi lý do để tạo sự cố ngay trong V06. | `ops`, `admin`, mock |
| F-24 | ROM xác nhận thu hồi qua `POST /vehicles/{id}/recover` kèm `If-Match`. NVVH nhận lại sau xác nhận. Thêm nhãn cho `V06_REQUIRED`, `RECOVERY_REQUIRED`, `ACTIVE_RENTAL`. Đã thêm nhãn `SUBSTITUTION_NOT_IN_CONTRACT` và test QT-14. | `admin`, `ops`, `packages/domain`, mock |
| F-25 | Chi tiết xe còn hiển thị Thanh lý cho mọi xe ngưng khai thác. Sau khi ROM xác nhận thu hồi và đang chờ V05, xử lý 409 `INVALID_TRANSITION` khi thanh lý và hướng dẫn nhận lại xe. | `admin` VehicleDetailPage, mock |
| F-26 | Sau khi báo quản lý, dùng biên bản `RECORDED` với `escalated = true` do API trả về. NVVH chỉ còn `confirm`, `void`. Ẩn thao tác phản đối lại để tránh lỗi 409. Với biên bản nhận lại, ROM có thể xác nhận kèm ý kiến hoặc yêu cầu lập lại. | `ops` TN-03, `admin`, mock |
| F-27 | Khi ROM hủy đơn, nếu `pendingRentalRefund` > 0, hiển thị “Chờ hoàn tiền thuê tại quầy” và liệt kê đơn trong Việc hôm nay. TN-07 cho NVVH chi đúng khoản chờ qua `POST /payments/cash` với `purpose = RENTAL_REFUND` và `Idempotency-Key`. Xử lý `NO_OPEN_SHIFT` khi NVVH chi. Tải lại đơn sau khi chi. | `admin` QT-14, `ops` TN-07 và Việc hôm nay, mock |
| F-28 | Đã thêm nhãn “Chưa đánh giá” với sắc thái trung tính cho mức độ và mức ưu tiên `UNASSESSED`. Kiểm tra các màn sự cố dùng nhãn này thay cho “Thấp”. | `packages/domain/src/incident.ts`, `ops`, `admin` |
| F-29 | TN-16 ngoại tuyến cần gửi UUID sự cố trong `id` theo C-74 và giữ `Idempotency-Key` khi thử lại. Xử lý 409 `INCIDENT_ALREADY_EXISTS` khi mã đã dùng với khóa mới. Dùng `allowedActions` để chỉ hiện xác minh khi có `verify`. Chi tiết đơn khách lọc sự cố theo `rentalOrderId` để tránh bỏ sót ở trang sau. | `ops`, `customer`, `packages/domain` |
| F-30 | D-50: TN-17, QT-06 hiện kết quả xác minh (`findings`) chỉ khi API trả; HT-10 và GD-04 không hiện nội dung `findings` trong chi tiết sự kiện | `ops`, `admin`, `system`, `policy` |
| F-31 | TN-17 và QT-06 chờ trạng thái `PROPOSAL` sau xác minh rồi đọc `/incidents/{id}/proposal`. Khi `ai` là `null`, hiện `baseline`. API chưa có `suggestedDeductionAmount`, không điền số tiền hay cho duyệt khi chưa có I04. | `ops`, `admin` |
| F-32 | QT-06 với `POST /incidents/{id}/decision` thật: đề xuất không có `suggestedDeductionAmount` nên ngăn "Điều chỉnh" đang điền chuỗi `undefined` vào ô khoản khấu trừ và khóa nút lưu cho đến khi xóa ô. Để trống khi không có. Phê duyệt không thu tiền. Thêm lựa chọn chặn khai thác (`blocksOperation`) và hiện 422 `DEPOSIT_NOT_AVAILABLE`, `NO_RENTAL_ORDER` | `admin` |
| F-36 | `/decision` và QT-08 chỉ mở từ Hộp thư quyết định, mà back-end chưa có `/decision-inbox`. | P7 |
| F-37 | **Đã sửa 13/12/2026** (kiểm với mock: typecheck, lint, test, build, e2e; chưa chạy với back-end thật). Bảo dưỡng: QT-08 (`MaintenanceDuePane.tsx`, `decisions.test.tsx`) đổi từ `/vehicles/{id}/maintenance-deferral` sang `POST /maintenance-orders` có `scheduledStartAt`; màn lập lệnh định kỳ gửi `scheduledStartAt` thay `plannedAt`, hiện lỗi `SCHEDULE_CONFLICT` tại ô ngày. TN-18 thêm ô liên hệ garage (bắt buộc) và số km khi hoàn tất. Nhãn cho `CONSECUTIVE_DECISION_REQUIRED` ("Chờ quản lý quyết định tiếp tục sửa") và `MAINTENANCE_ALREADY_OPEN` |
| F-38 | Back-end đã có I05 đến I07 (`00` mục 5.11), chưa chạy giao diện với API này. Thêm nhãn `CHARGE_ALREADY_PAID`, `DEBT_ALREADY_PAID`. QT-07 mở từ Hộp thư quyết định (đã có ở back-end). | `admin` QT-07, `packages/domain` |
| F-39 | Back-end đã có `/decision-inbox`, `/work-queue`, `/notifications` (`00` mục 5.12), chưa chạy giao diện với API này. F-36 đã hết phần chờ back-end. `GET /vehicles/{id}/cleaning-checklist` vẫn được `ops` gọi dù C-82 đã bỏ. | `admin`, `ops`, `customer` |
| F-40 | **Đã sửa 13/12/2026** (kiểm với back-end thật: QT-17 tạo phân công 201; mock và test đã đổi). Bỏ ô hạn hoàn thành và ghi chú vì API không nhận. Đồng thời back-end `GET /incidents?status=` nhận nhiều trạng thái phân tách dấu phẩy như các danh sách khác. Mô tả cũ: `POST /assignments` theo C-77 là `{ targetType, targetId, staffId }`; màn đang gửi `{ kind, incidentId, assigneeId, dueAt, note }` nên bị 400. | `admin` QT-17, mock |
| F-41 | **Đã sửa 13/12/2026** (kiểm với back-end thật: đối soát 201; mock kiểm ba trường). Mô tả cũ: Đối soát vi phạm cần thêm `location`, `violationCode`, `dueAt` (bắt buộc); thiếu thì 400 và không tạo được vi phạm. | `admin` QT-16, mock |
| F-42 | `ops` TN-17 ghép `assignmentId` từ Việc hôm nay; back-end trả dạng `INCIDENT:{sự cố}:{nhân viên}`. Kiểm lại đường dẫn khi chạy thật. | `ops` |
| F-43 | Đã có ở back-end, chưa chạy giao diện: bàn giao ca, gia hạn, dòng thời gian, đánh giá, nhắc nợ, báo cáo, `/events/stream`. Nhãn cần thêm: `ORDER_OVERDUE`, `ALREADY_ASSIGNED`, `ALREADY_REVIEWED`, `OUTSIDE_RENTAL`. | cả năm ứng dụng, `packages/domain` |
| F-44 | D-54: QT-08 tắt "Bảo dưỡng ngay" khi xe ở "Đã giữ cho đơn", lý do "Xe đang giữ cho đơn: hẹn ngày sau lượt thuê hoặc đổi xe cho đơn trước"; thêm nhãn cho mã lỗi back-end trả khi xe không ở trạng thái sẵn sàng. Đã làm ngày 13/12/2026 (`admin`; mock chưa đổi). |
| F-45 | **Đã sửa 13/12/2026.** Trang chủ khách (KH-00) gọi `b.openHours.replace` nhưng back-end không trả `openHours` (D-30, ERD-23) nên trang trắng khi chạy thật. Nay dùng giờ mở cửa chung `VITE_BRANCH_OPEN_HOURS` (mặc định `07:00-21:00`) khi thiếu; có test. | `customer` |
| F-46 | D-62: nhãn "Két không đủ tiền mặt để chi khoản này" cho `INSUFFICIENT_CASH` ở TN-07 (chi hoàn cọc, chi hoàn tiền thuê), giữ khoản ở trạng thái chờ; màn mở ca không qua bàn giao (TN-00) thêm ô "Tiền mặt đầu ca" (số đếm được, bắt buộc, cho phép 0) |
| F-47 | **Đã sửa 15/12/2026.** Khi `/shifts/current` trả `pendingHandoverId`, chờ ca trước gửi hoặc ROM xử lý, chỉ cho tiếp nhận khi biên bản đã gửi. Chặn mở két riêng, lập và gửi bàn giao trong lúc chờ. Nháp của ca nhận được cập nhật số dư và phiên bản sau H03 hoặc H06, giữ ghi chú và bỏ số đếm cũ. [PROPOSED] Nháp của ca đã kết thúc trước ngày bắt đầu ca mới theo giờ Việt Nam không chặn mở két đầu ngày. | `ops` TN-00, TN-09, TN-10 |
| F-48 | D-63: QT-06 hiện tên người ghi nhận, người xác minh từ `recordedByName`, `verifiedByName` (bỏ "Chưa có tên"); QT-10 bật, tắt nút Kích hoạt, Khôi phục, Thu hồi, Thanh lý, Ngưng khai thác theo `allowedActions` của xe thay cho tự suy từ trạng thái; danh sách hoàn tiền xử lý thêm lý do `DEPOSIT_SETTLEMENT` |
