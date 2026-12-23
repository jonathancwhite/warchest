-- A clan always has an owner. members_one_owner keeps it to one at most, and this keeps it to one at least,
-- whatever happens at the same moment (someone leaving while they are made the owner, for one).
CREATE FUNCTION clan_needs_owner() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM clans WHERE id = OLD.clan_id)
     AND NOT EXISTS (SELECT 1 FROM members WHERE clan_id = OLD.clan_id AND role = 'owner') THEN
    RAISE EXCEPTION 'A clan needs an owner';
  END IF;
  RETURN NULL;
END $$;

-- Checked when the change is saved, so handing over and deleting a whole clan both go through.
CREATE CONSTRAINT TRIGGER members_keep_owner AFTER UPDATE OR DELETE ON members
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW WHEN (OLD.role = 'owner') EXECUTE FUNCTION clan_needs_owner();
