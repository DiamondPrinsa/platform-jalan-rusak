-- Safety checks before removing obsolete authentication columns and table
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM "admins" WHERE "user_id" IS NULL) THEN
        RAISE EXCEPTION 'Cannot drop legacy admin auth columns: unlinked admin rows exist.';
    END IF;

    IF EXISTS (SELECT 1 FROM "admin_sessions") THEN
        RAISE EXCEPTION 'Cannot drop admin_sessions: legacy session rows still exist.';
    END IF;
END $$;

-- DropForeignKey
ALTER TABLE "admin_sessions" DROP CONSTRAINT "admin_sessions_admin_id_fkey";

-- DropIndex
DROP INDEX "admins_email_key";

-- AlterTable
ALTER TABLE "admins" DROP COLUMN "email",
DROP COLUMN "name",
DROP COLUMN "password_hash";

-- DropTable
DROP TABLE "admin_sessions";
