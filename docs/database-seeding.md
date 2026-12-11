# Database Seeding & Geographic Data Import

This document covers seeding initial application data and importing official Indonesian administrative region master data.

---

## 1. Seed Prerequisites

Before running the seed script:

1. PostgreSQL must be running and reachable via `DATABASE_URL` in `.env`.
2. Prisma Client must be generated (`pnpm exec prisma generate`).
3. All migrations must be applied (`pnpm exec prisma migrate deploy` or `pnpm exec prisma migrate dev`).

---

## 2. Environment Variables

| Variable | Required | Description |
| :--- | :--- | :--- |
| `DATABASE_URL` | Yes | PostgreSQL connection string used by Prisma 7 (`prisma7.config.ts`) and `@prisma/adapter-pg`. |
| `SEED_ADMIN_NAME` | Optional (all 3 required for admin seed) | Display name for the initial `SUPER_ADMIN` account. |
| `SEED_ADMIN_EMAIL` | Optional (all 3 required for admin seed) | Email address (normalized to lowercase) for the initial `SUPER_ADMIN` account. |
| `SEED_ADMIN_PASSWORD` | Optional (all 3 required for admin seed) | Plaintext password hashed with Argon2id before storing in `admins.password_hash`. Never committed or logged. |
| `REGIONS_DATA_DIR` | Optional | Directory path for CSV files used by `prisma/import-regions.ts` (defaults to `prisma/data/regions`). |

> [!IMPORTANT]
> If any of `SEED_ADMIN_NAME`, `SEED_ADMIN_EMAIL`, or `SEED_ADMIN_PASSWORD` is omitted or blank, `prisma/seed.ts` still seeds damage categories and safely skips creating the `SUPER_ADMIN` account.

---

## 3. Running the Seed Script

The seed command is configured in `prisma7.config.ts` (`migrations.seed`) and runs `prisma/seed.ts` via Node.js with `prisma/ts-loader.mjs`:

```powershell
pnpm exec prisma db seed
```

### What `prisma/seed.ts` Seeds

1. **Damage Categories (`damage_categories`)**:
   - `POTHOLE` — `Jalan berlubang`
   - `CRACK` — `Jalan retak`
   - `FLOODING` — `Jalan tergenang`
   - `UNEVEN` — `Permukaan jalan tidak rata`
   - `DAMAGED_ASPHALT` — `Aspal mengelupas`
   - `COLLAPSED` — `Jalan ambles`
   - `OTHER` — `Kerusakan lainnya`

2. **Initial `SUPER_ADMIN` (`admins`)** (when `SEED_ADMIN_*` variables are set):
   - Hashes `SEED_ADMIN_PASSWORD` using Node.js built-in Argon2id (`lib/password.ts`, PHC format `$argon2id$v=19$m=65536,t=3,p=1$...`).
   - Inserts the admin with `role = 'SUPER_ADMIN'` and `isActive = true`.

---

## 4. Importing Official Indonesian Geographic Data

The seed script **never fabricates** Indonesian administrative region codes. Populate `provinces`, `regencies`, `districts`, and `villages` from official Kemendagri (Permendagri / Kepmendagri Kode dan Data Wilayah Administrasi Pemerintahan) or BPS Master File Desa (MFD) datasets.

### Expected CSV Format

Place four CSV files in `prisma/data/regions/` (or pass `--dir <path>` / set `REGIONS_DATA_DIR`):

1. `provinces.csv`: `id,name` (e.g., `16,SUMATERA SELATAN`)
2. `regencies.csv`: `id,province_id,name` (e.g., `1603,16,KABUPATEN MUARA ENIM`)
3. `districts.csv`: `id,regency_id,name` (e.g., `160302,1603,MUARA ENIM`)
4. `villages.csv`: `id,district_id,name` (e.g., `1603021016,160302,AIR LINTANG`)

Header rows (`id,...`, `code,...`, or `kode,...`) are automatically skipped if present.

### Running the Importer

```powershell
node --import ./prisma/ts-loader.mjs prisma/import-regions.ts
# or specify a custom directory:
node --import ./prisma/ts-loader.mjs prisma/import-regions.ts --dir D:\datasets\kemendagri-regions
```

The importer inserts records in batches of 1,000 rows in strict parent-to-child order (`provinces` → `regencies` → `districts` → `villages`) using `createMany(..., { skipDuplicates: true })`.

---

## 5. Idempotency Behavior

- **Damage categories**: Checked by unique `code` and inserted via `upsert` with `update: {}`. Re-running `prisma db seed` reports `0 newly created` and preserves any manual updates made to existing categories.
- **Initial `SUPER_ADMIN`**: Looked up by normalized unique `email` before hashing or inserting, and inserted with `upsert(..., update: {})`. Repeated seed runs **never overwrite** an existing administrator's name, role, active flag, or password hash.
- **Geographic importer**: Uses `skipDuplicates: true` on official primary key codes (`id`), making partial retries and repeated imports safe and idempotent.
