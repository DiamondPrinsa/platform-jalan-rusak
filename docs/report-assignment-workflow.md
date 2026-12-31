# Report assignments

A report can have one active assignment. `ASSIGNED` and `IN_PROGRESS` are active. `COMPLETED` and `CANCELLED` are terminal and retained as history.

| Current status | Allowed next status |
| --- | --- |
| `ASSIGNED` | `IN_PROGRESS`, `CANCELLED` |
| `IN_PROGRESS` | `COMPLETED`, `CANCELLED` |
| `COMPLETED`, `CANCELLED` | Terminal |

`SUPER_ADMIN` can create assignments, reassign, and update the lifecycle. A new assignee must be an active `OPERATOR`. Operators can update their own active assignments. `VERIFIER` has no assignment permissions. Reassignment cancels the current assignment and creates an `ASSIGNED` row for a different operator. Completion sets `completedAt`. Cancellation time is available through the audit timestamp.

Assignments can be created before verification. Handling transitions still require a verified report.

## API

`PATCH /api/admin/reports/{reportId}/assignment` accepts these JSON actions.

- Assign with `{ "action": "assign", "operatorId": "<admin UUID>" }`.
- Reassign with `{ "action": "reassign", "assignmentId": "<active assignment UUID>", "operatorId": "<admin UUID>" }`.
- Update with `{ "action": "update_status", "assignmentId": "<assignment UUID>", "expectedStatus": "ASSIGNED", "status": "IN_PROGRESS" }`.

Send the Better Auth session cookie and a same-origin `Origin` header. UUIDs select resources. Actor identity and permissions come from the session and database. Success returns `200` with the assignment ID, report ID, assignee's admin ID, status, assignment timestamp, and completion timestamp.

Invalid input or assignee returns `400`, missing authentication returns `401`, denied access returns `403`, and an unrestricted caller's missing target returns `404`. Conflicting active assignments, stale preconditions, invalid lifecycle transitions, and concurrent conflicts return `409`. Bodies over 16 KiB return `413`.

## Persistence and migration

Assignment changes and audit entries share a serializable transaction. The reassignment audit references both the closed and replacement assignments. Reassignment requires the expected active assignment ID, and a lifecycle update requires the expected status. Review the refreshed state after a conflict before retrying.

Migration `20261231000000_one_active_assignment_per_report` replaces the partial unique index on `(report_id, admin_id)` with one on `report_id` for active assignments. It preserves assignments and migration history. Creating the index takes a write-blocking lock on the assignment table. PostgreSQL rolls back the migration if conflicting active rows exist.

Run this read-only check before deployment. Any reported conflicts require an operational decision before applying the migration.

```sql
SELECT report_id, count(*) AS active_assignments
FROM report_assignments
WHERE status IN ('ASSIGNED', 'IN_PROGRESS')
GROUP BY report_id
HAVING count(*) > 1;
```

Use a verified, isolated PostgreSQL database for integration tests. Apply migrations and seed damage categories there before running the suite, which creates and removes fixtures and clears the test database's rate-limit records.
