-- Trigger của nhóm so ngày (return_at::date, current_date) theo múi giờ phiên; đặt ở CSDL để mọi phiên giống nhau.
DO $$ BEGIN
  EXECUTE format('ALTER DATABASE %I SET timezone TO %L', current_database(), 'Asia/Ho_Chi_Minh');
END $$;
