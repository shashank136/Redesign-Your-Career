# Planner sync (superseded)

The first planner sync (one JSON document per owner in the `planner_docs` table, behind `/planner/?sync` and
`/api/planner`) has been replaced by the signed-in planner at `/me/planner/`; see `docs/private-area-setup.md`
("Phase 2") and `docs/expeditions-spec.md`.

What is left of the old design:

- The table `planner_docs` still holds the last synced copy. `/me/planner/` offers it once, on a fresh account, as
  "My earlier synced copy". Dropping the table is a separate decision for the owner.
- The old Access application "Mindtrail planner sync" no longer protects anything the code serves. It can be deleted
  in the dashboard (Zero Trust, Access, Applications) once `/me/planner/` is live.
