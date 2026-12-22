# Image storage

Report binaries are stored outside PostgreSQL. `ReportImage` contains only object metadata. The implementation uses signed S3-compatible REST requests with server-side credentials; the browser never sees bucket credentials or receives arbitrary object access.

## Configuration

Set these server-only variables in `.env` or the deployment secret manager:

```dotenv
S3_ENDPOINT=https://s3.example-provider.invalid
S3_BUCKET=road-report-images
S3_REGION=ap-southeast-3
S3_ACCESS_KEY_ID=replace-me
S3_SECRET_ACCESS_KEY=replace-me
```

Use an HTTPS endpoint in production and a private bucket. Do not commit real values. For local development, use a local S3-compatible service and an HTTP endpoint only outside production. The service must support path-style bucket requests, SigV4, `PUT`, `HEAD`, `GET`, and `DELETE`.

## Upload and verification

The app currently proxies each processed image through `/api/public/uploads` instead of exposing a presigned URL. This keeps the bucket private and lets the server validate image bytes and attach owner metadata without an additional SDK dependency. The request requires the current guest session, same origin, and PostgreSQL rate limit. JPEG, PNG, and WebP signatures are accepted; dimensions are checked and the configurable byte limit is enforced. Captured report photos are normally JPEG.

The server chooses `public-reports/{guest-id}/{random-uuid}` keys. The submission endpoint checks that prefix, verifies owner metadata with `HEAD`, and only then writes the key into `ReportImage`. Image delivery goes through `/api/public/images/[imageId]`, which first verifies the linked report remains published and then streams the private object. The endpoint does not accept a bucket key from the browser.

## Limits

Optional public limits can be set consistently in server and browser deployments:

```dotenv
NEXT_PUBLIC_REPORT_MAX_IMAGES=4
NEXT_PUBLIC_REPORT_MAX_IMAGE_BYTES=8388608
```

The app bounds these values to 1–8 photos and 256 KB–20 MB per photo. Defaults are four photos and 8 MiB.

## Orphan cleanup and operations

An upload can be abandoned before a report transaction commits. Those objects are harmless but consume storage. No background cleanup job is configured in this milestone. An operator cleanup process should list the upload prefix, compare keys with `report_images.storage_key`, and delete only unreferenced objects older than a safe grace period (for example, 24 hours) using the provider's `DELETE` operation. Do not apply a blanket expiration policy to the shared prefix because it also contains images referenced by published reports.

For local development, create a private bucket and use its endpoint and test credentials only in the ignored `.env`. If storage variables are absent, upload returns a safe 503 response; the app does not pretend that photo storage is working.
