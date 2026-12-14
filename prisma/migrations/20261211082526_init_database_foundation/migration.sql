-- CreateEnum
CREATE TYPE "AdminRole" AS ENUM ('SUPER_ADMIN', 'VERIFIER', 'OPERATOR');

-- CreateEnum
CREATE TYPE "VerificationStatus" AS ENUM ('PENDING', 'VERIFIED', 'REJECTED', 'DUPLICATE');

-- CreateEnum
CREATE TYPE "HandlingStatus" AS ENUM ('NOT_STARTED', 'UNDER_REVIEW', 'PROPOSED', 'BUDGET_PROPOSED', 'BUDGET_APPROVED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "PublicationStatus" AS ENUM ('PUBLISHED', 'HIDDEN', 'REMOVED');

-- CreateEnum
CREATE TYPE "LocationSource" AS ENUM ('GPS', 'MAP', 'MANUAL', 'GPS_AND_MAP');

-- CreateEnum
CREATE TYPE "ImageType" AS ENUM ('INITIAL', 'PROGRESS', 'COMPLETION');

-- CreateEnum
CREATE TYPE "CommentStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'HIDDEN');

-- CreateEnum
CREATE TYPE "StatusType" AS ENUM ('VERIFICATION', 'HANDLING');

-- CreateEnum
CREATE TYPE "AssignmentStatus" AS ENUM ('ASSIGNED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED');

-- CreateTable
CREATE TABLE "guests" (
    "id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_seen_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "guests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "guest_sessions" (
    "id" UUID NOT NULL,
    "guest_id" UUID NOT NULL,
    "token_hash" VARCHAR(128) NOT NULL,
    "expires_at" TIMESTAMPTZ NOT NULL,
    "revoked_at" TIMESTAMPTZ,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "guest_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "admins" (
    "id" UUID NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "email" VARCHAR(255) NOT NULL,
    "password_hash" TEXT NOT NULL,
    "role" "AdminRole" NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "admins_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "admin_sessions" (
    "id" UUID NOT NULL,
    "admin_id" UUID NOT NULL,
    "token_hash" VARCHAR(128) NOT NULL,
    "expires_at" TIMESTAMPTZ NOT NULL,
    "revoked_at" TIMESTAMPTZ,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "admin_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "provinces" (
    "id" VARCHAR(16) NOT NULL,
    "name" VARCHAR(120) NOT NULL,

    CONSTRAINT "provinces_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "regencies" (
    "id" VARCHAR(16) NOT NULL,
    "province_id" VARCHAR(16) NOT NULL,
    "name" VARCHAR(120) NOT NULL,

    CONSTRAINT "regencies_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "districts" (
    "id" VARCHAR(16) NOT NULL,
    "regency_id" VARCHAR(16) NOT NULL,
    "name" VARCHAR(120) NOT NULL,

    CONSTRAINT "districts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "villages" (
    "id" VARCHAR(16) NOT NULL,
    "district_id" VARCHAR(16) NOT NULL,
    "name" VARCHAR(120) NOT NULL,

    CONSTRAINT "villages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "damage_categories" (
    "id" UUID NOT NULL,
    "code" VARCHAR(50) NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "description" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "damage_categories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "reports" (
    "id" UUID NOT NULL,
    "public_code" VARCHAR(32) NOT NULL,
    "guest_id" UUID NOT NULL,
    "category_id" UUID NOT NULL,
    "title" VARCHAR(200) NOT NULL,
    "description" TEXT NOT NULL,
    "address" TEXT NOT NULL,
    "landmark" VARCHAR(255),
    "latitude" DECIMAL(10,7),
    "longitude" DECIMAL(10,7),
    "location_source" "LocationSource" NOT NULL,
    "accuracy_meters" DOUBLE PRECISION,
    "province_id" VARCHAR(16) NOT NULL,
    "regency_id" VARCHAR(16) NOT NULL,
    "district_id" VARCHAR(16),
    "village_id" VARCHAR(16),
    "duplicate_of_id" UUID,
    "verification_status" "VerificationStatus" NOT NULL DEFAULT 'PENDING',
    "handling_status" "HandlingStatus" NOT NULL DEFAULT 'NOT_STARTED',
    "publication_status" "PublicationStatus" NOT NULL DEFAULT 'PUBLISHED',
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "reports_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "report_images" (
    "id" UUID NOT NULL,
    "report_id" UUID NOT NULL,
    "storage_key" VARCHAR(512) NOT NULL,
    "image_type" "ImageType" NOT NULL,
    "mime_type" VARCHAR(100) NOT NULL,
    "size_bytes" INTEGER NOT NULL,
    "width" INTEGER,
    "height" INTEGER,
    "sequence" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "report_images_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "comments" (
    "id" UUID NOT NULL,
    "report_id" UUID NOT NULL,
    "guest_id" UUID NOT NULL,
    "display_name" VARCHAR(100) NOT NULL,
    "content" VARCHAR(2000) NOT NULL,
    "status" "CommentStatus" NOT NULL DEFAULT 'PENDING',
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "comments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "report_status_history" (
    "id" UUID NOT NULL,
    "report_id" UUID NOT NULL,
    "admin_id" UUID NOT NULL,
    "status_type" "StatusType" NOT NULL,
    "old_status" VARCHAR(50) NOT NULL,
    "new_status" VARCHAR(50) NOT NULL,
    "notes" TEXT,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "report_status_history_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "report_assignments" (
    "id" UUID NOT NULL,
    "report_id" UUID NOT NULL,
    "admin_id" UUID NOT NULL,
    "status" "AssignmentStatus" NOT NULL DEFAULT 'ASSIGNED',
    "assigned_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completed_at" TIMESTAMPTZ,

    CONSTRAINT "report_assignments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_logs" (
    "id" UUID NOT NULL,
    "admin_id" UUID NOT NULL,
    "action" VARCHAR(100) NOT NULL,
    "entity_type" VARCHAR(100) NOT NULL,
    "entity_id" VARCHAR(100) NOT NULL,
    "metadata" JSONB,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "guests_last_seen_at_idx" ON "guests"("last_seen_at");

-- CreateIndex
CREATE UNIQUE INDEX "guest_sessions_token_hash_key" ON "guest_sessions"("token_hash");

-- CreateIndex
CREATE INDEX "guest_sessions_guest_id_idx" ON "guest_sessions"("guest_id");

-- CreateIndex
CREATE INDEX "guest_sessions_expires_at_idx" ON "guest_sessions"("expires_at");

-- CreateIndex
CREATE UNIQUE INDEX "admins_email_key" ON "admins"("email");

-- CreateIndex
CREATE INDEX "admins_role_is_active_idx" ON "admins"("role", "is_active");

-- CreateIndex
CREATE UNIQUE INDEX "admin_sessions_token_hash_key" ON "admin_sessions"("token_hash");

-- CreateIndex
CREATE INDEX "admin_sessions_admin_id_idx" ON "admin_sessions"("admin_id");

-- CreateIndex
CREATE INDEX "admin_sessions_expires_at_idx" ON "admin_sessions"("expires_at");

-- CreateIndex
CREATE INDEX "provinces_name_idx" ON "provinces"("name");

-- CreateIndex
CREATE INDEX "regencies_province_id_idx" ON "regencies"("province_id");

-- CreateIndex
CREATE INDEX "regencies_name_idx" ON "regencies"("name");

-- CreateIndex
CREATE UNIQUE INDEX "regencies_id_province_id_key" ON "regencies"("id", "province_id");

-- CreateIndex
CREATE INDEX "districts_regency_id_idx" ON "districts"("regency_id");

-- CreateIndex
CREATE INDEX "districts_name_idx" ON "districts"("name");

-- CreateIndex
CREATE UNIQUE INDEX "districts_id_regency_id_key" ON "districts"("id", "regency_id");

-- CreateIndex
CREATE INDEX "villages_district_id_idx" ON "villages"("district_id");

-- CreateIndex
CREATE INDEX "villages_name_idx" ON "villages"("name");

-- CreateIndex
CREATE UNIQUE INDEX "villages_id_district_id_key" ON "villages"("id", "district_id");

-- CreateIndex
CREATE UNIQUE INDEX "damage_categories_code_key" ON "damage_categories"("code");

-- CreateIndex
CREATE INDEX "damage_categories_is_active_idx" ON "damage_categories"("is_active");

-- CreateIndex
CREATE UNIQUE INDEX "reports_public_code_key" ON "reports"("public_code");

-- CreateIndex
CREATE INDEX "reports_guest_id_idx" ON "reports"("guest_id");

-- CreateIndex
CREATE INDEX "reports_category_id_idx" ON "reports"("category_id");

-- CreateIndex
CREATE INDEX "reports_province_id_regency_id_idx" ON "reports"("province_id", "regency_id");

-- CreateIndex
CREATE INDEX "reports_district_id_idx" ON "reports"("district_id");

-- CreateIndex
CREATE INDEX "reports_village_id_idx" ON "reports"("village_id");

-- CreateIndex
CREATE INDEX "reports_duplicate_of_id_idx" ON "reports"("duplicate_of_id");

-- CreateIndex
CREATE INDEX "reports_publication_status_verification_status_handling_sta_idx" ON "reports"("publication_status", "verification_status", "handling_status");

-- CreateIndex
CREATE INDEX "reports_created_at_idx" ON "reports"("created_at");

-- CreateIndex
CREATE UNIQUE INDEX "report_images_storage_key_key" ON "report_images"("storage_key");

-- CreateIndex
CREATE INDEX "report_images_report_id_image_type_sequence_idx" ON "report_images"("report_id", "image_type", "sequence");

-- CreateIndex
CREATE INDEX "comments_report_id_idx" ON "comments"("report_id");

-- CreateIndex
CREATE INDEX "comments_status_idx" ON "comments"("status");

-- CreateIndex
CREATE INDEX "comments_created_at_idx" ON "comments"("created_at");

-- CreateIndex
CREATE INDEX "comments_report_id_status_created_at_idx" ON "comments"("report_id", "status", "created_at");

-- CreateIndex
CREATE INDEX "comments_guest_id_idx" ON "comments"("guest_id");

-- CreateIndex
CREATE INDEX "report_status_history_report_id_created_at_idx" ON "report_status_history"("report_id", "created_at");

-- CreateIndex
CREATE INDEX "report_status_history_admin_id_created_at_idx" ON "report_status_history"("admin_id", "created_at");

-- CreateIndex
CREATE INDEX "report_status_history_status_type_idx" ON "report_status_history"("status_type");

-- CreateIndex
CREATE INDEX "report_assignments_report_id_assigned_at_idx" ON "report_assignments"("report_id", "assigned_at");

-- CreateIndex
CREATE INDEX "report_assignments_admin_id_status_idx" ON "report_assignments"("admin_id", "status");

-- CreateIndex
CREATE INDEX "audit_logs_admin_id_idx" ON "audit_logs"("admin_id");

-- CreateIndex
CREATE INDEX "audit_logs_created_at_idx" ON "audit_logs"("created_at");

-- CreateIndex
CREATE INDEX "audit_logs_entity_type_entity_id_idx" ON "audit_logs"("entity_type", "entity_id");

-- CreateIndex
CREATE INDEX "audit_logs_entity_id_idx" ON "audit_logs"("entity_id");

-- AddForeignKey
ALTER TABLE "guest_sessions" ADD CONSTRAINT "guest_sessions_guest_id_fkey" FOREIGN KEY ("guest_id") REFERENCES "guests"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "admin_sessions" ADD CONSTRAINT "admin_sessions_admin_id_fkey" FOREIGN KEY ("admin_id") REFERENCES "admins"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "regencies" ADD CONSTRAINT "regencies_province_id_fkey" FOREIGN KEY ("province_id") REFERENCES "provinces"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "districts" ADD CONSTRAINT "districts_regency_id_fkey" FOREIGN KEY ("regency_id") REFERENCES "regencies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "villages" ADD CONSTRAINT "villages_district_id_fkey" FOREIGN KEY ("district_id") REFERENCES "districts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reports" ADD CONSTRAINT "reports_guest_id_fkey" FOREIGN KEY ("guest_id") REFERENCES "guests"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reports" ADD CONSTRAINT "reports_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "damage_categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reports" ADD CONSTRAINT "reports_province_id_fkey" FOREIGN KEY ("province_id") REFERENCES "provinces"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reports" ADD CONSTRAINT "reports_regency_id_fkey" FOREIGN KEY ("regency_id") REFERENCES "regencies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reports" ADD CONSTRAINT "reports_district_id_fkey" FOREIGN KEY ("district_id") REFERENCES "districts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reports" ADD CONSTRAINT "reports_village_id_fkey" FOREIGN KEY ("village_id") REFERENCES "villages"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reports" ADD CONSTRAINT "reports_duplicate_of_id_fkey" FOREIGN KEY ("duplicate_of_id") REFERENCES "reports"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "report_images" ADD CONSTRAINT "report_images_report_id_fkey" FOREIGN KEY ("report_id") REFERENCES "reports"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "comments" ADD CONSTRAINT "comments_report_id_fkey" FOREIGN KEY ("report_id") REFERENCES "reports"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "comments" ADD CONSTRAINT "comments_guest_id_fkey" FOREIGN KEY ("guest_id") REFERENCES "guests"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "report_status_history" ADD CONSTRAINT "report_status_history_report_id_fkey" FOREIGN KEY ("report_id") REFERENCES "reports"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "report_status_history" ADD CONSTRAINT "report_status_history_admin_id_fkey" FOREIGN KEY ("admin_id") REFERENCES "admins"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "report_assignments" ADD CONSTRAINT "report_assignments_report_id_fkey" FOREIGN KEY ("report_id") REFERENCES "reports"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "report_assignments" ADD CONSTRAINT "report_assignments_admin_id_fkey" FOREIGN KEY ("admin_id") REFERENCES "admins"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_admin_id_fkey" FOREIGN KEY ("admin_id") REFERENCES "admins"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- ============================================================================
-- Custom Integrity Constraints, Partial Indexes, and Validation Triggers
-- ============================================================================

-- 1. Geographic coordinate and accuracy bounds
ALTER TABLE "reports"
  ADD CONSTRAINT "chk_reports_latitude_range"
  CHECK ("latitude" IS NULL OR ("latitude" >= -90 AND "latitude" <= 90));

ALTER TABLE "reports"
  ADD CONSTRAINT "chk_reports_longitude_range"
  CHECK ("longitude" IS NULL OR ("longitude" >= -180 AND "longitude" <= 180));

ALTER TABLE "reports"
  ADD CONSTRAINT "chk_reports_accuracy_non_negative"
  CHECK ("accuracy_meters" IS NULL OR "accuracy_meters" >= 0);

-- 2. Report text and duplicate invariants
ALTER TABLE "reports"
  ADD CONSTRAINT "chk_reports_title_not_blank"
  CHECK (char_length(trim("title")) >= 1);

ALTER TABLE "reports"
  ADD CONSTRAINT "chk_reports_public_code_not_blank"
  CHECK (char_length(trim("public_code")) >= 1);

ALTER TABLE "reports"
  ADD CONSTRAINT "chk_reports_not_self_duplicate"
  CHECK ("duplicate_of_id" IS NULL OR "duplicate_of_id" <> "id");

ALTER TABLE "reports"
  ADD CONSTRAINT "chk_reports_duplicate_status_consistency"
  CHECK (
    ("verification_status" = 'DUPLICATE' AND "duplicate_of_id" IS NOT NULL)
    OR
    ("verification_status" <> 'DUPLICATE' AND "duplicate_of_id" IS NULL)
  );

-- 3. Village requires district at the database level
ALTER TABLE "reports"
  ADD CONSTRAINT "chk_reports_village_requires_district"
  CHECK ("village_id" IS NULL OR "district_id" IS NOT NULL);

-- 4. Report image constraints (object storage metadata only, positive sizes/dimensions)
ALTER TABLE "report_images"
  ADD CONSTRAINT "chk_report_images_storage_key_not_blank"
  CHECK (char_length(trim("storage_key")) >= 1);

ALTER TABLE "report_images"
  ADD CONSTRAINT "chk_report_images_size_bytes_positive"
  CHECK ("size_bytes" > 0);

ALTER TABLE "report_images"
  ADD CONSTRAINT "chk_report_images_dimensions_positive"
  CHECK (
    ("width" IS NULL OR "width" > 0)
    AND ("height" IS NULL OR "height" > 0)
  );

ALTER TABLE "report_images"
  ADD CONSTRAINT "chk_report_images_sequence_non_negative"
  CHECK ("sequence" >= 0);

-- 5. Comment length and display name checks
ALTER TABLE "comments"
  ADD CONSTRAINT "chk_comments_content_length"
  CHECK (char_length(trim("content")) >= 1 AND char_length("content") <= 2000);

ALTER TABLE "comments"
  ADD CONSTRAINT "chk_comments_display_name_not_blank"
  CHECK (char_length(trim("display_name")) >= 1);

-- 6. Session expiration checks
ALTER TABLE "guest_sessions"
  ADD CONSTRAINT "chk_guest_sessions_expires_after_created"
  CHECK ("expires_at" > "created_at");

ALTER TABLE "admin_sessions"
  ADD CONSTRAINT "chk_admin_sessions_expires_after_created"
  CHECK ("expires_at" > "created_at");

-- 7. Report status history enum-value consistency
ALTER TABLE "report_status_history"
  ADD CONSTRAINT "chk_report_status_history_status_values"
  CHECK (
    (
      "status_type" = 'VERIFICATION'
      AND "old_status" IN ('PENDING', 'VERIFIED', 'REJECTED', 'DUPLICATE')
      AND "new_status" IN ('PENDING', 'VERIFIED', 'REJECTED', 'DUPLICATE')
    )
    OR
    (
      "status_type" = 'HANDLING'
      AND "old_status" IN ('NOT_STARTED', 'UNDER_REVIEW', 'PROPOSED', 'BUDGET_PROPOSED', 'BUDGET_APPROVED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED')
      AND "new_status" IN ('NOT_STARTED', 'UNDER_REVIEW', 'PROPOSED', 'BUDGET_PROPOSED', 'BUDGET_APPROVED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED')
    )
  );

-- 8. Report assignment integrity and active-assignment uniqueness
ALTER TABLE "report_assignments"
  ADD CONSTRAINT "chk_report_assignments_completed_at"
  CHECK ("completed_at" IS NULL OR "completed_at" >= "assigned_at");

CREATE UNIQUE INDEX "uq_report_assignments_active_report_admin"
  ON "report_assignments" ("report_id", "admin_id")
  WHERE "status" IN ('ASSIGNED', 'IN_PROGRESS');

-- 9. Trigger: Enforce geographic hierarchy consistency on reports
CREATE OR REPLACE FUNCTION "enforce_report_geographic_hierarchy"()
RETURNS TRIGGER AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM "regencies"
    WHERE "id" = NEW."regency_id" AND "province_id" = NEW."province_id"
  ) THEN
    RAISE EXCEPTION 'Geographic hierarchy violation: regency_id (%) does not belong to province_id (%)',
      NEW."regency_id", NEW."province_id"
      USING ERRCODE = '23514';
  END IF;

  IF NEW."district_id" IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM "districts"
    WHERE "id" = NEW."district_id" AND "regency_id" = NEW."regency_id"
  ) THEN
    RAISE EXCEPTION 'Geographic hierarchy violation: district_id (%) does not belong to regency_id (%)',
      NEW."district_id", NEW."regency_id"
      USING ERRCODE = '23514';
  END IF;

  IF NEW."village_id" IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM "villages"
    WHERE "id" = NEW."village_id" AND "district_id" = NEW."district_id"
  ) THEN
    RAISE EXCEPTION 'Geographic hierarchy violation: village_id (%) does not belong to district_id (%)',
      NEW."village_id", NEW."district_id"
      USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "trg_reports_geographic_hierarchy"
  BEFORE INSERT OR UPDATE OF "province_id", "regency_id", "district_id", "village_id"
  ON "reports"
  FOR EACH ROW
  EXECUTE FUNCTION "enforce_report_geographic_hierarchy"();

-- 10. Trigger: Enforce duplicate reports reference an existing primary report (no chains)
CREATE OR REPLACE FUNCTION "enforce_report_duplicate_primary"()
RETURNS TRIGGER AS $$
DECLARE
  "target_duplicate_of_id" UUID;
  "target_verification_status" "VerificationStatus";
BEGIN
  IF NEW."duplicate_of_id" IS NOT NULL THEN
    SELECT "duplicate_of_id", "verification_status"
      INTO "target_duplicate_of_id", "target_verification_status"
      FROM "reports"
      WHERE "id" = NEW."duplicate_of_id";

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Duplicate reference violation: primary report (%) does not exist',
        NEW."duplicate_of_id"
        USING ERRCODE = '23503';
    END IF;

    IF "target_duplicate_of_id" IS NOT NULL OR "target_verification_status" = 'DUPLICATE' THEN
      RAISE EXCEPTION 'Duplicate reference violation: target report (%) is itself a duplicate and cannot be a primary report',
        NEW."duplicate_of_id"
        USING ERRCODE = '23514';
    END IF;

    IF TG_OP = 'UPDATE' AND EXISTS (
      SELECT 1 FROM "reports" WHERE "duplicate_of_id" = NEW."id"
    ) THEN
      RAISE EXCEPTION 'Duplicate reference violation: report (%) already has duplicate reports referencing it',
        NEW."id"
        USING ERRCODE = '23514';
    END IF;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "trg_reports_duplicate_primary"
  BEFORE INSERT OR UPDATE OF "duplicate_of_id", "verification_status"
  ON "reports"
  FOR EACH ROW
  EXECUTE FUNCTION "enforce_report_duplicate_primary"();
