# Gửi nhóm: cột bổ sung cho bảng kỹ thuật (12/12/2026)

Backend làm chủ bảng kỹ thuật (D-28); nhóm chép vào `DACN/`. `thay-doi.patch` là phần chênh lệch so với bản `DACN/` ngày 12/12 13:50. Hai tệp còn lại là bản đầy đủ. `DACN/` đã chép bản trước của thư mục này lúc 12/12 15:50; `thay-doi.patch` hiện là phần chênh lệch so với bản đó (chỉ đổi mục đích `INCIDENT_EVIDENCE` thành `INCIDENT_PHOTO`, khớp API và giao diện). `DACN/` đã chép cả thay đổi này (16:08), không cần áp patch nữa.

| Bảng | Thay đổi | Lý do |
|---|---|---|
| `reservation_request` | `kind` (`CREATE`, `APPROVE`, `EXTEND`), `created_by_account_id` | Một hàng đợi cho tạo, duyệt, gia hạn; biết ai gửi để kiểm quyền đọc kết quả |
| | `target_order_id`; CHECK mới `ck_reservation_request_kind`, `ck_reservation_request_target`; sửa `ck_reservation_request_result` | `rental_order_id` là duy nhất và chỉ có khi thành công, nên không ghi được đơn đích của duyệt, gia hạn (một đơn gia hạn nhiều lần) |
| `stored_file` | `id` (là `fileId` trên API), `purpose` (CHECK danh sách cố định), `status` (`PENDING_UPLOAD`, `ATTACHED`); `checksum` cho phép rỗng khi `PENDING_UPLOAD`; chỉ mục `(status, created_at)` | `POST /uploads` tạo dòng trước khi có tệp; tệp chuyển thẳng sang `ATTACHED` khi gắn vào nghiệp vụ (kiểm tồn tại trên kho và chữ ký tệp lúc gắn). Chỉ mục cho tác vụ dọn tệp chưa gắn sau 24 giờ. Đã xóa thì xem `deleted_at` |

Ảnh hưởng tới ERD: không (bảng kỹ thuật nằm ngoài ERD).
