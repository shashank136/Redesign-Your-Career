# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

Astro 7 blog starter (Node >=22.23.4). No test or lint tooling is configured.

- `npm run dev` — dev server. Per AGENTS.md, start it in background mode: `astro dev --background`; manage with `astro dev stop|status|logs`.
- `npm run build` — production build to `dist/`
- `npm run preview` — serve the built site

Astro docs: https://docs.astro.build (AGENTS.md links guides for routing, components, content collections, styling, i18n).

## Design rules

Before adding or changing any page or component, read `DESIGN.md` (palette, type, grid, image and accessibility rules, new-page checklist) and follow it.

## Architecture

- **Content collection** (`src/content.config.ts`): `blog` collection loaded via `glob` from `src/content/blog/**/*.{md,mdx}`. Frontmatter requires `title`, `description`, `pubDate`; optional `updatedDate`, `category` (shown on cards and post headers, default "Note"), `heroImage` (local image under `src/assets/`, rendered grayscale). Posts failing the schema break the build.
- **Routing**: `src/pages/blog/[...slug].astro` generates one page per post (`post.id` slug) through `src/layouts/BlogPost.astro` and passes the newer neighbour for the "Next note" link. `rss.xml.js` builds the feed from the same collection. Pages: `/`, `/blog/` (archive), `/about`.
- **Design ("Swiss Editorial")**: tokens and prose styles live in `src/styles/global.css` (paper/ink/amber palette, one accent). Pages sit in a centred 1240px frame with hairline rules (`BaseLayout.astro`). Home sections are in `src/components/home/` (Hero, About, LatestNotes, TrailCTA); `NoteCard.astro` renders notes everywhere; `Logo.astro` and `Contours.astro` are inline SVGs. No client JS except a tiny script that opens the post table of contents on wide screens.
- **Fonts**: Anton, Inter and Caveat through Astro's `fonts` config with the Google provider (downloaded at build time), exposed as `--f-anton`, `--f-inter`, `--f-caveat` and wrapped by `--font-display/body/hand`.
- **Still to fill in**: GitHub/LinkedIn footer links (removed until URLs exist; TODO in Footer.astro), the Now page content and its nav link (`now.astro`, hidden/noindex until filled), and the About copy in `about.astro` (draft text). `spare-ridge-trail.jpg` in `src/assets/` is reserved for a future post. Posts need `category` to be one of `career|systems|craft|building|mind` (`src/lib/categories.ts`); category pages and the Trails list are generated from it.
- **Site-wide config**: `SITE_TITLE` ("The Mindtrail") / `SITE_DESCRIPTION` in `src/consts.ts`; `site` in `astro.config.mjs` is `https://themindtrail.com`. Default social preview image is `src/assets/share-card.png` (set in `BaseHead.astro`); post images go in `public/images/`.
- **Deploy**: pushes to `main` trigger a Cloudflare Workers build (Git-connected) running `npm run build` then `npx wrangler deploy`; `wrangler.jsonc` serves `dist/` as static assets. The domain `themindtrail.com` is attached to the Worker `redesign-your-career`.
