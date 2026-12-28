import { readFileSync } from "node:fs";
import { PNG } from "pngjs";
import { beforeAll, describe, expect, it } from "vitest";
import { fill, gather } from "../shared/shot/fill.js";
import { readShot, type Shot } from "../shared/shot/read.js";
import { drawPetCounts, type Drawing } from "./shots/petCounts.js";
import { emptyResources, resourcesSchema } from "../shared/war/resources.js";

/** Drawn by test/shots/make.ts. They stand in for real screenshots, which stay out of this repository. */
const picture = (name: string) => PNG.sync.read(readFileSync(new URL(`shots/${name}.png`, import.meta.url)));
const NAMES = ["skills", "skills-cut", "pets", "main", "mounts", "mounts-colors", "mounts-long", "mounts-full", "mounts-scrolled"] as const;
const shots = {} as Record<(typeof NAMES)[number], Shot>;
beforeAll(() => {
  for (const name of NAMES) shots[name] = readShot(picture(name))!;
}, 60_000);

describe("reading a screenshot", () => {
  it("reads the Skills tab", () => {
    const shot = shots.skills;
    if (shot?.kind !== "skills") throw new Error("not read as the Skills tab");
    expect(shot.skills.map((s) => [s.key, s.level?.value, s.copies?.value])).toEqual([
      ["meat", 34, 106], ["arrows", 30, 58], ["shout", 27, 90], ["shuriken", 16, 35], ["berserk", 24, 72], ["cannonBarrage", 9, 14],
      ["thorns", 4, 20], ["buff", 7, 13], ["arrowRain", 5, 60], [null, 1, 2], [null, 2, 0],
    ]);
    expect(shot.skills.slice(9).map((s) => s.rarity)).toEqual(["legendary", "legendary"]);
    expect(shot).toMatchObject({ owned: 11, tickets: { value: 72_400, rounded: true, shown: "72.4k" }, ticketsPer5: { value: 164 } });
  });
  it("isn't sure of a level whose price doesn't fit it", () => {
    const shot = shots["skills-cut"];
    if (shot?.kind !== "skills") throw new Error("not read as the Skills tab");
    // Level 6 costs 3 copies, and this picture says 7.
    expect(shot.skills[1]).toMatchObject({ level: { value: 6, sure: false }, copies: { value: 28, sure: false } });
    expect(shot.skills[0]).toMatchObject({ level: { value: 11, sure: true }, copies: { value: 41, sure: true } });
    expect(shot.ticketsPer5?.value).toBe(182);
  });
  it("reads the Pets tab without counting pets", () => {
    expect(shots.pets).toMatchObject({ kind: "pets", eggshells: { value: 21_600 }, gems: { value: 385 }, emptySlots: 4 });
  });
  it("reads the main screen", () => {
    expect(shots.main).toMatchObject({ kind: "main", coins: { value: 2_050_000 }, gems: { value: 1_385 }, hammers: { value: 7_348 }, forgeLevel: { value: 19 }, forgeHoursLeft: { value: 33 } });
  });
  it("reads the Mounts window, not the main screen behind it", () => {
    expect(shots.mounts).toEqual({ kind: "mounts", winders: { value: 8_250, rounded: true, shown: "8.25k", sure: true }, windersPerMount: expect.objectContaining({ value: 44 }), mounts: { spare: { common: 8 }, equipped: 1, unknown: 0, complete: true, sure: true } });
  });
  it("counts mounts of every color, and isn't sure of colors never seen in a real picture", () => {
    expect(shots["mounts-colors"]).toMatchObject({ mounts: { spare: { common: 2, rare: 2, epic: 3, legendary: 1, ultimate: 2, mythic: 1 }, equipped: 1, unknown: 0, complete: true, sure: false } });
  });
  it.each(["mounts-long", "mounts-full", "mounts-scrolled"] as const)("knows that %s may not show every mount", (name) => {
    expect(shots[name]).toMatchObject({ kind: "mounts", winders: { value: 8_250 }, windersPerMount: { value: 44 }, mounts: { complete: false } });
  });
  const pets = (drawing: Drawing) => {
    const shot = readShot(drawPetCounts(drawing));
    return shot?.kind === "petCounts" ? shot : null;
  };
  it("reads the number on every tier in a pet's Upgrade window", () => {
    expect(pets({ tiers: [["common", 71], ["rare", 144], ["epic", 6]] })).toEqual({ kind: "petCounts", counts: { common: 71, rare: 144, epic: 6 }, untapped: [], unknown: [], selected: { value: 221, sure: true }, sure: true });
    // A narrow phone, and digits that go under the circle around them.
    expect(pets({ tiers: [["common", 385], ["rare", 139], ["epic", 52]], width: 750 })).toMatchObject({ counts: { common: 385, rare: 139, epic: 52 }, sure: true });
  }, 20_000);
  it("isn't sure of pets that don't add up, could add up in two ways, or have a color never seen", () => {
    expect(pets({ tiers: [["common", 71], ["rare", 144]], selected: 216 })).toMatchObject({ counts: { common: 71, rare: 144 }, sure: false });
    // 308 and 850 make as much as 808 and 350.
    expect(pets({ tiers: [["common", 308], ["rare", 850]] })?.sure).toBe(false);
    expect(pets({ tiers: [["common", 5], ["legendary", 9], ["mythic", 2]] })).toMatchObject({ counts: { common: 5, legendary: 9, mythic: 2 }, sure: false });
  }, 20_000);
  it("says which tier has no number, and doesn't make it 0", () => {
    expect(pets({ tiers: [["common", null], ["rare", 35], ["epic", null]] })).toMatchObject({ counts: { rare: 35 }, untapped: ["common", "epic"], sure: true });
    expect(pets({ tiers: [["common", 1_204], ["rare", 35]] })).toMatchObject({ counts: { rare: 35 }, untapped: ["common"], sure: false });
  }, 20_000);
  it("takes no pets from a window like it for something else", () => {
    expect(pets({ tiers: [["common", 71], ["rare", 144]], title: "Mounts" })).toBeNull();
    expect(pets({ tiers: [["common", 71], ["rare", 144]], toes: 2 })).toBeNull();
  }, 20_000);
  it("takes nothing from any other picture", () => {
    const { width, height, data } = picture("pets");
    expect(readShot({ width, height, data: data.map((v, i) => (i % 4 === 3 ? 255 : 255 - v)) })).toBeNull();
    expect(readShot({ width: 800, height: 1_600, data: new Uint8Array(800 * 1_600 * 4).fill(255) })).toBeNull();
  });
});

describe("filling in from screenshots", () => {
  const all = () => [shots.main, shots.skills, shots.pets, shots.mounts];
  it("fills in what was read, and leaves the rest alone", () => {
    const r = resourcesSchema.parse({ vials: 900, pets: { epic: 4 }, slots: [{ rarity: "epic", hoursLeft: 0 }], ownedSkills: { drone: { level: 3, copies: 1 } } });
    const next = resourcesSchema.parse({ ...r, ...fill(gather(all(), r), r) });
    expect(next).toMatchObject({ coins: 2_050_000, hammers: 7_348, tickets: 72_400, ticketsPer5: 164, eggshells: 21_600, winders: 8_250, windersPerMount: 44, forgeLevel: 19, forgeHoursLeft: 33, slots: [], slotCount: 4, vials: 900 });
    expect(next.ownedSkills).toMatchObject({ meat: { level: 34, copies: 106 }, drone: { level: 3, copies: 1 }, bomb: { level: null } });
    expect(next.pets.epic).toBe(4);
    expect(next.gems).toBeNull();
  });
  it("fills in every mount to merge, and 0 for the colors that aren't there", () => {
    const r = resourcesSchema.parse({ mounts: { common: 3, epic: 4 } });
    expect(resourcesSchema.parse({ ...r, ...fill(gather([shots.mounts], r), r) }).mounts).toMatchObject({ common: 8, epic: 0, eternal: 0 });
  });
  it("fills in no mounts when the end of the list may be out of the picture", () => {
    const r = resourcesSchema.parse({ mounts: { common: 3 } });
    const draft = gather([shots["mounts-long"]], r);
    expect(Object.values(draft.mounts!.counts).every((n) => n === null)).toBe(true);
    expect(resourcesSchema.parse({ ...r, ...fill(draft, r) })).toMatchObject({ mounts: r.mounts, winders: 8_250 });
    draft.mounts!.counts.rare = 40;
    expect(resourcesSchema.parse({ ...r, ...fill(draft, r) }).mounts).toMatchObject({ common: 3, rare: 40, epic: null });
    expect(gather([shots.mounts, shots["mounts-long"]], r).mounts).toMatchObject({ complete: true, counts: { common: 8 } });
  });
  it("fills in the pets of each tier, and keeps the saved number of a tier that isn't there", () => {
    const r = resourcesSchema.parse({ pets: { common: 3, epic: 4, legendary: 2 } });
    const one = readShot(drawPetCounts({ tiers: [["common", 71], ["rare", 144], ["epic", null]] }))!;
    const draft = gather([one, shots.pets], r);
    expect(draft.pets).toMatchObject({ untapped: ["epic"], selected: 215, sure: true, counts: { epic: null, legendary: null } });
    expect(resourcesSchema.parse({ ...r, ...fill(draft, r) }).pets).toMatchObject({ common: 71, rare: 144, epic: 4, legendary: 2, ultimate: null });
    // The tier that was missing, from a second picture.
    const two = readShot(drawPetCounts({ tiers: [["common", null], ["rare", null], ["epic", 6]] }))!;
    expect(gather([one, two], r).pets).toMatchObject({ untapped: [], sure: true, counts: { common: 71, rare: 144, epic: 6 } });
  }, 20_000);
  it("keeps a saved number that the shortened one fits", () => {
    const draft = gather(all(), resourcesSchema.parse({ tickets: 72_431, coins: 2_100_000 }));
    expect(draft.found.find((f) => f.field === "tickets")).toMatchObject({ value: 72_431, kept: true });
    expect(draft.found.find((f) => f.field === "coins")).toMatchObject({ value: 2_050_000, kept: false });
  });
  it("counts a skill that shows in two pictures once, and says how many are missing", () => {
    const draft = gather([shots["skills-cut"], shots.skills], emptyResources());
    expect(draft.skills.filter((s) => s.key === "meat")).toMatchObject([{ level: 34, copies: 106 }]);
    const cut = { ...shots.skills, skills: (shots.skills as Extract<Shot, { kind: "skills" }>).skills.slice(0, 9) } as Shot;
    expect(gather([cut], emptyResources()).missing).toBe(2);
  });
  it("names skills from an earlier save when a rarity isn't complete", () => {
    const saved = resourcesSchema.parse({ ownedSkills: { morale: { level: 1 }, bomb: { level: 1 } } }).ownedSkills;
    const shot = readShot(picture("skills"), saved);
    expect(shot?.kind === "skills" && shot.skills.slice(9).map((s) => [s.key, s.keySure])).toEqual([["morale", false], ["bomb", false]]);
  }, 20_000);
});
