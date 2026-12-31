BEGIN;

-- Building the index fails atomically if any report has conflicting active assignments.
CREATE UNIQUE INDEX "uq_report_assignments_active_report"
  ON "report_assignments" ("report_id")
  WHERE "status" IN ('ASSIGNED', 'IN_PROGRESS');

DROP INDEX "uq_report_assignments_active_report_admin";

COMMIT;
