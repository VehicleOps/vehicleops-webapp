# Đặc tả màn: Phân hệ Khách hàng

> Một phần của Mục 7 trong CLAUDE.md. Quy ước chung cho mọi màn (7.0) ở `docs/uiux/dac-ta-man-hinh.md`; nhãn nguồn giống CLAUDE.md Mục 0.

### 7.1. Phân hệ Khách hàng

#### KH-00 Trang chủ giới thiệu dịch vụ

1. **Mục đích.** Landing page giới thiệu dịch vụ, giúp khách vãng lai hiểu cơ sở có loại xe gì, quy trình thuê, chính sách, chi nhánh; và là điểm bắt đầu tìm xe. Khách đã đăng nhập thấy thêm đơn đang có. `[REPORT]` UC-04; `[FIGMA]` KH-00a/b/c.
2. **Truy cập.** Công khai. Từ URL gốc, logo. Đi tới KH-04 (khối tìm nhanh, nút "Xem thêm"), KH-05 (thẻ mẫu xe), KH-01/KH-02 (thanh điều hướng), KH-09c (KH-00b "Xem đơn").
3. **Bố cục.** Một trang cuộn nhiều khối: hero có ô tìm nhanh; "Loại xe" (lưới thẻ mẫu xe); "Gợi ý cho bạn" (thẻ mẫu xe, có nhãn AI); "Quy trình thuê"; "Chính sách" (cọc, hủy, trả trễ); "Chi nhánh"; "Hỏi đáp"; chân trang.
4. **Thành phần.**

| Thành phần | Loại | Ghi chú |
|---|---|---|
| Ô tìm nhanh | `input` × 4 (Chi nhánh, Nhận xe, Trả xe, Loại xe) + nút `primary lg` "Tìm xe" | Giá trị chuyển sang KH-04 qua query string `[PROPOSED]` |
| Thẻ mẫu xe | Thẻ có `photo`, tên mẫu, giá/ngày, `badge` loại | Bấm → KH-05 |
| Khối gợi ý | `ai-label` + thẻ | KH-00c thay bằng banner "chưa đủ dữ liệu, đang hiện mẫu xe phổ biến" |
| Banner đơn đang có | `banner tone=active` + nút "Xem đơn" | Chỉ KH-00b |

5. **Dữ liệu.** `GET /vehicle-models` (mẫu xe, giá theo bảng giá hiện hành); gợi ý mẫu xe của RP-02 lấy qua `GET /availability` (chỉ gồm mẫu xe còn lịch, BR-S25); gợi ý nằm ở trường `suggestions` của phản hồi `[SOURCE]` `demo-api/server.js`; `GET /branches`; khi đăng nhập `GET /rental-orders?status=...` để hiện banner. Nội dung Chính sách lấy từ phiên bản điều khoản hiện hành (`GET /terms-versions`) và tham số hiển thị cho khách (`GET /policy-parameters`); Quy trình và Hỏi đáp là nội dung tĩnh của giao diện, đã đối chiếu với quy tắc nghiệp vụ ngày 07/12/2026 (Mục 19.29, C-65), mọi số liệu trong câu trả lời lấy từ tham số. Giá trị chính sách (H, mức mất cọc, G) phải đọc từ tham số, không viết cứng.
6. **Tương tác.** Bấm mục điều hướng trang chủ cuộn mượt tới khối. Tìm nhanh hợp lệ → KH-04 với bộ lọc điền sẵn.
7. **Trạng thái.** Mặc định (a); đã đăng nhập (b); chưa đủ dữ liệu gợi ý (c). Đang tải: skeleton thẻ.
8. **Quy tắc.** Gợi ý chỉ hiện mẫu xe, không hiện xe cụ thể (BR-S37), và chỉ gồm mẫu còn lịch (BR-S25). Giờ trả sau giờ nhận.
9. **Responsive.** Điện thoại: các khối xếp dọc; lưới thẻ một cột; ô tìm nhanh bốn trường xếp dọc.
10. **Figma.** KH-00a, KH-00b, KH-00c (Khách hàng · Máy tính / Điện thoại).

#### KH-01 Đăng ký tài khoản

1. **Mục đích.** Tạo tài khoản khách hàng. `[REPORT]` UC-01, FR-01.
2. **Truy cập.** Công khai. Từ thanh điều hướng, KH-02. Thành công → KH-01e → KH-02a.
3. **Bố cục.** Thẻ biểu mẫu căn giữa (máy tính rộng khoảng 440 px).
4. **Thành phần.** `input`: Họ và tên, Số điện thoại, Email, Mật khẩu, Nhập lại mật khẩu; hộp kiểm đồng ý điều khoản và chính sách dữ liệu (liên kết mở văn bản); nút `primary lg` "Đăng ký"; liên kết "Đã có tài khoản? Đăng nhập".
5. **Dữ liệu.** `POST /auth/register` (tên, điện thoại, email, mật khẩu, phiên bản điều khoản đồng ý). `GET /terms-versions` (công khai đọc phiên bản hiện hành).
6. **Tương tác.** Kiểm tra từng trường khi rời ô; gửi khi bấm Đăng ký.
7. **Trạng thái.** a mặc định; b lỗi từng trường (thông báo dưới ô); c email hoặc số điện thoại đã dùng (banner có liên kết Đăng nhập, Quên mật khẩu); d lỗi hệ thống (banner, nút Thử lại); e thành công.
8. **Quy tắc.** Email, số điện thoại duy nhất (409 → c). Bắt buộc đồng ý điều khoản. Mật khẩu từ 8 ký tự, tối đa ít nhất 64, không bắt buộc tổ hợp ký tự, bị từ chối nếu nằm trong danh sách mật khẩu phổ biến hoặc đã lộ; cho phép dán và có nút hiện mật khẩu. `[REPORT]` bảng thành phần hỗ trợ back-end (theo NIST SP 800-63B-4, OWASP ASVS 5.0) Thông báo lỗi không tiết lộ trường nào trùng ở mức hệ thống `[PROPOSED]`.
9. **Responsive.** Thẻ chiếm hết chiều rộng, nút trong `bottom-bar`.
10. **Figma.** KH-01a đến KH-01e.

#### KH-02 Đăng nhập (khách hàng)

1. **Mục đích.** Xác thực khách hàng. `[REPORT]` UC-02.
2. **Truy cập.** Công khai. Sau thành công trở về trang trước (hoặc KH-04 như prototype KH-02d).
3. **Bố cục.** Thẻ biểu mẫu căn giữa.
4. **Thành phần.** `input` Email hoặc số điện thoại, Mật khẩu; nút "Đăng nhập"; liên kết "Quên mật khẩu" (KH-20a), "Đăng ký" (KH-01a).
5. **Dữ liệu.** `POST /auth/login` → access token (15 phút) + refresh cookie httpOnly; `aud=customer`. `GET /me`, `GET /me/consents`.
6. **Tương tác.** Enter gửi biểu mẫu.
7. **Trạng thái.** a mặc định; b sai thông tin (banner chung, không nói sai trường nào); c tài khoản bị khóa (banner, hướng dẫn liên hệ cơ sở); d đăng nhập thành công nhưng có phiên bản điều khoản mới → banner trên trang đích, nút "Xem và đồng ý" → KH-03b.
8. **Quy tắc.** Sai 5 lần liên tiếp thì phải chờ tăng dần (API trả 429 kèm `Retry-After`, giao diện đếm ngược); sai 10 lần liên tiếp thì khóa tạm 15 phút (KH-02c ghi rõ thời điểm mở lại) và chủ tài khoản nhận email. `[REPORT]` Token khách không dùng được cho API nội bộ.
9. **Responsive.** Như KH-01.
10. **Figma.** KH-02a đến KH-02d.

#### KH-03 Sự đồng ý dữ liệu cá nhân

1. **Mục đích.** Xem, đồng ý phiên bản mới, rút lại sự đồng ý xử lý dữ liệu cá nhân theo Nghị định 13/2023. `[REPORT]` UC-03, FR-03, BR-L.
2. **Truy cập.** Đăng nhập. Từ KH-17, banner KH-02d.
3. **Bố cục.** Danh sách các mục đồng ý (bắt buộc, tùy chọn) với trạng thái, ngày đồng ý, phiên bản; liên kết đọc văn bản.
4. **Thành phần.** Thẻ mục đồng ý có `badge` (Đã đồng ý / Chưa đồng ý); nút "Đồng ý phiên bản mới" (b); nút `danger` "Rút lại" + `dialog`.
5. **Dữ liệu.** `GET /me/consents`, `POST /me/consents`, `POST /me/consents/{id}/withdraw`.
6. **Tương tác.** Rút lại → dialog giải thích hệ quả → xác nhận.
7. **Trạng thái.** a danh sách; b có phiên bản mới cần đồng ý; c rút lại bị chặn khi đang có đơn hiệu lực (banner attention, liệt kê đơn); d ghi nhận thất bại (banner, Thử lại).
8. **Quy tắc.** Không rút được sự đồng ý bắt buộc khi còn đơn hiệu lực. Ghi nhận phiên bản và thời điểm.
9. **Responsive.** Thẻ xếp dọc.
10. **Figma.** KH-03a đến KH-03d.

#### KH-04 Tìm xe

1. **Mục đích.** Tìm mẫu xe khả dụng theo chi nhánh, thời gian, loại. `[REPORT]` UC-04, FR-04, BR-S31, BR-S37.
2. **Truy cập.** Công khai. Từ KH-00, thanh điều hướng, KH-07c/d, KH-11.
3. **Bố cục.** Máy tính: cột bộ lọc trái, lưới kết quả phải. Điện thoại: bộ lọc thu gọn ở đầu, danh sách thẻ.
4. **Thành phần.** Bộ lọc (Chi nhánh, Nhận xe, Trả xe, Loại xe, khoảng giá `[REPORT]` US-01, UC-04; lọc phía giao diện trên `dailyRate` vì danh sách theo mẫu xe, Mục 19.29, C-62); thẻ mẫu xe (ảnh, tên, giá/ngày, `badge` "Còn xe trống" `[FIGMA]`, không hiện số xe cụ thể `[PROPOSED]`, nhãn AI "Phù hợp với bạn"); KH-04b khối rỗng có gợi ý đổi thời gian hoặc chi nhánh.
5. **Dữ liệu.** `GET /availability?branchId&from&to&type` (UC-04, công khai). `GET /vehicle-models` chỉ dùng cho thông tin mẫu xe.
6. **Tương tác.** Đổi bộ lọc gọi lại API (debounce 300 ms `[PROPOSED]`); bấm thẻ → KH-05 mang theo thời gian.
7. **Trạng thái.** Có kết quả; rỗng (b); đang tải; lỗi.
8. **Quy tắc.** Chỉ hiện mẫu xe, không hiện biển số (BR-S37). Giá hiển thị là giá niêm yết tham khảo, chốt khi tạo đơn (BR-S31). Thời gian nhận không ở quá khứ; trả sau nhận. Có tính khoảng đệm quay vòng (do API).
9. **Responsive.** Bộ lọc mở bằng nút "Bộ lọc" thành bottom sheet `[PROPOSED]`.
10. **Figma.** KH-04, KH-04b.

#### KH-05 Chi tiết mẫu xe

1. **Mục đích.** Xem thông tin mẫu xe, giá, mức cọc, điều kiện trước khi đặt. `[REPORT]` UC-04.
2. **Truy cập.** Công khai. Từ KH-04, KH-00. Đi KH-06 ("Đặt xe"; chưa đăng nhập → KH-02 rồi quay lại `[PROPOSED]`).
3. **Bố cục.** Máy tính: ảnh trái, thông tin + khối đặt phải. Điện thoại: ảnh trên, thông tin, `bottom-bar` "Đặt xe".
4. **Thành phần.** `photo` lớn; tên mẫu, loại, số chỗ, nhiên liệu/pin; giá/ngày; mức cọc; giấy tờ cần mang; tóm tắt chính sách hủy (H) và trả trễ (G, M); nút "Đặt xe".
5. **Dữ liệu.** `GET /vehicle-models/{id}`, giá từ `/price-lists` hiện hành, tham số H, G, M, mức mất cọc từ `GET /policy-parameters` (công khai, chỉ trả tham số hiển thị cho khách).
6. **Tương tác.** Đổi thời gian ngay trên khối đặt `[PROPOSED]`.
7. **Trạng thái.** Bình thường; mẫu xe hết xe trong khung thời gian (nút Đặt xe tắt, gợi ý thời gian khác) `[PROPOSED]`.
8. **Quy tắc.** Không hiển thị xe cụ thể.
9. **Responsive.** Như mô tả.
10. **Figma.** KH-05.

#### KH-06 Xác nhận đặt xe

1. **Mục đích.** Rà lại thông tin đơn và báo giá trước khi gửi yêu cầu giữ chỗ. `[REPORT]` UC-05, FR-05.
2. **Truy cập.** Đăng nhập. Từ KH-05, KH-07d, KH-08 (Quay lại). Gửi → KH-07a.
3. **Bố cục.** Hai cột: thông tin đơn trái, báo giá phải. Điện thoại: một cột, `bottom-bar` "Gửi yêu cầu đặt xe".
4. **Thành phần.** Mẫu xe, chi nhánh, nhận, trả; thông tin khách (từ hồ sơ); bảng giá: tiền thuê, cọc, tổng; ghi chú hạn giữ chỗ P phút sau khi xác nhận.
5. **Dữ liệu.** `POST /rental-orders/quote` (báo giá); `POST /rental-orders` (Idempotency-Key) → 202 + Location `/reservation-requests/{id}`.
6. **Tương tác.** Gửi một lần; nút chuyển trạng thái đang xử lý. Nếu báo giá trả khác giá đã hiện → KH-06b banner warning "Giá vừa thay đổi" hiển thị giá cũ và mới, yêu cầu bấm lại.
7. **Trạng thái.** Mặc định; giá thay đổi (b); đang gửi; lỗi.
8. **Quy tắc.** Đơn hiệu lực đầu tiên ở trạng thái do API quyết định (`CONFIRMED` hoặc `PENDING_APPROVAL` theo RP-02 và θ). Khách không thấy điểm rủi ro.
9. **Responsive.** Một cột.
10. **Figma.** KH-06, KH-06b.

#### KH-07 Kết quả đặt xe

1. **Mục đích.** Hiển thị kết quả xử lý bất đồng bộ của yêu cầu giữ chỗ. `[REPORT]` UC-05; `[API]` 202 + polling.
2. **Truy cập.** Tự động sau KH-06.
3. **Bố cục.** Thẻ trạng thái căn giữa, biểu tượng, tiêu đề, mô tả, nút.
4. **Thành phần.** a: biểu tượng tiến trình "Đang xử lý yêu cầu". b: "Đã giữ chỗ", hạn đặt cọc (P phút, đếm ngược), nút "Ký hợp đồng và đặt cọc" → KH-08a, "Xem đơn". c: "Chờ cơ sở xác nhận" (không nói lý do rủi ro), nút "Xem đơn", "Tìm xe khác". d: "Mẫu xe vừa hết xe", danh sách mẫu tương tự (từ kết quả REJECTED), nút chọn mẫu khác → KH-06.
5. **Dữ liệu.** `GET /reservation-requests/{id}` lặp theo `Retry-After` (mặc định 1 s) đến khi có kết quả; tối đa 30 lần `[PROPOSED]`.
6. **Tương tác.** Tự động chuyển trạng thái; không có nút hủy ở a.
7. **Trạng thái.** a, b, c, d; quá thời gian chờ → banner "Hệ thống đang bận, kiểm tra lại ở Đơn của tôi" `[PROPOSED]`.
8. **Quy tắc.** c không tiết lộ RP-02 (BR-S24). d hiển thị mẫu tương tự trả về trong kết quả `REJECTED` (BR-S35).
9. **Responsive.** Như nhau.
10. **Figma.** KH-07a đến KH-07d.

#### KH-08 Hợp đồng và đặt cọc

1. **Mục đích.** Khách đọc, đồng ý hợp đồng thuê và đặt cọc trực tuyến qua VNPay trong thời hạn giữ chỗ P. `[REPORT]` UC-06, FR-06, FR-07, BR-S03.
2. **Truy cập.** Đăng nhập. Từ KH-07b, KH-09a. Có nút "← Quay lại" (góc trái tiêu đề, và trong nhóm nút dưới) về KH-06; "Hủy đơn" mở OV-cancel-unpaid. (Đáp ứng góp ý "nút back/cancel".) `[FIGMA]` KH-08a.
3. **Bố cục.** Máy tính: trái là nội dung hợp đồng (cuộn), phải là tóm tắt đơn + khoản cọc + đồng hồ đếm ngược giữ chỗ. Nhóm nút góc dưới phải: "Quay lại", "Thanh toán qua VNPay". Điện thoại: `stepper` 2 bước (Hợp đồng, Đặt cọc), `bottom-bar`.
4. **Thành phần.**

| Thành phần | Loại | Ghi chú |
|---|---|---|
| Đồng hồ giữ chỗ | `banner tone=warning` "Giữ chỗ còn mm:ss" | Đếm từ `holdExpiresAt` |
| Thông tin bên thuê | Khối đọc + liên kết "Sửa thông tin" → KH-18a | Thiếu thông tin bắt buộc thì chặn đồng ý |
| Nội dung hợp đồng | Văn bản cuộn, phiên bản điều khoản | |
| Hộp kiểm đồng ý | checkbox | Bật nút tiếp |
| Khoản cọc | Số tiền, phương thức VNPay | |
| Nút | `secondary` Quay lại, `primary` Đồng ý / Thanh toán | |

5. **Dữ liệu.** `GET /rental-orders/{id}`, `GET /rental-orders/{id}/contract`, `POST /rental-orders/{id}/contract/accept`, `POST /payments` (Idempotency-Key) → URL VNPay; quay về → `GET /payments/{id}`.
6. **Tương tác.** Đồng ý (a → b) → Thanh toán (c, chuyển trang) → quay về (d) → thăm dò kết quả → e/f/g.
7. **Trạng thái.** a chưa đồng ý; b đã đồng ý; c đang chuyển VNPay; d chờ kết quả; e thành công (cọc `HELD`, đơn giữ chỗ chắc chắn); f thất bại (thử lại, chọn khác); g đang đối soát (IPN chưa về; hướng dẫn kiểm tra lại ở Đơn của tôi); h hết hạn giữ chỗ (đơn bị hủy, nút Tìm xe); i thanh toán công nợ thành công (dùng chung màn cho thanh toán khoản thiếu sau quyết toán).
8. **Quy tắc.** Hết P phút chưa cọc → hủy giữ chỗ (R05 bởi Hệ thống). Kết quả thanh toán lấy theo IPN, không theo redirect. Hợp đồng ghi phiên bản điều khoản đã đồng ý.
9. **Responsive.** Điện thoại: hai bước; đồng hồ ở đầu.
10. **Figma.** KH-08a đến KH-08i.

#### KH-09 Đơn của tôi

1. **Mục đích.** Danh sách đơn của khách, thao tác nhanh theo trạng thái. `[REPORT]` UC-09, FR-09.
2. **Truy cập.** Đăng nhập. Thanh điều hướng mục 2.
3. **Bố cục.** Hai nhóm `[PROPOSED]`: Đang hiệu lực (từ Chờ duyệt đến Đã đóng vận hành, kể cả đơn còn công nợ) và Đã kết thúc (Đã tất toán, Đã hủy, Bị từ chối, Không đến nhận); trong mỗi nhóm sắp theo giờ nhận gần nhất; danh sách `order-card`.
4. **Thành phần.** `order-card`: mã đơn, mẫu xe, chi nhánh, thời gian, `badge` trạng thái, hành động phụ thuộc trạng thái: chờ cọc ("Ký và đặt cọc", "Hủy"); đã giữ cọc ("Xem chi tiết", "Hủy"); đang thuê ("Gia hạn", "Báo sự cố"); đã kết thúc ("Đánh giá", "Xem kết quả sự cố").
5. **Dữ liệu.** `GET /rental-orders?mine` (phân trang 20).
6. **Tương tác.** Bấm thẻ → KH-10. Hủy → hộp thoại phù hợp (unpaid / held / blocked).
7. **Trạng thái.** a, b, c như trên; d rỗng (nút Tìm xe).
8. **Quy tắc.** Hủy bị chặn sau giờ nhận hoặc khi xe đã giao → OV-cancel-blocked. Mức hoàn cọc theo H và mức mất cọc (API tính, giao diện hiển thị).
9. **Responsive.** Danh sách thẻ.
10. **Figma.** KH-09a đến KH-09d; điện thoại thêm khung KH-09.

#### KH-10 Chi tiết đơn thuê

1. **Mục đích.** Toàn bộ thông tin một đơn: thời gian, xe (biển số khi đã giao), tiền, cọc, biên bản, sự cố, khấu trừ. `[REPORT]` UC-09, FR-09, BR-S.
2. **Truy cập.** Đăng nhập. Từ KH-09, KH-14.
3. **Bố cục.** Tiêu đề (mã đơn, `badge`); các khối: Thời gian, Xe, Thanh toán và cọc, Biên bản kiểm tra (xem ảnh), Sự cố, Lịch sử. Nhóm nút dưới phải theo trạng thái.
4. **Thành phần.** Khối thông tin; danh sách khấu trừ (`GET /me/deductions`); khối biên bản có nút "Xem biên bản" (hiện khi đơn có `handoverInspectionId`; chỉ đọc, mỗi nhóm có nút "Ảnh n" mở ảnh qua `GET /files/{id}` (Mục 19.29, C-60, C-61); khách xác nhận biên bản tại quầy trên thiết bị NVVH, TN-03); nút hành động.
5. **Dữ liệu.** `GET /rental-orders/{id}`, `/rental-orders/{id}/timeline`, `/me/deductions`, `/deposits` của đơn.
6. **Tương tác.** Theo trạng thái.
7. **Trạng thái.** a đã kết thúc (Đánh giá, Kết quả sự cố); b chưa nhận xe (Hủy); c đang thuê (Gia hạn, Báo sự cố); d còn công nợ (banner attention số tiền, nút "Thanh toán" → luồng VNPay → KH-08i).
8. **Quy tắc.** Khách xem được biên bản, không sửa. Khiếu nại kết quả sự cố trong K ngày.
9. **Responsive.** Khối xếp dọc.
10. **Figma.** KH-10a đến KH-10d.

**Cách khách chốt hoặc yêu cầu chỉnh biên bản (góp ý của giảng viên).** `[REPORT]` UC-14; `[FIGMA]` TN-03a/b/d/f. Khách xác nhận biên bản trên thiết bị của NVVH tại thời điểm giao hoặc nhận xe (TN-03): xem từng nhóm thông tin và ảnh, chọn "Đồng ý và xác nhận" hoặc "Không đồng ý" kèm lý do. Không đồng ý ở bàn giao → NVVH chỉnh lại biên bản hoặc báo ROM. Không đồng ý ở nhận lại → biên bản được chuyển cho ROM quyết định (QT-23). Khách ký vào khung chữ ký trên màn hình rồi chốt. Trên phân hệ Khách hàng, biên bản chỉ đọc ở KH-10. Xác nhận từ xa bằng ký số VNeID là hướng mở rộng, chưa thiết kế màn (Mục 19.1, C-15).

#### KH-11 Hủy đơn

1. **Mục đích.** Khách hủy đơn trước khi nhận xe. `[REPORT]` UC-07, FR-08, BR-S (H, mức mất cọc).
2. **Truy cập.** Hộp thoại từ KH-09, KH-10, KH-08.
3. **Bố cục.** `dialog` 327 px; trang kết quả KH-11d/e.
4. **Thành phần.** OV-cancel-unpaid: "Hủy đơn chưa đặt cọc?" không phát sinh tiền. OV-cancel-held: hiển thị số tiền được hoàn, số tiền mất (nếu trong H giờ trước giờ nhận), lý do (tùy chọn; UC-07 không bắt buộc khách nêu lý do `[REPORT]`). OV-cancel-blocked: lý do không hủy được và hướng dẫn liên hệ cơ sở.
5. **Dữ liệu.** `GET /rental-orders/{id}/cancellation-quote` (số tiền hoàn, số tiền mất nếu hủy lúc này); `POST /rental-orders/{id}/cancel` (If-Match).
6. **Tương tác.** Xác nhận `danger`.
7. **Trạng thái.** d đã hủy, hoàn tiền chờ xác nhận (cọc `REFUNDED` khi cổng xác nhận); e đã hủy không phát sinh hoàn tiền.
8. **Quy tắc.** Hủy trước H giờ → hoàn toàn bộ; trong H giờ → mất mức phần trăm. Không hủy khi đơn đã `IN_PROGRESS`.
9. **Responsive.** Dialog như nhau.
10. **Figma.** OV-cancel-unpaid, OV-cancel-held, OV-cancel-blocked, KH-11d, KH-11e.

#### KH-12 Gia hạn đơn

1. **Mục đích.** Khách kéo dài thời gian thuê khi đang thuê. `[REPORT]` UC-08, FR-08.
2. **Truy cập.** Đăng nhập. Từ KH-09c, KH-10c.
3. **Bố cục.** Thông tin hiện tại; chọn giờ trả mới; báo giá phần thêm; nút "Gửi yêu cầu gia hạn".
4. **Thành phần.** `input` giờ trả mới; khối báo giá; `banner` theo trạng thái.
5. **Dữ liệu.** `POST /rental-orders/{id}/extend` → 202, thăm dò `/reservation-requests/{id}`.
6. **Tương tác.** Đổi giờ trả → hiển thị giá và phí phần gia hạn trước khi xác nhận (`[REPORT]` TC-ORD-009); xác nhận gửi `POST /rental-orders/{id}/extend` (202, theo dõi qua job). Báo giá phần gia hạn dùng `POST /rental-orders/quote` kèm mã đơn hiện có `[PROPOSED]`.
7. **Trạng thái.** a mặc định; b đơn đã quá hạn (không gia hạn trực tuyến, liên hệ cơ sở); c xe không đủ điều kiện (ví dụ đăng kiểm hết hạn trong khoảng mới); d trùng đơn kế tiếp (gợi ý giờ tối đa được phép); e vừa bị giữ (thử lại); f thành công.
8. **Quy tắc.** Không gia hạn khi `OVERDUE` (B). Giấy tờ xe còn hiệu lực đến hết khoảng mới (C6). Có khoảng đệm với đơn kế tiếp.
9. **Responsive.** `bottom-bar`.
10. **Figma.** KH-12a đến KH-12f.

#### KH-13 Kết quả sự cố, khiếu nại

1. **Mục đích.** Khách xem kết quả xử lý sự cố, khoản khấu trừ và gửi khiếu nại trong K ngày. `[REPORT]` UC-09, FR-12, BR-S (K).
2. **Truy cập.** Đăng nhập. Từ KH-14 (thông báo), KH-10a.
3. **Bố cục.** Thẻ kết quả: mã sự cố, xe, thời điểm, mô tả, phương án, khoản tiền; ảnh bằng chứng; hạn khiếu nại; nút "Khiếu nại" và "Chấp nhận".
4. **Thành phần.** b: biểu mẫu khiếu nại (lý do bắt buộc, ảnh đính kèm tùy chọn qua `photo-add`).
5. **Dữ liệu.** `GET /incidents/{id}` (phạm vi khách), `POST /incidents/{id}/accept` (I07), `POST /incidents/{id}/disputes` (I05), `POST /uploads`.
6. **Tương tác.** Chấp nhận → đóng; Khiếu nại → b → gửi → e.
7. **Trạng thái.** a kết quả; b soạn khiếu nại; c thiếu lý do; d mất kết nối (giữ nội dung đã nhập, Thử lại); e đã tiếp nhận; f kết quả khiếu nại (ROM giải quyết); g hết hạn khiếu nại (ẩn nút khiếu nại).
8. **Quy tắc.** Mỗi kết quả xử lý sự cố chỉ khiếu nại được một lần: gửi khiếu nại chuyển sự cố sang Đang khiếu nại (I05), quyết định của ROM ở UC-20 là cuối cùng trong hệ thống `[REPORT]`. Hạn K ngày tính từ khi khách nhận thông báo kết quả (BR-P04); quá hạn thì ẩn nút và nêu lý do.
9. **Responsive.** `bottom-bar` hai nút.
10. **Figma.** KH-13a đến KH-13g.

#### KH-14 Thông báo

1. **Mục đích.** Hộp thông báo của khách: xác nhận đơn, nhắc trả xe, kết quả sự cố, hoàn cọc, khoản phạt vi phạm. `[REPORT]` FR-27.
2. **Truy cập.** Đăng nhập. Thanh điều hướng, chuông (có số chưa đọc).
3. **Bố cục.** Danh sách theo thời gian, mới trước; bộ lọc "Tất cả / Chưa đọc"; nút "Đánh dấu tất cả đã đọc".
4. **Thành phần.** Mục thông báo: chấm chưa đọc, tiêu đề, một dòng nội dung, **thời gian chính xác `HH:mm dd/MM/yyyy` kèm thời gian tương đối**; menu mục: "Đánh dấu đã đọc / chưa đọc". (Góp ý "thời gian chính xác + đánh dấu đã đọc".) `[FIGMA]` KH-14.
5. **Dữ liệu.** `GET /notifications` (phân trang, kèm số chưa đọc), `POST /notifications/{id}/read`, `POST /notifications/{id}/unread`, `POST /notifications/read-all`.
6. **Tương tác.** Bấm mục → đánh dấu đã đọc và mở đích (KH-16b, KH-09b, KH-10a, KH-13a).
7. **Trạng thái.** Có mục; rỗng; đang tải.
8. **Quy tắc.** Không chứa nội dung kỹ thuật về dịch vụ AI (góp ý "bỏ thông báo về dịch vụ học máy").
9. **Responsive.** Danh sách toàn chiều rộng.
10. **Figma.** KH-14.

#### KH-15 Đánh giá dịch vụ

1. **Mục đích.** Khách chấm điểm và nhận xét sau khi đơn kết thúc. `[REPORT]` FR-21, UC-09.
2. **Truy cập.** Từ KH-09, KH-10a.
3. **Bố cục.** Thang sao 1–5 và ô nhận xét về phương tiện, NVVH và trải nghiệm chung `[REPORT]` UC-09 luồng 2b; chỉ hiện với đơn Đã đóng vận hành hoặc Đã tất toán; nút Gửi.
4. **Thành phần.** Nhóm nút chọn sao; textarea; nút `primary`.
5. **Dữ liệu.** `POST /rental-orders/{id}/reviews`.
6. **Tương tác.** Bắt buộc chọn số sao.
7. **Trạng thái.** a soạn; b đã gửi; c đã đánh giá (chỉ đọc).
8. **Quy tắc.** Một đánh giá mỗi đơn; chỉ khi đơn đã trả xe.
9. **Responsive.** `bottom-bar`.
10. **Figma.** KH-15a đến KH-15c.

#### KH-16 Gửi sự cố

1. **Mục đích.** Khách báo sự cố trong lúc thuê. `[REPORT]` UC-16, FR-10.
2. **Truy cập.** Từ KH-09c, KH-10c.
3. **Bố cục.** Đơn và xe (tự điền); loại sự cố (năm lựa chọn: Hư hỏng, va quẹt; Tai nạn; Xe hỏng, chết máy; Mất xe, bị tạm giữ; Khác); mô tả; ảnh (tối đa 6, `[PROPOSED]`); nút Gửi. Đúng các trường của UC-16 bước 1 `[REPORT]`; không có trường vị trí, khách ghi nơi xảy ra trong mô tả.
4. **Thành phần.** `input` chọn loại; textarea; `photo-add` lưới ảnh; nút `primary`.
5. **Dữ liệu.** `POST /uploads` (presigned) → `POST /incidents` (Idempotency-Key) với nguồn = khách.
6. **Tương tác.** Ảnh tải lên song song, hiển thị tiến trình.
7. **Trạng thái.** a soạn; b đã tiếp nhận (mã sự cố, hướng dẫn chờ cơ sở liên hệ); c mất kết nối (giữ nội dung, Thử lại).
8. **Quy tắc.** Khách không thấy mức độ AI đề xuất. Sự cố của khách cần NVVH xác minh trong V giờ.
9. **Responsive.** `bottom-bar`.
10. **Figma.** KH-16a đến KH-16c.

#### KH-17 Hồ sơ tài khoản

1. **Mục đích.** Trung tâm tài khoản. `[REPORT]` UC-03.
2. **Truy cập.** Thanh điều hướng mục 4.
3. **Bố cục.** Thông tin cơ bản; danh sách liên kết: Chỉnh sửa thông tin, Đổi mật khẩu, Sự đồng ý dữ liệu cá nhân; nút Đăng xuất.
4. **Thành phần.** Khối đọc; danh sách mục điều hướng; nút `ghost` Đăng xuất.
5. **Dữ liệu.** `GET /me`; `POST /auth/logout`.
6. **Tương tác.** Đăng xuất → KH-00a.
7. **Trạng thái.** Mặc định.
8. **Quy tắc.** —
9. **Responsive.** Danh sách dọc.
10. **Figma.** KH-17.

#### KH-18 Chỉnh sửa thông tin

1. **Mục đích.** Sửa họ tên, email, điện thoại, số giấy tờ, địa chỉ. `[REPORT]` UC-03.
2. **Truy cập.** Từ KH-17, KH-08a.
3. **Bố cục.** Biểu mẫu; nút Lưu.
4. **Thành phần.** `input` các trường. Khách không tải ảnh giấy tờ: NVVH chụp CCCD, GPLX khi giao xe (`POST /customer-accounts/{id}/identity-documents`, TN-06) và ảnh bị xóa khi hết thời hạn lưu `[REPORT]` phụ lục API.
5. **Dữ liệu.** `PATCH /me`.
6. **Tương tác.** Lưu → d.
7. **Trạng thái.** a; b lỗi trường; c email đã dùng; d đã lưu (quay lại trang gọi).
8. **Quy tắc.** Email duy nhất.
9. **Responsive.** `bottom-bar`.
10. **Figma.** KH-18a đến KH-18d.

#### KH-19 Đổi mật khẩu

1. **Mục đích.** Đổi mật khẩu. `[REPORT]` UC-03.
2. **Truy cập.** KH-17.
3. **Bố cục.** Ba ô: hiện tại, mới, nhập lại.
4. **Thành phần.** `input` mật khẩu có nút hiện/ẩn `[PROPOSED]`.
5. **Dữ liệu.** `POST /me/password`.
6. **Tương tác.** Lưu.
7. **Trạng thái.** a; b sai mật khẩu hiện tại; c chưa đủ mạnh (ngắn hơn 8 ký tự hoặc nằm trong danh sách mật khẩu phổ biến, đã lộ); d thành công.
8. **Quy tắc.** Đổi mật khẩu xong, máy chủ thu hồi mọi refresh token khác, giữ phiên hiện tại; giao diện báo "Đã đăng xuất khỏi các thiết bị khác" `[PROPOSED]` theo OWASP ASVS 5.0 (quản lý phiên).
9. **Responsive.** `bottom-bar`.
10. **Figma.** KH-19a đến KH-19d.

#### KH-20 Khôi phục mật khẩu

1. **Mục đích.** Đặt lại mật khẩu qua email. `[REPORT]` UC-02 luồng phụ.
2. **Truy cập.** KH-02; liên kết trong email (KH-20c).
3. **Bố cục.** Thẻ biểu mẫu.
4. **Thành phần.** a ô email + nút Gửi liên kết; c hai ô mật khẩu mới.
5. **Dữ liệu.** `POST /auth/password-reset`, `POST /auth/password-reset/confirm` (token từ URL).
6. **Tương tác.** —
7. **Trạng thái.** a; b đã gửi (luôn hiện cùng thông báo dù email có tồn tại hay không); c đặt mới; d liên kết hết hạn; e thành công.
8. **Quy tắc.** Không tiết lộ email có tồn tại.
9. **Responsive.** Như KH-01.
10. **Figma.** KH-20a đến KH-20e.


