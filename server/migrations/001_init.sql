-- Accounts and sessions live in the sign-in library's own tables ("user", "session",
-- "account", "verification"), created by server/migrate.ts before this runs.

CREATE TABLE clans (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  tag TEXT NOT NULL DEFAULT '',
  tech JSONB NOT NULL DEFAULT '{"actions":{},"days":{}}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  clan_id UUID NOT NULL REFERENCES clans(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('owner', 'leader', 'member')),
  joined_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (clan_id, user_id)
);
CREATE INDEX members_user ON members (user_id);
-- A clan has one owner at most.
CREATE UNIQUE INDEX members_one_owner ON members (clan_id) WHERE role = 'owner';

CREATE TABLE resources (
  member_id UUID PRIMARY KEY REFERENCES members(id) ON DELETE CASCADE,
  data JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE invites (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  clan_id UUID NOT NULL REFERENCES clans(id) ON DELETE CASCADE,
  code TEXT NOT NULL UNIQUE,
  created_by UUID REFERENCES members(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ NOT NULL,
  uses INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX invites_clan ON invites (clan_id);

CREATE TABLE wars (
  clan_id UUID NOT NULL REFERENCES clans(id) ON DELETE CASCADE,
  start DATE NOT NULL,
  opponent TEXT NOT NULL DEFAULT '',
  days JSONB NOT NULL DEFAULT '{}',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (clan_id, start)
);

CREATE TABLE plans (
  clan_id UUID NOT NULL REFERENCES clans(id) ON DELETE CASCADE,
  start DATE NOT NULL,
  day SMALLINT NOT NULL CHECK (day BETWEEN 1 AND 5),
  plan JSONB NOT NULL,
  created_by UUID REFERENCES members(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (clan_id, start, day)
);
