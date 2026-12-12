# Đặc tả màn: Quản trị, Quản trị chính sách, Quản trị hệ thống

> Một phần của Mục 7 trong CLAUDE.md. Quy ước chung cho mọi màn (7.0) ở `docs/uiux/dac-ta-man-hinh.md`; nhãn nguồn giống CLAUDE.md Mục 0.

### 7.4. Phân hệ Quản trị (ROM)

Quy ước riêng: bộ chọn chi nhánh trên thanh bên lọc mọi danh sách; giá trị lưu trong URL (`?branch=`) `[PROPOSED]`. Các mục trong Hộp thư quyết định dùng chung khung chi tiết với thanh nút dưới phải.

#### QT-01 Hộp thư quyết định

1. **Mục đích.** Nơi tập trung mọi việc cần ROM quyết định, sắp theo độ khẩn. `[REPORT]` UC-19, FR-15.
2. **Truy cập.** Trang đầu sau NB-00; mục 1 thanh bên (kèm số chưa xử lý).
3. **Bố cục.** Ba cột: thanh bên; danh sách mục 320 px (nhóm lọc theo loại: Đơn chờ duyệt, Đề xuất AI, Khiếu nại, Cờ bảo dưỡng, Biên bản bị phản đối, Công nợ quá hạn); khung chi tiết.
4. **Thành phần.** Mục danh sách: loại, mã đối tượng, một dòng nội dung, chi nhánh, **"Gửi lúc HH:mm dd/MM/yyyy · x phút trước"**, `badge` mức ưu tiên. (Góp ý "Hộp thư quyết định hiện ngày giờ gửi và cách đây bao lâu".) Khung chi tiết đổi theo loại (QT-02, 06, 07, 08, 22, 23).
5. **Dữ liệu.** `GET /decision-inbox?branchId&type&page`.
6. **Tương tác.** Chọn mục → chi tiết; sau quyết định, mục rời danh sách và chọn mục kế tiếp `[PROPOSED]`.
7. **Trạng thái.** Có mục; rỗng ("Không còn việc cần quyết định"); mục đã được ROM khác xử lý (412/409 → banner, tải lại).
8. **Quy tắc.** Thứ tự `[PROPOSED]`: mục quá hạn trước; rồi mức ưu tiên (RP-01 đề xuất hoặc ROM đã chỉnh); rồi hạn xử lý gần nhất; cuối cùng thời điểm gửi cũ hơn trước. Mục chỉ thuộc chi nhánh ROM được gán.
9. **Responsive.** Danh sách và chi tiết là hai màn; chi tiết có "← Hộp thư quyết định".
10. **Figma.** QT-01 (và khung chi tiết của các biến thể).

#### QT-02 Xét duyệt đơn chờ duyệt

1. **Mục đích.** ROM duyệt hoặc từ chối đơn có rủi ro vượt θ. `[REPORT]` UC-19, R03/R04, FR-16.
2. **Truy cập.** QT-01.
3. **Bố cục.** Chi tiết đơn; khối AI (tỷ lệ rủi ro, các yếu tố đóng góp, nguồn); lịch sử thuê của khách; thanh nút dưới phải "Từ chối" (danger, OV-reject), "Duyệt đơn".
4. **Thành phần.** b: mẫu xe đã hết xe trống trong khung giờ (duyệt bị chặn; gợi ý đổi mẫu hoặc từ chối). c: nguồn Bonus-Malus (giải thích điểm lấy từ lịch sử, không phải mô hình).
5. **Dữ liệu.** `GET /rental-orders/{id}`, `GET /customers/{id}/rental-history`, `POST /rental-orders/{id}/approve` (202), `POST .../reject` (lý do bắt buộc).
6–8. Duyệt phải kiểm lại khả dụng (202 → kết quả). Lý do từ chối gửi khách ở dạng trung tính, không nói về rủi ro.
9. **Responsive.** Hai màn.
10. **Figma.** QT-02a đến QT-02c, OV-reject.

#### QT-03 Danh sách đơn thuê

1. **Mục đích.** Tra cứu mọi đơn. `[REPORT]` UC-30.
2. **Truy cập.** Thanh bên mục 2.
3. **Bố cục.** Thanh lọc (trạng thái, chi nhánh, khoảng ngày, tìm theo mã / điện thoại / biển số); bảng: mã, khách, mẫu xe / biển số, nhận, trả, trạng thái, tiền; phân trang.
4–9. Dữ liệu `GET /rental-orders` với `status`, `branchId`, `from`, `to`, `q` (mã đơn, tên khách, điện thoại, biển số), `sort`, `page`, `pageSize`: mọi bộ lọc và tìm kiếm chạy ở máy chủ, giao diện không lọc trên trang đang tải. Cột khách hiện `customerName` (và `customerPhone` ở QT-15), không hiện mã khách. Hàng → QT-15; menu hàng "Đổi xe / Hủy" → QT-14. b rỗng.
10. **Figma.** QT-03a, QT-03b.

#### QT-04 Theo dõi bàn giao ca

1. **Mục đích.** Trạng thái bàn giao ca các chi nhánh. `[REPORT]` UC-23.
2. **Truy cập.** Thanh bên mục 3.
3. **Bố cục.** Bảng: chi nhánh, ca, người gửi, người nhận, gửi lúc, hạn T, trạng thái; hàng chênh lệch → QT-05, hàng quá hạn → QT-13.
4–9. `GET /shift-handovers?branchId&date`. Cột "Ca" lấy từ `shift` (giờ bắt đầu - giờ kết thúc; `null` hiện "Ngoài ca"); người gửi, người nhận lấy từ `submittedByName`, `receiverName`; không tra tên ở giao diện.
10. **Figma.** QT-04.

#### QT-05 Xử lý chênh lệch bàn giao ca

1. **Mục đích.** ROM giải quyết chênh lệch ca sau báo. `[REPORT]` UC-23, H06/H07.
2. **Truy cập.** QT-04, thông báo.
3. **Bố cục.** Bảng so sánh bàn giao và đối chiếu; mô tả, ảnh; ô kết luận; nút "Ghi nhận kết luận".
4–9. Bảng so sánh dựng từ `comparison[]` của `GET /shift-handovers/{id}`: cột "Bàn giao ghi" (`declaredValue`), "Người nhận đếm" (`countedValue`), "Chênh lệch" (`difference`); loại chìa khóa và khác không có số nên chỉ hiện mô tả. Ảnh xem bằng `GET /files/{id}`. `POST /shift-handovers/{id}/resolve`. b đã giải quyết.
10. **Figma.** QT-05a, QT-05b.

#### QT-06 Xét duyệt đề xuất AI (RP-01)

1. **Mục đích.** ROM phê duyệt, điều chỉnh hoặc từ chối đề xuất mức độ phương án sự cố. `[REPORT]` UC-20, I04, FR-11, BR-P12, BR-S14.
2. **Truy cập.** QT-01, QT-12a.
3. **Bố cục.** Khối ngữ cảnh sự cố (xe, khách, người trả xe, đơn / hợp đồng, người ghi nhận, người xác minh, thời điểm); bằng chứng; hai cột "Mức nền theo luật" và "Đề xuất AI" (khung AI); **khung soạn thông báo gửi khách** (`qt/notify-customer`: người nhận, nội dung soạn sẵn **sửa được**, ghi chú); thanh nút dưới phải: "Từ chối đề xuất", "Điều chỉnh", "Phê duyệt".
4. **Thành phần.** Nhãn **"Mức độ phương án sự cố"** gồm: **Mức độ nghiêm trọng** (Thấp / Trung bình / Cao / Rất cao), **Mức ưu tiên** (Khẩn nhất / Khẩn / Không khẩn / Không cần xử lý), hướng xử lý, có chặn khai thác. b: ngăn kéo "Điều chỉnh phương án" với hai nhóm chọn trên, hướng xử lý, lý do điều chỉnh (bắt buộc), nút dưới phải. c: chỉ có mức nền (AI không phản hồi trong thời hạn) — banner trung tính, không nêu chi tiết dịch vụ học máy. d: người ghi nhận không tự duyệt (nút tắt, hướng dẫn chuyển ROM khác). e: đã phê duyệt.
5. **Dữ liệu.** `GET /incidents/{id}`, `GET /incidents/{id}/proposal` (hai tầng: `baseline` là mức nền theo luật cho cột "Mức nền theo luật", `ai` cho cột "Đề xuất AI"; `ai` là `null` khi chức năng AI tắt hoặc không phản hồi thì chỉ vẽ cột mức nền), `POST /incidents/{id}/decision` (I04: approve / adjust / reject, các trường mức độ, lý do, nội dung thông báo khách). Từ chối đề xuất AI vẫn là I04 sang `PROCESSED`: ROM bắt buộc nhập lý do và tự xác định phương án (hướng xử lý, mức độ nghiêm trọng, mức ưu tiên), theo BR-S12.
6. **Tương tác.** Sửa nội dung thông báo trước khi phê duyệt; thông báo gửi khách khi quyết định được lưu.
7. **Trạng thái.** a đến e.
8. **Quy tắc.** Điều chỉnh bắt buộc lý do. Không hiện thông báo kỹ thuật về dịch vụ học máy (góp ý). Người ghi nhận không duyệt (BR-S14). Nút Phê duyệt bật tắt theo `allowedActions` của sự cố (có `decision`); khi `blockedActions` có `CONFLICT_OF_DUTY` thì tắt nút kèm lý do. Tên người ghi nhận, người xác minh lấy từ `reportedByName`, `verifiedByName`, không hiện mã người dùng.
9. **Responsive.** Ngăn kéo thành màn toàn khung.
10. **Figma.** QT-06a đến QT-06e; component `qt/notify-customer`.

#### QT-07 Giải quyết khiếu nại

1. **Mục đích.** ROM giải quyết khiếu nại của khách về kết quả sự cố. `[REPORT]` UC-20, I06.
2. **Truy cập.** QT-01, QT-12a.
3. **Bố cục.** Kết quả ban đầu; nội dung khiếu nại, ảnh; lựa chọn "Giữ nguyên" / "Điều chỉnh" (số tiền mới); nội dung thông báo khách (sửa được); nút dưới phải "Ghi nhận quyết định".
4–9. `POST /incidents/{id}/resolve`. b đã giải quyết. Ảnh khiếu nại xem bằng `GET /files/{id}` (URL ký sẵn, hết hạn sau 5 phút). "Điều chỉnh" chỉ được giảm số tiền khấu trừ (mã lỗi `AMOUNT_INCREASE_NOT_ALLOWED`) `[PROPOSED]`: báo cáo không quy định, chọn vì tăng mức phạt sau khi khách khiếu nại làm mất ý nghĩa của quyền khiếu nại; giao diện chặn nhập số lớn hơn mức hiện tại. Màn kết quả hiện người và thời điểm quyết định từ `disputes[].resolvedByName`, `resolvedAt`.
10. **Figma.** QT-07a, QT-07b.

#### QT-08 Quyết định bảo dưỡng

1. **Mục đích.** ROM quyết định cờ bảo dưỡng (do kiểm tra sẵn sàng, hoặc chạm ngưỡng L lệnh liên tiếp). `[REPORT]` UC-22, V15, M07/M08.
2. **Truy cập.** QT-01; QT-09a (b).
3. **Bố cục.** Lý do cờ, lịch sử lệnh của xe; a (cờ đến hạn): lịch dự báo nhu cầu và lịch sử bảo dưỡng, hai lựa chọn "Bảo dưỡng ngay" (mở lệnh, xe ngưng nhận đơn mới; `POST /maintenance-orders`, V11) và "Hẹn ngày" (sau lượt thuê kế tiếp, chọn ngày bảo dưỡng), nút "Lưu quyết định". b (chạm ngưỡng L): hai lựa chọn "Tiếp tục sửa" và "Thanh lý", quyết định lưu kèm lý do; nút dưới phải.
4–9. Nguồn cờ: mục Hộp thư `MAINTENANCE_FLAG` có `flagKind` `DUE` (a, đến hạn theo quãng đường kể từ lần bảo dưỡng trước: 3.000 km xe máy, 5.000 km ô tô `[PROPOSED]`, `entityType` Vehicle) hoặc `CONSECUTIVE` (b). "Bảo dưỡng ngay" gọi `POST /maintenance-orders`; "Hẹn ngày" gọi `POST /vehicles/{id}/maintenance-deferral` (`deferUntil` không quá 30 ngày, bắt buộc lý do), cờ ẩn đến ngày đó. Cờ đến hạn chưa quyết định làm điều kiện C5 không đạt. Lịch dự báo nhu cầu ở a lấy từ `GET /demand-forecasts?branchId&days=30` (mỗi ngày có `expectedOrders`, `level` NORMAL hoặc HIGH; chỉ tham khảo, nhãn AI): vẽ dải ngày, tô các ngày HIGH và gợi ý chọn ngày NORMAL gần nhất trong hạn 30 ngày; ROM vẫn chọn tự do. b: chạm ngưỡng L → banner warning, gợi ý thanh lý. Ở b, quyết định của API là `CONTINUE` (Tiếp tục sửa) hoặc `RETIRE` (Thanh lý, M08 và V15); hủy lệnh lập nhầm là M07 (V12).
10. **Figma.** QT-08a, QT-08b.

#### QT-09 Lệnh bảo dưỡng

1. **Mục đích.** Danh sách, lập, phân công, hủy lệnh bảo dưỡng. `[REPORT]` UC-22, UC-24, M01, V11, M07.
2. **Truy cập.** Đội xe › tab Lệnh bảo dưỡng.
3. **Bố cục.** Bảng: mã lệnh, xe, lý do, người được giao, trạng thái, ngày; nút "Lập lệnh định kỳ" (c).
4. **Thành phần.** b dialog hủy lệnh (lý do); c ngăn kéo lập lệnh (xe, loại, ngày, người thực hiện).
5. **Dữ liệu.** `GET/POST /maintenance-orders`, `POST .../assign`, `POST .../cancel`.
6–9. —
10. **Figma.** QT-09a đến QT-09c.

#### QT-10 Phương tiện

1. **Mục đích.** Hồ sơ đội xe: danh sách, chi tiết, thêm, đưa vào khai thác, ngưng, khôi phục, thanh lý. `[REPORT]` UC-25, V01, V14, V16.
2. **Truy cập.** Đội xe › tab Phương tiện.
3. **Bố cục.** a bảng: biển số, mẫu, chi nhánh, trạng thái, ODO, hạn đăng kiểm / bảo hiểm (nhắc trước N ngày bằng badge warning). b chi tiết: thông tin, giấy tờ, chỉ số, lịch, dòng thời gian, nút hành động. c ngăn kéo thêm xe. d xe ngưng khai thác (lý do, nút "Khôi phục", "Thanh lý").
4–5. `GET/POST /vehicles`, `GET /vehicles/{id}`, `/documents`, `/timeline`, `/schedule`, `POST /vehicles/{id}/activate|restore|retire`.
6–9. Thanh lý là không đảo ngược (dialog danger).
10. **Figma.** QT-10a đến QT-10d.

#### QT-11 Lịch phân bổ, bảo dưỡng

1. **Mục đích.** Xem lịch xe theo ngày (đơn, bảo dưỡng, khoảng đệm), dự báo nhu cầu; **tương tác trực tiếp**: bấm vào ô để điều chỉnh, thêm người vào ca. `[REPORT]` FR-17 (Should), UC-22.
2. **Truy cập.** Đội xe › tab Lịch.
3. **Bố cục.** Lưới thời gian: hàng là xe và hàng nhân sự theo ca (ca = chi nhánh, ngày, giờ bắt đầu, giờ kết thúc), cột là giờ / ngày; khối màu theo loại; dải dự báo nhu cầu trên đầu (nhãn AI).
4. **Thành phần.** b popover khi bấm khối: thông tin, đổi xe / đổi giờ / đổi người thực hiện, nút "Lưu". c popover "Thêm người vào ca": chọn nhân viên của chi nhánh, ca, nút "Thêm".
5. **Dữ liệu.** `GET /vehicles/schedule` (lịch toàn chi nhánh); `GET, POST /shifts` (tạo ca, xếp nhân viên vào ca theo cùng cách phân công xác minh sự cố, `[REPORT]` FR-31, UC-24); `GET /demand-forecasts`; `GET/POST /assignments`. Sửa đơn qua lệnh có tên (đổi xe `vehicle-swap`), không PATCH trực tiếp.
6. **Tương tác.** Bấm khối → popover; lưu → kiểm tra xung đột (409 SCHEDULE_CONFLICT → báo tại popover).
7. **Trạng thái.** a; b; c; xung đột.
8. **Quy tắc.** Không xếp trùng; tôn trọng khoảng đệm. Dự báo chỉ tham khảo.
9. **Responsive.** Điện thoại: xem theo một xe hoặc một ngày, cuộn ngang; popover thành bottom sheet.
10. **Figma.** QT-11a đến QT-11c.

#### QT-12 Danh sách sự cố (Quản trị)

1. **Mục đích.** Toàn bộ sự cố, lọc theo trạng thái, mức độ, chi nhánh. `[REPORT]` UC-20, UC-24.
2. **Truy cập.** Sự cố › tab Danh sách.
3. **Bố cục.** Bảng: mã, xe, khách, người trả xe, đơn / hợp đồng, mức độ nghiêm trọng, mức ưu tiên, hạn xác minh, trạng thái; hành động hàng: Phân công, Xét duyệt, Giải quyết khiếu nại. Sự cố quá hạn V chưa xác minh: cột hạn hiện "Quá hạn x phút" màu attention, kèm nút "Phân công xác minh"; ROM đồng thời nhận thông báo do Bộ định thời gửi (UC-29). `[FIGMA]` QT-12a dòng SC-092
4–9. `GET /incidents`. b rỗng.
10. **Figma.** QT-12a, QT-12b.

#### QT-13 Xử lý quá hạn ca

1. **Mục đích.** Chỉ định người tiếp nhận hoặc tự tiếp nhận khi ca sau không xác nhận trong T phút (ca đã `ESCALATED` qua H05). `[REPORT]` UC-23, H07.
2–9. Chọn nhân viên trong chi nhánh; `POST /shift-handovers/{id}/resolve` (H07). b đã chỉ định.
10. **Figma.** QT-13a, QT-13b.

#### QT-14 Đổi xe hoặc hủy đơn

1. **Mục đích.** ROM đổi xe khi xe đã phân không giao được, hoặc hủy đơn phía cơ sở. `[REPORT]` UC-12, V03, R05.
2. **Truy cập.** QT-03a, thông báo.
3. **Bố cục.** a danh sách xe cùng mẫu còn trống; b mẫu cùng loại (chênh giá hiển thị); c hủy đơn: lý do (bắt buộc), nguyên nhân hủy bắt buộc chọn, không chọn sẵn ("Do cơ sở": hoàn toàn bộ cọc, không xét mốc H; "Theo yêu cầu của khách": theo chính sách hủy), khối tiền cọc dự kiến tính lại theo nguyên nhân, kèm khung soạn thông báo khách theo nguyên nhân.
4–9. `POST /rental-orders/{id}/vehicle-swap`; `GET .../cancellation-quote?cause=`; `POST .../cancel { cause, reason }` (`docs/backend/09` D-37; báo cáo BR-P02, UC-07 luồng 1a).
10. **Figma.** QT-14a đến QT-14c.

#### QT-15 Chi tiết đơn thuê (Quản trị)

Tương tự TN-04 ở chế độ chỉ đọc, thêm dòng thời gian và tiền. `[REPORT]` UC-30. Dữ liệu `GET /rental-orders/{id}`, `/timeline`, `GET /refunds?rentalOrderId=`. `[FIGMA]` QT-15. Khối "Hoàn tiền" liệt kê khoản hoàn của đơn; khi có khoản cổng thanh toán từ chối thì hiện banner attention và nút "Ghi nhận đã chuyển khoản" mở `dialog` danger có ô bắt buộc "Mã chứng từ chuyển khoản", gửi `POST /refunds/{id}/complete` với `{ method: BANK_TRANSFER, reference }`. ROM nhận thông báo dẫn tới trang này khi cổng từ chối hoàn tiền (FR-25). `[PROPOSED]` chưa có khung Figma.

#### QT-16 Vi phạm giao thông

1. **Mục đích.** Đối chiếu thông báo phạt nguội với đơn thuê, xác định khách chịu trách nhiệm, thông báo và khấu trừ cọc giữ dự phòng. `[REPORT]` UC-21, FR-22.
2. **Truy cập.** Sự cố › tab Vi phạm giao thông.
3. **Bố cục.** Ô nhập biển số và thời điểm vi phạm; kết quả đối chiếu (đơn, khách); khung soạn thông báo khách; nút "Xác nhận và thông báo".
4. **Thành phần.** b ngoài thời gian thuê (cơ sở chịu); c đã thông báo; d biển số không khớp.
5. **Dữ liệu.** `POST /traffic-violations/reconciliations`, `POST /traffic-violations/{id}/confirm`.
   Xác nhận chỉ tạo sự cố ở trạng thái mới lập (I01, người ghi nhận là Hệ thống) và báo khách; sự cố đi tiếp qua xác minh của NVVH và quyết định của ROM (UC-16, UC-20). Khoản khấu trừ chỉ xảy ra khi sự cố đã xử lý, nên màn kết quả không hiển thị "đã khấu trừ".
6–9. —
10. **Figma.** QT-16a đến QT-16d.

#### QT-17 Phân công công việc

1. **Mục đích.** Giao sự cố, lệnh bảo dưỡng cho NVVH. `[REPORT]` UC-24.
2–9. Chọn người (lọc theo chi nhánh và ca), hạn; `POST /assignments` hoặc `/maintenance-orders/{id}/assign`. b từ chối (người không thuộc chi nhánh / không trong ca); c đã phân công.
10. **Figma.** QT-17a đến QT-17c.

#### QT-18 Báo cáo vận hành

1. **Mục đích.** Chỉ số vận hành theo kỳ. `[REPORT]` UC-26, FR-20.
2. **Truy cập.** Báo cáo › tab Vận hành. Giám đốc xem chỉ đọc (Mục 4.1).
3. **Bố cục.** Bộ chọn kỳ (Hôm nay, 7 ngày, Tháng) và chi nhánh; hàng thẻ chỉ số (`kpi-card`), mỗi thẻ có **so sánh với kỳ trước / hôm qua** (mũi tên và màu theo chiều có lợi hay bất lợi); biểu đồ xu hướng; bảng theo chi nhánh.
   **Quy tắc tô sáng** `[REPORT]` bảng nguyên tắc giao diện: thẻ được viền màu (good nếu có lợi, attention nếu bất lợi) khi thay đổi từ 10% trở lên, hoặc từ 5 điểm phần trăm với chỉ số dạng tỷ lệ; biểu đồ đánh dấu ngày cao nhất, thấp nhất và ngày lệch quá 25% so với trung bình kỳ. Với dữ liệu mẫu tháng 10/2026, chỉ thẻ Sự cố (giảm 12,5%) được viền; đỉnh 26/10 (cao hơn ngày thường khoảng 30%) được đánh dấu. `[FIGMA]` QT-18a, GD-05a
4. **Thành phần.** Thẻ: doanh thu (**k VNĐ / tr VNĐ**), tỷ lệ sử dụng xe, số đơn, thời gian quay vòng, sự cố, đơn quá hạn. (Góp ý "rút gọn k VNĐ, so sánh, biểu đồ, highlight".)
5. **Dữ liệu.** `GET /reports/operations?from&to&branchId&compareTo=previous` (tham số `compareTo` trả số liệu kỳ trước).
6–9. b không có dữ liệu.
10. **Figma.** QT-18a, QT-18b.

#### QT-19 Đánh giá dịch vụ (báo cáo)

`GET /reports/service-reviews`; điểm trung bình, phân bố sao, nhận xét gần đây, so sánh kỳ trước. `[REPORT]` FR-21. `[FIGMA]` QT-19.

#### QT-20 Mẫu xe

1. **Mục đích.** Quản lý mẫu xe (khách đặt theo mẫu). `[REPORT]` UC-25.
2–9. Bảng mẫu; ngăn kéo tạo (c), sửa (b): tên, loại, số chỗ, nhiên liệu, ảnh, mô tả. `GET/POST/PATCH /vehicle-models`.
10. **Figma.** QT-20a đến QT-20c.

#### QT-21 Bảng giá, mức cọc

1. **Mục đích.** Đặt giá và mức cọc theo mẫu xe với ngày hiệu lực. `[REPORT]` UC-25.
2–9. Bảng giá hiện hành; b ngăn kéo đặt giá mới (giá/ngày, cọc, hiệu lực từ); c lịch sử giá; d ngày hiệu lực ở quá khứ bị từ chối. `GET/POST /price-lists`. Đơn đã tạo giữ giá cũ.
10. **Figma.** QT-21a đến QT-21d.

#### QT-22 Công nợ quá hạn giữ cọc

1. **Mục đích.** ROM quyết định với khoản khách còn nợ sau thời hạn giữ cọc dự phòng: tiếp tục thu hoặc xóa nợ. `[REPORT]` D15.
2–9. Thông tin khoản nợ, lịch sử nhắc (`reminders[]` của `GET /deposits/{id}`); nút dưới phải "Tiếp tục thu" (`POST /deposits/{id}/reminders`: ghi một lần nhắc, báo khách, mục ẩn khỏi Hộp thư 7 ngày `[PROPOSED]`), "Xác nhận xóa nợ" (danger, lý do). `POST /deposits/{id}/write-off` (D15); kết quả hiện người và thời điểm từ `writtenOff`. Kết quả ở QT-22b. Chỉ thực hiện sau khi hết thời gian giữ cọc dự phòng (BR-S39).
10. **Figma.** QT-22a.

#### QT-23 Biên bản nhận lại bị phản đối

1. **Mục đích.** ROM xác nhận biên bản nhận lại khi khách phản đối (K07). `[REPORT]` UC-13, UC-14.
2–9. So sánh biên bản, lý do phản đối, ảnh; lựa chọn "Xác nhận có phản đối" hoặc "Yêu cầu lập lại" (K03 request-revision); nút dưới phải "Ra quyết định". `POST /inspections/{id}/confirm-with-objection`, `/request-revision` (phản hồi có `decision.decidedByName`, `decidedAt`). Ảnh xem bằng `GET /files/{id}`. Kết quả ở QT-23b. Biên bản chỉ có giá trị căn cứ khi khách hoặc ROM đã xác nhận (BR-S34).
10. **Figma.** QT-23a.

### 7.5. Phân hệ Quản trị chính sách (Giám đốc)

#### GD-01 Tham số chính sách

1. **Mục đích.** Giám đốc xem và thay đổi tham số chính sách trong miền cho phép. `[REPORT]` UC-28, FR-19, BR-P10.
2. **Truy cập.** Trang đầu của Giám đốc; tab 1.
3. **Bố cục.** Đầu trang: tiêu đề, nút "Lịch sử thay đổi", "Lưu thay đổi". Bảng nhóm theo chủ đề (Đặt và hủy, Trả xe, Sự cố, Cọc, Ca, Bảo dưỡng): tên, ký hiệu, giá trị hiện tại (ô sửa), đơn vị, miền, ngày hiệu lực.
4. **Thành phần.** b: ô ngoài miền hoặc vi phạm ràng buộc chéo (G ≤ khoảng đệm, M < X, K ≤ thời gian giữ cọc) viền attention + thông báo; nút Lưu tắt. c: banner good "Đã lưu, áp dụng cho đơn tạo sau thời điểm hiệu lực".
5. **Dữ liệu.** `GET /policy-parameters`, `PUT /policy-parameters/{key}` (If-Match), thân yêu cầu `{ value, effectiveFrom }`; không có trường lý do, thay đổi được truy vết bằng người, thời điểm, giá trị trước và sau, ngày hiệu lực `[FIGMA]` GD-01a, GD-04; mock kiểm tra `effectiveFrom`. Lịch sử xem ở GD-04.
6. **Tương tác.** Sửa nhiều ô rồi lưu một lần; rời trang khi chưa lưu → dialog cảnh báo `[PROPOSED]`.
7. **Trạng thái.** a, b, c; xung đột phiên bản.
8. **Quy tắc.** Chỉ Giám đốc ghi; ROM và IT Admin chỉ xem. Ghi audit.
9. **Responsive.** Bảng thành thẻ từng tham số.
10. **Figma.** GD-01a đến GD-01c.

#### GD-02 Tham số chức năng AI

1. **Mục đích.** Ngưỡng rủi ro θ, thời gian chờ RP-01, RP-02, bật / tắt gợi ý. `[REPORT]` UC-28.
2–9. Như GD-01; giới hạn miền theo bảng 1.5. Không hiển thị thông tin kỹ thuật mô hình ngoài phạm vi tham số.
10. **Figma.** GD-02.

#### GD-03 Văn bản điều khoản

1. **Mục đích.** Quản lý phiên bản điều khoản thuê và chính sách dữ liệu: soạn, phát hành với ngày hiệu lực. `[REPORT]` UC-31.
2. **Truy cập.** Tab 3.
3. **Bố cục.** a danh sách phiên bản (số phiên bản, loại, hiệu lực, trạng thái Nháp / Hiện hành / Cũ); nút "Soạn phiên bản mới". b ngăn kéo soạn: loại, nội dung, ngày hiệu lực, "Lưu nháp", "Phát hành".
4–9. `GET/POST /terms-versions`, `GET/PUT /terms-versions/{id}` (chỉ sửa bản Nháp, `If-Match`), `POST /terms-versions/{id}/publish` (`If-Match`). Trạng thái: Nháp, Chờ hiệu lực (đã phát hành, ngày hiệu lực ở tương lai), Hiện hành, Cũ. Danh sách không kèm nội dung; mở một bản mới có `content`. c đã phát hành: phản hồi có `effect` (`IMMEDIATE` hoặc `SCHEDULED`) và `customersToReaccept`; khi hiệu lực ngay, khách sẽ được yêu cầu đồng ý lại (KH-02d). d ngày hiệu lực ở quá khứ bị từ chối ở cả lúc soạn lẫn lúc phát hành (400, `MUST_NOT_BE_PAST`). Phát hành không đảo ngược (dialog).
10. **Figma.** GD-03a đến GD-03d.

#### GD-04 Lịch sử thay đổi chính sách

1. **Mục đích.** Giám đốc xem lại các thay đổi tham số chính sách, tham số AI và văn bản điều khoản: ai đổi, khi nào, giá trị trước và sau. `[REPORT]` UC-28, UC-31, NFR-04.
2. **Truy cập.** Nút "Lịch sử thay đổi" ở GD-01, GD-02, GD-03. Nút "Quay lại chính sách" về GD-01a.
3. **Bố cục.** Bộ lọc khoảng thời gian và ghi chú phạm vi; một thẻ danh sách, mỗi dòng: ký hiệu tham số (hoặc "—" với văn bản), tên, giá trị trước → sau, đơn vị, người thay đổi, thời điểm.
4. **Thành phần.** `Field` chọn khoảng thời gian; danh sách dòng chỉ đọc (không có ô nhập).
5. **Dữ liệu.** `GET /audit-events` lọc theo đối tượng tham số chính sách và văn bản điều khoản; Giám đốc chỉ xem được các sự kiện này. `[API]`
6. **Tương tác.** Đổi khoảng thời gian tải lại danh sách; phân trang.
7. **Trạng thái.** Có dữ liệu; rỗng ("Chưa có thay đổi trong khoảng này").
8. **Quy tắc.** Chỉ đọc. Nhật ký toàn hệ thống (HT-10) thuộc IT Admin.
9. **Responsive.** Điện thoại: mỗi thay đổi là một thẻ xếp dọc.
10. **Figma.** GD-04 (Quản trị chính sách · Máy tính / Điện thoại).

#### GD-05 Báo cáo (chỉ xem)

1. **Mục đích.** Giám đốc xem báo cáo vận hành và đánh giá dịch vụ của toàn bộ chi nhánh. `[REPORT]` UC-26.
2. **Truy cập.** Thanh bên mục Báo cáo. Tab Vận hành (GD-05a), Đánh giá dịch vụ (GD-05b).
3–7. Cùng nội dung, dữ liệu và trạng thái với QT-18a, QT-18b, QT-19 (`GET /reports/operations`, `GET /reports/service-reviews`).
8. **Quy tắc.** Không có liên kết sang màn thao tác của ROM (ví dụ từ đánh giá sang chi tiết đơn).
9. **Responsive.** Như QT-18.
10. **Figma.** GD-05a, GD-05b.

### 7.6. Phân hệ Quản trị hệ thống (IT Admin)

#### HT-01 Tài khoản

1. **Mục đích.** Danh sách tài khoản nội bộ và khách hàng. `[REPORT]` UC-27, FR-18.
2. **Truy cập.** Trang đầu IT Admin; tab Nội bộ / Khách hàng.
3. **Bố cục.** a bảng nội bộ: **mã nhân viên**, họ tên, email, vai trò, chi nhánh, trạng thái, đăng nhập gần nhất; tìm kiếm; nút "Tạo tài khoản". b bảng khách hàng: tên, điện thoại, email, trạng thái, ngày tạo; hành động Khóa, Hỗ trợ.
4. **Thành phần.** c ngăn kéo tạo: mã nhân viên, họ tên, email, điện thoại, vai trò, chi nhánh.
5. **Dữ liệu.** `GET/POST /accounts`, `GET /customer-accounts`. Mỗi dòng có `createdAt`, `lastLoginAt` (null nếu chưa đăng nhập), `version`, `etag`.
6–9. Mã nhân viên do hệ thống cấp, dạng `NV-` và 4 chữ số (NV-0001) `[FIGMA]`, duy nhất, không sửa sau khi tạo. `POST /accounts` không nhận `staffCode` (có gửi thì bỏ qua); máy chủ cấp mã kế tiếp và trả trong phản hồi. Ngăn kéo tạo không có ô nhập mã, hiện mã sau khi tạo xong.
10. **Figma.** HT-01a đến HT-01c.

#### HT-02 Gán vai trò, chi nhánh

1. **Mục đích.** Gán vai trò và chi nhánh cho tài khoản nội bộ. `[REPORT]` UC-27, BR-S38.
2–9. Ngăn kéo: nhóm chọn vai trò (NVVH, ROM, Giám đốc, IT Admin), chi nhánh (nhiều). b: tổ hợp không hợp lệ (IT Admin + vai trò khác) → banner attention, thay đổi không áp dụng. c: đã lưu. `POST /accounts/{id}/role-assignments`.
10. **Figma.** HT-02a đến HT-02c.

#### HT-03 Khóa, mở khóa, hỗ trợ truy cập

Hộp thoại khóa (lý do, danger) → c; hỗ trợ truy cập (gửi liên kết đặt lại mật khẩu). `POST /accounts/{id}/lock|unlock`; hỗ trợ truy cập dùng `POST /accounts/{id}/password-reset` (IT Admin; áp dụng cho cả tài khoản khách và nội bộ), `[PROPOSED]`: khác `POST /auth/password-reset` luôn trả 202 để không lộ tài khoản, endpoint này do người đã xác thực gọi nên báo rõ kết quả: 202 kèm `sentTo` (email che một phần) và `expiresInMinutes`; 422 `NO_EMAIL` khi tài khoản không có email; 422 `ACCOUNT_LOCKED` khi tài khoản đang khóa. Giao diện tắt nút Hỗ trợ khi không có email. Khóa tài khoản và đổi vai trò thu hồi mọi phiên của người đó; phản hồi có `sessionsRevoked` (số phiên), giao diện ghi chú "người dùng cần đăng nhập lại" ở thông báo thành công. `[REPORT]` UC-02 luồng 3c, UC-27. `[FIGMA]` HT-03a đến HT-03c.

#### HT-04 Chi nhánh

1. **Mục đích.** Danh sách và thông tin chi nhánh, **kèm ROM phụ trách (tên, mã nhân viên, điện thoại)**. `[REPORT]` FR-18, UC-27.
2–9. Bảng: mã, tên, địa chỉ, giờ mở cửa, ROM phụ trách, số xe, trạng thái; b ngăn kéo thêm / sửa. `GET/POST /branches`, `GET/PATCH /branches/{id}`. Với tài khoản nội bộ, mỗi chi nhánh có `managers[]` (`id`, `staffCode`, `fullName`, `phone`: các ROM được gán chi nhánh, có thể nhiều người) và `vehicleCount` (xe chưa thanh lý); công khai và khách không thấy hai trường này. Mỗi chi nhánh có `etag`; `GET /branches/{id}` trả cả header `ETag`. `[PROPOSED]`
10. **Figma.** HT-04a, HT-04b.

#### HT-07, HT-08, HT-09 Dịch vụ bên ngoài

Cấu hình kết nối VNPay (mã merchant, khóa bí mật che, URL IPN, môi trường), dịch vụ email, nhà cung cấp LLM; nút "Kiểm tra kết nối" (HT-07b hiển thị kết quả). `GET/PUT /integrations/{provider}`, `POST /integrations/{provider}/test`. Khóa bí mật không bao giờ hiển thị lại sau khi lưu `[PROPOSED]`. `[REPORT]` UC-27. `[FIGMA]` HT-07a, HT-07b, HT-08, HT-09.

#### HT-10 Nhật ký thay đổi

Bảng audit: thời điểm, người thực hiện, vai trò, đối tượng, hành động, giá trị trước / sau; lọc theo người, loại, khoảng ngày. `GET /audit-events?actorId=&entityType=&from=&to=&page=&pageSize=` (`entityType` nhận nhiều giá trị phân cách bằng dấu phẩy; `from`, `to` là ngày `YYYY-MM-DD` theo giờ Việt Nam; sai định dạng trả 400). Mỗi dòng có `actorName`, `actorRole`. Có `page` hoặc `pageSize` thì trả `{ items, meta }` mới nhất trước, tối đa 100 dòng mỗi trang; không gửi thì vẫn trả mảng như trước (GD-04 đang dùng). `[PROPOSED]` Chỉ đọc. `[REPORT]` NFR, FR-29. `[FIGMA]` HT-10.


---

