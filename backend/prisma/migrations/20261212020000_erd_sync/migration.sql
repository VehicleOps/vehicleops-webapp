-- Đồng bộ với schema và SQL của nhóm (12/12/2026). Hàm, trigger, view, chỉ mục chép nguyên văn từ
-- DACN/02_integrity_constraints.sql; sửa theo nhóm, không sửa tại đây.

-- Bản ghi idempotency chỉ sống 24 giờ; xóa để khóa duy nhất mới (key, account_id) không vướng dòng cũ.
DELETE FROM "idempotency_record";

-- DropForeignKey
ALTER TABLE "password_reset_token" DROP CONSTRAINT "password_reset_token_account_id_fkey";

-- DropForeignKey
ALTER TABLE "refresh_session" DROP CONSTRAINT "refresh_session_account_id_fkey";

-- DropIndex
DROP INDEX "audit_event_entity_type_entity_id_idx";

-- DropIndex
DROP INDEX "domain_event_created_at_idx";

-- DropIndex
DROP INDEX "idempotency_record_account_id_method_route_key_key";

-- DropIndex
DROP INDEX "incident_branch_id_idx";

-- DropIndex
DROP INDEX "inspection_branch_id_idx";

-- DropIndex
DROP INDEX "notification_recipient_account_id_idx";

-- DropIndex
DROP INDEX "rental_order_customer_id_idx";

-- DropIndex
DROP INDEX "rental_order_pickup_branch_id_idx";

-- DropIndex
DROP INDEX "vehicle_managing_branch_id_idx";

-- AlterTable
ALTER TABLE "account" ALTER COLUMN "email" DROP NOT NULL,
ALTER COLUMN "password_hash" DROP NOT NULL;

-- AlterTable
ALTER TABLE "deposit" ADD COLUMN     "version" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "domain_event" DROP COLUMN "account_id",
DROP COLUMN "audience",
DROP COLUMN "created_at",
DROP COLUMN "customer_id",
DROP COLUMN "entity_id",
DROP COLUMN "entity_type",
DROP COLUMN "status",
DROP COLUMN "type",
ADD COLUMN     "aggregate_id" VARCHAR(100) NOT NULL,
ADD COLUMN     "aggregate_type" VARCHAR(50) NOT NULL,
ADD COLUMN     "event_type" VARCHAR(60) NOT NULL,
ADD COLUMN     "occurred_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "payload" JSONB NOT NULL;

-- AlterTable
ALTER TABLE "idempotency_record" DROP COLUMN "method",
ALTER COLUMN "route" SET DATA TYPE VARCHAR(300),
ALTER COLUMN "key" SET DATA TYPE VARCHAR(100),
ALTER COLUMN "fingerprint" SET DATA TYPE VARCHAR(128),
ALTER COLUMN "status_code" DROP NOT NULL,
ALTER COLUMN "headers" DROP NOT NULL;

-- AlterTable
ALTER TABLE "inspection" ADD COLUMN     "version" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "maintenance_order" ADD COLUMN     "completed_odometer" INTEGER;

-- AlterTable
ALTER TABLE "password_reset_token" ALTER COLUMN "token_hash" SET DATA TYPE VARCHAR(128);

-- AlterTable
ALTER TABLE "refresh_session" ADD COLUMN     "ip" VARCHAR(45),
ADD COLUMN     "user_agent" VARCHAR(500),
ALTER COLUMN "token_hash" SET DATA TYPE VARCHAR(128),
ALTER COLUMN "aud" SET DATA TYPE VARCHAR(30);

-- AlterTable
ALTER TABLE "rental_order" ADD COLUMN     "version" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "shift_handover" ADD COLUMN     "version" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "vehicle" ALTER COLUMN "status" DROP DEFAULT;

-- CreateTable
CREATE TABLE "stored_file" (
    "object_key" VARCHAR(500) NOT NULL,
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "purpose" VARCHAR(30) NOT NULL,
    "status" VARCHAR(20) NOT NULL DEFAULT 'PENDING_UPLOAD',
    "content_type" VARCHAR(100) NOT NULL,
    "size_bytes" BIGINT NOT NULL,
    "checksum" VARCHAR(128),
    "uploaded_by_account_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deleted_at" TIMESTAMPTZ(6),

    CONSTRAINT "stored_file_pkey" PRIMARY KEY ("object_key")
);

-- CreateTable
CREATE TABLE "reservation_request" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "customer_id" UUID NOT NULL,
    "model_id" UUID NOT NULL,
    "pickup_branch_id" UUID NOT NULL,
    "return_branch_id" UUID NOT NULL,
    "pickup_at" TIMESTAMPTZ(6) NOT NULL,
    "return_at" TIMESTAMPTZ(6) NOT NULL,
    "status" VARCHAR(20) NOT NULL DEFAULT 'QUEUED',
    "rental_order_id" UUID,
    "reject_reason" TEXT,
    "kind" VARCHAR(10) NOT NULL,
    "created_by_account_id" UUID NOT NULL,
    "target_order_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "processed_at" TIMESTAMPTZ(6),

    CONSTRAINT "reservation_request_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "integration_setting" (
    "key" VARCHAR(100) NOT NULL,
    "value" JSONB NOT NULL,
    "is_secret" BOOLEAN NOT NULL DEFAULT false,
    "updated_by_staff_id" UUID,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "version" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "integration_setting_pkey" PRIMARY KEY ("key")
);

-- CreateIndex
CREATE UNIQUE INDEX "stored_file_id_key" ON "stored_file"("id");

-- CreateIndex
CREATE INDEX "stored_file_uploaded_by_account_id_idx" ON "stored_file"("uploaded_by_account_id");

-- CreateIndex
CREATE INDEX "stored_file_status_created_at_idx" ON "stored_file"("status", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "reservation_request_rental_order_id_key" ON "reservation_request"("rental_order_id");

-- CreateIndex
CREATE INDEX "reservation_request_customer_id_created_at_idx" ON "reservation_request"("customer_id", "created_at");

-- CreateIndex
CREATE INDEX "reservation_request_model_id_status_idx" ON "reservation_request"("model_id", "status");

-- CreateIndex
CREATE INDEX "reservation_request_created_by_account_id_idx" ON "reservation_request"("created_by_account_id");

-- CreateIndex
CREATE INDEX "reservation_request_target_order_id_idx" ON "reservation_request"("target_order_id");

-- CreateIndex
CREATE INDEX "audit_event_entity_type_entity_id_occurred_at_idx" ON "audit_event"("entity_type", "entity_id", "occurred_at");

-- CreateIndex
CREATE INDEX "domain_event_branch_id_id_idx" ON "domain_event"("branch_id", "id");

-- CreateIndex
CREATE INDEX "domain_event_aggregate_type_aggregate_id_idx" ON "domain_event"("aggregate_type", "aggregate_id");

-- CreateIndex
CREATE INDEX "idempotency_record_account_id_idx" ON "idempotency_record"("account_id");

-- CreateIndex
CREATE UNIQUE INDEX "idempotency_record_key_account_id_key" ON "idempotency_record"("key", "account_id");

-- CreateIndex
CREATE INDEX "incident_branch_id_status_idx" ON "incident"("branch_id", "status");

-- CreateIndex
CREATE INDEX "inspection_branch_id_status_idx" ON "inspection"("branch_id", "status");

-- CreateIndex
CREATE INDEX "notification_recipient_account_id_read_at_idx" ON "notification"("recipient_account_id", "read_at");

-- CreateIndex
CREATE UNIQUE INDEX "refresh_session_replaced_by_key" ON "refresh_session"("replaced_by");

-- CreateIndex
CREATE INDEX "rental_order_customer_id_created_at_idx" ON "rental_order"("customer_id", "created_at");

-- CreateIndex
CREATE INDEX "rental_order_pickup_branch_id_status_idx" ON "rental_order"("pickup_branch_id", "status");

-- CreateIndex
CREATE INDEX "vehicle_managing_branch_id_status_idx" ON "vehicle"("managing_branch_id", "status");

-- AddForeignKey
ALTER TABLE "identity_document" ADD CONSTRAINT "identity_document_object_key_fkey" FOREIGN KEY ("object_key") REFERENCES "stored_file"("object_key") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vehicle_document" ADD CONSTRAINT "vehicle_document_object_key_fkey" FOREIGN KEY ("object_key") REFERENCES "stored_file"("object_key") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rental_contract" ADD CONSTRAINT "rental_contract_object_key_fkey" FOREIGN KEY ("object_key") REFERENCES "stored_file"("object_key") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inspection_photo" ADD CONSTRAINT "inspection_photo_object_key_fkey" FOREIGN KEY ("object_key") REFERENCES "stored_file"("object_key") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "incident_evidence" ADD CONSTRAINT "incident_evidence_object_key_fkey" FOREIGN KEY ("object_key") REFERENCES "stored_file"("object_key") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "garage_handover_photo" ADD CONSTRAINT "garage_handover_photo_photo_key_fkey" FOREIGN KEY ("photo_key") REFERENCES "stored_file"("object_key") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "idempotency_record" ADD CONSTRAINT "idempotency_record_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "refresh_session" ADD CONSTRAINT "refresh_session_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "refresh_session" ADD CONSTRAINT "refresh_session_replaced_by_fkey" FOREIGN KEY ("replaced_by") REFERENCES "refresh_session"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "password_reset_token" ADD CONSTRAINT "password_reset_token_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stored_file" ADD CONSTRAINT "stored_file_uploaded_by_account_id_fkey" FOREIGN KEY ("uploaded_by_account_id") REFERENCES "account"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "domain_event" ADD CONSTRAINT "domain_event_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branch"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reservation_request" ADD CONSTRAINT "reservation_request_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customer_account"("account_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reservation_request" ADD CONSTRAINT "reservation_request_model_id_fkey" FOREIGN KEY ("model_id") REFERENCES "vehicle_model"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reservation_request" ADD CONSTRAINT "reservation_request_pickup_branch_id_fkey" FOREIGN KEY ("pickup_branch_id") REFERENCES "branch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reservation_request" ADD CONSTRAINT "reservation_request_return_branch_id_fkey" FOREIGN KEY ("return_branch_id") REFERENCES "branch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reservation_request" ADD CONSTRAINT "reservation_request_rental_order_id_fkey" FOREIGN KEY ("rental_order_id") REFERENCES "rental_order"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reservation_request" ADD CONSTRAINT "reservation_request_target_order_id_fkey" FOREIGN KEY ("target_order_id") REFERENCES "rental_order"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reservation_request" ADD CONSTRAINT "reservation_request_created_by_account_id_fkey" FOREIGN KEY ("created_by_account_id") REFERENCES "account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "integration_setting" ADD CONSTRAINT "integration_setting_updated_by_staff_id_fkey" FOREIGN KEY ("updated_by_staff_id") REFERENCES "staff_account"("account_id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE OR REPLACE FUNCTION trg_staff_account_credentials() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM account WHERE id = NEW.account_id
                   AND email IS NOT NULL AND password_hash IS NOT NULL) THEN
    PERFORM fn_fail('Tài khoản nhân viên phải có email và password_hash (chỉ khách tạo tại quầy được để trống)');
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_staff_account_credentials ON staff_account;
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

DROP TRIGGER IF EXISTS trg_account_staff_credentials ON account;
CREATE TRIGGER trg_account_staff_credentials BEFORE UPDATE OF email, password_hash ON account
  FOR EACH ROW EXECUTE FUNCTION trg_account_staff_credentials();

CREATE OR REPLACE FUNCTION trg_vehicle_activated() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.status = 'AVAILABLE' AND NEW.activated_at IS NULL THEN
    NEW.activated_at := now();
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_vehicle_activated ON vehicle;
CREATE TRIGGER trg_vehicle_activated BEFORE INSERT OR UPDATE OF status ON vehicle
  FOR EACH ROW EXECUTE FUNCTION trg_vehicle_activated();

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

CREATE OR REPLACE FUNCTION trg_rental_order_vehicle() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.vehicle_id IS NULL THEN RETURN NEW; END IF;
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

DROP TRIGGER IF EXISTS trg_rental_order_vehicle ON rental_order;
CREATE TRIGGER trg_rental_order_vehicle BEFORE INSERT OR UPDATE OF vehicle_id, model_id, return_at ON rental_order
  FOR EACH ROW EXECUTE FUNCTION trg_rental_order_vehicle();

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
    SELECT COALESCE(sum(amount), 0) INTO v_reversed FROM payment
     WHERE reversal_of_payment_id = o.id AND id <> NEW.id AND status NOT IN ('FAILED', 'CANCELLED');
    IF NEW.status NOT IN ('FAILED', 'CANCELLED') AND v_reversed + NEW.amount > o.amount THEN
      PERFORM fn_fail('Tổng amount các giao dịch hoàn tác không được vượt amount của giao dịch gốc');
    END IF;
  END IF;
  RETURN NEW;
END $$;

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

CREATE OR REPLACE FUNCTION trg_incident_branch() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.branch_id IS DISTINCT FROM fn_vehicle_branch_at(NEW.vehicle_id, NEW.occurred_at) THEN
    PERFORM fn_fail('Incident.branch_id phải là chi nhánh quản lý phương tiện tại thời điểm xảy ra (occurred_at)');
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_incident_branch ON incident;
CREATE TRIGGER trg_incident_branch BEFORE INSERT OR UPDATE OF vehicle_id, branch_id, occurred_at ON incident
  FOR EACH ROW EXECUTE FUNCTION trg_incident_branch();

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

DROP TRIGGER IF EXISTS trg_maintenance_completed_odometer ON maintenance_order;
CREATE TRIGGER trg_maintenance_completed_odometer BEFORE INSERT OR UPDATE OF completed_odometer ON maintenance_order
  FOR EACH ROW EXECUTE FUNCTION trg_maintenance_completed_odometer();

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

CREATE OR REPLACE FUNCTION trg_notification_ref() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.ref_type IS NOT NULL AND fn_entity_exists(NEW.ref_type, NEW.ref_id) IS FALSE THEN
    PERFORM fn_fail(format('Notification tham chiếu %s/%s không tồn tại', NEW.ref_type, NEW.ref_id));
  END IF;
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION trg_audit_event_ref() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.entity_id IS NOT NULL AND NEW.action NOT ILIKE '%DELETE%'
     AND fn_entity_exists(NEW.entity_type, NEW.entity_id) IS FALSE THEN
    PERFORM fn_fail(format('AuditEvent tham chiếu %s/%s không tồn tại', NEW.entity_type, NEW.entity_id));
  END IF;
  RETURN NEW;
END $$;

CREATE UNIQUE INDEX ux_hold_active_order ON vehicle_schedule_hold (rental_order_id)
  WHERE is_active AND rental_order_id IS NOT NULL;

CREATE INDEX ix_rental_order_hold_expiry ON rental_order (hold_expires_at)
  WHERE status = 'CONFIRMED' AND hold_expires_at IS NOT NULL;

CREATE INDEX ix_rental_order_overdue ON rental_order (return_at)
  WHERE status = 'IN_PROGRESS';

CREATE OR REPLACE VIEW v_shift_handover_deadline AS
SELECT sh.id AS handover_id,
       sh.submitted_at + make_interval(mins => fn_param('HANDOVER_ACK_MINUTES', sh.submitted_at)::int) AS deadline_at
FROM shift_handover sh;

DROP VIEW IF EXISTS v_vehicle_last_maintenance;

CREATE VIEW v_vehicle_last_maintenance AS
SELECT v.id AS vehicle_id, m.completed_at AS last_maintenance_at, m.completed_odometer AS last_maintenance_odo
FROM vehicle v
LEFT JOIN LATERAL (
  SELECT completed_at, completed_odometer FROM maintenance_order
  WHERE vehicle_id = v.id AND completed_at IS NOT NULL
  ORDER BY completed_at DESC LIMIT 1) m ON true;

ALTER TABLE account
  ADD CONSTRAINT ck_account_failed_login CHECK (failed_login_count >= 0);

ALTER TABLE vehicle
  ADD CONSTRAINT ck_vehicle_status CHECK (status IN (
      'AVAILABLE', 'RESERVED', 'IN_USE', 'RETURNED_INSPECTING', 'CLEANING',
      'MAINTENANCE', 'OUT_OF_SERVICE', 'RETIRED'));

ALTER TABLE rental_order
  ADD CONSTRAINT ck_rental_order_status CHECK (status IN (
      'PENDING_APPROVAL', 'CONFIRMED', 'IN_PROGRESS', 'OVERDUE', 'RETURNED', 'OPERATIONALLY_CLOSED',
      'SETTLED', 'REJECTED', 'CANCELLED', 'NO_SHOW'));

ALTER TABLE inspection
  ADD CONSTRAINT ck_inspection_status CHECK (status IN ('IN_PROGRESS', 'RECORDED', 'CONFIRMED', 'COMPARED', 'VOIDED'));

ALTER TABLE incident
  ADD CONSTRAINT ck_incident_status CHECK (status IN ('RECORDED', 'VERIFIED', 'PROPOSAL', 'PROCESSED', 'DISPUTED', 'CLOSED'));

ALTER TABLE maintenance_order
  ADD CONSTRAINT ck_maintenance_completed_odo CHECK ((completed_at IS NULL) = (completed_odometer IS NULL));

ALTER TABLE maintenance_order
  ADD CONSTRAINT ck_maintenance_completed_odo_nonneg CHECK (completed_odometer IS NULL OR completed_odometer >= 0);

ALTER TABLE maintenance_order
  ADD CONSTRAINT ck_maintenance_status CHECK (status IN ('OPEN', 'IN_PROGRESS', 'AT_GARAGE', 'COMPLETED', 'CANCELLED'));

ALTER TABLE maintenance_order
  ADD CONSTRAINT ck_maintenance_completed CHECK ((status = 'COMPLETED') = (completed_at IS NOT NULL));

ALTER TABLE payment
  ADD CONSTRAINT ck_payment_status CHECK (status IN ('PENDING', 'SUCCESS', 'FAILED', 'CANCELLED'));

ALTER TABLE deposit
  ADD CONSTRAINT ck_deposit_status CHECK (status IN (
      'PENDING', 'HELD', 'SETTLING', 'HOLDBACK', 'DEBT', 'REFUNDED', 'CLEARED', 'WRITTEN_OFF', 'FORFEITED', 'CANCELLED'));

ALTER TABLE shift_handover
  ADD CONSTRAINT ck_shift_handover_status CHECK (status IN (
      'DRAFT', 'SUBMITTED', 'DISCREPANCY', 'ESCALATED', 'ACKNOWLEDGED', 'RESOLVED'));

ALTER TABLE idempotency_record
  ADD CONSTRAINT ck_idempotency_expires CHECK (expires_at > created_at),
  ADD CONSTRAINT ck_idempotency_status_code CHECK (status_code IS NULL OR status_code BETWEEN 100 AND 599);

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

ALTER TABLE refresh_session
  ADD CONSTRAINT ck_refresh_session_expires CHECK (expires_at > created_at),
  ADD CONSTRAINT ck_refresh_session_not_self CHECK (replaced_by IS NULL OR replaced_by <> id),
  ADD CONSTRAINT ck_refresh_session_pwd_failures CHECK (password_check_failures >= 0);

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

DROP TRIGGER IF EXISTS trg_refresh_session_rotation ON refresh_session;
CREATE TRIGGER trg_refresh_session_rotation BEFORE INSERT OR UPDATE OF replaced_by, family_id, account_id ON refresh_session
  FOR EACH ROW EXECUTE FUNCTION trg_refresh_session_rotation();

DROP TRIGGER IF EXISTS trg_domain_event_append_only ON domain_event;
CREATE TRIGGER trg_domain_event_append_only BEFORE UPDATE OR DELETE ON domain_event
  FOR EACH ROW EXECUTE FUNCTION trg_append_only();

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
