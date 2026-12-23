ALTER TABLE wars ADD COLUMN opponent_game_id TEXT;
CREATE INDEX wars_opponent_game ON wars (opponent_game_id) WHERE opponent_game_id IS NOT NULL;
ALTER TABLE game_cache DROP CONSTRAINT game_cache_kind_check, ADD CHECK (kind IN ('clan', 'player', 'lineup'));
ALTER TABLE game_jobs DROP CONSTRAINT game_jobs_kind_check, ADD CHECK (kind IN ('clan', 'player', 'lineup'));
