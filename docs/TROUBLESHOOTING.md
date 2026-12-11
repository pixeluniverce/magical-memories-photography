# Production troubleshooting

**Build fails at `prisma migrate deploy`.** `DIRECT_URL` is missing or wrong, or Neon is suspended. Check the URL is the non-pooled host. Error `P3009` means a previous migration failed: inspect `_prisma_migrations` in Neon and resolve with `npx prisma migrate resolve`.

**“Configuration required: environment variable X is not set”.** Add X in Vercel for the right environment and redeploy.

**`/setup` says database unreachable.** Wrong `DATABASE_URL`, missing `sslmode=require`, or the Neon compute is waking up (retry after a few seconds).

**Uploads fail with “Network error … CORS”.** The bucket CORS rule doesn’t include this exact origin (scheme + host, no trailing slash) or lacks `PUT`. Apply it from `/setup` or the dashboard.

**Large uploads fail with “R2 returned no ETag”.** Add `ETag` to `ExposeHeaders` in the CORS rule.

**Upload signature errors (403 SignatureDoesNotMatch).** The browser must send the same `Content-Type` that was signed; this is handled in code. Check for proxies or extensions altering requests, and that the R2 secret key is correct. The AWS SDK is pinned to 3.658.1 deliberately; newer SDK versions add default checksums that R2 presigned URLs may reject. Don’t upgrade it without testing uploads.

**“This browser cannot read this image format”.** HEIC photos from iPhones are not supported by canvas in most browsers. Export as JPEG first.

**Face indexing errors.** `AccessDeniedException`: IAM policy missing actions. `InvalidImageFormatException`: corrupted preview, delete and re-upload. `ProvisionedThroughputExceededException`/`ThrottlingException`: wait and click “Retry failed”. Photos stuck in “waiting” are released after 5 minutes.

**Selfie search says no face found.** Use a front-facing, well-lit selfie with one face. Lower `FACE_MATCH_THRESHOLD` (e.g. 85) if real matches are missed.

**Guests don’t receive SMS.** Twilio trial account, unsupported region, or DLT/sender restrictions. See Twilio Console → Monitor → Logs → Verify.

**429 “Too many attempts”.** Built-in rate limits; wait, or delete rows from the `RateLimit` table.

**Admin redirect loop to login.** `AUTH_SECRET` is shorter than 32 characters or changed between deploys. Fix and sign in again.

**Signed image links stop working.** They expire after 1 hour by design; reload the page.

**PWA shows old version.** Close all tabs of the app and reopen; the service worker updates on next load.
