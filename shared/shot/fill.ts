import { MAX_HATCH_SLOTS, RARITIES, type Rarity, type SkillKey } from "../war/data.js";
import type { Resources } from "../war/resources.js";
import type { MountCount } from "./mounts.js";
import type { Shot } from "./read.js";
import type { SkillRead } from "./skills.js";
import type { Read, Rounded } from "./shared.js";

export const SHOT_FIELDS = ["coins", "gems", "hammers", "tickets", "ticketsPer5", "eggshells", "winders", "windersPerMount", "forgeLevel", "forgeHoursLeft"] as const;
export type ShotField = (typeof SHOT_FIELDS)[number];
export type Found = { field: ShotField; value: number | null; sure: boolean; /** What the game showed, when it was shortened. */ shown?: string; kept?: boolean; use: boolean };
/** `from` is the picture it came from. */
export type FoundSkill = Omit<SkillRead, "level" | "copies" | "keySure"> & { from: number; level: number | null; copies: number | null; sure: { key: boolean; level: boolean; copies: boolean } };
/** The end of the list has to be in the picture. Without it no mounts are counted, and the member types them. */
export type FoundMounts = Pick<MountCount, "equipped" | "unknown" | "complete" | "sure"> & { counts: Record<Rarity, number | null> };
/** Pets to merge by rarity. A tier without a number stays empty, and the member types it. */
export type FoundPets = { counts: Record<Rarity, number | null>; /** Tiers in the picture without a number. */ untapped: Rarity[]; unknown: number[]; /** What the game says is selected. */ selected: number | null; sure: boolean };
export type Draft = { mounts: FoundMounts | null; pets: FoundPets | null; found: Found[]; skills: FoundSkill[]; emptySlots: boolean; /** Skills the game says are owned, when fewer were found. */ missing: number };

/** A shortened number stands for a range. A saved number inside it is the better one. */
function within(saved: number | null, { value, shown }: Rounded): boolean {
  if (saved === null) return false;
  const [, decimals = "", unit = ""] = shown.match(/^\d+(?:\.(\d+))?([kmb]?)$/) ?? [];
  const step = ({ "": 1, k: 1e3, m: 1e6, b: 1e9 }[unit] ?? 1) / 10 ** decimals.length;
  return Math.abs(saved - value) < step;
}

/** Puts what the pictures show together, for the member to look over. A later picture wins. */
export function gather(shots: Shot[], saved: Resources): Draft {
  const found = new Map<ShotField, Found>();
  const skills: FoundSkill[] = [];
  let emptySlots = false;
  let missing = 0;
  let mounts: FoundMounts | null = null;
  let pets: FoundPets | null = null;
  shots.forEach((shot, from) => {
    for (const field of SHOT_FIELDS) {
      const read = (shot as Partial<Record<ShotField, Read | Rounded | null>>)[field];
      if (!read) continue;
      const rounded = "rounded" in read && read.rounded ? read : null;
      const kept = Boolean(rounded && read.sure && within(saved[field], rounded));
      // Gems are for the member to give, so the whole pile is only offered.
      found.set(field, { field, value: kept ? saved[field] : read.value, sure: read.sure, shown: rounded?.shown, kept, use: field !== "gems" });
    }
    if (shot.kind === "pets" && shot.emptySlots === MAX_HATCH_SLOTS) emptySlots = true;
    // A picture of only part of the list doesn't undo a whole one.
    if (shot.kind === "mounts" && !(mounts?.complete && !shot.mounts?.complete)) {
      const { spare = {}, equipped = 0, unknown = 0, complete = false, sure = false } = shot.mounts ?? {};
      mounts = { equipped, unknown, complete, sure, counts: Object.fromEntries(RARITIES.map((r) => [r, complete ? (spare[r] ?? 0) : null])) as FoundMounts["counts"] };
    }
    if (shot.kind === "petCounts") {
      // Someone may take one picture for each tier.
      const before: FoundPets | null = pets;
      const counts = Object.fromEntries(RARITIES.map((r) => [r, shot.counts[r] ?? before?.counts[r] ?? null])) as FoundPets["counts"];
      pets = {
        counts,
        untapped: RARITIES.filter((r) => counts[r] === null && (shot.untapped.includes(r) || before?.untapped.includes(r))),
        unknown: shot.unknown,
        selected: before ? null : (shot.selected?.value ?? null),
        sure: shot.sure && (before?.sure ?? true),
      };
    }
    if (shot.kind === "skills") {
      for (const { keySure, level, copies, ...skill } of shot.skills) {
        const next = { ...skill, from, level: level?.value ?? null, copies: copies?.value ?? null, sure: { key: keySure, level: level?.sure ?? false, copies: copies?.sure ?? false } };
        const same = skill.key ? skills.findIndex((s) => s.key === skill.key) : -1;
        if (same < 0) skills.push(next);
        else skills[same] = next;
      }
      if (shot.owned !== null) missing = shot.owned;
    }
  });
  return { found: SHOT_FIELDS.flatMap((f) => found.get(f) ?? []), skills, mounts, pets, emptySlots, missing: Math.max(0, missing && missing - skills.length) };
}

/** The changes to the form once the member has looked it over. Boxes left empty change nothing. */
export function fill(draft: Draft, r: Resources): Partial<Resources> {
  const out: Record<string, unknown> = {};
  for (const { field, value, use } of draft.found) if (use && value !== null) out[field] = value;
  if (draft.skills.length) {
    const owned = { ...r.ownedSkills };
    for (const { key, level, copies } of draft.skills) if (key) owned[key as SkillKey] = { level: level ?? owned[key].level, copies: copies ?? owned[key].copies };
    out.ownedSkills = owned;
  }
  if (draft.mounts) out.mounts = Object.fromEntries(RARITIES.map((rarity) => [rarity, draft.mounts!.counts[rarity] ?? r.mounts[rarity]]));
  if (draft.pets) out.pets = Object.fromEntries(RARITIES.map((rarity) => [rarity, draft.pets!.counts[rarity] ?? r.pets[rarity]]));
  if (draft.emptySlots) Object.assign(out, { slots: [], slotCount: MAX_HATCH_SLOTS });
  return out;
}
