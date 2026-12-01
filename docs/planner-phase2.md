# Planner — Phase 2: sync across devices

Phase 1 keeps the plan in the browser (`localStorage`, key `mindtrail.planner.v1`). Phase 2 lets the site owner see the
same plan on a phone and a laptop. It is **opt-in and owner-only**: the planner stays public and local for everyone
else, and nothing changes for them.

## How it works

```
/planner/ (static, public)  ──fetch──▶  /api/planner  (Worker route, prerender = false)
                                          │  1. verify the Cloudflare Access login token (src/lib/access.ts)
                                          ▼
                                       D1 `planner_docs`: one JSON document per owner email, with a `version`
```

- **Adapter:** `@astrojs/cloudflare`. Pages stay prerendered; only `src/pages/api/*` runs on the Worker. The build
  output is now `dist/client` (static files) and `dist/server` (Worker); `wrangler deploy` finds them through
  `.wrangler/deploy/config.json`, which the build writes. `session: false` keeps the adapter from adding a KV binding.
- **Login:** Cloudflare Access protects `themindtrail.com/api/*` only (one-time PIN to the owner's email). The Worker
  does not trust the plain email header; it verifies the signed `cf-access-jwt-assertion` token (signature, issuer,
  audience, expiry) and uses the email inside it as the owner. With `ACCESS_TEAM_DOMAIN` / `ACCESS_AUD` empty, every
  API call answers 401.
- **Conflicts:** `PUT { baseVersion, doc }` writes only if nobody saved since `baseVersion`; otherwise 409 with the
  current copy. The browser then merges (`src/scripts/planner/merge.ts`) and retries. Per task/block the newest
  `updatedAt` wins; deletions are kept as tombstones (id → time) so a deleted item does not come back from another
  device; blocks belong to one day, so the newer day wins. Font and ink stay per device.
- **Client:** `src/scripts/planner/sync.ts`. Syncs on load, 1.5 s after a change, when the tab becomes visible, when the
  browser goes online and every minute. Status shows next to "Saved only in this browser": "Synced · 10:32",
  "Offline · will sync" or a "Sign in to sync" link.

## Turning it on (one-time)

1. **Cloudflare dashboard → Zero Trust**: enable it (choose a team name; the free plan covers up to 50 users).
2. **Access → Applications → Add → Self-hosted**: domain `themindtrail.com`, path `api/*`. Policy: Allow, Emails =
   the owner's address. Login method: One-time PIN.
3. Copy the application's **AUD tag** and the **team domain** (`https://<team>.cloudflareaccess.com`) into the `vars` of
   `wrangler.jsonc` (`ACCESS_AUD`, `ACCESS_TEAM_DOMAIN`), commit and push.
4. The D1 database `mindtrail-planner` and its table already exist (`migrations/0001_planner.sql`).
5. On each device open `https://themindtrail.com/planner/?sync` once. It switches sync on for that browser and shows
   "Sign in to sync"; enter the emailed code. After that the status shows "Synced".

## Notes

- Only `/api/*` is behind Access. Add any new API route under `/api/` or it is public.
- The first device to sync pushes its plan. A device that still shows the untouched example tasks adopts the saved plan
  instead of merging, so the examples are not duplicated.
- Tombstones older than 30 days are dropped; a device offline for longer can bring back something deleted elsewhere.
- Local checks: `npm test` covers the merge rules and the token verification; the Worker route itself is only
  exercised on the deployed site (it needs a real Access login).
