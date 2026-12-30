/**
 * Skeletal characters for the dashboard scenes. Each figure is a 3D skeleton (pelvis, spine, neck, head, two arms,
 * two legs) posed with joint angles, projected orthographically and drawn as shaded, tapered body parts, so turning,
 * reaching forward and bending all foreshorten the way a real body does. Costume (robes, suits, hats, beards, hair)
 * is drawn on the same bones and given spring "follow-through" so it trails the motion instead of moving rigidly.
 *
 * Every figure is painted into its own small layer, then lit as a whole: a coloured rim light on the side facing the
 * light, an ambient tint for the time of day, and an optional fade at the feet (emerging from cloud or snow).
 *
 * Units: one "head" (crown to chin) = 1. Screen size comes from `scale` (pixels per head).
 */

export type V3 = [number, number, number];
export type V2 = [number, number];
type M = number[];

const mul = (a: M, b: M): M => [
  a[0] * b[0] + a[1] * b[3] + a[2] * b[6], a[0] * b[1] + a[1] * b[4] + a[2] * b[7], a[0] * b[2] + a[1] * b[5] + a[2] * b[8],
  a[3] * b[0] + a[4] * b[3] + a[5] * b[6], a[3] * b[1] + a[4] * b[4] + a[5] * b[7], a[3] * b[2] + a[4] * b[5] + a[5] * b[8],
  a[6] * b[0] + a[7] * b[3] + a[8] * b[6], a[6] * b[1] + a[7] * b[4] + a[8] * b[7], a[6] * b[2] + a[7] * b[5] + a[8] * b[8],
];
const rx = (t: number): M => { const c = Math.cos(t), s = Math.sin(t); return [1, 0, 0, 0, c, -s, 0, s, c]; };
const ry = (t: number): M => { const c = Math.cos(t), s = Math.sin(t); return [c, 0, s, 0, 1, 0, -s, 0, c]; };
const rz = (t: number): M => { const c = Math.cos(t), s = Math.sin(t); return [c, -s, 0, s, c, 0, 0, 0, 1]; };
const ap = (m: M, v: V3): V3 => [m[0] * v[0] + m[1] * v[1] + m[2] * v[2], m[3] * v[0] + m[4] * v[1] + m[5] * v[2], m[6] * v[0] + m[7] * v[1] + m[8] * v[2]];
const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];

export const clamp01 = (t: number) => (t < 0 ? 0 : t > 1 ? 1 : t);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const ease = {
  inOut: (t: number) => { const x = clamp01(t); return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; },
  out: (t: number) => 1 - Math.pow(1 - clamp01(t), 3),
  in: (t: number) => Math.pow(clamp01(t), 3),
  back: (t: number) => { const x = clamp01(t), c = 1.7; return 1 + (c + 1) * Math.pow(x - 1, 3) + c * Math.pow(x - 1, 2); },
  smooth: (t: number) => { const x = clamp01(t); return x * x * (3 - 2 * x); },
};

/* ───────────── Pose ───────────── */

/** Joint angles in radians. Arms/legs: `a` = screen-left limb (the figure's right when it faces you), `b` = the other. */
export type Pose = {
  yaw: number; // whole-body turn (+ turns to screen-right)
  lean: number; // pelvis pitch forward (+)
  tilt: number; // pelvis roll (+ leans to screen-right)
  bend: number; // spine forward (+)
  side: number; // spine side-bend (+ to screen-right)
  twist: number; // chest twist vs pelvis
  nod: number; // head pitch down (+)
  turn: number; // head yaw
  cock: number; // head roll
  // arms: fl = swing forward, ab = raise out to the side, tw = twist, el = elbow bend, wr = wrist bend
  aFl: number; aAb: number; aTw: number; aEl: number; aWr: number;
  bFl: number; bAb: number; bTw: number; bEl: number; bWr: number;
  // legs: fl = swing forward, ab = out to the side, kn = knee bend
  aHip: number; aLegAb: number; aKn: number;
  bHip: number; bLegAb: number; bKn: number;
};

export const REST: Pose = {
  yaw: 0, lean: 0, tilt: 0, bend: 0, side: 0, twist: 0, nod: 0, turn: 0, cock: 0,
  aFl: 0.05, aAb: 0.14, aTw: 0, aEl: 0.2, aWr: 0, bFl: 0.05, bAb: 0.14, bTw: 0, bEl: 0.2, bWr: 0,
  aHip: 0, aLegAb: 0.04, aKn: 0, bHip: 0, bLegAb: 0.04, bKn: 0,
};

export const pose = (p: Partial<Pose>, base: Pose = REST): Pose => ({ ...base, ...p });
export const blend = (a: Pose, b: Pose, t: number): Pose => {
  const o = { ...a };
  for (const k of Object.keys(a) as (keyof Pose)[]) o[k] = lerp(a[k], b[k], t);
  return o;
};
/** A track of [time 0..1, pose] keys; eased between keys. */
export function track(keys: [number, Pose][], p: number, e: (t: number) => number = ease.inOut): Pose {
  if (p <= keys[0][0]) return keys[0][1];
  for (let i = 1; i < keys.length; i++) {
    if (p <= keys[i][0]) {
      const [t0, a] = keys[i - 1];
      const [t1, b] = keys[i];
      return blend(a, b, e((p - t0) / Math.max(1e-6, t1 - t0)));
    }
  }
  return keys[keys.length - 1][1];
}

/* ───────────── Body plans and costumes ───────────── */

export type Body = {
  neck: number; torso: number; waistH: number; thigh: number; shin: number; foot: number; ankle: number;
  shoulder: number; hip: number; uArm: number; fArm: number; hand: number;
  // half-widths
  wShoulder: number; wChest: number; wWaist: number; wHip: number; wNeck: number;
  rUArm: [number, number, number]; rFArm: [number, number, number]; rThigh: [number, number, number]; rShin: [number, number, number];
  head: number; // head size factor (1 = one head)
  jaw: number; // jaw width factor
};

export const BODY_HERO: Body = {
  neck: 0.34, torso: 2.65, waistH: 1.0, thigh: 1.95, shin: 1.9, foot: 0.95, ankle: 0.22,
  shoulder: 1.0, hip: 0.5, uArm: 1.45, fArm: 1.3, hand: 0.72,
  wShoulder: 1.12, wChest: 0.98, wWaist: 0.7, wHip: 0.8, wNeck: 0.26,
  rUArm: [0.3, 0.27, 0.2], rFArm: [0.22, 0.24, 0.14], rThigh: [0.44, 0.4, 0.25], rShin: [0.25, 0.3, 0.14],
  head: 1.15, jaw: 1,
};
export const BODY_HEROINE: Body = {
  ...BODY_HERO, torso: 2.5, wShoulder: 0.92, wChest: 0.82, wWaist: 0.56, wHip: 0.86, shoulder: 0.86, hip: 0.5,
  rUArm: [0.22, 0.2, 0.15], rFArm: [0.17, 0.18, 0.11], rThigh: [0.42, 0.36, 0.22], rShin: [0.22, 0.25, 0.12], jaw: 0.86, wNeck: 0.2,
};
export const BODY_SANTA: Body = {
  neck: 0.12, torso: 2.15, waistH: 0.95, thigh: 1.15, shin: 1.05, foot: 0.85, ankle: 0.2,
  shoulder: 1.0, hip: 0.55, uArm: 1.05, fArm: 0.95, hand: 0.55,
  wShoulder: 1.18, wChest: 1.2, wWaist: 1.38, wHip: 1.12, wNeck: 0.34,
  rUArm: [0.36, 0.34, 0.27], rFArm: [0.3, 0.29, 0.23], rThigh: [0.46, 0.44, 0.36], rShin: [0.36, 0.36, 0.32],
  head: 1.05, jaw: 1.05,
};
export const BODY_ELF: Body = {
  neck: 0.1, torso: 1.22, waistH: 0.5, thigh: 0.7, shin: 0.72, foot: 0.62, ankle: 0.14,
  shoulder: 0.56, hip: 0.32, uArm: 0.68, fArm: 0.6, hand: 0.36,
  wShoulder: 0.6, wChest: 0.58, wWaist: 0.52, wHip: 0.56, wNeck: 0.16,
  rUArm: [0.16, 0.15, 0.12], rFArm: [0.13, 0.13, 0.1], rThigh: [0.2, 0.18, 0.13], rShin: [0.15, 0.15, 0.1],
  head: 1.18, jaw: 0.9,
};

export type Costume = {
  skin: string; skinShade: string;
  hair?: { color: string; shade: string; long?: number; style?: "wave" | "curl" | "bun" | "short" };
  beard?: { color: string; shade: string; len: number; wide: number };
  /** Draped robe: a skirt to `hem` (0 = hip, 1 = ankle) and a sash over one shoulder. */
  robe?: { color: string; shade: string; trim?: string; hem: number; sash?: boolean; bare?: boolean; flare?: number };
  /** Fitted suit (Santa, elf): torso, sleeves and legs coloured; fur or zigzag hem. */
  suit?: { top: string; topShade: string; legs: string; legsShade: string; trim?: string; belt?: string; buckle?: string; hemZig?: boolean; stripes?: string; boots?: string; curlToe?: boolean; mitts?: string; hemLen?: number };
  hat?: { kind: "santa" | "elf" | "petasos" | "laurel" | "crown" | "helm" | "diadem"; color: string; shade?: string; trim?: string };
  ears?: "pointy";
  eyes?: string; // glow colour for gods; otherwise dark
  cheeks?: string;
  sandals?: string; wingedFeet?: boolean;
};

export type Fig = { body: Body; look: Costume; spring: Spring; last?: { x: number; y: number } };
type Spring = { hair: number; hairV: number; hem: number; hemV: number; hat: number; hatV: number };
export const figure = (body: Body, look: Costume): Fig => ({ body, look, spring: { hair: 0, hairV: 0, hem: 0, hemV: 0, hat: 0, hatV: 0 } });

/* ───────────── Forward kinematics ───────────── */

export type Joints = {
  pelvis: V3; chest: V3; neckTop: V3; head: V3; faceN: V3; headUp: V3;
  shA: V3; elA: V3; wrA: V3; haA: V3; shB: V3; elB: V3; wrB: V3; haB: V3;
  hipA: V3; knA: V3; anA: V3; toA: V3; hipB: V3; knB: V3; anB: V3; toB: V3;
  chestF: M; pelF: M; headF: M;
};

export function solve(b: Body, p: Pose): Joints {
  const pel = mul(ry(p.yaw), mul(rz(-p.tilt), rx(p.lean)));
  const pelvis: V3 = [0, 0, 0];
  const chestF = mul(pel, mul(ry(p.twist), mul(rz(-p.side), rx(p.bend))));
  const waist = ap(pel, [0, b.waistH, 0]);
  const chest = add(waist, ap(chestF, [0, b.torso - b.waistH, 0]));
  const headF = mul(chestF, mul(ry(p.turn), mul(rz(-p.cock), rx(p.nod))));
  const neckTop = add(chest, ap(chestF, [0, b.neck, 0]));
  const head = add(neckTop, ap(headF, [0, 0.5 * b.head, 0.02]));
  const faceN = ap(headF, [0, 0, 1]);
  const headUp = ap(headF, [0, 1, 0]);
  const arm = (sgn: number, fl: number, ab: number, tw: number, el: number, wr: number) => {
    const sh = add(chest, ap(chestF, [sgn * b.shoulder, -0.18, 0]));
    const uF = mul(chestF, mul(rz(sgn * ab), mul(rx(-fl), ry(sgn * tw))));
    const elb = add(sh, ap(uF, [0, -b.uArm, 0]));
    const fF = mul(uF, rx(-el));
    const wri = add(elb, ap(fF, [0, -b.fArm, 0]));
    const hF = mul(fF, rx(-wr));
    const han = add(wri, ap(hF, [0, -b.hand * 0.75, 0]));
    return [sh, elb, wri, han];
  };
  const leg = (sgn: number, fl: number, ab: number, kn: number) => {
    const hip = ap(pel, [sgn * b.hip, 0, 0]);
    const tF = mul(pel, mul(rz(sgn * ab), rx(-fl)));
    const knee = add(hip, ap(tF, [0, -b.thigh, 0]));
    const sF = mul(tF, rx(kn));
    const ank = add(knee, ap(sF, [0, -b.shin, 0]));
    const toe = add(ank, ap(mul(pel, rx(-fl + kn * 0.35)), [0, -b.ankle, b.foot]));
    return [hip, knee, ank, toe];
  };
  // Mirror: the screen-left limb has x < 0.
  const [shA, elA, wrA, haA] = arm(-1, p.aFl, p.aAb, -p.aTw, p.aEl, p.aWr);
  const [shB, elB, wrB, haB] = arm(1, p.bFl, p.bAb, p.bTw, p.bEl, p.bWr);
  const [hipA, knA, anA, toA] = leg(-1, p.aHip, p.aLegAb, p.aKn);
  const [hipB, knB, anB, toB] = leg(1, p.bHip, p.bLegAb, p.bKn);
  return { pelvis, chest, neckTop, head, faceN, headUp, shA, elA, wrA, haA, shB, elB, wrB, haB, hipA, knA, anA, toA, hipB, knB, anB, toB, chestF, pelF: pel, headF };
}

/** How far the lowest foot sits below the pelvis (to stand a figure on the ground). */
export const footDrop = (j: Joints) => -Math.min(j.anA[1], j.anB[1], j.toA[1], j.toB[1]);

/* ───────────── Drawing ───────────── */

export type Light = { x: number; y: number; z: number; rim: string; rimA: number; amb: string; ambA: number; key: string };
export type DrawOpts = {
  x: number; y: number; scale: number; // pelvis at (x, y) in pixels; scale = px per head
  light: Light;
  t: number; dt: number;
  alpha?: number;
  fade?: number; // 0..1 of the figure's height melted away from the feet up
  glow?: string; glowA?: number;
  /** Poster style: flood the figure with this ink (keeping inkA of its own shading underneath), so it reads as a
   *  silhouette edged by the rim light. Used by the Art Deco party. */
  ink?: string; inkA?: number;
  wind?: number;
  reach?: number; // extra room (heads) around the figure for held props
  props?: (g: CanvasRenderingContext2D, P: (v: V3) => V2, j: Joints, s: number, back: boolean) => void;
};

type Part = { layer: number; z: number; paint: () => void };

const shade = (h: string, k: number) => {
  // k < 0 darkens toward black, k > 0 lightens toward white
  const n = parseInt(h.slice(1), 16);
  let r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  if (k < 0) { r *= 1 + k; g *= 1 + k; b *= 1 + k; } else { r += (255 - r) * k; g += (255 - g) * k; b += (255 - b) * k; }
  return `rgb(${r | 0},${g | 0},${b | 0})`;
};

const layers = new Map<string, HTMLCanvasElement>();
function scratch(key: string, w: number, h: number) {
  let c = layers.get(key);
  if (!c) {
    c = document.createElement("canvas");
    layers.set(key, c);
  }
  if (c.width < w || c.height < h) {
    c.width = Math.max(c.width, Math.ceil(w));
    c.height = Math.max(c.height, Math.ceil(h));
  }
  return c;
}

/**
 * Paint a figure into `ctx` (already in CSS pixels). Returns the screen positions of its joints (for props, hits and
 * effects such as a bolt leaving Zeus' hand).
 */
export function drawFigure(ctx: CanvasRenderingContext2D, fig: Fig, p: Pose, o: DrawOpts, dpr: number) {
  const b = fig.body;
  const L = fig.look;
  const j = solve(b, p);
  const s = o.scale;
  // Springs: costume trails the body's motion and the wind.
  const sp = fig.spring;
  const vx = fig.last ? (o.x - fig.last.x) / Math.max(0.001, o.dt) / Math.max(1, s * 4) : 0;
  const vy = fig.last ? (o.y - fig.last.y) / Math.max(0.001, o.dt) / Math.max(1, s * 4) : 0;
  fig.last = { x: o.x, y: o.y };
  const wind = (o.wind ?? 0.15) + Math.sin(o.t * 0.9) * 0.05 + Math.sin(o.t * 2.3) * 0.02;
  const step = (x: number, v: number, target: number, k: number, d: number): [number, number] => {
    const dt = Math.min(0.05, o.dt);
    const a = (target - x) * k - v * d;
    v += a * dt;
    return [x + v * dt, v];
  };
  [sp.hair, sp.hairV] = step(sp.hair, sp.hairV, wind - vx * 0.8 - p.turn * 0.3, 40, 6);
  [sp.hem, sp.hemV] = step(sp.hem, sp.hemV, wind * 0.8 - vx * 0.6 + (p.aHip - p.bHip) * 0.15, 30, 5);
  [sp.hat, sp.hatV] = step(sp.hat, sp.hatV, wind * 0.9 - vx - vy * 0.2 - p.cock * 0.6 + p.side * 0.4, 26, 3.2);

  // Layer: bbox around the figure in head units, generous for hats, hair, props.
  const reach = o.reach ?? 0;
  const pad = 3.2 + reach;
  const top = Math.max(j.head[1], j.haA[1], j.haB[1]) + 2.4 + reach;
  const bottom = Math.min(j.anA[1], j.anB[1], j.toA[1], j.toB[1], j.haA[1], j.haB[1]) - 0.8 - reach;
  const left = Math.min(j.haA[0], j.haB[0], j.elA[0], j.elB[0], j.toA[0], j.toB[0], -1.5) - pad;
  const right = Math.max(j.haA[0], j.haB[0], j.elA[0], j.elB[0], j.toA[0], j.toB[0], 1.5) + pad;
  const lw = Math.ceil((right - left) * s * dpr);
  const lh = Math.ceil((top - bottom) * s * dpr);
  if (lw < 4 || lh < 4 || lw > 4096 || lh > 4096) return null;
  const c = scratch("fig", lw, lh);
  const g = c.getContext("2d")!;
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, lw + 2, lh + 2);
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.lineCap = "round";
  g.lineJoin = "round";
  // Model → layer pixels.
  const P = (v: V3): V2 => [(v[0] - left) * s, (top - v[1]) * s];
  const lx = o.light.x, ly = o.light.y;

  const parts: Part[] = [];
  const push = (layer: number, z: number, paint: () => void) => parts.push({ layer, z, paint });

  /** A tapered, shaded limb between two joints, with a muscle swell at `m` along it. */
  const limb = (A: V3, B: V3, r: [number, number, number], col: string, dark: string, m = 0.32, stripes?: string) => {
    const a = P(A), bb = P(B);
    let dx = bb[0] - a[0], dy = bb[1] - a[1];
    const len = Math.hypot(dx, dy) || 0.001;
    dx /= len; dy /= len;
    const nx = -dy, ny = dx;
    const r0 = r[0] * s, r1 = r[1] * s, r2 = r[2] * s;
    const mx = a[0] + dx * len * m, my = a[1] + dy * len * m;
    g.beginPath();
    g.moveTo(a[0] + nx * r0, a[1] + ny * r0);
    g.quadraticCurveTo(mx + nx * r1 * 1.12, my + ny * r1 * 1.12, bb[0] + nx * r2, bb[1] + ny * r2);
    g.lineTo(bb[0] - nx * r2, bb[1] - ny * r2);
    g.quadraticCurveTo(mx - nx * r1 * 1.12, my - ny * r1 * 1.12, a[0] - nx * r0, a[1] - ny * r0);
    g.closePath();
    g.moveTo(bb[0] + r2, bb[1]);
    g.arc(bb[0], bb[1], r2, 0, Math.PI * 2, true);
    g.moveTo(a[0] + r0, a[1]);
    g.arc(a[0], a[1], r0, 0, Math.PI * 2, true);
    // Cylinder shading: across the limb, toward the light.
    const lit = nx * lx + ny * -ly >= 0 ? 1 : -1;
    const w = Math.max(r0, r1);
    const gr = g.createLinearGradient(mx - nx * w * lit, my - ny * w * lit, mx + nx * w * lit, my + ny * w * lit);
    gr.addColorStop(0, dark);
    gr.addColorStop(0.42, col);
    gr.addColorStop(0.78, shade(col.startsWith("#") ? col : "#888888", 0.12));
    gr.addColorStop(1, col);
    g.fillStyle = gr;
    g.fill();
    if (stripes) {
      g.save();
      g.clip();
      g.strokeStyle = stripes;
      g.lineWidth = Math.max(1, w * 0.55);
      for (let k = 0.08; k < 1; k += 0.22) {
        const cx = a[0] + dx * len * k, cy = a[1] + dy * len * k;
        g.beginPath();
        g.moveTo(cx - nx * w * 1.4 - dx * w * 0.3, cy - ny * w * 1.4 - dy * w * 0.3);
        g.lineTo(cx + nx * w * 1.4 + dx * w * 0.3, cy + ny * w * 1.4 + dy * w * 0.3);
        g.stroke();
      }
      // re-shade over the stripes
      const gr2 = g.createLinearGradient(mx - nx * w * lit, my - ny * w * lit, mx + nx * w * lit, my + ny * w * lit);
      gr2.addColorStop(0, "rgba(0,0,10,.45)");
      gr2.addColorStop(0.5, "rgba(0,0,10,0)");
      g.fillStyle = gr2;
      g.fillRect(-1e4, -1e4, 2e4, 2e4);
      g.restore();
    }
  };

  /** Hand: a palm with the fingers together and a thumb, pointing along the forearm. */
  const hand = (W: V3, H: V3, col: string, dark: string, mitt = false) => {
    const a = P(W), h = P(H);
    const ang = Math.atan2(h[1] - a[1], h[0] - a[0]);
    const len = Math.max(Math.hypot(h[0] - a[0], h[1] - a[1]), b.hand * s * 0.5);
    g.save();
    g.translate(a[0], a[1]);
    g.rotate(ang);
    const wdt = b.hand * s * (mitt ? 0.36 : 0.27);
    const gr = g.createLinearGradient(0, -wdt, 0, wdt);
    gr.addColorStop(0, col);
    gr.addColorStop(1, dark);
    g.fillStyle = gr;
    g.beginPath();
    g.moveTo(-wdt * 0.2, -wdt * 0.75);
    g.bezierCurveTo(len * 0.55, -wdt * 1.05, len * 1.05, -wdt * 0.75, len * 1.08, -wdt * 0.1);
    g.bezierCurveTo(len * 1.1, wdt * 0.55, len * 0.75, wdt * 0.9, len * 0.45, wdt * 0.85);
    g.bezierCurveTo(len * 0.25, wdt * 0.85, 0, wdt * 0.8, -wdt * 0.2, wdt * 0.6);
    g.closePath();
    g.fill();
    // thumb along the top edge
    g.beginPath();
    g.moveTo(len * 0.1, -wdt * 0.7);
    g.quadraticCurveTo(len * 0.45, -wdt * 1.55, len * 0.62, -wdt * 1.0);
    g.quadraticCurveTo(len * 0.4, -wdt * 0.75, len * 0.2, -wdt * 0.3);
    g.fill();
    if (!mitt) {
      g.strokeStyle = "rgba(60,25,10,.28)";
      g.lineWidth = Math.max(0.5, wdt * 0.12);
      for (const q of [-0.2, 0.2, 0.55]) {
        g.beginPath();
        g.moveTo(len * 0.62, q * wdt);
        g.lineTo(len * 1.02, q * wdt * 0.8);
        g.stroke();
      }
    }
    g.restore();
  };

  /** Foot or boot: a rounded wedge under the ankle, long when seen from the side, short and wide from the front. */
  const foot = (A: V3, T: V3, col: string, dark: string, curl = false) => {
    const a = P(A), t = P(T);
    const dx = t[0] - a[0];
    const hgt = b.ankle * s * 1.35 + 1.2;
    const half = Math.max(Math.abs(dx) * 0.55 + hgt * 0.35, b.foot * s * 0.36);
    const dir = Math.abs(dx) < 0.5 ? (A[0] < 0 ? -1 : 1) : Math.sign(dx);
    const cx = a[0] + dx * 0.5, cy = a[1] + hgt * 0.35;
    const gr = g.createLinearGradient(0, cy - hgt, 0, cy + hgt * 0.7);
    gr.addColorStop(0, col);
    gr.addColorStop(1, dark);
    g.fillStyle = gr;
    const heel = cx - half * dir, toe = cx + half * dir;
    g.beginPath();
    g.moveTo(heel, cy + hgt * 0.45);
    g.quadraticCurveTo(heel - half * 0.08 * dir, cy - hgt * 0.5, cx - half * 0.2 * dir, cy - hgt * 0.75);
    g.quadraticCurveTo(toe + half * 0.1 * dir, cy - hgt * 0.45, toe, cy + hgt * 0.45);
    g.closePath();
    g.fill();
    if (curl) {
      const tx = cx + half * dir;
      g.beginPath();
      g.moveTo(tx - dir * hgt * 0.5, cy);
      g.quadraticCurveTo(tx + dir * hgt * 0.6, cy - hgt * 0.1, tx + dir * hgt * 0.3, cy - hgt * 0.9);
      g.quadraticCurveTo(tx + dir * hgt * 0.15, cy - hgt * 0.2, tx - dir * hgt * 0.4, cy + hgt * 0.3);
      g.fill();
    }
    g.fillStyle = "rgba(0,0,0,.25)";
    g.fillRect(cx - half * 0.95, cy + hgt * 0.32, half * 1.9, Math.max(1, hgt * 0.14));
  };

  const skin = L.skin, skinD = L.skinShade;
  const legCol = L.suit ? L.suit.legs : skin;
  const legD = L.suit ? L.suit.legsShade : skinD;
  const sleeve = L.suit ? L.suit.top : skin;
  const sleeveD = L.suit ? L.suit.topShade : skinD;
  const bootCol = L.suit?.boots || L.sandals || skin;

  // Legs
  const legPart = (hip: V3, kn: V3, an: V3, to: V3) => () => {
    limb(hip, kn, b.rThigh, legCol, legD, 0.3, L.suit?.stripes);
    limb(kn, an, b.rShin, legCol, legD, 0.28, L.suit?.stripes);
    if (L.suit?.boots) limb([lerp(kn[0], an[0], 0.55), lerp(kn[1], an[1], 0.55), lerp(kn[2], an[2], 0.55)], an, [b.rShin[1] * 1.04, b.rShin[1] * 1.02, b.rShin[2] * 1.08], L.suit.boots, shade(L.suit.boots, -0.5), 0.3);
    foot(an, to, L.suit?.boots ? bootCol : L.sandals ? skin : legCol, L.suit?.boots ? shade(bootCol, -0.55) : skinD, !!L.suit?.curlToe);
    if (L.sandals) {
      const a = P(an), t = P(to);
      g.strokeStyle = L.sandals;
      g.lineWidth = Math.max(1, s * 0.07);
      g.beginPath();
      g.moveTo(a[0] - s * 0.12, a[1] - s * 0.05);
      g.lineTo(a[0] + s * 0.12, a[1] + s * 0.08);
      g.moveTo(lerp(a[0], t[0], 0.5), lerp(a[1], t[1], 0.5) - s * 0.1);
      g.lineTo(lerp(a[0], t[0], 0.5), lerp(a[1], t[1], 0.5) + s * 0.1);
      g.stroke();
    }
    if (L.wingedFeet) {
      const a = P(an);
      const flap = Math.sin(o.t * 14 + hip[0]) * 0.35;
      g.fillStyle = "#f4f2ea";
      for (let f = 0; f < 3; f++) {
        const ang = -2.4 + f * 0.32 + flap;
        const ln = s * (0.75 - f * 0.14);
        g.beginPath();
        g.moveTo(a[0], a[1] - s * 0.1);
        g.quadraticCurveTo(a[0] + Math.cos(ang + 0.4) * ln * 0.6, a[1] + Math.sin(ang + 0.4) * ln * 0.6, a[0] + Math.cos(ang) * ln, a[1] + Math.sin(ang) * ln);
        g.quadraticCurveTo(a[0] + Math.cos(ang - 0.2) * ln * 0.5, a[1] + Math.sin(ang - 0.2) * ln * 0.5, a[0], a[1]);
        g.fill();
      }
    }
  };
  push(1, j.knA[2], legPart(j.hipA, j.knA, j.anA, j.toA));
  push(1, j.knB[2], legPart(j.hipB, j.knB, j.anB, j.toB));

  // Torso
  const C = j.chestF, Pl = j.pelF;
  const cp = (v: V3) => P(add(j.chest, ap(C, v)));
  const pp = (v: V3) => P(ap(Pl, v));
  const up = b.torso - b.waistH;
  const torsoPath = () => {
    const sL = cp([-b.wShoulder * 0.9, -0.3, 0]), sR = cp([b.wShoulder * 0.9, -0.3, 0]);
    const nL = cp([-b.wNeck * 1.25, 0.05, 0]), nR = cp([b.wNeck * 1.25, 0.05, 0]);
    const aL = cp([-b.wChest, -up * 0.42, 0]), aR = cp([b.wChest, -up * 0.42, 0]);
    const wL = P(add(j.chest, ap(C, [-b.wWaist, -up, 0]))), wR = P(add(j.chest, ap(C, [b.wWaist, -up, 0])));
    const hL = pp([-b.wHip, 0.12, 0]), hR = pp([b.wHip, 0.12, 0]);
    const cr = pp([0, -0.42, 0]);
    g.beginPath();
    g.moveTo(nL[0], nL[1]);
    g.quadraticCurveTo(lerp(nL[0], sL[0], 0.6), nL[1], sL[0], sL[1]);
    g.quadraticCurveTo(sL[0] - (aL[0] - sL[0]) * 0.1, lerp(sL[1], aL[1], 0.5), aL[0], aL[1]);
    g.quadraticCurveTo(lerp(aL[0], wL[0], 0.6), lerp(aL[1], wL[1], 0.5), wL[0], wL[1]);
    g.quadraticCurveTo(lerp(wL[0], hL[0], 0.5) - (wL[0] - hL[0]) * 0.2, lerp(wL[1], hL[1], 0.5), hL[0], hL[1]);
    g.quadraticCurveTo(lerp(hL[0], cr[0], 0.5), cr[1], cr[0], cr[1]);
    g.quadraticCurveTo(lerp(hR[0], cr[0], 0.5), cr[1], hR[0], hR[1]);
    g.quadraticCurveTo(lerp(wR[0], hR[0], 0.5) - (wR[0] - hR[0]) * 0.2, lerp(wR[1], hR[1], 0.5), wR[0], wR[1]);
    g.quadraticCurveTo(lerp(aR[0], wR[0], 0.6), lerp(aR[1], wR[1], 0.5), aR[0], aR[1]);
    g.quadraticCurveTo(sR[0] - (aR[0] - sR[0]) * 0.1, lerp(sR[1], aR[1], 0.5), sR[0], sR[1]);
    g.quadraticCurveTo(lerp(nR[0], sR[0], 0.6), nR[1], nR[0], nR[1]);
    g.closePath();
    return { sL, sR, aL, aR, wL, wR, hL, hR, cr };
  };
  const torsoShade = (col: string, dark: string) => {
    const k = torsoPath();
    const lit = lx >= 0 ? 1 : -1;
    const x0 = lit > 0 ? k.aL[0] : k.aR[0], x1 = lit > 0 ? k.aR[0] : k.aL[0];
    const gr = g.createLinearGradient(x0, 0, x1, 0);
    gr.addColorStop(0, dark);
    gr.addColorStop(0.5, col);
    gr.addColorStop(0.85, shade(col, 0.1));
    gr.addColorStop(1, col);
    g.fillStyle = gr;
    g.fill();
    // Top light / bottom shadow so the chest reads round.
    const v = g.createLinearGradient(0, k.sL[1], 0, k.cr[1]);
    v.addColorStop(0, "rgba(255,255,255,.08)");
    v.addColorStop(0.55, "rgba(0,0,0,0)");
    v.addColorStop(1, "rgba(0,0,20,.25)");
    g.fillStyle = v;
    g.fill();
    return k;
  };
  push(3, 0, () => {
    if (L.suit) {
      const k = torsoShade(L.suit.top, L.suit.topShade);
      // Tunic/coat hem below the waist, over the hips.
      const hemLen = (L.suit.hemLen ?? 0.6) * b.thigh;
      const hl = P(ap(Pl, [-b.wHip * 1.12, -hemLen, 0.05])), hr = P(ap(Pl, [b.wHip * 1.12, -hemLen, 0.05]));
      const sway = sp.hem * s * 0.4;
      g.beginPath();
      g.moveTo(k.wL[0], k.wL[1]);
      g.lineTo(k.wR[0], k.wR[1]);
      g.quadraticCurveTo(k.hR[0] + s * 0.15, k.hR[1], hr[0] + sway, hr[1]);
      if (L.suit.hemZig) {
        const n = 6;
        for (let i = 1; i <= n * 2; i++) {
          const q = i / (n * 2);
          const x = lerp(hr[0], hl[0], q) + sway * (1 - Math.abs(q - 0.5));
          const y = lerp(hr[1], hl[1], q) + (i % 2 ? -s * 0.28 : 0);
          g.lineTo(x, y);
        }
      } else g.quadraticCurveTo(lerp(hr[0], hl[0], 0.5) + sway, Math.max(hr[1], hl[1]) + s * 0.12, hl[0] + sway, hl[1]);
      g.quadraticCurveTo(k.hL[0] - s * 0.15, k.hL[1], k.wL[0], k.wL[1]);
      const gr = g.createLinearGradient(lx >= 0 ? hl[0] : hr[0], 0, lx >= 0 ? hr[0] : hl[0], 0);
      gr.addColorStop(0, L.suit.topShade);
      gr.addColorStop(0.6, L.suit.top);
      gr.addColorStop(1, L.suit.top);
      g.fillStyle = gr;
      g.fill();
      if (L.suit.trim && !L.suit.hemZig) {
        g.strokeStyle = L.suit.trim;
        g.lineWidth = s * 0.32;
        g.beginPath();
        g.moveTo(hr[0] + sway, hr[1]);
        g.quadraticCurveTo(lerp(hr[0], hl[0], 0.5) + sway, Math.max(hr[1], hl[1]) + s * 0.12, hl[0] + sway, hl[1]);
        g.stroke();
        // fur down the front
        const n0 = cp([0, 0, 0.2]), n1 = P(ap(Pl, [0, -hemLen + 0.1, 0.2]));
        g.lineWidth = s * 0.3;
        g.beginPath();
        g.moveTo(n0[0], n0[1]);
        g.lineTo(n1[0] + sway * 0.5, n1[1]);
        g.stroke();
      }
      if (L.suit.belt) {
        const bl = P(add(j.chest, ap(C, [-b.wWaist * 1.06, -up + 0.05, 0]))), br = P(add(j.chest, ap(C, [b.wWaist * 1.06, -up + 0.05, 0])));
        g.strokeStyle = L.suit.belt;
        g.lineWidth = s * 0.3;
        g.beginPath();
        g.moveTo(bl[0], bl[1]);
        g.quadraticCurveTo((bl[0] + br[0]) / 2, (bl[1] + br[1]) / 2 + s * 0.1, br[0], br[1]);
        g.stroke();
        if (L.suit.buckle) {
          const bc = P(add(j.chest, ap(C, [0, -up + 0.02, 0.3])));
          g.strokeStyle = L.suit.buckle;
          g.lineWidth = Math.max(1, s * 0.08);
          g.strokeRect(bc[0] - s * 0.22, bc[1] - s * 0.16, s * 0.44, s * 0.34);
        }
      }
    } else {
      torsoShade(skin, skinD);
      // Anatomy hints: pectorals, sternum, abdomen, all soft.
      const pecY = -up * 0.34;
      g.strokeStyle = "rgba(40,20,10,.22)";
      g.lineWidth = Math.max(0.6, s * 0.05);
      for (const sg of [-1, 1]) {
        const a0 = cp([sg * 0.05, pecY - 0.05, 0]), a1 = cp([sg * b.wChest * 0.55, pecY - 0.22, 0]), a2 = cp([sg * b.wChest * 0.92, pecY + 0.15, 0]);
        g.beginPath();
        g.moveTo(a0[0], a0[1]);
        g.quadraticCurveTo(a1[0], a1[1], a2[0], a2[1]);
        g.stroke();
      }
      const m0 = cp([0, pecY - 0.1, 0]), m1 = P(add(j.chest, ap(C, [0, -up - 0.1, 0])));
      g.strokeStyle = "rgba(40,20,10,.13)";
      g.beginPath();
      g.moveTo(m0[0], m0[1]);
      g.lineTo(m1[0], m1[1]);
      g.stroke();
      // Light on the lit pectoral.
      const hp = cp([(lx >= 0 ? 1 : -1) * b.wChest * 0.45, pecY + 0.15, 0]);
      const hg = g.createRadialGradient(hp[0], hp[1], 0, hp[0], hp[1], s * 0.7);
      hg.addColorStop(0, "rgba(255,240,220,.18)");
      hg.addColorStop(1, "rgba(255,240,220,0)");
      g.fillStyle = hg;
      g.fillRect(hp[0] - s, hp[1] - s, s * 2, s * 2);
    }
  });

  // Robe: a draped skirt from the waist with folds and a sash over one shoulder.
  if (L.robe) {
    const R = L.robe;
    push(3.6, 0.4, () => {
      const hem = R.hem;
      const flare = R.flare ?? 0.35;
      const wl = P(add(j.chest, ap(C, [-b.wWaist * 1.08, -up + 0.15, 0.05]))), wr = P(add(j.chest, ap(C, [b.wWaist * 1.08, -up + 0.15, 0.05])));
      const at = (hip: V3, kn: V3, an: V3, q: number): V3 => (q < 0.5 ? [lerp(hip[0], kn[0], q * 2), lerp(hip[1], kn[1], q * 2), lerp(hip[2], kn[2], q * 2)] : [lerp(kn[0], an[0], q * 2 - 1), lerp(kn[1], an[1], q * 2 - 1), lerp(kn[2], an[2], q * 2 - 1)]);
      const fa = at(j.hipA, j.knA, j.anA, hem), fb = at(j.hipB, j.knB, j.anB, hem);
      const sway = sp.hem * s * 0.6;
      const ha = P([fa[0] - b.rThigh[1] - flare, fa[1], fa[2]]), hb = P([fb[0] + b.rThigh[1] + flare, fb[1], fb[2]]);
      const hipL = pp([-b.wHip * 1.12, 0, 0]), hipR = pp([b.wHip * 1.12, 0, 0]);
      g.beginPath();
      g.moveTo(wl[0], wl[1]);
      g.quadraticCurveTo(hipL[0] - s * 0.1, hipL[1], ha[0] + sway, ha[1]);
      // hem: soft scallops
      const n = 5;
      for (let i = 1; i <= n; i++) {
        const q = i / n;
        const x = lerp(ha[0], hb[0], q) + sway * (1 - q * 0.4);
        const y = lerp(ha[1], hb[1], q) + s * 0.12;
        const qx = lerp(ha[0], hb[0], q - 0.5 / n) + sway;
        g.quadraticCurveTo(qx, y + s * 0.18 * Math.sin(o.t * 1.6 + i), x, y);
      }
      g.quadraticCurveTo(hipR[0] + s * 0.1, hipR[1], wr[0], wr[1]);
      g.closePath();
      const lit = lx >= 0;
      const gr = g.createLinearGradient(lit ? ha[0] : hb[0], 0, lit ? hb[0] : ha[0], 0);
      gr.addColorStop(0, R.shade);
      gr.addColorStop(0.55, R.color);
      gr.addColorStop(0.8, shade(R.color, 0.15));
      gr.addColorStop(1, R.color);
      g.fillStyle = gr;
      g.fill();
      // Folds: long curved shadow + highlight pairs falling from the waist to the hem.
      g.save();
      g.clip();
      for (let i = 0; i < 6; i++) {
        const q = (i + 0.5) / 6;
        const x0 = lerp(wl[0], wr[0], 0.15 + q * 0.7);
        const y0 = lerp(wl[1], wr[1], q);
        const x1 = lerp(ha[0], hb[0], q) + sway;
        const y1 = lerp(ha[1], hb[1], q) + s * 0.15;
        const bow = (q - 0.5) * s * 0.6 + Math.sin(o.t * 1.3 + i * 1.7) * s * 0.08;
        g.strokeStyle = "rgba(0,0,20,.2)";
        g.lineWidth = s * 0.12;
        g.beginPath();
        g.moveTo(x0, y0);
        g.quadraticCurveTo((x0 + x1) / 2 + bow, (y0 + y1) / 2, x1, y1);
        g.stroke();
        g.strokeStyle = "rgba(255,255,255,.13)";
        g.lineWidth = s * 0.06;
        g.beginPath();
        g.moveTo(x0 + s * 0.12, y0);
        g.quadraticCurveTo((x0 + x1) / 2 + bow + s * 0.12, (y0 + y1) / 2, x1 + s * 0.12, y1);
        g.stroke();
      }
      g.restore();
      if (R.trim) {
        g.strokeStyle = R.trim;
        g.lineWidth = Math.max(1, s * 0.11);
        g.beginPath();
        g.moveTo(ha[0] + sway, ha[1] + s * 0.1);
        for (let i = 1; i <= n; i++) {
          const q = i / n;
          g.lineTo(lerp(ha[0], hb[0], q) + sway * (1 - q * 0.4), lerp(ha[1], hb[1], q) + s * 0.12);
        }
        g.stroke();
      }
    });
    // Bodice: a one-shoulder chiton (or both shoulders when `bare` is false), clipped to the torso, with folds that
    // sag from the shoulder toward the waist.
    push(3.5, 0, () => {
      const bare = R.bare !== false;
      g.save();
      torsoPath();
      g.clip();
      const nL = cp([-b.wNeck * 1.15, 0.12, 0]);
      const oL = cp([-b.wShoulder * 1.4, 0.4, 0]);
      const dL = cp([-b.wShoulder * 1.4, -up - 0.6, 0]);
      const dR = cp([b.wShoulder * 1.4, -up - 0.6, 0]);
      const eR = bare ? cp([b.wChest * 1.2, -up * 0.5, 0]) : cp([b.wShoulder * 1.4, 0.4, 0]);
      const sag = cp([b.wChest * 0.15, -up * 0.55, 0]);
      g.beginPath();
      g.moveTo(nL[0], nL[1]);
      g.lineTo(oL[0], oL[1]);
      g.lineTo(dL[0], dL[1]);
      g.lineTo(dR[0], dR[1]);
      g.lineTo(eR[0], eR[1]);
      if (bare) g.quadraticCurveTo(sag[0], sag[1], nL[0], nL[1]);
      else {
        const nR = cp([b.wNeck * 1.15, 0.12, 0]);
        const dip = cp([0, -0.35, 0]);
        g.lineTo(nR[0], nR[1]);
        g.quadraticCurveTo(dip[0], dip[1], nL[0], nL[1]);
      }
      g.closePath();
      const lit = lx >= 0;
      const gr = g.createLinearGradient(lit ? dL[0] : dR[0], 0, lit ? dR[0] : dL[0], 0);
      gr.addColorStop(0, R.shade);
      gr.addColorStop(0.55, R.color);
      gr.addColorStop(0.85, shade(R.color, 0.15));
      gr.addColorStop(1, R.color);
      g.fillStyle = gr;
      g.fill();
      g.save();
      g.clip();
      for (let i = 1; i <= 5; i++) {
        const q = i / 6;
        const x0 = lerp(nL[0], oL[0], q * 0.8), y0 = lerp(nL[1], oL[1], q * 0.8);
        const end = cp([lerp(b.wChest * 1.1, -b.wWaist, q), -up * lerp(0.55, 1.05, q), 0]);
        const mid = cp([lerp(b.wChest * 0.1, -b.wWaist * 0.6, q), -up * lerp(0.62, 0.95, q), 0]);
        g.strokeStyle = "rgba(0,0,20,.2)";
        g.lineWidth = s * 0.1;
        g.beginPath();
        g.moveTo(x0, y0);
        g.quadraticCurveTo(mid[0], mid[1] + s * 0.15, end[0], end[1]);
        g.stroke();
        g.strokeStyle = "rgba(255,255,255,.14)";
        g.lineWidth = s * 0.05;
        g.beginPath();
        g.moveTo(x0, y0 - s * 0.1);
        g.quadraticCurveTo(mid[0], mid[1] + s * 0.05, end[0], end[1] - s * 0.1);
        g.stroke();
      }
      g.restore();
      if (R.trim) {
        g.strokeStyle = R.trim;
        g.lineWidth = Math.max(1, s * 0.1);
        g.beginPath();
        g.moveTo(eR[0], eR[1]);
        if (bare) g.quadraticCurveTo(sag[0], sag[1], nL[0], nL[1]);
        else {
          const nR = cp([b.wNeck * 1.15, 0.12, 0]);
          g.moveTo(nR[0], nR[1]);
          g.quadraticCurveTo(cp([0, -0.35, 0])[0], cp([0, -0.35, 0])[1], nL[0], nL[1]);
        }
        g.stroke();
        // belt cord at the waist
        const bl = cp([-b.wWaist * 1.2, -up + 0.12, 0]), br = cp([b.wWaist * 1.2, -up + 0.12, 0]);
        g.lineWidth = Math.max(1, s * 0.13);
        g.beginPath();
        g.moveTo(bl[0], bl[1]);
        g.quadraticCurveTo((bl[0] + br[0]) / 2, (bl[1] + br[1]) / 2 + s * 0.08, br[0], br[1]);
        g.stroke();
      }
      g.restore();
    });
  }

  // Neck + head
  push(4, 0.05, () => {
    limb(j.chest, j.neckTop, [b.wNeck, b.wNeck * 0.95, b.wNeck * 0.9], skin, skinD, 0.5);
    const hc = P(j.head);
    const hr = 0.5 * b.head * s;
    const fx = j.faceN[0], fy = j.faceN[1];
    const roll = Math.atan2(j.headUp[0], j.headUp[1]);
    g.save();
    g.translate(hc[0], hc[1]);
    g.rotate(roll);
    const lit = lx >= 0 ? 1 : -1;
    const longHair = L.hair && (L.hair.long ?? 0) > 0;
    // Hair behind the head (long hair falls to the shoulders and flows with the wind).
    if (L.hair && longHair) {
      const ln = (L.hair.long ?? 0) * s;
      const sw = sp.hair * s * 1.2;
      g.fillStyle = L.hair.shade;
      g.beginPath();
      g.moveTo(-hr * 0.95, -hr * 0.2);
      g.bezierCurveTo(-hr * 1.3 + sw * 0.5, hr * 0.8, -hr * 1.1 + sw, hr + ln * 0.8, -hr * 0.2 + sw * 1.3, hr + ln);
      g.lineTo(hr * 0.3 + sw * 1.3, hr + ln * 0.9);
      g.bezierCurveTo(hr * 1.1 + sw, hr + ln * 0.6, hr * 1.3 + sw * 0.5, hr * 0.6, hr * 0.95, -hr * 0.2);
      g.closePath();
      g.fill();
    }
    // Ears
    if (L.ears === "pointy") {
      for (const sg of [-1, 1]) {
        g.fillStyle = skinD;
        g.beginPath();
        g.moveTo(sg * hr * 0.82, -hr * 0.05);
        g.quadraticCurveTo(sg * hr * 1.5, -hr * 0.45, sg * hr * 1.7, -hr * 0.75);
        g.quadraticCurveTo(sg * hr * 1.25, -hr * 0.05, sg * hr * 0.82, hr * 0.28);
        g.fill();
        g.fillStyle = L.cheeks || skin;
        g.globalAlpha = 0.5;
        g.beginPath();
        g.moveTo(sg * hr * 0.92, -hr * 0.02);
        g.quadraticCurveTo(sg * hr * 1.35, -hr * 0.35, sg * hr * 1.5, -hr * 0.6);
        g.quadraticCurveTo(sg * hr * 1.15, -hr * 0.05, sg * hr * 0.92, hr * 0.2);
        g.fill();
        g.globalAlpha = 1;
      }
    }
    // Skull + jaw: an egg, narrower at the chin, shifted a touch toward where the face turns.
    const jw = b.jaw;
    const ox = fx * hr * 0.12;
    const gr = g.createRadialGradient(ox + lit * hr * 0.35, -hr * 0.3, hr * 0.1, ox, 0, hr * 1.15);
    gr.addColorStop(0, shade(skin, 0.12));
    gr.addColorStop(0.55, skin);
    gr.addColorStop(1, skinD);
    g.fillStyle = gr;
    g.beginPath();
    g.moveTo(0, -hr);
    g.bezierCurveTo(hr * 0.98, -hr, hr * 0.98, hr * 0.15, hr * 0.62 * jw + ox, hr * 0.62);
    g.bezierCurveTo(hr * 0.42 * jw + ox, hr * 0.98, -hr * 0.42 * jw + ox, hr * 0.98, -hr * 0.62 * jw + ox, hr * 0.62);
    g.bezierCurveTo(-hr * 0.98, hr * 0.15, -hr * 0.98, -hr, 0, -hr);
    g.fill();
    // Face: brow shadow, eyes, nose, mouth, placed by where the face points.
    const facing = j.faceN[2] > -0.2;
    if (facing) {
      const cx = fx * hr * 0.42, cy = -fy * hr * 0.3 + hr * 0.06;
      const eyeY = cy;
      const sep = hr * 0.34 * Math.max(0.35, j.faceN[2]);
      const browG = g.createLinearGradient(0, eyeY - hr * 0.25, 0, eyeY + hr * 0.1);
      browG.addColorStop(0, "rgba(40,20,10,0)");
      browG.addColorStop(1, "rgba(40,20,10,.22)");
      g.fillStyle = browG;
      g.fillRect(cx - hr * 0.75, eyeY - hr * 0.25, hr * 1.5, hr * 0.32);
      for (const sg of [-1, 1]) {
        const ex = cx + sg * sep;
        if (L.eyes) {
          const eg = g.createRadialGradient(ex, eyeY, 0, ex, eyeY, hr * 0.2);
          eg.addColorStop(0, L.eyes);
          eg.addColorStop(0.3, L.eyes.replace(")", ",.35)").replace("rgb(", "rgba("));
          eg.addColorStop(1, "rgba(0,0,0,0)");
          g.fillStyle = eg;
          g.fillRect(ex - hr * 0.3, eyeY - hr * 0.3, hr * 0.6, hr * 0.6);
          g.fillStyle = "#fffdf4";
          g.beginPath();
          g.ellipse(ex, eyeY, hr * 0.09, hr * 0.05, 0, 0, Math.PI * 2);
          g.fill();
        } else {
          g.fillStyle = "#1c1410";
          g.beginPath();
          g.ellipse(ex, eyeY, hr * 0.075, hr * 0.095, 0, 0, Math.PI * 2);
          g.fill();
          g.fillStyle = "rgba(255,255,255,.85)";
          g.beginPath();
          g.arc(ex + hr * 0.025, eyeY - hr * 0.035, hr * 0.025, 0, Math.PI * 2);
          g.fill();
        }
      }
      // nose: a soft shadow on the side away from the light
      g.fillStyle = "rgba(60,25,10,.22)";
      g.beginPath();
      g.ellipse(cx - lit * hr * 0.06 + fx * hr * 0.1, cy + hr * 0.28, hr * 0.07, hr * 0.13, 0, 0, Math.PI * 2);
      g.fill();
      if (L.cheeks) {
        for (const sg of [-1, 1]) {
          const cg = g.createRadialGradient(cx + sg * sep * 1.15, cy + hr * 0.3, 0, cx + sg * sep * 1.15, cy + hr * 0.3, hr * 0.26);
          cg.addColorStop(0, L.cheeks);
          cg.addColorStop(1, "rgba(255,120,120,0)");
          g.fillStyle = cg;
          g.fillRect(cx + sg * sep * 1.15 - hr * 0.3, cy, hr * 0.6, hr * 0.6);
        }
      }
      if (!L.beard) {
        g.strokeStyle = "rgba(90,30,20,.55)";
        g.lineWidth = Math.max(0.8, hr * 0.07);
        g.beginPath();
        g.arc(cx, cy + hr * 0.42, hr * 0.16, 0.25, Math.PI - 0.25);
        g.stroke();
      }
    }
    // Beard + moustache
    if (L.beard) {
      const B = L.beard;
      const sw = sp.hair * s * 0.9;
      const bl = B.len * s;
      const cx = fx * hr * 0.35;
      const bgr = g.createLinearGradient(0, 0, 0, hr + bl);
      bgr.addColorStop(0, B.color);
      bgr.addColorStop(1, B.shade);
      g.fillStyle = bgr;
      g.beginPath();
      g.moveTo(-hr * 0.8 * B.wide + cx * 0.5, hr * 0.32);
      g.bezierCurveTo(-hr * 0.98 * B.wide, hr * 0.75, -hr * 0.5 * B.wide + sw * 0.5, hr + bl * 0.7, sw + cx * 0.3, hr + bl);
      g.bezierCurveTo(hr * 0.5 * B.wide + sw * 0.5, hr + bl * 0.7, hr * 0.98 * B.wide, hr * 0.75, hr * 0.8 * B.wide + cx * 0.5, hr * 0.32);
      g.bezierCurveTo(hr * 0.55 * B.wide + cx, hr * 0.6, cx + hr * 0.3, hr * 0.7, cx, hr * 0.66);
      g.bezierCurveTo(cx - hr * 0.3, hr * 0.7, -hr * 0.55 * B.wide + cx, hr * 0.6, -hr * 0.8 * B.wide + cx * 0.5, hr * 0.32);
      g.fill();
      // strands
      g.strokeStyle = B.shade;
      g.globalAlpha = 0.5;
      g.lineWidth = Math.max(0.6, s * 0.04);
      for (let i = 0; i < 7; i++) {
        const q = (i + 0.5) / 7 - 0.5;
        g.beginPath();
        g.moveTo(q * hr * 1.3 * B.wide + cx * 0.5, hr * 0.68);
        g.quadraticCurveTo(q * hr * 1.1 * B.wide + sw * 0.5, hr + bl * 0.5, q * hr * 0.5 * B.wide + sw, hr + bl * (0.75 + 0.2 * Math.cos(q * 3)));
        g.stroke();
      }
      g.globalAlpha = 1;
      // moustache
      g.fillStyle = B.color;
      for (const sg of [-1, 1]) {
        g.beginPath();
        g.ellipse(cx + sg * hr * 0.17, hr * 0.5, hr * 0.22, hr * 0.08, sg * 0.4, 0, Math.PI * 2);
        g.fill();
      }
    }
    // Hair cap on top
    if (L.hair) {
      const H = L.hair;
      const hg = g.createLinearGradient(-hr * lit, -hr, hr * lit, 0);
      hg.addColorStop(0, H.shade);
      hg.addColorStop(1, H.color);
      g.fillStyle = hg;
      g.beginPath();
      g.moveTo(-hr * 1.02, -hr * 0.05);
      g.bezierCurveTo(-hr * 1.1, -hr * 1.15, hr * 1.1, -hr * 1.15, hr * 1.02, -hr * 0.05);
      if (H.style === "curl") {
        for (let i = 0; i <= 6; i++) {
          const a = (i / 6) * Math.PI;
          g.quadraticCurveTo(Math.cos(a) * hr * 1.1, -hr * 0.35 - Math.sin(a) * hr * 0.45 + hr * 0.12, Math.cos(a + 0.26) * hr * 1.0, -hr * 0.3 - Math.sin(a + 0.26) * hr * 0.5);
        }
      } else {
        g.quadraticCurveTo(hr * 0.5 + fx * hr * 0.3, -hr * 0.55, fx * hr * 0.2, -hr * 0.62);
        g.quadraticCurveTo(-hr * 0.5 + fx * hr * 0.3, -hr * 0.55, -hr * 1.02, -hr * 0.05);
      }
      g.fill();
      if (H.style === "bun") {
        g.beginPath();
        g.arc(-fx * hr * 0.4, -hr * 0.95, hr * 0.32, 0, Math.PI * 2);
        g.fill();
      }
      // sheen
      g.strokeStyle = "rgba(255,255,255,.18)";
      g.lineWidth = Math.max(0.6, s * 0.05);
      g.beginPath();
      g.arc(lit * hr * 0.15, -hr * 0.2, hr * 0.7, -Math.PI * 0.85, -Math.PI * 0.55);
      g.stroke();
    }
    // Hats
    if (L.hat) {
      const T = L.hat;
      const tip = sp.hat * s * 1.4;
      if (T.kind === "santa" || T.kind === "elf") {
        const tall = T.kind === "elf" ? hr * 2.6 : hr * 1.9;
        const hg = g.createLinearGradient(-hr, 0, hr, 0);
        hg.addColorStop(lit > 0 ? 0 : 1, T.shade || T.color);
        hg.addColorStop(0.6, T.color);
        g.fillStyle = hg;
        g.beginPath();
        g.moveTo(-hr * 1.02, -hr * 0.35);
        g.bezierCurveTo(-hr * 0.8, -hr - tall * 0.3, -hr * 0.2 + tip * 0.3, -hr - tall * 0.8, hr * 0.5 + tip, -hr - tall * (T.kind === "santa" ? 0.55 : 1));
        g.bezierCurveTo(hr * 0.4 + tip * 0.6, -hr - tall * 0.4, hr * 1.0, -hr * 0.9, hr * 1.02, -hr * 0.35);
        g.closePath();
        g.fill();
        const tx = hr * 0.5 + tip + (T.kind === "santa" ? hr * 0.35 : 0);
        const ty = -hr - tall * (T.kind === "santa" ? 0.55 : 1) + (T.kind === "santa" ? hr * 0.45 : 0);
        // fur band
        if (T.trim) {
          const fg = g.createLinearGradient(0, -hr * 0.7, 0, -hr * 0.1);
          fg.addColorStop(0, "#ffffff");
          fg.addColorStop(1, "#c9d4e6");
          g.fillStyle = T.kind === "santa" ? fg : T.trim;
          g.beginPath();
          g.ellipse(0, -hr * 0.42, hr * 1.12, hr * 0.3, 0, 0, Math.PI * 2);
          g.fill();
        }
        // pom-pom or bell
        if (T.kind === "santa") {
          const pg = g.createRadialGradient(tx - hr * 0.08, ty - hr * 0.08, 0, tx, ty, hr * 0.34);
          pg.addColorStop(0, "#ffffff");
          pg.addColorStop(1, "#c4cfe2");
          g.fillStyle = pg;
          g.beginPath();
          g.arc(tx, ty, hr * 0.32, 0, Math.PI * 2);
          g.fill();
        } else {
          const bg = g.createRadialGradient(tx - hr * 0.06, ty - hr * 0.06, 0, tx, ty, hr * 0.22);
          bg.addColorStop(0, "#fff6c0");
          bg.addColorStop(1, "#c28a12");
          g.fillStyle = bg;
          g.beginPath();
          g.arc(tx, ty, hr * 0.2, 0, Math.PI * 2);
          g.fill();
        }
      } else if (T.kind === "petasos") {
        g.fillStyle = T.color;
        g.beginPath();
        g.ellipse(0, -hr * 0.62, hr * 1.5, hr * 0.32, 0, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = T.shade || T.color;
        g.beginPath();
        g.ellipse(0, -hr * 0.85, hr * 0.85, hr * 0.5, 0, Math.PI, 0);
        g.fill();
        // wings on the hat
        const flap = Math.sin(o.t * 9) * 0.25;
        g.fillStyle = "#f6f4ec";
        for (const sg of [-1, 1]) {
          for (let f = 0; f < 3; f++) {
            g.beginPath();
            g.moveTo(sg * hr * 0.8, -hr * 0.85);
            g.quadraticCurveTo(sg * hr * (1.4 + f * 0.2), -hr * (1.5 - f * 0.25) - flap * hr, sg * hr * (1.9 - f * 0.15), -hr * (1.6 - f * 0.35) - flap * hr);
            g.quadraticCurveTo(sg * hr * 1.3, -hr * 1.0, sg * hr * 0.8, -hr * 0.7);
            g.fill();
          }
        }
      } else if (T.kind === "laurel") {
        g.fillStyle = T.color;
        for (let i = 0; i < 9; i++) {
          const a = Math.PI * (1.05 + (i / 8) * 0.9);
          const x = Math.cos(a) * hr * 0.98, y = Math.sin(a) * hr * 0.75 - hr * 0.15;
          g.beginPath();
          g.ellipse(x, y, hr * 0.2, hr * 0.08, a + Math.PI / 2 + (i % 2 ? 0.5 : -0.5), 0, Math.PI * 2);
          g.fill();
        }
      } else if (T.kind === "crown") {
        g.fillStyle = T.color;
        g.beginPath();
        g.moveTo(-hr * 0.82, -hr * 0.55);
        for (let i = 0; i <= 6; i++) {
          const x = -hr * 0.82 + (i / 6) * hr * 1.64;
          g.lineTo(x, -hr * (i % 2 ? 1.25 : 0.95));
        }
        g.lineTo(hr * 0.82, -hr * 0.55);
        g.closePath();
        g.fill();
      } else if (T.kind === "helm") {
        const hg = g.createLinearGradient(-hr, 0, hr, 0);
        hg.addColorStop(lit > 0 ? 0 : 1, "#120c10");
        hg.addColorStop(0.65, T.color);
        g.fillStyle = hg;
        g.beginPath();
        g.moveTo(-hr * 1.08, hr * 0.15);
        g.bezierCurveTo(-hr * 1.2, -hr * 1.25, hr * 1.2, -hr * 1.25, hr * 1.08, hr * 0.15);
        g.lineTo(hr * 0.55, hr * 0.1);
        g.lineTo(hr * 0.5, -hr * 0.25);
        g.lineTo(-hr * 0.5, -hr * 0.25);
        g.lineTo(-hr * 0.55, hr * 0.1);
        g.closePath();
        g.fill();
        // crest
        g.fillStyle = T.trim || "#ff6a2a";
        g.beginPath();
        g.moveTo(-hr * 0.2, -hr * 1.05);
        g.quadraticCurveTo(-hr * 0.4 + tip * 0.5, -hr * 2.2, hr * 0.9 + tip, -hr * 1.9);
        g.quadraticCurveTo(hr * 0.5, -hr * 1.5, hr * 0.25, -hr * 1.0);
        g.fill();
      } else if (T.kind === "diadem") {
        g.strokeStyle = T.color;
        g.lineWidth = Math.max(1, hr * 0.1);
        g.beginPath();
        g.arc(0, -hr * 0.05, hr * 0.98, Math.PI * 1.15, Math.PI * 1.85);
        g.stroke();
        g.fillStyle = T.color;
        g.beginPath();
        g.arc(0, -hr * 1.08, hr * 0.28, Math.PI * 0.15, Math.PI * 0.85, true);
        g.arc(0, -hr * 1.18, hr * 0.22, Math.PI * 0.8, Math.PI * 0.2, false);
        g.fill();
      }
    }
    g.restore();
  });

  // Arms: in front of the body unless swung behind it.
  const armPart = (sh: V3, el: V3, wr: V3, ha: V3) => () => {
    limb(sh, el, b.rUArm, sleeve, sleeveD, 0.3);
    limb(el, wr, b.rFArm, sleeve, sleeveD, 0.28);
    if (L.suit?.trim && L.suit.mitts) {
      const cuff = P(wr);
      g.fillStyle = L.suit.trim;
      g.beginPath();
      g.arc(cuff[0], cuff[1], b.rFArm[2] * s * 1.35, 0, Math.PI * 2);
      g.fill();
    }
    if (L.suit?.mitts) hand(wr, ha, L.suit.mitts, shade(L.suit.mitts, -0.5), true);
    else hand(wr, ha, skin, skinD);
  };
  const armLayer = (z: number) => (z < -0.15 ? 0 : 5);
  const zA = (j.elA[2] + j.wrA[2]) / 2, zB = (j.elB[2] + j.wrB[2]) / 2;
  push(armLayer(zA), zA, armPart(j.shA, j.elA, j.wrA, j.haA));
  push(armLayer(zB), zB, armPart(j.shB, j.elB, j.wrB, j.haB));

  if (o.props) {
    push(-1, -9, () => o.props!(g, P, j, s, true));
    push(9, 9, () => o.props!(g, P, j, s, false));
  }

  parts.sort((a, c) => a.layer - c.layer || a.z - c.z);
  for (const pt of parts) pt.paint();

  // ── Light the whole figure ──
  g.setTransform(1, 0, 0, 1, 0, 0);
  if (o.ink) {
    g.globalCompositeOperation = "source-atop";
    g.globalAlpha = o.inkA ?? 0.9;
    g.fillStyle = o.ink;
    g.fillRect(0, 0, lw, lh);
    g.globalAlpha = 1;
  }
  // ambient tint (time of day)
  g.globalCompositeOperation = "source-atop";
  g.globalAlpha = o.light.ambA;
  g.fillStyle = o.light.amb;
  g.fillRect(0, 0, lw, lh);
  // key light wash from the light side (a silhouette keeps its ink flat)
  g.globalAlpha = o.ink ? 0 : 0.22;
  const kx = lx >= 0 ? lw : 0;
  const kg = g.createLinearGradient(kx, 0, lw - kx, lh * 0.3);
  kg.addColorStop(0, o.light.key);
  kg.addColorStop(0.6, "rgba(0,0,0,0)");
  g.fillStyle = kg;
  g.fillRect(0, 0, lw, lh);
  g.globalAlpha = 1;
  // Rim: the silhouette minus itself shifted away from the light leaves a thin edge on the lit side.
  const rim = scratch("rim", lw, lh);
  const rg = rim.getContext("2d")!;
  rg.setTransform(1, 0, 0, 1, 0, 0);
  rg.globalCompositeOperation = "source-over";
  rg.clearRect(0, 0, lw + 2, lh + 2);
  rg.drawImage(c, 0, 0, lw, lh, 0, 0, lw, lh);
  rg.globalCompositeOperation = "source-in";
  rg.fillStyle = o.light.rim;
  rg.fillRect(0, 0, lw, lh);
  rg.globalCompositeOperation = "destination-out";
  const off = Math.max(1.2, s * 0.09) * dpr;
  rg.drawImage(c, 0, 0, lw, lh, -lx * off, ly * off, lw, lh);
  g.globalCompositeOperation = "lighter";
  g.globalAlpha = o.light.rimA;
  g.drawImage(rim, 0, 0, lw, lh, 0, 0, lw, lh);
  g.globalAlpha = o.light.rimA * 0.35;
  g.drawImage(rim, 0, 0, lw, lh, -lx * dpr, ly * dpr, lw, lh);
  g.globalAlpha = 1;
  // Fade at the feet
  if (o.fade && o.fade > 0) {
    g.globalCompositeOperation = "destination-out";
    const footY = (top - Math.min(j.anA[1], j.anB[1])) * s * dpr;
    const headY = (top - j.head[1]) * s * dpr;
    const y0 = lerp(footY, headY, o.fade);
    const fg = g.createLinearGradient(0, y0 - (footY - headY) * 0.18, 0, y0 + 1);
    fg.addColorStop(0, "rgba(0,0,0,0)");
    fg.addColorStop(1, "rgba(0,0,0,1)");
    g.fillStyle = fg;
    g.fillRect(0, 0, lw, lh);
  }
  g.globalCompositeOperation = "source-over";

  // ── Composite into the scene ──
  const x0 = o.x + left * s;
  const y0 = o.y - top * s;
  const a = o.alpha ?? 1;
  if (o.glow && (o.glowA ?? 0) > 0) {
    const cx = o.x + j.chest[0] * s, cy = o.y - (j.chest[1] - 1) * s;
    const R = (top - bottom) * s * 0.6;
    const gg = ctx.createRadialGradient(cx, cy, 0, cx, cy, R);
    gg.addColorStop(0, o.glow);
    gg.addColorStop(1, "rgba(0,0,0,0)");
    ctx.globalCompositeOperation = "lighter";
    ctx.globalAlpha = (o.glowA ?? 0.3) * a;
    ctx.fillStyle = gg;
    ctx.fillRect(cx - R, cy - R, R * 2, R * 2);
    ctx.globalCompositeOperation = "source-over";
  }
  ctx.globalAlpha = a;
  ctx.drawImage(c, 0, 0, lw, lh, x0, y0, lw / dpr, lh / dpr);
  ctx.globalAlpha = 1;
  const S = (v: V3): V2 => [o.x + v[0] * s, o.y - v[1] * s];
  return { j, S };
}
