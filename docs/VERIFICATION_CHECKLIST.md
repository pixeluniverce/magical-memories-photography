# Final verification checklist

None of these were run before delivery. Tick each one on your first deployment.

## Build
- [ ] `npm install` completes
- [ ] `npm run typecheck` passes
- [ ] `npm run lint` passes
- [ ] `npx prisma validate` passes
- [ ] Vercel build succeeds and log shows “All migrations have been successfully applied” (or “No pending migrations”)

## Setup wizard (`/setup`)
- [ ] First admin created with `SETUP_TOKEN`; a second attempt is refused
- [ ] Neon connection: Connected
- [ ] Database schema: Connected (1 migration applied)
- [ ] R2 credentials and bucket: Connected
- [ ] CORS rule applied for the production domain
- [ ] Thumbnail generation and browser upload: Connected
- [ ] Face recognition: Connected
- [ ] Guest OTP: Connected
- [ ] Authentication: Connected → “Ready for production” shown

## Admin
- [ ] Login works; wrong password rejected; `/admin` redirects to login when signed out
- [ ] Create event with and without PIN
- [ ] Upload 10+ JPEGs; thumbnails appear
- [ ] Upload the same file again → marked duplicate
- [ ] Upload a file over 20 MB (multipart) → succeeds
- [ ] Interrupt an upload (go offline) → “Retry failed uploads” recovers it
- [ ] Index faces → counts move to “with faces / no faces”
- [ ] Download original from the admin grid
- [ ] Delete a photo → gone from grid; R2 objects removed

## Guest
- [ ] `/g/<code>` with an unknown code → not found
- [ ] PIN required when set; wrong PIN rejected
- [ ] OTP received and accepted; wrong code rejected
- [ ] All photos visible, lightbox and “Download original” work
- [ ] Selfie search blocked until consent ticked; returns matching photos only from this event
- [ ] Session for event A cannot load photos of event B (open B’s link while signed into A → asked to verify again)
- [ ] Withdraw consent works

## Privacy and deletion
- [ ] “Delete face data” empties the face count and turns selfie search off
- [ ] “Delete event” removes the event, its R2 prefix and its face collection

## Mobile / PWA
- [ ] Gallery usable on a phone (portrait); selfie button opens the front camera
- [ ] “Add to Home Screen” installs the app; offline page appears without network
