# Kế hoạch back-end VehicleOps

Trạng thái: **DRAFT, chờ phê duyệt** (lập 11/12/2026; đối chiếu ERD lần 2 cùng ngày, xem [10](10-erd-discrepancy-register.md) mục 6; từ 23:10 lược đồ theo ERD, xung đột cần nhóm quyết định ở mục 7). Đây là tài liệu lập kế hoạch; chưa có mã back-end, migration hay thay đổi nào ở front-end, mock hoặc báo cáo.

Mục tiêu: thay `demo-api/` bằng back-end thật (NestJS, PostgreSQL theo báo cáo), giữ nguyên hợp đồng mà năm ứng dụng front-end đang dùng, bảo toàn bảy FSM, phân quyền và các quyết định trong `docs/uiux/lich-su-thong-nhat.md`.

## Đọc theo thứ tự

| Tệp | Nội dung |
|---|---|
| [00-tong-hop-va-nguyen-tac.md](00-tong-hop-va-nguyen-tac.md) | Điểm vào cho phiên mới: trạng thái, quyết định đã chốt và còn mở, việc tiếp theo, nguyên tắc làm việc |
| [01-khao-sat-va-truy-vet.md](01-khao-sat-va-truy-vet.md) | Nguồn đã đọc và chưa đọc, truy vết FR sang module, phân loại hành vi mock, sổ mâu thuẫn ngoài ERD |
| [02-kien-truc-backend.md](02-kien-truc-backend.md) | Bối cảnh, quyết định công nghệ, mô hình tiến trình, ranh giới module, năng lực dùng chung, cấu trúc thư mục |
| [03-thiet-ke-co-so-du-lieu.md](03-thiet-ke-co-so-du-lieu.md) | Quy ước, bảng bổ sung, ràng buộc, toàn vẹn lịch đặt xe, chỉ mục, dữ liệu nhạy cảm (DRAFT theo ERD) |
| [04-hop-dong-api.md](04-hop-dong-api.md) | Danh mục endpoint theo module, header, mã lỗi, phép chiếu theo vai trò, chiến lược OpenAPI |
| [05-fsm-va-nghiep-vu.md](05-fsm-va-nghiep-vu.md) | Ma trận chuyển trạng thái của bảy FSM, tác vụ định thời, giao dịch liên thực thể, tham số chính sách |
| [06-bao-mat-va-tich-hop.md](06-bao-mat-va-tich-hop.md) | Xác thực, phân quyền, VNPay, tệp, idempotency, AI, SSE, ngoại tuyến, quan sát |
| [07-kiem-thu-va-tich-hop-frontend.md](07-kiem-thu-va-tich-hop-frontend.md) | Chiến lược kiểm thử, ma trận kịch bản bắt buộc, test harness, chuyển sang kiểu sinh từ OpenAPI |
| [08-ke-hoach-trien-khai.md](08-ke-hoach-trien-khai.md) | Phase 0 đến 8, hạng mục READY, CONDITIONAL, BLOCKED |
| [09-quyet-dinh-va-van-de-mo.md](09-quyet-dinh-va-van-de-mo.md) | ADR, quyết định cần nhóm, câu hỏi nghiệp vụ, giả định, rủi ro |
| [10-erd-discrepancy-register.md](10-erd-discrepancy-register.md) | Sổ đăng ký lệch ERD, ma trận ảnh hưởng, thứ tự giải quyết, quy trình đối chiếu, lịch sử đối chiếu |
| [11-viec-tiep-theo-d20-d26.md](11-viec-tiep-theo-d20-d26.md) | Việc cần làm sau quyết định D-20 đến D-26 (V-1 đến V-6) |
| [12-dong-bo-erd-12-12.md](12-dong-bo-erd-12-12.md) | Đồng bộ ERD, SQL, schema của nhóm trước P3 (D-27 đến D-32, S-1 đến S-8) |
| `erd-snapshots/` | Bản trích văn bản ERD mỗi lần đối chiếu, để lần sau so trực tiếp |

Mỗi nội dung có một nơi gốc; tệp khác chỉ liên kết tới.

## Nhãn nguồn

| Nhãn | Ý nghĩa |
|---|---|
| `[REPORT]` | Báo cáo LaTeX (`DACN/chapters/*.tex`) |
| `[API]` | Đặc tả API trong báo cáo hoặc hợp đồng đang dùng |
| `[SOURCE]` | Mã nguồn thực tế (`frontend/`, `demo-api/`) |
| `[FIGMA]` | Thiết kế giao diện |
| `[DECISION]` | Quyết định đã ghi trong `docs/uiux/lich-su-thong-nhat.md` (mã C-xx) |
| `[PROPOSED]` | Đề xuất mới của kế hoạch này |
| `[UNCONFIRMED]` | Thiếu thông tin hoặc chưa xác nhận |
| `[BEST_PRACTICE]` | Theo chuẩn hoặc thực hành tốt, không đổi nghiệp vụ |

## Tóm tắt

- Kiến trúc: Modular Monolith NestJS một tiến trình (HTTP, SSE, worker pg-boss, định thời), PostgreSQL, Prisma, MinIO, dịch vụ `ml` FastAPI cho RP-02; đúng stack của báo cáo, không thêm Redis hay hạ tầng phân tán.
- Toàn vẹn lịch: hàng đợi `key_strict_fifo` theo mẫu xe và exclusion constraint trên `tstzrange`, kiểm chứng bằng test đồng thời trên PostgreSQL thật.
- Hợp đồng: giữ nguyên đường dẫn, trường, mã lỗi đang dùng; 16 nhóm endpoint front-end đang dùng chưa có trong Phụ lục API phải được bổ sung; 2 điểm lệch cần duyệt (D-04, D-05).
- Mười hai quyết định (D-01 đến D-06 đã chốt, D-07 đến D-12 chờ nhóm), chín câu hỏi nghiệp vụ (Q-01, Q-02, Q-04 đã chốt), hai mươi mốt mục lệch ERD (ERD-01 đến ERD-21; ERD-01 đến ERD-05 đã xử lý, ERD-15 đến ERD-21 phát sinh từ ERD mới, `schema.prisma` và SQL ràng buộc của nhóm).
- Phần làm được ngay sau khi duyệt, không chờ ERD cuối: nền tảng, xác thực, tham số, đội xe, đặt xe, thanh toán, tệp, RP-01, bàn giao ca, hộp thư, thông báo (xem [08](08-ke-hoach-trien-khai.md#danh-sách-hạng-mục-và-mức-sẵn-sàng)).

## Sau khi duyệt

- Đề xuất tạo `backend/CLAUDE.md` ngắn (quy ước module, giao dịch, lỗi, comment, test) khi bắt đầu Phase 1; chưa tạo trong giai đoạn lập kế hoạch.
- Khi ERD được chốt: theo quy trình ở [10](10-erd-discrepancy-register.md#5-quy-trình-đối-chiếu-khi-erd-mới-được-chốt).
- Mâu thuẫn mới: ghi vào [01](01-khao-sat-va-truy-vet.md#4-sổ-mâu-thuẫn-và-khoảng-trống-ngoài-erd) hoặc [10](10-erd-discrepancy-register.md).

## Nguyên tắc mã khi triển khai

- Không viết mã cho Phase sau trong Phase hiện tại; không placeholder, không interface rỗng, không wrapper chỉ chuyển tiếp, không dependency chưa dùng.
- Comment chỉ giải thích lý do không hiển nhiên: bất biến nghiệp vụ, mã BR hoặc chuyển trạng thái cần truy vết, ranh giới giao dịch, thứ tự khóa, ràng buộc bảo mật, đặc thù nhà cung cấp. Không comment lặp lại mã.
- Tên mã tiếng Anh; giữ nguyên enum và mã nghiệp vụ đã chốt; tài liệu tiếng Việt.
- Dependency mới phải nêu nhu cầu, phương án khác, chi phí bảo trì, ảnh hưởng bảo mật.
- Không nuốt lỗi, không trả thành công giả, không thử lại vô hạn.
