import type { DayScore, Member, MemberResources, Plan, War } from "@shared/api";
import { promisedTo } from "@shared/api";
import { dayWindow, hoursBetween } from "@shared/war/calendar";
import { ACTIONS, VICTORY_POINTS, VICTORY_POINTS_TO_WIN, WAR_DAYS, type ActionKey, type ResourceDay, type WarDay } from "@shared/war/data";
import { scoreMember, type ClanTech, type MemberScore } from "@shared/war/engine";
import { leftBlank, type ResourceGroup } from "@shared/war/resources";

export const actionsOn = (day: WarDay): ActionKey[] =>
  (Object.keys(ACTIONS) as ActionKey[]).filter((key) => (ACTIONS[key].days as readonly number[]).includes(day));

/** Short names for what a day is about. */
export const DAY_FOCUS: Record<WarDay, string> = {
  1: "Hammers, keys, skills",
  2: "Forge, tech, mounts",
  3: "Hammers, skills, eggs",
  4: "Forge, keys, mounts",
  5: "Hammers, tech, eggs",
  6: "Fights",
};

export type DayState = "won" | "lost" | "open" | "next" | "unknown";
export function dayState(war: War, day: WarDay, now: Date): DayState {
  const { startsAt, endsAt } = dayWindow(war.start, day);
  if (now < startsAt) return "next";
  if (now < endsAt) return "open";
  const score = war.days[day];
  if (!score || (score.ours === 0 && score.theirs === 0)) return "unknown";
  return score.ours > score.theirs ? "won" : "lost";
}

export function standings(war: War, now: Date) {
  let ours = 0;
  let theirs = 0;
  let left = 0;
  for (const day of WAR_DAYS) {
    const state = dayState(war, day, now);
    if (state === "won") ours += VICTORY_POINTS[day];
    else if (state === "lost") theirs += VICTORY_POINTS[day];
    else if (state !== "unknown") left += VICTORY_POINTS[day];
  }
  return { ours, theirs, left, toWin: Math.max(0, VICTORY_POINTS_TO_WIN - ours) };
}

export const NO_SCORE: DayScore = { ours: 0, theirs: 0 };

/** Every member's points for a day, from their saved numbers. */
export function scoreClan(input: {
  members: Member[];
  resources: MemberResources[];
  plans: Plan[];
  clanTech: ClanTech;
  day: ResourceDay;
  now: Date;
  spendAt: Date;
  exclude?: ResourceGroup[];
}): { member: Member; updatedAt: string | null; score: MemberScore; promised: ResourceGroup[]; blank: ResourceGroup[] }[] {
  const byId = new Map(input.resources.map((r) => [r.memberId, r]));
  return input.members.map((member) => {
    const saved = byId.get(member.id);
    const promised = promisedTo(input.plans, member.id, input.day, input.now);
    // Someone who never filled in their numbers counts for nothing, not for a day of free keys.
    const score: MemberScore = saved?.updatedAt
      ? scoreMember(saved.data, {
          day: input.day,
          clanTech: input.clanTech,
          hoursUntilSpend: hoursBetween(input.now, input.spendAt),
          hoursSinceUpdate: hoursBetween(new Date(saved.updatedAt), input.now),
          exclude: [...(input.exclude ?? []), ...promised],
        })
      : { total: 0, lines: [] };
    return { member, updatedAt: saved?.updatedAt ?? null, score, promised, blank: saved?.updatedAt ? leftBlank(saved.data) : [] };
  });
}
