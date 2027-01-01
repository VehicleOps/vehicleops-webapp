# Kết quả xác minh k6 ngày 19–20/12/2026

**Kết luận giai đoạn 1.** T-28 đạt trong cả ba lượt và soak đủ một giờ đạt các ngưỡng đã đặt. Kịch bản đặt xe theo `Retry-After` vẫn vượt mốc 2 giây. Thí nghiệm 250 ms cho thấy có thể rút ngắn thời gian nhận kết quả với chi phí tăng số lần hỏi trạng thái. AC-01 còn mở vì cần đo đến lúc giao diện hiện kết quả.

Chạy cục bộ với NestJS, PostgreSQL và MinIO thử riêng. Bộ dữ liệu gồm 100 xe ở hai chi nhánh và sáu lịch giữ thử khi bắt đầu lượt NFR.

## Cấu hình máy ghi nhận khi đo bổ sung

| Thành phần | Cấu hình |
|---|---|
| CPU | Intel Core i5-12500H thế hệ 12, 12 nhân, 16 luồng |
| RAM vật lý | 16 GiB |
| Hệ điều hành | Windows 11 Home Single Language, 10.0.22631 |
| Node.js chạy NestJS trên Windows | v24.11.1 |
| Docker Engine | 29.10.1, 16 CPU logic, khoảng 7,62 GiB RAM cho môi trường Docker |
| PostgreSQL | 16.16 (Debian), container riêng |
| Grafana k6 | v1.7.1, Linux amd64, image `grafana/k6:1.7.1` |

k6, API và cơ sở dữ liệu dùng chung máy vật lý. Lượt đầu đã dọn cơ sở dữ liệu thử. Hai lượt bổ sung dùng cùng quy trình nạp dữ liệu, số xe, chi nhánh và lịch giữ ban đầu. UUID và thời điểm đặt xe được sinh lại theo từng lượt.

## Ba lượt NFR-08

Mỗi lượt chạy 10 VU với 100 xe, làm nóng 30 giây rồi đo 10 phút. Lượt 1, 2 và 3 lần lượt ghi nhận **27.430, 27.250 và 27.150 yêu cầu** trong phần đo. Cả ba lượt có 0 lỗi HTTP và 100% kiểm tra phản hồi đạt. Cả ba API T-28 đều đạt p95 ≤ 2 giây ở cả ba lượt.

Mỗi ô ghi **p95 / p99** theo mili giây. Lượt 1 dùng số hiển thị trong terminal. Lượt 2 và 3 làm tròn từ JSON đến hai chữ số thập phân, nên có thể chênh 0,01 ms so với terminal.

| API dưới `/api/v1` | Lượt 1 | Lượt 2 | Lượt 3 |
|---|---:|---:|---:|
| `/availability` | 32,92 / 39,78 | 38,14 / 47,07 | 38,96 / 45,76 |
| `/vehicles/{id}` | 27,69 / 31,88 | 29,67 / 36,38 | 30,32 / 36,44 |
| `/vehicles/{id}/timeline` | 26,17 / 31,46 | 28,01 / 34,01 | 27,95 / 33,47 |
| `/branches` | 22,95 / 29,24 | 26,64 / 34,65 | 23,68 / 30,45 |
| `/vehicle-models` | 26,26 / 31,79 | 28,06 / 32,62 | 28,80 / 34,01 |

Nguồn cục bộ gồm [HTML tổng hợp lượt 1](results/nfr.html), [JSON lượt 2](results/nfr-2.html.json) và [JSON lượt 3](results/nfr-3.html.json). Dùng nhãn `scenario:nfr` để loại thời gian làm nóng.

## Đặt xe

Cả hai lượt `booking-flow` đều xác nhận 10/10 đơn và có **p95 đầu cuối 2,16 giây**, tức vượt ngưỡng 2 giây khoảng 160 ms. Cả hai lượt **không đạt ngưỡng p95** và k6 trả mã 99. Thời gian đo tính từ POST đến lúc một lần hỏi trạng thái thấy đơn đã xác nhận. Log lưu tại `results/booking-flow.txt` và `results/booking-flow-repeat.txt`.

Lượt tranh xe cuối có 1 yêu cầu thành công và 49 yêu cầu bị từ chối với lý do `NO_VEHICLE_AVAILABLE`. Kiểm tra PostgreSQL cho thấy 1 đơn và 1 lịch giữ đang hoạt động cho xe đó.

### Thí nghiệm chu kỳ hỏi trạng thái ngày 20/12

Chạy 20 lượt `flow`, mỗi lượt 10 VU gửi đồng thời 10 yêu cầu qua hai tài khoản thử. Lặp 5 lần thứ tự 1.000 → 250 → 250 → 1.000 ms. Mỗi lượt dùng khung thuê mới, bắt đầu từ ngày thứ 10 và tăng 3 ngày sau mỗi lượt. Nhóm đối chứng làm theo `Retry-After` một giây. Nhóm thử chờ 250 ms trước mỗi GET, kể cả lần đầu. Cả hai giữ ngưỡng p95 ≤ 2 giây. Tính phân vị trên 100 quan sát mỗi nhóm bằng nội suy tuyến tính.

| Chỉ số | Đối chứng 1.000 ms | Thử nghiệm 250 ms |
|---|---:|---:|
| Đơn xác nhận | 100/100 | 100/100 |
| Trung vị từ gửi POST đến nhận kết quả | 1.104,5 ms | 896,5 ms |
| **p95 từ gửi POST đến nhận kết quả** | **2.141 ms** | **1.674 ms** |
| Yêu cầu vượt 2 giây | 24/100 | 0/100 |
| Lượt đạt ngưỡng p95 | 0/10 | 10/10 |
| p95 từ tạo yêu cầu đến pg-boss bắt đầu tác vụ | 1.398 ms | 1.322 ms |
| p95 từ bắt đầu tác vụ đến ghi mốc xử lý xong | 72 ms | 82 ms |
| p95 từ tạo yêu cầu đến ghi mốc xử lý xong | 1.453 ms | 1.374 ms |
| p95 từ mốc xử lý xong đến k6 nhận kết quả | 937 ms | 256 ms |
| Số GET trạng thái | 124 | 312 |

**Nguyên nhân quan sát được.** Trong nhóm 1 giây, cả 24 yêu cầu chậm đều nhận `QUEUED` ở GET đầu tiên. Máy chủ ghi `processed_at` sau phản hồi đó, ở mức 1.119–1.850 ms tính từ lúc gửi POST. k6 nhận kết quả ở GET thứ hai, trễ thêm trung bình 760,5 ms kể từ mốc xử lý xong. Thời gian chờ worker khiến một phần yêu cầu lỡ lượt hỏi đầu, rồi chu kỳ hỏi một giây đẩy thời gian quan sát qua mốc 2 giây.

Chu kỳ 250 ms giảm p95 đầu cuối 467 ms (21,8%) và tăng số GET lên 2,52 lần. Mức đo 1,674 giây cao hơn giả thuyết 1,3 giây. Thời gian chờ worker cũng khác giữa hai nhóm, nên không thể quy toàn bộ chênh lệch cho polling. Mỗi phân vị trong bảng được tính riêng theo từng chỉ số.

**Cách đối chiếu.** Ghép 200 ID duy nhất trong log k6 với `reservation_request.id` và `pgboss.job.data.requestId`. Mốc `started_on` đại diện cho lúc pg-boss nhận việc. Worker đặt `processed_at` trong giao dịch trước khi commit. Khoảng từ mốc này đến lúc k6 nhận kết quả gồm cả phần còn lại của giao dịch và thời gian truyền HTTP. Các mốc dùng đồng hồ hệ thống trên máy thử và container. [CSV 200 yêu cầu](results/flow-timings.csv)

**Phạm vi AC-01.** [KH-07](../frontend/apps/customer/src/screens/BookingResultPage.tsx) dùng [usePolling](../frontend/apps/customer/src/lib.ts) để hỏi ngay khi mở trang rồi hỏi lại mỗi giây. Kịch bản k6 chờ trước lần hỏi đầu và kết thúc khi nhận JSON. Nhóm cần quyết định có thử rút ngắn chu kỳ hỏi hoặc dùng SSE sau khi xác minh sự kiện phù hợp. Cần đo trên trình duyệt từ lúc gửi đặt xe đến lúc hiện kết quả để chốt AC-01.

## Stress

Lượt thực tế truyền `STRESS_STEP_SECONDS=30`. Mỗi bậc giữ **30 giây**, với khoảng chuyển 5 giây. Giá trị mặc định trong README là **60 giây mỗi bậc**.

| Bậc | Số yêu cầu | p95 (ms) |
|---|---:|---:|
| 10 yêu cầu/giây | 300 | 24,45 |
| 25 yêu cầu/giây | 751 | 22,28 |
| 50 yêu cầu/giây | 1.501 | 22,09 |
| 100 yêu cầu/giây | 3.001 | 18,21 |
| Phục hồi ở 10 yêu cầu/giây | 300 | 23,02 |

Không có lỗi HTTP và lượt bị bỏ ở cả năm bậc. Chưa xác định điểm bão hòa trong dải tải này. Log lưu tại `results/stress.txt`.

## Soak

Lượt 60 giây ban đầu dùng để kiểm tra kịch bản. Lượt bổ sung chạy **đủ 1 giờ** từ 23:53 ngày 19/12 đến 00:53 ngày 20/12/2026 (UTC+7), với 10 VU, 100 xe và ba API đọc công khai. Kết quả gồm 34.181 vòng, 102.543 yêu cầu trong kịch bản (khoảng 28,48 yêu cầu/giây), 0 lỗi HTTP và 100% kiểm tra đạt. Hai yêu cầu chuẩn bị được loại khỏi số đếm này.

| API | p95 (ms) |
|---|---:|
| `/api/v1/branches` | 24,79 |
| `/api/v1/vehicle-models` | 26,38 |
| `/api/v1/availability` | 32,23 |

`monitor.ps1` lấy 354 mẫu trong cửa sổ 3.600 giây, 59 mẫu mỗi khoảng 10 phút. Chu kỳ đặt là 10 giây cộng thời gian truy vấn. Bộ nhớ là working set của tiến trình Node.js. Kết nối PostgreSQL tính cho cơ sở dữ liệu thử, loại phiên lấy mẫu.

| Phút | Bộ nhớ trung bình (MiB) | Kết nối trung bình | Khoảng kết nối |
|---|---:|---:|---:|
| 0–10 | 260,27 | 24,39 | 23–26 |
| 10–20 | 262,32 | 23,69 | 23–25 |
| 20–30 | 262,85 | 24,46 | 24–26 |
| 30–40 | 262,93 | 24,27 | 23–26 |
| 40–50 | 262,84 | 24,54 | 24–26 |
| 50–60 | 263,09 | 24,34 | 24–26 |

Bộ nhớ trung bình tăng 2,82 MiB giữa cửa sổ đầu và cuối, đạt đỉnh 264,53 MiB. Trong 40 phút cuối, trung bình mỗi cửa sổ nằm trong khoảng 262,84–263,09 MiB. Không thấy kết nối tăng kéo dài hoặc tác vụ sẵn sàng tồn đọng tại các lần lấy mẫu. Kết quả giới hạn ở tải đọc công khai trong một giờ. Luồng xác thực, ghi đơn và heap sau thu gom rác nằm ngoài phép đo này.

[Báo cáo HTML](results/soak-1h.html) · [JSON k6](results/soak-1h.html.json) · [CSV tài nguyên](results/resources-20261219-235345-471.csv) · [Mốc thời gian UTC](results/soak-1h-utc.txt)
