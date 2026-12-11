# Vercel deployment

## 1. Import
Vercel → Add New → Project → Import your GitHub repository. Framework preset: **Next.js** (auto-detected). Leave build command and output settings at their defaults; `package.json` already defines `build` as `prisma generate && prisma migrate deploy && next build`. No `vercel.json` is needed.

## 2. Environment variables
Before the first deploy, open “Environment Variables” and add every variable from `ENVIRONMENT_VARIABLES.md`.

Choose environments per variable:

| Variable group | Production | Preview | Development |
|---|---|---|---|
| `DATABASE_URL`, `DIRECT_URL` | production Neon branch | **separate Neon branch** (recommended) | dev Neon branch |
| `AUTH_SECRET` | unique value | different value | different value |
| `SETUP_TOKEN` | yes | yes | yes |
| R2, Rekognition, Twilio | yes | yes (or a separate test bucket) | yes |

Important: every build runs `prisma migrate deploy`. If Preview uses the production database, a preview branch with a new migration will apply it to production. Use a Neon branch for Preview to avoid that.

`vercel env pull .env.local` downloads Development variables for local work.

## 3. Deploy
Click Deploy. Afterwards every push to `main` triggers a production deploy, and every other branch or pull request gets a preview deploy.

## 4. After the first deploy
1. Visit `/setup`, create the first admin.
2. Apply the R2 CORS rule, run “Test everything”.
3. Add the production domain (and any custom domain) to R2 CORS if you set CORS manually.

## Function limits
Route handlers that call Rekognition set `maxDuration` 30–60 s, allowed on all current Vercel plans. Face indexing runs in small batches so no single call approaches the limit.
