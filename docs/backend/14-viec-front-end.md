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
