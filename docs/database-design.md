# Database Design — Platform Jalan Rusak

This document describes the PostgreSQL database architecture for **Platform Jalan Rusak**, a national-scale crowdsourced road damage reporting platform managed with **Prisma ORM 7** (`prisma/schema.prisma`) and SQL migrations (`prisma/migrations/`).

---

## 1. Domain Overview

The database is organized into nine cohesive domains:

1. **Identity and Access (`guests`, `guest_sessions`, `users`, `sessions`, `accounts`, `verifications`, `rate_limits`, `admins`)**: Anonymous browser-based guest tracking via SHA-256 hashed HTTP-only cookie sessions, plus Better Auth administrator authentication linked 1:1 to domain `Admin` accounts (`SUPER_ADMIN`, `VERIFIER`, `OPERATOR`).
2. **Geographic Master Data (`provinces`, `regencies`, `districts`, `villages`)**: Four-level Indonesian administrative hierarchy keyed by official Kemendagri/BPS region codes.
3. **Damage Categories (`damage_categories`)**: Managed taxonomy of road damage types.
4. **Reporting (`reports`)**: Core citizen road damage reports with location metadata, region links, duplicate pointer, and decoupled verification/handling/publication states.
5. **Report Images (`report_images`)**: Object storage metadata references for `INITIAL`, `PROGRESS`, and `COMPLETION` photographs (binary data is never stored in PostgreSQL).
6. **Comments (`comments`)**: Moderated public comments linked to a report and guest identity with a snapshot `display_name`.
7. **Report Status History (`report_status_history`)**: Append-only audit trail of administrator changes to verification or handling statuses.
8. **Report Assignment (`report_assignments`)**: Operator assignment lifecycle supporting reassignment and historical preservation while preventing duplicate active assignments.
9. **Audit Log (`audit_logs`)**: System-wide administrator activity log with JSONB metadata.

---

## 2. Table Descriptions

| Table | Prisma Model | Primary Key | Purpose |
| :--- | :--- | :--- | :--- |
| `guests` | `Guest` | `id` (UUID) | Anonymous reporter/commenter identity tied to browser sessions. |
| `guest_sessions` | `GuestSession` | `id` (UUID) | Hashed guest session tokens with expiration and revocation timestamps. |
| `users` | `User` | `id` (UUID) | Better Auth administrator authentication identity (`name`, `email`, `email_verified`). |
| `sessions` | `Session` | `id` (UUID) | Better Auth database-backed administrator sessions. |
| `accounts` | `Account` | `id` (UUID) | Better Auth credential accounts storing Argon2id password hashes. |
| `verifications` | `Verification` | `id` (UUID) | Better Auth verification and token records. |
| `rate_limits` | `RateLimit` | `id` (UUID) | Shared PostgreSQL-backed rate-limiting counters for auth and guest sessions. |
| `admins` | `Admin` | `id` (UUID) | Domain administrator profile linked 1:1 to `users.id` with RBAC `role` and `is_active`. |
| `provinces` | `Province` | `id` (VarChar(16)) | Official Indonesian province code and name. |
| `regencies` | `Regency` | `id` (VarChar(16)) | Official regency/city (kabupaten/kota) code, parent `province_id`, and name. |
| `districts` | `District` | `id` (VarChar(16)) | Official district (kecamatan) code, parent `regency_id`, and name. |
| `villages` | `Village` | `id` (VarChar(16)) | Official village (kelurahan/desa) code, parent `district_id`, and name. |
| `damage_categories` | `DamageCategory` | `id` (UUID) | Road damage classifications (`code`, `name`, `description`, `is_active`). |
| `reports` | `Report` | `id` (UUID) | Publicly submitted road damage reports and workflow state. |
| `report_images` | `ReportImage` | `id` (UUID) | Object storage keys and dimensions/size metadata for report photos. |
| `comments` | `Comment` | `id` (UUID) | Guest comments on reports (up to 2,000 characters) with moderation status. |
| `report_status_history` | `ReportStatusHistory` | `id` (UUID) | Historical record of verification and handling status transitions by admins. |
| `report_assignments` | `ReportAssignment` | `id` (UUID) | Tracks operator assignments and completion/cancellation per report. |
| `audit_logs` | `AuditLog` | `id` (UUID) | Immutable record of administrative actions across entities. |

---

## 3. Entity Relationships

```
Guest ──< GuestSession
  ├──< Report >── DamageCategory
  │      ├──< ReportImage
  │      ├──< Comment >── Guest
  │      ├──< ReportStatusHistory >── Admin
  │      ├──< ReportAssignment >── Admin
  │      └──< Report (self-reference: duplicate_of_id -> primary report)
  └──< Comment

Province ──< Regency ──< District ──< Village
   └───────────┴────────────┴────────────┴──< Report

User ──< Session
  ├──< Account
  └─── Admin (1:1 via user_id)
         ├──< ReportStatusHistory
         ├──< ReportAssignment
         └──< AuditLog
```

Key referential delete behaviors:
- `guest_sessions` and `admin_sessions` cascade on parent deletion (`ON DELETE CASCADE`).
- `report_images` and `comments` cascade when a `report` is deleted (`ON DELETE CASCADE`), while `comments.guest_id` restricts guest deletion (`ON DELETE RESTRICT`).
- `reports`, `report_status_history`, `report_assignments`, `audit_logs`, and geographic hierarchy FKs use `ON DELETE RESTRICT` to prevent accidental loss of historical or master data.

---

## 4. Enum Descriptions

- **`AdminRole`**:
  - `SUPER_ADMIN`: Full system access, manages admins, config, all reports, and audit logs.
  - `VERIFIER`: Reviews, verifies, rejects, and marks duplicate reports with notes.
  - `OPERATOR`: Manages assigned reports, updates handling progress, uploads progress/completion photos.
- **`VerificationStatus`** (independent of handling status):
  - `PENDING`: Newly submitted, awaiting verifier review.
  - `VERIFIED`: Confirmed valid by a verifier.
  - `REJECTED`: Invalid/spam/out-of-scope report rejected by a verifier.
  - `DUPLICATE`: Confirmed duplicate of an existing primary report (`duplicate_of_id` required).
- **`HandlingStatus`** (independent of verification status):
  - `NOT_STARTED`, `UNDER_REVIEW`, `PROPOSED`, `BUDGET_PROPOSED`, `BUDGET_APPROVED`, `IN_PROGRESS`, `COMPLETED`, `CANCELLED`.
- **`PublicationStatus`**:
  - `PUBLISHED`: Default on submission; visible publicly.
  - `HIDDEN`: Temporarily hidden from public listing.
  - `REMOVED`: Removed from public view.
- **`LocationSource`**:
  - `GPS`, `MAP`, `MANUAL`, `GPS_AND_MAP`.
- **`ImageType`**:
  - `INITIAL` (citizen submission), `PROGRESS` (operator work-in-progress), `COMPLETION` (finished repair).
- **`CommentStatus`**:
  - `PENDING`, `APPROVED`, `REJECTED`, `HIDDEN`.
- **`StatusType`**:
  - `VERIFICATION`, `HANDLING`.
- **`AssignmentStatus`**:
  - `ASSIGNED`, `IN_PROGRESS`, `COMPLETED`, `CANCELLED`.

---

## 5. Important Indexes

- **Sessions & Identity**: Unique indexes on `guest_sessions(token_hash)`, `admin_sessions(token_hash)`, and `admins(email)`; B-tree indexes on `guest_sessions(guest_id)`, `guest_sessions(expires_at)`, `admin_sessions(admin_id)`, `admin_sessions(expires_at)`, and `admins(role, is_active)`.
- **Geographic Master Data**: Indexes on `regencies(province_id)`, `districts(regency_id)`, `villages(district_id)`, and `name` columns for prefix/search queries, plus composite unique keys `(id, province_id)`, `(id, regency_id)`, `(id, district_id)`.
- **Reports**: Unique `reports(public_code)`; indexes on `guest_id`, `category_id`, `(province_id, regency_id)`, `district_id`, `village_id`, `duplicate_of_id`, `(publication_status, verification_status, handling_status)`, and `created_at`.
- **Report Images**: Unique `report_images(storage_key)`; composite index `(report_id, image_type, sequence)`.
- **Comments**: Individual indexes on `report_id`, `status`, `created_at`, `guest_id`, plus composite `(report_id, status, created_at)`.
- **Status History & Assignments**: `(report_id, created_at)` and `(admin_id, created_at)` on `report_status_history`; `(report_id, assigned_at)` and `(admin_id, status)` on `report_assignments`, plus partial unique index `uq_report_assignments_active_report`.
- **Audit Logs**: Indexes on `admin_id`, `created_at`, `entity_id`, and `(entity_type, entity_id)`.

---

## 6. Database Constraints

Custom SQL constraints in `prisma/migrations/20261211082526_init_database_foundation/migration.sql` enforce invariants at the PostgreSQL layer:

- **Coordinates & Accuracy**:
  - `chk_reports_latitude_range`: `latitude IS NULL OR (latitude >= -90 AND latitude <= 90)`
  - `chk_reports_longitude_range`: `longitude IS NULL OR (longitude >= -180 AND longitude <= 180)`
  - `chk_reports_accuracy_non_negative`: `accuracy_meters IS NULL OR accuracy_meters >= 0`
- **Duplicate Invariants**:
  - `chk_reports_not_self_duplicate`: `duplicate_of_id IS NULL OR duplicate_of_id <> id`
  - `chk_reports_duplicate_status_consistency`: `verification_status = 'DUPLICATE'` iff `duplicate_of_id IS NOT NULL`
  - Trigger `trg_reports_duplicate_primary`: rejects pointing `duplicate_of_id` to a report that is itself a duplicate, and rejects marking a report as duplicate if other reports already reference it as their primary report.
- **Geographic Hierarchy**:
  - `chk_reports_village_requires_district`: `village_id IS NULL OR district_id IS NOT NULL`
  - Trigger `trg_reports_geographic_hierarchy`: verifies `regency_id` belongs to `province_id`, optional `district_id` belongs to `regency_id`, and optional `village_id` belongs to `district_id`.
- **Active Assignment Uniqueness**:
  - Migration `20261231000000_one_active_assignment_per_report` enforces a single active assignment per report with a partial unique index on `report_assignments(report_id) WHERE status IN ('ASSIGNED', 'IN_PROGRESS')`.
  - `chk_report_assignments_completed_at`: `completed_at IS NULL OR completed_at >= assigned_at`.
- **Comments, Images, Sessions, and Status History**:
  - `chk_comments_content_length`: `char_length(trim(content)) >= 1 AND char_length(content) <= 2000`
  - `chk_comments_display_name_not_blank`: non-blank `display_name`
  - `chk_report_images_size_bytes_positive`, `chk_report_images_dimensions_positive`, `chk_report_images_sequence_non_negative`, `chk_report_images_storage_key_not_blank`
  - `chk_guest_sessions_expires_after_created`, `chk_admin_sessions_expires_after_created`
  - `chk_report_status_history_status_values`: restricts `old_status` and `new_status` to valid `VerificationStatus` or `HandlingStatus` enum names matching `status_type`.

---

## 7. Guest Identity Design

- Every browser receives an automatically generated `Guest` record paired with an HTTP-only cookie containing a cryptographically random session token.
- PostgreSQL never stores the raw session token; `guest_sessions.token_hash` stores only its cryptographic hash (with a `UNIQUE` constraint).
- A single `Guest` can hold multiple `GuestSession` rows (for rotation/revocation) and author multiple `Report` and `Comment` records.
- Commenters enter a display name per comment (`comments.display_name`), stored as an immutable snapshot on the comment row rather than on `guests`.

---

## 8. Duplicate Report Design

- Duplicate detection is determined manually by `VERIFIER` (or `SUPER_ADMIN`) administrators.
- `reports.duplicate_of_id` is a nullable self-referencing foreign key pointing to the canonical primary report.
- Database constraints and `trg_reports_duplicate_primary` guarantee:
  - A report can never reference itself.
  - `duplicate_of_id` is populated if and only if `verification_status = 'DUPLICATE'`.
  - Multi-hop duplicate chains (`C -> B -> A`) are forbidden; duplicates always point directly to an existing primary report.

---

## 9. Status History Design

- `verification_status` and `handling_status` are independent columns on `reports` so operational progress tracking never conflates with verifier decisions.
- Every administrator transition is recorded as an append-only row in `report_status_history` referencing `report_id`, `admin_id`, `status_type` (`VERIFICATION` or `HANDLING`), `old_status`, `new_status`, optional `notes`, and `created_at`.
- Historical rows are protected from parent deletion via `ON DELETE RESTRICT` and must never be edited or deleted in application workflows.

---

## 10. Geographic Hierarchy Design

- Indonesian administrative divisions follow a strict 4-tier tree: `provinces` → `regencies` → `districts` → `villages`.
- Primary keys (`id`) store official Kemendagri/BPS string codes (`VARCHAR(16)`), avoiding surrogate keys and ensuring deterministic, idempotent imports.
- Reports always require `province_id` and `regency_id`, while `district_id` and `village_id` are optional (with `village_id` requiring `district_id`).
- Trigger `trg_reports_geographic_hierarchy` enforces parent-child consistency on every insert and region update.
