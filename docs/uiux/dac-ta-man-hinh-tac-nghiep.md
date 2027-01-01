# Đặc tả màn: Đăng nhập nội bộ và Phân hệ Tác nghiệp

> Một phần của Mục 7 trong CLAUDE.md. Quy ước chung cho mọi màn (7.0) ở `docs/uiux/dac-ta-man-hinh.md`; nhãn nguồn giống CLAUDE.md Mục 0.

### 7.2. Đăng nhập nội bộ

#### NB-00 Đăng nhập nội bộ

1. **Mục đích.** Xác thực nhân viên và chọn phân hệ. `[REPORT]` UC-02.
2. **Truy cập.** URL nội bộ riêng. Đi tới trang đầu của vai trò (Mục 4.2).
3. **Bố cục.** Thẻ đăng nhập căn giữa; logo, "VehicleOps · Nội bộ".
4. **Thành phần.** `input` Tên đăng nhập hoặc email, Mật khẩu; nút "Đăng nhập". NB-00c: hai nút lớn chọn phân hệ.
5. **Dữ liệu.** `POST /auth/login` (`aud=internal`); `GET /me` trả vai trò và chi nhánh.
6. **Tương tác.** Một vai trò → chuyển thẳng. Nhiều vai trò → c.
7. **Trạng thái.** a; b bị khóa; c chọn phân hệ; d chưa được gán vai trò hoặc chi nhánh.
8. **Quy tắc.** NVVH, ROM phải có ít nhất một chi nhánh; không cấp phiên khi chưa đủ. Không có tự đăng ký nội bộ; quên mật khẩu do IT Admin hỗ trợ (HT-03b). Mật khẩu tài khoản nội bộ tối thiểu 15 ký tự (một yếu tố xác thực, theo NIST); quy tắc sai liên tiếp như KH-02. `[REPORT]`
9. **Responsive.** Như nhau.
10. **Figma.** NB-00a đến NB-00d trên page Tác nghiệp, Quản trị, Quản trị hệ thống.

### 7.3. Phân hệ Tác nghiệp

Quy ước riêng: mọi màn có header hiển thị chi nhánh và `sync-badge`. Mọi lệnh ghi gửi `Idempotency-Key` và được xếp hàng khi ngoại tuyến (Mục 11.4). `[REPORT]` NFR-05; `[API]`.

#### TN-00 Ca của tôi

1. **Mục đích.** Trang đầu của NVVH: ca hiện tại, việc cần tiếp nhận ở đầu ca, các mục đang mở và lối vào bàn giao ca. `[REPORT]` UC-18, FR-14.
2. **Truy cập.** Sau NB-00; tab 3.
3. **Bố cục.** Thẻ ca (giờ, chi nhánh, người ca trước, trạng thái bàn giao); danh sách "Đang mở trong ca" (đơn, xe đang kiểm, sự cố, lệnh bảo dưỡng); nút "Bàn giao ca" (dưới phải).
4. **Thành phần.** a: `banner tone=waiting` "Ca trước đã bàn giao, cần tiếp nhận trong T phút" + nút "Tiếp nhận ca". b: danh sách mục. c: **mỗi dòng mở rộng tại chỗ** hiện chi tiết (xe, khách, thời gian, việc tiếp theo, liên kết mở màn chi tiết), có nút "Thu gọn"; chỉ một dòng mở cùng lúc `[PROPOSED]`. (Góp ý "Ca của tôi mở rộng / thu gọn".)
5. **Dữ liệu.** `GET /shift-handovers` (`scope=current` trả bàn giao của ca hiện tại `[REPORT]` phụ lục API); `GET /assignments` (việc của mình); mục đang mở lấy từ `GET /work-queue`.
6. **Tương tác.** Bấm dòng → mở rộng; bấm lại hoặc "Thu gọn" → đóng.
7. **Trạng thái.** a đầu ca chưa tiếp nhận; b trong ca; c mở rộng; rỗng. Trên điện thoại, header có biểu tượng Đăng xuất (thuộc tính `Đăng xuất` của `tn/header`).
8. **Quy tắc.** Không tự tiếp nhận ca mình gửi. Quá T phút chưa tiếp nhận → ROM được báo (QT-13).
9. **Responsive.** Máy tính: danh sách rộng 720.
10. **Figma.** TN-00a, TN-00b, TN-00c.

#### TN-01 Việc hôm nay

1. **Mục đích.** Danh sách việc trong ngày của chi nhánh, nhóm theo loại, để NVVH chọn việc tiếp theo. `[REPORT]` FR-31.
2. **Truy cập.** Tab 1.
3. **Bố cục.** Nhóm có tiêu đề và số đếm: Giao xe, Nhận lại, Quá hạn, Kiểm tra sẵn sàng, Sự cố cần xác minh, Lệnh bảo dưỡng. Mỗi mục là một dòng thẻ.
4. **Thành phần.** Thẻ việc: giờ, mã đơn hoặc mã sự cố, biển số, tên khách, `badge` trạng thái. Với mục **"Mới lập"** (sự cố, lệnh bảo dưỡng vừa tạo): hiện **thời điểm lập, nội dung vấn đề (một dòng), người lập**. (Góp ý "Mới lập ghi rõ thời gian, issue, người phát hành".) Với sự cố cần xác minh: hiện **hạn xác minh** (V giờ kể từ khi ghi nhận) và `badge tone=attention` khi còn dưới 1 giờ `[PROPOSED]` ngưỡng.
5. **Dữ liệu.** `GET /work-queue` (NVVH, chi nhánh được gán): giao xe, nhận lại, quá hạn, kiểm tra sẵn sàng, sự cố cần xác minh kèm hạn V, lệnh bảo dưỡng. `[API]`
6. **Tương tác.** Bấm thẻ → màn đích (TN-04, TN-14, TN-17, TN-18).
7. **Trạng thái.** Có việc; nhóm rỗng ẩn đi; toàn bộ rỗng; ngoại tuyến (dữ liệu cache, banner).
8. **Quy tắc.** Chỉ chi nhánh được gán.
9. **Responsive.** Điện thoại: danh sách dọc, nhóm có thể thu gọn.
10. **Figma.** TN-01.

#### TN-02 Tạo đơn hộ

1. **Mục đích.** NVVH tạo đơn cho khách tại quầy hoặc qua điện thoại. `[REPORT]` UC-10, FR-05.
2. **Truy cập.** Tab 2.
3. **Bố cục.** `stepper` 3 bước: Khách hàng → Xe và thời gian → Xác nhận; nút tiếp ở dưới phải.
4. **Thành phần.** Bước 1: ô tìm khách (số điện thoại), kết quả, nút "Tạo hồ sơ khách" (f). Hiển thị **tỷ lệ rủi ro RP-02** của khách cho NVVH (g: khách mới, chưa đủ dữ liệu). Bước 2: chi nhánh (cố định), loại / mẫu xe, nhận, trả; danh sách xe khả dụng. Bước 3: tóm tắt, báo giá, cọc.
5. **Dữ liệu.** `GET /customer-accounts?phone=`, `POST /customer-accounts`, `GET /availability`, `POST /rental-orders/quote`, `POST /rental-orders` (Idempotency-Key, 202).
6. **Tương tác.** Quay lại bước trước giữ dữ liệu.
7. **Trạng thái.** a, b, c; d xe vừa bị giữ (quay lại b); e không có xe phù hợp; f tạo hồ sơ khách; g khách mới.
8. **Quy tắc.** Đơn hộ vượt θ cũng chuyển chờ duyệt. Khách không thấy rủi ro; NVVH thấy dưới dạng nhãn AI.
9. **Responsive.** Một cột, `bottom-bar`.
10. **Figma.** TN-02a đến TN-02g.

#### TN-03 Khách xác nhận biên bản

1. **Mục đích.** Khách xem và xác nhận biên bản kiểm tra ngay trên thiết bị của NVVH. `[REPORT]` UC-12, UC-13, UC-14, FR-13, K03/K04.
2. **Truy cập.** Sau khi NVVH hoàn tất biên bản (TN-12).
3. **Bố cục.** Chế độ "trao máy cho khách": chữ lớn, sáu nhóm thông tin với ảnh; banner hướng dẫn; hai nút "Không đồng ý" (secondary) và "Đồng ý và xác nhận" (primary) dưới phải.
4. **Thành phần.** Nhóm biên bản thu gọn có ảnh; với nhận lại (b): bảng so sánh với biên bản bàn giao (giá trị trước / sau, khác biệt tô màu warning); khung chữ ký `signature-pad` ("Chữ ký của khách", nút "Ký lại") đặt trên ô "Tôi đã xem toàn bộ biên bản và ảnh"; nút "Đồng ý, chốt biên bản" chỉ bật khi đã ký và đã đánh dấu; d, f: ô lý do bắt buộc. `[FIGMA]` TN-03a, TN-03b
5. **Dữ liệu.** `GET /inspections/{id}`, `GET /inspections/{id}/diff` (b), `POST /uploads` (ảnh chữ ký), `POST /inspections/{id}/confirm` (K04, body `customerAcknowledged`, `customerSignatureFileId`), `POST /inspections/{id}/dispute` (K03). Cần kết nối mạng.
6. **Tương tác.** Đồng ý → c (bàn giao xong; đơn `IN_PROGRESS`) hoặc sang TN-13 (nhận lại). Không đồng ý → d/f → "Chỉnh lại biên bản" về TN-12 hoặc "Báo quản lý" → e/g.
7. **Trạng thái.** a, b, c, d, e, f, g như danh mục.
8. **Quy tắc.** Biên bản đã xác nhận không sửa được, chỉ hủy và lập lại (K06) khi lập nhầm. Phản đối ở nhận lại → ROM xác nhận có phản đối (K07, QT-23). Chữ ký vẽ trên màn hình là chữ ký điện tử theo Luật Giao dịch điện tử 2023; ký số VNeID chưa dùng (Mục 19.1, C-15). `[REPORT]` Bảng đặc tả `POST /inspections/{id}/confirm`
9. **Responsive.** Trên máy tính căn giữa 720; điện thoại toàn màn.
10. **Figma.** TN-03a đến TN-03g.

#### TN-04 Chi tiết đơn thuê (Tác nghiệp)

1. **Mục đích.** Thông tin đơn và lối vào các thao tác giao, nhận, gia hạn. `[REPORT]` UC-12, UC-13, UC-30.
2. **Truy cập.** TN-01, TN-00c.
3. **Bố cục.** Đầu trang: mã đơn, `badge`, khách (tên, điện thoại, rủi ro RP-02), xe (biển số), thời gian; khối tiền và cọc; liên kết "Dòng thời gian"; thanh nút dưới phải theo trạng thái.
4. **Thành phần.** a đã xác nhận: "Bắt đầu giao xe" → TN-19a. b quá hạn: banner attention "Trễ x giờ" (so với G, M, X), nút "Nhận lại xe", "Gia hạn hộ", "Gọi khách" `[PROPOSED]`. c đang thuê: "Nhận lại xe", "Gia hạn hộ". d vừa được cập nhật (412). e khách không đến (`NO_SHOW` sau W phút; chỉ đọc).
5. **Dữ liệu.** `GET /rental-orders/{id}`, `GET /rental-orders/{id}/handover-readiness`, `GET /refunds?rentalOrderId=` (khối Hoàn tiền), `POST /refunds/{id}/complete` với `{ method: CASH }` và `Idempotency-Key`.
6. **Tương tác.** Theo trạng thái. Khối "Hoàn tiền" chỉ hiện khi đơn có khoản hoàn: mỗi khoản có lý do, số tiền, kênh (tiền mặt tại quầy hoặc qua cổng thanh toán) và `badge` (Đang hoàn, Đã hoàn, Hoàn không thành công). Khoản tiền mặt đang chờ có nút "Chi tiền hoàn" mở `dialog` danger; xác nhận thì ghi khoản chi vào Cash Float của ca, banner good "Đã ghi nhận chi hoàn". Mất mạng thì nút tắt, nhãn "(cần mạng)".
7. **Trạng thái.** a đến e.
8. **Quy tắc.** Nút giao xe bật theo `allowedActions` và kết quả `handover-readiness` do máy chủ trả; giao diện không tự tính khung giờ. Mốc giao sớm do máy chủ áp dụng (khoảng đệm G, BR-S02) `[PROPOSED]`.
9. **Responsive.** `bottom-bar`.
10. **Figma.** TN-04a đến TN-04e.

#### TN-05 Gia hạn đơn hộ

Giống KH-12 về dữ liệu, trạng thái và quy tắc (`POST /rental-orders/{id}/extend`), khác ở chỗ do NVVH thực hiện thay khách và nằm trong khung Tác nghiệp. `[REPORT]` UC-11. Trạng thái a đến f tương ứng KH-12a đến f. `[FIGMA]` TN-05a đến TN-05f.

#### TN-06 Giao xe: giấy tờ

1. **Mục đích.** Kiểm tra giấy tờ của khách (CCCD, GPLX đúng hạng) và chụp ảnh lưu trước khi lập biên bản. `[REPORT]` UC-12, BR-S, thời hạn lưu ảnh giấy tờ.
2. **Truy cập.** TN-19a.
3. **Bố cục.** Danh sách kiểm (CCCD khớp, GPLX còn hạn, đúng hạng xe); ảnh giấy tờ; nút "Tiếp: lập biên bản".
4. **Thành phần.** Hộp kiểm; `photo-add`; b: banner attention "Giấy tờ không đạt" với lựa chọn "Chụp lại" hoặc "Hủy đơn" (R05 do NVVH, có dialog).
5. **Dữ liệu.** `POST /uploads`, `POST /customer-accounts/{id}/identity-documents` (ảnh CCCD, GPLX; xóa khi hết thời hạn lưu). Nhập thêm số CCCD, số GPLX, hạng GPLX, và ngày sinh khi hồ sơ chưa có; nhân viên chỉ tích "khớp người", đủ tuổi (16 với xe gắn máy, 18 với hạng A1, A, B) và đúng hạng do máy chủ kiểm (D-40).
6. **Tương tác.** —
7. **Trạng thái.** a; b không đạt.
8. **Quy tắc.** Giấy tờ luôn được xác minh trực tiếp tại quầy kể cả đơn đặt trực tuyến (BR-S28). GPLX phải phù hợp loại xe. Ảnh giấy tờ lưu theo thời hạn cấu hình.
9. **Responsive.** `bottom-bar`.
10. **Figma.** TN-06a, TN-06b.

#### TN-07 Thu tiền tại quầy

1. **Mục đích.** Ghi nhận khoản thu tiền mặt hoặc chuyển khoản tại quầy (cọc, tiền thuê trước khi giao xe theo D-42, công nợ sau quyết toán). `[REPORT]` FR-07, D02, D12/D14.
2. **Truy cập.** TN-19b/c (cọc, tiền thuê; dùng cùng bố cục a, b, c với tiêu đề "Thu tiền thuê"), TN-08d (công nợ).
3. **Bố cục.** Số tiền phải thu (đọc từ đơn), phương thức, số tiền nhận, ghi chú; nút "Ghi nhận khoản thu".
4. **Thành phần.** `seg2` Tiền mặt / Chuyển khoản; `input` số tiền; b: banner "Khoản này đã được ghi trước đó" (idempotent).
5. **Dữ liệu.** `POST /payments/cash` (Idempotency-Key).
6. **Tương tác.** —
7. **Trạng thái.** a, b, c (cọc); d, e (công nợ).
8. **Quy tắc.** Cọc và tiền thuê (a, b, c): số tiền nhận phải bằng số phải thu, lệch thì chặn nút. Công nợ (d, e): cho nhận một phần, số còn lại hiển thị ngay sau khi ghi nhận `[REPORT]` Deposit FSM D12.
9. **Responsive.** `bottom-bar`.
10. **Figma.** TN-07a đến TN-07e.

#### TN-08 Nhận lại xe, quyết toán cọc

1. **Mục đích.** Bắt đầu nhận lại xe, rồi quyết toán cọc sau đối chiếu. `[REPORT]` UC-13, R10/R11, D-chuyển.
2. **Truy cập.** TN-04b/c; sau TN-13.
3. **Bố cục.** a: thông tin đơn, giờ trả thực tế, trễ (so với G, M), ô không bắt buộc "Người trả xe (nếu khác khách)", nút "Lập biên bản nhận lại". b: bảng quyết toán: cọc đang giữ, tiền thuê thêm, phụ phí trễ, khấu trừ hư hỏng, giữ cọc dự phòng (30%, 15 ngày), số hoàn / số khách còn thiếu.
4. **Thành phần.** Bảng số liệu; `banner tone=info` giải thích phần giữ dự phòng; nút "Xác nhận quyết toán".
5. **Dữ liệu.** `POST /rental-orders/{id}/return`; `GET /rental-orders/{id}/deposit` (bảng quyết toán); khối "Hoàn tiền" như TN-04 dưới bảng quyết toán. Quyết toán do Hệ thống tự thực hiện khi biên bản nhận lại và kết quả đối chiếu hoàn tất (R12, D05 đến D07), nên không có lệnh xác nhận quyết toán; nút ở TN-08b chỉ chuyển sang bước tiếp theo sau khi NVVH đã giải thích bảng quyết toán cho khách. `[REPORT]`
6. **Tương tác.** —
7. **Trạng thái.** a; b; c đã quyết toán, chờ hoàn tiền (đơn `OPERATIONALLY_CLOSED`, xe sang kiểm tra sẵn sàng); d khách còn thiếu tiền → TN-07d.
8. **Quy tắc.** Trễ ≤ G không tính phí; quá M giờ tính thêm ngày. Giữ cọc dự phòng cho vi phạm giao thông có thể phát hiện sau.
9. **Responsive.** Bảng thành danh sách cặp nhãn–giá trị.
10. **Figma.** TN-08a đến TN-08d.

#### TN-09 Bàn giao ca

1. **Mục đích.** NVVH lập và gửi biên bản bàn giao ca. `[REPORT]` UC-18, H01/H02.
2. **Truy cập.** TN-00b.
3. **Bố cục.** Danh sách tự tổng hợp: xe theo trạng thái, đơn đang mở, sự cố mở, tiền mặt trong két; ô ghi chú; nút "Gửi bàn giao".
4. **Thành phần.** Bảng đếm; `input` tiền mặt; textarea; b: `banner warning` "Còn n biên bản chưa đồng bộ" → OV-sync.
5. **Dữ liệu.** `POST /shift-handovers` (H01), `PATCH` (`notes`, `cashInDrawer`: tiền mặt NVVH đếm trong két, hiện cạnh số máy chủ tổng hợp `summary.cashCollected` để đối chiếu), `POST /shift-handovers/{id}/submit` (H02).
6. **Tương tác.** Gửi bị chặn khi còn hàng đợi ngoại tuyến; OV-sync có "Đồng bộ ngay".
7. **Trạng thái.** a; b; c đã gửi (chờ ca sau tiếp nhận trong T phút).
8. **Quy tắc.** Không gửi khi còn bản ghi chưa đồng bộ.
9. **Responsive.** `bottom-bar`.
10. **Figma.** TN-09a đến TN-09c, OV-sync.

#### TN-10 Tiếp nhận ca

1. **Mục đích.** NVVH ca sau đối chiếu và tiếp nhận, hoặc báo chênh lệch. `[REPORT]` UC-18, H03/H04.
2. **Truy cập.** TN-00a.
3. **Bố cục.** Từng mục bàn giao có hộp kiểm "Khớp"; nút "Báo chênh lệch", "Tiếp nhận ca".
4. **Thành phần.** Danh sách mục; b: biểu mẫu chênh lệch (mục, mô tả, ảnh).
5. **Dữ liệu.** `GET /shift-handovers/{id}`, `POST .../acknowledge`, `POST .../discrepancies`.
6. **Tương tác.** —
7. **Trạng thái.** a; b; c đã gửi báo chênh lệch (ROM xử lý QT-05); d đã đối chiếu đủ.
8. **Quy tắc.** Người gửi không tự tiếp nhận.
9. **Responsive.** `bottom-bar`.
10. **Figma.** TN-10a đến TN-10d.

#### TN-11 Dòng thời gian đơn

1. **Mục đích.** Lịch sử sự kiện của đơn (tạo, cọc, giao, gia hạn, sự cố, trả), phục vụ tra cứu và tranh chấp. `[REPORT]` UC-30, FR-29.
2. **Truy cập.** TN-04.
3. **Bố cục.** Dòng thời gian dọc: thời điểm, sự kiện, người thực hiện, liên kết bằng chứng.
4. **Thành phần.** Mục dòng thời gian.
5. **Dữ liệu.** `GET /rental-orders/{id}/timeline`.
6–9. Chỉ đọc; rỗng không xảy ra.
10. **Figma.** TN-11.

#### TN-12 Biên bản kiểm tra

1. **Mục đích.** Lập biên bản bàn giao hoặc nhận lại theo sáu nhóm, có ảnh, hoạt động ngoại tuyến. `[REPORT]` UC-14, FR-13, BR-S08, NFR-05, NFR-11.
2. **Truy cập.** TN-06a (bàn giao), TN-08a (nhận lại); khôi phục bản nháp khi mở lại.
3. **Bố cục.** Sáu nhóm dạng accordion theo thứ tự; mỗi nhóm có trạng thái hoàn thành; ảnh bắt buộc `[PROPOSED]`: nhóm Ngoại thất ít nhất 4 ảnh (trước, sau, hai bên), nhóm Đồng hồ ít nhất 1 ảnh (ODO và nhiên liệu hoặc pin), nhóm có hư hỏng ít nhất 1 ảnh mỗi điểm; dòng "Nhóm có ảnh: x/5" ở Figma; nút "Hoàn tất, chuyển khách xác nhận" dưới phải; liên kết "Hủy biên bản lập nhầm" (K06, dialog danger).
4. **Thành phần.** `input` ODO (số), mức nhiên liệu/pin (thanh trượt hoặc ô %), danh sách kiểm ngoại thất, an toàn, giấy tờ xe và phụ kiện; `photo`/`photo-add`; `sync-badge` từng nhóm.
5. **Dữ liệu.** `PUT /inspections/{id}` (K01), `PUT /inspections/{id}/sections/{group}`, `POST /uploads`, `POST /inspections/{id}/submit` (K02), `POST .../void` (K06). Bản nháp lưu IndexedDB.
6. **Tương tác.** Tự lưu khi rời trường. Ngoại tuyến: lưu cục bộ, xếp hàng ảnh và lệnh.
7. **Trạng thái.** a bàn giao; b nhận lại thiếu ảnh (nút hoàn tất tắt, chỉ ra nhóm thiếu); c đủ ảnh; d ngoại tuyến (banner, vẫn lập được); e khôi phục bản nháp.
8. **Quy tắc.** ODO nhận lại ≥ ODO bàn giao. Năng lượng bàn giao ≥ ngưỡng (C2). Đủ sáu nhóm mới submit. Thời gian lập mục tiêu ≤ 5 phút xe máy, ≤ 10 phút ô tô (NFR-11).
9. **Responsive.** Điện thoại là bối cảnh chính; máy tính 720.
10. **Figma.** TN-12a đến TN-12e.

#### TN-13 Kết quả đối chiếu

1. **Mục đích.** So sánh biên bản nhận lại với bàn giao, liệt kê khác biệt và hướng xử lý. `[REPORT]` UC-13, Inspection `COMPARED`.
2. **Truy cập.** Sau TN-03b.
3. **Bố cục.** Bảng khác biệt (nhóm, trước, sau, ảnh); nút "Ghi nhận sự cố" cho khác biệt hư hỏng → TN-17a, "Tiếp: quyết toán" → TN-08b.
4–9. Dữ liệu `GET /inspections/{id}/diff`. Không có khác biệt → thông báo "Không phát hiện khác biệt". Hư hỏng phải ghi nhận sự cố trước khi quyết toán khấu trừ.
10. **Figma.** TN-13.

#### TN-14 Kiểm tra sẵn sàng

1. **Mục đích.** Xác nhận C1–C6 trước khi xe trở về `AVAILABLE`. `[REPORT]` UC-15, V09/V10, V07/V08.
2. **Truy cập.** TN-01, TN-08c.
3. **Bố cục.** Sáu dòng điều kiện, mỗi dòng: tên, kết quả (đạt / không đạt / chờ), lý do, thao tác khắc phục.
4. **Thành phần.** a: C1 không đạt → nút "Gửi vệ sinh" (V07) hoặc "Chuyển bảo dưỡng" (V08). OV-c2: cập nhật mức năng lượng. b: C4/C5 chờ ROM (liên kết sự cố). c: đủ điều kiện → "Xác nhận sẵn sàng".
5. **Dữ liệu.** `GET /vehicles/{id}/readiness-checks` (xem trước C2, C4, C5, C6 do máy chủ tính, `[PROPOSED]`), `POST /vehicles/{id}/readiness-checks` (NVVH chỉ gửi C1, C3 và xác nhận), `POST /vehicles/{id}/readings`, `POST /vehicles/{id}/send-to-cleaning`, `/send-to-maintenance`, `GET /vehicles/{id}/cleaning-checklist`.
6–8. C1 và C3 do NVVH đánh dấu; C2, C4, C5, C6 do máy chủ tính, giao diện chỉ hiển thị kết quả. C2 ≥ ngưỡng năng lượng (tham số, không viết cứng); C6 giấy tờ còn hạn đến hết lượt thuê kế tiếp; C4 chặn khi đề xuất RP-01 chưa xử lý.
9. **Responsive.** Danh sách dọc.
10. **Figma.** TN-14a đến TN-14c, OV-c2.

#### TN-15 Danh sách sự cố

1. **Mục đích.** Sự cố của chi nhánh theo trạng thái. `[REPORT]` UC-16.
2. **Truy cập.** Tab 4.
3. **Bố cục.** Bộ lọc trạng thái; danh sách thẻ; nút "Ghi nhận sự cố".
4. **Thành phần.** Thẻ sự cố: mã, **xe (biển số, mẫu), khách, người trả xe (nếu khác khách), mã hợp đồng / đơn**, thời điểm ghi nhận, **hạn xác minh**, `badge` trạng thái. (Góp ý "Sự cố làm rõ xe, khách, người trả xe, hợp đồng" và "thời hạn xác minh".)
5. **Dữ liệu.** `GET /incidents?branchId&status`.
6–9. Bấm → TN-17. Rỗng: "Chưa có sự cố".
10. **Figma.** TN-15.

#### TN-16 Ghi nhận sự cố

1. **Mục đích.** NVVH ghi nhận sự cố (hư hỏng, tai nạn, mất phụ kiện, cảnh báo khách). `[REPORT]` UC-16, I01, FR-10.
2. **Truy cập.** TN-15, TN-13.
3. **Bố cục.** Đối tượng liên quan (chọn xe; tự điền đơn, khách, người trả xe nếu có); loại; mô tả; ảnh; hộp kiểm "Tạm giữ xe" (V06 Out of service).
4. **Thành phần.** b: xe bị tạm giữ → banner warning "Xe chuyển ngưng khai thác cho đến khi có quyết định".
5. **Dữ liệu.** `GET /vehicles` (ô chọn xe theo biển số, bỏ xe đã thanh lý; tải sẵn từ TN-15 để dùng khi mất mạng), `GET /rental-orders?q=<biển số>` (đơn đang thuê tự điền; đơn đã nhận lại chỉ gắn khi chọn, kèm `returnedByName` nếu có), `POST /uploads`, `POST /incidents`, `POST /vehicles/{id}/out-of-service`.
6–9. —
10. **Figma.** TN-16a, TN-16b.

#### TN-17 Xác minh, xử lý sự cố

1. **Mục đích.** Xác minh sự cố trong hạn V, chờ RP-01 và ROM, rồi thực hiện phương án đã duyệt. `[REPORT]` UC-16, UC-20, I02, FR-10, FR-11.
2. **Truy cập.** TN-15, TN-01, TN-13, thông báo.
3. **Bố cục.** Khối ngữ cảnh: xe, khách, người trả xe, đơn / hợp đồng, người ghi nhận, thời điểm, **hạn xác minh (đếm ngược)**; bằng chứng; thao tác theo trạng thái.
4. **Thành phần.** a: nút "Đủ căn cứ" (không có nút "Không đủ căn cứ": báo cáo chỉ có chuyển trạng thái xác minh, sự cố chưa đủ căn cứ vẫn ở trạng thái Mới lập và NVVH bổ sung thông tin). b: chờ AI (mức nền theo luật hiện ngay; nếu AI quá thời gian chờ RP-01 thì dùng mức nền — banner nêu rõ). c: chờ ROM duyệt. d: thực hiện phương án (danh sách bước, chi phí thực tế). e: đã xử lý, đã thông báo khách.
5. **Dữ liệu.** `GET /incidents/{id}`, `POST /incidents/{id}/verify` (I02), `GET /incidents/{id}/proposal`, `POST /assignments/{id}/complete` (hoàn tất phương án đã duyệt; không đổi trạng thái sự cố, sự cố đã `PROCESSED` từ I04).
6–8. Quá hạn V chưa xác minh → Bộ định thời báo ROM (UC-29). AI chỉ đề xuất.
9. **Responsive.** `bottom-bar`.
10. **Figma.** TN-17a đến TN-17e.

#### TN-18 Lệnh bảo dưỡng

1. **Mục đích.** NVVH thực hiện lệnh bảo dưỡng được giao: bắt đầu, gửi garage, nhận lại, đóng. `[REPORT]` UC-17, M02–M06.
2. **Truy cập.** TN-01.
3. **Bố cục.** Thông tin lệnh (xe, lý do, người lập, thời điểm); thao tác theo trạng thái.
4. **Thành phần.** a danh sách được giao; b mới lập ("Bắt đầu", "Gửi garage"); c đang sửa (ghi kết quả, chi phí thực tế, ODO, "Đóng lệnh"; chi phí và ODO là tùy chọn, ODO không nhỏ hơn số đã ghi); d đã đóng; e garage (tên garage, ngày dự kiến; khi lệnh đang sửa nội bộ, người đồng ý chuyển garage chọn từ danh sách quản lý lấy ở `GET /assignable-users?role=ROM`, không gõ mã tay); f nhận lại từ garage.
5. **Dữ liệu.** `POST /maintenance-orders/{id}/start`, `/send-to-garage`, `/complete` (nhận `result`, `actualCost`, `odo`), `GET /assignable-users?role=ROM`.
6–9. Đóng lệnh xong xe sang kiểm tra sẵn sàng.
10. **Figma.** TN-18a đến TN-18f.

#### TN-19 Kiểm tra trước giao xe

1. **Mục đích.** Rà điều kiện trước khi giao: hợp đồng đã chấp nhận, cọc đã giữ, tiền thuê đã thu, xe sẵn sàng. `[REPORT]` UC-12, guard R-start (`DEPOSIT_NOT_HELD`, `CONTRACT_NOT_ACCEPTED`, `RENTAL_FEE_NOT_PAID` theo D-42).
2. **Truy cập.** TN-04a, TN-07c.
3. **Bố cục.** Danh sách kiểm có trạng thái; nút "Tiếp: kiểm tra giấy tờ".
4. **Thành phần.** b chưa đạt: hợp đồng chưa chấp nhận → "Khách xác nhận hợp đồng tại quầy" (c); cọc chưa giữ → "Thu cọc tại quầy" (TN-07a); tiền thuê chưa thu → "Thu tiền thuê" (TN-07, D-42). Thứ tự: hợp đồng, cọc, tiền thuê.
5. **Dữ liệu.** `GET /rental-orders/{id}/handover-readiness`; 422 GUARD_FAILED liệt kê lỗi.
6–9. —
10. **Figma.** TN-19a đến TN-19c.


