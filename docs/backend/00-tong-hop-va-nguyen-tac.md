# VehicleOps back-end: tổng hợp kế hoạch và nguyên tắc làm việc

Cập nhật: 11/12/2026, 23:55 (lược đồ, API và báo cáo theo ERD; kế hoạch phần đã chốt). Tệp này là điểm vào duy nhất để tiếp tục ở phiên khác. Nội dung chi tiết nằm ở các tệp `01` đến `10` cùng thư mục; tệp này tóm tắt trạng thái, quyết định và nguyên tắc, và chỉ đường tới chi tiết.

---

## 0. Cách tiếp tục ở phiên mới

1. Mở thư mục `D:\vehicleops-webapp` (và `D:\OneDrive - hcmut.edu.vn\BK\DACN` nếu cần báo cáo).
2. Dán lời nhắn sau cho Claude:

   > Đọc `docs/backend/00-tong-hop-va-nguyen-tac.md` trước, sau đó `CLAUDE.md`. Tuân thủ toàn bộ Mục 6 (Nguyên tắc). Trạng thái và việc tiếp theo ở Mục 4 và Mục 5. Bắt đầu: [ghi việc cần làm, ví dụ "Phase 1, WI-01 đến WI-06"].

3. Trước khi làm, Claude phải kiểm lại trạng thái thực tế (Mục 6.1): `git log`, các tệp `docs/backend/*`, `docs/uiux/lich-su-thong-nhat.md`, và báo cáo nếu có thay đổi mới.

---

## 1. Bối cảnh

- VehicleOps: hệ thống quản lý vận hành cho thuê xe tự lái, **một doanh nghiệp nhiều chi nhánh, không multi-tenant**.
- Năm phân hệ front-end (React, TypeScript, Vite, pnpm workspace ở `frontend/`): `customer` (khách), `ops` (NVVH, PWA ngoại tuyến), `admin` (ROM), `policy` (Giám đốc), `system` (IT Admin). Gói dùng chung: `ui`, `domain`, `api-client`, `internal-auth`, `offline`, `reports`, `config`.
- Back-end tạm: `demo-api/` (Node thuần, dữ liệu trong bộ nhớ). Là **nguồn tham chiếu hợp đồng**, không phải kiến trúc production.
- Front-end đã xong và có test: 297 ca đơn vị, 4 ca tích hợp, 112/112 E2E, 5/5 PWA (lần chạy 11/12/2026).
- Mục tiêu: back-end thật thay `demo-api/`, theo hợp đồng ở `04` (đã đổi theo ERD ngày 11/12/2026, C-74 đến C-82; front-end và mock cập nhật sau).

### 1.1. Nguồn và vị trí

| Nguồn | Vị trí |
|---|---|
| Đặc tả UI/UX, quy ước API phía giao diện | `vehicleops-webapp/CLAUDE.md` |
| Lịch sử quyết định (C-01 đến C-82) | `vehicleops-webapp/docs/uiux/lich-su-thong-nhat.md` |
| Báo cáo LaTeX | `DACN/chapters/` (Chương 4: FSM, BR, FR, NFR, tham số; Chương 5: công nghệ, kiến trúc, CSDL, API; `11_phuluc.tex`: danh sách API, lược đồ quan hệ, test case) |
| Bản sao API của báo cáo | `DACN/thiet-ke-chung/api/api_section.tex` (sao từ Chương 5) |
| ERD | `DACN/vehicleops_chen_erd.drawio.xml` (14 trang: 7 ERD, 7 Mapping); bản trích văn bản ở `docs/backend/erd-snapshots/` |
| Lược đồ vật lý của nhóm | `DACN/schema.prisma`, `DACN/02_integrity_constraints.sql` (gốc của migration đầu, áp sửa đổi ở `10`) |
| Mock API | `vehicleops-webapp/demo-api/` và `demo-api/README.md` |
| Kế hoạch chi tiết | `vehicleops-webapp/docs/backend/01` đến `10` |
| Bản báo cáo trước đợt sửa 11/12 | `DACN/_backup_2026-12-10/truoc-quyet-dinh/` |

### 1.2. Bản đồ tài liệu kế hoạch

| Tệp | Khi nào mở |
|---|---|
| `01-khao-sat-va-truy-vet.md` | Truy vết FR sang module; mâu thuẫn ngoài ERD (BE-C01 đến BE-C15); phân loại hành vi mock |
| `02-kien-truc-backend.md` | Module, phụ thuộc, lớp trong module, giao dịch, sự kiện, cấu trúc thư mục, cấu hình |
| `03-thiet-ke-co-so-du-lieu.md` | Quy ước CSDL, bảng bổ sung, ràng buộc, toàn vẹn lịch, chỉ mục, dữ liệu nhạy cảm |
| `04-hop-dong-api.md` | Danh mục endpoint, header, mã lỗi, phép chiếu theo vai trò, quy trình OpenAPI |
| `05-fsm-va-nghiep-vu.md` | Ma trận chuyển trạng thái bảy FSM, tác vụ định thời, thứ tự khóa, tham số chốt theo đơn |
| `06-bao-mat-va-tich-hop.md` | Phiên, phân quyền, VNPay, tệp, idempotency, AI, SSE, ngoại tuyến, quan sát, OWASP |
| `07-kiem-thu-va-tich-hop-frontend.md` | Chiến lược test, T-01 đến T-32, test harness thay `/demo/*`, chuyển mock |
| `08-ke-hoach-trien-khai.md` | Phạm vi làm trước (phần đã chốt, task P1), Phase 0 đến 8, WI-01 đến WI-38 |
| `09-quyet-dinh-va-van-de-mo.md` | ADR, quyết định đã chốt và còn mở, giả định, rủi ro |
| `10-erd-discrepancy-register.md` | ERD-01 đến ERD-21, ma trận ảnh hưởng, quy trình đối chiếu ERD |
| `14-viec-front-end.md` | Việc front-end và mock phải sửa trước khi nối back-end thật; cập nhật sau mỗi lớp |

---

## 2. Kiến trúc đã chốt

| Hạng mục | Chốt |
|---|---|
| Kiểu | Modular Monolith NestJS + TypeScript, **một tiến trình** chạy HTTP, SSE, worker pg-boss, định thời; tách worker bằng biến môi trường khi cần |
| CSDL | PostgreSQL ≥ 16; Prisma ORM; SQL thuần trong migration cho exclusion constraint, chỉ mục có điều kiện, trigger, `GRANT`. Migration đầu lấy nguyên `schema.prisma` và SQL ràng buộc của nhóm; hành vi trigger giữ nguyên tới khi nhóm xem lại (ERD-19, ADR-10) |
| Hàng đợi, định thời | pg-boss trên PostgreSQL, không Redis |
| Tệp | MinIO (dev), S3-compatible (prod), URL ký sẵn |
| Xác thực | JWT 15 phút; refresh token cookie httpOnly `Path=/api/v1/auth`, `SameSite=Strict`, xoay vòng; Argon2id |
| Phân quyền | Route guard + phạm vi truy vấn (`AccessScope`) + CASL trên bản ghi; chi nhánh là thuộc tính quyền, không RLS |
| Kiểm dữ liệu | class-validator, class-transformer |
| OpenAPI | `@nestjs/swagger` sinh `backend/openapi/openapi.json`; snapshot duyệt trong PR (người không viết module duyệt); CI chặn khác biệt chưa duyệt; front-end sinh kiểu bằng `openapi-typescript` |
| Test | Vitest + Testcontainers (PostgreSQL 16 thật, MinIO); Playwright E2E hiện có |
| Triển khai | Docker Compose một máy chủ: `web` (Nginx), `api`, `db`, `storage`, `ml` |
| AI | RP-01: luật nền + LLM qua adapter (GPT-5.4 mini dự kiến); RP-02: dịch vụ FastAPI riêng, Bonus-Malus dự phòng |
| Vị trí mã | `vehicleops-webapp/backend/`, ngoài pnpm workspace của `frontend/`; chia sẻ qua `openapi.json` |

Không dùng: Redis, Kafka, microservices, Kubernetes, event sourcing, CQRS đầy đủ, API Gateway riêng, workflow engine tổng quát, repository tổng quát, RLS, WebSocket.

### 2.1. Module

`identity`, `policy`, `fleet`, `rental`, `inspection`, `incident`, `maintenance`, `finance`, `shift`, `notification`, `ai`, `reporting`, `files`, nền `platform`. Chỉ module sở hữu được ghi bảng và đổi trạng thái của mình; lệnh liên thực thể truyền `tx` qua service công khai; không phụ thuộc vòng (chi tiết `02` mục 4).

### 2.2. Bất biến và cơ chế cốt lõi

| Bất biến | Cơ chế |
|---|---|
| Không đặt trùng xe (BR-S02) | Hàng đợi pg-boss `reservation`, chính sách `key_strict_fifo`, khóa theo mẫu xe (BR-S35) + exclusion constraint trên `tstzrange(start_at, end_at)` của `vehicle_schedule_hold` còn hiệu lực; `end_at` đã cộng khoảng đệm. Kết quả từ chối là tác vụ hoàn tất, không ném lỗi |
| Ghi dữ liệu | Service của module ghi, tăng `version`, ghi lưu vết và sự kiện; trigger kiểm của nhóm là chốt chặn cuối (vi phạm là lỗi lập trình, trả 500); việc trigger đã tự ghi thì service không ghi trùng, chờ ERD-19 |
| Đổi trạng thái chỉ qua lệnh | `POST /{res}/{id}/{lệnh}`; mỗi FSM là bảng hằng trong `*.fsm.ts` + một hàm `applyTransition`; cùng bảng tính `allowedActions` và sinh test |
| Nguyên tử | Một giao dịch `READ COMMITTED` mỗi lệnh; `SELECT ... FOR UPDATE` theo thứ tự khóa toàn cục: `rental_order → deposit → vehicle → vehicle_schedule_hold → inspection → incident → maintenance_order → shift_handover → payment` |
| Không lost update | `version` + ETag `"v<n>"`; thiếu `If-Match` 428, lệch 412 |
| Không ghi trùng | `idempotency_record` 24 giờ, lưu phản hồi; gửi lại cùng khóa trả kết quả cũ, không kiểm lại `If-Match`; cùng khóa khác thân 422 `IDEMPOTENCY_KEY_REUSED`; `payment.gateway_txn_ref` duy nhất |
| Lưu vết không sửa được | `audit_event` chỉ INSERT, SELECT cho `app_role` + trigger từ chối sửa, xóa |
| Sự kiện không lệch dữ liệu | `domain_event` ghi trong giao dịch, phát SSE sau cam kết, nguồn của `Last-Event-ID` |
| Không gọi dịch vụ ngoài trong giao dịch | VNPay, LLM, S3, email là tác vụ hoặc bước ngoài giao dịch |
| AI không quyết định | RP-01 chỉ tạo I03; I04 luôn do ROM; RP-02 chỉ chuyển đơn sang chờ duyệt |

---

## 3. Hợp đồng API: quy tắc phải giữ

- Tiền tố `/api/v1`; camelCase; thời gian ISO 8601 có múi giờ; tiền là số nguyên đồng.
- Danh sách `{ items, meta: { total, page, pageSize } }`; ngoại lệ đã chốt ở `04` mục 1.
- Lỗi: Problem Details; `errors[]` chỉ có `code` và `field` (400) hoặc `target` (422), không `message`; mã cấp trên cùng và danh mục mã chi tiết ở `04` mục 4, phải khớp `frontend/packages/domain/src/errors.ts`.
- Bất đồng bộ: tạo đơn, duyệt, gia hạn trả 202 + `Location` + `Retry-After`; `GET /reservation-requests/{id}` luôn 200.
- SSE: chỉ `entity.updated`, `notification.created`.
- Hợp đồng đã đổi theo ERD ngày 11/12/2026: `04` mục 7 (C-74 đến C-82).
- Phép chiếu theo vai trò (`04` mục 5): khách không thấy tỷ lệ rủi ro, tên nhân viên, biển số trước khi nhận xe; khóa bí mật tích hợp không bao giờ trả về.
- 16 nhóm endpoint front-end đang dùng ngoài Phụ lục phải vào OpenAPI (`01` BE-C03).
- `/demo/*`, token cố định, `X-Active-Role` **không** có trong production; thay bằng module `test-support` chỉ nạp ở môi trường test.

---

## 4. Trạng thái tại 11/12/2026

### 4.1. Đã chốt

| Mã | Nội dung |
|---|---|
| D-01 | NestJS, Prisma, PostgreSQL ≥ 16, pg-boss; class-validator; Vitest + Testcontainers; `openapi-typescript` |
| D-02 | Mã ở `vehicleops-webapp/backend/`, ngoài workspace front-end |
| D-03 | Thay bởi C-74: UUID ở CSDL và API theo ERD; báo cáo đã sửa |
| D-04 | `POST /incidents/{id}/resolve`; mỗi sự cố tối đa một khiếu nại đang mở |
| D-05 | Miễn `If-Match` cho `PUT /inspections/{id}`, `PUT /inspections/{id}/sections/{group}`, lệnh tạo mới; bù bằng điều kiện trạng thái `IN_PROGRESS`, chỉ người lập, `Idempotency-Key` bắt buộc |
| D-06 | Quy trình OpenAPI như Mục 2 |
| Q-01 | Tiền thuê: ngày đủ 24 giờ × `daily_rate`; giờ lẻ (làm tròn lên) ≤ M thì × `hourly_rate`, không vượt `daily_rate`; > M thì tính thêm một ngày |
| Q-02 | Phí trễ: cùng công thức cho phần trễ sau ân hạn G phút, đơn giá theo Price Snapshot, không hệ số phạt |
| Q-04 | Hoàn tiền tự động qua API hoàn tiền VNPay (toàn phần hoặc một phần); `FAILED` thì báo ROM, ROM hoàn bằng chuyển khoản và ghi mã chứng từ; cọc tiền mặt hoàn tại quầy |
| ERD-01 | Giám đốc (`GIAM_DOC`) và ROM là hai vai trò; chỉ Giám đốc ghi tham số chính sách, tham số AI, văn bản điều khoản. ERD mới đã đồng bộ (`DIRECTOR`) |
| ERD-02 | `staff_account.staff_code` (tên theo ERD mới) dạng `NV-` + 4 chữ số, máy chủ cấp, không sửa |
| ERD-03 | Dự báo hai mức theo ERD mới: mỗi dòng có đúng một trong `vehicle_type` (mức loại xe) hoặc `model_id` (mức mẫu xe); API giữ dạng |
| ERD-04 | Thời điểm xóa ảnh giấy tờ là view: `max(settled_at)` của các đơn liên kết + thời hạn; hoãn khi còn khiếu nại chưa giải quyết |
| Quy tắc nguồn | 11/12/2026: lược đồ theo ERD (kèm Mapping, `schema.prisma`, SQL của nhóm), ưu tiên hơn quyết định trước; API và báo cáo chỉnh theo ERD khi cần (`04` mục 7); giữ bảng, cột kỹ thuật API, NFR cần; xung đột không giải được bằng chỉnh API, báo cáo thì báo nhóm (`10` mục 8); lỗi SQL (ERD-19, 21) nhóm xem lại |
| ERD-05 | Phương án A: một Price Snapshot mỗi đơn, không đổi; mỗi lần gia hạn thành công có một `rental_extension` (giờ trả cũ, mới, `extension_amount` = giá đã báo). Báo cáo đã sửa FR-32, US-28, UC-08, UC-11, TC-ORD-009 |
| ERD-08 | Theo ERD: mỗi chi nhánh đang hoạt động có đúng một ROM; `/branches` trả `manager`, thêm `PUT /branches/{id}/manager` (C-75); báo cáo đã sửa |
| Khác | Biên bản: chỉ người lập ghi được các nhóm thông tin |
| D-07, D-20 đến D-26 | Chốt ngày 12/12/2026 sau khi tham khảo Auth0, Okta, IETF OAuth WG, MDN Web Locks, OWASP, ICO; chi tiết ở `09` mục 2: kiểm phiên không cache; `consentDocuments[]`; login 200 `accessToken: null` khi chưa có vai trò; refresh nghiêm + Web Locks ở `api-client`; ROM xem chi nhánh mình phụ trách; SMTP qua biến môi trường; đổi mật khẩu sai 5 lần thu hồi phiên; không có 409 idempotency |

### 4.2. Còn mở (không chặn Phase 1 đến 3)

| Mã | Câu hỏi | Khuyến nghị hiện tại | Hạng mục |
|---|---|---|---|
| D-08 | Tham số chốt theo đơn và áp dụng tức thời (`05` mục 10); cách lưu theo ERD: đọc tham số tại mốc, không thêm cột hạn | Như bảng | WI-15 |
| D-09 | Xe mới ở `OUT_OF_SERVICE` rồi V01 | Có, như mock | WI-13 |
| D-10 | Refresh token 7 ngày (khách), 12 giờ (nội bộ) | Có | WI-06 |
| D-11 | Ngưỡng km cờ bảo dưỡng là hằng số hay tham số | Hằng số cấu hình | WI-28 |
| D-12 (Q-03) | Nhận xe sớm giải phóng phần lịch còn lại | Có | WI-23 |
| Q-05 | AC-13 "người trả xe" | Trả cả `customerName`, `returnedByName` | — |
| Q-06 | ROM duyệt đơn có chọn mẫu xe thay thế | Kiểm QT-02 | P3 |
| Q-08 | Rút đồng ý `AI_PERSONALIZATION` và điểm rủi ro | Bonus-Malus vẫn tính | WI-34 |
| Q-09 | Công thức KPI QT-18 | Theo FR-20 và mock | WI-33 |
| ERD-06 đến ERD-21 | Đã chỉnh API và báo cáo theo ERD (C-74 đến C-82, `04` mục 7, `10` mục 8). Còn: ERD-17 (`version`), ERD-14 (ODO), ERD-19, 21 (lỗi SQL, nhóm xem lại) | Chờ nhóm | 8 CONDITIONAL |
| R-09 | Lịch sử thống nhất thiếu 19.15, 19.17, 19.19, 19.23, 19.26 | Hỏi agent front-end | — |


### 4.3. Mức sẵn sàng

30 READY, 8 CONDITIONAL, 0 BLOCKED. Danh sách đầy đủ ở `08` cuối tệp.

---

## 5. Lộ trình và việc tiếp theo

| Phase | Nội dung | Hạng mục chính |
|---|---|---|
| P0 | Chốt hợp đồng: ghi phản hồi thực của mock cho mọi endpoint thành `docs/backend/shapes/*.json`; lập danh sách TC từ Phụ lục báo cáo | — |
| P1 | Nền tảng: dự án, CI, Docker Compose dev, Problem Details, `Clock`, giao dịch, OCC, idempotency, lưu vết, phân quyền, pg-boss (spike giao dịch), xác thực, `test-support` | WI-01 đến WI-08 |
| P2 | Tài khoản, chi nhánh, sự đồng ý, tham số, điều khoản, mẫu xe, xe, bảng giá | WI-09 đến WI-13 |
| P3 | Khả dụng, báo giá, hàng đợi giữ lịch, đơn thuê, chờ duyệt, hủy, gia hạn | WI-14 đến WI-18 |
| P4 | Hợp đồng, cọc, VNPay, IPN, đối soát, hoàn tiền, tiền mặt | WI-19 đến WI-21 |
| P5 | Tệp, biên bản, giao nhận, quyết toán, kiểm tra sẵn sàng | WI-22 đến WI-25 |
| P6 | Sự cố, khiếu nại, vi phạm, RP-01, bảo dưỡng, phân công | WI-26 đến WI-29 |
| P7 | Ca, Việc hôm nay, Hộp thư, thông báo, SSE, báo cáo, RP-02, dịch vụ ngoài | WI-30 đến WI-36 |
| P8 | Kiểu sinh từ OpenAPI ở front-end, E2E với back-end thật, đo NFR-08, bảo mật, triển khai, sao lưu | WI-37, WI-38 |

**Việc tiếp theo:** làm phần đã chốt theo `08` mục "Phạm vi làm trước" (P0, rồi P1 với 11 task P1-1 đến P1-11); điểm còn mở (ERD-14 ODO, ERD-17, ERD-19, ERD-21, hai lỗi `schema.prisma`, Q-09) nhóm chốt sau, không viết mã chờ; front-end, mock cập nhật theo C-74 đến C-82 trước P8. Đầu P1 làm spike WI-05 (đưa tác vụ pg-boss vào cùng giao dịch Prisma); nếu không được thì dùng bảng `pending_job` (R-02). Khi bắt đầu P1, đề xuất tạo `backend/CLAUDE.md` ngắn (tóm Mục 6 dưới đây) sau khi người dùng đồng ý.

Chuyển front-end sang back-end thật theo từng ứng dụng, khi mọi endpoint ứng dụng đó gọi đã xong (không trộn mock và back-end thật trong một ứng dụng); giữ `demo-api` cho demo báo cáo.

---

**Việc ngay ở phiên sau (V-1 đến V-6 đã xong 12/12/2026):** làm theo [11-viec-tiep-theo-d20-d26.md](11-viec-tiep-theo-d20-d26.md) (V-1 đến V-6: giới hạn sai mật khẩu khi đổi mật khẩu, OpenAPI và test cho đăng nhập chưa có vai trò, khóa refresh giữa các tab, câu phạm vi ROM, kiểm `consentDocuments[]`, dọn tài liệu). V-3 và V-4 cần người dùng duyệt vì sửa front-end và CLAUDE.md.

### 5.1. Tiến độ triển khai (12/12/2026)

Cập nhật sau `11-viec-tiep-theo-d20-d26.md`: V-1 (D-25, cột `password_check_failures`, migration `20261212000000_*`), V-2 (D-21), V-5 (D-20, `target` của `TERMS_VERSION_OUTDATED` là `consents[i].versionNo`), V-6 (dọn tài liệu) đã làm. `pnpm lint`, `typecheck` sạch; `pnpm test` 7 tệp, 73 test đạt trên PostgreSQL thật; snapshot OpenAPI không đổi. **V-3** (khóa `navigator.locks` ở `frontend/packages/api-client`, `refresh-lock.test.ts`) và **V-4** (câu phạm vi ROM ở `CLAUDE.md`, cả bản `DACN/CLAUDE.md`) đã làm sau khi được duyệt.

**Sửa trước P2 (review 12/12/2026):** ROM từng bị đặt `allBranches = true` trái D-23, C-75; đã sửa ở `auth.guard.ts` (chỉ Giám đốc, IT Admin có mọi chi nhánh), sửa test `access.test.ts` và thêm ca ROM Quận 1 bị chặn ở chi nhánh khác, phạm vi ROM bằng đúng các `RoleAssignment` `BRANCH_MANAGER` còn hiệu lực (C-75 không có trường quản lý riêng, nên đây là nguồn duy nhất). Còn lại: ca đơn one-way thấy ở cả hai chi nhánh nhận và trả làm khi có `rental_order` (P3).

**Ghi để làm sau (chưa sửa):**
- `assertOrigin` bỏ qua khi không có `Origin`: đã ghi chú lý do trong mã.
- Danh sách mật khẩu phổ biến mới khoảng 80 mục: trước khi chạy thật thay bằng danh sách khoảng 10 nghìn mục hoặc dịch vụ k-anonymity (HIBP).
- Đăng nhập đúng mật khẩu nhưng sai đối tượng (audience) bị tính là một lần sai: chặt hơn cần thiết nhưng an toàn, giữ nguyên.
- OpenAPI (làm cùng P2): khai báo phản hồi lỗi 400, 401, 403, 412, 422, 428, 429 và schema `ProblemDetails`; khai báo `security` bearer cho `/me`, `/me/password`, `/auth/switch-role`; khai báo header `ETag`, `If-Match` cho `PATCH /me` và cookie `refresh_token` cho `/auth/refresh`, `/auth/logout`. Hiện client sinh tự động chưa có kiểu cho lỗi.

Người dùng đã duyệt triển khai P0 còn thiếu và P1. Trạng thái: **IMPLEMENTED / AWAITING REVIEW** cho P1-1 đến P1-11; chưa review độc lập, snapshot OpenAPI chưa được duyệt, CI GitHub Actions mới viết và chưa chạy trên GitHub.

Kiểm chứng đã chạy (máy phát triển, PostgreSQL 16 thật trong Testcontainers): `pnpm lint` sạch; `pnpm typecheck` sạch; `pnpm test` 7 tệp, toàn bộ đạt (migration, spike pg-boss, xác thực, `/me`, phân quyền, đơn vị, hợp đồng OpenAPI); `tsc -p tsconfig.build.json` không sinh tệp `test-support`. Chưa chạy: migration trên Docker Compose dev, `pnpm db:migrate` bản build, chạy năm ứng dụng front-end với back-end thật (cần `VITE_API_PROXY_TARGET`, và front-end chưa đổi theo C-74 đến C-82).

| Task | Trạng thái | Bằng chứng |
|---|---|---|
| P0 (xác thực) | Một phần | `shapes/xac-thuc.md`; chưa có shape các nhóm khác, chưa có danh sách TC từ Phụ lục |
| P1-1 | IMPLEMENTED | `backend/`, `deploy/docker-compose.dev.yml`, `.github/workflows/backend.yml` |
| P1-2 | IMPLEMENTED | 3 migration; `migration.test.ts`: 59 bảng nghiệp vụ + 4 bảng kỹ thuật, trigger, view, `btree_gist` |
| P1-3 | IMPLEMENTED | `problem.ts`, `problem.filter.ts`, `unit.test.ts` |
| P1-4 | IMPLEMENTED | `database.ts`, `occ.ts`; T-08, T-09, thứ tự khóa, `app.staff_id` |
| P1-5 | DONE (spike) | tác vụ gửi trong giao dịch Prisma mất khi rollback; xem `09` R-02 |
| P1-6 | IMPLEMENTED | `idempotency.ts`; T-02, T-03, T-17, song song cùng khóa |
| P1-7 | IMPLEMENTED | `audit.ts`, T-26 (quyền CSDL và trigger) |
| P1-8 | IMPLEMENTED | `modules/identity`; T-17, T-24, AC-26 |
| P1-9 | IMPLEMENTED | `platform/access`, `auth.guard.ts`; T-10, NFR-01 |
| P1-10 | IMPLEMENTED | `src/test-support` |
| P1-11 | IMPLEMENTED, chờ duyệt snapshot | `openapi/openapi.json`, `contract.test.ts` |

Quyết định kỹ thuật trong phạm vi cho phép (`[PROPOSED]`, cần người review xác nhận):

- Tên vai trò NVVH trong CSDL là `NVVH` (ERD chưa đặt tên). Seed: mỗi chi nhánh đúng một ROM nên `rom-nvvh`, `gd-rom` quản lý chi nhánh riêng (Thủ Đức, Bình Thạnh), khác mock.
- `GET /terms-versions/current` thêm `consentDocuments[]`; `POST /auth/register` nhận `consents` (C-79). Front-end KH-01 chưa gửi dạng này.
- Tài khoản nội bộ chưa có vai trò dùng được: 200 với `accessToken: null`, không cookie.
- Vai trò đang dùng đọc từ phiên trong CSDL (front-end `switchRole` không đọc token mới). Phiên kiểm ở mọi yêu cầu, không cache (D-07). Không có thời gian châm chước 10 giây khi dùng lại refresh token: hai tab refresh cùng lúc có thể bị đăng xuất; đã bỏ đề xuất ở `06` mục 1 vì trái tiêu chí thu hồi.
- Thư (đặt lại mật khẩu, khóa tạm) gửi bằng tác vụ pg-boss qua `SMTP_URL` (env) cho tới WI-36; chưa có `integration_setting`. Tra cứu tài khoản đặt lại mật khẩu nằm trong tác vụ nên phản hồi 202 không phân biệt tài khoản có hay không.
- Đếm đăng nhập sai theo tài khoản (không theo mã định danh lạ); giới hạn theo IP làm ở Nginx (P8). Đổi mật khẩu `/me/password` đã giới hạn theo họ phiên: sai 5 lần thu hồi phiên (D-25, V-1).
- Chưa làm (ngoài "P1 chi tiết"): `/events/stream` (P7), `stored_file` (P5), tác vụ dọn `idempotency_record`, `refresh_session`, `domain_event` (P7, D-26); mã 409 cho khóa idempotency đang chạy đã bỏ hẳn (D-26). `domain_event` tạo sẵn nhưng chưa ai ghi.
- `AGENTS.md` ở gốc từng chứa lời nhắc tạo `AGENTS.md`; hiện không còn trong cây thư mục (không do phiên này xóa). Chưa tạo lại.

Việc tiếp theo: review P1 (nhất là bảo mật xác thực và snapshot OpenAPI), chạy thử với front-end sau khi front-end và mock đổi theo C-74 đến C-82, rồi bắt đầu P2 khi người dùng duyệt.

### 5.2. Tiến độ P2 (12/12/2026)

Người dùng duyệt bắt đầu P2. Trạng thái: **IMPLEMENTED / AWAITING REVIEW**, chưa review độc lập; snapshot OpenAPI vẫn chưa được duyệt. `pnpm lint`, `typecheck` sạch; `pnpm test` 11 tệp, 130 test đạt trên PostgreSQL thật. Chi tiết hình dạng phản hồi ở `shapes/p2.md`; xung đột mới ở `10` (ERD-22 đến ERD-24).

| Lát | Nội dung | Bằng chứng |
|---|---|---|
| 1. WI-09, WI-10 | Tài khoản nội bộ (mã `NV-` từ dãy `staff_code_seq`, khóa, mở khóa, gán vai trò, gửi liên kết đặt lại mật khẩu), chi nhánh (đúng một ROM, `PUT /branches/{id}/manager`) | `test/admin.test.ts` |
| 2. WI-11, WI-12 | Tham số chính sách và AI (bản ghi chỉ thêm, ràng buộc chéo, ngày hiệu lực), văn bản điều khoản (nháp, sửa, công bố hiệu lực từ hôm nay), sự đồng ý theo mục đích (C-79), `/audit-events` | `test/policy.test.ts` |
| 3, 4. WI-13 | Mẫu xe (C-80, hạng GPLX dẫn xuất), bảng giá và mức cọc, phương tiện, giấy tờ, V01, V14, V16 | `test/fleet.test.ts` |
| OpenAPI | Phản hồi lỗi `ProblemDetails`, `security` bearer và cookie, kiểm schema phản hồi P2 | `test/contract.test.ts` |

Sửa sau review P2 (12/12/2026): (1) đổi liên hệ hủy liên kết đặt lại, thu hồi phiên, báo email cũ, nhật ký che bớt; gán Giám đốc báo các Giám đốc khác; rủi ro còn lại ở `06` mục 1.1. (2) Dãy `staff_code_seq` đặt sau mã lớn nhất đang có (migration và dữ liệu mẫu) và có test tạo tài khoản sau dữ liệu mẫu. (3) Hàng đợi thư giữ tối đa 30 phút. (4) Giới hạn 3 liên kết đặt lại mỗi giờ mỗi tài khoản. (5) `vehicle.activated_at` thay cho suy luận từ lưu vết ở V01, V14. `pnpm test` 11 tệp, 130 test đạt.

Đã sửa trước khi vào P2: phạm vi chi nhánh của ROM (D-23). Chưa làm trong P2 (không có người dùng, hoặc chờ nhóm): `DELETE /accounts/{id}/role-assignments`; `PATCH /price-lists/{id}` (giao diện chỉ dùng POST; bảng giá không sửa tại chỗ); đổi chi nhánh quản lý của xe (trigger ERD-19, cần đơn one-way P3); `/customer-accounts` (P5); `/vehicles/{id}/timeline`, `/schedule` (P7); công bố điều khoản có hiệu lực ở tương lai (ERD-19, trả 422 `NOT_ELIGIBLE`); ACTIVE_ORDERS_EXIST khi rút đồng ý chỉ kiểm bằng truy vấn `rental_order`, chưa có test đơn thật (P3). Quyết định kỹ thuật `[PROPOSED]`: xe mới ở `OUT_OF_SERVICE`, V01 chỉ từ xe chưa từng khai thác (cột kỹ thuật `vehicle.activated_at`); mã mới `VIN_ALREADY_EXISTS` (giao diện cần thêm nhãn ở `errors.ts`); `If-Match` bắt buộc ở khóa, mở khóa, gán vai trò (giao diện hiện chưa gửi); biên mã của bảng giá là thời điểm hiệu lực; danh mục tham số chính sách bổ sung `HOLDBACK_RATE`, `HOLDBACK_DAYS`, `BUFFER_MINUTES`, `DOCUMENT_RETENTION_DAYS` theo báo cáo (mock chưa có); đã bỏ `ONE_WAY_FEE` cho tới P3 vì báo cáo không nêu miền.

### 5.3. Đồng bộ ERD trước P3 (12/12/2026): xong, chờ review

Nhóm đã cập nhật ERD, `02_integrity_constraints.sql`, `schema.prisma` (D-27 đến D-32 ở `09`). S-1 đến S-8 của [12-dong-bo-erd-12-12.md](12-dong-bo-erd-12-12.md) đã làm; `lint`, `typecheck` sạch, 141 test đạt trên PostgreSQL thật; snapshot OpenAPI đã cập nhật, chưa được duyệt. Việc tiếp theo sau khi review: P3.

### 5.4. P3 (bắt đầu 12/12/2026)

Chia ba lát, dừng review sau mỗi lát.

| Lát | Nội dung | Trạng thái |
|---|---|---|
| 1 | Công thức tiền, `GET /availability`, `POST /rental-orders/quote` (module `rental`), one-way (D-34) | Xong |
| 2 | Hàng đợi giữ lịch, `POST /rental-orders`, `GET /reservation-requests/{id}`, R01, R02, Price Snapshot, cọc D01, điểm rủi ro (D-35) | Xong |
| 3 | Danh sách, chi tiết đơn, duyệt (R03), từ chối (R04), hủy (R05), hết hạn giữ chỗ P, `cancellation-quote`, `rental-history` | Xong, chờ review. Chưa làm: hủy đơn đã cọc (D03, D04: P4), khách không đến R06 (P5), thông báo khách (P7) |
| Sau | Gia hạn (WI-16, WI-17): `/extend` và báo giá gia hạn làm cùng một lượt. `08` đang xếp chờ ERD-19; SQL mới của nhóm đã sửa `trg_rental_extension_after`, cần nhóm xác nhận để gỡ chặn | Chờ |

### 5.5. P4 không gồm VNPay (12/12/2026)

Người dùng quyết định **hoãn toàn bộ phần VNPay** (WI-19, WI-20: `POST /payments`, IPN, đối soát, hoàn tiền tự động, chuyển khoản qua cổng), hiện thực ở đợt sau; các phần khác làm trước.

| Phần | Trạng thái |
|---|---|
| Tiền mặt (WI-21): `GET, POST /shifts` tối thiểu, `POST /payments/cash` (D02), `GET /rental-orders/{id}/deposit`, hủy đơn đã cọc tiền mặt tại quầy (D03, D04), `GET /refunds` (module `finance`) | Xong, chờ review |
| Tệp và kho đối tượng (WI-22): `POST /uploads`, `GET /files/{id}`, dọn tệp tải dở; hợp đồng xem và chấp nhận | Xong, chờ review. Gắn tệp do người dùng tải vào nghiệp vụ (kiểm tồn tại, chữ ký tệp) làm ở P5 cùng biên bản |
| Thu công nợ, xóa nợ (D12, D14, D15) | Cùng phần quyết toán (P5) |
| Thu chuyển khoản tại quầy (cần mã tham chiếu, giao diện chưa có ô nhập) | Chờ cùng đợt thanh toán trực tuyến |

### 5.6. P5 (bắt đầu 12/12/2026)

Chia năm lớp, dừng review sau mỗi lớp.

| Lớp | Nội dung | Trạng thái |
|---|---|---|
| 1 | Lập biên bản: V02 (giữ xe khi còn cách giờ nhận không quá khoảng đệm đã chốt trên đơn), K01, sáu nhóm, K02, K03, K06 (cả khi hủy đơn), báo quản lý, `GET /inspections/{id}`, gắn và xem ảnh, kiểm nội dung tệp | Xong, chờ review |
| 2 | Trước giao xe: khách tại quầy, giấy tờ tùy thân, xác minh người thuê, `handover-readiness` | Xong, chờ review (D-40) |
| 3 | Giao xe: K04 bàn giao (chữ ký) kéo V04, R07; R06 khách không đến | Xong, chờ review |
| 4 | Nhận lại: `/return` (R10, R11, V05), R09, phí trễ, K04 nhận lại, K05, diff, K07, yêu cầu lập lại, R12, D05 đến D07, D09, R13 | Xong, chờ review |
| 5a | Công nợ: D12, D14, D15, `GET /deposits`, `/deposits/{id}` | Xong, chờ review |
| 5b | Quay vòng: chỉ số, V07, V08, C1 đến C6, V09, V10, V13 | Xong, chờ review (D-44) |
| 5c | Đổi xe (V03) | Chưa |

Lớp 2 theo D-40: `GET, POST /customer-accounts`, `POST .../identity-documents`, `GET /rental-orders/{id}/handover-readiness`, sửa TN-06 và mock. Cần biến `IDENTITY_DOC_KEY`. `[PROPOSED]`: GPLX hạng A1, A, A2 không bắt buộc `expiresAt`; mặt sau giấy tờ là một dòng `identity_document` riêng; chỉ xét giấy tờ chụp cho chính đơn đó. Chưa làm: màn TN-06 vẫn bắt ảnh GPLX cả với xe gắn máy (cần `requiredLicenseClass` của C-80 ở front-end, làm ở P8).

`[PROPOSED]` ở lớp 5b: `POST /readiness-checks` nhận `checks.C1` đến `checks.C6` và `energyLevel` (dạng mock, khóa viết hoa); `PATCH /readings` chỉ lưu số km, mức năng lượng ghi vào lưu vết; C4 bỏ qua vi phạm giao thông; C5 tạm tính là xe không còn lệnh bảo dưỡng đang mở (cờ chuỗi lệnh chạm L và đến hạn làm ở P6); V08, V10 lập lệnh `INTERNAL` chưa giữ lịch bảo dưỡng; V13 quét mỗi giờ, chưa đánh dấu đơn cần đổi xe.

`[PROPOSED]` cho D-45: khách không tự hủy đơn đã trả tiền thuê (hủy tại quầy, 422 `RENTAL_FEE_PAID`); ROM hủy thì tiền chi từ két của ca mở gần nhất tại chi nhánh nhận, ghi nhận theo người của ca. **Nhóm xác nhận hai điểm này.**

`[PROPOSED]` ở lớp 5a: `POST /payments/cash` nhận `purpose: DEBT` (như giao diện), trả `debtAmount` còn lại; D14 và R13 do tác vụ quét mỗi phút làm, không làm ngay trong lệnh thu; công nợ ở mọi phản hồi là phần còn lại; `debtSince` lấy từ lưu vết; nhắc nợ để P7.

`[PROPOSED]` ở lớp 4:

- Quyết toán theo báo cáo, khác mock: trả xe không hư hỏng vẫn giữ cọc dự phòng (BR-P05, D06); mock hoàn đủ. D10 không dùng vì tỷ lệ giữ luôn từ 10% trở lên.
- Hư hỏng phát hiện ở K05 chỉ tạo sự cố, chưa trừ tiền (chờ ROM quyết định ở P6). Theo D-43: còn sự cố mở thì D06 giữ toàn bộ số dư và D09 chờ. D08, D13 (khấu trừ khi ROM duyệt, T-52, T-53) làm ở P6 cùng I04.
- K07 nhận cả biên bản đang `IN_PROGRESS` đã báo quản lý (đủ sáu nhóm), vì giao diện báo quản lý ngay sau khi khách phản đối.
- Sự cố do Hệ thống ghi có `severity`, `priority` = `UNASSESSED` (hai cột bắt buộc, chưa ai đánh giá).
- Phí trễ là khoản `order_charge` loại `OTHER`; hiện đây là nguồn `OTHER` duy nhất.
- Chưa làm: phí bù năng lượng và phụ kiện (BR-P08) vì chưa có biểu phí; thu công nợ và D12, D14, D15 (lớp 5).

D-42 đã làm: `POST /payments/cash` thêm `RENTAL`, `CHARGE`; guard `RENTAL_FEE_NOT_PAID`; `rentalFeeDue` ở đơn và bảng quyết toán; `handover-readiness` thêm `RENTAL_FEE_PAID`. Phí trễ vẫn tạo lúc nhận lại xe (R10, R11) để khách trả được tại quầy trước khi ký biên bản. T-50 (phí gia hạn) chờ gia hạn (WI-16).

**Cần nhóm chốt: hoàn tiền thuê khi đơn bị hủy sau khi đã thu.** D-42 không nêu. Hiện hủy đơn đã thu tiền thuê bị từ chối 422 `RENTAL_FEE_PAID` và R06 bỏ qua đơn đó, nên khách đã trả tiền mà không giao được xe (giấy tờ không đạt, không đồng ý biên bản) chưa hủy được. Đề xuất: hoàn đủ tiền thuê tại quầy bằng giao dịch đảo (`reversal_of_payment_id`), tiền cọc vẫn theo chính sách hủy.

`[PROPOSED]` ở lớp 3: `POST /inspections/{id}/confirm` mới nhận biên bản bàn giao (nhận lại trả 409 tới lớp 4); tệp chữ ký được kiểm trước giao dịch bằng guard; R06 bỏ qua đơn khách đã tới quầy theo D-41. Phần còn lại của D-41 làm ở P7 (WI-30): hiện đơn ở Việc hôm nay "Quá giờ nhận, đang làm thủ tục" và đưa vào Hộp thư ROM khi chạm giờ nhận của đơn kế tiếp trên cùng xe (T-47, nửa sau T-44).

`[PROPOSED]` ở lớp 1: số ảnh tối thiểu theo TN-12 (ODO 1, ngoại thất 4, mục hư hỏng cần ghi chú và ảnh), không bắt mọi nhóm có ảnh; ảnh gắn theo nhóm; ý kiến và cờ báo quản lý lưu ở `inspection_item` `XAC_NHAN_KHACH` (ERD-14); `type` và `pickupInspectionId` theo C-78 (front-end, mock còn dùng `HANDOVER`); tệp ở `PENDING_UPLOAD` tới khi K02 đọc và tính checksum; mã mới `INSPECTION_ALREADY_EXISTS`, `ODOMETER_BELOW_PICKUP`, `FILE_NOT_UPLOADED`, `FILE_TYPE_MISMATCH` (giao diện cần thêm nhãn ở `errors.ts`).

## 6. Nguyên tắc làm việc

### 6.1. Quy trình

- **Khảo sát trước khi quyết định.** Đọc mã và tài liệu thực tế; không giả định README hay CLAUDE.md luôn đúng; không tuyên bố đã đọc khi chưa đọc; nêu rõ phần chưa kiểm tra.
- **Lập kế hoạch và triển khai là hai giai đoạn.** Chỉ triển khai sau khi người dùng phê duyệt rõ ràng phạm vi đó.
- **Không tự sửa** báo cáo, ERD, draw.io, front-end, mock hay hợp đồng API để tài liệu "trông đồng nhất". Phát hiện vấn đề thì ghi nhận, phân tích ảnh hưởng, đề xuất, chờ duyệt.
- **Không dừng toàn bộ vì một điểm chưa chốt.** Làm tiếp phần độc lập; đánh dấu READY, CONDITIONAL, BLOCKED ở mức hạng mục, không chặn cả module.
- Chỉ hỏi người dùng khi câu trả lời ảnh hưởng thật tới kiến trúc, nghiệp vụ, bảo mật hoặc hợp đồng API; không hỏi điều tìm được trong repo.
- Mâu thuẫn mới: ghi vào `01` (ngoài ERD) hoặc `10` (ERD); khi chốt thì cập nhật đúng tệp liên quan, không viết lại toàn bộ.
- Không đánh dấu hoàn thành phần chưa kiểm chứng. Không dùng nhận xét chung chung ("bảo đảm bảo mật", "tối ưu hiệu năng") nếu không có biện pháp và tiêu chí kiểm tra cụ thể.

### 6.2. Thứ tự ưu tiên

1. Đúng nghiệp vụ. 2. Toàn vẹn dữ liệu. 3. Bảo mật. 4. Tương thích API. 5. Dễ bảo trì. 6. Đơn giản. 7. Hiệu năng vừa đủ yêu cầu. 8. Mở rộng có căn cứ.

### 6.3. Nguồn và xử lý mâu thuẫn

Nhãn: `[REPORT]`, `[API]`, `[SOURCE]`, `[FIGMA]`, `[DECISION]`, `[PROPOSED]`, `[UNCONFIRMED]`, `[BEST_PRACTICE]`.

- Báo cáo quyết định phạm vi và nghiệp vụ; đặc tả API quyết định hợp đồng; lịch sử thống nhất ghi thay đổi đã duyệt; front-end thực tế quyết định yêu cầu tương thích; mock là bằng chứng hành vi; best practice chỉ bổ sung cách làm, không đổi nghiệp vụ.
- Không áp thứ tự ưu tiên máy móc. Khi mâu thuẫn: xác định yêu cầu thật, kiểm quyết định mới nhất, xét ảnh hưởng API và front-end, đề xuất, đánh dấu chưa duyệt, làm tiếp phần độc lập.
- Không mở lại quyết định đã thống nhất nếu không có lý do kỹ thuật, bảo mật hoặc nghiệp vụ rõ ràng.
- Lược đồ: ERD (kèm Mapping, `schema.prisma`, SQL của nhóm) ưu tiên hơn quyết định trước; API và báo cáo chỉnh theo ERD khi cần (nhóm chốt 11/12/2026). Xung đột không giải được bằng chỉnh API, báo cáo (ví dụ bỏ OCC) thì ghi vào `10` và báo nhóm; sửa báo cáo thì sao lưu trước và biên dịch lại.
- Hành vi của mock hay front-end trái báo cáo mà chưa được duyệt thì không coi là yêu cầu chính thức.

### 6.4. Kiến trúc

- KISS, YAGNI, DRY hợp lý, SOLID khi có giá trị thực tế, explicit hơn implicit, gắn kết cao, phụ thuộc thấp, an toàn mặc định, lỗi thì an toàn, toàn vẹn CSDL trước.
- Không áp pattern chỉ vì phổ biến. Mỗi công nghệ mới phải nêu: yêu cầu phục vụ, vì sao cần, phương án khác, đánh đổi.
- Không tạo repository tổng quát, interface cho service chỉ có một hiện thực, factory, strategy, adapter khi chưa có nhu cầu. Ngoại lệ có căn cứ: adapter LLM và cổng thanh toán.
- Controller không chứa nghiệp vụ. Tách rõ: miền (bảng FSM, hàm thuần tính tiền), ứng dụng (service theo lệnh), lưu trữ (truy vấn của module), tích hợp (adapter), HTTP (controller, DTO), nền (tác vụ).
- Không expose entity ORM ra API; DTO tách khỏi ORM để đổi schema không phá hợp đồng.
- Không chạy hai schema song song, không feature flag chọn giữa hai thiết kế dữ liệu, không cột, bảng hay quan hệ dự phòng, không viết migration cho schema chưa duyệt.

### 6.5. Mã nguồn

**Không tạo mã thừa:** dead code, import, dependency hay export không dùng; placeholder service; interface, class rỗng; wrapper chỉ chuyển tiếp; tiện ích dùng một lần; abstract base class không cần; endpoint không có yêu cầu; feature flag không mục đích; DTO, validation, quy tắc nghiệp vụ trùng lặp; boilerplate không dùng; mã cho Phase sau; TODO vô nghĩa. Mỗi tệp và dependency phải có lý do tồn tại.

**Comment:** mã tự giải thích bằng tên và kiểu. Không comment lặp lại mã (`// Get user by ID`, `// Update status`, `// Constructor`...), không banner phân đoạn, không JSDoc cho mọi hàm. Chỉ comment để giải thích **vì sao**: quyết định không hiển nhiên, bất biến nghiệp vụ, mã BR hoặc chuyển trạng thái cần truy vết, ranh giới giao dịch, thứ tự khóa, ràng buộc bảo mật, đặc thù nhà cung cấp, cách làm tương thích, đánh đổi ảnh hưởng bảo trì. Ví dụ hợp lệ:

```ts
// Recheck availability inside the transaction to prevent double booking.
// BR-S14: The incident reporter must not approve their own proposal.
```

Cần nhiều comment cho một hàm đơn giản thì sửa cấu trúc hàm.

**Đặt tên:** tiếng Anh nhất quán trong mã; giữ nguyên enum và mã nghiệp vụ đã chốt (`IN_PROGRESS`, `R05`, `GIAM_DOC`...); tài liệu tiếng Việt; không dùng `Manager`, `Helper`, `Utils`, `CommonService` khi đặt được tên theo trách nhiệm; không đổi tên trường theo sở thích.

**Dependency:** ưu tiên thư viện chuẩn → tính năng framework → dependency đã có → dependency mới thật cần. Không tự viết lại cơ chế bảo mật hay mật mã. Dependency mới phải nêu nhu cầu, lợi ích, phương án khác, chi phí bảo trì, ảnh hưởng bảo mật. Không cài hai thư viện cùng việc.

**Xử lý lỗi:** không nuốt exception, không catch rỗng, không trả thành công giả, không bỏ qua lỗi CSDL, không thử lại vô hạn, không catch rồi throw lại vô ích, không dùng exception thay luồng điều khiển thông thường. Phân biệt lỗi validation, phân quyền, nghiệp vụ, hạ tầng, dịch vụ ngoài. Không trả stack, SQL, tên ràng buộc, khóa bí mật cho client.

**Log:** JSON có `requestId`; không log thân yêu cầu mặc định; không log token, mật khẩu, số giấy tờ, khóa bí mật, URL ký sẵn, prompt chứa dữ liệu cá nhân. Log vận hành tách khỏi `audit_event`.

### 6.6. Kiểm thử

- Kiểm theo rủi ro và bất biến, không chạy theo phần trăm độ phủ.
- Giao dịch, ràng buộc, đồng thời, idempotency phải kiểm trên **PostgreSQL thật**; không dùng CSDL giả để khẳng định tính đúng đồng thời.
- Mỗi dòng bảng FSM có một ca hợp lệ; mỗi cặp (trạng thái, lệnh) không có trong bảng có một ca 409.
- Phản hồi trong test tích hợp được kiểm theo `openapi.json`.
- Kịch bản bắt buộc T-01 đến T-32 ở `07` mục 2 (tranh xe cuối, idempotency, rủi ro mọi kênh, hai người cùng xác nhận, thiếu và cũ `If-Match`, truy cập chéo khách và chi nhánh, tách biệt nhiệm vụ, IPN sai chữ ký, sai tiền, lặp, đến muộn, mất phản hồi sau cam kết, worker dừng giữa chừng, AI quá hạn, chính sách đổi sau khi đơn chốt, xung đột ngoại tuyến, quyền xem tệp, biên bản đã xác nhận, khóa tài khoản khi phiên còn hạn, tác vụ định thời chạy cùng thao tác người dùng, lưu vết bất biến, gia hạn hai lần, trigger chốt chặn của nhóm, sự cố ghi muộn sau đổi chi nhánh, điều khoản chờ hiệu lực, hoàn tiền thủ công sau VNPay lỗi).
- Test harness chỉ ở môi trường test; không đưa vào production.

### 6.7. Sẵn sàng cho thay đổi ERD

- ERD chưa phải schema cuối; mọi sơ đồ, schema phụ thuộc quyết định chưa chốt ghi DRAFT.
- Khi ERD mới được chốt: so với bản đã dùng → đối chiếu báo cáo và lịch sử thống nhất → cập nhật `10` → phân tích ảnh hưởng (API, front-end, CSDL, quy tắc, test) → chỉ sửa tài liệu bị ảnh hưởng → xác nhận lại hạng mục CONDITIONAL, BLOCKED → được duyệt mới sửa `schema.prisma`, migration.
- Chưa có dữ liệu thật thì sửa migration gốc, không thêm migration trung gian. Có dữ liệu cần giữ thì lập kế hoạch migration, backfill, kiểm tra và khôi phục.
- Không triển khai đồng thời hai phương án để dự phòng.

### 6.8. Mỗi Phase phải có

Mục tiêu; phạm vi; ngoài phạm vi; phụ thuộc; module; thực thể; endpoint; quy tắc nghiệp vụ; tệp dự kiến tạo hoặc sửa; test; tiêu chí chấp nhận đo được; rủi ro; Definition of Done. Task đủ nhỏ để làm và review độc lập, không chia vụn.

### 6.9. Tự rà soát trước khi bàn giao

- **Kiến trúc:** có module, dependency, abstraction thừa không? Có phụ thuộc vòng không?
- **CSDL:** có thể đặt trùng xe không? Race condition? Ranh giới giao dịch sai? Thiếu ràng buộc, chỉ mục? Tiền có thể lệch không?
- **API:** có endpoint lệch hợp đồng, thiếu trường front-end cần, đổi enum, mã lỗi, header? Có endpoint không cần?
- **Bảo mật:** truy cập chéo chi nhánh hay khách? Vượt FSM? Tự duyệt việc bị cấm? Giả mạo thanh toán? Lộ dữ liệu cá nhân?
- **Tích hợp front-end:** năm ứng dụng còn chạy? Polling, SSE, ngoại tuyến, tải tệp còn tương thích? Có thay đổi buộc viết lại front-end?
- **Bảo trì:** có mã thừa, trùng lặp? Có giảm độ phức tạp được mà không mất yêu cầu? Phase có làm độc lập được?

Không che giấu rủi ro; không tuyên bố mọi vấn đề đã xử lý.

### 6.10. Câu chốt

Plan thoroughly. Implement minimally. Preserve contracts. Verify assumptions. Avoid unnecessary code. Triển khai xong một phạm vi thì dừng, báo cáo và chờ duyệt phạm vi tiếp theo.
