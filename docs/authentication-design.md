# Authentication Design — Platform Jalan Rusak

This document describes the authentication and identity architecture implemented in **Milestone 2** for **Platform Jalan Rusak**. The platform intentionally separates **public guest identity** (anonymous citizen reporters and commenters) from **administrator authentication** (managed via **Better Auth**).

---

## 1. Dual Identity Architecture

| Aspect | Administrator Identity | Public Guest Identity |
| :--- | :--- | :--- |
| Framework | **Better Auth** (`1.7.30`) + `@better-auth/prisma-adapter` | Custom domain service (`features/guest/`) |
| Database Tables | `users`, `sessions`, `accounts`, `verifications`, `rate_limits`, `admins` | `guests`, `guest_sessions` |
| Registration | Disabled publicly; provisioned by `SUPER_ADMIN` or bootstrap CLI | Automatic per browser on first session resolution |
| Credential Type | Email + Password (Argon2id) | CSPRNG opaque token (SHA-256 hashed in DB) |
| Cookie Name | Better Auth session cookie (`better-auth.session_token` / `__Secure-...`) | `__Host-guest_session` |
| Session Lifetime | 12 hours (`updateAge`: 1 hour), DB-backed | 365 days, rotatable |

---

## 2. Better Auth & Prisma 7 Integration

- **Configuration file**: `lib/auth/auth.ts`
- **Route handler**: `app/api/auth/[...all]/route.ts` via `toNextJsHandler(auth)`
- **Database adapter**: `prismaAdapter(prisma, { provider: "postgresql", transaction: true })`
- **Shared Prisma Client**: Uses the single `prisma` instance exported from `lib/prisma.ts` configured with `@prisma/adapter-pg` (`PrismaPg`). No secondary Prisma Client is created.
- **UUID Primary Keys**: Configured with `advanced.database.generateId: "uuid"` so all Better Auth records use PostgreSQL `UUID` primary keys matching the rest of the schema.

### Better Auth Database Models

| Model | Table | Purpose |
| :--- | :--- | :--- |
| `User` | `users` | Authentication identity (`id`, `name`, `email`, `email_verified`, `image`, timestamps). |
| `Session` | `sessions` | Database-backed administrator sessions (`token`, `expires_at`, `ip_address`, `user_agent`, `user_id`). |
| `Account` | `accounts` | Credential records (`provider_id = 'credential'`, `account_id = user.id`, Argon2id `password`). |
| `Verification` | `verifications` | Verification/reset tokens managed by Better Auth. |
| `RateLimit` | `rate_limits` | Shared PostgreSQL-backed rate-limit counters (`key`, `count`, `last_request`). |

---

## 3. Admin and User Separation of Responsibility

Administrator authentication is decoupled from application domain authorization:

- **Better Auth `User` (`users`)**: Owns `name`, `email`, `emailVerified`, credentials (`accounts`), and sessions (`sessions`).
- **Domain `Admin` (`admins`)**: Owns `id` (UUID), unique `userId` (`admins.user_id -> users.id`, `ON DELETE RESTRICT`), `role` (`SUPER_ADMIN`, `VERIFIER`, `OPERATOR`), and `isActive`.
- All historical and operational domain foreign keys (`report_status_history`, `report_assignments`, `audit_logs`) continue to reference `admins.id`.
- Legacy duplicate authentication fields (`admins.email`, `admins.name`, `admins.password_hash`) and `admin_sessions` were retired after migrating existing administrator records into `users` and `accounts`.

---

## 4. Session, Password, and Cookie Policies

### Session Policy (`lib/auth/auth.ts`)

- **Database-backed sessions**: `session.cookieCache.enabled = false` so session revocation (logout, deactivation, expiry) takes effect immediately across all instances.
- **Expiration (`expiresIn`)**: `43200` seconds (12 hours).
- **Renewal (`updateAge`)**: `3600` seconds (1 hour).
- **Inactive account blocking**: `databaseHooks.session.create.before` checks `admins.is_active`; inactive admins cannot obtain a session and receive a generic `INVALID_EMAIL_OR_PASSWORD` error.
- **Runtime verification**: `getCurrentAdminFromHeaders()` (`lib/auth/admin-session.ts`) and `getCurrentAdmin()` (`lib/auth/current-admin.ts`) resolve the Better Auth session and verify `admins.is_active = true` from PostgreSQL on every request.

### Password Hashing Policy (`lib/password.ts`)

- **Algorithm**: Argon2id via Node.js `node:crypto` async `argon2` (`$argon2id$v=19$m=65536,t=3,p=1$...`).
- **Parameters**: 64 MiB memory (`65536` KiB), 3 passes (`t=3`), parallelism `1` (`p=1`), 16-byte random salt, 32-byte derived tag.
- **Length limits**: 12–128 characters (`ADMIN_PASSWORD_MIN_LENGTH = 12`, `ADMIN_PASSWORD_MAX_LENGTH = 128`).
- **Centralization**: Better Auth uses `hashPassword` and `verifyPassword` directly in `emailAndPassword.password`. No separate hashing scheme exists.

### Cookie Policy

- **Better Auth cookies**: `HttpOnly`, `SameSite=Lax`, `Path=/`, `Secure` in production (`NODE_ENV === "production"`), host-only (`crossSubDomainCookies.enabled = false`).
- **Guest cookie (`__Host-guest_session`)**: `HttpOnly`, `Secure`, `SameSite=Lax`, `Path=/`, no `Domain` attribute (conforming to RFC 6265bis `__Host-` prefix rules), `Max-Age = 31536000` (365 days).

---

## 5. Administrator Authentication Flow

1. **Login**: Submitted to Better Auth (`/api/auth/sign-in/email`) or `loginAdminAction` (`lib/auth/admin-actions.ts`) validated with Zod (`adminLoginSchema`).
2. **Email Normalization**: Emails are trimmed and lowercased consistently before lookup.
3. **Generic Errors**: Unknown emails, invalid passwords, and inactive accounts all return generic `401` (`Invalid email or password`) without revealing account existence or status.
4. **Logout**: `POST /api/auth/sign-out` or `logoutAdminAction` deletes the session row in PostgreSQL and clears the session cookie. Revoked cookies cannot be reused.
5. **Public Sign-Up Disabled**: `emailAndPassword.disableSignUp = true` rejects public registration with `400 EMAIL_PASSWORD_SIGN_UP_DISABLED`. No OAuth providers are enabled.

---

## 6. Administrator Provisioning

- **Runtime Provisioning (`lib/auth/admin-provisioning.ts`, `POST /api/admin/admins`)**:
  - Guarded by `admins.create` permission (`SUPER_ADMIN` only).
  - Validates `name`, `email`, `password` (12–128 chars), and `role` on the server with Zod.
  - Atomically creates `User`, credential `Account`, `Admin`, and `AuditLog` inside `prisma.$transaction`.
- **Deactivation (`POST /api/admin/admins/[id]/deactivate`)**:
  - Guarded by `admins.deactivate` (`SUPER_ADMIN` only; prevents self-deactivation).
  - Sets `admins.is_active = false`, deletes all `sessions` for that `userId`, and logs `ADMIN_DEACTIVATED`.
- **Bootstrap (`prisma/seed.ts`)**:
  - Uses `bootstrapSuperAdmin()` with `SEED_ADMIN_NAME`, `SEED_ADMIN_EMAIL`, and `SEED_ADMIN_PASSWORD`.
  - Idempotent: skips existing records without overwriting credentials, roles, or flags.

---

## 7. Guest Identity Architecture (`features/guest/`)

- **Independent of Better Auth**: Guests never create `users`, `accounts`, or Better Auth `sessions`.
- **Token Generation (`guest-token.ts`)**: `crypto.randomBytes(32).toString("base64url")` (256-bit CSPRNG).
- **Token Storage**: Only the SHA-256 hex digest (`hashGuestToken`) is stored in `guest_sessions.token_hash`. Raw tokens are never stored in PostgreSQL or logged.
- **Session Resolution (`guest.service.ts` / `guest-session.ts`)**:
  - `getCurrentGuest()` performs a read-only check suitable for Server Components.
  - `getOrCreateGuest()` (`GET /api/guest/session` or Server Actions) validates the `__Host-guest_session` cookie, rejects expired or revoked sessions, throttles `guests.last_seen_at` writes (15-minute interval), and transactionally creates a new `Guest` + `GuestSession` when missing/invalid.
  - Client-supplied `guestId` values in query strings or request bodies are ignored.
- **Token Rotation (`rotateGuestSession()` / `POST /api/guest/session/rotate`)**:
  - Atomically revokes the current `GuestSession` (`revoked_at = now` with conditional `WHERE revoked_at IS NULL` to prevent race conditions), inserts a new `GuestSession` with a fresh SHA-256 hash, preserves `Guest.id` and all linked reports/comments, and replaces the browser cookie.
