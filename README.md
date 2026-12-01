# The Mind Trail

Source for [themindtrail.com](https://themindtrail.com), a personal site built with [Astro](https://astro.build).

## Writing a post

Add a Markdown file to `src/content/blog/` with this frontmatter, then push to `main`:

```md
---
title: 'Post title'
description: 'One-line summary'
pubDate: 'Nov 30 2026'
---
```

Put images in `public/images/` and reference them as `/images/name.png`.

## Commands

| Command           | What it does                      |
| :---------------- | :-------------------------------- |
| `npm install`     | Install dependencies              |
| `npm run dev`     | Start the dev server              |
| `npm run build`   | Build the site to `./dist/`       |
| `npm run preview` | Preview the production build      |

## Deployment

Pushing to `main` triggers a Cloudflare Workers build (`npm run build`, then `npx wrangler deploy`, which serves `dist/` as static assets per `wrangler.jsonc`). Set `NODE_VERSION=22` in the build environment.
