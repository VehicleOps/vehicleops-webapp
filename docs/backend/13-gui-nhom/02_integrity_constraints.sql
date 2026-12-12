-- =============================================================================
-- VehicleOps – Ràng buộc toàn vẹn bổ sung (ngoài PK/FK do Prisma sinh ra)
-- Bao phủ khung "Ràng buộc toàn vẹn bổ sung" của Mapping 1 → 7.
-- PostgreSQL 15+ (NULLS NOT DISTINCT), cần extension btree_gist.
-- Cột version (OCC) do ứng dụng tăng theo Thuật toán 2; khi một trigger sửa dòng mà không tăng version
-- (ODO sau bảo dưỡng, giờ trả sau gia hạn, số dư cọc) thì trg_zz_bump_version tăng thay (cuối tệp).
--
-- Quy ước:
--   ck_*  CHECK            ux_*  unique index (partial)       ex_*  EXCLUDE
--   trg_* trigger          fn_*  hàm                          v_*   view dẫn xuất
--   Người thao tác hiện tại được ứng dụng đặt trong giao dịch:
--     SELECT set_config('app.staff_id', '<uuid StaffAccount>', true);
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS btree_gist;

-- -----------------------------------------------------------------------------
-- 0. Hàm dùng chung
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION fn_fail(p_msg text) RETURNS void
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION '%', p_msg USING ERRCODE = 'check_violation';
END $$;

-- StaffAccount đang thao tác (NULL nếu ứng dụng không đặt)
CREATE OR REPLACE FUNCTION fn_current_staff() RETURNS uuid
LANGUAGE sql STABLE AS $$
  SELECT NULLIF(current_setting('app.staff_id', true), '')::uuid
$$;

-- StaffAccount có RoleAssignment còn hiệu lực với vai trò p_role (tại p_branch nếu truyền)
CREATE OR REPLACE FUNCTION fn_has_active_role(p_staff uuid, p_role text, p_branch uuid DEFAULT NULL)
RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT EXISTS (
    SELECT 1 FROM role_assignment ra JOIN role r ON r.id = ra.role_id
    WHERE ra.staff_id = p_staff AND r.name = p_role AND ra.revoked_at IS NULL
      AND (p_branch IS NULL OR ra.branch_id = p_branch))
$$;

-- Bản cũ dùng fn_is_rom(uuid) cho Giám đốc: xóa để không trùng chữ ký với fn_is_rom(uuid, uuid)
DROP FUNCTION IF EXISTS fn_is_rom(uuid);

-- Giám đốc (DIRECTOR): vai trò cấp toàn hệ thống – chính sách, tham số, điều khoản
CREATE OR REPLACE FUNCTION fn_is_director(p_staff uuid) RETURNS boolean
LANGUAGE sql STABLE AS $$
  SELECT EXISTS (
    SELECT 1 FROM role_assignment ra JOIN role r ON r.id = ra.role_id
    WHERE ra.staff_id = p_staff AND r.name = 'DIRECTOR' AND r.scope = 'SYSTEM'
      AND ra.revoked_at IS NULL AND ra.branch_id IS NULL)
$$;

-- Quản lý vận hành (ROM = BRANCH_MANAGER, cấp chi nhánh); truyền p_branch để giới hạn theo chi nhánh.
-- Giám đốc và ROM là hai vai trò riêng; một tài khoản có thể được gán cả hai (BR-S38).
CREATE OR REPLACE FUNCTION fn_is_rom(p_staff uuid, p_branch uuid DEFAULT NULL) RETURNS boolean
LANGUAGE sql STABLE AS $$
  SELECT fn_has_active_role(p_staff, 'BRANCH_MANAGER', p_branch)
$$;

-- Giá trị PolicyParameter đang hiệu lực tại thời điểm p_at
CREATE OR REPLACE FUNCTION fn_param(p_key text, p_at timestamptz DEFAULT now()) RETURNS text
LANGUAGE sql STABLE AS $$
  SELECT value FROM policy_parameter
  WHERE param_key = p_key AND effective_from <= p_at
  ORDER BY effective_from DESC LIMIT 1
$$;

-- Ghi AuditEvent (actor_role = ảnh chụp vai trò còn hiệu lực tại thời điểm ghi)
CREATE OR REPLACE FUNCTION fn_audit(p_actor uuid, p_branch uuid, p_action text, p_entity_type text,
                                    p_entity_id text, p_from text, p_to text, p_payload jsonb)
RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO audit_event (actor_account_id, branch_id, actor_role, action, entity_type, entity_id,
                           from_state, to_state, payload)
  VALUES (p_actor, p_branch,
          (SELECT string_agg(DISTINCT r.name, ',') FROM role_assignment ra JOIN role r ON r.id = ra.role_id
            WHERE ra.staff_id = p_actor AND ra.revoked_at IS NULL),
          p_action, p_entity_type, p_entity_id, p_from, p_to, p_payload);
END $$;

-- Trạng thái Payment được tính vào số dư (điều chỉnh theo state machine của Payment)
CREATE OR REPLACE FUNCTION fn_payment_counts(p_status text) RETURNS boolean
LANGUAGE sql IMMUTABLE AS $$ SELECT p_status = 'SUCCESS' $$;

-- =============================================================================
-- MAPPING 1 – Phân quyền & khách hàng
-- =============================================================================

-- (1) Account phân rã disjoint, total ------------------------------------------
CREATE OR REPLACE FUNCTION fn_account_subtype_check(p_account uuid) RETURNS void
LANGUAGE plpgsql AS $$
DECLARE n int;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM account WHERE id = p_account) THEN RETURN; END IF;
  SELECT (SELECT count(*) FROM staff_account WHERE account_id = p_account)
       + (SELECT count(*) FROM customer_account WHERE account_id = p_account) INTO n;
  IF n <> 1 THEN
    PERFORM fn_fail(format('Account %s phải thuộc đúng một trong StaffAccount / CustomerAccount (hiện có %s)', p_account, n));
  END IF;
END $$;

CREATE OR REPLACE FUNCTION trg_account_subtype() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_TABLE_NAME = 'account' THEN
    PERFORM fn_account_subtype_check(NEW.id);
  ELSIF TG_OP = 'DELETE' THEN
    PERFORM fn_account_subtype_check(OLD.account_id);
  ELSE
    PERFORM fn_account_subtype_check(NEW.account_id);
  END IF;
  RETURN NULL;
END $$;

CREATE CONSTRAINT TRIGGER trg_account_total AFTER INSERT ON account
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION trg_account_subtype();
CREATE CONSTRAINT TRIGGER trg_staff_account_disjoint AFTER INSERT OR UPDATE OR DELETE ON staff_account
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION trg_account_subtype();
CREATE CONSTRAINT TRIGGER trg_customer_account_disjoint AFTER INSERT OR UPDATE OR DELETE ON customer_account
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION trg_account_subtype();

-- (3) StaffAccount.staff_code (mã nhân viên, FR-18): UNIQUE NOT NULL do Prisma sinh (@unique)
ALTER TABLE staff_account
  ADD CONSTRAINT ck_staff_account_code CHECK (btrim(staff_code) <> '');

-- (1') Account.email, password_hash cho phép NULL chỉ với khách tạo tại quầy (UC-10);
--      nhân viên bắt buộc có cả hai để đăng nhập. Kiểm tra ở cả hai phía.
CREATE OR REPLACE FUNCTION trg_staff_account_credentials() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM account WHERE id = NEW.account_id
                   AND email IS NOT NULL AND password_hash IS NOT NULL) THEN
    PERFORM fn_fail('Tài khoản nhân viên phải có email và password_hash (chỉ khách tạo tại quầy được để trống)');
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_staff_account_credentials BEFORE INSERT OR UPDATE ON staff_account
  FOR EACH ROW EXECUTE FUNCTION trg_staff_account_credentials();

CREATE OR REPLACE FUNCTION trg_account_staff_credentials() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF (NEW.email IS NULL OR NEW.password_hash IS NULL)
     AND EXISTS (SELECT 1 FROM staff_account WHERE account_id = NEW.id) THEN
    PERFORM fn_fail('Không được xóa email / password_hash của tài khoản nhân viên');
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_account_staff_credentials BEFORE UPDATE OF email, password_hash ON account
  FOR EACH ROW EXECUTE FUNCTION trg_account_staff_credentials();

-- Cột kỹ thuật khóa đăng nhập (AC-26)
ALTER TABLE account
  ADD CONSTRAINT ck_account_failed_login CHECK (failed_login_count >= 0);

-- (2) Role / RoleAssignment ------------------------------------------------------
ALTER TABLE role_assignment
  ADD CONSTRAINT ck_role_assignment_revoked CHECK (revoked_at IS NULL OR revoked_at >= assigned_at);

-- mỗi (staff, role, branch) tối đa 1 bản ghi còn hiệu lực, kể cả khi branch_id IS NULL
CREATE UNIQUE INDEX ux_role_assignment_active
  ON role_assignment (staff_id, role_id, branch_id) NULLS NOT DISTINCT
  WHERE revoked_at IS NULL;

CREATE OR REPLACE FUNCTION trg_role_assignment_scope() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE v_scope role_scope;
BEGIN
  SELECT scope INTO v_scope FROM role WHERE id = NEW.role_id;
  IF v_scope = 'SYSTEM' AND NEW.branch_id IS NOT NULL THEN
    PERFORM fn_fail('Vai trò cấp hệ thống (scope = SYSTEM) không được gắn Branch');
  ELSIF v_scope = 'BRANCH' AND NEW.branch_id IS NULL THEN
    PERFORM fn_fail('Vai trò cấp chi nhánh (scope = BRANCH) bắt buộc gắn đúng 1 Branch');
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_role_assignment_scope BEFORE INSERT OR UPDATE OF role_id, branch_id ON role_assignment
  FOR EACH ROW EXECUTE FUNCTION trg_role_assignment_scope();

-- không đổi scope của Role khi đã có lượt gán (tránh phá ràng buộc trên)
CREATE OR REPLACE FUNCTION trg_role_scope_locked() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.scope <> OLD.scope AND EXISTS (SELECT 1 FROM role_assignment WHERE role_id = OLD.id) THEN
    PERFORM fn_fail('Không thể đổi scope của Role đã được gán cho nhân viên');
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_role_scope_locked BEFORE UPDATE OF scope ON role
  FOR EACH ROW EXECUTE FUNCTION trg_role_scope_locked();

-- (4) Mỗi Branch đang hoạt động có đúng 1 BRANCH_MANAGER (kiểm tra trễ) ---------
CREATE OR REPLACE FUNCTION fn_branch_manager_check(p_branch uuid) RETURNS void
LANGUAGE plpgsql AS $$
DECLARE n int;
BEGIN
  IF p_branch IS NULL OR NOT EXISTS (SELECT 1 FROM branch WHERE id = p_branch AND is_active) THEN RETURN; END IF;
  SELECT count(*) INTO n FROM role_assignment ra JOIN role r ON r.id = ra.role_id
   WHERE ra.branch_id = p_branch AND r.name = 'BRANCH_MANAGER' AND ra.revoked_at IS NULL;
  IF n <> 1 THEN
    PERFORM fn_fail(format('Branch %s đang hoạt động phải có đúng 1 BRANCH_MANAGER còn hiệu lực (hiện có %s)', p_branch, n));
  END IF;
END $$;

CREATE OR REPLACE FUNCTION trg_branch_manager() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_TABLE_NAME = 'branch' THEN
    PERFORM fn_branch_manager_check(NEW.id);
  ELSE
    IF TG_OP IN ('UPDATE', 'DELETE') THEN PERFORM fn_branch_manager_check(OLD.branch_id); END IF;
    IF TG_OP IN ('INSERT', 'UPDATE') THEN PERFORM fn_branch_manager_check(NEW.branch_id); END IF;
  END IF;
  RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER trg_branch_manager_branch AFTER INSERT OR UPDATE OF is_active ON branch
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION trg_branch_manager();
CREATE CONSTRAINT TRIGGER trg_branch_manager_assignment AFTER INSERT OR UPDATE OR DELETE ON role_assignment
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION trg_branch_manager();

-- (5)(6)(7) Policy / PolicyVersion ------------------------------------------------
ALTER TABLE policy_version
  ADD CONSTRAINT ck_policy_version_published_at CHECK (status <> 'published' OR published_at IS NOT NULL),
  ADD CONSTRAINT ck_policy_version_no CHECK (version_no >= 1);

-- chỉ Giám đốc (DIRECTOR) được tạo Policy
CREATE OR REPLACE FUNCTION trg_policy_director_only() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NOT fn_is_director(fn_current_staff()) THEN
    PERFORM fn_fail('Chỉ StaffAccount có vai trò Giám đốc (DIRECTOR) còn hiệu lực mới được tạo Policy (đặt app.staff_id)');
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_policy_rom_only ON policy;
CREATE TRIGGER trg_policy_director_only BEFORE INSERT ON policy
  FOR EACH ROW EXECUTE FUNCTION trg_policy_director_only();

-- version_no tự sinh = MAX + 1, tác giả phải là Giám đốc (DIRECTOR)
CREATE OR REPLACE FUNCTION trg_policy_version_insert() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  PERFORM 1 FROM policy WHERE id = NEW.policy_id FOR UPDATE;   -- tuần tự hóa việc cấp số phiên bản
  SELECT COALESCE(MAX(version_no), 0) + 1 INTO NEW.version_no FROM policy_version WHERE policy_id = NEW.policy_id;
  IF NOT fn_is_director(NEW.author_staff_id) THEN
    PERFORM fn_fail('author_staff_id phải là StaffAccount có vai trò Giám đốc (DIRECTOR) còn hiệu lực');
  END IF;
  IF NEW.status = 'published' THEN
    NEW.published_at := COALESCE(NEW.published_at, now());
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_policy_version_insert BEFORE INSERT ON policy_version
  FOR EACH ROW EXECUTE FUNCTION trg_policy_version_insert();

-- bất biến sau công bố + chỉ Giám đốc (DIRECTOR) được công bố
CREATE OR REPLACE FUNCTION trg_policy_version_update() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE v_actor uuid := COALESCE(fn_current_staff(), NEW.author_staff_id);
BEGIN
  IF NEW.policy_id <> OLD.policy_id OR NEW.version_no <> OLD.version_no THEN
    PERFORM fn_fail('Không được đổi khóa (policy_id, version_no) của PolicyVersion');
  END IF;
  IF OLD.status = 'archived' THEN
    PERFORM fn_fail('PolicyVersion đã archived là bất biến');
  END IF;
  IF OLD.status = 'published' THEN
    IF NEW.status <> 'archived'
       OR (NEW.content, NEW.change_note, NEW.effective_from, NEW.published_at, NEW.author_staff_id, NEW.created_at)
          IS DISTINCT FROM
          (OLD.content, OLD.change_note, OLD.effective_from, OLD.published_at, OLD.author_staff_id, OLD.created_at) THEN
      PERFORM fn_fail('PolicyVersion đã published là bất biến: chỉ được chuyển sang archived; muốn sửa phải tạo phiên bản mới');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM policy_version WHERE policy_id = OLD.policy_id
                     AND version_no > OLD.version_no AND status = 'published') THEN
      PERFORM fn_fail('Chỉ được archive PolicyVersion khi đã có phiên bản mới hơn được published');
    END IF;
    RETURN NEW;
  END IF;
  -- OLD.status = 'draft'
  IF NEW.author_staff_id <> OLD.author_staff_id AND NOT fn_is_director(NEW.author_staff_id) THEN
    PERFORM fn_fail('author_staff_id phải là StaffAccount có vai trò Giám đốc (DIRECTOR) còn hiệu lực');
  END IF;
  IF NEW.status = 'published' THEN
    IF NOT fn_is_director(v_actor) THEN
      PERFORM fn_fail('Chỉ Giám đốc (DIRECTOR) được chuyển PolicyVersion sang published');
    END IF;
    NEW.published_at := COALESCE(NEW.published_at, now());
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_policy_version_update BEFORE UPDATE ON policy_version
  FOR EACH ROW EXECUTE FUNCTION trg_policy_version_update();

-- khi công bố phiên bản mới: archive phiên bản published cũ + lưu vết AuditEvent
CREATE OR REPLACE FUNCTION trg_policy_version_published() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.status = 'published' AND (TG_OP = 'INSERT' OR OLD.status <> 'published') THEN
    UPDATE policy_version SET status = 'archived'
     WHERE policy_id = NEW.policy_id AND version_no < NEW.version_no AND status = 'published';
    PERFORM fn_audit(COALESCE(fn_current_staff(), NEW.author_staff_id), NULL, 'PUBLISH', 'PolicyVersion',
                     NEW.policy_id || ':' || NEW.version_no,
                     CASE WHEN TG_OP = 'INSERT' THEN NULL ELSE OLD.status::text END, 'published',
                     jsonb_build_object('change_note', NEW.change_note, 'effective_from', NEW.effective_from));
  END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER trg_policy_version_published AFTER INSERT OR UPDATE OF status ON policy_version
  FOR EACH ROW EXECUTE FUNCTION trg_policy_version_published();

CREATE OR REPLACE FUNCTION trg_policy_version_no_delete() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.status IN ('published', 'archived') THEN
    PERFORM fn_fail('Không được xóa PolicyVersion đã published hoặc archived');
  END IF;
  RETURN OLD;
END $$;
CREATE TRIGGER trg_policy_version_no_delete BEFORE DELETE ON policy_version
  FOR EACH ROW EXECUTE FUNCTION trg_policy_version_no_delete();

-- dùng chung: phiên bản được tham chiếu phải đang published
CREATE OR REPLACE FUNCTION trg_ref_published_policy_version() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM policy_version
                  WHERE policy_id = NEW.policy_id AND version_no = NEW.version_no AND status = 'published') THEN
    PERFORM fn_fail(format('%s phải tham chiếu PolicyVersion có status = published', TG_TABLE_NAME));
  END IF;
  RETURN NEW;
END $$;

-- (8) ConsentRecord
ALTER TABLE consent_record
  ADD CONSTRAINT ck_consent_record_withdrawn CHECK (withdrawn_at IS NULL OR withdrawn_at >= granted_at);
CREATE TRIGGER trg_consent_record_published BEFORE INSERT OR UPDATE OF policy_id, version_no ON consent_record
  FOR EACH ROW EXECUTE FUNCTION trg_ref_published_policy_version();

-- (9) IdentityDocument
ALTER TABLE identity_document
  ADD CONSTRAINT ck_identity_document_dates CHECK (expiry_date IS NULL OR issue_date IS NULL OR expiry_date > issue_date);

-- =============================================================================
-- MAPPING 2 – Phương tiện & bảng giá
-- =============================================================================

-- (1) Vehicle
ALTER TABLE vehicle
  ADD CONSTRAINT ck_vehicle_odometer CHECK (odometer >= 0),
  ADD CONSTRAINT ck_vehicle_retired CHECK (retired_at IS NULL OR retired_at >= commissioned_at),
  -- tập trạng thái Vehicle FSM (Bảng 4.8)
  ADD CONSTRAINT ck_vehicle_status CHECK (status IN (
      'AVAILABLE', 'RESERVED', 'IN_USE', 'RETURNED_INSPECTING', 'CLEANING',
      'MAINTENANCE', 'OUT_OF_SERVICE', 'RETIRED'));

-- activated_at: lần đầu xe chuyển sang AVAILABLE; các lần quay lại AVAILABLE sau đó không ghi đè
CREATE OR REPLACE FUNCTION trg_vehicle_activated() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.status = 'AVAILABLE' AND NEW.activated_at IS NULL THEN
    NEW.activated_at := now();
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_vehicle_activated BEFORE INSERT OR UPDATE OF status ON vehicle
  FOR EACH ROW EXECUTE FUNCTION trg_vehicle_activated();

-- (4) VehicleModel: thông số theo energy_source, phạm vi loại xe được cho thuê
ALTER TABLE vehicle_model
  ADD CONSTRAINT ck_vehicle_model_energy CHECK (
       (energy_source = 'GASOLINE' AND engine_cc IS NOT NULL AND engine_cc > 0 AND motor_power_kw IS NULL)
    OR (energy_source = 'ELECTRIC' AND motor_power_kw IS NOT NULL AND motor_power_kw > 0 AND engine_cc IS NULL)),
  ADD CONSTRAINT ck_vehicle_model_seats CHECK (seating_capacity > 0),
  ADD CONSTRAINT ck_vehicle_model_scope CHECK (
        (vehicle_type <> 'CAR' OR seating_capacity <= 8)
    AND (vehicle_type <> 'MOPED' OR (COALESCE(engine_cc, 0) <= 50 AND COALESCE(motor_power_kw, 0) <= 4))
    AND (vehicle_type <> 'MOTORCYCLE' OR COALESCE(engine_cc, 0) > 50 OR COALESCE(motor_power_kw, 0) > 4));

-- (2) required_license_class – thuộc tính dẫn xuất (Điều 57 Luật TTATGTĐB 2024)
CREATE OR REPLACE FUNCTION fn_required_license_class(p_type vehicle_type, p_seats int, p_cc int, p_kw numeric)
RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE
    WHEN p_type = 'MOPED' THEN 'NONE'
    WHEN p_type = 'MOTORCYCLE' AND (p_cc > 125 OR p_kw > 11) THEN 'A'
    WHEN p_type = 'MOTORCYCLE' THEN 'A1'
    WHEN p_type = 'CAR' AND p_seats <= 8 THEN 'B'
  END
$$;

CREATE OR REPLACE VIEW v_vehicle_model_license AS
SELECT vm.id AS model_id,
       fn_required_license_class(vm.vehicle_type, vm.seating_capacity, vm.engine_cc, vm.motor_power_kw) AS required_license_class
FROM vehicle_model vm;

-- (3) hạng GPLX đang giữ có bao hàm hạng yêu cầu không (GPLX trước 2025 quy đổi theo Điều 89)
CREATE OR REPLACE FUNCTION fn_license_covers(p_held text, p_required text) RETURNS boolean
LANGUAGE sql IMMUTABLE AS $$
  WITH h AS (SELECT CASE upper(p_held) WHEN 'A2' THEN 'A' WHEN 'B2' THEN 'B' ELSE upper(p_held) END AS cls)
  SELECT CASE p_required
    WHEN 'NONE' THEN true
    WHEN 'A1'   THEN (SELECT cls FROM h) IN ('A1', 'A', 'B1')
    WHEN 'A'    THEN (SELECT cls FROM h) = 'A'
    WHEN 'B'    THEN (SELECT cls FROM h) IN ('B', 'C1', 'C', 'D1', 'D2', 'D')
    ELSE false
  END
$$;

-- kiểm tra khi xác minh người thuê (kiểm tra trễ để chèn RenterVerification + tài liệu trong cùng giao dịch)
CREATE OR REPLACE FUNCTION trg_renter_verification_license() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE v_req text; v_pickup timestamptz; v_dob date;
BEGIN
  IF NOT NEW.license_class_checked THEN RETURN NULL; END IF;
  SELECT l.required_license_class, ro.pickup_at, a.date_of_birth INTO v_req, v_pickup, v_dob
    FROM rental_order ro
    JOIN v_vehicle_model_license l ON l.model_id = ro.model_id
    JOIN account a ON a.id = ro.customer_id
   WHERE ro.id = NEW.rental_order_id;
  IF v_req IS NULL THEN
    PERFORM fn_fail('VehicleModel của đơn không thuộc nhóm xe được phép cho thuê');
  ELSIF v_req = 'NONE' THEN
    IF v_dob IS NULL OR v_dob > (v_pickup::date - interval '16 years') THEN
      PERFORM fn_fail('Xe gắn máy: khách phải đủ 16 tuổi tại thời điểm nhận xe');
    END IF;
  ELSIF NOT EXISTS (
      SELECT 1 FROM renter_verification_document rvd JOIN identity_document d ON d.id = rvd.identity_document_id
       WHERE rvd.verification_id = NEW.id
         AND fn_license_covers(d.license_class, v_req)
         AND (d.expiry_date IS NULL OR d.expiry_date >= v_pickup::date)) THEN
    PERFORM fn_fail(format('Không có GPLX còn hạn bao hàm hạng %s trong hồ sơ đối chiếu', v_req));
  END IF;
  RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER trg_renter_verification_license AFTER INSERT OR UPDATE ON renter_verification
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION trg_renter_verification_license();

-- (5) PriceList / DepositRate: không chồng lấn khoảng hiệu lực theo model_id
ALTER TABLE price_list
  ADD CONSTRAINT ck_price_list_period CHECK (effective_to IS NULL OR effective_to > effective_from),
  ADD CONSTRAINT ck_price_list_rates CHECK (hourly_rate >= 0 AND daily_rate >= 0),
  ADD CONSTRAINT ex_price_list_period EXCLUDE USING gist (model_id WITH =, tstzrange(effective_from, effective_to) WITH &&);
ALTER TABLE deposit_rate
  ADD CONSTRAINT ck_deposit_rate_period CHECK (effective_to IS NULL OR effective_to > effective_from),
  ADD CONSTRAINT ck_deposit_rate_amount CHECK (amount >= 0),
  ADD CONSTRAINT ex_deposit_rate_period EXCLUDE USING gist (model_id WITH =, tstzrange(effective_from, effective_to) WITH &&);

-- (6) VehicleDocument: xe chỉ sẵn sàng cho thuê khi MỖI loại giấy tờ bắt buộc có ít nhất một bản còn hiệu lực.
--     Bảng lưu lịch sử nhiều kỳ đăng kiểm / bảo hiểm nên các bản cũ đã hết hạn không được làm xe mất điều kiện.
--     Loại bắt buộc (BR-L05, BR-L07, V01): đăng ký xe và BH TNDS cho mọi xe; đăng kiểm chỉ bắt buộc với ô tô.
--     "Còn hiệu lực" = đã cấp (issued_at <= hôm nay) và valid_until trống hoặc >= p_until
--     (mặc định hôm nay; khi phân bổ xe cho đơn thì truyền ngày trả để đáp ứng C6 "còn hiệu lực đến hết lượt thuê").
ALTER TABLE vehicle_document
  ADD CONSTRAINT ck_vehicle_document_dates CHECK (valid_until IS NULL OR issued_at IS NULL OR valid_until >= issued_at);

DROP FUNCTION IF EXISTS fn_vehicle_docs_valid(uuid);
CREATE OR REPLACE FUNCTION fn_vehicle_docs_valid(p_vehicle uuid, p_until date DEFAULT current_date) RETURNS boolean
LANGUAGE sql STABLE AS $$
  SELECT EXISTS (SELECT 1 FROM vehicle WHERE id = p_vehicle)
     AND NOT EXISTS (
       SELECT 1
         FROM vehicle v
         JOIN vehicle_model vm ON vm.id = v.model_id
        CROSS JOIN LATERAL unnest(
              CASE WHEN vm.vehicle_type = 'CAR'
                   THEN ARRAY['REGISTRATION', 'TECHNICAL_INSPECTION', 'LIABILITY_INSURANCE']
                   ELSE ARRAY['REGISTRATION', 'LIABILITY_INSURANCE'] END) AS req(doc_type)
        WHERE v.id = p_vehicle
          AND NOT EXISTS (
                SELECT 1 FROM vehicle_document d
                 WHERE d.vehicle_id = p_vehicle AND d.doc_type = req.doc_type
                   AND (d.issued_at IS NULL OR d.issued_at <= current_date)
                   AND (d.valid_until IS NULL OR d.valid_until >= p_until)))
$$;

CREATE OR REPLACE FUNCTION trg_vehicle_available_docs() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.status = 'AVAILABLE' AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'AVAILABLE')
     AND NOT fn_vehicle_docs_valid(NEW.id) THEN
    PERFORM fn_fail('Vehicle chỉ được chuyển sang AVAILABLE khi mỗi loại giấy tờ bắt buộc (đăng ký, BH TNDS; đăng kiểm với ô tô) có bản còn hiệu lực');
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_vehicle_available_docs BEFORE INSERT OR UPDATE OF status ON vehicle
  FOR EACH ROW EXECUTE FUNCTION trg_vehicle_available_docs();

-- (7) Đổi chi nhánh quản lý của Vehicle
CREATE OR REPLACE FUNCTION trg_vehicle_branch_change() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE v_one_way boolean; v_actor uuid := fn_current_staff();
BEGIN
  IF NEW.managing_branch_id = OLD.managing_branch_id THEN RETURN NEW; END IF;
  -- (a) xe vừa được nhận lại tại chi nhánh trả của một đơn one-way (BR-S30)
  SELECT ro.pickup_branch_id = OLD.managing_branch_id AND ro.return_branch_id = NEW.managing_branch_id
    INTO v_one_way
    FROM rental_order ro
   WHERE ro.vehicle_id = NEW.id AND ro.actual_return_at IS NOT NULL
   ORDER BY ro.actual_return_at DESC LIMIT 1;
  IF COALESCE(v_one_way, false) THEN
    NULL;
  -- (b) ROM đổi cho xe đang AVAILABLE và không có lịch giữ hiệu lực trong tương lai
  ELSIF fn_is_rom(v_actor) AND OLD.status = 'AVAILABLE'
        AND NOT EXISTS (SELECT 1 FROM vehicle_schedule_hold h
                         WHERE h.vehicle_id = NEW.id AND h.is_active AND h.end_at > now()) THEN
    NULL;
  ELSE
    PERFORM fn_fail('Chi nhánh quản lý chỉ đổi khi nhận lại xe của đơn one-way, hoặc do ROM đổi cho xe AVAILABLE không có lịch giữ');
  END IF;
  PERFORM fn_audit(v_actor, NEW.managing_branch_id, 'CHANGE_MANAGING_BRANCH', 'Vehicle', NEW.id::text,
                   OLD.managing_branch_id::text, NEW.managing_branch_id::text,
                   jsonb_build_object('reason', CASE WHEN COALESCE(v_one_way, false) THEN 'ONE_WAY_RETURN' ELSE 'ROM' END));
  RETURN NEW;
END $$;
CREATE TRIGGER trg_vehicle_branch_change BEFORE UPDATE OF managing_branch_id ON vehicle
  FOR EACH ROW EXECUTE FUNCTION trg_vehicle_branch_change();

-- =============================================================================
-- MAPPING 3 – Đơn thuê
-- =============================================================================

-- (1) VehicleScheduleHold
ALTER TABLE vehicle_schedule_hold
  ADD CONSTRAINT ck_hold_single_source CHECK ((rental_order_id IS NULL) <> (maintenance_order_id IS NULL)),
  ADD CONSTRAINT ck_hold_period CHECK (end_at > start_at),
  ADD CONSTRAINT ex_hold_no_overlap EXCLUDE USING gist
      (vehicle_id WITH =, tstzrange(start_at, end_at) WITH &&) WHERE (is_active);

CREATE OR REPLACE FUNCTION trg_hold_vehicle_match() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.rental_order_id IS NOT NULL AND NOT EXISTS (
       SELECT 1 FROM rental_order WHERE id = NEW.rental_order_id AND vehicle_id = NEW.vehicle_id) THEN
    PERFORM fn_fail('Hold cho đơn phải có vehicle_id = RentalOrder.vehicle_id của đơn đó');
  END IF;
  IF NEW.maintenance_order_id IS NOT NULL AND NOT EXISTS (
       SELECT 1 FROM maintenance_order WHERE id = NEW.maintenance_order_id AND vehicle_id = NEW.vehicle_id) THEN
    PERFORM fn_fail('Hold cho lệnh bảo dưỡng phải có vehicle_id = MaintenanceOrder.vehicle_id');
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_hold_vehicle_match BEFORE INSERT OR UPDATE ON vehicle_schedule_hold
  FOR EACH ROW EXECUTE FUNCTION trg_hold_vehicle_match();

-- mỗi đơn có tối đa một lịch giữ xe còn hiệu lực
CREATE UNIQUE INDEX ux_hold_active_order ON vehicle_schedule_hold (rental_order_id)
  WHERE is_active AND rental_order_id IS NOT NULL;

-- (2) RentalOrder
ALTER TABLE rental_order
  ADD CONSTRAINT ck_rental_order_period CHECK (return_at > pickup_at),
  ADD CONSTRAINT ck_rental_order_approved CHECK ((approved_by_staff_id IS NULL) = (approved_at IS NULL)),
  ADD CONSTRAINT ck_rental_order_actual CHECK (
      actual_return_at IS NULL OR (actual_pickup_at IS NOT NULL AND actual_return_at >= actual_pickup_at)),
  -- tập trạng thái RentalOrder FSM (Bảng 4.11)
  ADD CONSTRAINT ck_rental_order_status CHECK (status IN (
      'PENDING_APPROVAL', 'CONFIRMED', 'IN_PROGRESS', 'OVERDUE', 'RETURNED', 'OPERATIONALLY_CLOSED',
      'SETTLED', 'REJECTED', 'CANCELLED', 'NO_SHOW'));

-- chỉ mục cho tác vụ nền: hết hạn giữ chỗ tạm (BR-S36) và quá hạn trả
CREATE INDEX ix_rental_order_hold_expiry ON rental_order (hold_expires_at)
  WHERE status = 'CONFIRMED' AND hold_expires_at IS NOT NULL;
CREATE INDEX ix_rental_order_overdue ON rental_order (return_at)
  WHERE status = 'IN_PROGRESS';

-- xe được phân bổ phải thuộc model_id của đơn và có giấy tờ bắt buộc còn hiệu lực đến hết lượt thuê (C6)
CREATE OR REPLACE FUNCTION trg_rental_order_vehicle() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.vehicle_id IS NULL THEN RETURN NEW; END IF;
  -- kiểm lại cả khi gia hạn (đổi return_at): giấy tờ phải còn hiệu lực đến ngày trả mới (C6)
  IF TG_OP = 'UPDATE' AND NEW.vehicle_id = OLD.vehicle_id AND NEW.model_id = OLD.model_id
     AND NEW.return_at = OLD.return_at THEN RETURN NEW; END IF;
  IF NOT EXISTS (SELECT 1 FROM vehicle WHERE id = NEW.vehicle_id AND model_id = NEW.model_id) THEN
    PERFORM fn_fail('Xe được phân bổ phải thuộc model_id của đơn');
  END IF;
  IF NOT fn_vehicle_docs_valid(NEW.vehicle_id, NEW.return_at::date) THEN
    PERFORM fn_fail('Xe được phân bổ phải có giấy tờ bắt buộc còn hiệu lực đến hết lượt thuê (C6)');
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_rental_order_vehicle BEFORE INSERT OR UPDATE OF vehicle_id, model_id, return_at ON rental_order
  FOR EACH ROW EXECUTE FUNCTION trg_rental_order_vehicle();

-- (3) Quan hệ 1:1 (UNIQUE do Prisma) + điểm đánh giá
ALTER TABLE service_review
  ADD CONSTRAINT ck_service_review_rating CHECK (
        overall_rating BETWEEN 1 AND 5
    AND (vehicle_rating IS NULL OR vehicle_rating BETWEEN 1 AND 5)
    AND (staff_rating IS NULL OR staff_rating BETWEEN 1 AND 5));

-- (4) RentalExtension
ALTER TABLE rental_extension
  ADD CONSTRAINT ck_rental_extension_period CHECK (new_return_at > old_return_at),
  ADD CONSTRAINT ck_rental_extension_amount CHECK (extension_amount >= 0);

CREATE OR REPLACE FUNCTION trg_rental_extension_before() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM rental_contract WHERE id = NEW.contract_id AND rental_order_id = NEW.rental_order_id) THEN
    PERFORM fn_fail('contract_id phải là hợp đồng của chính rental_order_id');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM rental_order WHERE id = NEW.rental_order_id AND return_at = NEW.old_return_at) THEN
    PERFORM fn_fail('old_return_at phải bằng return_at hiện tại của đơn');
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_rental_extension_before BEFORE INSERT ON rental_extension
  FOR EACH ROW EXECUTE FUNCTION trg_rental_extension_before();

-- nối hold của đơn thêm đúng phần gia hạn. end_at của hold đã cộng khoảng đệm quay vòng, nên
-- dời end_at theo (new_return_at − old_return_at) để giữ nguyên khoảng đệm, không so end_at với return_at.
-- EXCLUDE ex_hold_no_overlap từ chối nếu xe không còn trống.
CREATE OR REPLACE FUNCTION trg_rental_extension_after() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE n int;
BEGIN
  UPDATE vehicle_schedule_hold SET end_at = end_at + (NEW.new_return_at - NEW.old_return_at)
   WHERE rental_order_id = NEW.rental_order_id AND is_active;
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n = 0 AND EXISTS (SELECT 1 FROM rental_order WHERE id = NEW.rental_order_id AND vehicle_id IS NOT NULL) THEN
    PERFORM fn_fail('Gia hạn: đơn đã có xe nhưng không có lịch giữ xe còn hiệu lực để nối');
  END IF;
  UPDATE rental_order SET return_at = NEW.new_return_at WHERE id = NEW.rental_order_id;
  RETURN NULL;
END $$;
CREATE TRIGGER trg_rental_extension_after AFTER INSERT ON rental_extension
  FOR EACH ROW EXECUTE FUNCTION trg_rental_extension_after();

-- (5) PriceSnapshot
ALTER TABLE price_snapshot
  ADD CONSTRAINT ck_price_snapshot_amounts CHECK (
      hourly_rate >= 0 AND daily_rate >= 0 AND rental_amount >= 0 AND deposit_amount >= 0 AND one_way_fee >= 0);

CREATE OR REPLACE FUNCTION trg_price_snapshot() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE ro rental_order%ROWTYPE; v_fee text;
BEGIN
  SELECT * INTO ro FROM rental_order WHERE id = NEW.rental_order_id;
  IF NOT EXISTS (SELECT 1 FROM price_list WHERE id = NEW.price_list_id AND model_id = ro.model_id
                   AND effective_from <= NEW.created_at AND (effective_to IS NULL OR effective_to > NEW.created_at)) THEN
    PERFORM fn_fail('price_list_id phải cùng VehicleModel với đơn và đang hiệu lực tại created_at');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM deposit_rate WHERE id = NEW.deposit_rate_id AND model_id = ro.model_id
                   AND effective_from <= NEW.created_at AND (effective_to IS NULL OR effective_to > NEW.created_at)) THEN
    PERFORM fn_fail('deposit_rate_id phải cùng VehicleModel với đơn và đang hiệu lực tại created_at');
  END IF;
  IF ro.pickup_branch_id = ro.return_branch_id AND NEW.one_way_fee > 0 THEN
    PERFORM fn_fail('one_way_fee chỉ > 0 khi chi nhánh nhận khác chi nhánh trả');
  END IF;
  IF ro.pickup_branch_id <> ro.return_branch_id THEN
    v_fee := fn_param('ONE_WAY_FEE', NEW.created_at);
    IF v_fee IS NOT NULL AND NEW.one_way_fee <> v_fee::numeric THEN
      PERFORM fn_fail(format('one_way_fee phải lấy từ PolicyParameter ONE_WAY_FEE (= %s)', v_fee));
    END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_price_snapshot BEFORE INSERT OR UPDATE ON price_snapshot
  FOR EACH ROW EXECUTE FUNCTION trg_price_snapshot();

-- (6) RenterVerificationDocument: giấy tờ phải thuộc khách của đơn
CREATE OR REPLACE FUNCTION trg_rvd_owner() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (
      SELECT 1 FROM renter_verification rv
        JOIN rental_order ro ON ro.id = rv.rental_order_id
        JOIN identity_document d ON d.id = NEW.identity_document_id
       WHERE rv.id = NEW.verification_id AND d.customer_id = ro.customer_id) THEN
    PERFORM fn_fail('IdentityDocument được đối chiếu phải thuộc customer_id của đơn');
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_rvd_owner BEFORE INSERT OR UPDATE ON renter_verification_document
  FOR EACH ROW EXECUTE FUNCTION trg_rvd_owner();

-- (7) RentalContract
ALTER TABLE rental_contract
  ADD CONSTRAINT ck_rental_contract_period CHECK (effective_to > effective_from);
CREATE TRIGGER trg_rental_contract_published BEFORE INSERT OR UPDATE OF policy_id, version_no ON rental_contract
  FOR EACH ROW EXECUTE FUNCTION trg_ref_published_policy_version();

-- =============================================================================
-- MAPPING 4 – Kiểm tra & sẵn sàng
-- =============================================================================

-- (1) Inspection
ALTER TABLE inspection
  ADD CONSTRAINT ck_inspection_energy CHECK (energy_level BETWEEN 0 AND 100),
  ADD CONSTRAINT ck_inspection_odometer CHECK (odometer >= 0),
  -- tập trạng thái Inspection FSM (Bảng 4.13)
  ADD CONSTRAINT ck_inspection_status CHECK (status IN ('IN_PROGRESS', 'RECORDED', 'CONFIRMED', 'COMPARED', 'VOIDED'));

CREATE OR REPLACE FUNCTION trg_inspection_consistency() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE ro rental_order%ROWTYPE; v_pickup_odo int; v_branch uuid;
BEGIN
  SELECT * INTO ro FROM rental_order WHERE id = NEW.rental_order_id;
  v_branch := CASE NEW.inspection_type WHEN 'PICKUP' THEN ro.pickup_branch_id ELSE ro.return_branch_id END;
  IF ro.vehicle_id IS DISTINCT FROM NEW.vehicle_id THEN
    PERFORM fn_fail('Inspection.vehicle_id phải bằng xe được phân bổ của đơn');
  END IF;
  IF NEW.branch_id IS DISTINCT FROM v_branch THEN
    PERFORM fn_fail('Inspection.branch_id phải là chi nhánh nhận tại (PICKUP) hoặc trả tại (RETURN) của đơn');
  END IF;
  IF NEW.inspection_type = 'RETURN' THEN
    SELECT max(odometer) INTO v_pickup_odo FROM inspection
     WHERE rental_order_id = NEW.rental_order_id AND inspection_type = 'PICKUP' AND void_reason IS NULL;
    IF v_pickup_odo IS NOT NULL AND NEW.odometer < v_pickup_odo THEN
      PERFORM fn_fail('odometer RETURN phải >= odometer PICKUP của cùng đơn');
    END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_inspection_consistency BEFORE INSERT OR UPDATE OF rental_order_id, vehicle_id, branch_id, inspection_type, odometer
  ON inspection FOR EACH ROW EXECUTE FUNCTION trg_inspection_consistency();

-- (2) InspectionItem: phụ kiện được kiểm đếm phải áp dụng cho model của xe
CREATE OR REPLACE FUNCTION trg_inspection_item_accessory() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.accessory_type_id IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM inspection i JOIN vehicle v ON v.id = i.vehicle_id
        JOIN accessory_type_model atm ON atm.model_id = v.model_id AND atm.accessory_type_id = NEW.accessory_type_id
       WHERE i.id = NEW.inspection_id) THEN
    PERFORM fn_fail('AccessoryType được kiểm đếm phải áp dụng cho VehicleModel của xe (AccessoryTypeModel)');
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_inspection_item_accessory BEFORE INSERT OR UPDATE OF accessory_type_id, inspection_id ON inspection_item
  FOR EACH ROW EXECUTE FUNCTION trg_inspection_item_accessory();

-- (3) InspectionPhoto: FK phức hợp (inspection_id, item_code) → InspectionItem
CREATE OR REPLACE FUNCTION trg_inspection_photo_item() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (
      SELECT 1 FROM inspection_item WHERE inspection_id = NEW.inspection_id AND item_code = NEW.item_code) THEN
    PERFORM fn_fail('(inspection_id, item_code) của InspectionPhoto phải tồn tại trong InspectionItem');
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_inspection_photo_item BEFORE INSERT OR UPDATE OF inspection_id, item_code ON inspection_photo
  FOR EACH ROW EXECUTE FUNCTION trg_inspection_photo_item();

CREATE OR REPLACE FUNCTION trg_inspection_item_referenced() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF (TG_OP = 'DELETE' OR NEW.item_code <> OLD.item_code OR NEW.inspection_id <> OLD.inspection_id)
     AND EXISTS (SELECT 1 FROM inspection_photo WHERE inspection_id = OLD.inspection_id AND item_code = OLD.item_code) THEN
    PERFORM fn_fail('InspectionItem đang được InspectionPhoto minh họa (RESTRICT)');
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END $$;
CREATE TRIGGER trg_inspection_item_referenced BEFORE UPDATE OR DELETE ON inspection_item
  FOR EACH ROW EXECUTE FUNCTION trg_inspection_item_referenced();

-- (4) InspectionDiscrepancy
ALTER TABLE inspection_discrepancy
  ADD CONSTRAINT ck_discrepancy_distinct CHECK (baseline_inspection_id <> detected_inspection_id);

CREATE OR REPLACE FUNCTION trg_discrepancy_consistency() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE b inspection%ROWTYPE; d inspection%ROWTYPE;
BEGIN
  SELECT * INTO b FROM inspection WHERE id = NEW.baseline_inspection_id;
  SELECT * INTO d FROM inspection WHERE id = NEW.detected_inspection_id;
  IF b.inspection_type <> 'PICKUP' OR d.inspection_type <> 'RETURN' THEN
    PERFORM fn_fail('baseline phải là Inspection PICKUP, detected phải là Inspection RETURN');
  END IF;
  IF b.rental_order_id <> d.rental_order_id OR b.vehicle_id <> d.vehicle_id THEN
    PERFORM fn_fail('Hai Inspection của sai lệch phải cùng đơn, cùng xe');
  END IF;
  IF b.void_reason IS NOT NULL OR d.void_reason IS NOT NULL THEN
    PERFORM fn_fail('Inspection có void_reason không được dùng làm mốc so sánh');
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_discrepancy_consistency BEFORE INSERT OR UPDATE OF baseline_inspection_id, detected_inspection_id
  ON inspection_discrepancy FOR EACH ROW EXECUTE FUNCTION trg_discrepancy_consistency();

-- (5) DiscrepancyEvidence: ảnh phải thuộc một trong hai Inspection của sai lệch
CREATE OR REPLACE FUNCTION trg_discrepancy_evidence() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (
      SELECT 1 FROM inspection_discrepancy x JOIN inspection_photo p ON p.id = NEW.photo_id
       WHERE x.id = NEW.discrepancy_id AND p.inspection_id IN (x.baseline_inspection_id, x.detected_inspection_id)) THEN
    PERFORM fn_fail('Ảnh bằng chứng phải thuộc Inspection baseline hoặc detected của sai lệch');
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_discrepancy_evidence BEFORE INSERT OR UPDATE ON discrepancy_evidence
  FOR EACH ROW EXECUTE FUNCTION trg_discrepancy_evidence();

-- (6) ReadinessCheck.result – dẫn xuất, không lưu
CREATE OR REPLACE VIEW v_readiness_check AS
SELECT rc.*,
       (c1_cleaning_safety AND c2_energy AND c3_accessories AND c4_no_open_incident
        AND c5_no_maintenance_flag AND c6_legal_docs) AS result
FROM readiness_check rc;

-- =============================================================================
-- MAPPING 5 – Sự cố & bảo dưỡng
-- =============================================================================

-- (1) Incident
ALTER TABLE incident
  ADD CONSTRAINT ck_incident_verified CHECK ((verified_by_staff_id IS NULL) = (verified_at IS NULL)),
  ADD CONSTRAINT ck_incident_approved CHECK ((approved_by_staff_id IS NULL) = (approved_at IS NULL)),
  -- tập trạng thái Incident FSM (Bảng 4.15)
  ADD CONSTRAINT ck_incident_status CHECK (status IN ('RECORDED', 'VERIFIED', 'PROPOSAL', 'PROCESSED', 'DISPUTED', 'CLOSED'));

-- Chi nhánh quản lý của xe tại thời điểm p_at, dựng lại từ lưu vết CHANGE_MANAGING_BRANCH
-- (trg_vehicle_branch_change ghi from_state / to_state cho mọi lần đổi):
--   có lần đổi trước p_at → to_state của lần gần nhất; chỉ có lần đổi sau p_at → from_state của lần đầu tiên sau đó;
--   chưa từng đổi → chi nhánh hiện tại.
CREATE OR REPLACE FUNCTION fn_vehicle_branch_at(p_vehicle uuid, p_at timestamptz) RETURNS uuid
LANGUAGE sql STABLE AS $$
  SELECT COALESCE(
    (SELECT to_state::uuid FROM audit_event
      WHERE entity_type = 'Vehicle' AND entity_id = p_vehicle::text AND action = 'CHANGE_MANAGING_BRANCH'
        AND occurred_at <= p_at
      ORDER BY occurred_at DESC, id DESC LIMIT 1),
    (SELECT from_state::uuid FROM audit_event
      WHERE entity_type = 'Vehicle' AND entity_id = p_vehicle::text AND action = 'CHANGE_MANAGING_BRANCH'
        AND occurred_at > p_at
      ORDER BY occurred_at ASC, id ASC LIMIT 1),
    (SELECT managing_branch_id FROM vehicle WHERE id = p_vehicle))
$$;

-- Branch "thuộc CN" = chi nhánh quản lý phương tiện tại thời điểm xảy ra (occurred_at), không phải hiện tại
CREATE OR REPLACE FUNCTION trg_incident_branch() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.branch_id IS DISTINCT FROM fn_vehicle_branch_at(NEW.vehicle_id, NEW.occurred_at) THEN
    PERFORM fn_fail('Incident.branch_id phải là chi nhánh quản lý phương tiện tại thời điểm xảy ra (occurred_at)');
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_incident_branch BEFORE INSERT OR UPDATE OF vehicle_id, branch_id, occurred_at ON incident
  FOR EACH ROW EXECUTE FUNCTION trg_incident_branch();

-- (2) TrafficViolation
ALTER TABLE traffic_violation
  ADD CONSTRAINT ck_traffic_violation_due CHECK (due_at > violation_at),
  ADD CONSTRAINT ck_traffic_violation_fine CHECK (fine_amount >= 0);

CREATE OR REPLACE FUNCTION trg_traffic_violation() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE v_plate text; ro rental_order%ROWTYPE;
BEGIN
  SELECT v.plate_number INTO v_plate FROM incident i JOIN vehicle v ON v.id = i.vehicle_id WHERE i.id = NEW.incident_id;
  IF v_plate IS DISTINCT FROM NEW.license_plate THEN
    PERFORM fn_fail('license_plate phải trùng plate_number của Vehicle mà sự cố xảy ra với');
  END IF;
  SELECT ro2.* INTO ro FROM incident i JOIN rental_order ro2 ON ro2.id = i.rental_order_id WHERE i.id = NEW.incident_id;
  IF ro.id IS NULL THEN
    PERFORM fn_fail('Vi phạm giao thông phải thuộc một đơn thuê (Incident.rental_order_id bắt buộc) – BR-S13');
  END IF;
  IF ro.actual_pickup_at IS NULL OR NEW.violation_at < ro.actual_pickup_at
     OR NEW.violation_at > COALESCE(ro.actual_return_at, now()) THEN
    PERFORM fn_fail('violation_at phải nằm trong khoảng từ bàn giao đến nhận lại xe của đơn (BR-S13)');
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_traffic_violation BEFORE INSERT OR UPDATE ON traffic_violation
  FOR EACH ROW EXECUTE FUNCTION trg_traffic_violation();

-- (4) Complaint
ALTER TABLE complaint
  ADD CONSTRAINT ck_complaint_single_target CHECK ((incident_id IS NULL) <> (order_charge_id IS NULL));

CREATE OR REPLACE FUNCTION trg_complaint() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE v_owner uuid; v_base timestamptz; v_days text; v_basis uuid;
BEGIN
  IF NEW.incident_id IS NOT NULL THEN
    SELECT ro.customer_id, i.processed_at INTO v_owner, v_base
      FROM incident i JOIN rental_order ro ON ro.id = i.rental_order_id WHERE i.id = NEW.incident_id;
  ELSE
    SELECT ro.customer_id, oc.created_at, oc.incident_id INTO v_owner, v_base, v_basis
      FROM order_charge oc JOIN rental_order ro ON ro.id = oc.rental_order_id WHERE oc.id = NEW.order_charge_id;
    IF v_basis IS NOT NULL THEN
      PERFORM fn_fail('Khoản phí căn cứ sự cố phải được khiếu nại qua "về sự cố", không qua "về khoản phí"');
    END IF;
  END IF;
  IF v_owner IS DISTINCT FROM NEW.customer_id THEN
    PERFORM fn_fail('Incident / OrderCharge bị khiếu nại phải thuộc RentalOrder do chính customer_id đặt');
  END IF;
  v_days := fn_param('COMPLAINT_WINDOW_DAYS', NEW.submitted_at);
  IF v_days IS NOT NULL AND v_base IS NOT NULL AND NEW.submitted_at > v_base + make_interval(days => v_days::int) THEN
    PERFORM fn_fail(format('Khiếu nại quá hạn %s ngày kể từ khi khách được thông báo kết quả (BR-P04)', v_days));
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_complaint BEFORE INSERT OR UPDATE OF customer_id, incident_id, order_charge_id, submitted_at ON complaint
  FOR EACH ROW EXECUTE FUNCTION trg_complaint();

-- (5) MaintenanceOrder
ALTER TABLE maintenance_order
  ADD CONSTRAINT ck_maintenance_previous CHECK (previous_order_id <> id),
  ADD CONSTRAINT ck_maintenance_garage CHECK (
       (mode = 'GARAGE'   AND garage_name IS NOT NULL AND garage_contact IS NOT NULL)
    OR (mode = 'INTERNAL' AND garage_name IS NULL AND garage_contact IS NULL)),
  ADD CONSTRAINT ck_maintenance_cost CHECK (cost IS NULL OR cost >= 0),
  ADD CONSTRAINT ck_maintenance_completed_odo CHECK ((completed_at IS NULL) = (completed_odometer IS NULL)),
  ADD CONSTRAINT ck_maintenance_completed_odo_nonneg CHECK (completed_odometer IS NULL OR completed_odometer >= 0),
  -- tập trạng thái MaintenanceOrder FSM (Bảng 4.17); COMPLETED khi và chỉ khi có completed_at
  ADD CONSTRAINT ck_maintenance_status CHECK (status IN ('OPEN', 'IN_PROGRESS', 'AT_GARAGE', 'COMPLETED', 'CANCELLED')),
  ADD CONSTRAINT ck_maintenance_completed CHECK ((status = 'COMPLETED') = (completed_at IS NOT NULL));

-- completed_odometer >= ODO hiện tại của xe, rồi cập nhật Vehicle.odometer (ODO chỉ tăng)
CREATE OR REPLACE FUNCTION trg_maintenance_completed_odometer() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE v_odo int;
BEGIN
  IF NEW.completed_odometer IS NULL
     OR (TG_OP = 'UPDATE' AND NEW.completed_odometer IS NOT DISTINCT FROM OLD.completed_odometer) THEN
    RETURN NEW;
  END IF;
  SELECT odometer INTO v_odo FROM vehicle WHERE id = NEW.vehicle_id FOR UPDATE;
  IF NEW.completed_odometer < v_odo THEN
    PERFORM fn_fail(format('completed_odometer (%s) không được nhỏ hơn ODO hiện tại của xe (%s)', NEW.completed_odometer, v_odo));
  END IF;
  UPDATE vehicle SET odometer = NEW.completed_odometer WHERE id = NEW.vehicle_id;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_maintenance_completed_odometer BEFORE INSERT OR UPDATE OF completed_odometer ON maintenance_order
  FOR EACH ROW EXECUTE FUNCTION trg_maintenance_completed_odometer();

CREATE OR REPLACE FUNCTION trg_maintenance_previous() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.previous_order_id IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM maintenance_order WHERE id = NEW.previous_order_id AND vehicle_id = NEW.vehicle_id) THEN
    PERFORM fn_fail('Lệnh trước phải là lệnh của cùng phương tiện');
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_maintenance_previous BEFORE INSERT OR UPDATE OF previous_order_id, vehicle_id ON maintenance_order
  FOR EACH ROW EXECUTE FUNCTION trg_maintenance_previous();

-- consecutive_no – dẫn xuất (đếm chuỗi lệnh qua previous_order_id)
CREATE OR REPLACE VIEW v_maintenance_order_chain AS
WITH RECURSIVE chain AS (
  SELECT id, previous_order_id, 1 AS consecutive_no FROM maintenance_order WHERE previous_order_id IS NULL
  UNION ALL
  SELECT m.id, m.previous_order_id, c.consecutive_no + 1
  FROM maintenance_order m JOIN chain c ON m.previous_order_id = c.id
)
SELECT id AS maintenance_order_id, consecutive_no FROM chain;

-- (7) GarageHandover
CREATE OR REPLACE FUNCTION trg_garage_handover() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE v_handover timestamptz;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM maintenance_order WHERE id = NEW.maintenance_order_id AND mode = 'GARAGE') THEN
    PERFORM fn_fail('Giao nhận garage chỉ áp dụng cho lệnh sửa tại garage ngoài');
  END IF;
  IF NEW.direction = 'RECEIVE' THEN
    SELECT performed_at INTO v_handover FROM garage_handover
     WHERE maintenance_order_id = NEW.maintenance_order_id AND direction = 'HANDOVER';
    IF v_handover IS NULL OR NEW.performed_at <= v_handover THEN
      PERFORM fn_fail('Lượt nhận xe phải có performed_at sau lượt giao xe của cùng lệnh');
    END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_garage_handover BEFORE INSERT OR UPDATE ON garage_handover
  FOR EACH ROW EXECUTE FUNCTION trg_garage_handover();

-- =============================================================================
-- MAPPING 6 – Tài chính & bàn giao ca
-- =============================================================================

-- (2)(4) Payment
ALTER TABLE payment
  ADD CONSTRAINT ck_payment_amount CHECK (amount > 0),
  ADD CONSTRAINT ck_payment_single_target CHECK (deposit_id IS NULL OR order_charge_id IS NULL),
  ADD CONSTRAINT ck_payment_purpose_target CHECK (
       (purpose IN ('DEPOSIT', 'DEPOSIT_REFUND', 'DEBT_PAYMENT') AND deposit_id IS NOT NULL)
    OR (purpose = 'CHARGE_PAYMENT' AND order_charge_id IS NOT NULL)),
  ADD CONSTRAINT ck_payment_debt_in CHECK (
       purpose <> 'DEBT_PAYMENT' OR reversal_of_payment_id IS NOT NULL OR direction = 'IN'),
  ADD CONSTRAINT ck_payment_cash_float CHECK ((method = 'CASH') = (cash_float_id IS NOT NULL)),
  ADD CONSTRAINT ck_payment_cash_collector CHECK (method <> 'CASH' OR collected_by_staff_id IS NOT NULL),
  ADD CONSTRAINT ck_payment_gateway_ref CHECK (method = 'CASH' OR gateway_txn_ref IS NOT NULL),
  ADD CONSTRAINT ck_payment_not_self_reversal CHECK (reversal_of_payment_id <> id),
  -- tiền mặt ghi thẳng SUCCESS; VNPay đi PENDING → SUCCESS / FAILED / CANCELLED
  ADD CONSTRAINT ck_payment_status CHECK (status IN ('PENDING', 'SUCCESS', 'FAILED', 'CANCELLED'));

CREATE OR REPLACE FUNCTION trg_payment_before() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE o payment%ROWTYPE; v_reversed numeric;
BEGIN
  IF NEW.deposit_id IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM deposit WHERE id = NEW.deposit_id AND rental_order_id = NEW.rental_order_id) THEN
    PERFORM fn_fail('Deposit được trỏ tới phải cùng rental_order_id với Payment');
  END IF;
  IF NEW.order_charge_id IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM order_charge WHERE id = NEW.order_charge_id AND rental_order_id = NEW.rental_order_id) THEN
    PERFORM fn_fail('OrderCharge được trỏ tới phải cùng rental_order_id với Payment');
  END IF;
  IF NEW.purpose = 'DEBT_PAYMENT' AND NEW.reversal_of_payment_id IS NULL
     AND NOT EXISTS (SELECT 1 FROM deposit WHERE id = NEW.deposit_id AND status = 'DEBT') THEN
    PERFORM fn_fail('Payment trả công nợ chỉ cho Deposit đang ở trạng thái DEBT');
  END IF;
  IF NEW.reversal_of_payment_id IS NOT NULL THEN
    SELECT * INTO o FROM payment WHERE id = NEW.reversal_of_payment_id;
    IF o.reversal_of_payment_id IS NOT NULL THEN
      PERFORM fn_fail('Không được hoàn tác một giao dịch hoàn tác');
    END IF;
    IF NEW.direction = o.direction THEN
      PERFORM fn_fail('Giao dịch hoàn tác phải có direction ngược với giao dịch gốc');
    END IF;
    IF (NEW.purpose, NEW.deposit_id, NEW.order_charge_id, NEW.rental_order_id)
       IS DISTINCT FROM (o.purpose, o.deposit_id, o.order_charge_id, o.rental_order_id) THEN
      PERFORM fn_fail('Giao dịch hoàn tác phải cùng purpose và cùng đối tượng với giao dịch gốc');
    END IF;
    -- chỉ cộng các giao dịch hoàn tác chưa thất bại: FAILED / CANCELLED không giữ tiền nên không chặn lần hoàn sau;
    -- PENDING vẫn được cộng để không hoàn trùng khi giao dịch trước chưa có kết quả
    SELECT COALESCE(sum(amount), 0) INTO v_reversed FROM payment
     WHERE reversal_of_payment_id = o.id AND id <> NEW.id AND status NOT IN ('FAILED', 'CANCELLED');
    IF NEW.status NOT IN ('FAILED', 'CANCELLED') AND v_reversed + NEW.amount > o.amount THEN
      PERFORM fn_fail('Tổng amount các giao dịch hoàn tác không được vượt amount của giao dịch gốc');
    END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_payment_before BEFORE INSERT OR UPDATE ON payment
  FOR EACH ROW EXECUTE FUNCTION trg_payment_before();

-- (5) Deposit: số dư lưu sẵn phải khớp tổng Payment
ALTER TABLE deposit
  ADD CONSTRAINT ck_deposit_non_negative CHECK (
        required_amount >= 0 AND held_amount >= 0 AND deducted_amount >= 0 AND holdback_amount >= 0
    AND refunded_amount >= 0 AND debt_amount >= 0 AND written_off_amount >= 0),
  ADD CONSTRAINT ck_deposit_writeoff_staff CHECK ((written_off_by_staff_id IS NOT NULL) = (status = 'WRITTEN_OFF')),
  ADD CONSTRAINT ck_deposit_writeoff_reason CHECK (status <> 'WRITTEN_OFF' OR writeoff_reason IS NOT NULL),
  ADD CONSTRAINT ck_deposit_closed CHECK (
      (closed_at IS NOT NULL) = (status IN ('REFUNDED', 'CLEARED', 'WRITTEN_OFF', 'FORFEITED', 'CANCELLED'))),
  -- tập trạng thái Deposit FSM (Bảng 4.19)
  ADD CONSTRAINT ck_deposit_status CHECK (status IN (
      'PENDING', 'HELD', 'SETTLING', 'HOLDBACK', 'DEBT', 'REFUNDED', 'CLEARED', 'WRITTEN_OFF', 'FORFEITED', 'CANCELLED'));

-- tổng ròng Payment theo purpose (tiền vào − tiền ra; giao dịch hoàn tác tự triệt tiêu)
CREATE OR REPLACE FUNCTION fn_deposit_net(p_deposit uuid, p_purpose payment_purpose, p_dir payment_direction)
RETURNS numeric LANGUAGE sql STABLE AS $$
  SELECT COALESCE(sum(CASE WHEN direction = p_dir THEN amount ELSE -amount END), 0)
  FROM payment WHERE deposit_id = p_deposit AND purpose = p_purpose AND fn_payment_counts(status)
$$;

CREATE OR REPLACE FUNCTION trg_deposit_before() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE v_required numeric; v_paid_debt numeric;
BEGIN
  SELECT deposit_amount INTO v_required FROM price_snapshot WHERE rental_order_id = NEW.rental_order_id;
  IF v_required IS NULL OR NEW.required_amount <> v_required THEN
    PERFORM fn_fail('required_amount phải bằng PriceSnapshot.deposit_amount của đơn');
  END IF;
  IF NEW.held_amount <> fn_deposit_net(NEW.id, 'DEPOSIT', 'IN')
     OR NEW.refunded_amount <> fn_deposit_net(NEW.id, 'DEPOSIT_REFUND', 'OUT') THEN
    PERFORM fn_fail('held_amount / refunded_amount phải khớp tổng Payment tương ứng');
  END IF;
  v_paid_debt := fn_deposit_net(NEW.id, 'DEBT_PAYMENT', 'IN');
  IF NEW.status = 'WRITTEN_OFF' AND (TG_OP = 'INSERT' OR OLD.status <> 'WRITTEN_OFF') THEN
    IF NOT fn_is_rom(NEW.written_off_by_staff_id) THEN
      PERFORM fn_fail('Người xóa nợ phải có vai trò ROM (BRANCH_MANAGER) còn hiệu lực');
    END IF;
    IF NEW.written_off_amount <> NEW.debt_amount - v_paid_debt THEN
      PERFORM fn_fail('written_off_amount phải bằng công nợ còn lại tại thời điểm xóa nợ');
    END IF;
  END IF;
  IF NEW.debt_amount - v_paid_debt - NEW.written_off_amount < 0 THEN
    PERFORM fn_fail('Công nợ còn lại (debt − trả nợ − xóa nợ) không được âm');
  END IF;
  IF NEW.status IN ('CLEARED', 'WRITTEN_OFF') AND (TG_OP = 'INSERT' OR OLD.status <> NEW.status)
     AND NEW.holdback_until IS NOT NULL AND now() < NEW.holdback_until THEN
    PERFORM fn_fail('CLEARED / WRITTEN_OFF chỉ đạt sau holdback_until');
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_deposit_before BEFORE INSERT OR UPDATE ON deposit
  FOR EACH ROW EXECUTE FUNCTION trg_deposit_before();

-- Payment thay đổi → cập nhật số dư của Deposit
CREATE OR REPLACE FUNCTION trg_payment_sync_deposit() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE d uuid;
BEGIN
  FOR d IN SELECT DISTINCT x FROM unnest(ARRAY[
             CASE WHEN TG_OP <> 'INSERT' THEN OLD.deposit_id END,
             CASE WHEN TG_OP <> 'DELETE' THEN NEW.deposit_id END]) AS x WHERE x IS NOT NULL LOOP
    UPDATE deposit SET held_amount     = fn_deposit_net(d, 'DEPOSIT', 'IN'),
                       refunded_amount = fn_deposit_net(d, 'DEPOSIT_REFUND', 'OUT')
     WHERE id = d;
  END LOOP;
  RETURN NULL;
END $$;
CREATE TRIGGER trg_payment_sync_deposit AFTER INSERT OR UPDATE OR DELETE ON payment
  FOR EACH ROW EXECUTE FUNCTION trg_payment_sync_deposit();

CREATE OR REPLACE VIEW v_deposit_debt AS
SELECT d.id AS deposit_id,
       d.debt_amount - fn_deposit_net(d.id, 'DEBT_PAYMENT', 'IN') - d.written_off_amount AS remaining_debt
FROM deposit d;

-- (6) OrderCharge
ALTER TABLE order_charge
  ADD CONSTRAINT ck_order_charge_amount CHECK (amount >= 0),
  ADD CONSTRAINT ck_order_charge_single_basis CHECK (num_nonnulls(discrepancy_id, incident_id, extension_id) <= 1),
  ADD CONSTRAINT ck_order_charge_type CHECK (
        (charge_type = 'DISCREPANCY') = (discrepancy_id IS NOT NULL)
    AND (charge_type = 'INCIDENT')    = (incident_id IS NOT NULL)
    AND (charge_type = 'EXTENSION')   = (extension_id IS NOT NULL));

CREATE OR REPLACE FUNCTION trg_order_charge_basis() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE v_order uuid; v_ext_amount numeric;
BEGIN
  IF NEW.discrepancy_id IS NOT NULL THEN
    SELECT i.rental_order_id INTO v_order FROM inspection_discrepancy x
      JOIN inspection i ON i.id = x.detected_inspection_id WHERE x.id = NEW.discrepancy_id;
  ELSIF NEW.incident_id IS NOT NULL THEN
    SELECT rental_order_id INTO v_order FROM incident WHERE id = NEW.incident_id;
  ELSIF NEW.extension_id IS NOT NULL THEN
    SELECT rental_order_id, extension_amount INTO v_order, v_ext_amount FROM rental_extension WHERE id = NEW.extension_id;
    IF NEW.amount <> v_ext_amount THEN
      PERFORM fn_fail('Khoản phí căn cứ gia hạn phải có amount = RentalExtension.extension_amount');
    END IF;
  ELSE
    RETURN NEW;
  END IF;
  IF v_order IS DISTINCT FROM NEW.rental_order_id THEN
    PERFORM fn_fail('Căn cứ của khoản phí phải thuộc chính đơn của khoản phí');
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_order_charge_basis BEFORE INSERT OR UPDATE ON order_charge
  FOR EACH ROW EXECUTE FUNCTION trg_order_charge_basis();

-- Shift / CashFloat
ALTER TABLE shift
  ADD CONSTRAINT ck_shift_period CHECK (ended_at IS NULL OR ended_at > started_at);

-- (7) ShiftHandover
ALTER TABLE shift_handover
  ADD CONSTRAINT ck_shift_handover_distinct CHECK (to_shift_id IS NULL OR to_shift_id <> from_shift_id),
  -- tập trạng thái ShiftHandover FSM (Bảng 4.21)
  ADD CONSTRAINT ck_shift_handover_status CHECK (status IN (
      'DRAFT', 'SUBMITTED', 'DISCREPANCY', 'ESCALATED', 'ACKNOWLEDGED', 'RESOLVED'));

CREATE OR REPLACE FUNCTION trg_shift_handover() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE f shift%ROWTYPE; t shift%ROWTYPE;
BEGIN
  IF NEW.to_shift_id IS NOT NULL THEN
    SELECT * INTO f FROM shift WHERE id = NEW.from_shift_id;
    SELECT * INTO t FROM shift WHERE id = NEW.to_shift_id;
    IF f.branch_id <> t.branch_id THEN
      PERFORM fn_fail('Ca bàn giao và ca tiếp nhận phải cùng Branch');
    END IF;
    IF t.started_at <= f.started_at THEN
      PERFORM fn_fail('Ca tiếp nhận phải bắt đầu sau ca bàn giao');
    END IF;
  END IF;
  IF NEW.acknowledged_by_staff_id IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM shift WHERE id = NEW.to_shift_id AND staff_id = NEW.acknowledged_by_staff_id)
     AND NOT EXISTS (SELECT 1 FROM handover_assignee WHERE handover_id = NEW.id AND staff_id = NEW.acknowledged_by_staff_id) THEN
    PERFORM fn_fail('Người xác nhận phải là người làm ca tiếp nhận hoặc được chỉ định nhận');
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_shift_handover BEFORE INSERT OR UPDATE ON shift_handover
  FOR EACH ROW EXECUTE FUNCTION trg_shift_handover();

-- deadline_at – dẫn xuất từ PolicyParameter
CREATE OR REPLACE VIEW v_shift_handover_deadline AS
SELECT sh.id AS handover_id,
       sh.submitted_at + make_interval(mins => fn_param('HANDOVER_ACK_MINUTES', sh.submitted_at)::int) AS deadline_at
FROM shift_handover sh;

-- (8) HandoverDiscrepancy
ALTER TABLE handover_discrepancy
  ADD CONSTRAINT ck_handover_discrepancy_diff CHECK (actual_value <> expected_value);

-- =============================================================================
-- MAPPING 7 – AI, cấu hình & lưu vết
-- =============================================================================

-- (1) RiskScore
ALTER TABLE risk_score
  ADD CONSTRAINT ck_risk_score_range CHECK (score BETWEEN 0 AND 100);

-- (4) DemandForecast: hai mức, mỗi bản ghi thuộc đúng một mức
--   mức loại xe: chỉ có vehicle_type; mức mẫu xe: chỉ có model_id (loại xe suy ra qua vehicle_model)
ALTER TABLE demand_forecast
  ADD CONSTRAINT ck_demand_forecast_level CHECK ((model_id IS NULL) <> (vehicle_type IS NULL));
CREATE UNIQUE INDEX ux_demand_forecast
  ON demand_forecast (branch_id, vehicle_type, model_id, forecast_date, model_version) NULLS NOT DISTINCT;

-- (2)(3) PolicyParameter: không hồi tố, chỉ Giám đốc (DIRECTOR), chỉ thêm mới, bắt buộc lưu vết
CREATE OR REPLACE FUNCTION trg_policy_parameter_insert() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.effective_from < NEW.changed_at THEN
    PERFORM fn_fail('PolicyParameter không được hồi tố: effective_from phải >= changed_at');
  END IF;
  IF NOT fn_is_director(NEW.changed_by_staff_id) THEN
    PERFORM fn_fail('Chỉ Giám đốc (DIRECTOR, scope = SYSTEM) còn hiệu lực mới được thêm / chỉnh sửa PolicyParameter');
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_policy_parameter_insert BEFORE INSERT ON policy_parameter
  FOR EACH ROW EXECUTE FUNCTION trg_policy_parameter_insert();

CREATE OR REPLACE FUNCTION trg_policy_parameter_audit() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  -- "tại CN" để trống: thao tác cấp toàn hệ thống
  PERFORM fn_audit(NEW.changed_by_staff_id, NULL, 'POLICY_PARAMETER_CHANGE', 'PolicyParameter', NEW.id::text,
                   (SELECT value FROM policy_parameter WHERE param_key = NEW.param_key AND effective_from < NEW.effective_from
                     ORDER BY effective_from DESC LIMIT 1),
                   NEW.value,
                   jsonb_build_object('param_key', NEW.param_key, 'effective_from', NEW.effective_from));
  RETURN NULL;
END $$;
CREATE TRIGGER trg_policy_parameter_audit AFTER INSERT ON policy_parameter
  FOR EACH ROW EXECUTE FUNCTION trg_policy_parameter_audit();

-- dùng chung: bảng chỉ cho phép thêm mới
CREATE OR REPLACE FUNCTION trg_append_only() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  PERFORM fn_fail(format('%s chỉ cho phép thêm mới (không UPDATE / DELETE)', TG_TABLE_NAME));
  RETURN NULL;
END $$;
CREATE TRIGGER trg_policy_parameter_append_only BEFORE UPDATE OR DELETE ON policy_parameter
  FOR EACH ROW EXECUTE FUNCTION trg_append_only();
CREATE TRIGGER trg_audit_event_append_only BEFORE UPDATE OR DELETE ON audit_event
  FOR EACH ROW EXECUTE FUNCTION trg_append_only();

-- (6) Tham chiếu đa hình: ref_type/ref_id (Notification), entity_type/entity_id (AuditEvent)
-- Trả về true / false khi kiểm tra được; NULL khi không xác định được (loại thực thể lạ, số phần của
-- entity_id không khớp khóa chính). Trigger chỉ chặn khi kết quả là false, để lưu vết không làm hỏng
-- giao dịch nghiệp vụ; phần còn lại do tầng ứng dụng kiểm tra (Mục 5.3.2).
-- Khóa ghép: entity_id ghép các cột khóa chính theo thứ tự khai báo, ngăn bằng ':' (vd. policy_id:version_no).
CREATE OR REPLACE FUNCTION fn_entity_exists(p_type text, p_id text) RETURNS boolean
LANGUAGE plpgsql STABLE AS $$
DECLARE
  v_table text := lower(regexp_replace(p_type, '([a-z0-9])([A-Z])', '\1_\2', 'g'));
  v_rel   regclass;
  v_cols  text[];
  v_parts text[];
  v_where text;
  v_ok    boolean;
BEGIN
  IF p_id IS NULL THEN RETURN NULL; END IF;
  v_rel := to_regclass(format('%I', v_table));
  IF v_rel IS NULL THEN RETURN NULL; END IF;
  SELECT array_agg(a.attname::text ORDER BY k.ord) INTO v_cols
    FROM pg_index i
    CROSS JOIN LATERAL unnest(i.indkey) WITH ORDINALITY AS k(attnum, ord)
    JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = k.attnum
   WHERE i.indrelid = v_rel AND i.indisprimary;
  IF v_cols IS NULL THEN RETURN NULL; END IF;
  v_parts := CASE WHEN array_length(v_cols, 1) = 1 THEN ARRAY[p_id] ELSE string_to_array(p_id, ':') END;
  IF array_length(v_parts, 1) IS DISTINCT FROM array_length(v_cols, 1) THEN RETURN NULL; END IF;
  SELECT string_agg(format('%I::text = $1[%s]', c, n), ' AND ') INTO v_where
    FROM unnest(v_cols) WITH ORDINALITY AS t(c, n);
  EXECUTE format('SELECT EXISTS (SELECT 1 FROM %s WHERE %s)', v_rel, v_where) INTO v_ok USING v_parts;
  RETURN v_ok;
END $$;

ALTER TABLE notification
  ADD CONSTRAINT ck_notification_ref_pair CHECK ((ref_type IS NULL) = (ref_id IS NULL));

CREATE OR REPLACE FUNCTION trg_notification_ref() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.ref_type IS NOT NULL AND fn_entity_exists(NEW.ref_type, NEW.ref_id) IS FALSE THEN
    PERFORM fn_fail(format('Notification tham chiếu %s/%s không tồn tại', NEW.ref_type, NEW.ref_id));
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_notification_ref BEFORE INSERT OR UPDATE OF ref_type, ref_id ON notification
  FOR EACH ROW EXECUTE FUNCTION trg_notification_ref();

CREATE OR REPLACE FUNCTION trg_audit_event_ref() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.entity_id IS NOT NULL AND NEW.action NOT ILIKE '%DELETE%'
     AND fn_entity_exists(NEW.entity_type, NEW.entity_id) IS FALSE THEN
    PERFORM fn_fail(format('AuditEvent tham chiếu %s/%s không tồn tại', NEW.entity_type, NEW.entity_id));
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_audit_event_ref BEFORE INSERT ON audit_event
  FOR EACH ROW EXECUTE FUNCTION trg_audit_event_ref();

-- =============================================================================
-- Thuộc tính dẫn xuất còn lại (Mapping 1, 2)
-- =============================================================================

-- Thời điểm tự động xóa ảnh giấy tờ (BR-P13) = settled_at muộn nhất trong các đơn có "lưu hồ sơ"
-- giấy tờ đó + thời hạn lưu giữ đang hiệu lực (DOCUMENT_RETENTION_DAYS, tối đa 3 năm).
--   • Chưa tính (delete_after NULL) khi giấy tờ chưa gắn đơn nào hoặc còn đơn chưa tất toán.
--   • Hoãn (on_hold, delete_after NULL) khi còn Complaint chưa giải quyết (decided_at IS NULL) thuộc các đơn đó.
--   • Job xóa chỉ xóa tệp ảnh trong kho đối tượng và đặt stored_file.deleted_at; các bản ghi được giữ (NFR-03).
DROP VIEW IF EXISTS v_identity_document_retention;
CREATE VIEW v_identity_document_retention AS
WITH open_complaint_order AS (
  SELECT DISTINCT COALESCE(i.rental_order_id, oc.rental_order_id) AS rental_order_id
  FROM complaint c
  LEFT JOIN incident i      ON i.id  = c.incident_id
  LEFT JOIN order_charge oc ON oc.id = c.order_charge_id
  WHERE c.decided_at IS NULL
)
SELECT d.id AS identity_document_id,
       CASE WHEN count(ro.id) > 0 AND bool_and(ro.settled_at IS NOT NULL)
            THEN MAX(ro.settled_at) END                                   AS retention_anchor,
       COALESCE(bool_or(occ.rental_order_id IS NOT NULL), false)          AS on_hold,
       CASE WHEN count(ro.id) > 0 AND bool_and(ro.settled_at IS NOT NULL)
                 AND NOT COALESCE(bool_or(occ.rental_order_id IS NOT NULL), false)
            THEN MAX(ro.settled_at) + make_interval(days => fn_param('DOCUMENT_RETENTION_DAYS')::int)
       END                                                                AS delete_after
FROM identity_document d
LEFT JOIN rental_order_document rod ON rod.identity_document_id = d.id
LEFT JOIN rental_order ro           ON ro.id = rod.rental_order_id
LEFT JOIN open_complaint_order occ  ON occ.rental_order_id = ro.id
GROUP BY d.id;

-- last_maintenance_at: từ MaintenanceOrder hoàn thành gần nhất
DROP VIEW IF EXISTS v_vehicle_last_maintenance;
CREATE VIEW v_vehicle_last_maintenance AS
SELECT v.id AS vehicle_id, m.completed_at AS last_maintenance_at, m.completed_odometer AS last_maintenance_odo
FROM vehicle v
LEFT JOIN LATERAL (
  SELECT completed_at, completed_odometer FROM maintenance_order
  WHERE vehicle_id = v.id AND completed_at IS NOT NULL
  ORDER BY completed_at DESC LIMIT 1) m ON true;

-- =============================================================================
-- BẢNG KỸ THUẬT (không thuộc ERD nghiệp vụ)
-- =============================================================================

ALTER TABLE idempotency_record
  ADD CONSTRAINT ck_idempotency_expires CHECK (expires_at > created_at),
  ADD CONSTRAINT ck_idempotency_status_code CHECK (status_code IS NULL OR status_code BETWEEN 100 AND 599);

ALTER TABLE refresh_session
  ADD CONSTRAINT ck_refresh_session_expires CHECK (expires_at > created_at),
  ADD CONSTRAINT ck_refresh_session_not_self CHECK (replaced_by IS NULL OR replaced_by <> id),
  ADD CONSTRAINT ck_refresh_session_pwd_failures CHECK (password_check_failures >= 0);

-- phiên thay thế phải cùng family và cùng tài khoản với phiên bị thay
CREATE OR REPLACE FUNCTION trg_refresh_session_rotation() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.replaced_by IS NOT NULL AND NOT EXISTS (
       SELECT 1 FROM refresh_session WHERE id = NEW.replaced_by
          AND family_id = NEW.family_id AND account_id = NEW.account_id) THEN
    PERFORM fn_fail('replaced_by phải trỏ tới phiên cùng family_id và cùng account_id');
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_refresh_session_rotation BEFORE INSERT OR UPDATE OF replaced_by, family_id, account_id ON refresh_session
  FOR EACH ROW EXECUTE FUNCTION trg_refresh_session_rotation();

ALTER TABLE password_reset_token
  ADD CONSTRAINT ck_password_reset_expires CHECK (expires_at > created_at),
  ADD CONSTRAINT ck_password_reset_used CHECK (used_at IS NULL OR used_at >= created_at);

ALTER TABLE stored_file
  ADD CONSTRAINT ck_stored_file_size CHECK (size_bytes >= 0),
  ADD CONSTRAINT ck_stored_file_status CHECK (status IN ('PENDING_UPLOAD', 'ATTACHED')),
  ADD CONSTRAINT ck_stored_file_purpose CHECK (purpose IN (
      'INSPECTION_PHOTO', 'SIGNATURE', 'INCIDENT_PHOTO', 'GARAGE_PHOTO',
      'IDENTITY_DOCUMENT', 'VEHICLE_DOCUMENT', 'CONTRACT')),
  ADD CONSTRAINT ck_stored_file_checksum CHECK (checksum IS NOT NULL OR status = 'PENDING_UPLOAD');

ALTER TABLE reservation_request
  ADD CONSTRAINT ck_reservation_request_status CHECK (status IN ('QUEUED', 'PROCESSING', 'SUCCEEDED', 'REJECTED')),
  ADD CONSTRAINT ck_reservation_request_period CHECK (return_at > pickup_at),
  ADD CONSTRAINT ck_reservation_request_result CHECK (
        (status = 'SUCCEEDED' AND kind = 'CREATE') = (rental_order_id IS NOT NULL)
    AND (status <> 'REJECTED' OR reject_reason IS NOT NULL)),
  ADD CONSTRAINT ck_reservation_request_kind CHECK (kind IN ('CREATE', 'APPROVE', 'EXTEND')),
  ADD CONSTRAINT ck_reservation_request_target CHECK ((kind = 'CREATE') = (target_order_id IS NULL));

-- domain_event chỉ thêm mới (nguồn phát lại cho SSE)
CREATE TRIGGER trg_domain_event_append_only BEFORE UPDATE OR DELETE ON domain_event
  FOR EACH ROW EXECUTE FUNCTION trg_append_only();

-- =============================================================================
-- Tự tăng version khi dòng bị trigger khác sửa (OCC)
-- =============================================================================
-- Ứng dụng tăng version khi ghi (Thuật toán 2). Trigger này chỉ tăng khi version chưa đổi mà dòng đã đổi,
-- để ETag cũ hết hiệu lực sau các cập nhật do trigger thực hiện. Tên bắt đầu bằng zz để chạy sau các
-- trigger BEFORE khác của cùng bảng (PostgreSQL chạy theo thứ tự tên).
-- Không gắn cho account: đăng nhập đổi last_login_at, failed_login_count; tăng version ở đó sẽ làm
-- IT Admin đang sửa tài khoản nhận 412 mà không có xung đột thật.
CREATE OR REPLACE FUNCTION trg_bump_version() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.version = OLD.version AND NEW IS DISTINCT FROM OLD THEN
    NEW.version := OLD.version + 1;
  END IF;
  RETURN NEW;
END $$;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['branch', 'policy_version', 'vehicle_model', 'vehicle', 'price_list', 'rental_order',
                           'inspection', 'incident', 'maintenance_order', 'deposit', 'shift_handover',
                           'integration_setting'] LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_zz_bump_version ON %I', t);
    EXECUTE format('CREATE TRIGGER trg_zz_bump_version BEFORE UPDATE ON %I FOR EACH ROW EXECUTE FUNCTION trg_bump_version()', t);
  END LOOP;
END $$;
