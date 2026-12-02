# The Mind Trail

Source for [themindtrail.com](https://themindtrail.com), a personal site built with [Astro](https://astro.build) and
hosted on Cloudflare Workers. It has notes, projects, a public planner, a signed-in private area (planner sync,
Expeditions, export) and a public Expeditions page.

## Writing a note

Add a Markdown file to `src/content/blog/`, then push to `main`:

```md
---
title: 'Note title'
description: 'One-line summary.'
pubDate: 'Nov 30 2026'
category: 'career' # career | systems | craft | building | mind
---
```

Optional fields: `accent` (a word in the title shown in cobalt), `cover` / `coverCard` / `coverAlt` / `ogImage`
(magazine cover, card picture and share image), `project` (links the note to a project), `draft: true` (hidden
everywhere until you remove it). Put images in `src/assets/` (or `public/images/`) and use them from the note. The build
fails if a note still has an Obsidian `![[…]]` embed.

## Adding a project

One file in `src/content/projects/`: see `docs/adding-a-project.md`.

## Private area

Sign in at `/me/` (Cloudflare Access with Google). Setup, the database, the export and how to restore from a backup are
in `docs/private-area-setup.md`; the original plan is `docs/expeditions-spec.md`.

## Commands

| Command             | What it does                                                   |
| :------------------ | :------------------------------------------------------------- |
| `npm install`       | Install dependencies                                           |
| `npm run dev`       | Start the dev server                                           |
| `npm run build`     | Build the site (and the Worker) into `./dist/`                 |
| `npm run preview`   | Preview the production build                                   |
| `npm test`          | Run the tests (build first: one test reads `dist/`)            |
| `npx astro check`   | Type check                                                     |

Local development of the private area needs a `.dev.vars` file with `DEV_USER_EMAIL=you@example.com` and a local
database (`npx wrangler d1 migrations apply mindtrail-planner --local`). Demo data: `node scripts/seed-local.mjs` and
`node scripts/seed-expeditions-local.mjs` (they refuse anything but localhost).

## Deployment

Pushing to `main` triggers a Cloudflare Workers build (`npm run build`, then `npx wrangler deploy`). Merge with a merge
commit (`git merge --no-ff`), not a fast-forward: Cloudflare skips a commit it has already built as a branch preview.
Set `NODE_VERSION=22` in the build environment.
