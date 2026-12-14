# Authorization Design — Platform Jalan Rusak

This document describes the server-side Role-Based Access Control (RBAC) and resource-level authorization architecture implemented in `lib/authorization/`.

---

## 1. Administrator Roles

| Role | Scope | Summary |
| :--- | :--- | :--- |
| `SUPER_ADMIN` | Full System | Manages administrators, report assignments, comment moderation, verification, handling, and audit logs. |
| `VERIFIER` | Verification Workflow | Reviews citizen reports, marks reports as verified, rejected, or duplicate with verification notes. |
| `OPERATOR` | Field Handling Workflow | Updates handling status and uploads progress/completion photographs **only** for reports actively assigned to them. |

Public guests have no administrative role or permissions and cannot access any `/admin/*` or `/api/admin/*` endpoints.

---

## 2. Permission Matrix

Permissions are explicitly defined in `lib/authorization/authorization.types.ts` and mapped in `lib/authorization/permissions.ts`:

| Permission | `SUPER_ADMIN` | `VERIFIER` | `OPERATOR` | Description |
| :--- | :---: | :---: | :---: | :--- |
| `reports.read` | Yes | Yes | Yes | View administrative report lists and details. |
| `reports.verify` | Yes | Yes | No | Mark a report as `VERIFIED`. |
| `reports.reject` | Yes | Yes | No | Mark a report as `REJECTED`. |
| `reports.mark_duplicate` | Yes | Yes | No | Mark a report as `DUPLICATE` with canonical reference. |
| `reports.update_handling` | Yes | No | Yes* | Update report handling status (*assignment-restricted for `OPERATOR`). |
| `reports.upload_progress_image` | Yes | No | Yes* | Upload `PROGRESS` / `COMPLETION` photos (*assignment-restricted for `OPERATOR`). |
| `reports.assign` | Yes | No | No | Assign or reassign operators to reports. |
| `comments.moderate` | Yes | No | No | Approve, reject, or hide public comments. |
| `admins.read` | Yes | No | No | View administrator accounts. |
| `admins.create` | Yes | No | No | Provision new administrator accounts. |
| `admins.update` | Yes | No | No | Update administrator metadata/roles. |
| `admins.deactivate` | Yes | No | No | Deactivate administrator accounts and revoke sessions. |
| `audit_logs.read` | Yes | No | No | View immutable system audit logs. |

---

## 3. Resource-Level Authorization (Operator Assignment Policy)

Role permissions alone are insufficient for handling operations. `canAdminHandleReport(admin, reportId)` and `requireReportHandlingAccess()` (`lib/authorization/authorization.ts`, `lib/authorization/guards.ts`) enforce database-backed assignment ownership:

1. Verify `admin` is authenticated, active (`admins.is_active = true` re-checked in PostgreSQL), and holds `reports.update_handling`.
2. If `role === "SUPER_ADMIN"`, grant access.
3. If `role === "OPERATOR"`, query `report_assignments` for a row matching:
   - `report_id = reportId`
   - `admin_id = admin.id` (from server-side session context, never client input)
   - `status IN ('ASSIGNED', 'IN_PROGRESS')`
4. Reject unassigned reports, reports assigned to other operators, and `COMPLETED` or `CANCELLED` assignments with `ForbiddenAdminError` (`403`).

---

## 4. Server-Side Enforcement Boundaries

Authorization is enforced on the server at every entry point — client UI state, request headers, and request bodies are never trusted for role or ownership claims:

### A. Early Optimistic Routing (`proxy.ts`)

- Uses Next.js 16 `proxy.ts` matching `/admin/:path*` (excluding `/admin/login`).
- Checks for the presence of the Better Auth session cookie via `getSessionCookie(request)` and redirects unauthenticated page navigation to `/admin/login`.
- Treated strictly as a UX optimization, never as the sole security boundary.

### B. Server Components (`lib/authorization/guards.ts`)

- `requireAdminPage()` verifies the active DB session and redirects unauthenticated users to `/admin/login`.
- `requireAdminPagePermission(permission)` and `requireAdminPageRole(roles)` trigger Next.js `forbidden()` (`app/admin/forbidden.tsx`, HTTP `403`) when an authenticated admin lacks the required permission.
- Protected admin pages wrap async auth checks inside `<Suspense>` to comply with Next.js 16 `cacheComponents`.

### C. Protected Admin Routes

| Route | Required Guard |
| :--- | :--- |
| `/admin/dashboard` | Active authenticated admin (`requireAdminPage`) |
| `/admin/reports` | `reports.read` |
| `/admin/verification` | `reports.verify` |
| `/admin/handling` | `reports.update_handling` |
| `/admin/assignments` | `reports.assign` |
| `/admin/comments` | `comments.moderate` |
| `/admin/admins` | `admins.read` |
| `/admin/audit-logs` | `audit_logs.read` |

### D. Route Handlers & Server Actions

- Route Handlers use `withAdminRouteGuard(handler, { permission?, roles? })` (`lib/authorization/guards.ts`), returning `401` JSON if unauthenticated/inactive and `403` JSON if unauthorized.
- Server Actions invoke `requirePermission()` / `requireRole()` / `requireReportHandlingAccess()` directly inside the action body.
