# Back-end VehicleOps

Điểm vào tài liệu: `../docs/backend/00-tong-hop-va-nguyen-tac.md`. File này chỉ ghi quy ước lâu dài của mã back-end.

- Chạy: `pnpm install`, `docker compose -f ../deploy/docker-compose.dev.yml up -d db`, `.env` theo `.env.example`; migrate: `DATABASE_URL=$DATABASE_URL_MIGRATE pnpm db:migrate` (sau `pnpm build`).
- Kiểm: `pnpm lint`, `pnpm typecheck`, `pnpm test` (cần Docker: Testcontainers dựng PostgreSQL 16 thật). `pnpm openapi` cập nhật `openapi/openapi.json`; snapshot phải được người không viết module duyệt trong PR.
- Lược đồ: `schema.prisma` chép từ `DACN/schema.prisma`; `*_team_integrity_constraints` và phần ràng buộc của `*_erd_sync` chép từ `DACN/02_integrity_constraints.sql`. Không sửa tại đây: nhóm sửa thì thêm migration mới chứa phần chênh lệch. Bản chốt ngày 12/12 (cột bổ sung của bảng kỹ thuật) đã có trong `DACN/`; hồ sơ thay đổi ở `../docs/backend/13-gui-nhom/`. `prisma migrate diff` luôn đòi bỏ `ux_demand_forecast` (chỉ mục của nhóm Prisma không biểu diễn được): giữ lại.
- Một lệnh ghi = một `Database.run` (READ COMMITTED, khóa dòng qua `Database.lock` theo `LOCK_ORDER`, `If-Match` qua `assertIfMatch`). Không gọi dịch vụ ngoài trong giao dịch; tác vụ nền gửi bằng `QueueService.send` (cùng giao dịch).
- Lỗi ném bằng `problems.*`; `errors[]` chỉ có `code` và `field` hoặc `target`. Không trả SQL, tên ràng buộc.
- Trigger của nhóm đã tự ghi lưu vết (công bố điều khoản, đổi tham số, đổi chi nhánh xe): không ghi trùng ở ứng dụng.
- `src/test-support` không được import từ `src` khác và bị loại khỏi `tsconfig.build.json`; chỉ chạy khi `NODE_ENV=test` và `ENABLE_TEST_SUPPORT=1`.
- Comment chỉ nêu lý do không hiển nhiên. Không placeholder, không mã cho phase sau.
