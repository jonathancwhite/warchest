-- The game's pictures of eggs and skills. Kept here because the art isn't ours to put in the repository.
CREATE TABLE pictures (
  name TEXT PRIMARY KEY,
  type TEXT NOT NULL,
  bytes BYTEA NOT NULL,
  saved_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
