/**
 * Art Deco 1927 scenery (Randy 2026-12-29, refined 2026-12-30 after "looks cheap"): a real photograph of the Chrysler
 * Building, full screen with its own sky, graded black and gold. Nothing painted over the sky any more.
 *  - Night: the city from above (Kligon5, CC BY-SA 3.0). Two searchlights sweep slowly behind the skyline, a few city
 *    lights twinkle, and now and then a small gold firework opens far off over the river.
 *  - Day: the Midtown skyline at dusk (Pixabay, CC0) with its real violet sky; the lit glass catches a soft glint.
 *  - Both: the photo drifts in very slowly (CSS), fine gold dust, film grain and a vignette (theme-deco.css).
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

/** focusX/focusY = the Chrysler crown in each photo (fractions); it lands in the middle of the area right of the
 *  sidebar, at holdY of the screen height where the photo allows. */
const NIGHT = { file: "deco-night.webp", w: 1900, h: 1080, focusX: 0.536, focusY: 0.42, holdY: 0.5 };
const DAY = { file: "deco-noon.webp", w: 1920, h: 1280, focusX: 0.485, focusY: 0.36, holdY: 0.42 };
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

type Spark = { x: number; y: number; px: number; py: number; vx: number; vy: number; age: number; life: number; size: number; col: string };
type Rocket = { x: number; y: number; vy: number; ty: number; col: string; col2: string; trail: { x: number; y: number; a: number }[] };
/** Gold and the Gatsby jewels: emerald, ruby, sapphire, amethyst, pearl. */
// Deco palette (Randy Dec 30: richer than gold): Gatsby gold, emerald, parlor teal, wine, cobalt, copper, blush, champagne
const JEWELS = ["232,190,110", "60,200,150", "90,195,215", "230,95,110", "110,145,240", "230,140,100", "240,200,190", "255,240,215"];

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
  const photo = mk("tpd-photo");
  const light = mk("tpd-light");
  const fx = mk("tpd-fx");
  const noise = makeNoise(1927);
  let vw = 0, vh = 0;
  let disposed = false;
  let pl = { x: 0, y: 0, w: 1, h: 1 };
  let lights: { x: number; y: number; r: number; ph: number; sp: number }[] = [];
  const dprOf = (cap: number) => Math.min(cap, window.devicePixelRatio || 1);
  const glowSprite = document.createElement("canvas");
  glowSprite.width = glowSprite.height = 32;
  {
    const c = glowSprite.getContext("2d")!;
    const g = c.createRadialGradient(16, 16, 0, 16, 16, 16);
    g.addColorStop(0, "rgba(255,240,205,.75)"); g.addColorStop(0.3, "rgba(255,214,150,.22)"); g.addColorStop(1, "rgba(255,214,150,0)");
    c.fillStyle = g; c.fillRect(0, 0, 32, 32);
  }
  // one searchlight beam, pointing up: a soft column that widens and fades with height
  const beamSprite = document.createElement("canvas");
  beamSprite.width = 64; beamSprite.height = 256;
  {
    const c = beamSprite.getContext("2d")!;
    const img = c.createImageData(64, 256);
    for (let y = 0; y < 256; y++) {
      const up = 1 - y / 255;
      const half = 2 + up * 28;
      const fade = Math.pow(1 - up, 1.3) * smooth(0, 0.12, 1 - up);
      for (let x = 0; x < 64; x++) {
        const d = (x - 31.5) / half;
        const a = Math.exp(-d * d * 2.4) * fade;
        const o = (y * 64 + x) * 4;
        img.data[o] = 255; img.data[o + 1] = 232; img.data[o + 2] = 190; img.data[o + 3] = Math.round(255 * Math.min(1, a * 0.3));
      }
    }
    c.putImageData(img, 0, 0);
  }

  /** Cover the screen, crown centred right of the sidebar, a little extra room for the slow drift. */
  function placement(P: Photo) {
    const sideEl = root.closest(".sk-app")?.querySelector(".sk-side") as HTMLElement | null;
    const r = sideEl?.getBoundingClientRect();
    const side = r && r.width > 0 && r.right < vw * 0.45 ? r.right : 0;
    const target = side + (vw - side) * 0.5;
    const aspect = P.w / P.h;
    const w = Math.max(vw, vh * aspect, target / P.focusX, (vw - target) / (1 - P.focusX)) * 1.03;
    const h = w / aspect;
    const x = Math.min(0, Math.max(vw - w, target - P.focusX * w));
    const y = Math.min(0, Math.max(vh - h, P.holdY * vh - P.focusY * h));
    return { x, y, w, h };
  }

  let photoToken = 0;
  async function drawPhoto() {
    const token = ++photoToken;
    const P = night ? NIGHT : DAY;
    pl = placement(P);
    root.style.setProperty("--tpd-fx", `${pl.x + P.focusX * pl.w}px`);
    root.style.setProperty("--tpd-fy", `${pl.y + P.focusY * pl.h}px`);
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
      /* photo failed to load: the base colour shows */
    }
  }

  /** The brightest small points of the photo, so a few of them can twinkle. */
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
    const lum = (i: number) => d[i] * 0.3 + d[i + 1] * 0.55 + d[i + 2] * 0.15;
    const r = rng(9);
    const out: typeof lights = [];
    const thr = night ? 170 : 205;
    for (let y = 2; y < sh - 2; y++) {
      for (let x = 2; x < sw - 2; x++) {
        const i = (y * sw + x) * 4;
        const v = lum(i);
        if (v < thr) continue;
        if (v < lum(i - 4) || v < lum(i + 4) || v < lum(i - sw * 4) || v < lum(i + sw * 4)) continue;
        if (r() > 0.3) continue;
        out.push({ x: pl.x + (x / sw) * pl.w, y: pl.y + (y / sh) * pl.h, r: 0.8 + r() * 1.4, ph: r() * 6.28, sp: 0.4 + r() * 1.2 });
      }
    }
    lights = out.filter((p) => p.x > -10 && p.x < vw + 10 && p.y > -10 && p.y < vh + 10).slice(0, night ? 160 : 50);
  }

  /* two searchlights behind the skyline, each on its own slow sweep */
  type Beam = { bx: number; ph: number; sp: number; span: number; w: number; a: number };
  let beams: Beam[] = [];
  function seedBeams() {
    const r = rng(41);
    beams = [0.3, 0.78].map((f) => ({ bx: f, ph: r() * 6.28, sp: 0.035 + r() * 0.025, span: 0.26 + r() * 0.12, w: 0.03 + r() * 0.01, a: 0.5 + r() * 0.2 }));
  }
  function drawLight(t: number) {
    const dpr = dprOf(1.5);
    const c = light.getContext("2d")!;
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, vw, vh);
    c.globalCompositeOperation = "lighter";
    if (night) {
      const len = Math.hypot(vw, vh) * 0.95;
      beams.forEach((b, i) => {
        const side = vw * 0.18;
        const bx = side + b.bx * (vw - side), by = vh * 1.04;
        const ang = -Math.PI / 2 + Math.sin(t * b.sp + b.ph) * b.span;
        c.save();
        c.translate(bx, by);
        c.rotate(ang + Math.PI / 2);
        c.globalAlpha = b.a * (0.85 + 0.15 * noise(t * 0.25, i * 7));
        const wide = vw * b.w * 5;
        c.drawImage(beamSprite, -wide / 2, -len, wide, len);
        c.restore();
      });
      c.globalAlpha = 1;
    }
    for (const p of lights) {
      const v = Math.max(0, Math.sin(t * p.sp + p.ph)) ** 10;
      if (v < 0.05) continue;
      const R = p.r * (night ? 3 : 4.2) * (0.6 + v);
      c.globalAlpha = Math.min(1, v) * (night ? 0.8 : 0.6);
      c.drawImage(glowSprite, p.x - R, p.y - R, R * 2, R * 2);
    }
    c.globalAlpha = 1;
    c.globalCompositeOperation = "source-over";
  }

  /* gold dust and distant fireworks */
  type Mote = { x: number; y: number; r: number; v: number; ph: number; sp: number };
  let motes: Mote[] = [];
  function seedMotes() {
    const r = rng(5);
    const count = Math.round(Math.min(46, (vw * vh) / 42000));
    motes = Array.from({ length: count }, () => ({ x: r() * vw, y: r() * vh, r: 0.5 + r() * 0.9, v: 4 + r() * 9, ph: r() * 6.28, sp: 0.6 + r() * 1.6 }));
  }
  let sparks: Spark[] = [];
  let flashes: { x: number; y: number; r: number; col: string; age: number }[] = [];
  let rockets: Rocket[] = [];
  let nextShow = 3 + Math.random() * 4;

  function launch(x: number, ty: number, col: string, col2: string) {
    rockets.push({ x, y: vh * 0.62, vy: -(vh * 0.55), ty, col, col2, trail: [] });
  }
  function show() {
    const r = Math.random;
    const side = vw * 0.2;
    const n = r() < 0.45 ? 1 : r() < 0.75 ? 2 : 3;
    const pick = () => JEWELS[Math.floor(r() * JEWELS.length)];
    for (let i = 0; i < n; i++) {
      const x = side + (vw - side) * (0.12 + r() * 0.76), ty = vh * (0.07 + r() * 0.14);
      const col = pick(), col2 = r() < 0.5 ? JEWELS[0] : pick();
      window.setTimeout(() => !disposed && launch(x, ty, col, col2), i * (600 + r() * 900));
    }
  }
  /** A two-colour peony far off over the river: an outer ring in one jewel, an inner ring in another, drooping slowly. */
  function burst(rk: Rocket) {
    const r = Math.random;
    const big = Math.min(vw, vh) * (0.17 + r() * 0.07);
    const ring = (count: number, k: number, col: string, life: number) => {
      for (let i = 0; i < count; i++) {
        const a = (i / count) * Math.PI * 2 + r() * 0.06;
        const sp = big * k * (0.8 + r() * 0.3);
        sparks.push({ x: rk.x, y: rk.y, px: rk.x, py: rk.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp * 0.9, age: 0, life: life + r() * 1.0, size: 1.3 + r() * 1.0, col });
      }
    };
    ring(96, 1, rk.col, 2.6);
    ring(48, 0.52, rk.col2, 2.0);
    flashes.push({ x: rk.x, y: rk.y, r: big * 0.9, col: rk.col, age: 0 });
  }

  function drawFx(dt: number, t: number) {
    const dpr = dprOf(1.5);
    const c = fx.getContext("2d")!;
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, vw, vh);
    {
      c.globalCompositeOperation = "lighter";
      for (let i = rockets.length - 1; i >= 0; i--) {
        const rk = rockets[i];
        rk.y += rk.vy * dt;
        rk.vy *= 1 - 0.8 * dt;
        rk.trail.push({ x: rk.x, y: rk.y, a: 0.7 });
        for (const s of rk.trail) s.a -= dt * 2.2;
        rk.trail = rk.trail.filter((s) => s.a > 0);
        for (const s of rk.trail) {
          c.fillStyle = `rgba(255,224,170,${s.a * 0.45})`;
          c.fillRect(s.x - 0.6, s.y - 0.6, 1.2, 1.2);
        }
        if (rk.y <= rk.ty) { burst(rk); rockets.splice(i, 1); }
      }
      for (let i = flashes.length - 1; i >= 0; i--) {
        const fl = flashes[i];
        fl.age += dt;
        if (fl.age > 0.6) { flashes.splice(i, 1); continue; }
        const k = 1 - fl.age / 0.6;
        const gr = c.createRadialGradient(fl.x, fl.y, 0, fl.x, fl.y, fl.r);
        gr.addColorStop(0, `rgba(${fl.col},${0.35 * k})`); gr.addColorStop(1, `rgba(${fl.col},0)`);
        c.fillStyle = gr; c.fillRect(fl.x - fl.r, fl.y - fl.r, fl.r * 2, fl.r * 2);
      }
      for (let i = sparks.length - 1; i >= 0; i--) {
        const s = sparks[i];
        s.age += dt;
        if (s.age > s.life) { sparks.splice(i, 1); continue; }
        s.px = s.x; s.py = s.y;
        s.vx *= 1 - 1.7 * dt; s.vy *= 1 - 1.7 * dt;
        s.vy += vh * 0.035 * dt;
        s.x += s.vx * dt; s.y += s.vy * dt;
        const life = 1 - s.age / s.life;
        c.strokeStyle = `rgba(${s.col},${Math.min(1, (night ? 1.1 : 0.95) * life * (0.4 + life))})`;
        c.lineWidth = s.size;
        c.beginPath(); c.moveTo(s.px, s.py); c.lineTo(s.x, s.y); c.stroke();
      }
      c.globalCompositeOperation = "source-over";
    }
    // champagne bubbles: fine gold rings rising slowly, wobbling, catching the light
    c.lineWidth = 0.8;
    for (const m of motes) {
      m.y -= m.v * dt;
      m.x += Math.sin(t * 1.4 + m.ph) * 6 * dt;
      if (m.y < -6) { m.y = vh + 6; m.x = Math.random() * vw; }
      const glint = 0.35 + 0.65 * Math.max(0, Math.sin(t * m.sp + m.ph)) ** 3;
      c.globalAlpha = (night ? 0.5 : 0.45) * glint;
      c.strokeStyle = night ? "#f3d495" : "#fff1cf";
      const R = m.r * 1.6;
      c.beginPath(); c.arc(m.x, m.y, R, 0, Math.PI * 2); c.stroke();
      c.fillStyle = "#fff8e8";
      c.fillRect(m.x - R * 0.45, m.y - R * 0.55, 1, 1);
    }
    c.globalAlpha = 1;
  }

  function resize() {
    vw = root.clientWidth || window.innerWidth;
    vh = root.clientHeight || window.innerHeight;
    const dpr = dprOf(1.5);
    for (const cv of [light, fx]) { cv.width = Math.round(vw * dpr); cv.height = Math.round(vh * dpr); }
    void drawPhoto();
    seedMotes();
    seedBeams();
  }
  function applyMode() {
    root.dataset.mode = night ? "night" : "day";
    photo.classList.remove("is-in");
    sparks = []; rockets = []; flashes = [];
    resize();
  }

  let raf = 0, last = 0, acc = 0;
  const t0 = performance.now();
  function tick(step: number, t: number) {
    nextShow -= step;
    if (nextShow <= 0) { show(); nextShow = 11 + Math.random() * 12; }
    drawFx(step, t);
    drawLight(t);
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
  const still = () => tick(1 / 30, 12);
  if (reduce) window.setTimeout(still, 400);
  else raf = requestAnimationFrame(frame);

  // preview hook: a firework now
  (root as HTMLElement & { tpShow?: () => void }).tpShow = () => show();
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
