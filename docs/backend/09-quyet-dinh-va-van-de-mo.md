# 09. Quyết định kiến trúc, giả định, câu hỏi mở và rủi ro

Trạng thái: DRAFT. Mục "Cần nhóm quyết định" chỉ gồm những điểm ảnh hưởng thật tới kiến trúc, nghiệp vụ, bảo mật hoặc hợp đồng API.

## 1. Quyết định kiến trúc (ADR)

| Mã | Quyết định | Lý do | Phương án bị loại | Trạng thái |
|---|---|---|---|---|
| ADR-01 | Modular Monolith NestJS, một tiến trình (HTTP, SSE, worker, định thời); dịch vụ `ml` Python tách riêng | `[REPORT]`; quy mô siêu nhỏ, nhỏ; SSE trong bộ nhớ | Microservices; tách worker ngay từ đầu | Theo báo cáo |
| ADR-02 | Mỗi FSM là bảng hằng trong mã + một hàm `applyTransition`; service ghi CSDL | `[REPORT]` Thuật toán FSM; sinh test từ bảng; tính `allowedActions` | Workflow engine; lưu FSM trong CSDL | Đề xuất |
| ADR-03 | Lệnh ghi: `SELECT ... FOR UPDATE` theo thứ tự khóa toàn cục, so `version` với `If-Match`, cập nhật tăng `version`; `READ COMMITTED` | Loại cửa sổ giữa guard và ghi khi chạm nhiều bảng; không cần vòng thử lại `SERIALIZABLE` | Chỉ `UPDATE ... WHERE version` (thiếu cho lệnh nhiều bảng); `SERIALIZABLE` | Đề xuất |
| ADR-04 | Giữ lịch: hàng đợi pg-boss `key_strict_fifo` theo mẫu xe + exclusion constraint | `[REPORT]` BR-S35, NFR-06 | Khóa Redis; chỉ dựa vào exclusion và thử lại | Theo báo cáo |
| ADR-05 | Bảng `domain_event` ghi trong giao dịch làm nguồn SSE và `Last-Event-ID`; phát trong bộ nhớ sau cam kết | Không lệch dữ liệu và sự kiện khi tiến trình lỗi; nối lại được | Outbox relay riêng; WebSocket | Đề xuất |
| ADR-06 | OpenAPI sinh từ decorator nhưng **snapshot được duyệt trước** khi hiện thực từng module; CI chặn khác biệt chưa duyệt; bảng hình dạng từ mock làm chuẩn | Báo cáo chọn `@nestjs/swagger`; yêu cầu contract-first; tránh duy trì hai bản đặc tả | Viết tay YAML 140 endpoint trước | Đã chốt (D-06) |
| ADR-07 | Module `test-support` chỉ nạp ở môi trường test, giữ đường dẫn `/demo/*` cho E2E | Không sửa nhiều test; không lộ ở production | Viết lại E2E | Đề xuất |
| ADR-08 | Bảng `stored_file` thống nhất cho mọi tệp tải lên | Một nơi kiểm quyền, vòng đời, dọn mồ côi | `object_key` rải từng bảng như ERD | Đề xuất (ERD-11) |
| ADR-09 | Back-end ở `backend/` cùng kho `vehicleops-webapp`, ngoài pnpm workspace của `frontend/`; chia sẻ qua `openapi.json` | Một kho cho hai thành viên; không ràng phụ thuộc | Kho riêng; gộp workspace | Đã chốt (D-02) |

## 2. Đã chốt

| Mã | Nội dung chốt | Chặn trước đây |
|---|---|---|
| D-01 | Chấp nhận: NestJS, Prisma, PostgreSQL 16 trở lên, pg-boss; class-validator; Vitest và Testcontainers; `openapi-typescript` sinh kiểu cho `packages/api-client` | P1 |
| D-02 | `vehicleops-webapp/backend/`, ngoài pnpm workspace của `frontend/`; hai bên chia sẻ qua `openapi.json` | P1 |
| D-03 | A: mã nghiệp vụ là khóa chính `text` và là định danh trên API; biên bản dùng UUID do thiết bị sinh; bảng kỹ thuật dùng UUID hoặc `bigserial` | WI-07 |
| D-04 | `POST /incidents/{id}/resolve`; mỗi sự cố có tối đa một khiếu nại đang mở | WI-26 |
| D-05 | Miễn `If-Match` cho `PUT /inspections/{id}`, `PUT /inspections/{id}/sections/{group}` và lệnh tạo mới; bù bằng điều kiện trạng thái, chỉ người lập, `Idempotency-Key` | WI-23 |
| D-06 | Như ADR-06; người không viết module duyệt snapshot trong pull request | P1 |

## 3. Cần nhóm quyết định

| Mã | Câu hỏi | Khuyến nghị | Ảnh hưởng nếu chậm | Chặn |
|---|---|---|---|---|
| D-07 | Kiểm phiên mỗi yêu cầu để thu hồi tức thời khi khóa tài khoản hay đổi vai trò? | Có | Tài khoản bị khóa còn dùng được tối đa 15 phút | WI-06 |
| D-08 | Phân loại tham số chốt theo đơn và áp dụng tức thời ([05](05-fsm-va-nghiep-vu.md#10-tham-số-chính-sách-áp-dụng-tức-thời-hay-chốt-theo-đơn))? | Như bảng | Có thể áp chính sách hồi tố | WI-15 |
| D-09 | Xe mới tạo ở `OUT_OF_SERVICE` rồi V01 (như mock) hay tạo thẳng `AVAILABLE`? | Như mock: mọi xe vào khai thác đều qua V01 có kiểm giấy tờ | — | WI-13 |
| D-10 | Thời hạn refresh token: 7 ngày với khách, 12 giờ với nội bộ? | Có | — | WI-06 |
| D-11 | Ngưỡng km cờ đến hạn bảo dưỡng: hằng số cấu hình hay tham số chính sách của Giám đốc? | Hằng số cấu hình vì FR-19 không liệt kê; nếu muốn Giám đốc chỉnh thì bổ sung FR-19 và `tab:thamso` | — | WI-28 |
| D-12 | Nhận lại xe sớm có giải phóng phần lịch còn lại không (thu hẹp hold)? | Có, giải phóng tới `actual_return_at + đệm` | Mất khả năng cho thuê lại phần lịch còn lại | WI-23 |

## 4. Câu hỏi nghiệp vụ còn mở

| Mã | Câu hỏi | Giả định tạm thời | Nơi cần ghi khi chốt |
|---|---|---|---|
| Q-01 | Tiền thuê tính theo ngày, giờ hay kết hợp; làm tròn thế nào? Báo cáo có `hourly_rate`, `daily_rate` nhưng không quy định công thức | Như mock: `ceil(giờ/24) × daily_rate` | BR mới hoặc FR-05 |
| Q-02 | Phí trả trễ sau G phút: đơn giá giờ là `hourly_rate` của snapshot? Làm tròn theo giờ bắt đầu? | `ceil(phút trễ − G)/60 × hourly_rate`, quá M giờ tính thêm một ngày (BR-P03) | BR-P03 |
| Q-03 | Như D-12 | — | — |
| Q-04 | Hoàn tiền qua API hoàn tiền của VNPay hay thủ công? | Ghi payment OUT `PENDING`, ROM xác nhận đã hoàn | FR-25, BR-S36 |
| Q-05 | AC-13 "người trả xe" là khách hay nhân viên nhận lại? | Trả cả `customerName`, `returnedByName` | CLAUDE.md AC-13 |
| Q-06 | ROM duyệt đơn chờ duyệt có được chọn mẫu xe thay thế (FR-29)? Thân lệnh `approve` có `vehicleModelId`? | Kiểm mã QT-02; nếu có thì nhận trường tùy chọn | Phụ lục API |
| Q-07 | Như D-09 | — | — |
| Q-08 | Khách rút đồng ý `AI_PERSONALIZATION` thì có tính điểm rủi ro không (BR-L11 nêu đánh giá rủi ro trong mục đích xin đồng ý)? | Không dùng cho gợi ý; điểm rủi ro theo Bonus-Malus từ lịch sử nội bộ vẫn tính | BR-L11, FR-16 |
| Q-09 | Công thức chi tiết từng KPI của QT-18 (doanh thu ghi nhận lúc nào, tỷ lệ sử dụng theo giờ hay ngày, ngưỡng bất thường) | Theo FR-20 và mock | FR-20 |

## 5. Giả định đang dùng

| Mã | Giả định | Căn cứ |
|---|---|---|
| A-01 | Một máy chủ, một bản API | `[REPORT]` Docker Compose một máy chủ |
| A-02 | Tối đa vài chục chi nhánh, vài trăm xe, hàng chục nghìn đơn mỗi năm | `[REPORT]` Yêu cầu dữ liệu |
| A-03 | Chưa có dữ liệu thật cần di chuyển | Chưa có back-end |
| A-04 | `demo-api` vẫn là hợp đồng tham chiếu cho tới khi OpenAPI được duyệt | CLAUDE.md 12.3 |
| A-05 | Thư mục `DACN/chapters` là bản báo cáo hiện hành | Ngày sửa 10/12/2026; chưa so với thư mục cập nhật cùng ngày |

## 6. Rủi ro

| Mã | Rủi ro | Khả năng | Ảnh hưởng | Giảm thiểu |
|---|---|---|---|---|
| R-01 | ERD thống nhất chậm (ERD-01, ERD-02, ERD-08 đã chốt) | Trung bình | Chặn WI-17, WI-35 và phần schema CONDITIONAL | Làm trước các hạng mục READY; [10](10-erd-discrepancy-register.md) |
| R-02 | Không đưa được tác vụ pg-boss vào giao dịch Prisma | Thấp | Mất tính nguyên tử giữa lệnh và tác vụ | Spike WI-05 đầu P1; phương án dự phòng: bảng `pending_job` trong giao dịch + chuyển sang pg-boss sau cam kết |
| R-03 | Tác vụ lỗi làm khóa `key_strict_fifo` của mẫu xe bị chặn | Trung bình | Không đặt được mẫu xe đó | Kết quả nghiệp vụ không ném lỗi; bộ giám sát `getBlockedKeys` |
| R-04 | Giao dịch tương tác Prisma vượt thời gian chờ mặc định (5 s) | Trung bình | Lệnh lớn (K04 nhận lại) thất bại | Đặt `timeout` riêng; không gọi dịch vụ ngoài trong giao dịch |
| R-05 | Lệch hình dạng phản hồi so với kiểu viết tay | Cao | Lỗi giao diện khi chuyển | Bảng hình dạng P0, test hợp đồng, E2E |
| R-06 | Tài liệu VNPay khác mô tả trong báo cáo | Trung bình | IPN sai | Đối chiếu tài liệu chính thức trước P4; thử sandbox |
| R-07 | Chất lượng LLM với mô tả tiếng Việt chưa đo | Trung bình | Đề xuất kém | Luật nền làm sàn; ROM quyết định; PT-4 |
| R-08 | Nhiều bản API trong tương lai làm SSE trong bộ nhớ không đủ | Thấp | Mất sự kiện thời gian thực | `LISTEN/NOTIFY` khi cần; client có hỏi lại 60 giây |
| R-09 | Lịch sử thống nhất thiếu các mục 19.15, 19.17, 19.19, 19.23, 19.26 (tệp tự ghi chú) | Đã xảy ra | Có thể sót quyết định | Hỏi agent front-end bổ sung trước P0 kết thúc |
