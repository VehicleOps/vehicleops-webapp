-- Tài khoản đăng nhập của ứng dụng: thuộc app_role (quyền cấp ở migration), không sở hữu bảng.
CREATE ROLE app_role NOLOGIN;
CREATE ROLE vehicleops_app LOGIN PASSWORD 'vehicleops_app' IN ROLE app_role;
