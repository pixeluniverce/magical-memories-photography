# Neon database setup

1. Create a project at neon.tech. Pick a region near your Vercel function region (Vercel default is Washington, D.C. `iad1`; for India choose Neon `aws-ap-southeast-1` and set the Vercel function region to `sin1` in Project → Settings → Functions).
2. In the project dashboard → Connect, copy two connection strings for the same database and role:
   - **Pooled** (host contains `-pooler`) → `DATABASE_URL`. Append `&pgbouncer=true&connect_timeout=15`.
   - **Direct** (no `-pooler`) → `DIRECT_URL`.
3. Both must include `sslmode=require`.

## Tables
You do not create tables manually. `prisma/migrations/20261210000000_init/migration.sql` contains the full schema and runs automatically during each Vercel build through `prisma migrate deploy`, which only applies new migrations and never drops data. Locally: `npm run db:setup`.

## Schema
`Admin`, `Event`, `Photo`, `PhotoFace`, `CustomerAccess`, `RateLimit`. Every photo, face and guest row carries `eventId` with a cascading foreign key and indexes on `(eventId, …)` for event isolation.

## Changing the schema later
Edit `prisma/schema.prisma`, run `npx prisma migrate dev --name <change>` against a dev branch, commit the new folder under `prisma/migrations/`, push. Never use `prisma migrate reset` or `db push --force-reset` against production.

## Preview environments
Create a Neon branch (e.g. `preview`) and use its URLs for Vercel’s Preview environment.
