/**
 * Colours set in code (dashboard accents, money kinds, schedule lanes, header pop-out columns…) follow the active
 * look. Under Art Deco (html[data-pack="deco"]) each colour moves to the Deco palette by the same rule the generated
 * stylesheet uses (scripts/build-deco-recolor.py): navy and indigo darks become midnight navy, bluish whites champagne
 * pearl, and every accent the nearest Deco colour (wine, copper, gold, emerald, parlor teal, cobalt, blush rose), the old
 * violet accent becoming parlor teal. Under Mission liftoff (html[data-pack="liftoff"]) the same happens with that look's
 * rule (scripts/build-liftoff-recolor.py): nine Flight Plan colours (abort red, Kapton gold, GO green,
 * lunar teal, NASA blue, LOX violet and more), hull-navy darks and flight-plan white pales. Under The Magician the card's colours
 * (magicianColor). Under The Sword in the Stone (html[data-pack="camelot"]) by
 * scripts/build-camelot-recolor.py: crimson, sunrise gold, green, teal and sky blue. Other looks get the colour back unchanged.
 * Randy 2026-12-30: "the whole site needs to be themed".
 */

type Jewel = [number, number]; // hue in degrees, saturation 0..1
// wine, copper, Gatsby gold, the green light, parlor teal, cover cobalt, blush rose (Randy 2026-12-30)
const JEWELS: Jewel[] = [[354, 0.5], [18, 0.52], [38, 0.52], [160, 0.58], [192, 0.46], [224, 0.58], [350, 0.42]];

function jewelFor(h: number): Jewel {
  if (h < 10 || h >= 340) return JEWELS[0];
  if (h < 28) return JEWELS[1];
  if (h < 70) return JEWELS[2];
  if (h < 170) return JEWELS[3];
  if (h < 205) return JEWELS[4];
  if (h < 245) return JEWELS[5];
  if (h < 296) return JEWELS[4];
  return JEWELS[6];
}

function parse(c: string): [number, number, number, number] | null {
  const s = c.trim();
  if (s.startsWith("#")) {
    let x = s.slice(1);
    if (x.length === 3 || x.length === 4) x = x.split("").map((ch) => ch + ch).join("");
    if (x.length !== 6 && x.length !== 8) return null;
    const n = (i: number) => parseInt(x.slice(i, i + 2), 16);
    return [n(0), n(2), n(4), x.length === 8 ? n(6) / 255 : 1];
  }
  const m = /^rgba?\(([^()]*)\)$/i.exec(s);
  if (!m) return null;
  const p = m[1].split(/[\s,/]+/).filter(Boolean).map(Number);
  if (p.length < 3 || p.some((v) => Number.isNaN(v))) return null;
  return [p[0], p[1], p[2], p.length > 3 ? p[3] : 1];
}

// HLS like Python's colorsys, so the result matches the generated stylesheet
function toHls(r: number, g: number, b: number): [number, number, number] {
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, l, 0];
  const d = max - min;
  const s = l <= 0.5 ? d / (max + min) : d / (2 - max - min);
  const rc = (max - r) / d, gc = (max - g) / d, bc = (max - b) / d;
  let h = r === max ? bc - gc : g === max ? 2 + rc - bc : 4 + gc - rc;
  h = ((h / 6) % 1 + 1) % 1;
  return [h, l, s];
}
function fromHls(h: number, l: number, s: number): [number, number, number] {
  if (s === 0) return [l, l, l];
  const m2 = l <= 0.5 ? l * (1 + s) : l + s - l * s;
  const m1 = 2 * l - m2;
  const v = (hue: number) => {
    hue = ((hue % 1) + 1) % 1;
    if (hue < 1 / 6) return m1 + (m2 - m1) * hue * 6;
    if (hue < 0.5) return m2;
    if (hue < 2 / 3) return m1 + (m2 - m1) * (2 / 3 - hue) * 6;
    return m1;
  };
  return [v(h + 1 / 3), v(h), v(h - 1 / 3)];
}
function fmt(rgb: [number, number, number], a: number) {
  const [r, g, b] = rgb.map((v) => Math.max(0, Math.min(255, Math.round(v * 255))));
  if (a >= 0.999) return `#${[r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("")}`;
  return `rgba(${r}, ${g}, ${b}, ${Math.round(a * 1000) / 1000})`;
}

/** The Art Deco version of one colour. */
export function decoColor(c: string): string {
  const p = parse(c);
  if (!p) return c;
  const [r, g, b, a] = p;
  const [h, l, s] = toHls(r / 255, g / 255, b / 255);
  const hd = h * 360;
  if (s < 0.06 || l > 0.985 || l < 0.015) return c;
  if (l < 0.24) {
    if ((hd >= 190 && hd <= 300) || s < 0.3) return fmt(fromHls(228 / 360, l, Math.min(Math.max(s * 0.6, 0.12), 0.24)), a);
    const [jh, js] = jewelFor(hd);
    return fmt(fromHls(jh / 360, l, Math.min(s, js)), a);
  }
  if (l > 0.86) {
    if ((hd >= 190 && hd <= 300) || s < 0.35) return fmt(fromHls(38 / 360, l, Math.min(0.45, Math.max(0.25, s * 0.5))), a);
    const [jh, js] = jewelFor(hd);
    return fmt(fromHls(jh / 360, l, Math.min(s, js)), a);
  }
  if (s < 0.16) return fmt(fromHls(34 / 360, l, s), a);
  const [jh, js] = jewelFor(hd);
  const ns = Math.max(js * 0.85, Math.min(s, js + 0.12));
  const nl = Math.min(Math.max(l, 0.3), 0.74);
  return fmt(fromHls(jh / 360, nl, ns), a);
}

// Mission liftoff, Flight Plan palette: abort red, Kapton gold, lime, GO green, lunar teal, sky, NASA blue, LOX violet, purple
const LIFTOFF: Jewel[] = [[4, 0.78], [42, 0.86], [96, 0.58], [148, 0.62], [174, 0.64], [196, 0.82], [222, 0.86], [252, 0.78], [272, 0.62]];
function liftoffJewel(h: number): Jewel {
  if (h < 12 || h >= 345) return LIFTOFF[0];
  if (h < 70) return LIFTOFF[1];
  if (h < 110) return LIFTOFF[2];
  if (h < 160) return LIFTOFF[3];
  if (h < 185) return LIFTOFF[4];
  if (h < 205) return LIFTOFF[5];
  if (h < 245) return LIFTOFF[6];
  if (h < 275) return LIFTOFF[7];
  if (h < 310) return LIFTOFF[8];
  return LIFTOFF[5];
}

/** The Mission liftoff version of one colour (same rule as scripts/build-liftoff-recolor.py). */
export function liftoffColor(c: string): string {
  const p = parse(c);
  if (!p) return c;
  const [r, g, b, a] = p;
  const [h, l, s] = toHls(r / 255, g / 255, b / 255);
  const hd = h * 360;
  if (l > 0.985 || l < 0.015) return c;
  if (s < 0.06) return fmt(fromHls((l < 0.9 ? 222 : 214) / 360, l, l < 0.3 ? 0.46 : l < 0.9 ? 0.24 : 0.6), a); // greys: hull steel
  if (l < 0.24) {
    if ((hd >= 190 && hd <= 300) || s < 0.3) return fmt(fromHls(222 / 360, l, Math.min(Math.max(s * 1.1, 0.46), 0.62)), a);
    const [jh, js] = liftoffJewel(hd);
    if (jh === 42) return fmt(fromHls(26 / 360, l, Math.min(s, 0.5)), a); // dark gold: bronze, never khaki
    return fmt(fromHls(jh / 360, l, Math.min(s, js)), a);
  }
  if (l > 0.86) {
    if ((hd >= 190 && hd <= 300) || s < 0.35) return fmt(fromHls(220 / 360, l, 0.28), a); // pale ink: flight-plan white
    const [jh, js] = liftoffJewel(hd);
    return fmt(fromHls(jh / 360, l, Math.min(s, js)), a);
  }
  if (s < 0.16) return fmt(fromHls(218 / 360, l, Math.max(s, 0.24)), a);
  const [jh, js] = liftoffJewel(hd);
  const ns = Math.max(js * 0.85, Math.min(s, js + 0.12));
  const nl = Math.min(Math.max(l, 0.3), 0.74);
  return fmt(fromHls(jh / 360, nl, ns), a);
}

// The Sword in the Stone at dawn (Randy 2026-12-30): crimson, sunrise gold, green, teal, sky blue; the same rule as
// scripts/build-camelot-recolor.py. Darks become night navy, pale fills clear sky white.
const CM_JEWELS: Jewel[] = [[356, 0.62], [38, 0.8], [42, 0.82], [145, 0.52], [177, 0.58], [212, 0.72], [356, 0.5]];
function cmJewelFor(h: number): Jewel {
  if (h < 10 || h >= 340) return CM_JEWELS[0];
  if (h < 28) return CM_JEWELS[1];
  if (h < 70) return CM_JEWELS[2];
  if (h < 170) return CM_JEWELS[3];
  if (h < 205) return CM_JEWELS[4];
  if (h < 296) return CM_JEWELS[5];
  return CM_JEWELS[6];
}

/** The Sword in the Stone version of one colour. */
export function camelotColor(c: string): string {
  const p = parse(c);
  if (!p) return c;
  const [r, g, b, a] = p;
  const [h, l, s] = toHls(r / 255, g / 255, b / 255);
  const hd = h * 360;
  if (s < 0.06 || l > 0.985 || l < 0.015) return c;
  if (l < 0.24) {
    if ((hd >= 190 && hd <= 300) || s < 0.3) return fmt(fromHls(222 / 360, l, Math.min(Math.max(s * 0.5, 0.12), 0.32)), a);
    const [jh, js] = cmJewelFor(hd);
    return fmt(fromHls(jh / 360, l, Math.min(s, js)), a);
  }
  if (l > 0.86) {
    if ((hd >= 190 && hd <= 300) || s < 0.35) return fmt(fromHls(212 / 360, l, Math.min(0.45, Math.max(0.25, s * 0.5))), a);
    const [jh, js] = cmJewelFor(hd);
    return fmt(fromHls(jh / 360, l, Math.min(s, js)), a);
  }
  if (s < 0.16) return fmt(fromHls(212 / 360, l, s), a);
  const [jh, js] = cmJewelFor(hd);
  const ns = Math.max(js * 0.85, Math.min(s, js + 0.12));
  const nl = Math.min(Math.max(l, 0.3), 0.74);
  return fmt(fromHls(jh / 360, nl, ns), a);
}

const cache = new Map<string, string>();

/** The Magician version of one colour: the card's palette (Randy 2026-12-30), same rule as theme-magician-recolor.css
 *  (scripts/build-magician-recolor.py): darks become violet-black, pale fills lily, each accent the nearest card colour
 *  (crimson, scarlet, gold, leaf, quicksilver, lapis, violet); pinks become crimson, never pink. */
const MAGI: Jewel[] = [[350, 0.74], [8, 0.78], [44, 0.86], [150, 0.66], [192, 0.72], [224, 0.76], [262, 0.68]];
function magiFor(h: number): Jewel {
  if (h < 10 || h >= 300) return MAGI[0];
  if (h < 28) return MAGI[1];
  if (h < 70) return MAGI[2];
  if (h < 170) return MAGI[3];
  if (h < 205) return MAGI[4];
  if (h < 245) return MAGI[5];
  return MAGI[6];
}
export function magicianColor(c: string): string {
  const p = parse(c);
  if (!p) return c;
  const [r, g, b, a] = p;
  const [h, l0, s] = toHls(r / 255, g / 255, b / 255);
  let l = l0;
  const hd = h * 360;
  if (s < 0.06 || l > 0.985 || l < 0.015) return c;
  if (l < 0.24) {
    if ((hd >= 190 && hd <= 300) || s < 0.3) return fmt(fromHls(252 / 360, l * 0.55, Math.min(Math.max(s * 0.5, 0.1), 0.3)), a);
    const [jh, js] = magiFor(hd);
    l *= 0.75;
    return fmt(fromHls(jh / 360, l, Math.min(s, js)), a);
  }
  if (l > 0.86) {
    if ((hd >= 190 && hd <= 300) || s < 0.35) return fmt(fromHls(46 / 360, l, Math.min(0.55, Math.max(0.3, s * 0.5))), a);
    const [jh, js] = magiFor(hd);
    return fmt(fromHls(jh / 360, l, Math.min(s, js)), a);
  }
  if (s < 0.16) return fmt(fromHls(252 / 360, l, s), a);
  const [jh, js] = magiFor(hd);
  return fmt(fromHls(jh / 360, Math.min(Math.max(l, 0.32), 0.68), Math.max(js * 0.85, Math.min(s, js + 0.12))), a);
}

/** A colour set in code, in the active look's palette. Safe to call during render (no DOM writes). */
export function tint(c: string): string;
export function tint(c: string | undefined): string | undefined;
export function tint(c: string | undefined): string | undefined {
  if (!c || typeof document === "undefined") return c;
  const pack = document.documentElement.dataset.pack;
  if (pack !== "deco" && pack !== "liftoff" && pack !== "magician" && pack !== "camelot") return c;
  const key = `${pack}:${c}`;
  let v = cache.get(key);
  if (v === undefined) { v = pack === "deco" ? decoColor(c) : pack === "liftoff" ? liftoffColor(c) : pack === "camelot" ? camelotColor(c) : magicianColor(c); cache.set(key, v); }
  return v;
}
