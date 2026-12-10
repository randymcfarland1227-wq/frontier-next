/**
 * Aurora Holiday scenery (Randy 2026-12-09): a real photographed peak with live sky effects.
 *  - Mountain: a real photograph (see PHOTO below), peak centred in the visible area. Night = a moonlit grade
 *    with the sky cut out; day = the photo with its real sky, plus a cut-out copy on top so the sleigh flies
 *    behind the peak.
 *  - Sky (night): gradient, stars and moon.
 *  - Aurora (night only, sky only): low-res additive curtains of vertical rays, green at the base to violet.
 *  - Snow: three depth layers of falling flakes.
 *  - Now and then a sleigh team or a single leaping reindeer crosses the sky behind the peaks.
 * Pure DOM/canvas, no React; ThemeSky mounts it. Pauses when the tab is hidden; reduced motion = still frame.
 */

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

/** Classic 2D gradient noise, roughly -1..1. */
export function makeNoise(seed: number) {
  const r = rng(seed);
  const p = new Uint8Array(512);
  const a = Array.from({ length: 256 }, (_, i) => i);
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  for (let i = 0; i < 512; i++) p[i] = a[i & 255];
  const gx = [1, -1, 1, -1, 1.41, -1.41, 0, 0];
  const gy = [1, 1, -1, -1, 0, 0, 1.41, -1.41];
  return (x: number, y: number) => {
    const xi = Math.floor(x), yi = Math.floor(y);
    const xf = x - xi, yf = y - yi;
    const X = xi & 255, Y = yi & 255;
    const h00 = p[p[X] + Y] & 7, h10 = p[p[X + 1] + Y] & 7, h01 = p[p[X] + Y + 1] & 7, h11 = p[p[X + 1] + Y + 1] & 7;
    const d00 = gx[h00] * xf + gy[h00] * yf;
    const d10 = gx[h10] * (xf - 1) + gy[h10] * yf;
    const d01 = gx[h01] * xf + gy[h01] * (yf - 1);
    const d11 = gx[h11] * (xf - 1) + gy[h11] * (yf - 1);
    const u = xf * xf * xf * (xf * (xf * 6 - 15) + 10), v = yf * yf * yf * (yf * (yf * 6 - 15) + 10);
    const a1 = d00 + u * (d10 - d00), b1 = d01 + u * (d11 - d01);
    return (a1 + v * (b1 - a1)) * 0.75;
  };
}

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/* ─────────────────────────── Photo ─────────────────────────── */

/**
 * The mountain is a real photograph: Sass de Stria (Dolomites), "Cappella Passo Falzarego Sass Stria" by
 * Wolfgang Moroder on Wikimedia Commons, CC BY-SA 3.0 — edited for the Life Hub (chapel, hut and cross removed, right
 * edge extended, sky cut out, a moonlit night grade). Files in public/themes/.
 */
const PHOTO = { peakX: 0.6127, w: 2400, h: 1194 };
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

/* ─────────────────────────── Aurora ─────────────────────────── */

/** One aurora frame into a small RGBA buffer: folded curtains of vertical rays, sharp bright lower edge,
 *  green fading up into violet. Accumulated in float and tone-mapped so overlaps glow instead of clipping. */
let auroraAcc: Float32Array | null = null;
export function renderAurora(buf: Uint8ClampedArray, W: number, H: number, t: number, n: (x: number, y: number) => number) {
  if (!auroraAcc || auroraAcc.length !== W * H * 3) auroraAcc = new Float32Array(W * H * 3);
  const A = auroraAcc;
  A.fill(0);
  const curtains = [
    { y: 0.56, amp: 0.22, fold: 1.35, sp: 0.03, rays: 64, hgt: 0.62, a: 1.25, seed: 0, warm: 0 },
    { y: 0.4, amp: 0.12, fold: 2.0, sp: -0.022, rays: 96, hgt: 0.42, a: 0.55, seed: 11, warm: 0 },
    { y: 0.7, amp: 0.09, fold: 0.85, sp: 0.018, rays: 44, hgt: 0.5, a: 0.5, seed: 23, warm: 1 },
  ];
  for (const cu of curtains) {
    for (let x = 0; x < W; x++) {
      const u = x / W;
      const base = H * (cu.y + cu.amp * (n(u * cu.fold + t * cu.sp, cu.seed) * 1.3 + 0.45 * n(u * cu.fold * 3.2 - t * 0.07, cu.seed + 3)));
      const r1 = 0.5 + 0.5 * n(u * cu.rays + t * 0.25, cu.seed + 5);
      const r2 = 0.5 + 0.5 * n(u * cu.rays * 3.1 - t * 0.45, cu.seed + 9);
      const ray = (0.3 + 0.7 * r1 * r1) * (0.65 + 0.7 * r2);
      const env = smooth(0, 0.18, u) * smooth(1, 0.82, u) * Math.min(1, Math.max(0, 0.25 + n(u * 1.3 - t * 0.025, cu.seed + 17) * 1.4));
      const inten = ray * env * cu.a;
      if (inten < 0.01) continue;
      const hp = H * cu.hgt * (0.7 + 0.6 * r1);
      const y0 = Math.max(0, Math.floor(base - hp)), y1 = Math.min(H - 1, Math.ceil(base + 4));
      for (let y = y0; y <= y1; y++) {
        const d = (base - y) / hp;
        const p = d < 0 ? Math.exp(-(((d * hp) / 1.6) ** 2)) : Math.exp(-d * 2.4) * (1 - d * d * d) + 0.7 * Math.exp(-d * 22);
        if (p <= 0.002) continue;
        const v = inten * p;
        const k = smooth(0.3, 0.85, d);
        let r = mix(70, 150, k), g = mix(255, 40, k), b = mix(140, 230, k);
        if (cu.warm) { r = mix(90, 230, k); g = mix(255, 50, k); b = mix(120, 150, k); }
        const o = (y * W + x) * 3;
        A[o] += r * v; A[o + 1] += g * v; A[o + 2] += b * v;
      }
    }
  }
  for (let i = 0, j = 0; i < A.length; i += 3, j += 4) {
    const r = 255 * (1 - Math.exp(-A[i] / 105)), g = 255 * (1 - Math.exp(-A[i + 1] / 105)), b = 255 * (1 - Math.exp(-A[i + 2] / 105));
    buf[j] = r; buf[j + 1] = g; buf[j + 2] = b; buf[j + 3] = Math.max(r, g, b);
  }
}

/* ─────────────────────────── Sleigh / reindeer ─────────────────────────── */

/** One reindeer facing right at (x, y), body length L, gallop phase ph. */
function drawDeer(c: CanvasRenderingContext2D, x: number, y: number, L: number, ph: number) {
  const s = L / 40;
  c.save();
  c.translate(x, y);
  c.scale(s, s);
  // legs (two-segment, galloping): front pair and back pair out of phase
  c.lineCap = "round";
  c.lineWidth = 2.6;
  const leg = (hx: number, hy: number, a: number) => {
    const k1 = hx + Math.sin(a) * 7, k1y = hy + 7;
    const f1 = k1 + Math.sin(a + 1.2) * 6, f1y = k1y + 7;
    c.beginPath(); c.moveTo(hx, hy); c.lineTo(k1, k1y); c.lineTo(f1, f1y); c.stroke();
  };
  leg(13, 3, ph + 0.4); leg(10, 3, ph + 1.1); leg(-12, 3, ph + Math.PI); leg(-15, 3, ph + Math.PI + 0.6);
  // body
  c.beginPath();
  c.ellipse(0, 0, 17, 6.5, -0.05 + Math.sin(ph) * 0.06, 0, Math.PI * 2);
  c.fill();
  // neck + head
  c.beginPath();
  c.moveTo(12, -3); c.quadraticCurveTo(19, -8, 21, -14); c.lineTo(25, -15); c.quadraticCurveTo(29, -14, 30, -11.5);
  c.lineTo(23, -9); c.quadraticCurveTo(19, -3, 15, 3); c.closePath(); c.fill();
  // ear + tail
  c.beginPath(); c.moveTo(21, -15); c.lineTo(18, -18); c.lineTo(20, -14); c.fill();
  c.beginPath(); c.ellipse(-17, -4, 3, 1.6, -0.6, 0, Math.PI * 2); c.fill();
  // antlers (branching)
  c.lineWidth = 1.3;
  const antler = (dx: number) => {
    c.beginPath();
    c.moveTo(22 + dx, -15); c.quadraticCurveTo(19 + dx, -22, 13 + dx, -26);
    c.moveTo(19.5 + dx, -20.5); c.lineTo(23 + dx, -25);
    c.moveTo(16.5 + dx, -23.5); c.lineTo(18 + dx, -29);
    c.moveTo(14.5 + dx, -25.2); c.lineTo(11 + dx, -27.5);
    c.stroke();
  };
  antler(0); antler(-2.5);
  c.restore();
}

function drawSleigh(c: CanvasRenderingContext2D, x: number, y: number, L: number, bob: number) {
  const s = L / 60;
  c.save();
  c.translate(x, y + bob);
  c.scale(s, s);
  // runner with curled front
  c.lineWidth = 2.4; c.lineCap = "round";
  c.beginPath(); c.moveTo(-30, 14); c.lineTo(22, 14); c.quadraticCurveTo(34, 14, 33, 4); c.quadraticCurveTo(32, -1, 27, 2); c.stroke();
  c.beginPath(); c.moveTo(-18, 14); c.lineTo(-16, 8); c.moveTo(14, 14); c.lineTo(12, 8); c.stroke();
  // body: high scrolled back, low front
  c.beginPath();
  c.moveTo(-32, -10); c.quadraticCurveTo(-36, -18, -28, -20); c.quadraticCurveTo(-22, -20, -24, -12);
  c.lineTo(-22, 0); c.lineTo(14, 0); c.quadraticCurveTo(22, -2, 24, -9); c.quadraticCurveTo(26, -13, 22, -12);
  c.lineTo(20, -6); c.lineTo(-14, -6); c.lineTo(-18, 9); c.lineTo(-30, 9); c.closePath(); c.fill();
  // sack of gifts
  c.beginPath(); c.ellipse(-20, -14, 9, 9, 0.3, 0, Math.PI * 2); c.fill();
  c.beginPath(); c.moveTo(-24, -22); c.lineTo(-21, -27); c.lineTo(-17, -22); c.fill();
  // driver: round body, head, pointed cap with bobble
  c.beginPath(); c.ellipse(-4, -12, 8, 9, 0, 0, Math.PI * 2); c.fill();
  c.beginPath(); c.arc(-2, -25, 5, 0, Math.PI * 2); c.fill();
  c.beginPath(); c.moveTo(-7, -27); c.quadraticCurveTo(-4, -38, 6, -36); c.lineTo(3, -27); c.fill();
  c.beginPath(); c.arc(7, -36, 2.2, 0, Math.PI * 2); c.fill();
  // arm holding the reins
  c.lineWidth = 3; c.beginPath(); c.moveTo(0, -15); c.lineTo(9, -10); c.stroke();
  c.restore();
}

/* ─────────────────────────── Mount ─────────────────────────── */

export type AuroraHandle = { setNight: (night: boolean) => void; destroy: () => void; flyNow: () => void };

export function mountAurora(root: HTMLElement, startNight: boolean): AuroraHandle {
  const reduce = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
  let night = startNight;
  const mk = (cls: string) => {
    const cv = document.createElement("canvas");
    cv.className = cls;
    root.appendChild(cv);
    return cv;
  };
  const sky = mk("tpa-sky");
  const back = mk("tpa-back");
  const aurora = mk("tpa-aurora");
  const fly = mk("tpa-fly");
  const land = mk("tpa-land");
  const snow = mk("tpa-snow");
  const stars2 = document.createElement("div");
  stars2.className = "tpa-twinkle";
  root.insertBefore(stars2, back);
  const noise = makeNoise(77);
  const aW = 360, aH = 150;
  aurora.width = aW; aurora.height = aH;
  const actx = aurora.getContext("2d")!;
  const aimg = actx.createImageData(aW, aH);
  let vw = 0, vh = 0;
  let disposed = false;

  function drawSky() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    sky.width = Math.round(vw * dpr); sky.height = Math.round(vh * dpr);
    const c = sky.getContext("2d")!;
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    const g = c.createLinearGradient(0, 0, 0, vh);
    if (night) {
      g.addColorStop(0, "#01030a"); g.addColorStop(0.45, "#040d1f"); g.addColorStop(0.75, "#0a1f36"); g.addColorStop(1, "#10304a");
    } else {
      g.addColorStop(0, "#1c64c4"); g.addColorStop(0.4, "#4a97e4"); g.addColorStop(0.72, "#a8d2f6"); g.addColorStop(1, "#dcecfb");
    }
    c.fillStyle = g; c.fillRect(0, 0, vw, vh);
    const r = rng(5);
    if (night) {
      // star field: many faint, a few bright, a hint of the milky way band
      for (let i = 0; i < 900; i++) {
        const x = r() * vw, y = Math.pow(r(), 1.3) * vh * 0.7;
        const band = Math.exp(-(((x / vw - y / vh * 0.8 - 0.25) * 4) ** 2));
        if (r() > 0.35 + band * 0.6) continue;
        const m = r();
        c.globalAlpha = 0.25 + m * 0.75 * (1 - y / vh);
        c.fillStyle = m > 0.97 ? "#fff3d6" : m > 0.9 ? "#d6e6ff" : "#ffffff";
        const s = m > 0.985 ? 1.8 : m > 0.9 ? 1.2 : 0.7;
        c.beginPath(); c.arc(x, y, s, 0, Math.PI * 2); c.fill();
      }
      c.globalAlpha = 1;
      // moon with soft halo and maria
      const mx = vw * 0.8, my = vh * 0.13, mr = Math.max(22, Math.min(38, vw * 0.022));
      const halo = c.createRadialGradient(mx, my, mr, mx, my, mr * 7);
      halo.addColorStop(0, "#bcd6ff40"); halo.addColorStop(1, "#bcd6ff00");
      c.fillStyle = halo; c.beginPath(); c.arc(mx, my, mr * 7, 0, Math.PI * 2); c.fill();
      const disc = c.createRadialGradient(mx - mr * 0.3, my - mr * 0.3, mr * 0.1, mx, my, mr);
      disc.addColorStop(0, "#fffdf3"); disc.addColorStop(0.7, "#e9ecef"); disc.addColorStop(1, "#c9d0da");
      c.fillStyle = disc; c.beginPath(); c.arc(mx, my, mr, 0, Math.PI * 2); c.fill();
      c.fillStyle = "#9aa6b833";
      for (const [dx, dy, rr] of [[-0.3, -0.2, 0.28], [0.2, 0.1, 0.22], [-0.05, 0.35, 0.18], [0.35, -0.3, 0.12]]) {
        c.beginPath(); c.arc(mx + dx * mr, my + dy * mr, rr * mr, 0, Math.PI * 2); c.fill();
      }
      // twinkling bright stars as a CSS layer
      const pts: string[] = [];
      for (let i = 0; i < 70; i++) pts.push(`${Math.round(r() * vw)}px ${Math.round(r() * vh * 0.45)}px 0 ${r() < 0.2 ? 1 : 0}px #fff`);
      stars2.style.boxShadow = pts.join(",");
    } else {
      // sun glow upper left
      const sx = vw * 0.18, sy = vh * 0.12;
      const glow = c.createRadialGradient(sx, sy, 0, sx, sy, vw * 0.35);
      glow.addColorStop(0, "#fffbe8ff"); glow.addColorStop(0.06, "#fff6d0ee"); glow.addColorStop(0.2, "#ffe9a844"); glow.addColorStop(1, "#ffe9a800");
      c.fillStyle = glow; c.fillRect(0, 0, vw, vh);
      stars2.style.boxShadow = "none";
    }
  }

  /** Where the photo goes: bottom-anchored, peak centred in the area right of the sidebar, never leaving a gap. */
  function placement(fullHeight: boolean) {
    const sideEl = root.closest(".sk-app")?.querySelector(".sk-side") as HTMLElement | null;
    const r = sideEl?.getBoundingClientRect();
    const side = r && r.width > 0 && r.right < vw * 0.45 ? r.right : 0;
    const target = side + (vw - side) / 2;
    const p = PHOTO.peakX, aspect = PHOTO.w / PHOTO.h;
    const want = fullHeight ? vh : vh * 0.8;
    const w = Math.max(want * aspect, vw, target / p, (vw - target) / (1 - p));
    const h = w / aspect;
    return { x: target - p * w, y: vh - h, w, h };
  }
  let photoToken = 0;
  async function drawLand() {
    const token = ++photoToken;
    const dpr = Math.min(1.5, window.devicePixelRatio || 1);
    try {
      if (night) {
        const im = await loadImg("aurora-night.webp");
        if (disposed || token !== photoToken) return;
        back.width = 1; back.height = 1;
        const pl = placement(false);
        land.width = Math.round(vw * dpr); land.height = Math.round(vh * dpr);
        const c = land.getContext("2d")!;
        c.setTransform(dpr, 0, 0, dpr, 0, 0);
        c.drawImage(im, pl.x, pl.y, pl.w, pl.h);
      } else {
        const [im, mask] = await Promise.all([loadImg("aurora-day.webp"), loadImg("aurora-mask.png")]);
        if (disposed || token !== photoToken) return;
        const pl = placement(true);
        for (const cv of [back, land]) { cv.width = Math.round(vw * dpr); cv.height = Math.round(vh * dpr); }
        const b = back.getContext("2d")!;
        b.setTransform(dpr, 0, 0, dpr, 0, 0);
        b.drawImage(im, pl.x, pl.y, pl.w, pl.h);
        // the cut-out copy on top: photo, then keep only where the mask is solid
        const c = land.getContext("2d")!;
        c.setTransform(dpr, 0, 0, dpr, 0, 0);
        c.drawImage(im, pl.x, pl.y, pl.w, pl.h);
        c.globalCompositeOperation = "destination-in";
        c.drawImage(mask, pl.x, pl.y, pl.w, pl.h);
        c.globalCompositeOperation = "source-over";
      }
      land.classList.add("is-in");
    } catch {
      /* photo failed to load: the sky effects still run */
    }
  }

  // snow particles
  type Flake = { x: number; y: number; r: number; v: number; ph: number; l: number };
  let flakes: Flake[] = [];
  function seedSnow() {
    const r = rng(3);
    const count = Math.round(Math.min(220, (vw * vh) / 9000));
    flakes = Array.from({ length: count }, () => {
      const l = r() < 0.55 ? 0 : r() < 0.7 ? 1 : 2;
      return { x: r() * vw, y: r() * vh, r: [0.9, 1.6, 2.6][l] * (0.7 + r() * 0.6), v: [14, 26, 44][l] * (0.7 + r() * 0.6), ph: r() * 6.28, l };
    });
  }
  function drawSnow(dt: number, t: number) {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const c = snow.getContext("2d")!;
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, vw, vh);
    const wind = 8 + 10 * Math.sin(t * 0.07);
    for (const f of flakes) {
      f.y += f.v * dt;
      f.x += (wind * (f.l + 1) * 0.5 + Math.sin(t * 0.8 + f.ph) * 9) * dt;
      if (f.y > vh + 4) { f.y = -4; f.x = Math.random() * vw; }
      if (f.x > vw + 4) f.x = -4;
      c.globalAlpha = [0.55, 0.75, 0.9][f.l];
      c.fillStyle = night ? "#eef4ff" : "#ffffff";
      if (f.l === 2) { c.shadowColor = night ? "#ffffff88" : "#6f95c088"; c.shadowBlur = 4; } else c.shadowBlur = 0;
      c.beginPath(); c.arc(f.x, f.y, f.r, 0, Math.PI * 2); c.fill();
    }
    c.globalAlpha = 1; c.shadowBlur = 0;
  }

  // flyer (sleigh team or one leaping reindeer)
  let flyT = -1, flyKind = 0, nextFly = 7 + Math.random() * 5, flyDur = 16;
  const trail: { x: number; y: number; a: number }[] = [];
  function drawFly(dt: number) {
    const c = fly.getContext("2d")!;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, vw, vh);
    c.shadowBlur = 0;
    if (flyT < 0) return;
    flyT += dt;
    const p = flyT / flyDur;
    if (p > 1.05 && trail.length === 0) { flyT = -1; return; }
    const L = Math.max(26, Math.min(44, vw * 0.026));
    const x = -L * 8 + p * (vw + L * 12);
    // the route crosses in front of the moon (0.8 vw, 0.13 vh) so the team silhouettes against it
    const y = vh * 0.13 + (x / vw - 0.8) * (x / vw - 0.8) * vh * 0.22 + (flyKind ? vh * 0.03 : 0) + Math.sin(flyT * 1.4) * 4;
    const ink = night ? "#0a1220" : "#2a1f24";
    c.fillStyle = ink; c.strokeStyle = ink;
    // golden dust trail
    if (p <= 1) trail.push({ x: x - (flyKind ? L * 0.6 : L * 1.2), y: y + L * 0.2, a: 1 });
    for (let i = trail.length - 1; i >= 0; i--) {
      const s = trail[i];
      s.a -= dt * 0.7; s.y += dt * 6;
      if (s.a <= 0) { trail.splice(i, 1); continue; }
      c.globalAlpha = s.a * (night ? 0.9 : 0.7);
      c.fillStyle = night ? "#ffe6a3" : "#fff2c4";
      c.beginPath(); c.arc(s.x + Math.sin(i) * 3, s.y + Math.cos(i * 1.7) * 3, 1.2 + s.a, 0, Math.PI * 2); c.fill();
    }
    c.globalAlpha = 1; c.fillStyle = ink;
    if (p > 1) return;
    // a faint moonlit rim so the silhouettes read against the dark sky
    c.shadowColor = night ? "#bcd6ffb0" : "#ffffff80"; c.shadowBlur = night ? 7 : 4;
    const ph = flyT * 9;
    if (flyKind === 0) {
      drawSleigh(c, x - L * 1.6, y + L * 0.2, L * 1.6, Math.sin(ph * 0.5) * 1.5);
      // reins
      c.lineWidth = 0.8; c.globalAlpha = 0.8;
      c.beginPath(); c.moveTo(x - L * 1.4, y - L * 0.1); c.lineTo(x + L * 3.4, y - L * 0.25); c.stroke();
      c.globalAlpha = 1;
      for (let k = 0; k < 4; k++) drawDeer(c, x + k * L * 1.05, y - k * L * 0.04 + Math.sin(ph + k) * 1.5, L, ph + k * 0.7);
    } else {
      drawDeer(c, x, y + Math.sin(ph * 0.5) * L * 0.25, L * 1.3, ph * 0.9);
    }
  }

  function resize() {
    vw = root.clientWidth || window.innerWidth;
    vh = root.clientHeight || window.innerHeight;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    snow.width = Math.round(vw * dpr); snow.height = Math.round(vh * dpr);
    fly.width = Math.round(vw * dpr); fly.height = Math.round(vh * dpr * 0.6);
    drawSky();
    void drawLand();
    seedSnow();
  }
  function applyMode() {
    root.dataset.mode = night ? "night" : "day";
    drawSky(); void drawLand();
    if (!night) actx.clearRect(0, 0, aW, aH);
  }

  let raf = 0, last = 0, acc = 0;
  const t0 = performance.now();
  function frame(now: number) {
    raf = requestAnimationFrame(frame);
    if (document.hidden) { last = now; return; }
    const dt = Math.min(0.1, (now - (last || now)) / 1000);
    last = now;
    const t = (now - t0) / 1000;
    acc += dt;
    if (acc < 1 / 30) return; // ~30fps is plenty for drifting scenery
    const step = acc; acc = 0;
    drawSnow(step, t);
    if (night) { renderAurora(aimg.data, aW, aH, t, noise); actx.putImageData(aimg, 0, 0); }
    nextFly -= step;
    if (nextFly <= 0 && flyT < 0) { flyT = 0; flyKind = Math.random() < 0.6 ? 0 : 1; flyDur = flyKind ? 11 : 17; nextFly = 28 + Math.random() * 30; }
    drawFly(step);
  }

  let rt = 0;
  const onResize = () => { clearTimeout(rt); rt = window.setTimeout(() => !disposed && resize(), 180); };
  window.addEventListener("resize", onResize);
  resize();
  applyMode();
  if (reduce) {
    drawSnow(0, 0);
    if (night) { renderAurora(aimg.data, aW, aH, 40, noise); actx.putImageData(aimg, 0, 0); }
  } else raf = requestAnimationFrame(frame);

  // preview hook: start a crossing (optionally part-way through, 0..1)
  (root as HTMLElement & { tpFly?: (p?: number, kind?: number) => void }).tpFly = (p = 0, kind = 0) => { flyKind = kind; flyDur = kind ? 11 : 17; flyT = p * flyDur; trail.length = 0; };
  return {
    setNight(v) { if (v === night) return; night = v; applyMode(); if (reduce && night) { renderAurora(aimg.data, aW, aH, 40, noise); actx.putImageData(aimg, 0, 0); } },
    flyNow() { flyT = 0; flyKind = 0; flyDur = 17; },
    destroy() {
      disposed = true;
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", onResize);
      root.replaceChildren();
    },
  };
}
