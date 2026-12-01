-- Signed-in planner: one row per task and per time block, tagged with the owner (user_id) and the local calendar day
-- (YYYY-MM-DD, worked out in the browser). Every day is kept.
-- Deviations from docs/expeditions-spec.md: `deleted` (a deletion is a row marker so other devices drop the item too),
-- `star_at` (keeps the top-3 order) on tasks, and `sort` holds the task's creation time. updated_at is an ISO timestamp.
CREATE TABLE IF NOT EXISTS tasks (
  id         TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL,
  day        TEXT NOT NULL,
  quadrant   TEXT NOT NULL CHECK (quadrant IN ('do','plan','hand','drop')),
  text       TEXT NOT NULL,
  est_min    INTEGER NOT NULL DEFAULT 0,
  starred    INTEGER NOT NULL DEFAULT 0,
  star_at    INTEGER,
  done       INTEGER NOT NULL DEFAULT 0,
  sort       INTEGER NOT NULL DEFAULT 0,
  deleted    INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS tasks_user_day ON tasks (user_id, day);

CREATE TABLE IF NOT EXISTS blocks (
  id            TEXT PRIMARY KEY,
  user_id       TEXT NOT NULL,
  day           TEXT NOT NULL,
  start_min     INTEGER NOT NULL,
  end_min       INTEGER NOT NULL,
  label         TEXT NOT NULL,
  task_id       TEXT,
  expedition_id TEXT,            -- set in the Expeditions phase
  done          INTEGER NOT NULL DEFAULT 0,
  deleted       INTEGER NOT NULL DEFAULT 0,
  updated_at    TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS blocks_user_day ON blocks (user_id, day);
