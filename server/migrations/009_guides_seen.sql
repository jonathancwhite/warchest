-- Which page guides someone has been through. It follows the account, so they don't come back on another device.
CREATE TABLE guides_seen (
  user_id TEXT NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  guide TEXT NOT NULL,
  seen_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, guide)
);
