-- People who sign in to /me. One row per Google account (the email from the Cloudflare Access token).
-- Every later table carries user_id, so more people can be added without a rebuild.
CREATE TABLE IF NOT EXISTS users (
  id         TEXT PRIMARY KEY,
  email      TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL
);
