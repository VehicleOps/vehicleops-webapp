# Kiểm thử hiệu năng back-end bằng Grafana k6

Chạy từ thư mục gốc bằng PowerShell. Cần Docker đang chạy và back-end thật trên môi trường kiểm thử riêng, có PostgreSQL, MinIO và dữ liệu mẫu theo [README mục B](../README.md#b-chạy-back-end). Smoke cần ít nhất một chi nhánh hoạt động. Khi đo tải, nạp đội xe, giá và lịch giữ đại diện cho môi trường cần đánh giá.

```powershell
docker compose -f deploy/docker-compose.k6.yml run --rm k6
docker compose -f deploy/docker-compose.k6.yml run --rm -e PROFILE=load k6
```

Smoke chạy một vòng với một người dùng ảo. Load mặc định chạy 10 người dùng ảo trong 2 phút. Mỗi vòng gọi danh sách chi nhánh, mẫu xe và tra cứu khả dụng từ ngày mai đến ngày kế tiếp. Mỗi người dùng ảo nghỉ 1 giây giữa hai vòng, nên tốc độ yêu cầu thực tế phụ thuộc thời gian phản hồi.

Compose mặc định gọi `http://host.docker.internal:3000`. Có thể đặt `$env:K6_BASE_URL` thành URL gốc của back-end kiểm thử, chẳng hạn `http://host.docker.internal:34560`. Script kiểm tra `/health` và chọn một chi nhánh đang hoạt động trước khi tạo tải. Để chọn chi nhánh cụ thể, truyền `-e K6_BRANCH_ID=<UUID>`. Khi chạy load có thể truyền thêm `-e LOAD_VUS=20 -e LOAD_DURATION=3m` để thay đổi mức tải.

## Đo thêm chi tiết và dòng thời gian xe

Lấy access token của tài khoản thử có vai trò `ROM` hoặc `NVVH` được phép xem xe, rồi đặt `K6_ACCESS_TOKEN` và `K6_VEHICLE_ID` trong phiên PowerShell. Có thể lấy ID xe qua `GET /api/v1/vehicles` bằng tài khoản đó. Dùng token còn hiệu lực trong suốt lần chạy.

```powershell
docker compose -f deploy/docker-compose.k6.yml run --rm -e PROFILE=load -e K6_ACCESS_TOKEN -e K6_VEHICLE_ID k6
Remove-Item Env:K6_ACCESS_TOKEN, Env:K6_VEHICLE_ID
```

Khi có cả hai biến, mỗi vòng gọi thêm `GET /api/v1/vehicles/{id}` và `GET /api/v1/vehicles/{id}/timeline`.

## NFR-08 với 100 xe

Dựng back-end kiểm thử cục bộ với PostgreSQL và MinIO riêng theo README mục B. Chạy migration và `seed:dev` trên cơ sở dữ liệu trống, bật tiến trình xử lý hàng đợi và giữ đội xe trống trước khi nạp. Đặt `K6_DEMO_PASSWORD` trong phiên PowerShell theo mật khẩu của dữ liệu mẫu.

```powershell
$env:K6_BASE_URL = 'http://127.0.0.1:3000'
$env:K6_FIXTURE_WRITE = '1'
node performance/seed.mjs
Remove-Item Env:K6_FIXTURE_WRITE, Env:K6_DEMO_PASSWORD
```

Script tạo 100 xe ở hai chi nhánh, trong đó một mẫu chỉ có đúng một xe. Sáu lịch giữ được tạo qua API và hết hạn theo chính sách của hệ thống. Chạy NFR ngay sau khi nạp nếu phép đo cần các lịch giữ này. Tệp `performance/results/fixture.json` chứa ID dùng cho các kịch bản dưới đây. Nếu quá trình nạp dừng giữa chừng, làm lại với cơ sở dữ liệu thử trống.

Đặt `K6_ACCESS_TOKEN` bằng token mới của `rom1` trong cùng môi trường. Khi chạy bằng Docker, đổi URL sang địa chỉ host mà container truy cập được.

```powershell
$env:K6_BASE_URL = 'http://host.docker.internal:3000'
$env:K6_REPORT_FILE = 'nfr.html'
docker compose -f deploy/docker-compose.k6.yml run --rm -e PROFILE=nfr -e K6_ACCESS_TOKEN k6
Remove-Item Env:K6_ACCESS_TOKEN
```

Kịch bản xác nhận API nhìn thấy đúng 100 xe trong fixture của tài khoản thử. Mười người dùng ảo luân phiên chi nhánh, xe và khung giờ, làm nóng 30 giây rồi đo 10 phút. Lưu lượng làm nóng được loại khỏi các ngưỡng k6. Mốc p95 của tra cứu khả dụng, trạng thái xe và dòng thời gian xe lấy từ [T-28](../docs/backend/07-kiem-thu-va-tich-hop-frontend.md). Phép đo này bao phủ các API đọc trong T-28.

## Đặt xe qua hàng đợi

Đặt `K6_CUSTOMER_TOKEN` bằng access token của khách thử `kh1` đã được seed. Có thể đặt thêm `K6_CUSTOMER_TOKEN_2` cho `kh2` để chia các lượt gọi giữa hai tài khoản. Kịch bản tạo đơn thật trong cơ sở dữ liệu thử cục bộ.

```powershell
$env:K6_REPORT_FILE = 'booking-flow.html'
docker compose -f deploy/docker-compose.k6.yml run --rm -e K6_ALLOW_BOOKING=1 -e BOOKING_PROFILE=flow -e K6_CUSTOMER_TOKEN -e K6_CUSTOMER_TOKEN_2 k6 run booking.js
$env:K6_REPORT_FILE = 'booking-race.html'
docker compose -f deploy/docker-compose.k6.yml run --rm -e K6_ALLOW_BOOKING=1 -e BOOKING_PROFILE=race -e K6_CUSTOMER_TOKEN -e K6_CUSTOMER_TOKEN_2 k6 run booking.js
Remove-Item Env:K6_CUSTOMER_TOKEN, Env:K6_CUSTOMER_TOKEN_2 -ErrorAction SilentlyContinue
```

- `flow` gửi 10 yêu cầu đến các tổ hợp mẫu xe và chi nhánh khác nhau. Ngưỡng p95 từ lúc gửi đến khi lần hỏi trạng thái đầu tiên thấy đơn xác nhận là 2 giây.
- `race` gửi đồng thời 50 yêu cầu cho một mẫu chỉ còn một xe trong khung giờ thử. Điều kiện đạt là đúng một `SUCCEEDED` với đơn `CONFIRMED` và 49 `REJECTED` với lý do `NO_VEHICLE_AVAILABLE`. Kịch bản ghi thời gian đầu cuối cho cả hai kết quả.
- Thời gian đầu cuối gồm cả POST, thời gian chờ xử lý và các lượt hỏi theo `Retry-After`. Khi chạy lại, dùng cơ sở dữ liệu thử mới hoặc truyền `-e BOOKING_DAY_OFFSET=<số ngày>` với khung giờ còn trống. Lượt đặt xe ngắn có thể chỉ có kết quả ở terminal.

### Thí nghiệm chu kỳ hỏi trạng thái

Ở chế độ `flow`, bỏ qua biến `BOOKING_POLL_MS` để dùng `Retry-After` làm đối chứng. Thêm `-e BOOKING_POLL_MS=250` vào lệnh Compose để thử chờ 250 ms trước mỗi lần GET, kể cả lần đầu. Đây là cấu hình thí nghiệm trên máy thử. Cả hai chế độ đều giữ ngưỡng p95 2 giây.

Để ghép từng yêu cầu với dữ liệu PostgreSQL, truyền `-e BOOKING_TRACE=1` trước tên dịch vụ `k6` và dùng `k6 run --console-output /results/flow.log booking.js`. Mỗi dòng ghi ID yêu cầu, thời điểm gửi POST, nhận 202, gửi và nhận từng GET cùng trạng thái trả về. Các mốc thời gian dùng mili giây Unix. Đổi tên log và `K6_REPORT_FILE` theo lượt.

## Stress và soak

```powershell
$env:K6_REPORT_FILE = 'stress.html'
docker compose -f deploy/docker-compose.k6.yml run --rm -e PROFILE=stress -e K6_USE_FIXTURE=1 k6
$env:K6_REPORT_FILE = 'soak.html'
docker compose -f deploy/docker-compose.k6.yml run --rm -e PROFILE=soak -e K6_USE_FIXTURE=1 k6
```

- Stress mặc định tăng theo các bậc 10, 25, 50 và 100 yêu cầu/giây, rồi trở về 10 yêu cầu/giây để đo phục hồi. Mỗi bậc giữ 60 giây. Mỗi vòng gửi đúng một yêu cầu khả dụng. Dùng `STRESS_RPS`, `STRESS_STEP_SECONDS` và `STRESS_MAX_VUS` để chỉnh. Xem p95, tỷ lệ lỗi, số yêu cầu thực tế và `dropped_iterations` theo từng bậc. Nếu k6 bỏ lượt, kiểm tra giới hạn VU và tài nguyên máy tạo tải trước khi kết luận API đã chạm giới hạn.
- Soak mặc định chạy 1 giờ với 10 người dùng ảo trên ba API công khai. Thay `LOAD_DURATION` và `LOAD_VUS` theo mục tiêu. Dùng phép đo tài nguyên để so sánh đầu và cuối lượt chạy.
- Trong một cửa sổ PowerShell riêng, lấy mẫu CPU tích lũy và bộ nhớ của tiến trình API, kết nối PostgreSQL và hàng đợi sẵn sàng qua lệnh dưới đây. Dừng bằng Ctrl+C hoặc truyền `-Samples` để giới hạn số mẫu. Nếu cần đồng hồ CPU và bộ nhớ của container PostgreSQL, theo dõi thêm `docker stats`.

```powershell
$apiProcess = (Get-NetTCPConnection -LocalPort 3000 -State Listen).OwningProcess
.\performance\monitor.ps1 -ApiProcessId $apiProcess -DbContainer deploy-db-1
```

## Đọc kết quả

Kết quả thực tế và thời lượng của từng lượt thử được ghi trong [báo cáo xác minh ngày 19/12/2026](verification-2026-12-19.md).

- Mặc định p95 tối đa 2.000 ms cho từng endpoint, có thể thay bằng `-e P95_MS=<mili giây>`.
- Smoke yêu cầu toàn bộ kiểm tra phản hồi đạt và không có lỗi HTTP. Với load, ngưỡng thử ban đầu [PROPOSED] là trên 99% kiểm tra đạt và dưới 1% lỗi HTTP.
- k6 trả mã thoát khác 0 nếu ngưỡng thất bại. Tóm tắt ở terminal có p95 từng endpoint, tỷ lệ lỗi và tốc độ yêu cầu thực tế. Các ngưỡng chỉ tính lưu lượng của kịch bản đang đo.
- Lượt chạy đủ dài ghi báo cáo HTML vào `performance/results/report.html` hoặc tên trong `$env:K6_REPORT_FILE`. Lượt smoke xem kết quả trong terminal. [Tài liệu Web dashboard của Grafana k6](https://grafana.com/docs/k6/latest/results-output/web-dashboard/).
- Khi k6 hoàn tất lượt đo, Compose cũng xuất tệp JSON cạnh báo cáo HTML, ví dụ `performance/results/nfr.html.json`. Trong `metrics`, dùng các khóa như `http_req_duration{scenario:nfr,name:/api/v1/availability}` để đọc riêng từng endpoint. Các độ trễ trong JSON tính bằng mili giây. [Tài liệu xuất tóm tắt của Grafana k6](https://grafana.com/docs/k6/latest/using-k6/k6-options/reference/#summary-export).
