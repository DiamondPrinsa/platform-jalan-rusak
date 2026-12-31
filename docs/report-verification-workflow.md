# Report verification

| Current status | Action | Result | Permission |
| --- | --- | --- | --- |
| `PENDING` | Verify | `VERIFIED` | `reports.verify` |
| `PENDING` | Reject | `REJECTED` | `reports.reject` |
| `PENDING` | Mark duplicate | `DUPLICATE` | `reports.mark_duplicate` |

`SUPER_ADMIN` and `VERIFIER` hold all three permissions. The resulting states are terminal. Verification preserves the report and its publication status.

Rejection requires a trimmed reason of up to 2,000 characters, stored in `ReportStatusHistory.notes`. The existing duplicate rules require an existing primary report that is not itself a duplicate. A report cannot point to itself or become a duplicate while other reports reference it as their primary. A primary may have any non-duplicate verification status.

## API

`PATCH /api/admin/reports/{reportId}/verification` accepts one JSON object.

- Verify with `{ "action": "verify" }`.
- Reject with `{ "action": "reject", "reason": "Outside the service area." }`.
- Mark a duplicate with `{ "action": "mark_duplicate", "primaryReportId": "<report UUID>" }`.

Send the Better Auth session cookie and a same-origin `Origin` header. Success returns `200` with the report ID, resulting verification status, and primary report ID if present.

Invalid input or a missing primary returns `400`. Missing authentication returns `401`, a disallowed origin or role returns `403`, and a missing report returns `404`. A previously decided report, conflicting duplicate relationship, or concurrent conflict returns `409`. Bodies over 16 KiB return `413`.

## Persistence

A PostgreSQL serializable transaction commits the report update, append-only history, and audit entry together. Conflicting concurrent decisions require refreshing the report and reviewing the current state. Existing database constraints and the duplicate-primary trigger provide additional integrity checks. Audit metadata contains status changes and the primary report ID when applicable. Free-text reasons stay in internal history.
