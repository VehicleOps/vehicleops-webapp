-- Phần kỹ thuật của back-end: dữ liệu vai trò, quyền CSDL của ứng dụng.

-- Vai trò theo ERD (DIRECTOR, BRANCH_MANAGER = ROM, IT_ADMIN). Tên NVVH do kế hoạch đặt (ERD chưa đặt tên).
INSERT INTO role (name, scope) VALUES
  ('DIRECTOR', 'SYSTEM'), ('IT_ADMIN', 'SYSTEM'), ('BRANCH_MANAGER', 'BRANCH'), ('NVVH', 'BRANCH')
ON CONFLICT (name) DO NOTHING;

-- app_role: vai trò nhóm quyền của ứng dụng; tài khoản đăng nhập của ứng dụng là thành viên.
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_role') THEN
    CREATE ROLE app_role NOLOGIN;
  END IF;
END $$;

GRANT USAGE ON SCHEMA public TO app_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO app_role;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO app_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO app_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO app_role;

-- Lưu vết chỉ thêm (NFR-04); trigger trg_append_only của nhóm là lớp thứ hai.
REVOKE UPDATE, DELETE, TRUNCATE ON audit_event FROM app_role;
REVOKE UPDATE, DELETE, TRUNCATE ON policy_parameter FROM app_role;
REVOKE ALL ON _prisma_migrations FROM app_role;
