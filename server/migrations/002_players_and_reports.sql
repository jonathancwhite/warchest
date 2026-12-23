-- A leader can add a player who has no account yet. The player's row is theirs once they join under that name.
ALTER TABLE members ALTER COLUMN user_id DROP NOT NULL;

-- Who filled in the numbers, when it wasn't the member.
ALTER TABLE resources ADD COLUMN updated_by UUID REFERENCES members(id) ON DELETE SET NULL;
