import type { Resources } from "../war/resources.js";
import { readPetCounts, type PetCount } from "./petCounts.js";
import { readMain, readMounts, readPets, type MainShot, type MountsShot, type PetsShot } from "./screens.js";
import { readSkills, type SkillsShot } from "./skills.js";
import type { Grey } from "./shape.js";
import { readTexts, whiteness, type Rgba } from "./text.js";

export type Shot = ({ kind: "skills" } & SkillsShot) | ({ kind: "pets" } & PetsShot) | ({ kind: "petCounts" } & PetCount) | ({ kind: "mounts" } & MountsShot) | ({ kind: "main" } & MainShot);
/** Pictures are read at this width at most. Narrower than the second, and the numbers are too small to trust. */
export const READ_WIDTH = 1320;
export const MIN_WIDTH = 700;

/** Finds out which screen of the game a picture shows, and reads it. Null when it is none of them. */
export function readShot(picture: Rgba, saved?: Resources["ownedSkills"]): Shot | null {
  // This window lies over the Pets tab, and checks its own numbers.
  const counted = readPetCounts(picture);
  if (counted) return { kind: "petCounts", ...counted };
  const grey = whiteness(picture);
  const shot = readOnce(picture, grey, 128, saved);
  // A second look with a stricter idea of white. A number that comes out different is one to check.
  const again = shot && readOnce(picture, grey, 165, saved);
  if (shot) agree(shot, again);
  return shot;
}

function readOnce(picture: Rgba, grey: Grey, cut: number, saved?: Resources["ownedSkills"]): Shot | null {
  const seen = readTexts(grey, cut);
  const pets = readPets(picture, seen);
  if (pets) return { kind: "pets", ...pets };
  const mounts = readMounts(picture, seen);
  if (mounts) return { kind: "mounts", ...mounts };
  const skills = readSkills(picture, seen, saved);
  if (skills) return { kind: "skills", ...skills };
  const main = readMain(picture, seen, cut);
  return main && { kind: "main", ...main };
}

/** Marks every number the second look didn't get as not sure. */
function agree(a: unknown, b: unknown) {
  if (!a || typeof a !== "object") return;
  const other = b && typeof b === "object" ? (b as Record<string, unknown>) : {};
  if ("value" in a && "sure" in a) a.sure = a.sure === true && other.value === a.value;
  else for (const [key, value] of Object.entries(a)) agree(value, other[key]);
}
