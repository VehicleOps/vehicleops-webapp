-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "role_scope" AS ENUM ('SYSTEM', 'BRANCH');

-- CreateEnum
CREATE TYPE "policy_version_status" AS ENUM ('draft', 'published', 'archived');

-- CreateEnum
CREATE TYPE "vehicle_type" AS ENUM ('MOPED', 'MOTORCYCLE', 'CAR');

-- CreateEnum
CREATE TYPE "energy_source" AS ENUM ('GASOLINE', 'ELECTRIC');

-- CreateEnum
CREATE TYPE "inspection_type" AS ENUM ('PICKUP', 'RETURN');

-- CreateEnum
CREATE TYPE "maintenance_mode" AS ENUM ('INTERNAL', 'GARAGE');

-- CreateEnum
CREATE TYPE "garage_direction" AS ENUM ('HANDOVER', 'RECEIVE');

-- CreateEnum
CREATE TYPE "payment_purpose" AS ENUM ('DEPOSIT', 'DEPOSIT_REFUND', 'DEBT_PAYMENT', 'CHARGE_PAYMENT');

-- CreateEnum
CREATE TYPE "payment_direction" AS ENUM ('IN', 'OUT');

-- CreateEnum
CREATE TYPE "charge_type" AS ENUM ('DISCREPANCY', 'INCIDENT', 'EXTENSION', 'OTHER');

-- CreateTable
CREATE TABLE "account" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "email" VARCHAR(255) NOT NULL,
    "phone" VARCHAR(20) NOT NULL,
    "password_hash" VARCHAR(255) NOT NULL,
    "full_name" VARCHAR(150) NOT NULL,
    "date_of_birth" DATE,
    "sex" VARCHAR(10),
    "address" VARCHAR(255),
    "status" VARCHAR(20) NOT NULL DEFAULT 'ACTIVE',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "version" INTEGER NOT NULL DEFAULT 1,
    "last_login_at" TIMESTAMPTZ(6),
    "failed_login_count" INTEGER NOT NULL DEFAULT 0,
    "locked_until" TIMESTAMPTZ(6),

    CONSTRAINT "account_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "staff_account" (
    "account_id" UUID NOT NULL,
    "home_branch_id" UUID,
    "staff_code" VARCHAR(20) NOT NULL,

    CONSTRAINT "staff_account_pkey" PRIMARY KEY ("account_id")
);

-- CreateTable
CREATE TABLE "customer_account" (
    "account_id" UUID NOT NULL,

    CONSTRAINT "customer_account_pkey" PRIMARY KEY ("account_id")
);

-- CreateTable
CREATE TABLE "branch" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "name" VARCHAR(150) NOT NULL,
    "address" VARCHAR(255) NOT NULL,
    "phone" VARCHAR(20) NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "branch_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "role" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "name" VARCHAR(50) NOT NULL,
    "scope" "role_scope" NOT NULL,

    CONSTRAINT "role_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "permission" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "object_type" VARCHAR(50) NOT NULL,
    "action" VARCHAR(50) NOT NULL,

    CONSTRAINT "permission_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "role_permission" (
    "role_id" UUID NOT NULL,
    "permission_id" UUID NOT NULL,

    CONSTRAINT "role_permission_pkey" PRIMARY KEY ("role_id","permission_id")
);

-- CreateTable
CREATE TABLE "role_assignment" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "staff_id" UUID NOT NULL,
    "role_id" UUID NOT NULL,
    "branch_id" UUID,
    "assigned_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revoked_at" TIMESTAMPTZ(6),

    CONSTRAINT "role_assignment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "policy" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "title" VARCHAR(200) NOT NULL,
    "policy_type" VARCHAR(50) NOT NULL,

    CONSTRAINT "policy_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "policy_version" (
    "policy_id" UUID NOT NULL,
    "version_no" INTEGER NOT NULL DEFAULT 0,
    "content" TEXT NOT NULL,
    "change_note" TEXT,
    "status" "policy_version_status" NOT NULL DEFAULT 'draft',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "effective_from" TIMESTAMPTZ(6),
    "published_at" TIMESTAMPTZ(6),
    "author_staff_id" UUID NOT NULL,

    CONSTRAINT "policy_version_pkey" PRIMARY KEY ("policy_id","version_no")
);

-- CreateTable
CREATE TABLE "consent_record" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "customer_id" UUID NOT NULL,
    "policy_id" UUID NOT NULL,
    "version_no" INTEGER NOT NULL,
    "granted_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "withdrawn_at" TIMESTAMPTZ(6),

    CONSTRAINT "consent_record_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "identity_document" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "customer_id" UUID NOT NULL,
    "captured_by_staff_id" UUID NOT NULL,
    "doc_type" VARCHAR(30) NOT NULL,
    "doc_number_enc" TEXT NOT NULL,
    "issuing_country" VARCHAR(2),
    "issue_date" DATE,
    "issue_place" VARCHAR(150),
    "expiry_date" DATE,
    "license_class" VARCHAR(5),
    "object_key" VARCHAR(500) NOT NULL,
    "captured_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "identity_document_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rental_order_document" (
    "rental_order_id" UUID NOT NULL,
    "identity_document_id" UUID NOT NULL,

    CONSTRAINT "rental_order_document_pkey" PRIMARY KEY ("rental_order_id","identity_document_id")
);

-- CreateTable
CREATE TABLE "vehicle_model" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "brand" VARCHAR(80) NOT NULL,
    "model_name" VARCHAR(120) NOT NULL,
    "model_year" INTEGER NOT NULL,
    "vehicle_type" "vehicle_type" NOT NULL,
    "energy_source" "energy_source" NOT NULL,
    "seating_capacity" INTEGER NOT NULL,
    "engine_cc" INTEGER,
    "motor_power_kw" DECIMAL(6,2),

    CONSTRAINT "vehicle_model_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "vehicle" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "vin" VARCHAR(17) NOT NULL,
    "plate_number" VARCHAR(15) NOT NULL,
    "color" VARCHAR(40),
    "status" VARCHAR(20) NOT NULL DEFAULT 'INACTIVE',
    "odometer" INTEGER NOT NULL DEFAULT 0,
    "commissioned_at" TIMESTAMPTZ(6) NOT NULL,
    "retired_at" TIMESTAMPTZ(6),
    "managing_branch_id" UUID NOT NULL,
    "model_id" UUID NOT NULL,

    CONSTRAINT "vehicle_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "vehicle_document" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "vehicle_id" UUID NOT NULL,
    "doc_type" VARCHAR(40) NOT NULL,
    "doc_number" VARCHAR(60) NOT NULL,
    "issued_at" DATE,
    "valid_until" DATE,
    "object_key" VARCHAR(500),

    CONSTRAINT "vehicle_document_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "price_list" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "model_id" UUID NOT NULL,
    "hourly_rate" DECIMAL(14,2) NOT NULL,
    "daily_rate" DECIMAL(14,2) NOT NULL,
    "effective_from" TIMESTAMPTZ(6) NOT NULL,
    "effective_to" TIMESTAMPTZ(6),

    CONSTRAINT "price_list_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "deposit_rate" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "model_id" UUID NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "effective_from" TIMESTAMPTZ(6) NOT NULL,
    "effective_to" TIMESTAMPTZ(6),

    CONSTRAINT "deposit_rate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rental_order" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "customer_id" UUID NOT NULL,
    "model_id" UUID NOT NULL,
    "vehicle_id" UUID,
    "pickup_branch_id" UUID NOT NULL,
    "return_branch_id" UUID NOT NULL,
    "created_by_staff_id" UUID,
    "approved_by_staff_id" UUID,
    "channel" VARCHAR(20) NOT NULL,
    "status" VARCHAR(30) NOT NULL,
    "pickup_at" TIMESTAMPTZ(6) NOT NULL,
    "return_at" TIMESTAMPTZ(6) NOT NULL,
    "actual_pickup_at" TIMESTAMPTZ(6),
    "actual_return_at" TIMESTAMPTZ(6),
    "hold_expires_at" TIMESTAMPTZ(6),
    "approved_at" TIMESTAMPTZ(6),
    "settled_at" TIMESTAMPTZ(6),
    "cancel_reason" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "rental_order_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "vehicle_schedule_hold" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "vehicle_id" UUID NOT NULL,
    "rental_order_id" UUID,
    "maintenance_order_id" UUID,
    "start_at" TIMESTAMPTZ(6) NOT NULL,
    "end_at" TIMESTAMPTZ(6) NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "vehicle_schedule_hold_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "renter_verification" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "rental_order_id" UUID NOT NULL,
    "verified_by_staff_id" UUID NOT NULL,
    "identity_match" BOOLEAN NOT NULL,
    "age_ok" BOOLEAN NOT NULL,
    "license_class_checked" BOOLEAN NOT NULL,
    "result" VARCHAR(20) NOT NULL,
    "verified_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "renter_verification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "renter_verification_document" (
    "verification_id" UUID NOT NULL,
    "identity_document_id" UUID NOT NULL,

    CONSTRAINT "renter_verification_document_pkey" PRIMARY KEY ("verification_id","identity_document_id")
);

-- CreateTable
CREATE TABLE "price_snapshot" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "rental_order_id" UUID NOT NULL,
    "price_list_id" UUID NOT NULL,
    "deposit_rate_id" UUID NOT NULL,
    "hourly_rate" DECIMAL(14,2) NOT NULL,
    "daily_rate" DECIMAL(14,2) NOT NULL,
    "rental_amount" DECIMAL(14,2) NOT NULL,
    "deposit_amount" DECIMAL(14,2) NOT NULL,
    "one_way_fee" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "policy_values" JSONB NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "price_snapshot_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rental_contract" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "rental_order_id" UUID NOT NULL,
    "policy_id" UUID NOT NULL,
    "version_no" INTEGER NOT NULL,
    "content_hash" VARCHAR(128) NOT NULL,
    "object_key" VARCHAR(500) NOT NULL,
    "effective_from" TIMESTAMPTZ(6) NOT NULL,
    "effective_to" TIMESTAMPTZ(6) NOT NULL,
    "confirmed_at" TIMESTAMPTZ(6),

    CONSTRAINT "rental_contract_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rental_extension" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "rental_order_id" UUID NOT NULL,
    "contract_id" UUID NOT NULL,
    "old_return_at" TIMESTAMPTZ(6) NOT NULL,
    "new_return_at" TIMESTAMPTZ(6) NOT NULL,
    "extension_amount" DECIMAL(14,2) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "rental_extension_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "service_review" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "rental_order_id" UUID NOT NULL,
    "overall_rating" INTEGER NOT NULL,
    "vehicle_rating" INTEGER,
    "staff_rating" INTEGER,
    "comment" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "service_review_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "accessory_type" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "name" VARCHAR(100) NOT NULL,
    "replacement_fee" DECIMAL(14,2) NOT NULL,

    CONSTRAINT "accessory_type_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "accessory_type_model" (
    "accessory_type_id" UUID NOT NULL,
    "model_id" UUID NOT NULL,

    CONSTRAINT "accessory_type_model_pkey" PRIMARY KEY ("accessory_type_id","model_id")
);

-- CreateTable
CREATE TABLE "inspection" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "rental_order_id" UUID NOT NULL,
    "vehicle_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "performed_by_staff_id" UUID NOT NULL,
    "inspection_type" "inspection_type" NOT NULL,
    "odometer" INTEGER NOT NULL,
    "energy_level" INTEGER NOT NULL,
    "status" VARCHAR(20) NOT NULL,
    "started_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "recorded_at" TIMESTAMPTZ(6),
    "confirmed_at" TIMESTAMPTZ(6),
    "void_reason" TEXT,

    CONSTRAINT "inspection_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "inspection_item" (
    "inspection_id" UUID NOT NULL,
    "item_code" VARCHAR(50) NOT NULL,
    "accessory_type_id" UUID,
    "result" VARCHAR(20) NOT NULL,
    "note" TEXT,

    CONSTRAINT "inspection_item_pkey" PRIMARY KEY ("inspection_id","item_code")
);

-- CreateTable
CREATE TABLE "inspection_photo" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "inspection_id" UUID NOT NULL,
    "item_code" VARCHAR(50) NOT NULL,
    "object_key" VARCHAR(500) NOT NULL,
    "taken_at" TIMESTAMPTZ(6),
    "uploaded_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "inspection_photo_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "inspection_discrepancy" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "baseline_inspection_id" UUID NOT NULL,
    "detected_inspection_id" UUID NOT NULL,
    "incident_id" UUID,
    "description" TEXT NOT NULL,

    CONSTRAINT "inspection_discrepancy_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "discrepancy_evidence" (
    "discrepancy_id" UUID NOT NULL,
    "photo_id" UUID NOT NULL,

    CONSTRAINT "discrepancy_evidence_pkey" PRIMARY KEY ("discrepancy_id","photo_id")
);

-- CreateTable
CREATE TABLE "readiness_check" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "vehicle_id" UUID NOT NULL,
    "rental_order_id" UUID,
    "confirmed_by_staff_id" UUID NOT NULL,
    "c1_cleaning_safety" BOOLEAN NOT NULL,
    "c2_energy" BOOLEAN NOT NULL,
    "c3_accessories" BOOLEAN NOT NULL,
    "c4_no_open_incident" BOOLEAN NOT NULL,
    "c5_no_maintenance_flag" BOOLEAN NOT NULL,
    "c6_legal_docs" BOOLEAN NOT NULL,
    "ai_signals" JSONB,
    "confirmed_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "readiness_check_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "incident" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "branch_id" UUID NOT NULL,
    "vehicle_id" UUID NOT NULL,
    "rental_order_id" UUID,
    "reported_by_customer_id" UUID,
    "recorded_by_staff_id" UUID,
    "verified_by_staff_id" UUID,
    "approved_by_staff_id" UUID,
    "incident_type" VARCHAR(40) NOT NULL,
    "source" VARCHAR(30) NOT NULL,
    "severity" VARCHAR(20) NOT NULL,
    "priority" VARCHAR(20) NOT NULL,
    "status" VARCHAR(30) NOT NULL,
    "description" TEXT NOT NULL,
    "occurred_at" TIMESTAMPTZ(6) NOT NULL,
    "recorded_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "verified_at" TIMESTAMPTZ(6),
    "approved_at" TIMESTAMPTZ(6),
    "resolution_plan" TEXT,
    "processed_at" TIMESTAMPTZ(6),
    "closed_at" TIMESTAMPTZ(6),
    "version" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "incident_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "traffic_violation" (
    "incident_id" UUID NOT NULL,
    "license_plate" VARCHAR(15) NOT NULL,
    "violation_at" TIMESTAMPTZ(6) NOT NULL,
    "location" VARCHAR(255) NOT NULL,
    "violation_code" VARCHAR(50) NOT NULL,
    "fine_amount" DECIMAL(14,2) NOT NULL,
    "due_at" TIMESTAMPTZ(6) NOT NULL,
    "source_ref" VARCHAR(100),

    CONSTRAINT "traffic_violation_pkey" PRIMARY KEY ("incident_id")
);

-- CreateTable
CREATE TABLE "incident_evidence" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "incident_id" UUID NOT NULL,
    "object_key" VARCHAR(500) NOT NULL,
    "uploaded_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "incident_evidence_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "incident_assignment" (
    "incident_id" UUID NOT NULL,
    "staff_id" UUID NOT NULL,
    "status" VARCHAR(20) NOT NULL,
    "assigned_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "incident_assignment_pkey" PRIMARY KEY ("incident_id","staff_id")
);

-- CreateTable
CREATE TABLE "ai_proposal" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "incident_id" UUID NOT NULL,
    "decided_by_staff_id" UUID,
    "model_version" VARCHAR(50) NOT NULL,
    "input_snapshot" JSONB NOT NULL,
    "output" JSONB NOT NULL,
    "result_source" VARCHAR(30) NOT NULL,
    "processed_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "decision" VARCHAR(20),
    "decided_at" TIMESTAMPTZ(6),

    CONSTRAINT "ai_proposal_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "complaint" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "customer_id" UUID NOT NULL,
    "incident_id" UUID,
    "order_charge_id" UUID,
    "resolved_by_staff_id" UUID,
    "content" TEXT NOT NULL,
    "submitted_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "decision" VARCHAR(20),
    "decided_at" TIMESTAMPTZ(6),

    CONSTRAINT "complaint_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "maintenance_order" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "vehicle_id" UUID NOT NULL,
    "created_by_staff_id" UUID NOT NULL,
    "incident_id" UUID,
    "readiness_check_id" UUID,
    "previous_order_id" UUID,
    "reason" TEXT NOT NULL,
    "mode" "maintenance_mode" NOT NULL,
    "garage_name" VARCHAR(150),
    "garage_contact" VARCHAR(150),
    "status" VARCHAR(20) NOT NULL,
    "result" TEXT,
    "cost" DECIMAL(14,2),
    "cancel_reason" TEXT,
    "opened_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completed_at" TIMESTAMPTZ(6),
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "version" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "maintenance_order_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "maintenance_work_item" (
    "maintenance_order_id" UUID NOT NULL,
    "work_item" VARCHAR(200) NOT NULL,

    CONSTRAINT "maintenance_work_item_pkey" PRIMARY KEY ("maintenance_order_id","work_item")
);

-- CreateTable
CREATE TABLE "maintenance_assignment" (
    "maintenance_order_id" UUID NOT NULL,
    "staff_id" UUID NOT NULL,
    "status" VARCHAR(20) NOT NULL,
    "assigned_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "maintenance_assignment_pkey" PRIMARY KEY ("maintenance_order_id","staff_id")
);

-- CreateTable
CREATE TABLE "garage_handover" (
    "maintenance_order_id" UUID NOT NULL,
    "direction" "garage_direction" NOT NULL,
    "staff_id" UUID NOT NULL,
    "performed_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "garage_handover_pkey" PRIMARY KEY ("maintenance_order_id","direction")
);

-- CreateTable
CREATE TABLE "garage_handover_photo" (
    "maintenance_order_id" UUID NOT NULL,
    "direction" "garage_direction" NOT NULL,
    "photo_key" VARCHAR(500) NOT NULL,

    CONSTRAINT "garage_handover_photo_pkey" PRIMARY KEY ("maintenance_order_id","direction","photo_key")
);

-- CreateTable
CREATE TABLE "deposit" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "rental_order_id" UUID NOT NULL,
    "written_off_by_staff_id" UUID,
    "status" VARCHAR(20) NOT NULL,
    "required_amount" DECIMAL(14,2) NOT NULL,
    "held_amount" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "deducted_amount" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "holdback_amount" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "holdback_until" TIMESTAMPTZ(6),
    "refunded_amount" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "debt_amount" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "written_off_amount" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "writeoff_reason" TEXT,
    "closed_at" TIMESTAMPTZ(6),

    CONSTRAINT "deposit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "order_charge" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "rental_order_id" UUID NOT NULL,
    "discrepancy_id" UUID,
    "incident_id" UUID,
    "extension_id" UUID,
    "charge_type" "charge_type" NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "status" VARCHAR(20) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "order_charge_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "shift" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "branch_id" UUID NOT NULL,
    "staff_id" UUID NOT NULL,
    "started_at" TIMESTAMPTZ(6) NOT NULL,
    "ended_at" TIMESTAMPTZ(6),

    CONSTRAINT "shift_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cash_float" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "shift_id" UUID NOT NULL,
    "opening_balance" DECIMAL(14,2) NOT NULL,
    "closing_balance" DECIMAL(14,2),

    CONSTRAINT "cash_float_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payment" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "rental_order_id" UUID NOT NULL,
    "deposit_id" UUID,
    "order_charge_id" UUID,
    "cash_float_id" UUID,
    "collected_by_staff_id" UUID,
    "reversal_of_payment_id" UUID,
    "purpose" "payment_purpose" NOT NULL,
    "direction" "payment_direction" NOT NULL,
    "method" VARCHAR(20) NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "status" VARCHAR(20) NOT NULL,
    "gateway_txn_ref" VARCHAR(100),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "payment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "shift_handover" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "from_shift_id" UUID NOT NULL,
    "to_shift_id" UUID,
    "acknowledged_by_staff_id" UUID,
    "resolved_by_staff_id" UUID,
    "status" VARCHAR(20) NOT NULL,
    "summary" JSONB,
    "handover_note" TEXT,
    "submitted_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "acknowledged_at" TIMESTAMPTZ(6),
    "resolution_note" TEXT,

    CONSTRAINT "shift_handover_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "handover_assignee" (
    "handover_id" UUID NOT NULL,
    "staff_id" UUID NOT NULL,
    "assigned_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "handover_assignee_pkey" PRIMARY KEY ("handover_id","staff_id")
);

-- CreateTable
CREATE TABLE "handover_discrepancy" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "handover_id" UUID NOT NULL,
    "kind" VARCHAR(40) NOT NULL,
    "expected_value" DECIMAL(14,2) NOT NULL,
    "actual_value" DECIMAL(14,2) NOT NULL,
    "note" TEXT,

    CONSTRAINT "handover_discrepancy_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "risk_score" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "customer_id" UUID NOT NULL,
    "score" DECIMAL(5,2) NOT NULL,
    "method" VARCHAR(30) NOT NULL,
    "model_version" VARCHAR(50),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "risk_score_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "risk_score_factor" (
    "risk_score_id" UUID NOT NULL,
    "factor" VARCHAR(200) NOT NULL,

    CONSTRAINT "risk_score_factor_pkey" PRIMARY KEY ("risk_score_id","factor")
);

-- CreateTable
CREATE TABLE "notification" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "recipient_account_id" UUID NOT NULL,
    "notif_type" VARCHAR(40) NOT NULL,
    "channel" VARCHAR(20) NOT NULL,
    "content" TEXT NOT NULL,
    "ref_type" VARCHAR(50),
    "ref_id" VARCHAR(100),
    "sent_at" TIMESTAMPTZ(6),
    "read_at" TIMESTAMPTZ(6),

    CONSTRAINT "notification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "policy_parameter" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "changed_by_staff_id" UUID NOT NULL,
    "param_key" VARCHAR(60) NOT NULL,
    "value" TEXT NOT NULL,
    "effective_from" TIMESTAMPTZ(6) NOT NULL,
    "changed_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "policy_parameter_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_event" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "actor_account_id" UUID,
    "branch_id" UUID,
    "actor_role" VARCHAR(50),
    "action" VARCHAR(40) NOT NULL,
    "entity_type" VARCHAR(50) NOT NULL,
    "entity_id" VARCHAR(100),
    "entity_version" INTEGER,
    "from_state" VARCHAR(40),
    "to_state" VARCHAR(40),
    "payload" JSONB,
    "occurred_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "request_id" VARCHAR(64),

    CONSTRAINT "audit_event_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "demand_forecast" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "branch_id" UUID NOT NULL,
    "vehicle_type" "vehicle_type",
    "model_id" UUID,
    "forecast_date" DATE NOT NULL,
    "predicted_demand" DECIMAL(10,2) NOT NULL,
    "model_version" VARCHAR(50) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "demand_forecast_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "refresh_session" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "account_id" UUID NOT NULL,
    "family_id" UUID NOT NULL,
    "token_hash" VARCHAR(64) NOT NULL,
    "aud" VARCHAR(10) NOT NULL,
    "active_role" VARCHAR(50),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "revoked_at" TIMESTAMPTZ(6),
    "replaced_by" UUID,

    CONSTRAINT "refresh_session_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "password_reset_token" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "account_id" UUID NOT NULL,
    "token_hash" VARCHAR(64) NOT NULL,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "used_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "password_reset_token_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "idempotency_record" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "account_id" UUID NOT NULL,
    "method" VARCHAR(10) NOT NULL,
    "route" VARCHAR(200) NOT NULL,
    "key" VARCHAR(255) NOT NULL,
    "fingerprint" VARCHAR(64) NOT NULL,
    "status_code" INTEGER NOT NULL,
    "headers" JSONB NOT NULL,
    "body" JSONB,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "idempotency_record_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "domain_event" (
    "id" BIGSERIAL NOT NULL,
    "type" VARCHAR(40) NOT NULL,
    "entity_type" VARCHAR(50),
    "entity_id" VARCHAR(100),
    "status" VARCHAR(40),
    "audience" VARCHAR(10) NOT NULL,
    "branch_id" UUID,
    "customer_id" UUID,
    "account_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "domain_event_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "account_email_key" ON "account"("email");

-- CreateIndex
CREATE UNIQUE INDEX "account_phone_key" ON "account"("phone");

-- CreateIndex
CREATE UNIQUE INDEX "staff_account_staff_code_key" ON "staff_account"("staff_code");

-- CreateIndex
CREATE INDEX "staff_account_home_branch_id_idx" ON "staff_account"("home_branch_id");

-- CreateIndex
CREATE UNIQUE INDEX "role_name_key" ON "role"("name");

-- CreateIndex
CREATE UNIQUE INDEX "permission_object_type_action_key" ON "permission"("object_type", "action");

-- CreateIndex
CREATE INDEX "role_permission_permission_id_idx" ON "role_permission"("permission_id");

-- CreateIndex
CREATE INDEX "role_assignment_staff_id_idx" ON "role_assignment"("staff_id");

-- CreateIndex
CREATE INDEX "role_assignment_role_id_idx" ON "role_assignment"("role_id");

-- CreateIndex
CREATE INDEX "role_assignment_branch_id_idx" ON "role_assignment"("branch_id");

-- CreateIndex
CREATE INDEX "policy_version_author_staff_id_idx" ON "policy_version"("author_staff_id");

-- CreateIndex
CREATE INDEX "consent_record_customer_id_idx" ON "consent_record"("customer_id");

-- CreateIndex
CREATE INDEX "consent_record_policy_id_version_no_idx" ON "consent_record"("policy_id", "version_no");

-- CreateIndex
CREATE INDEX "identity_document_customer_id_idx" ON "identity_document"("customer_id");

-- CreateIndex
CREATE INDEX "identity_document_captured_by_staff_id_idx" ON "identity_document"("captured_by_staff_id");

-- CreateIndex
CREATE INDEX "rental_order_document_identity_document_id_idx" ON "rental_order_document"("identity_document_id");

-- CreateIndex
CREATE UNIQUE INDEX "vehicle_vin_key" ON "vehicle"("vin");

-- CreateIndex
CREATE UNIQUE INDEX "vehicle_plate_number_key" ON "vehicle"("plate_number");

-- CreateIndex
CREATE INDEX "vehicle_managing_branch_id_idx" ON "vehicle"("managing_branch_id");

-- CreateIndex
CREATE INDEX "vehicle_model_id_idx" ON "vehicle"("model_id");

-- CreateIndex
CREATE INDEX "vehicle_document_vehicle_id_idx" ON "vehicle_document"("vehicle_id");

-- CreateIndex
CREATE INDEX "price_list_model_id_idx" ON "price_list"("model_id");

-- CreateIndex
CREATE INDEX "deposit_rate_model_id_idx" ON "deposit_rate"("model_id");

-- CreateIndex
CREATE INDEX "rental_order_customer_id_idx" ON "rental_order"("customer_id");

-- CreateIndex
CREATE INDEX "rental_order_model_id_idx" ON "rental_order"("model_id");

-- CreateIndex
CREATE INDEX "rental_order_vehicle_id_idx" ON "rental_order"("vehicle_id");

-- CreateIndex
CREATE INDEX "rental_order_pickup_branch_id_idx" ON "rental_order"("pickup_branch_id");

-- CreateIndex
CREATE INDEX "rental_order_return_branch_id_idx" ON "rental_order"("return_branch_id");

-- CreateIndex
CREATE INDEX "rental_order_created_by_staff_id_idx" ON "rental_order"("created_by_staff_id");

-- CreateIndex
CREATE INDEX "rental_order_approved_by_staff_id_idx" ON "rental_order"("approved_by_staff_id");

-- CreateIndex
CREATE INDEX "vehicle_schedule_hold_vehicle_id_idx" ON "vehicle_schedule_hold"("vehicle_id");

-- CreateIndex
CREATE INDEX "vehicle_schedule_hold_rental_order_id_idx" ON "vehicle_schedule_hold"("rental_order_id");

-- CreateIndex
CREATE INDEX "vehicle_schedule_hold_maintenance_order_id_idx" ON "vehicle_schedule_hold"("maintenance_order_id");

-- CreateIndex
CREATE INDEX "renter_verification_rental_order_id_idx" ON "renter_verification"("rental_order_id");

-- CreateIndex
CREATE INDEX "renter_verification_verified_by_staff_id_idx" ON "renter_verification"("verified_by_staff_id");

-- CreateIndex
CREATE INDEX "renter_verification_document_identity_document_id_idx" ON "renter_verification_document"("identity_document_id");

-- CreateIndex
CREATE UNIQUE INDEX "price_snapshot_rental_order_id_key" ON "price_snapshot"("rental_order_id");

-- CreateIndex
CREATE INDEX "price_snapshot_price_list_id_idx" ON "price_snapshot"("price_list_id");

-- CreateIndex
CREATE INDEX "price_snapshot_deposit_rate_id_idx" ON "price_snapshot"("deposit_rate_id");

-- CreateIndex
CREATE UNIQUE INDEX "rental_contract_rental_order_id_key" ON "rental_contract"("rental_order_id");

-- CreateIndex
CREATE INDEX "rental_contract_policy_id_version_no_idx" ON "rental_contract"("policy_id", "version_no");

-- CreateIndex
CREATE INDEX "rental_extension_rental_order_id_idx" ON "rental_extension"("rental_order_id");

-- CreateIndex
CREATE INDEX "rental_extension_contract_id_idx" ON "rental_extension"("contract_id");

-- CreateIndex
CREATE UNIQUE INDEX "service_review_rental_order_id_key" ON "service_review"("rental_order_id");

-- CreateIndex
CREATE UNIQUE INDEX "accessory_type_name_key" ON "accessory_type"("name");

-- CreateIndex
CREATE INDEX "accessory_type_model_model_id_idx" ON "accessory_type_model"("model_id");

-- CreateIndex
CREATE INDEX "inspection_rental_order_id_idx" ON "inspection"("rental_order_id");

-- CreateIndex
CREATE INDEX "inspection_vehicle_id_idx" ON "inspection"("vehicle_id");

-- CreateIndex
CREATE INDEX "inspection_branch_id_idx" ON "inspection"("branch_id");

-- CreateIndex
CREATE INDEX "inspection_performed_by_staff_id_idx" ON "inspection"("performed_by_staff_id");

-- CreateIndex
CREATE INDEX "inspection_item_accessory_type_id_idx" ON "inspection_item"("accessory_type_id");

-- CreateIndex
CREATE INDEX "inspection_photo_inspection_id_item_code_idx" ON "inspection_photo"("inspection_id", "item_code");

-- CreateIndex
CREATE INDEX "inspection_discrepancy_baseline_inspection_id_idx" ON "inspection_discrepancy"("baseline_inspection_id");

-- CreateIndex
CREATE INDEX "inspection_discrepancy_detected_inspection_id_idx" ON "inspection_discrepancy"("detected_inspection_id");

-- CreateIndex
CREATE INDEX "inspection_discrepancy_incident_id_idx" ON "inspection_discrepancy"("incident_id");

-- CreateIndex
CREATE INDEX "discrepancy_evidence_photo_id_idx" ON "discrepancy_evidence"("photo_id");

-- CreateIndex
CREATE INDEX "readiness_check_vehicle_id_idx" ON "readiness_check"("vehicle_id");

-- CreateIndex
CREATE INDEX "readiness_check_rental_order_id_idx" ON "readiness_check"("rental_order_id");

-- CreateIndex
CREATE INDEX "incident_branch_id_idx" ON "incident"("branch_id");

-- CreateIndex
CREATE INDEX "incident_vehicle_id_idx" ON "incident"("vehicle_id");

-- CreateIndex
CREATE INDEX "incident_rental_order_id_idx" ON "incident"("rental_order_id");

-- CreateIndex
CREATE INDEX "incident_reported_by_customer_id_idx" ON "incident"("reported_by_customer_id");

-- CreateIndex
CREATE INDEX "incident_evidence_incident_id_idx" ON "incident_evidence"("incident_id");

-- CreateIndex
CREATE INDEX "incident_assignment_staff_id_idx" ON "incident_assignment"("staff_id");

-- CreateIndex
CREATE INDEX "ai_proposal_incident_id_idx" ON "ai_proposal"("incident_id");

-- CreateIndex
CREATE INDEX "ai_proposal_decided_by_staff_id_idx" ON "ai_proposal"("decided_by_staff_id");

-- CreateIndex
CREATE INDEX "complaint_customer_id_idx" ON "complaint"("customer_id");

-- CreateIndex
CREATE INDEX "complaint_incident_id_idx" ON "complaint"("incident_id");

-- CreateIndex
CREATE INDEX "complaint_order_charge_id_idx" ON "complaint"("order_charge_id");

-- CreateIndex
CREATE INDEX "maintenance_order_vehicle_id_idx" ON "maintenance_order"("vehicle_id");

-- CreateIndex
CREATE INDEX "maintenance_order_incident_id_idx" ON "maintenance_order"("incident_id");

-- CreateIndex
CREATE INDEX "maintenance_order_readiness_check_id_idx" ON "maintenance_order"("readiness_check_id");

-- CreateIndex
CREATE INDEX "maintenance_assignment_staff_id_idx" ON "maintenance_assignment"("staff_id");

-- CreateIndex
CREATE INDEX "garage_handover_staff_id_idx" ON "garage_handover"("staff_id");

-- CreateIndex
CREATE UNIQUE INDEX "deposit_rental_order_id_key" ON "deposit"("rental_order_id");

-- CreateIndex
CREATE INDEX "order_charge_rental_order_id_idx" ON "order_charge"("rental_order_id");

-- CreateIndex
CREATE INDEX "order_charge_discrepancy_id_idx" ON "order_charge"("discrepancy_id");

-- CreateIndex
CREATE INDEX "order_charge_incident_id_idx" ON "order_charge"("incident_id");

-- CreateIndex
CREATE INDEX "order_charge_extension_id_idx" ON "order_charge"("extension_id");

-- CreateIndex
CREATE INDEX "shift_branch_id_idx" ON "shift"("branch_id");

-- CreateIndex
CREATE INDEX "shift_staff_id_idx" ON "shift"("staff_id");

-- CreateIndex
CREATE UNIQUE INDEX "cash_float_shift_id_key" ON "cash_float"("shift_id");

-- CreateIndex
CREATE UNIQUE INDEX "payment_gateway_txn_ref_key" ON "payment"("gateway_txn_ref");

-- CreateIndex
CREATE INDEX "payment_rental_order_id_idx" ON "payment"("rental_order_id");

-- CreateIndex
CREATE INDEX "payment_deposit_id_idx" ON "payment"("deposit_id");

-- CreateIndex
CREATE INDEX "payment_order_charge_id_idx" ON "payment"("order_charge_id");

-- CreateIndex
CREATE INDEX "payment_cash_float_id_idx" ON "payment"("cash_float_id");

-- CreateIndex
CREATE INDEX "payment_reversal_of_payment_id_idx" ON "payment"("reversal_of_payment_id");

-- CreateIndex
CREATE UNIQUE INDEX "shift_handover_from_shift_id_key" ON "shift_handover"("from_shift_id");

-- CreateIndex
CREATE UNIQUE INDEX "shift_handover_to_shift_id_key" ON "shift_handover"("to_shift_id");

-- CreateIndex
CREATE INDEX "handover_assignee_staff_id_idx" ON "handover_assignee"("staff_id");

-- CreateIndex
CREATE INDEX "handover_discrepancy_handover_id_idx" ON "handover_discrepancy"("handover_id");

-- CreateIndex
CREATE INDEX "risk_score_customer_id_idx" ON "risk_score"("customer_id");

-- CreateIndex
CREATE INDEX "notification_recipient_account_id_idx" ON "notification"("recipient_account_id");

-- CreateIndex
CREATE INDEX "policy_parameter_changed_by_staff_id_idx" ON "policy_parameter"("changed_by_staff_id");

-- CreateIndex
CREATE UNIQUE INDEX "policy_parameter_param_key_effective_from_key" ON "policy_parameter"("param_key", "effective_from");

-- CreateIndex
CREATE INDEX "audit_event_actor_account_id_idx" ON "audit_event"("actor_account_id");

-- CreateIndex
CREATE INDEX "audit_event_branch_id_idx" ON "audit_event"("branch_id");

-- CreateIndex
CREATE INDEX "audit_event_entity_type_entity_id_idx" ON "audit_event"("entity_type", "entity_id");

-- CreateIndex
CREATE INDEX "demand_forecast_branch_id_idx" ON "demand_forecast"("branch_id");

-- CreateIndex
CREATE INDEX "demand_forecast_model_id_idx" ON "demand_forecast"("model_id");

-- CreateIndex
CREATE UNIQUE INDEX "refresh_session_token_hash_key" ON "refresh_session"("token_hash");

-- CreateIndex
CREATE INDEX "refresh_session_account_id_idx" ON "refresh_session"("account_id");

-- CreateIndex
CREATE INDEX "refresh_session_family_id_idx" ON "refresh_session"("family_id");

-- CreateIndex
CREATE UNIQUE INDEX "password_reset_token_token_hash_key" ON "password_reset_token"("token_hash");

-- CreateIndex
CREATE INDEX "password_reset_token_account_id_idx" ON "password_reset_token"("account_id");

-- CreateIndex
CREATE INDEX "idempotency_record_expires_at_idx" ON "idempotency_record"("expires_at");

-- CreateIndex
CREATE UNIQUE INDEX "idempotency_record_account_id_method_route_key_key" ON "idempotency_record"("account_id", "method", "route", "key");

-- CreateIndex
CREATE INDEX "domain_event_created_at_idx" ON "domain_event"("created_at");

-- AddForeignKey
ALTER TABLE "staff_account" ADD CONSTRAINT "staff_account_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "staff_account" ADD CONSTRAINT "staff_account_home_branch_id_fkey" FOREIGN KEY ("home_branch_id") REFERENCES "branch"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_account" ADD CONSTRAINT "customer_account_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "role_permission" ADD CONSTRAINT "role_permission_role_id_fkey" FOREIGN KEY ("role_id") REFERENCES "role"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "role_permission" ADD CONSTRAINT "role_permission_permission_id_fkey" FOREIGN KEY ("permission_id") REFERENCES "permission"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "role_assignment" ADD CONSTRAINT "role_assignment_staff_id_fkey" FOREIGN KEY ("staff_id") REFERENCES "staff_account"("account_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "role_assignment" ADD CONSTRAINT "role_assignment_role_id_fkey" FOREIGN KEY ("role_id") REFERENCES "role"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "role_assignment" ADD CONSTRAINT "role_assignment_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branch"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "policy_version" ADD CONSTRAINT "policy_version_policy_id_fkey" FOREIGN KEY ("policy_id") REFERENCES "policy"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "policy_version" ADD CONSTRAINT "policy_version_author_staff_id_fkey" FOREIGN KEY ("author_staff_id") REFERENCES "staff_account"("account_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "consent_record" ADD CONSTRAINT "consent_record_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customer_account"("account_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "consent_record" ADD CONSTRAINT "consent_record_policy_id_version_no_fkey" FOREIGN KEY ("policy_id", "version_no") REFERENCES "policy_version"("policy_id", "version_no") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "identity_document" ADD CONSTRAINT "identity_document_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customer_account"("account_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "identity_document" ADD CONSTRAINT "identity_document_captured_by_staff_id_fkey" FOREIGN KEY ("captured_by_staff_id") REFERENCES "staff_account"("account_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rental_order_document" ADD CONSTRAINT "rental_order_document_rental_order_id_fkey" FOREIGN KEY ("rental_order_id") REFERENCES "rental_order"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rental_order_document" ADD CONSTRAINT "rental_order_document_identity_document_id_fkey" FOREIGN KEY ("identity_document_id") REFERENCES "identity_document"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vehicle" ADD CONSTRAINT "vehicle_managing_branch_id_fkey" FOREIGN KEY ("managing_branch_id") REFERENCES "branch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vehicle" ADD CONSTRAINT "vehicle_model_id_fkey" FOREIGN KEY ("model_id") REFERENCES "vehicle_model"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vehicle_document" ADD CONSTRAINT "vehicle_document_vehicle_id_fkey" FOREIGN KEY ("vehicle_id") REFERENCES "vehicle"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "price_list" ADD CONSTRAINT "price_list_model_id_fkey" FOREIGN KEY ("model_id") REFERENCES "vehicle_model"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deposit_rate" ADD CONSTRAINT "deposit_rate_model_id_fkey" FOREIGN KEY ("model_id") REFERENCES "vehicle_model"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rental_order" ADD CONSTRAINT "rental_order_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customer_account"("account_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rental_order" ADD CONSTRAINT "rental_order_model_id_fkey" FOREIGN KEY ("model_id") REFERENCES "vehicle_model"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rental_order" ADD CONSTRAINT "rental_order_vehicle_id_fkey" FOREIGN KEY ("vehicle_id") REFERENCES "vehicle"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rental_order" ADD CONSTRAINT "rental_order_pickup_branch_id_fkey" FOREIGN KEY ("pickup_branch_id") REFERENCES "branch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rental_order" ADD CONSTRAINT "rental_order_return_branch_id_fkey" FOREIGN KEY ("return_branch_id") REFERENCES "branch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rental_order" ADD CONSTRAINT "rental_order_created_by_staff_id_fkey" FOREIGN KEY ("created_by_staff_id") REFERENCES "staff_account"("account_id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rental_order" ADD CONSTRAINT "rental_order_approved_by_staff_id_fkey" FOREIGN KEY ("approved_by_staff_id") REFERENCES "staff_account"("account_id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vehicle_schedule_hold" ADD CONSTRAINT "vehicle_schedule_hold_vehicle_id_fkey" FOREIGN KEY ("vehicle_id") REFERENCES "vehicle"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vehicle_schedule_hold" ADD CONSTRAINT "vehicle_schedule_hold_rental_order_id_fkey" FOREIGN KEY ("rental_order_id") REFERENCES "rental_order"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vehicle_schedule_hold" ADD CONSTRAINT "vehicle_schedule_hold_maintenance_order_id_fkey" FOREIGN KEY ("maintenance_order_id") REFERENCES "maintenance_order"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "renter_verification" ADD CONSTRAINT "renter_verification_rental_order_id_fkey" FOREIGN KEY ("rental_order_id") REFERENCES "rental_order"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "renter_verification" ADD CONSTRAINT "renter_verification_verified_by_staff_id_fkey" FOREIGN KEY ("verified_by_staff_id") REFERENCES "staff_account"("account_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "renter_verification_document" ADD CONSTRAINT "renter_verification_document_verification_id_fkey" FOREIGN KEY ("verification_id") REFERENCES "renter_verification"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "renter_verification_document" ADD CONSTRAINT "renter_verification_document_identity_document_id_fkey" FOREIGN KEY ("identity_document_id") REFERENCES "identity_document"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "price_snapshot" ADD CONSTRAINT "price_snapshot_rental_order_id_fkey" FOREIGN KEY ("rental_order_id") REFERENCES "rental_order"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "price_snapshot" ADD CONSTRAINT "price_snapshot_price_list_id_fkey" FOREIGN KEY ("price_list_id") REFERENCES "price_list"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "price_snapshot" ADD CONSTRAINT "price_snapshot_deposit_rate_id_fkey" FOREIGN KEY ("deposit_rate_id") REFERENCES "deposit_rate"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rental_contract" ADD CONSTRAINT "rental_contract_rental_order_id_fkey" FOREIGN KEY ("rental_order_id") REFERENCES "rental_order"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rental_contract" ADD CONSTRAINT "rental_contract_policy_id_version_no_fkey" FOREIGN KEY ("policy_id", "version_no") REFERENCES "policy_version"("policy_id", "version_no") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rental_extension" ADD CONSTRAINT "rental_extension_rental_order_id_fkey" FOREIGN KEY ("rental_order_id") REFERENCES "rental_order"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rental_extension" ADD CONSTRAINT "rental_extension_contract_id_fkey" FOREIGN KEY ("contract_id") REFERENCES "rental_contract"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "service_review" ADD CONSTRAINT "service_review_rental_order_id_fkey" FOREIGN KEY ("rental_order_id") REFERENCES "rental_order"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "accessory_type_model" ADD CONSTRAINT "accessory_type_model_accessory_type_id_fkey" FOREIGN KEY ("accessory_type_id") REFERENCES "accessory_type"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "accessory_type_model" ADD CONSTRAINT "accessory_type_model_model_id_fkey" FOREIGN KEY ("model_id") REFERENCES "vehicle_model"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inspection" ADD CONSTRAINT "inspection_rental_order_id_fkey" FOREIGN KEY ("rental_order_id") REFERENCES "rental_order"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inspection" ADD CONSTRAINT "inspection_vehicle_id_fkey" FOREIGN KEY ("vehicle_id") REFERENCES "vehicle"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inspection" ADD CONSTRAINT "inspection_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inspection" ADD CONSTRAINT "inspection_performed_by_staff_id_fkey" FOREIGN KEY ("performed_by_staff_id") REFERENCES "staff_account"("account_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inspection_item" ADD CONSTRAINT "inspection_item_inspection_id_fkey" FOREIGN KEY ("inspection_id") REFERENCES "inspection"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inspection_item" ADD CONSTRAINT "inspection_item_accessory_type_id_fkey" FOREIGN KEY ("accessory_type_id") REFERENCES "accessory_type"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inspection_photo" ADD CONSTRAINT "inspection_photo_inspection_id_fkey" FOREIGN KEY ("inspection_id") REFERENCES "inspection"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inspection_photo" ADD CONSTRAINT "inspection_photo_inspection_id_item_code_fkey" FOREIGN KEY ("inspection_id", "item_code") REFERENCES "inspection_item"("inspection_id", "item_code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inspection_discrepancy" ADD CONSTRAINT "inspection_discrepancy_baseline_inspection_id_fkey" FOREIGN KEY ("baseline_inspection_id") REFERENCES "inspection"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inspection_discrepancy" ADD CONSTRAINT "inspection_discrepancy_detected_inspection_id_fkey" FOREIGN KEY ("detected_inspection_id") REFERENCES "inspection"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inspection_discrepancy" ADD CONSTRAINT "inspection_discrepancy_incident_id_fkey" FOREIGN KEY ("incident_id") REFERENCES "incident"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "discrepancy_evidence" ADD CONSTRAINT "discrepancy_evidence_discrepancy_id_fkey" FOREIGN KEY ("discrepancy_id") REFERENCES "inspection_discrepancy"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "discrepancy_evidence" ADD CONSTRAINT "discrepancy_evidence_photo_id_fkey" FOREIGN KEY ("photo_id") REFERENCES "inspection_photo"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "readiness_check" ADD CONSTRAINT "readiness_check_vehicle_id_fkey" FOREIGN KEY ("vehicle_id") REFERENCES "vehicle"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "readiness_check" ADD CONSTRAINT "readiness_check_rental_order_id_fkey" FOREIGN KEY ("rental_order_id") REFERENCES "rental_order"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "readiness_check" ADD CONSTRAINT "readiness_check_confirmed_by_staff_id_fkey" FOREIGN KEY ("confirmed_by_staff_id") REFERENCES "staff_account"("account_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "incident" ADD CONSTRAINT "incident_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "incident" ADD CONSTRAINT "incident_vehicle_id_fkey" FOREIGN KEY ("vehicle_id") REFERENCES "vehicle"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "incident" ADD CONSTRAINT "incident_rental_order_id_fkey" FOREIGN KEY ("rental_order_id") REFERENCES "rental_order"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "incident" ADD CONSTRAINT "incident_reported_by_customer_id_fkey" FOREIGN KEY ("reported_by_customer_id") REFERENCES "customer_account"("account_id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "incident" ADD CONSTRAINT "incident_recorded_by_staff_id_fkey" FOREIGN KEY ("recorded_by_staff_id") REFERENCES "staff_account"("account_id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "incident" ADD CONSTRAINT "incident_verified_by_staff_id_fkey" FOREIGN KEY ("verified_by_staff_id") REFERENCES "staff_account"("account_id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "incident" ADD CONSTRAINT "incident_approved_by_staff_id_fkey" FOREIGN KEY ("approved_by_staff_id") REFERENCES "staff_account"("account_id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "traffic_violation" ADD CONSTRAINT "traffic_violation_incident_id_fkey" FOREIGN KEY ("incident_id") REFERENCES "incident"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "incident_evidence" ADD CONSTRAINT "incident_evidence_incident_id_fkey" FOREIGN KEY ("incident_id") REFERENCES "incident"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "incident_assignment" ADD CONSTRAINT "incident_assignment_incident_id_fkey" FOREIGN KEY ("incident_id") REFERENCES "incident"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "incident_assignment" ADD CONSTRAINT "incident_assignment_staff_id_fkey" FOREIGN KEY ("staff_id") REFERENCES "staff_account"("account_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_proposal" ADD CONSTRAINT "ai_proposal_incident_id_fkey" FOREIGN KEY ("incident_id") REFERENCES "incident"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_proposal" ADD CONSTRAINT "ai_proposal_decided_by_staff_id_fkey" FOREIGN KEY ("decided_by_staff_id") REFERENCES "staff_account"("account_id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "complaint" ADD CONSTRAINT "complaint_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customer_account"("account_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "complaint" ADD CONSTRAINT "complaint_incident_id_fkey" FOREIGN KEY ("incident_id") REFERENCES "incident"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "complaint" ADD CONSTRAINT "complaint_order_charge_id_fkey" FOREIGN KEY ("order_charge_id") REFERENCES "order_charge"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "complaint" ADD CONSTRAINT "complaint_resolved_by_staff_id_fkey" FOREIGN KEY ("resolved_by_staff_id") REFERENCES "staff_account"("account_id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "maintenance_order" ADD CONSTRAINT "maintenance_order_vehicle_id_fkey" FOREIGN KEY ("vehicle_id") REFERENCES "vehicle"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "maintenance_order" ADD CONSTRAINT "maintenance_order_created_by_staff_id_fkey" FOREIGN KEY ("created_by_staff_id") REFERENCES "staff_account"("account_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "maintenance_order" ADD CONSTRAINT "maintenance_order_incident_id_fkey" FOREIGN KEY ("incident_id") REFERENCES "incident"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "maintenance_order" ADD CONSTRAINT "maintenance_order_readiness_check_id_fkey" FOREIGN KEY ("readiness_check_id") REFERENCES "readiness_check"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "maintenance_order" ADD CONSTRAINT "maintenance_order_previous_order_id_fkey" FOREIGN KEY ("previous_order_id") REFERENCES "maintenance_order"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "maintenance_work_item" ADD CONSTRAINT "maintenance_work_item_maintenance_order_id_fkey" FOREIGN KEY ("maintenance_order_id") REFERENCES "maintenance_order"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "maintenance_assignment" ADD CONSTRAINT "maintenance_assignment_maintenance_order_id_fkey" FOREIGN KEY ("maintenance_order_id") REFERENCES "maintenance_order"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "maintenance_assignment" ADD CONSTRAINT "maintenance_assignment_staff_id_fkey" FOREIGN KEY ("staff_id") REFERENCES "staff_account"("account_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "garage_handover" ADD CONSTRAINT "garage_handover_maintenance_order_id_fkey" FOREIGN KEY ("maintenance_order_id") REFERENCES "maintenance_order"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "garage_handover" ADD CONSTRAINT "garage_handover_staff_id_fkey" FOREIGN KEY ("staff_id") REFERENCES "staff_account"("account_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "garage_handover_photo" ADD CONSTRAINT "garage_handover_photo_maintenance_order_id_direction_fkey" FOREIGN KEY ("maintenance_order_id", "direction") REFERENCES "garage_handover"("maintenance_order_id", "direction") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deposit" ADD CONSTRAINT "deposit_rental_order_id_fkey" FOREIGN KEY ("rental_order_id") REFERENCES "rental_order"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deposit" ADD CONSTRAINT "deposit_written_off_by_staff_id_fkey" FOREIGN KEY ("written_off_by_staff_id") REFERENCES "staff_account"("account_id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_charge" ADD CONSTRAINT "order_charge_rental_order_id_fkey" FOREIGN KEY ("rental_order_id") REFERENCES "rental_order"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_charge" ADD CONSTRAINT "order_charge_discrepancy_id_fkey" FOREIGN KEY ("discrepancy_id") REFERENCES "inspection_discrepancy"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_charge" ADD CONSTRAINT "order_charge_incident_id_fkey" FOREIGN KEY ("incident_id") REFERENCES "incident"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_charge" ADD CONSTRAINT "order_charge_extension_id_fkey" FOREIGN KEY ("extension_id") REFERENCES "rental_extension"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shift" ADD CONSTRAINT "shift_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shift" ADD CONSTRAINT "shift_staff_id_fkey" FOREIGN KEY ("staff_id") REFERENCES "staff_account"("account_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cash_float" ADD CONSTRAINT "cash_float_shift_id_fkey" FOREIGN KEY ("shift_id") REFERENCES "shift"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment" ADD CONSTRAINT "payment_rental_order_id_fkey" FOREIGN KEY ("rental_order_id") REFERENCES "rental_order"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment" ADD CONSTRAINT "payment_deposit_id_fkey" FOREIGN KEY ("deposit_id") REFERENCES "deposit"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment" ADD CONSTRAINT "payment_order_charge_id_fkey" FOREIGN KEY ("order_charge_id") REFERENCES "order_charge"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment" ADD CONSTRAINT "payment_cash_float_id_fkey" FOREIGN KEY ("cash_float_id") REFERENCES "cash_float"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment" ADD CONSTRAINT "payment_collected_by_staff_id_fkey" FOREIGN KEY ("collected_by_staff_id") REFERENCES "staff_account"("account_id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment" ADD CONSTRAINT "payment_reversal_of_payment_id_fkey" FOREIGN KEY ("reversal_of_payment_id") REFERENCES "payment"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shift_handover" ADD CONSTRAINT "shift_handover_from_shift_id_fkey" FOREIGN KEY ("from_shift_id") REFERENCES "shift"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shift_handover" ADD CONSTRAINT "shift_handover_to_shift_id_fkey" FOREIGN KEY ("to_shift_id") REFERENCES "shift"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shift_handover" ADD CONSTRAINT "shift_handover_acknowledged_by_staff_id_fkey" FOREIGN KEY ("acknowledged_by_staff_id") REFERENCES "staff_account"("account_id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shift_handover" ADD CONSTRAINT "shift_handover_resolved_by_staff_id_fkey" FOREIGN KEY ("resolved_by_staff_id") REFERENCES "staff_account"("account_id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "handover_assignee" ADD CONSTRAINT "handover_assignee_handover_id_fkey" FOREIGN KEY ("handover_id") REFERENCES "shift_handover"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "handover_assignee" ADD CONSTRAINT "handover_assignee_staff_id_fkey" FOREIGN KEY ("staff_id") REFERENCES "staff_account"("account_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "handover_discrepancy" ADD CONSTRAINT "handover_discrepancy_handover_id_fkey" FOREIGN KEY ("handover_id") REFERENCES "shift_handover"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "risk_score" ADD CONSTRAINT "risk_score_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customer_account"("account_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "risk_score_factor" ADD CONSTRAINT "risk_score_factor_risk_score_id_fkey" FOREIGN KEY ("risk_score_id") REFERENCES "risk_score"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notification" ADD CONSTRAINT "notification_recipient_account_id_fkey" FOREIGN KEY ("recipient_account_id") REFERENCES "account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "policy_parameter" ADD CONSTRAINT "policy_parameter_changed_by_staff_id_fkey" FOREIGN KEY ("changed_by_staff_id") REFERENCES "staff_account"("account_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_event" ADD CONSTRAINT "audit_event_actor_account_id_fkey" FOREIGN KEY ("actor_account_id") REFERENCES "account"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_event" ADD CONSTRAINT "audit_event_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branch"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "demand_forecast" ADD CONSTRAINT "demand_forecast_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "demand_forecast" ADD CONSTRAINT "demand_forecast_model_id_fkey" FOREIGN KEY ("model_id") REFERENCES "vehicle_model"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "refresh_session" ADD CONSTRAINT "refresh_session_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "account"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "password_reset_token" ADD CONSTRAINT "password_reset_token_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "account"("id") ON DELETE CASCADE ON UPDATE CASCADE;

