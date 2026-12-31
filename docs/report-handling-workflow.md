# Report handling

Handling applies to `VERIFIED` reports. Publication status is independent of handling and verification.

| Current status | Allowed next status |
| --- | --- |
| `NOT_STARTED` | `UNDER_REVIEW`, `CANCELLED` |
| `UNDER_REVIEW` | `PROPOSED`, `CANCELLED` |
| `PROPOSED` | `BUDGET_PROPOSED`, `IN_PROGRESS`, `CANCELLED` |
| `BUDGET_PROPOSED` | `BUDGET_APPROVED`, `IN_PROGRESS`, `CANCELLED` |
| `BUDGET_APPROVED` | `IN_PROGRESS`, `CANCELLED` |
| `IN_PROGRESS` | `COMPLETED`, `CANCELLED` |
| `COMPLETED` | `IN_PROGRESS` with a reason, Super Admin only |
| `CANCELLED` | Terminal |

`SUPER_ADMIN` can update any eligible report. `OPERATOR` needs an active `ASSIGNED` or `IN_PROGRESS` assignment for the report. `VERIFIER` has no handling permission. Budget stages can be bypassed when the repair does not require budget approval.

Cancellation and reopening require a nonblank reason, limited to 2,000 characters and recorded in status history. Completion requires an existing `ReportImage` attached to the same report, tagged `COMPLETION`, and recorded as JPEG, PNG, or WebP. The service checks the image record and the database enforces basic storage metadata constraints. Uploading completion images and checking object availability are separate operations.

## API

`PATCH /api/admin/reports/{reportId}/handling` requires the current status as a precondition and the desired next status.

- Start work with `{ "expectedStatus": "PROPOSED", "status": "IN_PROGRESS" }`.
- Complete with `{ "expectedStatus": "IN_PROGRESS", "status": "COMPLETED", "completionImageId": "<image UUID>" }`.
- Reopen with `{ "expectedStatus": "COMPLETED", "status": "IN_PROGRESS", "reason": "Damage returned." }`.

Use `reason` for cancellation. Send the Better Auth session cookie and a same-origin `Origin` header. Success returns `200` with the report ID and new handling status.

Invalid input or documentation returns `400`, missing authentication returns `401`, and denied access returns `403`. A missing report returns `404` to an unrestricted administrator. An ineligible report, stale precondition, invalid transition, or concurrent write returns `409`. Bodies over 16 KiB return `413`.

## Persistence

The resource authorization check, update, append-only history, and audit record share a serializable transaction. Review the current state after a conflict before retrying. The audit records previous and resulting statuses and the completion image ID when applicable. Reopening has its own audit action.

Assignment and report statuses are independent. An operator should finish report handling before completing or cancelling the assignment if they still need access to the report.
