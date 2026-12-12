# Hình dạng phản hồi: nhóm xác thực (P0 cho P1)

Nguồn: `demo-api/server.js` đã áp C-74 đến C-82, kiểm bằng `backend/test/contract.test.ts` và `backend/openapi/openapi.json` (snapshot chờ duyệt). Khác biệt so với mock ghi ở cột cuối.

| Endpoint | Thân vào | Phản hồi | Khác mock |
|---|---|---|---|
| `POST /auth/register` | `{ fullName, phone, email, password, consents: [{ purpose, versionNo }] }` | 201 `{ id, status }`, `Location: /api/v1/me`; 409 `ACCOUNT_ALREADY_EXISTS`; 422 `TERMS_VERSION_OUTDATED` (`errors[].target = consents`) | C-79: `consents` thay `termsVersion`; thiếu mục đích bắt buộc là 400 `consents:REQUIRED` |
| `POST /auth/login` | `{ identifier, password, audience? }` | 200 `{ accessToken, tokenType, expiresIn, aud, activeRole, user }` + cookie `refresh_token`; 401; 403 `ACCOUNT_LOCKED` (`lockedUntil`, `Retry-After`); 429 `Retry-After` | Nội bộ chưa có vai trò dùng được: 200, `accessToken: null`, không cookie (UC-02 4b) `[PROPOSED]` |
| `POST /auth/refresh` | cookie | 200 `{ accessToken, tokenType, expiresIn, aud, activeRole }` + cookie mới; 401 xóa cookie | Dùng lại token đã xoay thì thu hồi cả họ, không có thời gian châm chước |
| `POST /auth/logout` | cookie, Bearer tùy chọn | 204, xóa cookie, `Clear-Site-Data: "cache"` | — |
| `POST /auth/switch-role` | `{ role }` | 200 `{ activeRole, roles, aud }`; 403 `errors:[{code:ROLE_NOT_ASSIGNED}]` | Mã lỗi nằm trong `errors[]` theo `04` mục 4 |
| `POST /auth/password-reset` | `{ identifier }` | 202 `{}` luôn | Chỉ tài khoản khách; thư gửi bằng tác vụ nền |
| `POST /auth/password-reset/confirm` | `{ token, newPassword }` | 204; 400 `token:INVALID_OR_EXPIRED` | Thu hồi mọi phiên |
| `GET /me`, `PATCH /me` | `PATCH`: `{ fullName?, phone?, email? }` + `If-Match` | `{ id, role, roles, requiresRoleSelection, aud, displayName, email, phone, branchIds, status, version }`, `ETag: "v<n>"` | `role` null khi chưa có vai trò; `id` là UUID |
| `POST /me/password` | `{ currentPassword, newPassword }` | 204; 422 `CURRENT_PASSWORD_INCORRECT` | Giữ phiên hiện tại, thu hồi phiên khác |
| `GET /terms-versions/current` | — | `{ id, kind, version, status, effectiveFrom, content, consentDocuments: [{ purpose, title, required, versionNo, content }] }` | `consentDocuments` là `[PROPOSED]`: C-79 chưa nói cách khách biết `versionNo` từng mục đích |
| `GET /health` | — | 200 `{ status: "ok" }` | Ngoài `/api/v1` |

Giới hạn tạm của P0: chưa lập shape cho các nhóm endpoint khác (làm khi tới phase tương ứng); chưa lập danh sách TC từ Phụ lục báo cáo.
