# Development Setup — Platform Jalan Rusak

This guide covers local database tooling and Prisma ORM 7 workflows for `platform-jalan-rusak`.

---

## 1. Prerequisites

- **Node.js**: v24.x (verified on `v24.22.0`, provides native TypeScript type-stripping and `node:crypto` Argon2id).
- **pnpm**: `12.29.0` (configured via `packageManager` in `package.json`).
- **PostgreSQL**: PostgreSQL 16+ (verified on PostgreSQL 18.4).
- **Environment file**: `.env` at the repository root containing `DATABASE_URL` (plus optional `SEED_ADMIN_*` variables when seeding an initial `SUPER_ADMIN`).

Install project dependencies if needed:

```powershell
pnpm install
```

---

## 2. Prisma 7 Configuration Overview

This project uses **Prisma ORM 7** (`7.10.1`) with the following repository layout:

- `prisma7.config.ts`: Active Prisma 7 configuration file (`schema`, `migrations.path`, `migrations.seed`, and `datasource.url` loaded via `dotenv/config`).
- `prisma/schema.prisma`: Uses `generator client` with `provider = "prisma-client"` and `output = "../generated/prisma"`.
- `lib/prisma.ts`: Initializes `PrismaClient` using `@prisma/adapter-pg` (`PrismaPg`) and exports a Next.js-safe singleton.
- `prisma/ts-loader.mjs`: Lightweight Node.js `registerHooks` loader enabling `node` to run TypeScript CLI scripts (`prisma/seed.ts`, `prisma/import-regions.ts`) without extra runtime packages.

> [!NOTE]
> Because `prisma7.config.ts` is automatically detected by Prisma 7.10.1 in this repository, standard `pnpm exec prisma ...` commands work without `--config`.

---

## 3. Common Commands

### Validate Schema

```powershell
pnpm exec prisma validate
```

### Generate Prisma Client

Outputs the generated client into `generated/prisma/` (gitignored):

```powershell
pnpm exec prisma generate
```

### Create and Apply Migrations (Development)

Create a migration without applying (recommended when adding custom SQL constraints):

```powershell
pnpm exec prisma migrate dev --name <migration_name> --create-only
```

Apply pending migrations:

```powershell
pnpm exec prisma migrate deploy
# or in interactive development:
pnpm exec prisma migrate dev
```

### Check Migration Status & Schema Drift

```powershell
pnpm exec prisma migrate status
pnpm exec prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --exit-code
```

### Seed the Database

```powershell
pnpm exec prisma db seed
```

### Import Official Administrative Regions

```powershell
node --import ./prisma/ts-loader.mjs prisma/import-regions.ts --dir <path-to-csv-dir>
```

---

## 4. TypeScript & Lint Checks

Run TypeScript type checking across the project (including `lib/` and `prisma/`):

```powershell
pnpm exec tsc --noEmit
```

Run Next.js build / ESLint:

```powershell
pnpm lint
```

> [!NOTE]
> At the time of Milestone 1, `package.json` specifies `typescript@^7.0.2` alongside `eslint-config-next@16.5.1` (`typescript-eslint@8.75.0`), so `pnpm lint` exits with `typescript-eslint does not support TS 7.0` until `typescript-eslint` supports TypeScript 7.0. Type checking via `pnpm exec tsc --noEmit` works directly.

## 5. Public reporting (M3)

Public report browsing works from the existing PostgreSQL database. To submit a report with photos, configure the S3-compatible `S3_*` variables in `.env`; the bucket must be private and support SigV4 path-style requests. See [image storage](image-storage.md) for details. The camera and report photo limit defaults to four photos and 8 MiB each and can be adjusted with `NEXT_PUBLIC_REPORT_MAX_IMAGES` and `NEXT_PUBLIC_REPORT_MAX_IMAGE_BYTES` (set identical values for the server and browser build). The development map uses OpenStreetMap tiles by default. Configure `NEXT_PUBLIC_MAP_TILE_URL` to a `{z}/{x}/{y}` tile template for another provider.

## 6. Public comments (M4)

Comment throttling uses the existing PostgreSQL-backed `rate_limits` table. Optional tuning variables are `COMMENT_RATE_WINDOW_SECONDS` (600), `COMMENT_RATE_GUEST_MAX` (5), `COMMENT_RATE_REPORT_MAX` (3), `COMMENT_RATE_SOURCE_MAX` (20), and `COMMENT_DUPLICATE_WINDOW_SECONDS` (600). Configure the trusted proxy variables above if source IP throttling is required in production. Source IP rate keys use HMAC with the existing `BETTER_AUTH_SECRET`; no additional secret or service is required. See [abuse prevention](abuse-prevention.md) for operational and privacy details.
