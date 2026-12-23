-- The game server a clan plays on. Null until someone says.
ALTER TABLE clans ADD COLUMN server INTEGER CHECK (server BETWEEN 1 AND 9999);
