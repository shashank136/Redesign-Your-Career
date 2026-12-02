-- Expeditions (docs/expeditions-spec.md, Phase 3). Habit sessions are not stored here: a session is a time block
-- (table `blocks`, column expedition_id) marked done. Everything is private until the owner publishes an ended expedition.
CREATE TABLE IF NOT EXISTS expeditions (
  id            TEXT PRIMARY KEY,
  user_id       TEXT NOT NULL,
  slug          TEXT NOT NULL,
  title         TEXT NOT NULL,
  track         TEXT NOT NULL CHECK (track IN ('body','brain','build')),
  goal          TEXT NOT NULL DEFAULT '',
  why           TEXT NOT NULL DEFAULT '',
  start_date    TEXT NOT NULL,
  months        INTEGER NOT NULL,
  end_date      TEXT NOT NULL,
  routine_json  TEXT NOT NULL DEFAULT '[]',   -- [{when, what, minutes}]
  metric_name   TEXT,
  metric_unit   TEXT,
  metric_start  REAL,
  metric_target REAL,
  status        TEXT NOT NULL DEFAULT 'running' CHECK (status IN ('running','ended')),
  published     INTEGER NOT NULL DEFAULT 0,
  published_at  TEXT,
  review_md     TEXT,
  updated_at    TEXT NOT NULL,
  UNIQUE (user_id, slug)
);

CREATE TABLE IF NOT EXISTS weekly_logs (
  id             TEXT PRIMARY KEY,
  expedition_id  TEXT NOT NULL,
  week           INTEGER NOT NULL,
  week_start     TEXT NOT NULL,
  did_md         TEXT NOT NULL DEFAULT '',
  slipped_md     TEXT NOT NULL DEFAULT '',
  worked_md      TEXT NOT NULL DEFAULT '',
  lesson         TEXT NOT NULL DEFAULT '',
  next_focus_json TEXT NOT NULL DEFAULT '[]', -- up to 3 strings
  metric_value   REAL,
  hidden         INTEGER NOT NULL DEFAULT 0,
  status         TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','saved')),
  updated_at     TEXT NOT NULL,
  UNIQUE (expedition_id, week)
);
CREATE INDEX IF NOT EXISTS weekly_logs_exp_week ON weekly_logs (expedition_id, week);
CREATE INDEX IF NOT EXISTS blocks_expedition_day ON blocks (expedition_id, day);
