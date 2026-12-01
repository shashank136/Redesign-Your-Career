# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

Astro 7 blog starter (Node >=22.23.4). No test or lint tooling is configured.

- `npm run dev` — dev server. Per AGENTS.md, start it in background mode: `astro dev --background`; manage with `astro dev stop|status|logs`.
- `npm run build` — production build to `dist/`
- `npm run preview` — serve the built site

Astro docs: https://docs.astro.build (AGENTS.md links guides for routing, components, content collections, styling, i18n).

## Architecture

- **Content collection** (`src/content.config.ts`): `blog` collection loaded via `glob` from `src/content/blog/**/*.{md,mdx}`. Frontmatter schema requires `title`, `description`, `pubDate`; optional `updatedDate`, `heroImage` (validated via Astro's `image()` helper, so it must be a local asset path, e.g. under `src/assets/`). Posts failing the schema break the build.
- **Routing**: `src/pages/blog/[...slug].astro` statically generates one page per post using `post.id` as the slug, renders it through `src/layouts/BlogPost.astro`. `rss.xml.js` builds the feed from the same collection and links to `/blog/${post.id}/`. The home page and `/blog/` list both render `src/components/PostList.astro`; pages share `src/layouts/Base.astro`. The nav calls `/blog/` "Engineering", but the URL stays `/blog/`.
- **Site-wide config**: `SITE_TITLE` ("The Mind Trail") / `SITE_DESCRIPTION` in `src/consts.ts` (used by RSS and head tags); `site` in `astro.config.mjs` is `https://themindtrail.com` and feeds canonical URLs, sitemap, and RSS. The default social preview image is `src/assets/share-card.png` (set in `BaseHead.astro`); post images go in `public/images/`.
- **Deploy**: pushes to `main` trigger a Cloudflare Workers build (Workers Builds, Git-connected) that runs `npm run build` then `npx wrangler deploy`; `wrangler.jsonc` serves `dist/` as static assets. The domain `themindtrail.com` is attached to the Worker `redesign-your-career`.
- Every page title uses `src/components/PageHeader.astro` (eyebrow, h1 with optional `<em>` accent word, lede). Post pages get an "On this page" table of contents built from `##`/`###` headings (`BlogPost.astro`).
- **Integrations** (`astro.config.mjs`): MDX, sitemap, and Astro's `fonts` API with a local Atkinson font (`src/assets/fonts/`, exposed as `--font-atkinson`).
- Shared head/SEO markup is in `src/components/BaseHead.astro`; global styles in `src/styles/global.css`.
