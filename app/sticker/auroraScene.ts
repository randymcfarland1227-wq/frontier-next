/**
 * Aurora Holiday scenery (Randy 2026-12-09): a realistic winter range, not drawn shapes.
 *  - Terrain: a 2D ridged-multifractal heightmap rendered in perspective (column ray-march, front to back),
 *    lit per sample by the moon (night) or sun (day), snow on gentle high slopes, conifer forest low down,
 *    cavity shading in the gullies and atmospheric haze with distance. Rendered once per resize / mode.
 *  - Sky: gradient, stars and moon (night) or sun and drifting clouds (day).
 *  - Aurora (night only, sky only): low-res additive curtains of vertical rays, green at the base to violet.
 *  - Snow: three depth layers of falling flakes.
 *  - Now and then a sleigh team or a single leaping reindeer crosses the sky behind the peaks.
 * Pure DOM/canvas, no React; ThemeSky mounts it. Pauses when the tab is hidden; reduced motion = still frame.
 */

type RGB = [number, number, number];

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
const mixC = (a: RGB, b: RGB, t: number): RGB => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];

/* ─────────────────────────── Terrain ─────────────────────────── */

const NX = 1536, NZ = 900; // heightmap cells (across, into the distance)
type Terrain = { h: Float32Array; snow: Float32Array; tree: Float32Array; cav: Float32Array; nx: Float32Array; ny: Float32Array; nz: Float32Array };
let terrainCache: Promise<Terrain> | null = null;

const idle = () => new Promise<void>((res) => setTimeout(res, 0));

/** Heightmap + per-cell attributes. Built once per page in small chunks so it never blocks a frame for long. */
export function buildTerrain(sync = false): Promise<Terrain> {
  if (terrainCache) return terrainCache;
  terrainCache = (async () => {
    const n1 = makeNoise(7), n2 = makeNoise(19), n3 = makeNoise(31);
    const h = new Float32Array(NX * NZ);
    for (let z = 0; z < NZ; z++) {
      // far rows hold the big peaks, the near rows a low forested valley
      const env = 0.06 + 0.94 * smooth(60, 300, z) + 0.75 * smooth(520, 860, z);
      for (let x = 0; x < NX; x++) {
        // domain warp so ridges wander like real ones
        const wx = x + 38 * n2(x / 260, z / 260), wz = z + 38 * n2(x / 260 + 7.3, z / 260 + 2.1);
        let f = 1 / 170, amp = 1, sum = 0, weight = 1;
        for (let o = 0; o < 6; o++) {
          let s = 1 - Math.abs(n1(wx * f, wz * f * 1.25));
          s *= s;
          s *= weight;
          weight = Math.min(1, Math.max(0, s * 2));
          sum += s * amp;
          f *= 2.07;
          amp *= 0.5;
        }
        const base = 0.25 * (n3(x / 500, z / 400) + 1);
        h[z * NX + x] = Math.pow(sum * 0.62 + base * 0.3, 1.5) * env;
      }
      if (!sync && (z & 31) === 31) await idle();
    }
    const at = (x: number, z: number) => h[Math.min(NZ - 1, Math.max(0, z)) * NX + Math.min(NX - 1, Math.max(0, x))];
    const M = NX * NZ;
    const snow = new Float32Array(M), tree = new Float32Array(M), cav = new Float32Array(M);
    const nx = new Float32Array(M), ny = new Float32Array(M), nz = new Float32Array(M);
    const nt = makeNoise(53);
    for (let z = 0; z < NZ; z++) {
      for (let x = 0; x < NX; x++) {
        const i = z * NX + x;
        const k = 40; // height → slope scale
        let ax = (at(x - 1, z) - at(x + 1, z)) * k, az = (at(x, z - 1) - at(x, z + 1)) * k, ay = 1;
        const l = Math.hypot(ax, ay, az);
        ax /= l; ay /= l; az /= l;
        nx[i] = ax; ny[i] = ay; nz[i] = az;
        const hv = h[i];
        const blur = (at(x - 5, z) + at(x + 5, z) + at(x, z - 5) + at(x, z + 5) + at(x - 3, z - 3) + at(x + 3, z + 3) + at(x - 3, z + 3) + at(x + 3, z - 3)) / 8;
        cav[i] = Math.max(-1, Math.min(1, (hv - blur) * 40));
        const jitter = nt(x / 18, z / 18) * 0.05 + nt(x / 5, z / 5) * 0.03 + nt(x / 1.7, z / 1.7) * 0.02;
        // winter: snow lies on every gentle slope; higher up it clings to steeper ground too
        // (snow uses a softer slope than the lighting so it settles on the high faces)
        const sy2 = ay / Math.hypot(ax * 0.62, ay, az * 0.62);
        const thr = mix(0.86, 0.66, smooth(0.15, 0.8, hv));
        snow[i] = smooth(thr - 0.05, thr + 0.02, sy2 + jitter * 2.4);
        const treeline = 0.42 + nt(x / 90, z / 90) * 0.08;
        const forest = (1 - smooth(treeline - 0.06, treeline, hv)) * smooth(0.55, 0.8, ay);
        const clump = smooth(-0.15, 0.35, nt(x / 2.2, z / 2.2) + nt(x / 9, z / 9) * 0.6);
        tree[i] = forest * clump;
      }
      if (!sync && (z & 63) === 63) await idle();
    }
    return { h, snow, tree, cav, nx, ny, nz };
  })();
  return terrainCache;
}

type Palette = {
  rockLit: RGB; rockDark: RGB; snowLit: RGB; snowDark: RGB; treeLit: RGB; treeDark: RGB; haze: RGB; hazeFar: RGB;
  light: [number, number, number]; ambient: number; tint?: RGB;
};

const NIGHT: Palette = {
  rockLit: [52, 60, 78], rockDark: [5, 7, 13], snowLit: [168, 186, 214], snowDark: [22, 30, 52],
  treeLit: [20, 34, 36], treeDark: [3, 7, 9], haze: [10, 22, 40], hazeFar: [20, 42, 64],
  light: [0.66, 0.48, -0.5], ambient: 0.1, tint: [12, 40, 22],
};
const DAY: Palette = {
  rockLit: [120, 104, 92], rockDark: [26, 30, 42], snowLit: [255, 255, 255], snowDark: [128, 158, 205],
  treeLit: [36, 72, 50], treeDark: [6, 22, 18], haze: [150, 196, 236], hazeFar: [178, 214, 245],
  light: [-0.62, 0.6, -0.45], ambient: 0.22,
};

/** 256×256 tiling rock texture (cracks + strata), sampled by (across, height) so cliff faces get crisp detail. */
let rockTex: Float32Array | null = null;
function getRockTex() {
  if (rockTex) return rockTex;
  const n = makeNoise(5), T = new Float32Array(256 * 256);
  for (let y = 0; y < 256; y++)
    for (let x = 0; x < 256; x++) {
      // periodic sampling on a torus-ish trick: blend 4 shifted samples so it tiles
      const f = (u: number, v: number) => n(u / 9, v / 5) * 0.55 + n(u / 3.5, v / 2) * 0.3 + n(u / 1.4, v / 1.1) * 0.15;
      const u = x / 256, v = y / 256;
      const a = f(x, y), b = f(x - 256, y), c = f(x, y - 256), d = f(x - 256, y - 256);
      T[y * 256 + x] = mix(mix(a, b, u), mix(c, d, u), v);
    }
  rockTex = T;
  return T;
}

/** Perspective render of the terrain into RGBA (transparent sky). */
export function renderTerrain(t: Terrain, W: number, H: number, night: boolean): Uint8ClampedArray {
  const pal = night ? NIGHT : DAY;
  const [lx0, ly0, lz0] = pal.light;
  const ll = Math.hypot(lx0, ly0, lz0);
  const lx = lx0 / ll, ly = ly0 / ll, lz = lz0 / ll;
  const out = new Uint8ClampedArray(W * H * 4);
  const HS = 80; // height units → cells
  const camX = NX / 2, camZ = 2, camH = 0.22 * HS;
  const horizon = H * 0.7;
  const fov = 0.72 * Math.min(1, Math.max(0.55, W / H / 2.3));
  const scale = W / 2 / fov;
  const treeH = 0.02 * HS;
  const { h, snow, tree, cav, nx, ny, nz } = t;
  const fogOf = (z: number) => 1 - Math.exp(-z / (night ? 700 : 900));
  const grain = rng(99);
  const RT = getRockTex();
  for (let col = 0; col < W; col++) {
    const dir = ((col + 0.5) / W) * 2 - 1;
    let ybuf = H;
    let prev: RGB | null = null, prevH = 0;
    let z = 1.5, dz = 0.35;
    while (z < NZ - 4 && ybuf > 0) {
      const wx = camX + dir * fov * z, wz = camZ + z;
      if (wx < 1 || wx >= NX - 2) { z += dz; dz *= 1.012; continue; }
      const x0 = wx | 0, z0 = wz | 0, fx = wx - x0, fz = wz - z0;
      const i = z0 * NX + x0;
      const bl = (arr: Float32Array) => {
        const a = arr[i] + (arr[i + 1] - arr[i]) * fx;
        const b = arr[i + NX] + (arr[i + NX + 1] - arr[i + NX]) * fx;
        return a + (b - a) * fz;
      };
      const tr = bl(tree);
      const hv = bl(h) * HS + tr * treeH * (0.6 + 0.4 * Math.sin(wx * 2.3) * Math.sin(wz * 1.7));
      const sy = horizon + ((camH - hv) * scale) / z;
      if (sy < ybuf) {
        const sn = bl(snow), cv = bl(cav);
        const anx = bl(nx), any = bl(ny), anz = bl(nz);
        const dif = Math.max(0, anx * lx + any * ly + anz * lz);
        const lit = Math.min(1, pal.ambient + Math.pow(dif, 1.25) * (1 - pal.ambient) * 1.3);
        const occl = 0.75 + 0.25 * Math.max(-1, Math.min(1, cv * 1.5));
        let c = mixC(pal.rockDark, pal.rockLit, lit);
        // strata / rock texture
                const s = sn * (1 - tr);
        const rocky = (1 - s) * (1 - Math.min(1, tr * 1.3)) * (1 - fogOf(z));
        if (s > 0) c = mixC(c, mixC(pal.snowDark, pal.snowLit, Math.pow(lit, 0.8)), s);
        if (tr > 0) c = mixC(c, mixC(pal.treeDark, pal.treeLit, lit * 0.8), Math.min(1, tr * 1.3));
        if (pal.tint && s > 0) c = [c[0] + pal.tint[0] * any * s, c[1] + pal.tint[1] * any * s, c[2] + pal.tint[2] * any * s];
        c = [c[0] * occl, c[1] * occl, c[2] * occl];
        // atmospheric depth
        const fog = fogOf(z);
        const hz = mixC(pal.haze, pal.hazeFar, smooth(200, 800, z));
        c = mixC(c, hz, fog * (night ? 0.85 : 0.8));
        const top = Math.max(0, Math.floor(sy));
        // shade across the span from this sample (top) to the previous one (bottom): no banding
        const pc = prev ?? c;
        const span = Math.max(1, ybuf - sy);
        for (let y = top; y < ybuf; y++) {
          const k = Math.min(1, (y - sy) / span);
          const g = (grain() - 0.5) * 5;
          let fade = z < 60 ? 1 - ((y - top) / H) * 0.6 : 1;
          // crisp rock detail: texture indexed by position across and the height at this pixel
          const hp = hv + (prevH - hv) * k;
          const tx = RT[((((wx * 2.2) | 0) & 255) + ((((hp * 2.6) | 0) & 255) << 8))];
          fade *= 1 + tx * 0.75 * rocky + tx * 0.12 * (1 - rocky);
          const o = (y * W + col) * 4;
          out[o] = (c[0] + (pc[0] - c[0]) * k) * fade + g;
          out[o + 1] = (c[1] + (pc[1] - c[1]) * k) * fade + g;
          out[o + 2] = (c[2] + (pc[2] - c[2]) * k) * fade + g;
          out[o + 3] = 255;
        }
        // anti-aliased skyline: partial alpha on the pixel the ridge only partly covers
        if (top > 0) {
          const o = ((top - 1) * W + col) * 4;
          const cover = top - sy;
          if (cover > 0 && out[o + 3] === 0) { out[o] = c[0]; out[o + 1] = c[1]; out[o + 2] = c[2]; out[o + 3] = 255 * cover; }
        }
        prev = c;
        prevH = hv;
        ybuf = top;
      }
      z += dz;
      dz = Math.min(0.5, dz * 1.004);
    }
  }
  return out;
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
  const clouds = mk("tpa-clouds");
  const aurora = mk("tpa-aurora");
  const fly = mk("tpa-fly");
  const land = mk("tpa-land");
  const snow = mk("tpa-snow");
  const stars2 = document.createElement("div");
  stars2.className = "tpa-twinkle";
  root.insertBefore(stars2, clouds);
  const noise = makeNoise(77);
  const aW = 360, aH = 150;
  aurora.width = aW; aurora.height = aH;
  const actx = aurora.getContext("2d")!;
  const aimg = actx.createImageData(aW, aH);
  let terrain: Terrain | null = null;
  let vw = 0, vh = 0;
  let disposed = false;

  const landTop = () => vh * 0.38; // terrain canvas covers the lower 62%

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

  function drawClouds() {
    if (night) { clouds.width = 1; clouds.height = 1; return; }
    // fBm cloud bank, drawn once and drifted with CSS
    const W = 640, H = 220;
    clouds.width = W * 2; clouds.height = H;
    const c = clouds.getContext("2d")!;
    const img = c.createImageData(W * 2, H);
    const n = makeNoise(41);
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W * 2; x++) {
        const u = (x % W) / W;
        // tile horizontally by blending two samples
        const f = (xx: number) => {
          let s = 0, a = 0.5, fr = 1;
          for (let o = 0; o < 6; o++) { s += a * n(xx * fr * 0.012, y * fr * 0.03 + 3); a *= 0.5; fr *= 2; }
          return s;
        };
        const xx = x % W;
        const v = mix(f(xx), f(xx - W), u);
        const yy = y / H;
        const shape = smooth(0.02, 0.5, yy) * smooth(1, 0.55, yy);
        const d = smooth(0.02, 0.32, v + 0.08 * shape - 0.12 + shape * 0.12) * shape;
        const o = (y * W * 2 + x) * 4;
        const shade = 255 - (1 - yy) * 10 - v * 30;
        img.data[o] = shade - 8; img.data[o + 1] = shade - 2; img.data[o + 2] = 255; img.data[o + 3] = d * 235;
      }
    }
    c.putImageData(img, 0, 0);
  }

  function drawLand() {
    if (!terrain) return;
    const cssH = vh - landTop();
    const W = Math.min(1600, Math.round(vw));
    const H = Math.round((cssH * W) / vw);
    land.width = W; land.height = H;
    const data = renderTerrain(terrain, W, H, night);
    const lc = land.getContext("2d")!;
    const img = lc.createImageData(W, H);
    img.data.set(data);
    lc.putImageData(img, 0, 0);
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
    drawLand();
    seedSnow();
  }
  function applyMode() {
    root.dataset.mode = night ? "night" : "day";
    drawSky(); drawClouds(); drawLand();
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
  buildTerrain().then((tr) => { if (disposed) return; terrain = tr; drawLand(); land.classList.add("is-in"); });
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
