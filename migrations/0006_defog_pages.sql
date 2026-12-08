-- Defog (/me/defog/): the signed-in owner's pages, one per local calendar day (YYYY-MM-DD, worked out in the browser),
-- mirroring the browser copy (localStorage mindtrail.defog.v1). updated_at is an ISO timestamp; the newest wins.
-- Deviation from the Defog spec's table: `deleted`. A deleted page stays as a marker row with empty text, so a device
-- that still has the old page can't bring it back (the same approach as tasks and blocks in 0003).
CREATE TABLE IF NOT EXISTS defog_pages (
  user_id    TEXT NOT NULL,
  day        TEXT NOT NULL,
  text       TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted    INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, day)
);
