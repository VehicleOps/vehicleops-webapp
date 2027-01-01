# VehicleOps back-end: tổng hợp kế hoạch và nguyên tắc làm việc

Cập nhật: 12/12/2026 (đang ở P5, commit `0f80fd6`). Bàn giao cho agent khác: `HANDOFF.md`, `AGENTS.md` ở gốc. Tệp này là điểm vào duy nhất để tiếp tục ở phiên khác. Nội dung chi tiết nằm ở các tệp `01` đến `10` cùng thư mục; tệp này tóm tắt trạng thái, quyết định và nguyên tắc, và chỉ đường tới chi tiết.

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
- Front-end đã xong với mock và có test: 307 ca đơn vị (4 bỏ qua), 114/114 E2E, PWA (lần chạy 12/12/2026).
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

## 4. Quyết định và câu hỏi mở (ghi ngày 11/12/2026; quyết định mới hơn ở `09`)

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
| Q-09 | Chốt ngày 13/12/2026 (`09`, mục Q-09): doanh thu KPI QT-18 là tiền thuê đã chốt của đơn đã giao cộng phí gia hạn và phí trễ, theo ngày tạo đơn; không tính cọc và tiền đền bù |

### 4.2. Còn mở (không chặn Phase 1 đến 3)

| Mã | Câu hỏi | Khuyến nghị hiện tại | Hạng mục |
|---|---|---|---|
| D-08 | Tham số chốt theo đơn và áp dụng tức thời (`05` mục 10); cách lưu theo ERD: đọc tham số tại mốc, không thêm cột hạn | Như bảng | WI-15 |
| D-09 | Xe mới ở `OUT_OF_SERVICE` rồi V01 | Có, như mock | WI-13 |
| D-10 | Refresh token 7 ngày (khách), 12 giờ (nội bộ) | Có | WI-06 |
| D-11 | Ngưỡng km cờ bảo dưỡng là hằng số hay tham số | Hằng số cấu hình | WI-28 |
| D-12 (Q-03) | Nhận xe sớm giải phóng phần lịch còn lại | Có | WI-23 |
| Q-05 (đã chốt 01/01/2027) | AC-13 "người trả xe" | Người mang xe tới trả: `returnedByName` (ghi khi khác khách); khách là `customerName`; nhân viên nhận là `receivedByName` | — |
| Q-06 | ROM duyệt đơn có chọn mẫu xe thay thế | Kiểm QT-02 | P3 |
| Q-08 | Rút đồng ý `AI_PERSONALIZATION` và điểm rủi ro | Bonus-Malus vẫn tính | WI-34 |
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

### Trạng thái hiện tại (12/12/2026)

| Phase | Trạng thái |
|---|---|
| P0 | Một phần: chỉ có shape nhóm xác thực và P2; chưa lập danh sách TC từ Phụ lục |
| P1, P2 | Đã commit; chưa review độc lập |
| P3 | Đã commit, trừ gia hạn (WI-16, WI-17); chưa review |
| P4 | Đã commit, trừ VNPay (WI-19, WI-20, hoãn); chưa review |
| P5 | Lớp 1 đến 5b đã commit. Lớp 5c và các sửa đổi sau review độc lập ngày 13/12/2026 còn trong bản làm việc |
| P6 | Lớp 2, WI-26 một phần. Đã triển khai I01 đến I03 và tra cứu sự cố, đề xuất trong bản làm việc, chờ review |
| P7, P8 | Chưa |

Việc tiếp theo và điểm chưa xác minh: `HANDOFF.md`.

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
- `AGENTS.md` ở gốc từng chứa lời nhắc tạo `AGENTS.md`; đã được tạo lại ngày 12/12/2026.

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

Chia năm lớp. Lớp 1 đến 5b đã đẩy lên Git (`3bd4b38`, `0f80fd6`), CI đạt. Đã review độc lập P5 ngày 13/12/2026. Kết quả kiểm tra các sửa đổi sau review ở HANDOFF mục 5.

| Lớp | Nội dung | Trạng thái |
|---|---|---|
| 1 | Lập biên bản: V02 (giữ xe khi còn cách giờ nhận không quá khoảng đệm đã chốt trên đơn), K01, sáu nhóm, K02, K03, K06 (cả khi hủy đơn), báo quản lý, `GET /inspections/{id}`, gắn và xem ảnh, kiểm nội dung tệp | Xong |
| 2 | Trước giao xe: khách tại quầy, giấy tờ tùy thân, xác minh người thuê, `handover-readiness` | Xong (D-40) |
| 3 | Giao xe: K04 bàn giao (chữ ký) kéo V04, R07; R06 khách không đến | Xong |
| 4 | Nhận lại: `/return` (R10, R11, V05), R09, phí trễ, K04 nhận lại, K05, diff, K07, yêu cầu lập lại, R12, D05 đến D07, D09, R13 | Xong |
| 5a | Công nợ: D12, D14, D15, `GET /deposits`, `/deposits/{id}` | Xong |
| 5b | Quay vòng: chỉ số, V07, V08, C1 đến C6, V09, V10, V13 | Xong (D-44) |
| 5c | Đổi xe (V03), V06 ngưng khai thác xe đang thuê, tác vụ xóa ảnh giấy tờ (BR-P13) | Đã triển khai |

Lớp 5c theo D-46. QT-14 chuyển lịch giữ cùng khoảng đệm, hủy biên bản cũ và báo khách. Máy chủ ghi mẫu và biển số vào biên bản mới. V06 liên kết sự cố đang mở của đúng xe và lượt thuê khi có `incidentId`. Khi chỉ có lý do, V06 tạo sự cố `VEHICLE_LOST` ở `RECORDED` trong cùng giao dịch theo TC-VEH-007. BR-P13 quét mỗi 24 giờ, dùng `deleted_at` theo ràng buộc `stored_file`. Khi chưa cấu hình số ngày, dùng mặc định từ danh mục chính sách cho đơn đã tất toán và hết khiếu nại.

D-47 và D-48 bổ sung xác nhận thu hồi sau V06 và kiểm phiên bản GD-03 đã ký theo danh sách cấu hình. Xem checklist phát hành trong 08. Căn cứ xe không giao được gồm trạng thái xe, hạn giấy tờ đến ngày trả và phản đối biên bản đã báo ROM.

Rà soát P5 ngày 12/12/2026 trong bản làm việc. Khi nhiều đơn có lịch khác nhau trên cùng xe, K01 bàn giao, V04 và V03 đối chiếu đơn trong lần V02 gần nhất. Sau khi ROM xác nhận thu hồi, V16 bị chặn trong lúc chờ V05 theo D-47. Xe mất chưa thu hồi vẫn có thể thanh lý theo TC-VEH-017. Phụ lục TC-VEH-044 đã ghi R11 cho đơn `OVERDUE` khi đối chiếu lại ngày 13/12/2026.

Lớp 2 theo D-40: `GET, POST /customer-accounts`, `POST .../identity-documents`, `GET /rental-orders/{id}/handover-readiness`, sửa TN-06 và mock. Cần biến `IDENTITY_DOC_KEY`. `[PROPOSED]`: GPLX hạng A1, A, A2 không bắt buộc `expiresAt`; mặt sau giấy tờ là một dòng `identity_document` riêng; chỉ xét giấy tờ chụp cho chính đơn đó. Chưa làm: màn TN-06 vẫn bắt ảnh GPLX cả với xe gắn máy (cần `requiredLicenseClass` của C-80 ở front-end, làm ở P8).

`[PROPOSED]` ở lớp 5b: `POST /readiness-checks` nhận `checks.C1` đến `checks.C6` và `energyLevel` (dạng mock, khóa viết hoa); `PATCH /readings` chỉ lưu số km, mức năng lượng ghi vào lưu vết; C4 bỏ qua vi phạm giao thông; C5 tạm tính là xe không còn lệnh bảo dưỡng đang mở (cờ chuỗi lệnh chạm L và đến hạn làm ở P6); V08, V10 lập lệnh `INTERNAL` chưa giữ lịch bảo dưỡng; V13 quét mỗi giờ.

[PROPOSED] Trong P5, V08 và V10 chưa có lịch kết thúc bảo dưỡng nên tra cứu xe trống và phân bổ đơn loại xe đang ở `MAINTENANCE`. Khi P6 có lịch bảo dưỡng, cần xét khoảng thời gian theo BR-S01 và BR-S02. R05 và R06 xử lý V13 ngay trong giao dịch nếu giấy tờ xe giữ cho đơn vừa hết hạn. V13 ghi danh sách đơn cần đổi xe vào lưu vết và tạo thông báo tham chiếu từng đơn cho quản lý chi nhánh. Thao tác đổi xe thuộc lớp 5c.

`[PROPOSED]` D-45 đã triển khai trong bản làm việc. Khách đã trả tiền thuê phải hủy tại quầy (422 `RENTAL_FEE_PAID`). NVVH hủy thì hoàn ngay từ ca của mình. ROM hủy thì khoản thuê chuyển `REFUND_PENDING` cho đến khi NVVH chi tại quầy. Xem 09 D-45 và 14 F-27.

`[PROPOSED]` ở lớp 5a: `POST /payments/cash` nhận `purpose: DEBT` (như giao diện), trả `debtAmount` còn lại; D14 và R13 do tác vụ quét mỗi phút làm, không làm ngay trong lệnh thu; công nợ ở mọi phản hồi là phần còn lại; `debtSince` lấy từ lưu vết; nhắc nợ để P7.

`[PROPOSED]` ở lớp 4:

- Quyết toán theo báo cáo, khác mock: trả xe không hư hỏng vẫn giữ cọc dự phòng (BR-P05, D06); mock hoàn đủ. D10 không dùng vì tỷ lệ giữ luôn từ 10% trở lên.
- Hư hỏng phát hiện ở K05 chỉ tạo sự cố, chưa trừ tiền (chờ ROM quyết định ở P6). Theo D-43: còn sự cố mở thì D06 giữ toàn bộ số dư và D09 chờ. D08, D13 (khấu trừ khi ROM duyệt, T-52, T-53) làm ở P6 cùng I04.
- Báo quản lý chốt lại biên bản qua K02. K07 chỉ áp dụng cho biên bản nhận lại ở `RECORDED` đã báo quản lý.
- Sự cố do Hệ thống ghi có `severity`, `priority` = `UNASSESSED` (hai cột bắt buộc, chưa ai đánh giá).
- D-42 dùng `order_charge` loại `OTHER` cho cả tiền thuê và phí trễ. Theo `rental-fee.ts`, khi `actual_pickup_at` còn trống hoặc `created_at` trước `actual_pickup_at`, khoản này là tiền thuê. Khoản `OTHER` tạo từ thời điểm bàn giao trở đi là phí trễ.
- Chưa làm: phí bù năng lượng và phụ kiện (BR-P08) vì chưa có biểu phí.

D-42 đã làm: `POST /payments/cash` thêm `RENTAL`, `CHARGE`; guard `RENTAL_FEE_NOT_PAID`; `rentalFeeDue` ở đơn và bảng quyết toán; `handover-readiness` thêm `RENTAL_FEE_PAID`. Phí trễ vẫn tạo lúc nhận lại xe (R10, R11) để khách trả được tại quầy trước khi ký biên bản. T-50 (phí gia hạn) chờ gia hạn (WI-16).

`[PROPOSED]` D-49 xử lý xe mất không thu hồi được ở P6 cùng I04. Chưa triển khai trong P5.

`[PROPOSED]` ở lớp 3: tệp chữ ký được kiểm trước giao dịch bằng guard; R06 bỏ qua đơn khách đã tới quầy theo D-41. Phần còn lại của D-41 làm ở P7 (WI-30): hiện đơn ở Việc hôm nay "Quá giờ nhận, đang làm thủ tục" và đưa vào Hộp thư ROM khi chạm giờ nhận của đơn kế tiếp trên cùng xe (T-47, nửa sau T-44).

`[PROPOSED]` ở lớp 1: số ảnh tối thiểu theo TN-12 (ODO 1, ngoại thất 4, mục hư hỏng cần ghi chú và ảnh), không bắt mọi nhóm có ảnh; ảnh gắn theo nhóm; ý kiến và cờ báo quản lý lưu ở `inspection_item` `XAC_NHAN_KHACH` (ERD-14); `type` và `pickupInspectionId` theo C-78 (front-end, mock còn dùng `HANDOVER`); tệp ở `PENDING_UPLOAD` tới khi K02 đọc và tính checksum; mã mới `INSPECTION_ALREADY_EXISTS`, `ODOMETER_BELOW_PICKUP`, `FILE_NOT_UPLOADED`, `FILE_TYPE_MISMATCH` (giao diện cần thêm nhãn ở `errors.ts`).

### 5.7. P6 lớp 1 (13/12/2026)

Phạm vi được duyệt là lớp đầu về sự cố. Đã làm `POST /incidents` (I01), `GET /incidents` và `GET /incidents/{id}`. Tạo mới bắt buộc `Idempotency-Key`, nhận UUID do thiết bị sinh khi ngoại tuyến. Khi phát lại phải dùng cùng khóa và cùng nội dung. Kiểm tối đa sáu ảnh đúng chủ và loại, đọc kho trước giao dịch, ghi checksum cùng sự cố và lưu vết. Hạn xác minh lấy V có hiệu lực lúc ghi. Xem `backend/test/incident.test.ts` và HANDOFF mục 5.

Khách báo trên đơn của mình ở `IN_PROGRESS` hoặc `OVERDUE`. NVVH ghi nhận và tra cứu trong phạm vi chi nhánh. ROM chỉ tra cứu trong lớp này. Không ghi vi phạm giao thông qua I01 trực tiếp. Không đổi lược đồ, không thêm xử lý tiền hoặc D-49.

`[PROPOSED]` Theo TN-16, NVVH chỉ nhập xe thì hệ thống tìm lượt thuê đang mở, không có thì ghi sự cố riêng của xe. Nếu chỉ rõ đơn, chấp nhận thêm `RETURNED` và `OPERATIONALLY_CLOSED` để ghi từ TN-13. Khách xem sự cố của đơn mình và chỉ thấy ảnh do mình tải. Nhân viên xem ảnh theo chi nhánh sự cố. Mốc xảy ra mặc định là lúc máy chủ ghi, kể cả khi đồng bộ ngoại tuyến. Cần xác nhận trước khi mở rộng sang ghi nhận muộn.

### 5.8. P6 lớp 2 (13/12/2026)

NVVH xác minh bằng `POST /incidents/{id}/verify` với `If-Match`. I02 ghi ảnh bổ sung, bản gốc `findings` trong lưu vết và tác vụ `rp01.propose` cùng giao dịch. Theo D-50, chỉ chi tiết sự cố của NVVH và ROM đúng phạm vi trả kết quả xác minh. Nhật ký HT-10 và GD-04 không xuất payload.

Worker tính mức nền D-51, lọc mô tả và kết quả xác minh trước khi gọi mô hình ngoài giao dịch. Bản đầu vào đã lọc được lưu ở `ai_proposal.input_snapshot`. Khi tắt AI, thiếu cấu hình, quá hạn, đầu ra sai lược đồ hoặc thấp hơn mức nền thì dùng luật. I03 kiểm lại phiên bản dưới khóa trước khi lưu đề xuất và chuyển sang `PROPOSAL`. NVVH và ROM đọc bằng `GET /incidents/{id}/proposal`. Cờ chặn là đề xuất để ROM xem xét. I03 không cập nhật xe, tiền hay thay đổi cách kiểm C4.

`[PROPOSED]` Adapter hiện nhận cấu hình không chứa bí mật tại `integration_setting` khóa `llm`, với `enabled=true`, `vendor=LOCAL`, `endpoint` HTTPS và `model`. Gửi JSON gồm `model`, `input`, `schema` và nhận trực tiếp đối tượng đề xuất. Đã dùng mô hình giả trong kiểm thử. Cần kiểm tra trên máy chủ đích, nhất là khả năng che tên trong văn bản tự do và thời gian đáp ứng.

Xem `backend/test/proposal.test.ts` và HANDOFF mục 5. Chưa làm I04, T-61, xử lý tiền, D-49, cảnh báo quá hạn V, Việc hôm nay, khiếu nại hoặc phân công.

### 5.9. P6 lớp 3 (13/12/2026)

ROM quyết định bằng `POST /incidents/{id}/decision` với `If-Match` (I04, D-52). Người đã ghi nhận hoặc xác minh sự cố nhận 403 `CONFLICT_OF_DUTY`; chi tiết sự cố trả `allowedActions: [decision]` hoặc `blockedActions`, và `decision` sau khi quyết định (chỉ NVVH, ROM). Cùng giao dịch: sự cố sang `PROCESSED`, ghi quyết định trên `ai_proposal`, khoản phí `INCIDENT`, D08 rồi D06 hoặc D07, D13, phân công NVVH xác minh và thông báo khách. Cọc còn `HELD` thì khoản phí chờ R12.

`[PROPOSED]`, chờ xác nhận:

- `APPROVE` giữ nguyên đề xuất và không khấu trừ vì đề xuất không có số tiền (D-51). Gửi kèm số tiền, mức, phương án hoặc lý do thì trả 400. Muốn thu tiền phải dùng `ADJUST`.
- `blocksOperation` là trường tùy chọn mới; không gửi thì lấy theo đề xuất, kể cả khi `REJECT`.
- Khấu trừ khi đơn không có cọc `HELD`, `HOLDBACK`, `DEBT` trả 422 `DEPOSIT_NOT_AVAILABLE`; sự cố không gắn đơn trả 422 `NO_RENTAL_ORDER`. Chưa có đường thu khoản này ngoài cọc.
- `deductionAmount` tối đa 200.000.000 đ, theo mock.
- Phân công người xác minh, trạng thái `ASSIGNED`. Chưa có lệnh hoàn tất phân công.

Xe có phương án chặn khai thác giữ C4 chưa đạt đến khi có lệnh bảo dưỡng `COMPLETED` gắn với sự cố. Lệnh bảo dưỡng ở mục 5.10, khiếu nại ở mục 5.11. Chưa làm D-49, Hộp thư quyết định.

### 5.10. P6 lớp 4: lệnh bảo dưỡng (13/12/2026)

`GET, POST /maintenance-orders`, `GET /maintenance-orders/{id}`, `POST .../assign`, `/start` (M02), `/send-to-garage` (M03, M04), `/complete` (M05, M06, V12), `/cancel` (M07, M08), `/decision` (BR-S32), `GET /assignable-users`. Hẹn ngày là `POST /maintenance-orders` có `scheduledStartAt` (C-82); không có `maintenance-deferral`. Lệnh đổi trạng thái bắt `If-Match`. Không đổi lược đồ.

Đã người dùng chốt:

- Lịch giữ bảo dưỡng (`vehicle_schedule_hold.maintenance_order_id`): chọn ngày (`scheduledStartAt`) thì giữ 24 giờ từ 00:00 giờ Việt Nam; xe chỉ sang `MAINTENANCE` (V11) khi tới giờ (tác vụ 5 phút) hoặc NVVH bắt đầu sớm. Sửa ngay thì giữ 24 giờ từ lúc lập. Hoàn tất thì rút về lúc hoàn tất cộng khoảng đệm. Sắp hết mà chưa xong thì gia hạn tới đơn kế tiếp và báo quản lý. Trùng đơn khi ROM chọn thời điểm trả 409 `SCHEDULE_CONFLICT` tại `scheduledStartAt`. Bỏ quy tắc 48 giờ. Lệnh được tạo trước V11, lệch với chữ "đồng bộ" của M01.
- Lệnh tự gắn sự cố chặn khai thác cũ nhất; mỗi lệnh gỡ chặn một sự cố.
- `previous_order_id` chỉ nối khi xe quay lại sau một lệnh đã hoàn tất mà chưa qua lượt thuê nào, và sự cố (nếu có) không được ghi trước lúc lệnh đó hoàn tất.
- Mỗi xe một lệnh đang mở. Xe hỏng khi lệnh hẹn còn chờ thì dùng lại lệnh đó: gắn sự cố, ghi thêm lý do, dời lịch giữ, lưu vết `RESCHEDULE`.
- Gửi garage bắt buộc `garageContact` và ảnh. M04 lưu `approvedBy` trong lưu vết và gửi thông báo cho quản lý được chọn.
- Hoàn tất bắt buộc `odo`. Ảnh nhận `GARAGE_PHOTO` và `INSPECTION_PHOTO`.

Người dùng chốt thêm ngày 13/12/2026 (báo cáo đã sửa V11, M01 đến M04, BR-S32, phụ lục API):

- Sửa ngay sau khi trả xe: lịch giữ bắt đầu khi hết khoảng đệm của lượt vừa trả (lịch của đơn đã phủ khoảng trước đó).
- Sửa đột xuất (có sự cố hoặc từ V08, V10) mà đụng đơn kế tiếp: không từ chối; lịch giữ kéo tới giờ nhận của đơn đó và gửi thông báo `VEHICLE_SWAP_REQUIRED` cho quản lý (cùng loại với V13). Lệnh ROM lập không vì sự cố mà trùng đơn thì 409.
- Chuỗi chạm L: lệnh vẫn được lập (M01 phải đi cùng trạng thái `MAINTENANCE`), nhưng M02, M03, M04 trả 422 `CONSECUTIVE_DECISION_REQUIRED` cho đến khi ROM `CONTINUE`; trong lúc chờ ROM vẫn hủy (M07) hoặc thanh lý (M08) được. Lệnh hiện ở Hộp thư với `flagKind = CONSECUTIVE`. Lệnh lập cho sự cố khác phát hiện trong cùng lần nhận lại không tính là liên tiếp.
- Hẹn ngày theo C-82: `POST /maintenance-orders { …, scheduledStartAt }` (tối đa 30 ngày tới). Bỏ đường dẫn `/vehicles/{id}/maintenance-deferral` ở back-end; giao diện QT-08 và màn lập lệnh định kỳ đổi theo (`14` F-37). Tên trường là `scheduledStartAt`, không dùng `plannedAt`.

`[PROPOSED]` còn lại: thời lượng lịch giữ 24 giờ.

Chưa làm: cờ đến hạn bảo dưỡng theo km (D-11), Hộp thư quyết định. Chưa có đường xem lại ảnh garage.

### 5.11. P6 lớp 5: khiếu nại (13/12/2026)

`POST /incidents/{id}/accept` (I07), `/disputes` (I05), `/resolve` (I06), tác vụ quét hằng giờ đóng sự cố hết hạn (I07). Lệnh bắt `If-Match`. Không đổi lược đồ: khiếu nại ở bảng `complaint`, ảnh ở `incident_evidence`, phản hồi của quản lý trong lưu vết I06.

`[PROPOSED]`, chờ xác nhận:

- Hạn K là giá trị chốt trên đơn (`price_snapshot`), nhưng không quá K hiện hành vì trigger của nhóm kiểm theo tham số lúc gửi. GD giảm K thì đơn cũ cũng bị rút hạn.
- Người ghi nhận hoặc xác minh không giải quyết khiếu nại (như I04).
- Giảm khoản khấu trừ: khoản phí còn chờ R12 thì chỉ sửa số; cọc đang giữ thì trả lại và giữ tối đa tỷ lệ dự phòng; còn nợ thì giảm nợ chưa trả trước. Cọc đã đóng `REFUNDED`, `CLEARED` thì thành khoản chờ hoàn tại quầy.
- Từ chối 422 khi chưa có đường hoàn: `CHARGE_ALREADY_PAID` (phí đã thu trực tiếp), `DEBT_ALREADY_PAID` (phần giảm lớn hơn số đã khấu trừ vì khách đã trả nợ), `DEPOSIT_NOT_AVAILABLE`.
- Còn công nợ thì khoản hoàn chỉ hiện ở quầy sau khi cọc sang `CLEARED` (D14, khi hết thời gian giữ).
- Sự cố không gắn đơn được đóng khi hết K hiện hành.

### 5.12. P7 lớp 1: Hộp thư quyết định, Việc hôm nay, Thông báo (13/12/2026)

`GET /decision-inbox` (ROM), `GET /work-queue` (NVVH), `GET /notifications`, `POST /notifications/{id}/read|unread`, `/read-all`. Chỉ đọc và đánh dấu đã đọc; không đổi lược đồ. Hộp thư gồm sáu loại suy ra từ trạng thái: đơn chờ duyệt, đề xuất sự cố, khiếu nại, lệnh liên tiếp, biên bản bị phản đối, công nợ quá thời hạn giữ. Bàn giao ca không vào hộp thư.

`[PROPOSED]`, chờ xác nhận:

- "Quyết toán cọc" ở Việc hôm nay chỉ gồm đơn còn công nợ phải thu, không gồm mọi đơn đang giữ cọc dự phòng.
- Lệnh bảo dưỡng ở Việc hôm nay là lệnh đã tới lúc làm, chưa giao hoặc giao cho người gọi.
- Ưu tiên trong hộp thư: đề xuất sự cố theo đề xuất; đơn, khiếu nại, biên bản, lệnh liên tiếp là Khẩn; công nợ là Không khẩn.
- Liên kết thông báo chỉ gắn cho màn đã rõ đường dẫn; ROM mới có liên kết đơn thuê.

Chưa có: cờ đến hạn bảo dưỡng (D-11); đơn quá giờ nhận đụng đơn kế tiếp (T-47) vì giao diện chưa có loại mục này; SSE.

### 5.13. Năm nhóm còn thiếu (13/12/2026)

Người dùng duyệt làm liền: (1) bàn giao ca H01 đến H07; (2) phân công (C-77), vi phạm giao thông (UC-21), cảnh báo quá hạn V; (3) gia hạn đơn (R08) và báo giá gia hạn; (4) dòng thời gian đơn và xe, đánh giá, nhắc nợ, báo cáo; (5) `GET /events/stream`. Không đổi lược đồ.

`[PROPOSED]`, chờ xác nhận:

- Bàn giao ca: ca bàn giao là ca đang mở hoặc kết thúc trong 24 giờ mà chưa bàn giao. Tiếp nhận thì đóng ca trước; két ca sau mở bằng tiền đếm được, không đếm thì bằng số hệ thống. Người tiếp nhận phải đang trong ca bắt đầu sau ca bàn giao.
- Chênh lệch không đo được (chìa khóa, xe, khác) ghi `expected_value = 1`, `actual_value = 0` vì ràng buộc đòi hai giá trị khác nhau; nội dung và người báo ở lưu vết. Chưa nhận ảnh chênh lệch.
- Vi phạm: đối soát bắt buộc địa điểm, mã lỗi, hạn xử lý theo UC-21 vì bảng bắt buộc. Lần đối soát lưu ở lưu vết của xe; biển số không có trong hồ sơ thì không lưu. Cọc đã đóng vẫn tạo sự cố (Q-10).
- Quá hạn V chỉ gửi thông báo quản lý, chưa vào Hộp thư (giao diện chưa có loại mục này).
- Phí gia hạn là chênh lệch tiền thuê tính theo đơn giá đã chốt; đơn quá giờ trả hơn G thì không gia hạn.
- Đánh giá lưu ba nhận xét dạng JSON trong một cột. Nhắc nợ ẩn mục Hộp thư 7 ngày.
- Báo cáo theo mock và Q-09: doanh thu là tiền thuê đã chốt của đơn đã giao cộng phí gia hạn, phí trễ, theo ngày tạo đơn; không tính cọc và đền bù.
- Sự kiện đẩy: mỗi kết nối hỏi CSDL 2 giây một lần, đóng sau 10 phút để giao diện nối lại. Khách chỉ nhận thông báo và thay đổi của đơn, sự cố của mình.

Chưa làm: VNPay, email thật, mô hình AI thật, dự báo nhu cầu, `/integrations`, chạy lại RP-01 khi tác vụ hỏng hẳn.

Cập nhật 13/12/2026: đã làm cờ đến hạn bảo dưỡng theo km (ngưỡng hằng số 3.000 km xe hai bánh, 5.000 km ô tô) và D-49. Các câu "chưa làm" về hai mục này ở những mục trên ghi theo thời điểm trước đó.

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
