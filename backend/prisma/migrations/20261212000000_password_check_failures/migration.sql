-- D-25: bộ đếm sai mật khẩu hiện tại ở POST /me/password, theo họ phiên.
ALTER TABLE "refresh_session" ADD COLUMN "password_check_failures" INTEGER NOT NULL DEFAULT 0;
