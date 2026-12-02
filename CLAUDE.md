# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

Astro 7 site (Node >=22.23.4).

- `npm run dev` — dev server. Per AGENTS.md, start it in background mode: `astro dev --background`; manage with `astro dev stop|status|logs`.
- `npm run build` — production build to `dist/`. A `prebuild` step (`scripts/check-embeds.mjs`) fails it if a note still has an Obsidian `![[…]]` embed.
- `npm test` — vitest, test files in `src/**/__tests__/` (planner logic, sign-in/token checks in `src/lib`, plus a jsdom smoke test that needs a built `dist/client/planner/index.html`, so build first). `npx astro check` — type check.
- `npm run preview` — serve the built site

Astro docs: https://docs.astro.build (AGENTS.md links guides for routing, components, content collections, styling, i18n).

## Design rules

Before adding or changing any page or component, read `DESIGN.md` (palette, type, grid, image and accessibility rules, new-page checklist) and follow it.

## Architecture

- **Content collection** (`src/content.config.ts`): `blog` collection loaded via `glob` from `src/content/blog/**/*.{md,mdx}`. Frontmatter requires `title`, `description`, `pubDate`; optional `updatedDate`, `category` (shown on cards and post headers, default "Note"), `heroImage` (local image under `src/assets/`, rendered grayscale). Posts failing the schema break the build. `cover` (16:9) / `coverCard` (4:3, falls back to cover) / `coverAlt` / `ogImage` (path under `public/`, 1200x630) give a note its magazine cover, card picture and share image (covers stay in colour; `heroImage` is the older grayscale option). Article pages show a byline with reading time (230 wpm), a drop cap, pull quotes (blockquotes under 30 words, marked in `BlogPost.astro`) and an ending with an about box and the next note. `accent: 'word'` colours that word in amber in the post title (page only; cards, RSS and the browser title keep the plain title). `draft: true` hides a note everywhere (all queries go through `getNotes()` in `src/lib/notes.ts`); `project: <slug>` links a note to a project.
- **Routing**: `src/pages/blog/[...slug].astro` generates one page per post (`post.id` slug) through `src/layouts/BlogPost.astro` and passes the newer neighbour for the "Next note" link. `rss.xml.js` builds the feed from the same collection. Pages: `/`, `/blog/` (archive), `/about`.
- **Design ("Swiss Editorial")**: tokens and prose styles live in `src/styles/global.css` (paper/ink/amber palette, one accent). Pages sit in a centred 1240px frame with hairline rules (`BaseLayout.astro`). Home sections are in `src/components/home/` (Hero, About, LatestNotes, TrailCTA); `NoteCard.astro` renders notes everywhere; `Logo.astro` and `Contours.astro` are inline SVGs. No client JS except a tiny script that opens the post table of contents on wide screens.
- **Projects**: `projects` collection in `src/content/projects/` (one file per project; see `docs/adding-a-project.md`). `/projects/` and the home strip read it through `getProjects()` in `src/lib/projects.ts`; `[slug].astro` is the shared page. `customPage: true` marks a project with its own page file (Focus Worldbuilder: do not edit it casually).
- **Planner**: one screen (`components/PlannerApp.astro` + `scripts/planner/app.ts`, `matrix/day/print`), two stores. `/planner/` (visitors) keeps the plan in `localStorage` (`mindtrail.planner.v1`, `main.ts` + `visitor.ts`). `/me/planner/` (owner) keeps it on the server, one day per page, with day history, carry-over and a one-time import (`me.ts`, `remote.ts`, `remote-merge.ts`; API in `src/lib/planner-api.ts` and `src/pages/api/me/planner/`). Pure logic in `store/time/parse`, styles in `src/styles/planner.css`. Details: `docs/private-area-setup.md`.
- **Private area** (`/me/*`, `/api/me/*`): Cloudflare Access (Google) in front, and the Worker re-checks the token on every request in `src/middleware.ts` → `guardMe()` in `src/lib/auth.ts`; the user row comes from D1 `users`. `DEV_USER_EMAIL` in `.dev.vars` signs in locally under `astro dev` only. Local demo data: `node scripts/seed-local.mjs`. Setup and operations: `docs/private-area-setup.md`; the full plan is `docs/expeditions-spec.md` (all four phases are built). New `/me` or `/api/me` routes need `export const prerender = false`.
- **Export** (`/me/export`): `src/lib/export.ts` turns the signed-in user's rows into Markdown + `data.json`, `src/lib/zip.ts` zips them (own writer, no package), `src/pages/me/export.ts` serves it. Restore/backup steps (D1 Time Travel) are in `docs/private-area-setup.md`.
- **Expeditions** (`/me/expeditions/*`, public `/expeditions/*`): rules in `src/lib/expedition-logic.ts`, queries in `src/lib/expeditions.ts` (public functions return only published, ended, saved and non-hidden data; tests in `src/lib/__tests__/expeditions-db.test.ts`), page data in `expedition-view.ts`, grids in `grid.ts` + `components/expeditions/`. A session is a done time block tagged with an expedition. Server-rendered pages and routes must be listed in `run_worker_first` in `wrangler.jsonc`. Details: `docs/private-area-setup.md`.
- **Header**: below 768px a MENU `<dialog>` overlay; the header hides on scroll down. Notes get a fixed reading-progress bar (`BlogPost.astro`).
- **Fonts**: Anton, Inter and Caveat through Astro's `fonts` config with the Google provider (downloaded at build time), exposed as `--f-anton`, `--f-inter`, `--f-caveat` and wrapped by `--font-display/body/hand`.
- **Still to fill in**: the Now page content and its nav link (`now.astro`, hidden/noindex until filled), and the About copy in `about.astro` (draft text). `spare-ridge-trail.jpg` in `src/assets/` is reserved for a future post. Posts need `category` to be one of `career|systems|craft|building|mind` (`src/lib/categories.ts`); category pages and the Trails list are generated from it.
- **Site-wide config**: `SITE_TITLE` ("The Mindtrail") / `SITE_DESCRIPTION` in `src/consts.ts`; `site` in `astro.config.mjs` is `https://themindtrail.com`. Default social preview image is `src/assets/share-card.png` (set in `BaseHead.astro`); post images go in `public/images/`.
- **Deploy**: pushes to `main` trigger a Cloudflare Workers build (Git-connected) running `npm run build` then `npx wrangler deploy`. The `@astrojs/cloudflare` adapter writes static files to `dist/client` and the Worker to `dist/server`, and `.wrangler/deploy/config.json` points wrangler at them. Only `src/pages/api/*` is server-rendered (planner sync, see `docs/planner-phase2.md`); everything else is prerendered. The domain `themindtrail.com` is attached to the Worker `redesign-your-career`.
