# Authentication & Authorization Setup — Platform Jalan Rusak

This guide covers environment configuration, database migrations, initial administrator bootstrapping, and production deployment requirements for **Milestone 2**.

---

## 1. Environment Variables

Configure these variables in `.env` (never commit `.env` or actual secrets to version control):

| Variable | Required | Description |
| :--- | :--- | :--- |
| `DATABASE_URL` | Yes | PostgreSQL connection string used by Prisma 7 (`prisma7.config.ts`) and `@prisma/adapter-pg`. |
| `BETTER_AUTH_SECRET` | Yes (prod) | High-entropy secret (at least 32 random bytes, e.g. `openssl rand -base64 32`) used by Better Auth for cookie signing/encryption. |
| `BETTER_AUTH_URL` | Yes (prod) | Canonical base URL of the application (e.g. `https://jalanrusak.example.go.id` or `http://localhost:3000` in dev). |
| `TRUSTED_ORIGINS` | Optional | Comma-separated list of additional trusted origins allowed for Better Auth CSRF/origin validation. |
| `TRUSTED_PROXY_IPS` | Prod behind proxy | Comma-separated IP addresses or CIDRs of trusted reverse proxies (e.g. `10.0.0.10,10.0.1.0/24`). |
| `TRUSTED_IP_HEADER` | Optional | Explicit single-value proxy header set and stripped by your edge/proxy (e.g. `cf-connecting-ip` or `x-real-ip`). |
| `SEED_ADMIN_NAME` | Bootstrap only | Display name of the initial `SUPER_ADMIN`. |
| `SEED_ADMIN_EMAIL` | Bootstrap only | Email address of the initial `SUPER_ADMIN`. |
| `SEED_ADMIN_PASSWORD` | Bootstrap only | Initial password (minimum 12 characters, hashed with Argon2id on insert). |

---

## 2. Database Migration Commands

Milestone 2 introduces two migrations on top of Milestone 1:

1. `20261214114500_add_better_auth_identity`: Adds `users`, `sessions`, `accounts`, `verifications`, `rate_limits`, adds `admins.user_id`, and safely backfills existing `admins` rows (preserving `admins.id`, `role`, `is_active`, and compatible Argon2id password hashes).
2. `20261214114600_remove_legacy_admin_auth_fields`: Verifies `admins.user_id` backfill and empty `admin_sessions`, then removes obsolete `admins.email`, `admins.name`, `admins.password_hash`, and `admin_sessions`.

Run migrations and regenerate Prisma Client:

```powershell
pnpm exec prisma migrate deploy
pnpm exec prisma generate
pnpm exec prisma migrate status
```

---

## 3. Initial SUPER_ADMIN Provisioning

Public administrator registration is disabled. To bootstrap the first `SUPER_ADMIN`:

1. Set `SEED_ADMIN_NAME`, `SEED_ADMIN_EMAIL`, and `SEED_ADMIN_PASSWORD` (minimum 12 characters) in `.env` or the deployment environment.
2. Run the idempotent seed script:

```powershell
pnpm exec prisma db seed
```

Repeated runs skip existing administrators without overwriting passwords, names, roles, or active flags. Once bootstrapped, additional `VERIFIER`, `OPERATOR`, or `SUPER_ADMIN` accounts should be provisioned by an authenticated `SUPER_ADMIN` via `POST /api/admin/admins` (or `provisionAdminBySuperAdmin`).

---

## 4. Development Login & Verification

1. Start the development server:

```powershell
pnpm dev
```

2. Open `http://localhost:3000/admin/login` and sign in using the bootstrapped `SUPER_ADMIN` email and password.
3. Run automated authentication, guest identity, and RBAC tests:

```powershell
pnpm test
```

4. Run TypeScript type checking and production build verification:

```powershell
pnpm exec tsc --noEmit
pnpm build
```

---

## 5. Production Security & Reverse Proxy Requirements

### HTTPS & Cookie Security

- Always terminate TLS (HTTPS) in front of the application in production (`NODE_ENV=production`).
- Both Better Auth session cookies and `__Host-guest_session` require HTTPS in production (`Secure`, `HttpOnly`, `SameSite=Lax`, `Path=/`, host-only).

### Trusted Origins

- Set `BETTER_AUTH_URL` to the exact public HTTPS origin (`https://your-domain`).
- Better Auth enforces CSRF origin validation (`Origin` / `Referer` + Fetch Metadata) on authentication endpoints. Only add extra origins to `TRUSTED_ORIGINS` if explicitly needed.

### Reverse Proxy & Rate Limiting

- **Never trust arbitrary `X-Forwarded-For` headers**: By default (`TRUSTED_PROXY_IPS` and `TRUSTED_IP_HEADER` unset), `lib/security/client-ip.ts` and Better Auth do not trust client-supplied `X-Forwarded-For` headers.
- When running behind a reverse proxy (Nginx, Caddy, ALB, Cloudflare), configure `TRUSTED_PROXY_IPS` with the exact proxy IPs/CIDRs (and/or `TRUSTED_IP_HEADER` if the edge strips and overwrites a dedicated header like `cf-connecting-ip`), and ensure the edge strips spoofed client forwarding headers.
- **Distributed Rate Limiting**: Both Better Auth (`rateLimit.storage = "database"`) and guest session creation/rotation (`lib/security/rate-limit.ts`) persist counters atomically in PostgreSQL (`rate_limits`), supporting multi-instance horizontal deployments without relying on per-process in-memory maps.
