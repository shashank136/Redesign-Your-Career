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
- **Routing**: `src/pages/blog/[...slug].astro` statically generates one page per post using `post.id` as the slug, renders it through `src/layouts/BlogPost.astro`. `rss.xml.js` builds the feed from the same collection and links to `/blog/${post.id}/`. Index/about pages are in `src/pages/`.
- **Site-wide config**: `SITE_TITLE` / `SITE_DESCRIPTION` in `src/consts.ts` (used by RSS and head tags); `site` URL in `astro.config.mjs` is still the placeholder `https://example.com` and feeds canonical URLs, sitemap, and RSS.
- **Integrations** (`astro.config.mjs`): MDX, sitemap, and Astro's `fonts` API with a local Atkinson font (`src/assets/fonts/`, exposed as `--font-atkinson`).
- Shared head/SEO markup is in `src/components/BaseHead.astro`; global styles in `src/styles/global.css`.
