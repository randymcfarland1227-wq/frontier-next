/**
 * Time of day for the dashboard scenes. Each world gives a palette at a few hours of the day; the scene blends between
 * them continuously, so dawn and dusk come in slowly instead of jumping between four fixed looks.
 */

export type Palette = Record<string, string | number>;
export type Keys<P extends Palette> = [hour: number, pal: P][];

const hex = (h: string) => {
  const n = parseInt(h.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const toHex = (c: number[]) => "#" + c.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, "0")).join("");

export function mixPal<P extends Palette>(a: P, b: P, t: number): P {
  const o: Palette = {};
  for (const k of Object.keys(a)) {
    const x = a[k];
    const y = b[k];
    if (typeof x === "number" && typeof y === "number") o[k] = x + (y - x) * t;
    else {
      const p = hex(x as string);
      const q = hex(y as string);
      o[k] = toHex(p.map((v, i) => v + (q[i] - v) * t));
    }
  }
  return o as P;
}

/** Palette for a fractional hour (0..24), keys sorted by hour and wrapping round midnight. */
export function palAt<P extends Palette>(keys: Keys<P>, hour: number): P {
  const h = ((hour % 24) + 24) % 24;
  for (let i = 0; i < keys.length; i++) {
    const [h0, p0] = keys[i];
    const [h1raw, p1] = keys[(i + 1) % keys.length];
    const h1 = i + 1 < keys.length ? h1raw : h1raw + 24;
    const hh = h < h0 ? h + 24 : h;
    if (hh >= h0 && hh <= h1) {
      const t = (hh - h0) / Math.max(1e-6, h1 - h0);
      return mixPal(p0, p1, t * t * (3 - 2 * t));
    }
  }
  return keys[0][1];
}

export const hourNow = (d = new Date()) => d.getHours() + d.getMinutes() / 60;

/** "#rrggbb" → "r,g,b" for rgba() strings. */
export const rgbOf = (h: string) => hex(h).join(",");
