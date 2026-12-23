-- A clan and its players can be tied to their records on forgemaster.pro.
ALTER TABLE clans ADD COLUMN game_id TEXT, ADD COLUMN game_seen_at TIMESTAMPTZ;
ALTER TABLE members ADD COLUMN game_id TEXT;
CREATE UNIQUE INDEX members_game_id ON members (clan_id, game_id);

-- The last copy of everything read from there. Pages always answer from here.
CREATE TABLE game_cache (
  kind TEXT NOT NULL CHECK (kind IN ('clan', 'player')),
  id TEXT NOT NULL,
  -- Null when there is nothing under this id.
  data JSONB,
  fetched_at TIMESTAMPTZ NOT NULL,
  PRIMARY KEY (kind, id)
);

-- What is waiting to be read. One row for each thing, however many people ask for it.
CREATE TABLE game_jobs (
  kind TEXT NOT NULL CHECK (kind IN ('clan', 'player')),
  id TEXT NOT NULL,
  priority SMALLINT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL,
  run_after TIMESTAMPTZ NOT NULL,
  locked_until TIMESTAMPTZ,
  attempts INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (kind, id)
);

-- One row for every read, so every copy of the server counts against the same limit.
CREATE TABLE game_reads (at TIMESTAMPTZ NOT NULL);
CREATE INDEX game_reads_at ON game_reads (at);
CREATE TABLE game_state (
  id SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  paused_until TIMESTAMPTZ,
  failures INTEGER NOT NULL DEFAULT 0
);
INSERT INTO game_state DEFAULT VALUES;
