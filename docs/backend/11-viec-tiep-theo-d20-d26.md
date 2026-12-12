# 11. Việc cần làm sau quyết định D-20 đến D-26

Trạng thái (12/12/2026): V-1 đến V-6 đã làm (V-3, V-4 sau khi được duyệt). Lập 12/12/2026. Quyết định gốc ở [09](09-quyet-dinh-va-van-de-mo.md) mục 2; thiết kế ở [06](06-bao-mat-va-tich-hop.md) mục 1 và 5. Tuân thủ nguyên tắc ở [00](00-tong-hop-va-nguyen-tac.md) mục 6: không mã thừa, comment chỉ giải thích lý do, test trên PostgreSQL thật, dừng sau mỗi việc để review.

## Tóm tắt

| Việc | Quyết định | Nơi sửa | Đổi hợp đồng API | Cần duyệt riêng |
|---|---|---|---|---|
| V-1 | D-25 giới hạn sai mật khẩu hiện tại khi đổi mật khẩu | `backend/` | Không (401 đã có) | Không |
| V-2 | D-21 đăng nhập khi chưa có vai trò: OpenAPI và test | `backend/` | Chỉ ghi rõ `accessToken` nullable | Không |
| V-3 | D-22 khóa refresh giữa các tab | `frontend/packages/api-client` | Không | Có, vì sửa front-end |
| V-4 | D-23 câu phạm vi ROM | `CLAUDE.md` 2.1 | Không | Có, vì là đặc tả front-end |
| V-5 | D-20 xác nhận `consentDocuments[]` có trong OpenAPI và test | `backend/` | Không | Không |
| V-6 | D-26 dọn tài liệu còn ghi 409 idempotency hoặc SSE ở P1 | `docs/backend/` | Không | Không |

Thứ tự đề xuất: V-2, V-5, V-1 (cùng module `identity`, cùng lượt review), rồi V-6, rồi V-3 và V-4 khi được duyệt.

---

## V-1. Giới hạn sai mật khẩu hiện tại (D-25)

**Mục tiêu.** Người chiếm được một phiên không dò được mật khẩu hiện tại qua `POST /me/password`, và không khóa được chủ tài khoản.

**Quy tắc.**
- Đếm số lần sai mật khẩu hiện tại liên tiếp **theo họ phiên** (`family_id`, cũng là `sid` của access token).
- Sai lần 1 đến 4: 422 `GUARD_FAILED`, `errors[].code = CURRENT_PASSWORD_INCORRECT` như hiện tại; tăng bộ đếm.
- Sai lần thứ 5: thu hồi cả họ phiên, ghi `audit_event` `PASSWORD_CHANGE_LOCKOUT`, trả 401 `UNAUTHENTICATED`. Client đi theo luồng hết phiên sẵn có (refresh thất bại, về trang đăng nhập).
- Nhập đúng: đặt bộ đếm về 0 rồi đổi mật khẩu như hiện tại (giữ phiên hiện tại, thu hồi phiên khác).
- Không đụng `account.failed_login_count`, `locked_until`.

**Thiết kế dữ liệu.** Thêm cột kỹ thuật `password_check_failures Int @default(0)` vào `RefreshSession` (`backend/prisma/schema.prisma`, model ở khoảng dòng 1298). Vì mỗi lần refresh tạo dòng mới, `SessionService.rotate` phải chép giá trị cột này sang dòng mới. Đọc và tăng bộ đếm trên dòng còn sống của họ (`revoked_at IS NULL AND replaced_by IS NULL`). Migration mới chỉ thêm cột.

**Giao dịch.** Trong `MeService.changePassword` (`backend/src/modules/identity/me.service.ts`): khóa `account` như hiện tại, khóa dòng phiên còn sống của họ bằng `FOR UPDATE`, kiểm mật khẩu, cập nhật bộ đếm hoặc thu hồi, ghi lưu vết, tất cả trong một giao dịch. Lưu ý: khi trả lỗi thì giao dịch không được rollback phần tăng bộ đếm. Cách làm: trả kết quả dạng `{ kind: 'wrong' | 'locked' | 'ok' }` ra khỏi `db.run`, ném lỗi sau khi giao dịch cam kết (giống mẫu `outcome` trong `AuthService.login`).

**Tệp sửa.** `prisma/schema.prisma`, migration mới, `modules/identity/me.service.ts`, `modules/identity/session.service.ts` (chép cột khi `rotate`, hàm đọc và tăng bộ đếm), `test/me.test.ts`.

**Test (PostgreSQL thật).**
1. Sai 4 lần: mỗi lần 422 `CURRENT_PASSWORD_INCORRECT`; phiên vẫn dùng được.
2. Sai lần 5: 401; refresh bằng cookie của phiên đó thất bại; có `audit_event` `PASSWORD_CHANGE_LOCKOUT`; đăng nhập lại bằng mật khẩu đúng vẫn được (tài khoản không bị khóa).
3. Sai 3 lần, refresh, sai thêm 2 lần: bị thu hồi (bộ đếm đi theo họ qua lần xoay vòng).
4. Sai 3 lần rồi đúng: đổi được; bộ đếm về 0.
5. Hai phiên khác nhau của cùng tài khoản đếm độc lập.

**Tiêu chí xong.** Năm test đạt; `pnpm lint`, `typecheck`, `test` sạch; snapshot OpenAPI không đổi (vì không thêm mã lỗi).

---

## V-2. Đăng nhập khi chưa có vai trò dùng được (D-21)

**Hiện trạng.** Đã làm trong `AuthService.login` (trả `{ accessToken: null, ... }`, `session: null`). Chưa chắc OpenAPI ghi `accessToken` nullable và chưa có test riêng.

**Việc.**
- DTO phản hồi đăng nhập (`modules/identity/dto.ts`): `accessToken` khai báo `nullable: true`, `activeRole` nullable; cập nhật snapshot `backend/openapi/openapi.json` và cho người không viết module duyệt (D-06).
- Test tích hợp trong `test/auth.test.ts`:
  1. Tài khoản nội bộ không có vai trò: 200, `accessToken === null`, không có `Set-Cookie: refresh_token`, không có dòng `refresh_session` mới.
  2. NVVH có vai trò nhưng không có chi nhánh (bị lọc trong `principal.ts`): kết quả như trên.
  3. Sau khi IT Admin gán vai trò và chi nhánh: đăng nhập lại được cấp phiên.
- Test hợp đồng: phản hồi khớp schema trong `openapi.json`.

**Không làm.** Không đổi sang 403 (front-end hiện chỉ xử lý NB-00d qua `user.roles`, `branchIds`).

---

## V-3. Khóa refresh giữa các tab (D-22), cần duyệt

**Vấn đề.** Máy chủ thu hồi cả họ phiên khi một refresh token đã thay bị dùng lại. Hai tab cùng origin hết hạn access token cùng lúc thì cả hai bị đăng xuất. `refreshOnce` trong `client.ts` chỉ gom yêu cầu trong một tab.

**Cách làm.** Trong `frontend/packages/api-client/src/client.ts`, hàm `refreshOnce` gọi `options.refresh()` bên trong `navigator.locks.request('vehicleops-refresh', ...)`. Giữ lớp gom trong tab như cũ (biến `refreshing`). Nếu `navigator.locks` không tồn tại thì gọi trực tiếp như hiện nay.

```ts
// Hình dạng minh họa.
const run = () => options.refresh();
const locked = typeof navigator !== 'undefined' && navigator.locks
  ? () => navigator.locks.request('vehicleops-refresh', run)
  : run;
refreshing ??= locked().finally(() => { refreshing = null; });
```

- Tab chờ khóa sẽ gửi refresh bằng cookie mới mà tab trước vừa nhận, nên xoay vòng hợp lệ. Access token nằm trong bộ nhớ từng tab nên mỗi tab vẫn tự refresh, chỉ là lần lượt.
- `subscribe` (SSE) đang truyền `options.refresh` thẳng vào `startEventStream`: đổi sang truyền `refreshOnce` để luồng SSE cũng đi qua khóa.
- Không đổi `apps/customer/src/api/client.ts` và `packages/internal-auth/src/client.ts`: hai nơi này chỉ định nghĩa hàm `refreshAccessToken`.

**Test.**
- `client.test.ts`: giả lập `navigator.locks` (hàng đợi FIFO), hai client cùng nhận 401 đồng thời thì `refresh` được gọi tuần tự, không chồng nhau; không có `navigator.locks` thì vẫn chạy.
- `events.test.ts`: 401 trên luồng SSE gọi qua `refreshOnce`.
- E2E (tùy chọn, với back-end thật): mở hai trang cùng ứng dụng, đẩy đồng hồ test quá 15 phút, cả hai trang thao tác được, không bị đăng xuất.

**Không làm.** Không thêm thời gian châm chước ở máy chủ; không lưu access token vào `localStorage` để chia sẻ giữa tab (trái CLAUDE.md 11.1).

---

## V-4. Sửa câu phạm vi ROM (D-23), cần duyệt

`vehicleops-webapp/CLAUDE.md` dòng 124, cột "Phạm vi dữ liệu" của ROM: đổi "Các chi nhánh được gán (thường toàn bộ)" thành "Các chi nhánh mình phụ trách (mỗi chi nhánh đúng một ROM, C-75); doanh nghiệp chỉ có một ROM thì là toàn bộ". Kiểm cùng câu ở bản `DACN/CLAUDE.md` nếu có. Không đổi mã.

Hệ quả cần nhớ khi làm P3 trở đi: đơn one-way hiện với ROM của chi nhánh nhận **hoặc** chi nhánh trả; Giám đốc xem toàn bộ; Hộp thư quyết định lọc theo cùng phạm vi.

---

## V-5. Kiểm `consentDocuments[]` (D-20)

- Snapshot OpenAPI có `GET /terms-versions/current` với `consentDocuments[]` (mỗi phần tử: `kind`, `versionNo`, `title`, `content`, `required`, `effectiveFrom`).
- Test: seed có bản công bố cho mỗi mục đích bắt buộc; đăng ký gửi `consents[{ purpose, versionNo }]` đúng bản hiện hành thì 201; gửi `versionNo` cũ thì 422 `TERMS_VERSION_OUTDATED` với `target` `consents[i].versionNo`; thiếu mục đích bắt buộc thì 400 `REQUIRED`.
- Nếu các test này đã có thì chỉ đánh dấu xong.

---

## V-6. Dọn tài liệu (D-26)

- Tìm trong `docs/backend/` các chỗ còn ghi "409 nếu yêu cầu đầu còn chạy quá 10 giây", "cache 30 giây", "dùng lại trong 10 giây", "SSE khung" ở P1; sửa theo D-22, D-07, D-26.
- `01-khao-sat-va-truy-vet.md`: BE-C04 đổi trạng thái sang "Đã chốt (D-06)".
- Cập nhật [00](00-tong-hop-va-nguyen-tac.md) mục 5.1 khi V-1 đến V-5 xong.

---

## Sau khi xong

Ghi tiến độ vào `00` mục 5.1 và `08` dòng "Tiến độ thực tế" của P1. Chỉ chuyển sang P2 sau khi người dùng review P1 (bảo mật xác thực, snapshot OpenAPI).
