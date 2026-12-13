# AGENTS.md

Hướng dẫn cho coding agent làm việc trong kho VehicleOps. Trạng thái và việc đang làm: [HANDOFF.md](HANDOFF.md).

## Đọc trước khi làm

| Khi làm | Đọc |
|---|---|
| Back-end | [docs/backend/00](docs/backend/00-tong-hop-va-nguyen-tac.md) (mục 6 là nguyên tắc bắt buộc), [backend/CLAUDE.md](backend/CLAUDE.md), rồi `04` (API), `05` (FSM), `09` (quyết định) |
| Front-end | [CLAUDE.md](CLAUDE.md) (đặc tả UI/UX), [frontend/README.md](frontend/README.md), `docs/uiux/` |
| Mock | [demo-api/README.md](demo-api/README.md) |

Tài liệu và trao đổi bằng tiếng Việt. Tên trong mã bằng tiếng Anh; giữ nguyên enum và mã nghiệp vụ (`IN_PROGRESS`, `R05`, `BR-L03`).

## Quy tắc làm việc

- Khảo sát mã và tài liệu trước khi quyết định. Không nói đã đọc, đã chạy, đã đạt khi chưa làm.
- Chỉ triển khai phạm vi người dùng đã duyệt. Xong một phạm vi (một phase hoặc một lớp) thì dừng, báo cáo, chờ duyệt.
- Không tự đổi báo cáo, ERD, lược đồ, hợp đồng API, front-end hay mock cho "khớp nhau". Ghi vấn đề, đề xuất, chờ duyệt.
- Nguồn không nói rõ thì chọn cách an toàn, ghi `[PROPOSED]` và hỏi. Đặc biệt với tiền, quyền, dữ liệu cá nhân.
- Nghiệp vụ theo báo cáo và quyết định ở `09`. Mock khác báo cáo thì không coi mock là yêu cầu.
- Back-end làm lệch giao diện thì thêm một dòng vào [docs/backend/14](docs/backend/14-viec-front-end.md).
- Commit, push chỉ khi người dùng yêu cầu. Không commit `.env`, khóa, mật khẩu.
- Không đọc ra hay ghi lại nội dung `.env`; biến cần có xem ở `backend/.env.example`.
- Dữ liệu mẫu không dùng các tên Nguyệt, Minh, Chi, Châu.

## Cấu trúc

```
backend/          API thật: NestJS, Prisma, PostgreSQL, pg-boss, S3/MinIO
  src/platform/   giao dịch, khóa, OCC, idempotency, lỗi, lưu vết, phân quyền, cấu hình
  src/modules/    identity, policy, fleet, files, finance, rental, inspection, incident, maintenance
  src/test-support/  chỉ cho test và seed, không vào bản build
  prisma/         schema.prisma và migration (chép từ lược đồ của nhóm)
  openapi/        openapi.json (sinh từ mã, commit cùng thay đổi)
  test/           Vitest tích hợp trên PostgreSQL thật
frontend/         pnpm workspace: apps/{customer,ops,admin,policy,system}, packages/*, e2e, e2e-pwa
demo-api/         mock API Node thuần, dữ liệu trong bộ nhớ
deploy/           docker-compose.dev.yml (PostgreSQL, MinIO)
docs/backend/     kế hoạch, hợp đồng, quyết định; docs/uiux/ đặc tả màn
```

## Quy ước mã back-end

- **Lệnh ghi:** một lệnh là một `Database.run` (READ COMMITTED). Khóa dòng bằng `Database.lock` đúng thứ tự `LOCK_ORDER` trong `platform/database.ts` (đơn, cọc, xe, lịch giữ, biên bản...). Sau khi khóa thì đọc lại và kiểm trạng thái.
- **Đổi trạng thái** chỉ qua `POST /{res}/{id}/{lệnh}`. Ghi `audit_event` kèm mã chuyển trạng thái; việc trigger của nhóm đã tự ghi thì không ghi trùng.
- **Đồng thời:** `If-Match` qua `assertIfMatch` (thiếu 428, lệch 412), tăng `version`. Lệnh tiền và lệnh hàng đợi dùng `@Idempotent`.
- **Lỗi:** ném `problems.*`; `errors[]` chỉ có `code` và `field` (400) hoặc `target` (422). Không trả SQL, tên ràng buộc, stack.
- **Không gọi dịch vụ ngoài trong giao dịch.** Lưu ý `@Idempotent` bọc cả handler trong giao dịch.
- **Module** sở hữu bảng của mình; lệnh liên thực thể truyền `tx` qua service công khai; không phụ thuộc vòng.
- **Phân quyền:** `@Roles` cộng kiểm phạm vi chi nhánh (`canAccessBranch`) hoặc chủ sở hữu trong service. Khách không thấy điểm rủi ro, biển số trước khi nhận xe, tên nhân viên.
- **Tiền** là số nguyên đồng, máy chủ tính. Tham số chính sách đã chốt đọc từ `price_snapshot.policy_values`, không đọc giá trị hiện hành.
- **Thời gian:** dùng `Clock` (test tua được); ngày nghiệp vụ theo giờ Việt Nam (`platform/vn-date.ts`). Một số trigger dùng `now()` thật của CSDL.
- **Lược đồ:** không sửa migration đã có; không thêm cột, bảng khi chưa được duyệt.
- Không repository tổng quát, không interface cho một hiện thực, không mã cho phase sau, không TODO. Comment chỉ nêu lý do không hiển nhiên.
- TypeScript `strict`, `noUncheckedIndexedAccess`; ESLint `recommendedTypeChecked`, cấm `any`.

Front-end: chỉ dùng design token, không viết mã màu; không hiện mã nghiệp vụ hay giá trị FSM tiếng Anh; không viết cứng tham số chính sách; chi tiết ở `CLAUDE.md`.

## Lệnh

Cần Node.js 22.12 trở lên, pnpm 10, Docker đang chạy. Cách cấu hình `.env`, seed và tài khoản thử: [README.md](README.md).

Back-end (PowerShell, từ thư mục gốc):

```powershell
docker compose -f deploy/docker-compose.dev.yml up -d --wait
cd backend
pnpm install
pnpm build
# Migration chạy bằng tài khoản chủ sở hữu CSDL (README mục B bước 3)
pnpm db:migrate
node --env-file=.env dist/src/main.js
```

Kiểm tra back-end (chạy đủ trước khi báo xong):

```powershell
pnpm lint
pnpm typecheck
pnpm test                          # cần Docker, khoảng 5 phút
pnpm vitest run test/return.test.ts  # một tệp
pnpm openapi                       # khi đổi endpoint hoặc DTO
```

Front-end (từ `frontend/`):

```powershell
pnpm install
pnpm typecheck
pnpm lint
pnpm test
pnpm build
pnpm e2e        # với mock API, khoảng 3 phút
pnpm e2e:pwa
```

Xem giao diện với mock: `.\chay-demo.ps1` (tắt: `.\chay-demo.ps1 -Stop`). Mock và back-end thật cùng dùng cổng 3000.

## Kiểm thử

- Theo rủi ro và bất biến; giao dịch, ràng buộc, đồng thời kiểm trên PostgreSQL thật.
- Mỗi chuyển trạng thái mới có ca hợp lệ và ca bị từ chối; lệnh tiền kiểm cả gửi lại cùng khóa.
- Hàm dựng dữ liệu dùng chung: `test/rental-fixtures.ts`, `test/handover-fixtures.ts`.
- Sau khi tua `Clock` quá 15 phút phải đăng nhập lại và mở ca mới.
- Mọi mã 4xx test nhận được phải có trong OpenAPI, nếu không tệp test fail lúc đóng ứng dụng.
