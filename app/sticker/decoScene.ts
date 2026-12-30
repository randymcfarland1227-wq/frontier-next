/**
 * Art Deco 1927 scenery (Randy 2026-12-29): a real photograph of the Chrysler Building with a live, gilded sky.
 *  - Night: the city from above (Kligon5, CC BY-SA 3.0), graded black and gold. Searchlights sweep up out of the
 *    streets, the city lights twinkle, gold fireworks open over the skyline now and then, gold dust drifts down and an
 *    airship crosses the sky every so often (a searchlight follows it).
 *  - Day: the Midtown skyline at golden hour (Pixabay, CC0) with its sky cut away, set against a painted sunset and a
 *    slowly turning Deco sunburst. The gold glass glints, gold dust drifts, and a biplane passes now and then.
 * Pure DOM/canvas, no React; ThemeSky mounts it. Runs at ~30 fps, pauses when the tab is hidden or the page scrolls
 * (so the glass panels never re-blur a moving sky), and reduced motion paints one still frame.
 * Photos and credits: public/themes/deco-*.webp, public/themes/CREDITS.txt.
 */

import { makeNoise } from "./auroraScene";

function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const clamp = (x: number, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
const smooth = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/* ─────────────────────────── Photos ─────────────────────────── */

/** Where the Chrysler crown sits in each photo (fraction of width), and the photo sizes. */
/** topY = a line in the photo (night: the far horizon; day: the spire tip) that is held at topAt of the screen height. */
const NIGHT = { file: "deco-night.webp", w: 2400, h: 1364, focusX: 0.537, focusY: 0.42, topY: 0.085, topAt: 0.24 };
const DAY = { file: "deco-day.webp", w: 2200, h: 1466, focusX: 0.484, focusY: 0.3, topY: 0.2, topAt: 0.15 };
type Photo = typeof NIGHT;

const photoUrl = (name: string) => `${(import.meta as ImportMeta & { env?: { BASE_URL?: string } }).env?.BASE_URL ?? "/"}themes/${name}`;
const imgCache = new Map<string, Promise<HTMLImageElement>>();
function loadImg(name: string) {
  let p = imgCache.get(name);
  if (!p) {
    p = new Promise((res, rej) => {
      const im = new Image();
      im.decoding = "async";
      im.onload = () => res(im);
      im.onerror = rej;
      im.src = photoUrl(name);
    });
    imgCache.set(name, p);
  }
  return p;
}

/* ─────────────────────────── Shapes ─────────────────────────── */

/** A 1920s rigid airship facing right, length L, with a lit gondola and a blinking light. */
function drawAirship(c: CanvasRenderingContext2D, x: number, y: number, L: number, t: number, night: boolean) {
  const h = L * 0.2;
  c.save();
  c.translate(x, y);
  // hull
  const g = c.createLinearGradient(0, -h, 0, h);
  if (night) {
    g.addColorStop(0, "#3a3228"); g.addColorStop(0.45, "#17130f"); g.addColorStop(1, "#060504");
  } else {
    g.addColorStop(0, "#f3e2c0"); g.addColorStop(0.5, "#b99b70"); g.addColorStop(1, "#5a4630");
  }
  c.fillStyle = g;
  c.beginPath();
  c.moveTo(-L * 0.5, 0);
  c.bezierCurveTo(-L * 0.5, -h * 0.9, -L * 0.25, -h, 0, -h);
  c.bezierCurveTo(L * 0.3, -h, L * 0.5, -h * 0.75, L * 0.52, 0);
  c.bezierCurveTo(L * 0.5, h * 0.75, L * 0.3, h, 0, h);
  c.bezierCurveTo(-L * 0.25, h, -L * 0.5, h * 0.9, -L * 0.5, 0);
  c.fill();
  // ribs (the Deco striping)
  c.strokeStyle = night ? "rgba(255,210,140,.14)" : "rgba(90,60,30,.25)";
  c.lineWidth = Math.max(0.6, L * 0.004);
  for (let k = -4; k <= 4; k++) {
    const rx = k * L * 0.1;
    const ry = h * Math.sqrt(Math.max(0, 1 - (rx / (L * 0.51)) ** 2));
    c.beginPath(); c.moveTo(rx, -ry * 0.98); c.quadraticCurveTo(rx + L * 0.012, 0, rx, ry * 0.98); c.stroke();
  }
  // tail fins
  c.fillStyle = night ? "#0c0a08" : "#6a5236";
  c.beginPath(); c.moveTo(-L * 0.36, -h * 0.55); c.lineTo(-L * 0.53, -h * 1.45); c.lineTo(-L * 0.5, -h * 0.2); c.closePath(); c.fill();
  c.beginPath(); c.moveTo(-L * 0.36, h * 0.55); c.lineTo(-L * 0.53, h * 1.45); c.lineTo(-L * 0.5, h * 0.2); c.closePath(); c.fill();
  // gondola with lit windows
  c.fillStyle = night ? "#0a0806" : "#4a3824";
  c.beginPath();
  c.moveTo(L * 0.06, h * 0.92); c.lineTo(L * 0.2, h * 0.92); c.quadraticCurveTo(L * 0.22, h * 1.32, L * 0.16, h * 1.38); c.lineTo(L * 0.08, h * 1.38); c.closePath(); c.fill();
  c.fillStyle = night ? "#ffd27a" : "#fff4d6";
  for (let k = 0; k < 4; k++) c.fillRect(L * (0.09 + k * 0.024), h * 1.04, L * 0.012, h * 0.16);
  // a soft rim of light along the top
  c.strokeStyle = night ? "rgba(255,214,150,.35)" : "rgba(255,255,255,.6)";
  c.lineWidth = Math.max(0.8, L * 0.006);
  c.beginPath(); c.moveTo(-L * 0.42, -h * 0.62); c.bezierCurveTo(-L * 0.2, -h * 1.02, L * 0.3, -h * 1.02, L * 0.48, -h * 0.4); c.stroke();
  // blinking nose light
  if (Math.sin(t * 3.2) > 0.2) {
    c.fillStyle = "#ff5a4a";
    c.shadowColor = "#ff5a4a"; c.shadowBlur = 10;
    c.beginPath(); c.arc(L * 0.51, 0, Math.max(1.4, L * 0.008), 0, Math.PI * 2); c.fill();
    c.shadowBlur = 0;
  }
  c.restore();
}

/** A 1920s biplane facing right, wingspan-ish length L, propeller spinning, trailing a ribbon. */
function drawBiplane(c: CanvasRenderingContext2D, x: number, y: number, L: number, t: number) {
  c.save();
  c.translate(x, y);
  c.rotate(Math.sin(t * 0.8) * 0.03);
  c.fillStyle = "#2a1d12";
  c.strokeStyle = "#2a1d12";
  // fuselage
  c.beginPath();
  c.moveTo(-L * 0.5, -L * 0.02); c.lineTo(L * 0.32, -L * 0.06); c.quadraticCurveTo(L * 0.42, -L * 0.05, L * 0.42, 0);
  c.quadraticCurveTo(L * 0.42, L * 0.05, L * 0.32, L * 0.06); c.lineTo(-L * 0.5, L * 0.015); c.closePath(); c.fill();
  // tail
  c.beginPath(); c.moveTo(-L * 0.44, -L * 0.02); c.lineTo(-L * 0.52, -L * 0.16); c.lineTo(-L * 0.38, -L * 0.03); c.fill();
  // two wings and struts
  c.fillRect(-L * 0.05, -L * 0.17, L * 0.3, L * 0.035);
  c.fillRect(-L * 0.02, L * 0.05, L * 0.3, L * 0.03);
  c.lineWidth = Math.max(0.8, L * 0.012);
  c.beginPath(); c.moveTo(L * 0.02, -L * 0.14); c.lineTo(L * 0.04, L * 0.05); c.moveTo(L * 0.2, -L * 0.14); c.lineTo(L * 0.22, L * 0.05); c.stroke();
  // propeller blur
  c.globalAlpha = 0.5;
  c.beginPath(); c.ellipse(L * 0.44, 0, L * 0.012, L * 0.12 * Math.abs(Math.sin(t * 40)), 0, 0, Math.PI * 2); c.fill();
  c.globalAlpha = 1;
  // ribbon
  c.strokeStyle = "rgba(180,40,40,.85)";
  c.lineWidth = Math.max(1.2, L * 0.03);
  c.beginPath();
  c.moveTo(-L * 0.5, 0);
  for (let k = 1; k <= 12; k++) c.lineTo(-L * 0.5 - k * L * 0.07, Math.sin(t * 6 - k * 0.7) * L * 0.03 * (k / 12) + k * L * 0.004);
  c.stroke();
  c.restore();
}

/* ─────────────────────────── Fireworks ─────────────────────────── */

type Spark = { x: number; y: number; vx: number; vy: number; age: number; life: number; size: number; col: string; px: number; py: number; drag: number; grav: number; crackle: boolean };
type Rocket = { x: number; y: number; vy: number; ty: number; kind: number; col: string; trail: { x: number; y: number; a: number }[] };
const GOLDS = ["255,214,128", "255,232,176", "255,196,92", "255,244,214"];
const ACCENTS = ["120,255,200", "255,140,170", "170,200,255"];

/* ─────────────────────────── Mount ─────────────────────────── */

export type DecoHandle = { setNight: (night: boolean) => void; destroy: () => void; showNow: () => void };

export function mountDeco(root: HTMLElement, startNight: boolean): DecoHandle {
  const reduce = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
  let night = startNight;
  const mk = (cls: string) => {
    const cv = document.createElement("canvas");
    cv.className = cls;
    root.appendChild(cv);
    return cv;
  };
  const sky = mk("tpd-sky");
  const rays = mk("tpd-rays");
  const photo = mk("tpd-photo");
  const light = mk("tpd-light");
  const fx = mk("tpd-fx");
  const noise = makeNoise(1927);
  let vw = 0, vh = 0;
  let disposed = false;
  // where the photo's focus (the crown) lands on screen; the sunburst and searchlights use it
  let focus = { x: 0, y: 0 };
  let pl = { x: 0, y: 0, w: 1, h: 1 };
  let lights: { x: number; y: number; r: number; ph: number; sp: number }[] = [];
  const dprOf = (cap: number) => Math.min(cap, window.devicePixelRatio || 1);
  const glowSprite = document.createElement("canvas");
  glowSprite.width = glowSprite.height = 32;
  {
    const c = glowSprite.getContext("2d")!;
    const g = c.createRadialGradient(16, 16, 0, 16, 16, 16);
    g.addColorStop(0, "rgba(255,240,200,.8)"); g.addColorStop(0.3, "rgba(255,214,140,.28)"); g.addColorStop(1, "rgba(255,214,140,0)");
    c.fillStyle = g; c.fillRect(0, 0, 32, 32);
  }
  // one searchlight beam, pointing up: narrow and bright at the base, widening and fading with height
  const beamSprite = document.createElement("canvas");
  beamSprite.width = 64; beamSprite.height = 256;
  {
    const c = beamSprite.getContext("2d")!;
    const img = c.createImageData(64, 256);
    for (let y = 0; y < 256; y++) {
      const up = 1 - y / 255; // 0 at the base (bottom row), 1 at the far end
      const half = 1.5 + up * 30;
      const fade = Math.pow(1 - up, 1.6) * smooth(0, 0.04, 1 - up) + 0.05 * (1 - up);
      for (let x = 0; x < 64; x++) {
        const d = (x - 31.5) / half;
        const a = Math.exp(-d * d * 2.2) * fade;
        const o = (y * 64 + x) * 4;
        img.data[o] = 255; img.data[o + 1] = 228; img.data[o + 2] = 176; img.data[o + 3] = Math.round(255 * Math.min(1, a * 0.42));
      }
    }
    c.putImageData(img, 0, 0);
  }

  /** The photo fills the screen below its top line, with the crown centred in the area right of the sidebar and the
   *  sky left open above it (for the moon, the sunburst and the fireworks). */
  function placement(P: Photo) {
    const sideEl = root.closest(".sk-app")?.querySelector(".sk-side") as HTMLElement | null;
    const r = sideEl?.getBoundingClientRect();
    const side = r && r.width > 0 && r.right < vw * 0.45 ? r.right : 0;
    const target = side + (vw - side) * 0.5;
    const p = P.focusX, aspect = P.w / P.h;
    const tall = ((1 - P.topAt) * vh) / (1 - P.topY) + 2;
    const w = Math.max(tall * aspect, vw, target / p, (vw - target) / (1 - p));
    const h = w / aspect;
    return { x: target - p * w, y: P.topAt * vh - P.topY * h, w, h };
  }
  /** Where the sunburst rises from: the horizon above the crown at night, the crown itself by day. */
  const raySource = () => (night ? { x: focus.x, y: pl.y + NIGHT.topY * pl.h + vh * 0.02 } : focus);

  function drawSky() {
    const dpr = dprOf(2);
    sky.width = Math.round(vw * dpr); sky.height = Math.round(vh * dpr);
    const c = sky.getContext("2d")!;
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    const g = c.createLinearGradient(0, 0, 0, vh);
    if (night) {
      g.addColorStop(0, "#010103"); g.addColorStop(0.18, "#05040b"); g.addColorStop(0.32, "#0d0a10"); g.addColorStop(0.5, "#1a120a"); g.addColorStop(1, "#0b0805");
    } else {
      g.addColorStop(0, "#1d2f55"); g.addColorStop(0.22, "#5b4f78"); g.addColorStop(0.42, "#c47a6a"); g.addColorStop(0.6, "#f0a860"); g.addColorStop(0.78, "#ffd38a"); g.addColorStop(1, "#ffe7b4");
    }
    c.fillStyle = g; c.fillRect(0, 0, vw, vh);
    const r = rng(27);
    if (night) {
      // sparse warm stars, brighter toward the top
      for (let i = 0; i < 260; i++) {
        const x = r() * vw, y = Math.pow(r(), 1.6) * vh * 0.38;
        const m = r();
        c.globalAlpha = (0.2 + m * 0.7) * (1 - y / (vh * 0.42));
        c.fillStyle = m > 0.92 ? "#ffe9b8" : "#fff8ea";
        c.beginPath(); c.arc(x, y, m > 0.97 ? 1.5 : m > 0.85 ? 1 : 0.6, 0, Math.PI * 2); c.fill();
      }
      c.globalAlpha = 1;
      // the moon: pale gold, low halo, a Deco ring around it
      const mx = Math.max(vw * 0.82, focus.x + vw * 0.22), my = vh * 0.1, mr = Math.max(20, Math.min(34, vw * 0.019));
      const halo = c.createRadialGradient(mx, my, mr, mx, my, mr * 8);
      halo.addColorStop(0, "#ffe2a033"); halo.addColorStop(1, "#ffe2a000");
      c.fillStyle = halo; c.beginPath(); c.arc(mx, my, mr * 8, 0, Math.PI * 2); c.fill();
      const disc = c.createRadialGradient(mx - mr * 0.35, my - mr * 0.35, mr * 0.1, mx, my, mr);
      disc.addColorStop(0, "#fff8e4"); disc.addColorStop(0.75, "#f1deb0"); disc.addColorStop(1, "#d8bd84");
      c.fillStyle = disc; c.beginPath(); c.arc(mx, my, mr, 0, Math.PI * 2); c.fill();
      c.strokeStyle = "#e8c77a55"; c.lineWidth = 1;
      for (const k of [1.55, 1.9]) { c.beginPath(); c.arc(mx, my, mr * k, 0, Math.PI * 2); c.stroke(); }
      // haze of city glow above the skyline
      const hz = c.createLinearGradient(0, vh * 0.12, 0, vh * 0.42);
      hz.addColorStop(0, "#ffb85a00"); hz.addColorStop(1, "#ffb85a22");
      c.fillStyle = hz; c.fillRect(0, vh * 0.12, vw, vh * 0.3);
    } else {
      // the low sun behind the crown, wide warm bloom
      const sx = focus.x, sy = focus.y;
      const bloom = c.createRadialGradient(sx, sy, 0, sx, sy, Math.max(vw, vh) * 0.7);
      bloom.addColorStop(0, "#fff6dcff"); bloom.addColorStop(0.05, "#ffe9b0dd"); bloom.addColorStop(0.22, "#ffc46a55"); bloom.addColorStop(1, "#ffc46a00");
      c.fillStyle = bloom; c.fillRect(0, 0, vw, vh);
      // thin high clouds in long Deco bands
      for (let i = 0; i < 7; i++) {
        const y = vh * (0.08 + i * 0.05 + r() * 0.03), x0 = r() * vw * 0.6 - vw * 0.1, len = vw * (0.3 + r() * 0.5);
        const cg = c.createLinearGradient(x0, 0, x0 + len, 0);
        cg.addColorStop(0, "#ffe6c000"); cg.addColorStop(0.5, `rgba(255,${200 + i * 6},${170 + i * 8},${0.08 + r() * 0.08})`); cg.addColorStop(1, "#ffe6c000");
        c.fillStyle = cg; c.fillRect(x0, y, len, 2 + r() * 3);
      }
    }
  }

  /** The Deco sunburst: alternating gold wedges fanning up from behind the crown. Turned slowly by CSS. */
  function drawRays() {
    const size = Math.ceil(Math.hypot(vw, vh) * 2.1);
    const dpr = dprOf(1);
    rays.width = Math.round(size * dpr); rays.height = Math.round(size * dpr);
    rays.style.width = `${size}px`; rays.style.height = `${size}px`;
    const src = raySource();
    rays.style.left = `${src.x - size / 2}px`; rays.style.top = `${src.y - size / 2}px`;
    const c = rays.getContext("2d")!;
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, size, size);
    const cx = size / 2, cy = size / 2, R = size / 2;
    const n = 36;
    for (let i = 0; i < n; i++) {
      if (i % 2) continue;
      const a0 = (i / n) * Math.PI * 2, a1 = ((i + 1) / n) * Math.PI * 2;
      const g = c.createRadialGradient(cx, cy, 0, cx, cy, R);
      if (night) {
        g.addColorStop(0, "rgba(255,206,120,0)"); g.addColorStop(0.03, "rgba(255,206,120,.07)"); g.addColorStop(0.16, "rgba(255,206,120,.045)"); g.addColorStop(0.45, "rgba(255,206,120,.012)"); g.addColorStop(1, "rgba(255,206,120,0)");
      } else {
        g.addColorStop(0, "rgba(255,250,230,.45)"); g.addColorStop(0.2, "rgba(255,236,190,.17)"); g.addColorStop(0.55, "rgba(255,226,170,.05)"); g.addColorStop(1, "rgba(255,226,170,0)");
      }
      c.fillStyle = g;
      c.beginPath(); c.moveTo(cx, cy); c.arc(cx, cy, R, a0, a1); c.closePath(); c.fill();
    }
    // concentric Deco rings near the source
    c.strokeStyle = night ? "rgba(255,214,140,.10)" : "rgba(255,248,226,.35)";
    for (let k = 1; k <= 3; k++) {
      c.lineWidth = 1;
      c.beginPath(); c.arc(cx, cy, Math.min(vw, vh) * (0.12 + k * 0.07), 0, Math.PI * 2); c.stroke();
    }
  }

  let photoToken = 0;
  async function drawPhoto() {
    const token = ++photoToken;
    const P = night ? NIGHT : DAY;
    pl = placement(P);
    focus = { x: pl.x + P.focusX * pl.w, y: pl.y + P.focusY * pl.h };
    try {
      const im = await loadImg(P.file);
      if (disposed || token !== photoToken) return;
      const dpr = dprOf(1.5);
      photo.width = Math.round(vw * dpr); photo.height = Math.round(vh * dpr);
      const c = photo.getContext("2d")!;
      c.setTransform(dpr, 0, 0, dpr, 0, 0);
      c.imageSmoothingQuality = "high";
      c.drawImage(im, pl.x, pl.y, pl.w, pl.h);
      photo.classList.add("is-in");
      findLights(im, P);
    } catch {
      /* photo failed to load: the sky still runs */
    }
  }

  /** The brightest small points of the photo, so they can twinkle. */
  function findLights(im: HTMLImageElement, P: Photo) {
    const sw = 480, sh = Math.round((sw * P.h) / P.w);
    const cv = document.createElement("canvas");
    cv.width = sw; cv.height = sh;
    const c = cv.getContext("2d", { willReadFrequently: true })!;
    c.drawImage(im, 0, 0, sw, sh);
    let d: Uint8ClampedArray;
    try {
      d = c.getImageData(0, 0, sw, sh).data;
    } catch {
      lights = [];
      return;
    }
    const lum = (i: number) => (d[i] * 0.3 + d[i + 1] * 0.55 + d[i + 2] * 0.15) * (d[i + 3] / 255);
    const r = rng(9);
    const out: typeof lights = [];
    const thr = night ? 165 : 215;
    for (let y = 2; y < sh - 2; y++) {
      for (let x = 2; x < sw - 2; x++) {
        const i = (y * sw + x) * 4;
        const v = lum(i);
        if (v < thr) continue;
        if (v < lum(i - 4) || v < lum(i + 4) || v < lum(i - sw * 4) || v < lum(i + sw * 4)) continue;
        if (r() > (night ? 0.5 : 0.25)) continue;
        out.push({ x: pl.x + (x / sw) * pl.w, y: pl.y + (y / sh) * pl.h, r: 1 + r() * 2.2, ph: r() * 6.28, sp: 0.6 + r() * 2.2 });
      }
    }
    lights = out.filter((p) => p.x > -10 && p.x < vw + 10 && p.y > -10 && p.y < vh + 10).slice(0, night ? 340 : 140);
  }

  /* searchlights: bases in the streets, each sweeping on its own slow cycle */
  type Beam = { bx: number; ph: number; sp: number; span: number; w: number; a: number };
  let beams: Beam[] = [];
  function seedBeams() {
    const r = rng(41);
    const xs = [0.2, 0.38, 0.62, 0.84];
    beams = xs.map((f) => ({ bx: f, ph: r() * 6.28, sp: 0.05 + r() * 0.05, span: 0.32 + r() * 0.22, w: 0.022 + r() * 0.014, a: 0.55 + r() * 0.3 }));
  }
  function drawLight(t: number, ship: { x: number; y: number } | null) {
    const dpr = dprOf(1.5);
    const c = light.getContext("2d")!;
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, vw, vh);
    c.globalCompositeOperation = "lighter";
    if (night) {
      const len = Math.hypot(vw, vh) * 1.05;
      beams.forEach((b, i) => {
        const bx = b.bx * vw, by = vh * 1.02;
        let ang = -Math.PI / 2 + Math.sin(t * b.sp + b.ph) * b.span;
        if (ship && i === 2) ang = Math.atan2(ship.y - by, ship.x - bx); // the third light follows the airship
        const flick = 0.8 + 0.2 * noise(t * 0.3, i * 7);
        c.save();
        c.translate(bx, by);
        c.rotate(ang + Math.PI / 2);
        c.globalAlpha = b.a * flick;
        const wide = vw * b.w * 5;
        c.drawImage(beamSprite, -wide / 2, -len, wide, len);
        c.restore();
      });
      c.globalAlpha = 1;
    }
    // twinkling lights in the photo (city windows at night, gold glass glints by day), drawn from one glow sprite
    for (const p of lights) {
      const k = Math.sin(t * p.sp + p.ph);
      const v = night ? Math.max(0, k) ** 6 : Math.max(0, k) ** 14;
      if (v < 0.04) continue;
      const R = p.r * (night ? 3.2 : 5) * (0.6 + v);
      c.globalAlpha = Math.min(1, v);
      c.drawImage(glowSprite, p.x - R, p.y - R, R * 2, R * 2);
      if (!night && v > 0.5) {
        // a star glint across the glass
        c.strokeStyle = `rgba(255,250,235,${0.6 * v})`;
        c.lineWidth = 1;
        c.beginPath(); c.moveTo(p.x - R * 1.6, p.y); c.lineTo(p.x + R * 1.6, p.y); c.moveTo(p.x, p.y - R * 1.6); c.lineTo(p.x, p.y + R * 1.6); c.stroke();
      }
    }
    c.globalAlpha = 1;
    c.globalCompositeOperation = "source-over";
  }

  /* gold dust, fireworks, airship / biplane */
  type Mote = { x: number; y: number; r: number; v: number; ph: number; sp: number };
  let motes: Mote[] = [];
  function seedMotes() {
    const r = rng(5);
    const count = Math.round(Math.min(150, (vw * vh) / 14000));
    motes = Array.from({ length: count }, () => ({ x: r() * vw, y: r() * vh, r: 0.6 + r() * 1.5, v: 6 + r() * 16, ph: r() * 6.28, sp: 1 + r() * 3 }));
  }
  let sparks: Spark[] = [];
  let rockets: Rocket[] = [];
  let flash = 0;
  let nextShow = 4 + Math.random() * 5;
  let shipT = -1, shipDur = 46, nextShip = 18 + Math.random() * 14;

  function launch(x: number, ty: number, kind: number, col: string) {
    rockets.push({ x, y: vh * 0.98, vy: -(vh * 0.9), ty, kind, col, trail: [] });
  }
  function show() {
    const r = Math.random;
    const n = 1 + Math.floor(r() * 3);
    for (let i = 0; i < n; i++) {
      const x = vw * (0.18 + r() * 0.72), ty = vh * (0.1 + r() * 0.22);
      const kind = Math.floor(r() * 3); // 0 peony, 1 willow, 2 ring + crackle
      const col = r() < 0.78 ? GOLDS[Math.floor(r() * GOLDS.length)] : ACCENTS[Math.floor(r() * ACCENTS.length)];
      window.setTimeout(() => !disposed && launch(x, ty, kind, col), i * (500 + r() * 900));
    }
  }
  function burst(rk: Rocket) {
    const r = Math.random;
    const big = Math.min(vw, vh) * (rk.kind === 1 ? 0.22 : 0.17);
    const count = rk.kind === 1 ? 70 : 90;
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + r() * 0.08;
      const sp = rk.kind === 2 ? big * 1.25 : big * (0.55 + r() * 0.6);
      sparks.push({
        x: rk.x, y: rk.y, px: rk.x, py: rk.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp * 0.92, age: 0,
        life: rk.kind === 1 ? 3.2 + r() * 1.2 : 1.6 + r() * 0.8, size: 1.1 + r() * 1.1, col: rk.col,
        drag: rk.kind === 1 ? 1.6 : 2.2, grav: rk.kind === 1 ? vh * 0.09 : vh * 0.06, crackle: rk.kind === 2,
      });
    }
    flash = Math.min(1, flash + 0.5);
  }

  function drawFx(dt: number, t: number) {
    const dpr = dprOf(1.5);
    const c = fx.getContext("2d")!;
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, vw, vh);
    // airship (night) / biplane (day)
    let ship: { x: number; y: number } | null = null;
    if (shipT >= 0) {
      shipT += dt;
      const p = shipT / shipDur;
      if (p > 1) shipT = -1;
      else {
        const L = night ? Math.max(120, Math.min(220, vw * 0.11)) : Math.max(46, Math.min(80, vw * 0.04));
        const x = -L + p * (vw + L * 2);
        const y = vh * (night ? 0.16 : 0.14) + Math.sin(shipT * 0.35) * vh * 0.01 - p * vh * 0.03;
        if (night) drawAirship(c, x, y, L, t, true);
        else drawBiplane(c, x, y, L, t);
        ship = { x, y };
      }
    }
    if (night) {
      // rockets
      c.globalCompositeOperation = "lighter";
      for (let i = rockets.length - 1; i >= 0; i--) {
        const rk = rockets[i];
        rk.y += rk.vy * dt;
        rk.vy *= 1 - 0.9 * dt;
        rk.trail.push({ x: rk.x + (Math.random() - 0.5) * 1.5, y: rk.y, a: 1 });
        for (const s of rk.trail) s.a -= dt * 2.4;
        rk.trail = rk.trail.filter((s) => s.a > 0);
        for (const s of rk.trail) {
          c.fillStyle = `rgba(255,220,160,${s.a * 0.6})`;
          c.fillRect(s.x - 0.8, s.y - 0.8, 1.6, 1.6);
        }
        if (rk.y <= rk.ty) {
          burst(rk);
          rockets.splice(i, 1);
        }
      }
      // sparks with short trails
      for (let i = sparks.length - 1; i >= 0; i--) {
        const s = sparks[i];
        s.age += dt;
        if (s.age > s.life) { sparks.splice(i, 1); continue; }
        s.px = s.x; s.py = s.y;
        s.vx *= 1 - s.drag * dt; s.vy *= 1 - s.drag * dt;
        s.vy += s.grav * dt;
        s.x += s.vx * dt; s.y += s.vy * dt;
        const life = 1 - s.age / s.life;
        let a = life * life;
        if (s.crackle && s.age > s.life * 0.45) a *= Math.random() < 0.5 ? 1.4 : 0.1;
        c.strokeStyle = `rgba(${s.col},${Math.min(1, a)})`;
        c.lineWidth = s.size;
        c.beginPath(); c.moveTo(s.px, s.py); c.lineTo(s.x, s.y); c.stroke();
        if (life > 0.7) {
          c.fillStyle = `rgba(255,250,235,${(life - 0.7) * 2})`;
          c.fillRect(s.x - 1, s.y - 1, 2, 2);
        }
      }
      if (flash > 0.01) {
        // the sky lights up a touch with each burst
        c.fillStyle = `rgba(255,210,140,${flash * 0.06})`;
        c.fillRect(0, 0, vw, vh * 0.6);
        flash *= 1 - 2.5 * dt;
      }
      c.globalCompositeOperation = "source-over";
    }
    // gold dust: slow falling flecks that catch the light as they turn
    for (const m of motes) {
      m.y += m.v * dt;
      m.x += Math.sin(t * 0.5 + m.ph) * 6 * dt;
      if (m.y > vh + 4) { m.y = -4; m.x = Math.random() * vw; }
      const glint = 0.35 + 0.65 * Math.max(0, Math.sin(t * m.sp + m.ph)) ** 3;
      c.globalAlpha = (night ? 0.75 : 0.85) * glint;
      c.fillStyle = night ? "#ffd98a" : "#fff3cf";
      c.beginPath(); c.arc(m.x, m.y, m.r * (0.7 + glint * 0.5), 0, Math.PI * 2); c.fill();
    }
    c.globalAlpha = 1;
    return ship;
  }

  function resize() {
    vw = root.clientWidth || window.innerWidth;
    vh = root.clientHeight || window.innerHeight;
    const dpr = dprOf(1.5);
    for (const cv of [light, fx]) { cv.width = Math.round(vw * dpr); cv.height = Math.round(vh * dpr); }
    pl = placement(night ? NIGHT : DAY);
    const P = night ? NIGHT : DAY;
    focus = { x: pl.x + P.focusX * pl.w, y: pl.y + P.focusY * pl.h };
    drawSky();
    drawRays();
    void drawPhoto();
    seedMotes();
    seedBeams();
  }
  function applyMode() {
    root.dataset.mode = night ? "night" : "day";
    photo.classList.remove("is-in");
    resize();
  }

  let raf = 0, last = 0, acc = 0;
  const t0 = performance.now();
  function tick(step: number, t: number) {
    if (night) {
      nextShow -= step;
      if (nextShow <= 0) { show(); nextShow = 16 + Math.random() * 22; }
    }
    nextShip -= step;
    if (nextShip <= 0 && shipT < 0) { shipT = 0; shipDur = night ? 46 : 26; nextShip = 70 + Math.random() * 50; }
    const ship = drawFx(step, t);
    drawLight(t, ship);
  }
  function frame(now: number) {
    raf = requestAnimationFrame(frame);
    if (document.hidden || document.documentElement.dataset.scrolling) { last = now; return; }
    const dt = Math.min(0.1, (now - (last || now)) / 1000);
    last = now;
    acc += dt;
    if (acc < 1 / 30) return;
    const step = acc; acc = 0;
    tick(step, (now - t0) / 1000);
  }

  let rt = 0;
  const onResize = () => { clearTimeout(rt); rt = window.setTimeout(() => !disposed && resize(), 180); };
  window.addEventListener("resize", onResize);
  root.dataset.mode = night ? "night" : "day";
  resize();
  const still = () => {
    // one composed frame: a gold willow open over the city
    if (night) {
      burst({ x: vw * 0.7, y: vh * 0.14, vy: 0, ty: 0, kind: 1, col: GOLDS[0], trail: [] });
      burst({ x: vw * 0.42, y: vh * 0.2, vy: 0, ty: 0, kind: 0, col: GOLDS[2], trail: [] });
      for (let i = 0; i < 22; i++) drawFx(1 / 30, i / 30);
    }
    tick(1 / 30, 12);
  };
  if (reduce) window.setTimeout(still, 400);
  else raf = requestAnimationFrame(frame);

  // preview hook: fireworks now, or the airship/biplane part-way across
  (root as HTMLElement & { tpShow?: (shipP?: number) => void }).tpShow = (shipP?: number) => {
    if (shipP !== undefined) { shipDur = night ? 46 : 26; shipT = shipP * shipDur; } else show();
  };
  return {
    setNight(v) { if (v === night) return; night = v; applyMode(); if (reduce) window.setTimeout(still, 400); },
    showNow() { show(); },
    destroy() {
      disposed = true;
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", onResize);
      root.replaceChildren();
    },
  };
}
