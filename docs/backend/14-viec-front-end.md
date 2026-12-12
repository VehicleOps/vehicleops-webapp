# 14. Việc cần sửa ở front-end và mock trước khi nối back-end thật (P8)

Cập nhật: 12/12/2026. Mỗi khi một lớp back-end làm lệch giao diện thì thêm một dòng ở đây. Đối chiếu thêm C-74 đến C-82 ([04 mục 7](04-hop-dong-api.md#7-thay-đổi-hợp-đồng-theo-erd-nhóm-duyệt-11122026-2314)).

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
| F-09 | Kiểm tra sẵn sàng gửi đủ `c1` đến `c6`; bỏ gọi `cleaning-checklist` | `ops` TN-14, mock | C-81, C-82 |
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
