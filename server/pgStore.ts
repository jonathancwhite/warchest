import type pg from "pg";
import type { ClanRow, InviteRow, MemberRow, PlanRow, ResourceRow, Store, WarRow } from "./store.js";

const CLAN = "id, name, tag, tech";
const MEMBER = 'id, clan_id AS "clanId", user_id AS "userId", name, role, joined_at AS "joinedAt"';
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
    createClan: ({ name, tag, userId, playerName }) =>
      inTransaction(async (client) => {
        const { rows } = await client.query<ClanRow>(`INSERT INTO clans (name, tag) VALUES ($1, $2) RETURNING ${CLAN}`, [name, tag]);
        await client.query("INSERT INTO members (clan_id, user_id, name, role) VALUES ($1, $2, $3, 'owner')", [rows[0].id, userId, playerName]);
        return rows[0];
      }),
    clan: (id) => one<ClanRow>(`SELECT ${CLAN} FROM clans WHERE id = $1`, [id]),
    async updateClan(id, patch) {
      await pool.query(
        "UPDATE clans SET name = COALESCE($2, name), tag = COALESCE($3, tag), tech = COALESCE($4, tech) WHERE id = $1",
        [id, patch.name ?? null, patch.tag ?? null, patch.tech ? JSON.stringify(patch.tech) : null],
      );
    },
    async deleteClan(id) {
      await pool.query("DELETE FROM clans WHERE id = $1", [id]);
    },
    async clansFor(userId) {
      const rows = await all<ClanRow & { role: MemberRow["role"]; members: number }>(
        `SELECT c.id, c.name, c.tag, c.tech, m.role,
                (SELECT count(*)::int FROM members x WHERE x.clan_id = c.id) AS members
         FROM members m JOIN clans c ON c.id = m.clan_id WHERE m.user_id = $1 ORDER BY m.joined_at`,
        [userId],
      );
      return rows.map(({ role, members, ...clan }) => ({ clan, role, members }));
    },

    members: (clanId) => all<MemberRow>(`SELECT ${MEMBER} FROM members WHERE clan_id = $1 ORDER BY joined_at, id`, [clanId]),
    memberByUser: (clanId, userId) =>
      one<MemberRow>(`SELECT ${MEMBER} FROM members WHERE clan_id = $1 AND user_id = $2`, [clanId, userId]),
    join: (invite, userId, playerName, max) =>
      inTransaction(async (client) => {
        // Lock the clan so two people can't both take the last place.
        await client.query("SELECT 1 FROM clans WHERE id = $1 FOR UPDATE", [invite.clanId]);
        const used = await client.query("UPDATE invites SET uses = uses + 1 WHERE id = $1 AND expires_at > now()", [invite.id]);
        if (!used.rowCount) return "gone" as const;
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
      await pool.query("UPDATE members SET name = COALESCE($2, name), role = COALESCE($3, role) WHERE id = $1", [
        id,
        patch.name ?? null,
        patch.role ?? null,
      ]);
    },
    async removeMember(id) {
      await pool.query("DELETE FROM members WHERE id = $1", [id]);
    },
    transferOwner: (clanId, fromId, toId) =>
      inTransaction(async (client) => {
        await client.query("UPDATE members SET role = 'leader' WHERE id = $1 AND clan_id = $2 AND role = 'owner'", [fromId, clanId]);
        await client.query("UPDATE members SET role = 'owner' WHERE id = $1 AND clan_id = $2", [toId, clanId]);
      }),

    resources: (clanId) =>
      all<ResourceRow>(
        `SELECT r.member_id AS "memberId", r.data, r.updated_at AS "updatedAt"
         FROM resources r JOIN members m ON m.id = r.member_id WHERE m.clan_id = $1`,
        [clanId],
      ),
    resourcesFor: (memberId) =>
      one<ResourceRow>('SELECT member_id AS "memberId", data, updated_at AS "updatedAt" FROM resources WHERE member_id = $1', [memberId]),
    async saveResources(memberId, data) {
      const row = await one<{ at: Date }>(
        `INSERT INTO resources (member_id, data) VALUES ($1, $2)
         ON CONFLICT (member_id) DO UPDATE SET data = EXCLUDED.data, updated_at = now() RETURNING updated_at AS at`,
        [memberId, JSON.stringify(data)],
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
      one<WarRow>('SELECT start, opponent, days, updated_at AS "updatedAt" FROM wars WHERE clan_id = $1 AND start = $2', [clanId, start]),
    async saveWar(clanId, war) {
      await pool.query(
        `INSERT INTO wars (clan_id, start, opponent, days) VALUES ($1, $2, $3, $4)
         ON CONFLICT (clan_id, start) DO UPDATE SET opponent = EXCLUDED.opponent, days = EXCLUDED.days, updated_at = now()`,
        [clanId, war.start, war.opponent, JSON.stringify(war.days)],
      );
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
