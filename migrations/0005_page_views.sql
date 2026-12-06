-- The site's own page-view counter (/api/hit), read by /me/analytics. No network address is stored: `visitor` is a
-- one-way hash of address + browser + a salt that changes every UTC day and is deleted the next day, so a visitor can
-- be told apart only within one day and never traced back.
CREATE TABLE IF NOT EXISTS page_views (
  id       TEXT PRIMARY KEY,           -- random per page view, made by the browser; the "leave" ping updates the row
  ts       INTEGER NOT NULL,           -- milliseconds since 1970 (UTC)
  day      TEXT NOT NULL,              -- UTC date, YYYY-MM-DD
  visitor  TEXT NOT NULL,              -- daily hash, see above
  path     TEXT NOT NULL,
  country  TEXT NOT NULL DEFAULT '',   -- two-letter code from Cloudflare
  device   TEXT NOT NULL DEFAULT '',   -- mobile | tablet | desktop
  os       TEXT NOT NULL DEFAULT '',
  referrer TEXT NOT NULL DEFAULT '',   -- host of the site the visitor came from, '' for direct or internal
  seconds  INTEGER NOT NULL DEFAULT 0  -- time the page was visible, capped at 30 minutes
);
CREATE INDEX IF NOT EXISTS page_views_ts ON page_views (ts);
CREATE INDEX IF NOT EXISTS page_views_day_visitor ON page_views (day, visitor);

-- One salt per UTC day for the visitor hash; older ones are deleted as soon as a new day starts.
CREATE TABLE IF NOT EXISTS hit_salts (
  day  TEXT PRIMARY KEY,
  salt TEXT NOT NULL
);
