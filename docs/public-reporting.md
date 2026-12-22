# Public reporting

## Architecture and routes

Public read pages are Server Components. Read selection and filtering live in `features/public-reporting/public-reporting.repository.ts`; request contracts live in the matching schema module. Interactive browser features are isolated in the report form and map components.

- `/` shows published report totals and the latest three published reports.
- `/reports` lists published reports with text search, region/category/status filters, sorting, and bounded page pagination.
- `/reports/[publicCode]` shows public report information, initial photos, location, current status, and status changes.
- `/reports/new` is the public camera based submission form.
- `/api/public/reports` lists reports and accepts submissions; `/api/public/reports/[publicCode]` returns a public detail.
- `/api/public/lookups` returns active categories and geography lookups.
- `/api/public/uploads` accepts a processed camera photo; `/api/public/images/[imageId]` streams an initial photo for a published report.

The public repository selects only fields used by the public pages. It always constrains reads to `publicationStatus = PUBLISHED`; it never selects a guest, administrator, session, audit, assignment, or internal note. Status history exposes only its status type, old/new values, and timestamp. Administrator IDs and notes are not selected.

## Submission workflow

The form resolves the existing M2 guest session by calling its established session endpoint. The upload and submission handlers then use the read-only `getCurrentGuest()` resolver. They do not accept guest IDs from the form. Every POST checks the request origin and is protected by the existing PostgreSQL rate limiter.

Photos must be captured with `getUserMedia`, composited with the report frame in Canvas, and encoded as JPEG before upload. The upload handler checks the file signature and dimensions and sends bytes from the server to a private S3-compatible bucket. It returns an opaque server-generated object key. During submission the server checks the key belongs to the current guest and verifies the object owner metadata and image facts using a storage HEAD request.

The report and all initial image metadata are written in one Prisma transaction. The server generates the public code and explicitly sets `PENDING`, `NOT_STARTED`, and `PUBLISHED`. A client request UUID is used only as an idempotency token; the server derives the public code from it and the resolved guest identity, so retrying a committed submission returns its existing code. Category and geographic parent-child relationships are checked on the server. Coordinates are range checked and must be supplied as a pair. There is no automatic duplicate detection.

Successful submissions are public as soon as the transaction commits. A hidden or removed report returns the same not-found response as an unknown public code.

Upload and submission rate limits use the existing database-backed limiter. In production, configure `TRUSTED_PROXY_IPS` and `TRUSTED_IP_HEADER` for the deployment's actual trusted proxy so IP-based abuse controls use the real client address. Without that deployment configuration, guest-based limits still apply but IP attribution may fall back to a shared key.

## Local setup

Configure the database and seed categories/geography as described in [development setup](development-setup.md). Configure the S3-compatible variables listed in [image storage](image-storage.md) before testing photo uploads. Set `NEXT_PUBLIC_MAP_TILE_URL` to a tile template for the desired map provider when replacing the OpenStreetMap development default.
