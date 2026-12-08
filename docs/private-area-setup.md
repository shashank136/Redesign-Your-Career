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

## Phase 2: the signed-in planner (`/me/planner/`)

The same planner screen as `/planner/`, with the plan stored on the server instead of in the browser. Visitors still use
`/planner/` exactly as before (saved in their own browser, no account).

- **Tables** (`migrations/0003_planner_days.sql`): `tasks` and `blocks`, one row per item, with `user_id` and the local
  calendar `day` (`YYYY-MM-DD`, worked out in the browser, never UTC midnight). Every day is kept. Deviations from the
  spec's schema: a `deleted` column (a deletion is a row marker, so other devices drop the item too), `star_at` on tasks,
  `sort` holds the task's creation time, and `updated_at` is an ISO timestamp.
- **API** (all behind the sign-in check; every query is scoped by `user_id`):
  `GET /api/me/planner/day?day=` (the day's rows, whether the account has any task yet, and the unfinished tasks of the
  latest earlier day when this one is empty), `POST /api/me/planner/sync` (changed items for one day; per item the newest
  `updated_at` wins; bodies are validated and capped), `GET /api/me/planner/legacy` (the earlier synced copy, read only).
- **Browser** (`src/scripts/planner/remote.ts`, `remote-merge.ts`, `me.ts`): edits are kept in a pending list (also in
  `localStorage`, so offline edits are not lost) and sent about a second later, when the tab becomes visible and when the
  browser goes online. Loading a day merges the server's copy with whatever is still pending. The status next to the
  tools shows "Synced · time", "Offline · will sync" or "Sign in again to sync". Handwriting font and ink stay per device.
- **Day history**: ‹ › buttons, a date picker and Today. "New day" no longer exists here: moving to a new day never
  deletes anything. An empty today offers "Carry over N unfinished tasks from <date>" (copies; the earlier day is
  untouched). The time line and past shading only show on today.
- **One-time import** (fresh account only): "What's saved in this browser" (`mindtrail.planner.v1`, if it holds a real
  plan) and "My earlier synced copy" (`planner_docs`). The plan goes onto the day it was made for; carry-over then offers
  its unfinished tasks for today.
- **Local data for development and screenshots**: `node scripts/seed-local.mjs` (refuses anything but localhost).
  Apply the new tables locally with `npx wrangler d1 migrations apply mindtrail-planner --local`.
- **Production**: apply `0003` only after the owner confirms (`npx wrangler d1 migrations apply mindtrail-planner --remote`,
  or run the file's SQL in the D1 console). It only adds tables.

## Phase 3: Expeditions

Up to three hobbies at a time, each in one track (Body, Brain, Build) for 1 to 12 months. Habits are not checked in
separately: **a session is a time block tagged with the expedition and ticked done** in the signed-in planner.

- **Tables** (`migrations/0004_expeditions.sql`): `expeditions` and `weekly_logs`; blocks already have `expedition_id`.
  Rules live in `src/lib/expedition-logic.ts` (pure, tested): end date = start + N calendar months - 1 day (a start on
  the 31st clamps to the month's last day), weeks run Monday to Sunday with week 1 the week holding the start date,
  status is worked out from today (nothing runs at midnight), at most three running, publishing only after the end.
- **Today** is the owner's local date. The browser keeps it in the `mt_today` cookie (`MeToday.astro`); the server uses it
  only when within a day of UTC, and otherwise UTC. Public pages use UTC.
- **Owner pages** (server-rendered, behind sign-in): `/me/expeditions/` (the wall: year grid, running cards, finished
  list), `/me/expeditions/new`, `/me/expeditions/<slug>/` (routine, grid, measure chart, weekly logs newest first,
  review, publish / unpublish, hide a week) and `/me/expeditions/<slug>/week/<n>` (the weekly log: left panel from time
  blocks, four guided boxes, up to three next-week focus lines, drafts autosave).
- **Planner** (`/me/planner/`): each block has a small `#` button that cycles none -> each running expedition, with the
  expedition shown as a label; today's planner has a "Suggested" list from each running expedition's routine (one tap
  places it at the next free time); "Log a session" adds a done block on today or an earlier day.
- **Public** (no sign-in; Access does not cover these): `/expeditions/` (combined year grid showing activity only, running
  expeditions as a bare count, published ones as cards) and `/expeditions/<slug>/` (the published story; 404 for anything
  not published). Public API: `GET /api/public/activity?year=`, `GET /api/public/expeditions`,
  `GET /api/public/expeditions/<slug>`. Only published, finished expeditions are returned, with weeks that are saved and
  not hidden; the "why" field is never public. The home page strip is filled by the browser from these endpoints, and
  `/rss.xml` is now rendered on request so it can list published expeditions.
- **Worker-first paths** (`wrangler.jsonc`): `/api/*`, `/me/*`, `/expeditions`, `/expeditions/*` and `/rss.xml` run on the
  Worker; everything else is still static.
- **Local demo data**: `node scripts/seed-expeditions-local.mjs` (and `scripts/seed-local.mjs` for planner days). Both
  refuse any address but localhost. Never run against production.
- **Production**: apply `0004` only after the owner confirms. It only adds tables and indexes.
- **Before this goes live, delete the old Access application "Mindtrail planner sync"**: it covers `themindtrail.com/api/*`
  and would put the public API behind a login. (The private-area application covers only `/me/*` and `/api/me/*`.)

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

### 4. Delete the old planner-sync application (before Phase 3)

The older application **Mindtrail planner sync** covers `themindtrail.com/api/*` (one-time PIN login). Phase 2 removed the
`/api/planner` and `/api/session` routes it protected, so it protects nothing now, and it would block the public
`/api/public/*` endpoints that Phase 3 adds. Delete it in Zero Trust, Access, Applications once `/me/planner/` is live.
Access picks the most specific matching application, so `/api/me/*` already goes to the private-area app.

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

## Phase 4: export and backup

### Export (`/me/export`)

The **Export** card on `/me/` (or `https://themindtrail.com/me/export`) downloads `mindtrail-export-YYYY-MM-DD.zip`.
Nothing is stored; the zip is built when you click. It contains only your own data:

- `planner/YYYY-MM-DD.md`: one file per day that has tasks or time blocks (checklists by box, the day's time blocks,
  `#expedition/<name>` tags). Deleted items are left out.
- `expeditions/<name>/index.md`: front matter, goal, why, routine, final review, and `[[week-NN]]` links.
- `expeditions/<name>/week-NN.md`: one weekly log (the four boxes, next week's focus, the measure). Drafts are included
  and marked `status: "draft"`.
- `data.json`: every row from the database, including deleted markers, hidden weeks, drafts, and the plan saved by the
  earlier planner sync. This is the complete record.
- `README.md`: what is where.

The Markdown opens cleanly in Obsidian: front matter is valid YAML (dates are real dates, `tags` is a list), and the
weeks link to each other. The zip is written by `src/lib/zip.ts` (no package; files are stored, not compressed).
The zip is **not** an import format: there is no "restore from zip" feature. To get the database itself back, use
Time Travel below. Take an export now and then as a copy you can read and keep forever.

### Restore with D1 Time Travel

Time Travel is always on, costs nothing, and can put the whole database back to any minute within the last **30 days**
on the Workers Paid plan or **7 days** on the Workers Free plan. The database `mindtrail-planner` is on D1's
production storage, which supports it. Use it for "I deleted something I did not mean to" (the delete button on an
expedition is permanent).

You need Wrangler logged in to the Cloudflare account (`npx wrangler login`).

1. **Look first.** Write down the current bookmark: `npx wrangler d1 time-travel info mindtrail-planner`. For a past
   moment: `npx wrangler d1 time-travel info mindtrail-planner --timestamp=2026-12-01T17:00:00Z`.
2. **Take an export** (`/me/export`), and optionally a SQL copy:
   `npx wrangler d1 export mindtrail-planner --remote --output=backup-2026-12-02.sql`. A restore overwrites the
   database in place, so keep a copy of how it looks now.
3. **Restore**: `npx wrangler d1 time-travel restore mindtrail-planner --timestamp=2026-12-01T17:00:00Z` (a Unix
   timestamp or a bookmark with `--bookmark=...` also works). It asks you to confirm, cancels queries in flight, and
   prints the previous bookmark.
4. **Undo a restore**: restore again, using that previous bookmark: `npx wrangler d1 time-travel restore mindtrail-planner
   --bookmark=<the previous bookmark>`.

Notes: a restore changes the whole database, not one table, so everything written after the chosen moment is lost
(planner edits, logs, new expeditions). Timestamps are UTC unless you write an offset. Bookmarks older than the
retention window cannot be used. For history longer than that, keep exports and `.sql` copies.

## Readers page (`/me/analytics/`)

**The site's own counter (the main numbers).** Every public page loads `src/scripts/hit.ts`, which sends one `navigator.sendBeacon` to `/api/hit` once the page has been visible for 3 seconds, and another with the seconds visible each time the page is hidden. The Worker (`src/lib/hits.ts`) stores a row in D1 `page_views` (migration `0005_page_views.sql`): path, country, device, OS, referrer host, seconds. No address is stored; the visitor is a SHA-256 of address + browser + a random salt kept in `hit_salts` for the current UTC day only (older salts are deleted on the first view of a new day), so "visitors" means distinct people per day, summed over the range. Skipped: automated browsers (`navigator.webdriver`), bot user agents, views under 3 seconds, the 404 page (`count={false}` on `BaseLayout`), more than 100 views per visitor per day, and the owner: any signed-in `/me` page sets the `mt_owner` cookie for a year, so sign in once on each device and browser you use. No backfill: counting starts when the migration is applied and the code is deployed. Apply in production with `npx wrangler d1 migrations apply mindtrail-planner --remote`. Until then the page shows "The counter could not be read" and the Cloudflare numbers below still work.

**Cloudflare, for comparison.** The page also shows visits, page views, device, operating system, a shaded world map and list by country, top pages and where visitors came from, from Cloudflare Web Analytics (real browsers only, bots left out). It needs two things:

1. `CF_ACCOUNT_ID` in `wrangler.jsonc` (not a secret, already set).
2. An API token with **Account · Account Analytics · Read**, stored as a secret: `npx wrangler secret put CF_ANALYTICS_TOKEN` (and in `.dev.vars` for local use). Without it the page says "Not connected yet".

Limits: Web Analytics has no IP, so the owner's own visits to public pages are still counted (the `/me/*` pages are left out); "visits" are sessions, not people; time on page is not measured.

The map shapes (`src/lib/world-map.json`) come from Natural Earth 110m (public domain, via the `world-atlas` package), simplified once into one path per country code; Antarctica is left out. Regenerating it needs a one-off script, not a project dependency.

**Likely visitors** (an estimate from Cloudflare's request statistics, not the Web Analytics script, so ad blockers don't hide readers): one network address that opened a page and loaded the stylesheet, minus bots, robot-paced addresses and the owner (found as whoever called `/api/me/*`). It needs the token to also have **Zone · Analytics · Read** on the `themindtrail.com` zone, and `CF_ZONE_ID` (not a secret) in `wrangler.jsonc`. Without that permission the page shows the other numbers and a "Visitor estimate not available" note. Limits: a person on two networks counts twice, a returning reader with a cached stylesheet can be missed, and a bot running a real browser from a cloud server can slip through. Addresses are never shown or stored.

## Defog (`/defog/`, `/me/defog/`)

A page of free text per local day. Visitors (`/defog/`, prerendered) keep their pages only in the browser
(`localStorage` `mindtrail.defog.v1`, `src/scripts/defog/pages.ts`); nothing is sent anywhere, and the download is a
Blob built in the browser. The owner's `/me/defog/` is the same page and the same browser copy, plus sync
(`src/scripts/defog/sync.ts`): on load, when the tab comes back and when the connection returns, it merges the browser
copy with `GET /api/me/defog` (newest `updatedAt` wins per day) and sends what this browser has newer; each saved day is
also sent right away (`PUT /api/me/defog/{day}`, `DELETE /api/me/defog/{day}?updatedAt=`). A deletion is kept as a
marker row (`deleted = 1`, empty text), so a device with an old copy can't bring it back. Server side:
`src/lib/defog-api.ts`, table `defog_pages` (migration `0006_defog_pages.sql`). Page text is never logged. Apply in
production with `npx wrangler d1 migrations apply mindtrail-planner --remote`; until then `/me/defog/` still saves in
the browser and its footer says it will sync later.
