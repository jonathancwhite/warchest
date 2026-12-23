import { MAX_HATCH_SLOTS, type SkillKey } from "../war/data.js";
import type { Resources } from "../war/resources.js";
import type { Shot } from "./read.js";
import type { SkillRead } from "./skills.js";
import type { Read, Rounded } from "./shared.js";

export const SHOT_FIELDS = ["coins", "gems", "hammers", "tickets", "ticketsPer5", "eggshells", "winders", "windersPerMount", "forgeLevel", "forgeHoursLeft"] as const;
export type ShotField = (typeof SHOT_FIELDS)[number];
export type Found = { field: ShotField; value: number | null; sure: boolean; /** What the game showed, when it was shortened. */ shown?: string; kept?: boolean; use: boolean };
/** `from` is the picture it came from. */
export type FoundSkill = Omit<SkillRead, "level" | "copies" | "keySure"> & { from: number; level: number | null; copies: number | null; sure: { key: boolean; level: boolean; copies: boolean } };
export type Draft = { found: Found[]; skills: FoundSkill[]; emptySlots: boolean; /** Skills the game says are owned, when fewer were found. */ missing: number };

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
  return { found: SHOT_FIELDS.flatMap((f) => found.get(f) ?? []), skills, emptySlots, missing: Math.max(0, missing && missing - skills.length) };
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
  if (draft.emptySlots) Object.assign(out, { slots: [], slotCount: MAX_HATCH_SLOTS });
  return out;
}
