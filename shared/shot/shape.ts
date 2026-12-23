/** A picture in one channel, 0 to 255. */
export type Grey = { width: number; height: number; grey: Uint8Array };
export type Box = { x: number; y: number; w: number; h: number };

/** The letters in "29", "43/7", "Lv.", "44.1k" and "x5". */
export const NUMBERS = "0123456789/LvkmbxS";
/** Enough to tell "Pets", "Mounts", "Level" and "Empty". */
export const LETTERS = "PetsMounEmpyLvl";
/** Time left, like "3d 22h". */
export const TIMES = "0123456789dhms";

export const GRID_W = 16;
export const GRID_H = 24;

/** The part of a picture inside a box, squeezed to one small size, so letters of any size can be compared. */
export function shape({ width, grey }: Grey, { x, y, w, h }: Box): Uint8Array {
  const out = new Uint8Array(GRID_W * GRID_H);
  for (let gy = 0; gy < GRID_H; gy++) {
    const y0 = y + (gy * h) / GRID_H;
    const y1 = y + ((gy + 1) * h) / GRID_H;
    for (let gx = 0; gx < GRID_W; gx++) {
      const x0 = x + (gx * w) / GRID_W;
      const x1 = x + ((gx + 1) * w) / GRID_W;
      let sum = 0;
      let area = 0;
      for (let py = Math.floor(y0); py < y1; py++) {
        const dy = Math.min(py + 1, y1) - Math.max(py, y0);
        for (let px = Math.floor(x0); px < x1; px++) {
          const a = dy * (Math.min(px + 1, x1) - Math.max(px, x0));
          sum += a * grey[py * width + px]!;
          area += a;
        }
      }
      out[gy * GRID_W + gx] = Math.round(sum / area);
    }
  }
  return out;
}
