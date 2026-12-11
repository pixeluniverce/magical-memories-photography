# Cloudflare R2 setup

## 1. Bucket
Cloudflare dashboard → R2 → Create bucket (e.g. `magical-memories-photos`). Leave public access **off**. The app serves every file through short-lived signed URLs.

## 2. API token
R2 → Manage R2 API Tokens → Create API token.
- Permissions: **Object Read & Write** is enough to run the app. Choose **Admin Read & Write** if you want the setup wizard to apply the CORS rule for you.
- Scope it to the one bucket.
Copy the **Access Key ID** and **Secret Access Key** (shown once). Your **Account ID** is shown on the R2 overview page (32 hex characters).

| Variable | Value |
|---|---|
| `CLOUDFLARE_ACCOUNT_ID` | Account ID |
| `CLOUDFLARE_R2_ACCESS_KEY_ID` | Access Key ID |
| `CLOUDFLARE_R2_SECRET_ACCESS_KEY` | Secret Access Key |
| `CLOUDFLARE_R2_BUCKET_NAME` | bucket name |

## 3. CORS (required, one-time)
Browsers upload directly to R2, so the bucket must allow your site’s origin and expose the `ETag` header (needed for multipart uploads).

Option A: in the app, `/setup` → “Apply CORS rule for this domain” (needs Admin Read & Write token).

Option B: bucket → Settings → CORS policy → Add:

```json
[
  {
    "AllowedOrigins": ["https://your-app.vercel.app", "https://your-custom-domain.com", "http://localhost:3000"],
    "AllowedMethods": ["GET", "PUT", "HEAD"],
    "AllowedHeaders": ["*"],
    "ExposeHeaders": ["ETag"],
    "MaxAgeSeconds": 3600
  }
]
```

Preview deployments have changing URLs; add them individually or test uploads on production.

## Object layout
```
events/<eventId>/original/<photoId>.jpg|png|webp
events/<eventId>/preview/<photoId>.jpg     (1600 px)
events/<eventId>/thumb/<photoId>.jpg       (480 px)
system/healthcheck/…                      (setup test files, deleted after the test)
```

## Optional: clean up abandoned multipart uploads
Bucket → Settings → Object lifecycle rules → add a rule to abort incomplete multipart uploads after 7 days.

## Storage monitoring
The admin dashboard and each event page show stored bytes (originals + previews + thumbnails), recorded from R2 after each upload. Cloudflare’s R2 dashboard shows billed usage.
