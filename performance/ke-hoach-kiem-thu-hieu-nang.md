# VehicleOps — Đánh giá và kế hoạch kiểm thử hiệu năng backend bằng Grafana k6

**Kết luận từ lượt đo ngày 19/12/2026.** Ba API đọc thuộc T-28 đạt ngưỡng p95 với 100 xe và 10 người dùng ảo. Luồng đặt xe vượt mục tiêu 2 giây ở cả hai lượt. Để đánh giá khả năng vận hành lâu dài, cần đo thêm tải đọc và ghi đồng thời, giới hạn chịu tải, khả năng phục hồi sau quá tải và độ ổn định trong nhiều giờ.

Tài liệu dùng **[PROPOSED]** cho cấu hình hoặc tiêu chí đang đề xuất, cần nhóm duyệt trước khi dùng làm điều kiện nghiệm thu. Xem [hướng dẫn chạy k6](README.md) và [báo cáo xác minh ngày 19/12/2026](verification-2026-12-19.md).

## 1. Kết quả hiện có

Môi trường đo cục bộ gồm NestJS, PostgreSQL và MinIO riêng. Bộ dữ liệu có 100 xe tại hai chi nhánh và sáu lịch giữ khi bắt đầu lượt NFR. VU là người dùng ảo, RPS là số yêu cầu HTTP mỗi giây. p95 là mốc thời gian mà 95% số lần đo hoàn tất trong khoảng đó hoặc nhanh hơn.

| Phép thử | Kết quả quan sát | Đánh giá |
|---|---|---|
| Smoke | Một VU gọi các API đọc công khai | Đạt kiểm tra nhanh |
| NFR-08, phần API đọc | Làm nóng 30 giây, đo 10 phút với 10 VU. Có 27.430 yêu cầu trong phần đo, 0 lỗi HTTP | Đạt T-28 trong môi trường thử |
| Đặt xe qua hàng đợi | Hai lượt, mỗi lượt xác nhận 10/10 đơn. Cả hai có p95 đầu cuối 2,16 giây | **Không đạt mốc 2 giây** |
| Tranh xe cuối | 50 yêu cầu, 1 đơn xác nhận, 49 phản hồi hết xe. PostgreSQL có đúng 1 đơn và 1 lịch giữ cho xe đó | Đạt bất biến. p95 nhận kết quả của cả nhóm là 24,6 giây |
| Stress | API khả dụng chịu các bậc 10, 25, 50 và 100 RPS, sau đó về 10 RPS. Mỗi bậc chạy 30 giây, mặc định 60 giây | 0 lỗi HTTP, 0 lượt bị bỏ. Chưa tìm thấy điểm bão hòa |
| Phục hồi | Hạ từ 100 về 10 RPS, p95 đạt 23,02 ms | Chưa quan sát quá tải nên chưa đo được thời gian phục hồi sau quá tải |
| Soak | Chạy 60 giây để kiểm tra kịch bản. Mặc định một giờ | Chưa đủ dữ liệu đánh giá dài hạn |

### Độ trễ từng API trong lượt NFR

Số liệu lấy từ tóm tắt terminal theo nhãn `scenario:nfr`. Tệp HTML của lượt này chỉ lưu kết quả tổng hợp. Cấu hình hiện tại xuất thêm JSON cho các lượt sau.

| API | p95 (ms) | p99 (ms) |
|---|---:|---:|
| `GET /api/v1/availability` | 32,92 | 39,78 |
| `GET /api/v1/vehicles/{id}` | 27,69 | 31,88 |
| `GET /api/v1/vehicles/{id}/timeline` | 26,17 | 31,46 |
| `GET /api/v1/branches` | 22,95 | 29,24 |
| `GET /api/v1/vehicle-models` | 26,26 | 31,79 |

## 2. Ưu tiên điều tra độ trễ đặt xe

Trong lượt đầu, p95 của các yêu cầu HTTP riêng lẻ là 118,75 ms. Khoảng từ lúc tạo yêu cầu đến lúc xử lý xong trong PostgreSQL có p95 là 1,221 giây. Khách thử nhận được kết quả cuối cùng với p95 là 2,16 giây. Ba chỉ số đo các khoảng thời gian khác nhau. Muốn xác định phần thời gian chờ, cần ghép các mốc theo từng `requestId` trước khi tính phân vị.

API trả `202 Accepted` kèm `Retry-After: 1`. Sơ đồ dưới đây minh họa một khả năng khiến khách nhận kết quả muộn. Cần đối chiếu dấu thời gian thực tế để xác minh giả thuyết.

```mermaid
sequenceDiagram
    participant C as Ứng dụng khách
    participant A as NestJS
    participant Q as Worker pg-boss
    participant D as PostgreSQL
    C->>A: POST /rental-orders
    A->>D: Ghi yêu cầu và đưa vào hàng đợi
    A-->>C: 202 Accepted
    Q->>D: Xử lý yêu cầu giữ xe
    C->>A: Hỏi trạng thái sau khoảng 1 giây
    A-->>C: QUEUED
    D-->>Q: Hoàn tất giao dịch
    C->>A: Hỏi trạng thái lần tiếp theo
    A-->>C: SUCCEEDED
```

**[PROPOSED]** Ghi mốc gửi POST, nhận 202, bắt đầu xử lý, hoàn tất giao dịch và lần đầu khách nhìn thấy trạng thái cuối. Đo riêng thời gian chờ hàng đợi, thời gian xử lý và thời gian chờ lần hỏi tiếp theo. Lặp lại cùng mức tải trên dữ liệu tương đương. Để nghiệm thu AC-01 đầy đủ, đo thêm thời điểm trình duyệt hiển thị kết quả cho khách.

## 3. Ma trận kiểm thử đề xuất

**[PROPOSED]** Các mức dưới đây là điểm khởi đầu cho VehicleOps. Điều chỉnh theo lưu lượng thực tế và tài nguyên máy thử. Với mô hình VU, tốc độ gửi yêu cầu phụ thuộc thời gian phản hồi và thời gian nghỉ. Với mô hình RPS, cần theo dõi cả lưu lượng thực tế lẫn số lượt k6 bỏ qua.

| Kịch bản | Tải và thời lượng | Câu hỏi cần trả lời |
|---|---|---|
| Smoke | 1–2 VU, 1 phút | Kịch bản, dữ liệu và quyền truy cập hoạt động đúng chưa? |
| Baseline | 1 VU, 5 phút | Độ trễ nền của từng API là bao nhiêu? |
| Load | 10 VU, 100 xe, 15 phút × 3 lượt sau làm nóng | T-28 có đạt ổn định qua các lượt không? |
| Tải mở rộng | 25–50 VU, 15 phút | Độ trễ tăng thế nào khi số người dùng tăng? |
| Stress theo VU | 10 → 25 → 50 → 100 → 200 VU, 3–5 phút mỗi bậc | Tài nguyên nào bắt đầu quá tải? |
| Spike | Tăng đột ngột từ 10 lên 100 VU rồi về 10 VU, tổng 5–10 phút | Hệ thống hấp thụ tải đột biến ra sao? |
| Breakpoint | Tăng RPS theo bậc trong môi trường riêng, giám sát và đặt điều kiện dừng | Mức tải đầu tiên vượt ngưỡng là bao nhiêu? |
| Recovery | Hạ về tải nền sau quá tải, theo dõi ít nhất 5 phút | Mất bao lâu để độ trễ, lỗi và hàng đợi trở về mức nền? |
| Soak | 10–20 VU, 1–2 giờ cho lượt đầu | Bộ nhớ, số kết nối hoặc tác vụ tồn có tăng kéo dài không? |
| Tranh xe cuối | 50 yêu cầu đồng thời × 10 lượt, mỗi lượt dùng khung giờ còn trống | Mỗi lượt có đúng một đơn và một lịch giữ không? |

Khi tìm điểm bão hòa, cần đặt trước giới hạn VU, RPS và thời lượng. Dừng tăng tải nếu hệ thống mất khả năng phản hồi hoặc lỗi tăng kéo dài. Đối chiếu CPU và số VU trên máy phát tải khi xuất hiện `dropped_iterations`. Ghi riêng bậc cao nhất đạt ngưỡng và bậc đầu tiên vi phạm.

## 4. Mô phỏng tải đọc và ghi đồng thời

**[PROPOSED]** Phân bổ theo số lượt thao tác nghiệp vụ. Một lượt đặt xe có thể phát sinh nhiều yêu cầu HTTP do ứng dụng hỏi trạng thái nhiều lần.

| Thao tác | Tỷ trọng |
|---|---:|
| Tìm xe khả dụng | 30% |
| Xem mẫu xe và bảng giá | 20% |
| Báo giá thuê xe | 15% |
| Xem danh sách và chi tiết đơn | 10% |
| Đặt xe và chờ kết quả | 10% |
| Xem trạng thái và dòng thời gian xe | 10% |
| Hủy đơn đủ điều kiện | 5% |

Dùng tài khoản thử đúng vai trò và phạm vi chi nhánh. Chuẩn bị đơn đủ điều kiện hủy, cấp khóa idempotency riêng cho từng thao tác cần khóa và kiểm tra kết quả cuối của lệnh bất đồng bộ. Theo dõi riêng lỗi HTTP, từ chối nghiệp vụ dự kiến và vi phạm bất biến.

Kịch bản soak hiện đo ba API công khai. Khi bổ sung luồng xác thực kéo dài hơn 15 phút, mỗi phiên thử cần quản lý refresh token riêng và tuần tự hóa thao tác làm mới phiên.

### Quy mô dữ liệu

**[PROPOSED]** Ngoài mốc 100 xe của T-28, các số lượng sau là mục tiêu dựng dữ liệu tổng hợp. Ghi lại phân bố trạng thái đơn, thời gian thuê, chi nhánh và tỷ lệ xe có lịch giữ để các lượt đo có thể so sánh được.

| Dữ liệu | Bộ thử cơ sở đề xuất | Bộ mở rộng đề xuất |
|---|---:|---:|
| Chi nhánh | 2 | 5–10 |
| Xe | 100 | 500–1.000 |
| Khách hàng | 100 | 5.000 |
| Đơn thuê | 1.000 | 50.000 |
| Lịch giữ xe | 1.000 | 50.000 |
| Sự kiện lưu vết | 5.000 | 200.000 |

## 5. Theo dõi tài nguyên

[Bộ lấy mẫu PowerShell](monitor.ps1) hiện ghi CPU tích lũy, bộ nhớ tiến trình API, kết nối PostgreSQL, số tác vụ đang xử lý, số tác vụ sẵn sàng và tuổi của tác vụ sẵn sàng lâu nhất. Tính mức sử dụng CPU từ chênh lệch thời gian CPU giữa hai mẫu và ghi rõ cách chuẩn hóa theo số lõi.

**[PROPOSED]** Để đối chiếu biểu đồ tài nguyên và độ trễ trên cùng trục thời gian, có thể bổ sung Prometheus, Grafana và Postgres Exporter. Việc bổ sung metrics trong NestJS cần được duyệt theo phạm vi backend.

| Nguồn | Chỉ số cần quan sát |
|---|---|
| k6 | RPS, p95, p99, lỗi, timeout, lượt bị bỏ theo kịch bản và endpoint |
| Node.js | CPU, bộ nhớ, heap, thời gian thu gom rác và độ trễ event loop |
| PostgreSQL | CPU, RAM, kết nối, truy vấn chậm, thời gian chờ khóa và I/O |
| pg-boss | Tác vụ sẵn sàng, đang xử lý, chờ lâu nhất, số lần thử lại và lỗi |
| Máy phát tải | CPU, RAM, VU đang dùng và giới hạn VU |

## 6. Tiêu chí đánh giá

| Chỉ số | Ngưỡng | Căn cứ |
|---|---|---|
| p95 từng API đọc thuộc T-28 | ≤ 2 giây với 100 xe và 10 người dùng đồng thời | [NFR-08 và T-28](../docs/backend/07-kiem-thu-va-tich-hop-frontend.md) |
| p95 từ lúc gửi đặt xe đến khi hiện kết quả | ≤ 2 giây | [AC-01](../CLAUDE.md) |
| Tranh xe cuối | Đúng 1 thành công trong 50 yêu cầu, 0 lịch giữ trùng | [PT-1](../docs/backend/03-thiet-ke-co-so-du-lieu.md) |
| Lỗi HTTP ở tải thông thường | < 1%, riêng 5xx bằng 0 | [PROPOSED] |
| Lượt bị bỏ ở tải mục tiêu | 0 | [PROPOSED] |
| p99 ở tải thông thường | ≤ 3 giây | [PROPOSED] |
| CPU trung bình ở tải thông thường | < 80% tài nguyên được cấp | [PROPOSED] |
| Thời gian phục hồi | ≤ 60 giây sau khi hạ tải | [PROPOSED] |
| Ổn định bộ nhớ | So sánh các cửa sổ đầu và cuối sau làm nóng, điều tra xu hướng tăng kéo dài qua nhiều chu kỳ thu gom rác | [PROPOSED] |

## 7. Thứ tự thực hiện và bằng chứng cần lưu

1. **Đo lại luồng đặt xe** và xác định thời gian chờ ở từng bước. Giữ kết quả của cả các lượt vượt ngưỡng.
2. **Thiết lập mốc so sánh** bằng baseline và các lượt load lặp lại trên cùng cấu hình, cùng dữ liệu và cùng phiên bản ứng dụng.
3. **Bổ sung giám sát và tải hỗn hợp**, sau đó chạy soak đủ một giờ. Đối chiếu xu hướng đầu và cuối lượt đo.
4. **Đo tải đột biến, điểm bão hòa và phục hồi** trong môi trường riêng có giám sát.
5. **Tổng hợp kết quả** theo từng lượt. Lưu phiên bản mã, cấu hình máy, dữ liệu, lệnh chạy, tham số thực tế, thời gian bắt đầu và kết thúc, mã thoát, JSON, HTML và CSV. Dùng tên tệp riêng để tránh ghi đè.
6. **Tích hợp CI/CD** khi đã có mốc ổn định. Chạy smoke cho thay đổi thường xuyên, chạy load định kỳ và dành các bài tải nặng cho phiên có giám sát.

Tham khảo [các loại kiểm thử tải của Grafana](https://grafana.com/load-testing/types-of-load-testing/) và [hướng dẫn tự động hóa kiểm thử hiệu năng với k6](https://grafana.com/docs/k6/latest/testing-guides/automated-performance-testing/).
