import type { ClanDetail, Invite } from "./api.js";
import { dayWindow, warDayNumber, warStart } from "./war/calendar.js";
import { RESOURCE_DAYS, SKILLS, type WarDay } from "./war/data.js";

/** Most of a pile is common. */
const spread = (n: number) => {
  const share = { mythic: 0.02, ultimate: 0.04, legendary: 0.08, epic: 0.16, rare: 0.28 };
  const counts = Object.fromEntries(Object.entries(share).map(([rarity, part]) => [rarity, Math.floor(n * part)]));
  return { ...counts, common: n - Object.values(counts).reduce((a, b) => a + b, 0) };
};
/** Someone a while into the game has high commons and a few rarer skills just started. */
const LEVELS = [30, 31, 29, 14, 13, 15, 6, 5, 7, 2, 3, 1, 1];
const COPIES = [48, 39, 52, 61, 44, 57, 14, 9, 17, 5, 3, 4, 2];
const skills = (scale: number) =>
  Object.fromEntries(SKILLS.slice(0, Math.min(LEVELS.length, Math.round(8 + 3 * scale))).map(({ key }, i) => [key, { level: Math.max(1, Math.round(LEVELS[i]! * (0.7 + scale / 4))), copies: Math.round(COPIES[i]! * scale) }]));

/** An invented clan, for the demo and for trying the site out locally. Nobody here is real. */
export const SAMPLE_PEOPLE: { user: string | null; name: string; hoursAgo: number; resources: Record<string, unknown> | null }[] = [
  { user: "owner", name: "Brannock", hoursAgo: 1, resources: { ownedSkills: skills(1.6), greenVials: 420, winders: 14_200, windersPerMount: 42.5, mounts: spread(212), coins: 3_400_000, gems: 2_900, vials: 21_500, eggshells: 6_400, pets: spread(96), tickets: 18_800, ticketsPer5: 176, hammers: 9_400, forgeLevel: 24, techTier: 4, slotCount: 4, slots: [{ rarity: "mythic", hoursLeft: 0 }, { rarity: "ultimate", hoursLeft: 6 }], eggs: { epic: 9, legendary: 4, ultimate: 2, mythic: 1 }, tech: { extraMount: 20, extraEgg: 18, freeForge: 10, forgeCost: 15, forgeTimer: 24, techCost: 22, techTimer: 40, eggTimer: 100 } } },
  { user: "leader", name: "Sable", hoursAgo: 3, resources: { ownedSkills: skills(2.1), greenVials: 610, winders: 22_750, windersPerMount: 40, mounts: spread(480), coins: 1_150_000, gems: 640, vials: 8_300, eggshells: 11_900, pets: spread(187), tickets: 31_400, ticketsPer5: 164, hammers: 15_200, forgeLevel: 27, techTier: 5, slotCount: 4, slots: [{ rarity: "mythic", hoursLeft: 11 }], eggs: { legendary: 11, ultimate: 5, mythic: 3 }, tech: { extraMount: 24, extraEgg: 20, freeForge: 12, eggTimer: 150 } } },
  { user: "member", name: "Tamsin", hoursAgo: 2, resources: { ownedSkills: skills(1.1), greenVials: 180, winders: 9_350, windersPerMount: 45, mounts: spread(131), coins: 720_000, gems: 310, vials: 3_900, eggshells: 4_150, pets: spread(58), tickets: 12_600, ticketsPer5: 184, hammers: 6_100, forgeLevel: 21, techTier: 3, slotCount: 3, slots: [{ rarity: "legendary", hoursLeft: 2 }], eggs: { rare: 6, epic: 7, legendary: 2 }, tech: { extraMount: 10 } } },
  { user: "p4", name: "Orrin", hoursAgo: 5, resources: { ownedSkills: skills(1.4), greenVials: 355, winders: 18_100, windersPerMount: 42.5, mounts: spread(305), coins: 2_800_000, gems: 1_850, vials: 14_700, eggshells: 7_800, pets: spread(142), tickets: 22_000, hammers: 11_800, forgeLevel: 25, techTier: 4, tech: { extraMount: 14, techCost: 20, techTimer: 32 } } },
  { user: "p5", name: "Wrenfield", hoursAgo: 31, resources: { ownedSkills: skills(0.8), notes: "Away Friday evening. Text me if you need me on.", winders: 26_400, windersPerMount: 45, mounts: spread(95), coins: 410_000, gems: 120, vials: 2_600, eggshells: 9_900, pets: spread(71), tickets: 9_700, hammers: 4_300, forgeLevel: 19, techTier: 3 } },
  { user: "p6", name: "Kestrel", hoursAgo: 7, resources: { ownedSkills: skills(0.7), greenVials: 90, winders: 6_900, mounts: spread(64), coins: 980_000, gems: 900, vials: 5_100, eggshells: 3_300, pets: spread(40), tickets: 7_400, hammers: 3_900, forgeLevel: 18, techTier: 3 } },
  { user: "p7", name: "Dovrin", hoursAgo: 4, resources: { ownedSkills: skills(1.2), greenVials: 240, winders: 11_600, mounts: spread(178), coins: 1_600_000, gems: 2_200, vials: 11_800, eggshells: 5_200, pets: spread(88), tickets: 15_100, hammers: 7_700, forgeLevel: 23, techTier: 4, researchTier: 4, researchHoursLeft: 3 } },
  { user: "p8", name: "Pell", hoursAgo: 12, resources: { ownedSkills: skills(0.4), greenVials: 35, winders: 3_200, mounts: spread(22), coins: 350_000, gems: 80, vials: 1_400, eggshells: 1_900, pets: spread(19), tickets: 4_100, hammers: 2_600, forgeLevel: 14, techTier: 2 } },
  { user: "p9", name: "Ysolde", hoursAgo: 6, resources: { ownedSkills: skills(1.3), greenVials: 310, winders: 15_800, mounts: spread(260), coins: 900_000, gems: 450, vials: 6_900, eggshells: 8_700, pets: spread(119), tickets: 19_300, hammers: 10_500, forgeLevel: 24, techTier: 4 } },
  // In the clan, but not on the site: a leader added the name.
  { user: null, name: "Harrow", hoursAgo: 0, resources: null },
];

export type SampleCall = <T>(user: string, method: string, path: string, json?: unknown) => Promise<T>;

/** Fills the clan through the same requests the pages make. `setTime` lets the demo backdate the updates. */
export async function addSampleClan(call: SampleCall, now: Date, setTime: (at: Date) => void = () => {}): Promise<string> {
  const { id } = await call<{ id: string }>("owner", "POST", "/clans", { name: "Emberwake", tag: "EMBR", server: 12, playerName: SAMPLE_PEOPLE[0].name });
  const clan = `/clans/${id}`;
  const { code } = await call<Invite>("owner", "POST", `${clan}/invites`, {});
  for (const person of SAMPLE_PEOPLE) {
    if (!person.user) {
      await call("owner", "POST", `${clan}/members`, { names: [person.name] });
      continue;
    }
    if (person.user !== "owner") await call(person.user, "POST", `/invites/${code}/join`, { playerName: person.name });
    setTime(new Date(now.getTime() - person.hoursAgo * 3_600_000));
    if (person.resources) await call(person.user, "PUT", `${clan}/resources/me`, person.resources);
    setTime(now);
  }
  const detail = await call<ClanDetail>("owner", "GET", clan);
  await call("owner", "PATCH", `${clan}/members/${detail.members.find((m) => m.name === "Sable")!.id}`, { role: "leader" });
  await call("leader", "PATCH", clan, {
    tech: { actions: { mountSummon: 6, mountMerge: 10, petMerge: 8, hatch: 5, skillSummon: 4, tech: 7, key: 3 }, days: { 1: 2, 2: 6, 3: 6, 4: 4, 5: 4 } },
  });

  const start = warStart(now);
  const today = warDayNumber(now);
  const finished: Record<WarDay, { ours: number; theirs: number }> = {
    1: { ours: 1_840_000, theirs: 1_310_000 }, 2: { ours: 7_420_000, theirs: 8_960_000 }, 3: { ours: 9_310_000, theirs: 7_050_000 },
    4: { ours: 6_880_000, theirs: 6_120_000 }, 5: { ours: 5_400_000, theirs: 7_730_000 }, 6: { ours: 2_350, theirs: 1_900 },
  };
  const running = { 1: [310_000, 1_020_000], 2: [2_180_000, 4_650_000], 3: [2_640_000, 4_310_000], 4: [1_920_000, 4_240_000], 5: [2_050_000, 3_880_000] } as const;
  const days: Partial<Record<WarDay, { ours: number; theirs: number }>> = {};
  for (const day of [1, 2, 3, 4, 5, 6] as WarDay[]) {
    if (dayWindow(start, day).endsAt <= now) days[day] = finished[day];
    else if (day === today && day !== 6) days[day] = { ours: running[day][0], theirs: running[day][1] };
  }
  await call("leader", "PUT", `${clan}/wars/${start}`, { opponent: "Grimhollow", days });

  // A snipe already called for the last spending day that isn't today.
  const later = [...RESOURCE_DAYS].reverse().find((day) => day > today);
  if (later) {
    const ids = detail.members.filter((m) => ["Tamsin", "Orrin", "Ysolde"].includes(m.name)).map((m) => m.id);
    const spendAt = new Date(dayWindow(start, later).endsAt.getTime() - 30 * 60_000).toISOString();
    await call("leader", "PUT", `${clan}/wars/${start}/plans/${later}`, { spendAt, memberIds: ids, theirReserve: 500_000, exclude: ["gems"], note: "Be online 10 minutes early. If they jump past 6M, wait for my message." });
  }
  return id;
}
