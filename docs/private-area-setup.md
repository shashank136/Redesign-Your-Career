# Private area: setup and operations

Phase 1 of `docs/expeditions-spec.md`: sign-in and the server foundation for `/me/*`. Later phases add the synced
planner, Expeditions and export on top of this.

## What exists after Phase 1

- **`/me/`**: signed-in home (server-rendered, `noindex`, `Cache-Control: private, no-store`). Its three links show
  "coming" until Phases 2–4.
- **`/api/me/whoami`**: returns `{ id, email }` for the signed-in user.
- **`src/middleware.ts` + `src/lib/auth.ts`**: every request to `/me` or `/api/me` is checked in the Worker. It verifies
  the Cloudflare Access token (`Cf-Access-Jwt-Assertion`: signature, issuer, expiry, audience), takes the email from the
  token, finds or creates the row in `users`, and puts the user on the request. Anything else gets a 401. The plain
  `Cf-Access-Authenticated-User-Email` header is never trusted. New `/me` or `/api/me` routes are covered automatically.
- **`users` table** (`migrations/0002_users.sql`) in the D1 database `mindtrail-planner` (binding `DB`). Later tables carry
  `user_id`, so more people can be added without a rebuild.
- **`wrangler.jsonc`**: `run_worker_first` lists `/api/*` and `/me/*` (without it a browser navigation to those paths gets
  the 404 page and the Worker never runs); `ME_ACCESS_AUD` is the AUD tag of the Access application below.
- The public site is unchanged and stays prerendered. `robots.txt` disallows `/me/` and `/api/`.

## Dashboard setup (one time; already done for themindtrail.com)

Team domain: `https://jolly-voice-cb8b.cloudflareaccess.com`.

### 1. Google OAuth client (free; no billing account needed)

1. console.cloud.google.com, signed in with your **personal** Google account (not a work account). Create a project
   (`mindtrail-signin`, "No organization").
2. **APIs & Services → OAuth consent screen** (or **Google Auth Platform**): app name `The Mindtrail`, support and contact
   email, audience **External**. Add your Google address under **Test users** and leave the status **Testing**. Only the
   basic sign-in scopes are used, so no Google review is needed.
3. **Clients (or Credentials) → Create → OAuth client ID → Web application**. Under *Authorized redirect URIs* add exactly
   `https://jolly-voice-cb8b.cloudflareaccess.com/cdn-cgi/access/callback`. Copy the Client ID and Client secret.
   Keep the secret out of the repo and out of chat.

### 2. Google as a login method in Cloudflare

Zero Trust (Cloudflare One) → **Integrations → Identity providers → Add new identity provider → Google** (older layout:
Settings → Authentication → Login methods). Name `Google`, App ID = the Client ID, Client secret = the secret. Save, then
**Test**: it should show your email.

### 3. Access application for the private area

Zero Trust → **Access → Applications → Add an application → Self-hosted**:

- Name: `Mindtrail private area`
- Public hostnames / destinations: `themindtrail.com/me/*` and `themindtrail.com/api/me/*`
- Login methods: only **Google** (turn off the others); skip the identity-provider selection page
- Session duration: 30 days
- Policy: **Allow**, Include → Emails → your Google address
- Copy the application's **Audience (AUD) tag** into `ME_ACCESS_AUD` in `wrangler.jsonc`, commit and deploy.

The private-area application's AUD tag is in `wrangler.jsonc` (`ME_ACCESS_AUD`); the team domain is `ACCESS_TEAM_DOMAIN`.
Neither value is a secret.

### 4. Before Phase 3: narrow the old planner-sync application

The older application **Mindtrail planner sync** covers `themindtrail.com/api/*` (one-time PIN login) for the current
`/api/planner` sync. Phase 3 adds public endpoints under `/api/public/*`, which must not sit behind a login. Before then,
change that application's destinations to `themindtrail.com/api/planner*` and `themindtrail.com/api/session` (or retire it
once Phase 2 moves the planner to `/me/planner/`). Access picks the most specific matching application, so
`/api/me/*` already goes to the private-area app.

## Local development

1. `.dev.vars` (gitignored) with `DEV_USER_EMAIL=dev@example.com`. It signs you in as that address **only under
   `astro dev`**: it is read from the build mode, never from a request, and a production build ignores it.
2. Create the local database: `npx wrangler d1 migrations apply mindtrail-planner --local`.
3. `npx astro dev --background`, open `http://localhost:4321/me/`. Stop with `npx astro dev stop`.
4. Without `DEV_USER_EMAIL` (or against a production build) `/me/` and `/api/me/*` answer 401, which is what the tests expect.

## Production database

The `users` table is applied to production **only after the owner confirms**:
`npx wrangler d1 migrations apply mindtrail-planner --remote`. Migration `0001` (the planner sync table) was created by
hand earlier; it uses `IF NOT EXISTS`, so applying it again is harmless. Never run anything that drops tables or deletes
rows without asking first.

## Checking it on the live site

1. Signed out: `https://themindtrail.com/me/` redirects to the Cloudflare Access login (Google only).
2. Sign in with the owner's Google account: `/me/` shows "Signed in" with the email. `/api/me/whoami` returns the user.
3. Any other Google account is refused by the Access policy before it reaches the site.

## Adding another person later

Add their email to the Access policy (the free plan covers 50 people). Their `users` row is created the first time they
sign in, and every later table is keyed by `user_id`. There is no server-side email allow-list yet; the Access policy is
the gate, so keep it narrow.

## Backups

D1 Time Travel restore steps are added in Phase 4.
