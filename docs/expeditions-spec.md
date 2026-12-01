# The Mindtrail: private area, synced planner, and Expeditions (habit tracking + weekly journals)

## What we're building (owner's decisions — don't change them)

The owner (Shashank) wants a private, signed-in part of the site that works from any device, plus a public "Expeditions" wall.

- **Expeditions**: 1–3 hobbies running at the same time. Each is in one fixed track: **Body** (sport/health), **Brain** (keeps the mind sharp), **Build** (a skill or hobby that can make money). The owner picks the **length in months** per expedition (1, 2, 3, 6…).
- **Habits are tracked from the planner's time blocks.** A time block tagged with an expedition and marked done (✓) = a session on that day. No separate check-in.
- **Habit grids (GitHub-style, in the site's amber):**
  - per expedition: **done / not done** per day (one shade);
  - **combined grid**: shade = how many running expeditions had a done session that day (0, 1, 2, 3). The combined grid is **public**, showing activity only — never hobby names, never private details.
- **Weekly journal**, written **on the site**, with **guided prompts**: What I did · Where I slipped · What worked · The one lesson · Next week's focus (1–3 weaknesses only). The week's sessions and time come pre-filled from time blocks.
- **Be gentle**: no streaks, no red, no "you missed X days". Missed days are blank. Summaries count positives ("31 sessions", "6 weeks logged").
- **Privacy**: everything is private while an expedition runs. After its end date the owner can **publish** it (full story: goal, grid, every weekly log, final review) with the option to **hide individual weeks**, or keep it private. Unpublish any time.
- **Sign-in**: Cloudflare Access with **Google**. Only the owner's Google account gets in.
- **Planner**: visitors keep using `/planner/` saved in their own browser (as today). The owner gets the same planner, synced and with full day history.
- **Build for one user now**, but every row carries an owner id so other users can be added later without a rebuild.

**Approved design:** Option A "Cards" and the Weekly log board on this canvas: https://claude.ai/artifact/NHLp3fXQJkYwPdKaSALSoJ (boards "Option A · Cards wall" and "Weekly log"). Match their layout, type and colours. The sample hobbies and numbers there are placeholders — never ship them as real content.

**Hard rules**
- Don't touch Focus Worldbuilder / Focus Town files (`git diff --stat main` must show none).
- Keep the design system: paper #E9E6E0, ink #111827, amber #F59E0B (amber text #B45309), Anton, Inter, Caveat.
- The public site stays static. Only `/me/*`, `/api/*` and the public expedition pages run on the server.
- No secrets in the repo. Ask the owner for anything that needs his accounts (Google OAuth client, Cloudflare dashboard steps) and write those steps in `docs/private-area-setup.md`.
- Work on branch `feature-private-area`, one phase at a time, commit after each phase, stop before merging and show screenshots. Ask before anything destructive (dropping tables, deleting data).

---

## Phase 1 — Backend and sign-in (foundation)

1. Add `@astrojs/cloudflare`. Keep everything prerendered by default; set `export const prerender = false` only on `/me/*`, `/api/*` and `/expeditions/[slug]` pages.
2. **D1** database bound as `DB` in `wrangler.jsonc`. Migrations in `migrations/` (`wrangler d1 migrations`), applied to a local DB for dev and to production only after the owner confirms.
3. **Cloudflare Access** (owner does the dashboard steps; you document them):
   - Zero Trust → add Google as identity provider (owner creates the Google OAuth client).
   - Self-hosted Access application covering `themindtrail.com/me/*` and `themindtrail.com/api/me/*`, policy: allow only the owner's email.
4. **Server-side auth check on every `/me` and `/api/me` request** (don't rely on Access alone): verify the `Cf-Access-Jwt-Assertion` JWT against the team's certs (`https://<team>.cloudflareaccess.com/cdn-cgi/access/certs`), check `aud` = the app's AUD tag (env var), take the email from the token, and look up / create the `users` row. Reject with 401 otherwise. Local dev: an env flag `DEV_USER_EMAIL` bypasses this only when running locally.
5. `/me/` — a simple signed-in home: links to Planner, Expeditions, Export.

## Phase 2 — Planner sync and history

1. Same planner UI as `/planner/`, mounted at **`/me/planner/`** with a storage adapter:
   - `/planner/` (visitors): localStorage, unchanged.
   - `/me/planner/` (owner): API-backed, with localStorage as an offline cache. Last-write-wins on `updated_at`; sync on load, on change (debounced ~1 s), and on `visibilitychange`.
2. **Day history**: every day is kept. Add ‹ › day navigation and a date picker. "New day" on the owner's planner just moves to today; it never deletes the previous day.
3. **One-time import**: on first sign-in, offer "Bring over what's saved in this browser" (reads `mindtrail.planner.v1`).
4. Dates are the owner's **local calendar date** (`YYYY-MM-DD`, computed in the browser), never UTC midnight.

## Phase 3 — Expeditions

### Data model (D1)

```sql
users(id TEXT PK, email TEXT UNIQUE, created_at TEXT)

tasks(id TEXT PK, user_id TEXT, day TEXT, quadrant TEXT, text TEXT, est_min INT,
      starred INT, done INT, sort INT, updated_at TEXT)
blocks(id TEXT PK, user_id TEXT, day TEXT, start_min INT, end_min INT, label TEXT,
       task_id TEXT NULL, expedition_id TEXT NULL, done INT, updated_at TEXT)

expeditions(id TEXT PK, user_id TEXT, slug TEXT, title TEXT,
            track TEXT CHECK(track IN ('body','brain','build')),
            goal TEXT, why TEXT, start_date TEXT, months INT, end_date TEXT,
            routine_json TEXT,             -- [{when, what, minutes}]
            metric_name TEXT NULL, metric_unit TEXT NULL,
            metric_start REAL NULL, metric_target REAL NULL,
            status TEXT CHECK(status IN ('running','ended')),
            published INT DEFAULT 0, published_at TEXT NULL,
            review_md TEXT NULL,            -- end-of-expedition review
            updated_at TEXT,
            UNIQUE(user_id, slug))

weekly_logs(id TEXT PK, expedition_id TEXT, week INT, week_start TEXT,
            did_md TEXT, slipped_md TEXT, worked_md TEXT, lesson TEXT,
            next_focus_json TEXT,          -- up to 3 strings
            metric_value REAL NULL, hidden INT DEFAULT 0,
            status TEXT CHECK(status IN ('draft','saved')), updated_at TEXT,
            UNIQUE(expedition_id, week))
```

Indexes on `(user_id, day)` for tasks/blocks and `(expedition_id, week)` for logs.

### Rules
- **At most 3 running** expeditions per user; starting a 4th shows a friendly message.
- `end_date` = `start_date` + `months` calendar months − 1 day. Status becomes `ended` automatically after `end_date` (compute on read; no cron needed).
- **A session** = a block with `expedition_id` set and `done = 1`. Per-day "did it" = at least one such block that day.
- **Weeks** run Monday–Sunday from the expedition's start week; week 1 is the week containing `start_date`.
- **Publishing** is only allowed when `status = 'ended'`. Published pages show weeks where `hidden = 0`. Unpublish sets `published = 0`.
- **Public combined grid** = per day, the count of distinct expeditions with a done session (any expedition, running or private), returned as `{date, count}` only.

### Planner changes (owner's planner only)
- Each expedition has a tag shown as a small label in the planner. When creating or editing a block, pick an expedition (or none).
- **Routine suggestions**: for running expeditions, today's planner shows a "Suggested" row (from `routine_json`); one tap places it at the next free slot.
- **Log a session** after the fact: add a done block in the past (drag into an earlier hour or a quick form: expedition, minutes, day).

### Owner pages (`/me/expeditions/…`)
- `/me/expeditions/` — the **Option A wall**, with everything visible (private ones included), "+ Start an expedition", and "Write week log →" on each running card.
- `/me/expeditions/new` — form: track, title, goal, why, start date, months (1–12), routine rows, optional metric.
- `/me/expeditions/<slug>/` — header, routine, per-expedition grid, metric chart (inline SVG; hidden when no metric), all weekly logs newest first (latest open, older collapsed), review editor when ended, and the **Publish / Keep private / Unpublish** controls with a per-week hide toggle.
- `/me/expeditions/<slug>/week/<n>` — the **Weekly log** board: left panel pre-filled from blocks (days done this week, sessions done/planned, time, metric input, last week's focus); right: the four guided boxes and up to three next-week focus fields; "Save draft" / "Save week"; "Hide this week if I publish later". Autosave drafts.

### Public pages
- `/expeditions/` — the Option A wall in public mode:
  - the **combined year grid** (activity only);
  - **running** expeditions shown only as anonymous counts ("2 expeditions in progress") — no titles, tracks or dates;
  - **published** expeditions as cards (title, track, months, grid, final lesson, "Read the story →").
  - Prerender the page shell; fetch data from public API endpoints, or server-render — your choice, but never expose unpublished data in HTML, JSON or the build.
- `/expeditions/<slug>/` — the published story: goal, routine, grid, metric chart, each non-hidden weekly log, review. 404 for anything not published.
- Public API (no auth): `GET /api/public/activity?year=YYYY` → `[{date,count}]`; `GET /api/public/expeditions` and `/api/public/expeditions/<slug>` → published only, hidden weeks removed. Server-side filtering; add tests proving private data never comes back.
- Add **Expeditions** to the nav (desktop one row must still fit; phone: inside MENU) and an "Expeditions" strip on the home page after Building in public (published cards + the combined grid). Include published expeditions in RSS ("Expedition: Chess — the full story").

### Grid visuals
- Square colours: 0 = #DAD5CC, 1 = #F8D9A0, 2 = #F59E0B, 3 = #B45309; future days = outline only (#DAD5CC border). Per-expedition grid uses #F59E0B for done, #DAD5CC for not done.
- Columns = weeks, rows = Mon–Sun, like GitHub. Season labels (JAN–MAR …) above the year grid.
- Each square has an accessible label (`aria-label="Feb 12: 2 hobbies"`); the colour scale has a legend with numbers, so it doesn't rely on colour alone.
- On phones the year grid scrolls horizontally inside its box, starting scrolled to the current week; cards stack in one column.

## Phase 4 — Export and backup

- `/me/export` → a zip with: `planner/YYYY-MM-DD.md` per day, `expeditions/<slug>/index.md` (frontmatter + review) and `expeditions/<slug>/week-NN.md` per log, plus `data.json` with everything. Markdown should open cleanly in Obsidian.
- Document how to use D1 Time Travel to restore, in `docs/private-area-setup.md`.

## Checks before stopping (each phase)

- [ ] Unit tests: week numbering, end-date maths, per-day "did it", combined counts, max-3 rule, publish only after end, hidden weeks filtered.
- [ ] API tests: every `/api/me/*` route returns 401 without a valid Access JWT; public routes never return unpublished or hidden data.
- [ ] Playwright screenshots of `/me/expeditions/`, an expedition page, the weekly log, and public `/expeditions/` at 390, 430, 768 and 1440px, using seed data from a local-only seed script (never seeded in production).
- [ ] The visitor planner at `/planner/` still works exactly as before (rerun the earlier planner checks).
- [ ] `npm run build` passes, link check passes, `git diff --stat main` shows no Focus Worldbuilder changes.
- [ ] Stop before merging; show screenshots and list the dashboard steps the owner must do.
