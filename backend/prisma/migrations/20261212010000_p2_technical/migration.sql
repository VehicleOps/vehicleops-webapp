-- Cột kỹ thuật cho ETag (ERD-17, docs/backend/03 mục 1) và dãy mã nhân viên (ERD-02).
ALTER TABLE "branch" ADD COLUMN "version" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "vehicle_model" ADD COLUMN "version" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "price_list" ADD COLUMN "version" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "vehicle" ADD COLUMN "version" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "policy_version" ADD COLUMN "version" INTEGER NOT NULL DEFAULT 1;

ALTER TABLE "vehicle" ADD COLUMN "activated_at" TIMESTAMPTZ(6);

CREATE SEQUENCE staff_code_seq;
-- Dãy bắt đầu sau mã lớn nhất đang có để mã cấp mới không trùng mã đã ghi trực tiếp (dữ liệu mẫu, nhập tay).
SELECT setval('staff_code_seq', COALESCE((SELECT max(substr(staff_code, 4)::int) FROM staff_account WHERE staff_code ~ '^NV-[0-9]+$'), 0) + 1, false);
GRANT USAGE, SELECT ON SEQUENCE staff_code_seq TO app_role;
