-- One document per signed-in owner (the Access email). `version` is bumped on every save so two devices
-- cannot overwrite each other silently; the client merges on conflict (see src/scripts/planner/merge.ts).
CREATE TABLE IF NOT EXISTS planner_docs (
  owner      TEXT PRIMARY KEY,
  version    INTEGER NOT NULL,
  doc        TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);
