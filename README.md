# Magical Memories Photography — Event Gallery

A Vercel-only Next.js (App Router) application for private event photo galleries with mobile-number OTP access and selfie-based face search.

| Component | Service |
|---|---|
| Hosting, frontend, APIs | Vercel (Next.js 14 Route Handlers, Node.js runtime) |
| Database | Neon PostgreSQL via Prisma (pooled runtime URL, direct migration URL) |
| Photo storage | Cloudflare R2, private bucket, presigned URLs only |
| Face recognition | AWS Rekognition (external managed API, one collection per event) |
| Guest OTP | Twilio Verify |
| Mobile | Installable PWA (manifest + service worker) |

No VPS, no Docker, no extra server, no Cloudflare Worker, no background process.

## Status of this code

This project was written and packaged **without** running `npm install`, TypeScript, ESLint, a production build, or any test against real Neon, R2, Rekognition or Twilio accounts. Treat the first deploy as the first test: run the checklist in `docs/VERIFICATION_CHECKLIST.md` and the in-app checks at `/setup`.

## How it works

**Uploads.** The admin browser hashes each file (SHA-256, for duplicate detection), creates a 480 px thumbnail and a 1600 px preview with canvas, asks the API for presigned URLs, and uploads all three files directly to R2. Files over 20 MB use S3 multipart upload (10 MB parts, 4 in parallel, automatic retry). The API then confirms the files exist in R2 before marking the photo ready. No image bytes pass through a Vercel function.

**Face indexing.** The admin clicks “Index photos”. Each request processes a batch of 6 photos: the function reads the small preview from R2 and sends it to Rekognition `IndexFaces` in that event’s own collection. The browser repeats until done; it can be paused, resumed and failed photos retried (max 5 attempts). Stale claims from timed-out functions are released automatically.

**Face data storage.** Rekognition stores face vectors inside its per-event collection and does not return raw embeddings, so pgvector is not used. Neon stores the face IDs, bounding boxes and status per photo, all keyed by event.

**Guests.** Guests open `/g/<event-code>`, enter their mobile number (and the event PIN, if set), and verify by SMS code. Their session cookie is bound to that one event. They can browse all photos or, after ticking a consent box, search with a selfie. The selfie is resized in the browser, searched only within that event’s collection, and never stored.

**Deletion.** Deleting a photo removes its 3 R2 objects and its Rekognition faces. Deleting an event removes the whole R2 prefix, the face collection and all rows. “Delete face data” removes an event’s entire face index and turns selfie search off. Guests can withdraw consent.

## Quick start

1. Read `docs/ENVIRONMENT_VARIABLES.md` and create accounts: Neon, Cloudflare R2, AWS (Rekognition), Twilio Verify.
2. Push this folder to GitHub (`docs/GITHUB_SETUP.md`).
3. Import into Vercel and add the variables (`docs/VERCEL_DEPLOYMENT.md`). Deploy. The build runs `prisma migrate deploy`, creating all tables.
4. Open `https://<your-app>/setup`, enter `SETUP_TOKEN`, create the first admin (`docs/FIRST_ADMIN_SETUP.md`).
5. On `/setup`, click “Apply CORS rule for this domain” (or set CORS manually, `docs/R2_SETUP.md`), then “Test everything”.

## Local development

```bash
cp .env.example .env.local   # fill in values; use a Neon dev branch
npm install
npm run db:setup             # prisma migrate deploy
npm run dev
```

Add `http://localhost:3000` to the R2 CORS allowed origins for local uploads.

## Scripts

| Command | What it does |
|---|---|
| `npm run build` | `prisma generate && prisma migrate deploy && next build` (used by Vercel) |
| `npm run db:setup` | Apply pending migrations (never resets data) |
| `npm run db:status` | Show migration status |
| `npm run typecheck` / `npm run lint` | TypeScript / ESLint |

## Documentation

- `docs/GITHUB_SETUP.md`
- `docs/VERCEL_DEPLOYMENT.md`
- `docs/NEON_SETUP.md`
- `docs/R2_SETUP.md`
- `docs/FACE_RECOGNITION_SETUP.md`
- `docs/OTP_SETUP.md`
- `docs/ENVIRONMENT_VARIABLES.md`
- `docs/FIRST_ADMIN_SETUP.md`
- `docs/TROUBLESHOOTING.md`
- `docs/VERIFICATION_CHECKLIST.md`
