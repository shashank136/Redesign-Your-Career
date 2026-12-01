# Planner — Phase 2: sync across devices (not built yet)

Phase 1 (shipped) keeps the plan in the browser (`localStorage`, key `mindtrail.planner.v1`). Phase 2 adds a login and
a small database so the planner on a phone shows what was written on a laptop. Nothing here is implemented; this is
the plan, ready for later.

## Architecture

Planner page → **Cloudflare Access** (one-time-PIN email login, free under 50 users; protects `/planner*` and
`/api/*`) → **Astro API route on the Worker** (`@astrojs/cloudflare` adapter, `export const prerender = false` on the
API routes only, so every other page stays prerendered) → **Cloudflare D1** (binding `DB`).

## Steps

1. `npx astro add cloudflare` (keep the other pages static).
2. `npx wrangler d1 create mindtrail-planner`; add a `d1_databases` binding `DB` to `wrangler.jsonc`.
3. Add the migration `migrations/0001_planner.sql` with the `tasks` and `blocks` tables below (owner = the Access
   email, `updated_at` for last-write-wins).
4. Add `src/pages/api/tasks.ts` and `src/pages/api/blocks.ts`: GET (by owner), PUT (upsert only when the incoming
   `updated_at` is newer), DELETE. Take the owner from the `cf-access-authenticated-user-email` header and reject the
   request if it is missing.
5. Client: keep `localStorage` as the offline cache. On load, GET and merge by `updatedAt`. On change, PUT (debounced,
   retry with backoff). Show "Synced · just now" or "Offline — will sync" in the planner bar.
6. Cloudflare dashboard → Zero Trust → Access → add a self-hosted application for `themindtrail.com/planner*` and
   `/api/*`, with a policy that allows only the owner's email.

## Notes for whoever builds it

- The Phase 1 data model already carries what sync needs: every `Task` and `Block` has `updatedAt`, ids are UUIDs, and
  `PlannerState.version` plus `migrate()` in `src/scripts/planner/store.ts` give a place to change the shape safely.
- Deleting needs a way to sync: either a `deleted_at` column (soft delete) or a tombstone list, otherwise a deleted
  item comes back from the other device on the next merge.
- `PlannerState.day` and `blocks` belong to one local day; decide whether blocks are stored per day (`day` column) or
  only for today.
- Cloudflare Access only protects the paths you list. Add `/api/*`, or anyone could call the API directly.

## Schema (`migrations/0001_planner.sql`)

```sql
-- D1 tables for the planner
CREATE TABLE tasks (
  id         TEXT PRIMARY KEY,
  owner      TEXT NOT NULL,          -- email from Cloudflare Access
  quadrant   TEXT NOT NULL CHECK (quadrant IN ('do','plan','hand','drop')),
  text       TEXT NOT NULL,
  est_min    INTEGER DEFAULT 0,
  starred    INTEGER DEFAULT 0,
  done       INTEGER DEFAULT 0,
  updated_at INTEGER NOT NULL
);
CREATE TABLE blocks (
  id TEXT PRIMARY KEY, owner TEXT NOT NULL, day TEXT NOT NULL,
  task_id TEXT, text TEXT NOT NULL, start_min INTEGER, dur_min INTEGER,
  updated_at INTEGER NOT NULL
);
```

## API route sketch (`src/pages/api/tasks.ts`)

```ts
import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
export const prerender = false; // this route runs on the Worker

// Cloudflare Access puts the signed-in email in this header
const owner = (req: Request) => req.headers.get('cf-access-authenticated-user-email') ?? '';

export const GET: APIRoute = async ({ request }) => {
  const { results } = await env.DB.prepare('SELECT * FROM tasks WHERE owner = ?')
    .bind(owner(request))
    .all();
  return Response.json(results);
};

export const PUT: APIRoute = async ({ request }) => {
  const t = await request.json();
  await env.DB.prepare(
    `INSERT INTO tasks (id, owner, quadrant, text, est_min, starred, done, updated_at)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)
     ON CONFLICT(id) DO UPDATE SET quadrant=?3, text=?4, est_min=?5,
       starred=?6, done=?7, updated_at=?8 WHERE excluded.updated_at > tasks.updated_at`,
  )
    .bind(t.id, owner(request), t.q, t.text, t.estMin, +t.star, +t.done, t.updatedAt)
    .run();
  return new Response(null, { status: 204 });
};
```

The prototype's sketch bound `Date.now()` as `updated_at`; use the client's `updatedAt` instead, or last-write-wins
compares the wrong clocks. Add the same owner check and validation to every route.

## `wrangler.jsonc` (after `astro add cloudflare`)

```jsonc
{
  "name": "mindtrail",
  "main": "dist/_worker.js/index.js",
  "compatibility_date": "2026-11-30",
  "assets": { "directory": "./dist", "binding": "ASSETS" },
  "d1_databases": [
    { "binding": "DB", "database_name": "mindtrail-planner",
      "database_id": "<from: npx wrangler d1 create mindtrail-planner>" }
  ]
}
```

The current `wrangler.jsonc` serves `dist/` as static assets only; switching to a Worker entry (`main`) changes how the
site deploys, so test it on a branch first.
