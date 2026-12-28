import { PNG } from "pngjs";
import { drawPetCounts, type Tier } from "../shots/petCounts.js";

/** A drawn picture of a pet's Upgrade window, to pick in the browser like a file. */
export function petPicture(tiers: Tier[]) {
  const { width, height, data } = drawPetCounts({ tiers });
  return { name: "pet-upgrade.png", mimeType: "image/png", buffer: PNG.sync.write(Object.assign(new PNG({ width, height }), { data: Buffer.from(data) })) };
}
