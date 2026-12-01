---
title: 'Why I built my own planner'
description: 'A small planner for this site: sort tasks by urgent and important, then block the day. No account, saved in your browser.'
pubDate: 'Nov 30 2026'
category: 'building'
project: 'planner'
# DRAFT: the text is a starting point for the owner to rewrite in his own voice. Set draft to false to publish.
draft: true
---

Every planning app I tried wanted an account, sent notifications, or looked nothing like the paper notebook I actually use. So I built a small one for this site.

It does two things. First, it sorts tasks by urgent vs important, the four-box matrix, and I star the three that matter today. Then it drags those onto a day timeline. Estimates get a 1.5× buffer by default, because my estimates are always optimistic.

The text shows in handwriting fonts, and you can print it, filled in or blank, if you'd rather work on paper.

**How it's built:** plain TypeScript inside an Astro page, data in the browser's localStorage, no server. That's Phase 1.

**What's next:** syncing between my laptop and phone. Plan: Cloudflare D1 for storage and Cloudflare Access for sign-in, so it stays free and I don't write any auth code.

**What I learned:** _(to write)_

> **Try it:** [themindtrail.com/planner →](/planner/)
> **The project page:** [Planner →](/projects/planner/)
