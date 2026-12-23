import type pg from "pg";
import type { ClanRow, InviteRow, MemberRow, PlanRow, ResourceRow, Store, WarRow } from "./store.js";

const CLAN = 'id, name, tag, server, tech, game_id AS "gameId"';
const MEMBER = 'id, clan_id AS "clanId", user_id AS "userId", name, role, joined_at AS "joinedAt", game_id AS "gameId"';
const INVITE = 'id, clan_id AS "clanId", code, created_at AS "createdAt", expires_at AS "expiresAt", uses';

export function pgStore(pool: pg.Pool): Store {
  const all = async <T extends pg.QueryResultRow>(sql: string, args: unknown[] = []) => (await pool.query<T>(sql, args)).rows;
  const one = async <T extends pg.QueryResultRow>(sql: string, args: unknown[] = []) => (await all<T>(sql, args))[0] ?? null;

  async function inTransaction<T>(work: (client: pg.PoolClient) => Promise<T>): Promise<T> {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const result = await work(client);
      await client.query("COMMIT");
      return result;
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  return {
    createClan: ({ name, tag, server, userId, playerName }) =>
      inTransaction(async (client) => {
        const { rows } = await client.query<ClanRow>(`INSERT INTO clans (name, tag, server) VALUES ($1, $2, $3) RETURNING ${CLAN}`, [name, tag, server]);
        await client.query("INSERT INTO members (clan_id, user_id, name, role) VALUES ($1, $2, $3, 'owner')", [rows[0].id, userId, playerName]);
        return rows[0];
      }),
    clan: (id) => one<ClanRow>(`SELECT ${CLAN} FROM clans WHERE id = $1`, [id]),
    async updateClan(id, patch) {
      await pool.query(
        "UPDATE clans SET name = COALESCE($2, name), tag = COALESCE($3, tag), tech = COALESCE($4, tech), server = CASE WHEN $5 THEN $6 ELSE server END WHERE id = $1",
        [id, patch.name ?? null, patch.tag ?? null, patch.tech ? JSON.stringify(patch.tech) : null, patch.server !== undefined, patch.server ?? null],
      );
    },
    async fillServer(id, server) {
      await pool.query("UPDATE clans SET server = $2 WHERE id = $1 AND server IS NULL", [id, server]);
    },
    async deleteClan(id) {
      await pool.query("DELETE FROM clans WHERE id = $1", [id]);
    },
    async guidesSeen(userId) {
      return (await pool.query<{ guide: string }>("SELECT guide FROM guides_seen WHERE user_id = $1", [userId])).rows.map((r) => r.guide);
    },
    async sawGuide(userId, guide) {
      await pool.query("INSERT INTO guides_seen (user_id, guide) VALUES ($1, $2) ON CONFLICT DO NOTHING", [userId, guide]);
    },
    async clansFor(userId) {
      const rows = await all<ClanRow & { role: MemberRow["role"]; members: number }>(
        `SELECT c.id, c.name, c.tag, c.server, c.tech, c.game_id AS "gameId", m.role,
                (SELECT count(*)::int FROM members x WHERE x.clan_id = c.id) AS members
         FROM members m JOIN clans c ON c.id = m.clan_id WHERE m.user_id = $1 ORDER BY m.joined_at`,
        [userId],
      );
      return rows.map(({ role, members, ...clan }) => ({ clan, role, members }));
    },

    members: (clanId) => all<MemberRow>(`SELECT ${MEMBER} FROM members WHERE clan_id = $1 ORDER BY joined_at, id`, [clanId]),
    memberByUser: (clanId, userId) =>
      one<MemberRow>(`SELECT ${MEMBER} FROM members WHERE clan_id = $1 AND user_id = $2`, [clanId, userId]),
    addPlayers: (clanId, names, max) =>
      inTransaction(async (client) => {
        await client.query("SELECT 1 FROM clans WHERE id = $1 FOR UPDATE", [clanId]);
        const { rows } = await client.query<{ name: string }>("SELECT lower(name) AS name FROM members WHERE clan_id = $1", [clanId]);
        const taken = new Set(rows.map((row) => row.name));
        const fresh = names.filter((name) => !taken.has(name.toLowerCase()) && taken.add(name.toLowerCase()));
        if (rows.length + fresh.length > max) return "full" as const;
        await client.query("INSERT INTO members (clan_id, name, role) SELECT $1, n, 'member' FROM unnest($2::text[]) n", [clanId, fresh]);
        return "ok" as const;
      }),
    join: (invite, userId, playerName, max) =>
      inTransaction(async (client) => {
        // Lock the clan so two people can't both take the last place.
        await client.query("SELECT 1 FROM clans WHERE id = $1 FOR UPDATE", [invite.clanId]);
        const used = await client.query("UPDATE invites SET uses = uses + 1 WHERE id = $1 AND expires_at > now()", [invite.id]);
        if (!used.rowCount) return "gone" as const;
        const claimed = await client.query(
          `UPDATE members SET user_id = $2 WHERE id = (
             SELECT id FROM members WHERE clan_id = $1 AND user_id IS NULL AND lower(name) = lower($3) LIMIT 1
           ) AND NOT EXISTS (SELECT 1 FROM members WHERE clan_id = $1 AND user_id = $2)`,
          [invite.clanId, userId, playerName],
        );
        if (claimed.rowCount) return "ok" as const;
        const { rows } = await client.query<{ n: number }>("SELECT count(*)::int AS n FROM members WHERE clan_id = $1", [invite.clanId]);
        if (rows[0].n >= max) {
          await client.query("UPDATE invites SET uses = uses - 1 WHERE id = $1", [invite.id]);
          return "full" as const;
        }
        await client.query(
          "INSERT INTO members (clan_id, user_id, name, role) VALUES ($1, $2, $3, 'member') ON CONFLICT (clan_id, user_id) DO NOTHING",
          [invite.clanId, userId, playerName],
        );
        return "ok" as const;
      }),
    async updateMember(id, patch) {
      // The owner's role only changes by handing the clan over.
      const { rowCount } = await pool.query("UPDATE members SET name = COALESCE($2, name), role = COALESCE($3, role) WHERE id = $1 AND ($3::text IS NULL OR role <> 'owner')", [
        id,
        patch.name ?? null,
        patch.role ?? null,
      ]);
      return Boolean(rowCount);
    },
    async removeMember(id, roles) {
      const { rowCount } = await pool.query("DELETE FROM members WHERE id = $1 AND role = ANY($2::text[])", [id, roles]);
      return Boolean(rowCount);
    },
    transferOwner: (clanId, fromId, toId) =>
      inTransaction(async (client) => {
        // One change at a time. Someone who stopped being the owner, or just left, stops it before anything changes.
        await client.query("SELECT 1 FROM clans WHERE id = $1 FOR UPDATE", [clanId]);
        const { rows } = await client.query<{ id: string }>(
          "SELECT id FROM members WHERE clan_id = $1 AND ((id = $2 AND role = 'owner') OR (id = $3 AND user_id IS NOT NULL)) FOR UPDATE",
          [clanId, fromId, toId],
        );
        if (rows.length !== 2) return false;
        await client.query("UPDATE members SET role = 'leader' WHERE id = $1", [fromId]);
        await client.query("UPDATE members SET role = 'owner' WHERE id = $1", [toId]);
        return true;
      }),

    linkClan: (id, gameId) =>
      inTransaction(async (client) => {
        await client.query("UPDATE clans SET game_id = $2, game_seen_at = now() WHERE id = $1", [id, gameId]);
        if (gameId === null) await client.query("UPDATE members SET game_id = NULL WHERE clan_id = $1", [id]);
      }),
    async sawGame(clanId) {
      await pool.query("UPDATE clans SET game_seen_at = now() WHERE id = $1 AND (game_seen_at IS NULL OR game_seen_at < now() - interval '10 minutes')", [clanId]);
    },
    async linkMember(clanId, memberId, gameId) {
      try {
        await pool.query("UPDATE members SET game_id = $3 WHERE clan_id = $1 AND id = $2", [clanId, memberId, gameId]);
        return true;
      } catch (error) {
        if ((error as { code?: string }).code === "23505") return false;
        throw error;
      }
    },
    addFromGame: (clanId, players, max) =>
      inTransaction(async (client) => {
        await client.query("SELECT 1 FROM clans WHERE id = $1 FOR UPDATE", [clanId]);
        const { rows } = await client.query<{ gameId: string | null }>('SELECT game_id AS "gameId" FROM members WHERE clan_id = $1', [clanId]);
        const tied = new Set(rows.map((row) => row.gameId));
        const fresh = players.filter((p) => !tied.has(p.gameId));
        if (rows.length + fresh.length > max) return "full" as const;
        await client.query("INSERT INTO members (clan_id, name, role, game_id) SELECT $1, n, 'member', g FROM unnest($2::text[], $3::text[]) AS x(n, g)", [clanId, fresh.map((p) => p.name), fresh.map((p) => p.gameId)]);
        return "ok" as const;
      }),

    resources: (clanId) =>
      all<ResourceRow>(
        `SELECT r.member_id AS "memberId", r.data, r.updated_at AS "updatedAt", r.updated_by AS "updatedBy"
         FROM resources r JOIN members m ON m.id = r.member_id WHERE m.clan_id = $1`,
        [clanId],
      ),
    resourcesFor: (memberId) =>
      one<ResourceRow>('SELECT member_id AS "memberId", data, updated_at AS "updatedAt", updated_by AS "updatedBy" FROM resources WHERE member_id = $1', [memberId]),
    async saveResources(memberId, data, by) {
      const row = await one<{ at: Date }>(
        `INSERT INTO resources (member_id, data, updated_by) VALUES ($1, $2, $3)
         ON CONFLICT (member_id) DO UPDATE SET data = EXCLUDED.data, updated_by = EXCLUDED.updated_by, updated_at = now() RETURNING updated_at AS at`,
        [memberId, JSON.stringify(data), by],
      );
      return row!.at;
    },

    invites: (clanId) =>
      all<InviteRow>(`SELECT ${INVITE} FROM invites WHERE clan_id = $1 AND expires_at > now() ORDER BY created_at DESC`, [clanId]),
    inviteByCode: (code) => one<InviteRow>(`SELECT ${INVITE} FROM invites WHERE code = $1`, [code]),
    createInvite: async ({ clanId, code, createdBy, expiresAt }) =>
      (await one<InviteRow>(
        `INSERT INTO invites (clan_id, code, created_by, expires_at) VALUES ($1, $2, $3, $4) RETURNING ${INVITE}`,
        [clanId, code, createdBy, expiresAt],
      ))!,
    async deleteInvite(clanId, id) {
      await pool.query("DELETE FROM invites WHERE clan_id = $1 AND id = $2", [clanId, id]);
    },

    war: (clanId, start) =>
      one<WarRow>('SELECT start, opponent, opponent_game_id AS "opponentGameId", days, updated_at AS "updatedAt" FROM wars WHERE clan_id = $1 AND start = $2', [clanId, start]),
    async saveWar(clanId, war) {
      await pool.query(
        `INSERT INTO wars (clan_id, start, opponent, days) VALUES ($1, $2, $3, $4)
         ON CONFLICT (clan_id, start) DO UPDATE SET opponent = EXCLUDED.opponent, days = EXCLUDED.days, updated_at = now()`,
        [clanId, war.start, war.opponent, JSON.stringify(war.days)],
      );
    },
    async linkOpponent(clanId, start, gameId) {
      // The time stays: it says when the scores were saved.
      await pool.query(
        `INSERT INTO wars (clan_id, start, opponent_game_id) VALUES ($1, $2, $3)
         ON CONFLICT (clan_id, start) DO UPDATE SET opponent = CASE WHEN EXCLUDED.opponent_game_id IS NULL THEN wars.opponent ELSE '' END, opponent_game_id = EXCLUDED.opponent_game_id`,
        [clanId, start, gameId],
      );
    },
    async nameOpponent(clanId, start, name) {
      await pool.query("UPDATE wars SET opponent = $3 WHERE clan_id = $1 AND start = $2 AND opponent = ''", [clanId, start, name]);
    },

    async plans(clanId, start) {
      const rows = await all<{ day: PlanRow["day"]; plan: Omit<PlanRow, "day" | "spendAt"> & { spendAt: string }; updatedAt: Date }>(
        'SELECT day, plan, updated_at AS "updatedAt" FROM plans WHERE clan_id = $1 AND start = $2 ORDER BY day',
        [clanId, start],
      );
      return rows.map(({ day, plan, updatedAt }) => ({ ...plan, day, spendAt: new Date(plan.spendAt), updatedAt }));
    },
    async savePlan(clanId, start, plan, by) {
      const { day, ...rest } = plan;
      await pool.query(
        `INSERT INTO plans (clan_id, start, day, plan, created_by) VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (clan_id, start, day) DO UPDATE SET plan = EXCLUDED.plan, created_by = EXCLUDED.created_by, updated_at = now()`,
        [clanId, start, day, JSON.stringify(rest), by],
      );
    },
    async deletePlan(clanId, start, day) {
      await pool.query("DELETE FROM plans WHERE clan_id = $1 AND start = $2 AND day = $3", [clanId, start, day]);
    },
  };
}
