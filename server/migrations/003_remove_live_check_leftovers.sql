-- The first check of the live site couldn't delete its own test clan and account.
-- example.com addresses never belong to a real person.
DELETE FROM clans WHERE id IN (
  SELECT m.clan_id FROM members m JOIN "user" u ON u.id = m.user_id
  WHERE m.role = 'owner' AND u.email LIKE 'live-check-owner-%@example.com'
);
DELETE FROM "user" WHERE email LIKE 'live-check-%@example.com';
