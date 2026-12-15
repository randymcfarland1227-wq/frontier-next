/**
 * Particles and light effects for the dashboard scenes: fire, embers, smoke, spray, snow bursts, sparkles, and
 * branching lightning. Particles are additive glow sprites, timed in seconds so they look the same at any frame rate.
 */

const sprites = new Map<string, HTMLCanvasElement>();
/** A soft round glow (cached by colour). */
export function glow(rgb: string, core = 0.35) {
  const key = rgb + core;
  let c = sprites.get(key);
  if (c) return c;
  c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d")!;
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, `rgba(${rgb},1)`);
  gr.addColorStop(core, `rgba(${rgb},.42)`);
  gr.addColorStop(1, `rgba(${rgb},0)`);
  g.fillStyle = gr;
  g.fillRect(0, 0, 64, 64);
  sprites.set(key, c);
  return c;
}

/** A fluffy puff (smoke, cloud spray, snow dust), drawn once per colour. */
export function puff(rgb: string) {
  const key = "puff" + rgb;
  let c = sprites.get(key);
  if (c) return c;
  c = document.createElement("canvas");
  c.width = c.height = 96;
  const g = c.getContext("2d")!;
  let s = 7;
  const r = () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
  for (let i = 0; i < 14; i++) {
    const a = r() * Math.PI * 2;
    const d = r() * 22;
    const x = 48 + Math.cos(a) * d;
    const y = 48 + Math.sin(a) * d;
    const rr = 14 + r() * 16;
    const gr = g.createRadialGradient(x, y, 0, x, y, rr);
    gr.addColorStop(0, `rgba(${rgb},.32)`);
    gr.addColorStop(1, `rgba(${rgb},0)`);
    g.fillStyle = gr;
    g.fillRect(0, 0, 96, 96);
  }
  sprites.set(key, c);
  return c;
}

export type Kind = "fire" | "ember" | "smoke" | "spray" | "snow" | "spark" | "gold" | "teal" | "silver" | "mist";
export type Particle = { x: number; y: number; vx: number; vy: number; age: number; life: number; size: number; kind: Kind; spin?: number };

const LOOK: Record<Kind, { rgb: string; add: boolean; puff?: boolean; grav: number; drag: number }> = {
  fire: { rgb: "255,140,50", add: true, grav: -60, drag: 1.4 },
  ember: { rgb: "255,190,90", add: true, grav: -30, drag: 0.6 },
  smoke: { rgb: "60,50,60", add: false, puff: true, grav: -18, drag: 0.9 },
  spray: { rgb: "230,250,255", add: false, puff: true, grav: 90, drag: 0.8 },
  snow: { rgb: "245,250,255", add: false, puff: true, grav: 140, drag: 1.2 },
  spark: { rgb: "255,250,220", add: true, grav: 40, drag: 1.8 },
  gold: { rgb: "255,214,110", add: true, grav: 20, drag: 1.5 },
  teal: { rgb: "120,240,255", add: true, grav: 30, drag: 1.2 },
  silver: { rgb: "220,235,255", add: true, grav: 20, drag: 1.5 },
  mist: { rgb: "235,240,250", add: false, puff: true, grav: -6, drag: 0.4 },
};

export class Particles {
  list: Particle[] = [];
  max = 900;
  add(p: Omit<Particle, "age">) {
    if (this.list.length < this.max) this.list.push({ ...p, age: 0 });
  }
  /** Emit n particles around (x, y) with velocity spread. */
  burst(kind: Kind, x: number, y: number, n: number, speed: number, size: number, life: number, dir = -Math.PI / 2, spread = Math.PI) {
    for (let i = 0; i < n; i++) {
      const a = dir + (Math.random() - 0.5) * spread;
      const v = speed * (0.35 + Math.random() * 0.65);
      this.add({ kind, x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, size: size * (0.6 + Math.random() * 0.8), life: life * (0.6 + Math.random() * 0.6) });
    }
  }
  step(dt: number) {
    const L = this.list;
    let w = 0;
    for (let i = 0; i < L.length; i++) {
      const p = L[i];
      p.age += dt;
      if (p.age >= p.life) continue;
      const k = LOOK[p.kind];
      const d = Math.exp(-k.drag * dt);
      p.vx *= d;
      p.vy = p.vy * d + k.grav * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      L[w++] = p;
    }
    L.length = w;
  }
  draw(g: CanvasRenderingContext2D) {
    for (const add of [false, true]) {
      g.globalCompositeOperation = add ? "lighter" : "source-over";
      for (const p of this.list) {
        const k = LOOK[p.kind];
        if (k.add !== add) continue;
        const f = p.age / p.life;
        let a = f < 0.15 ? f / 0.15 : 1 - (f - 0.15) / 0.85;
        let sz = p.size;
        let rgb = k.rgb;
        if (p.kind === "fire") {
          sz *= 1 - f * 0.55;
          rgb = f < 0.25 ? "255,230,160" : f < 0.6 ? "255,140,50" : "200,60,30";
          a *= 0.8;
        } else if (k.puff) {
          sz *= 1 + f * 1.6;
          a *= p.kind === "smoke" ? 0.55 : 0.9;
        }
        g.globalAlpha = Math.max(0, a);
        const img = k.puff ? puff(rgb) : glow(rgb);
        g.drawImage(img, p.x - sz / 2, p.y - sz / 2, sz, sz);
      }
    }
    g.globalAlpha = 1;
    g.globalCompositeOperation = "source-over";
  }
}

/** A jagged bolt from a to b with a few forks, regenerated each strike. */
export type Bolt = { main: [number, number][]; forks: [number, number][][] };
export function makeBolt(ax: number, ay: number, bx: number, by: number, rough: number): Bolt {
  const split = (pts: [number, number][], depth: number, amp: number): [number, number][] => {
    if (depth === 0) return pts;
    const out: [number, number][] = [];
    for (let i = 0; i < pts.length - 1; i++) {
      const [x0, y0] = pts[i];
      const [x1, y1] = pts[i + 1];
      const nx = -(y1 - y0);
      const ny = x1 - x0;
      const l = Math.hypot(nx, ny) || 1;
      const o = (Math.random() - 0.5) * amp;
      out.push(pts[i], [(x0 + x1) / 2 + (nx / l) * o, (y0 + y1) / 2 + (ny / l) * o]);
    }
    out.push(pts[pts.length - 1]);
    return split(out, depth - 1, amp * 0.55);
  };
  const main = split([[ax, ay], [bx, by]], 6, rough);
  const forks: [number, number][][] = [];
  for (let i = 0; i < 3; i++) {
    const at = main[Math.floor(main.length * (0.25 + Math.random() * 0.5))];
    const a = Math.atan2(by - ay, bx - ax) + (Math.random() - 0.5) * 1.6;
    const len = Math.hypot(bx - ax, by - ay) * (0.15 + Math.random() * 0.2);
    forks.push(split([at, [at[0] + Math.cos(a) * len, at[1] + Math.sin(a) * len]], 4, rough * 0.4));
  }
  return { main, forks };
}

export function drawBolt(g: CanvasRenderingContext2D, b: Bolt, a: number, w: number, tint = "190,220,255") {
  if (a <= 0) return;
  g.save();
  g.globalCompositeOperation = "lighter";
  g.lineJoin = "round";
  g.lineCap = "round";
  const path = (pts: [number, number][]) => {
    g.beginPath();
    g.moveTo(pts[0][0], pts[0][1]);
    for (const [x, y] of pts) g.lineTo(x, y);
    g.stroke();
  };
  for (const [lw, al, col] of [[w * 9, 0.12, tint], [w * 4, 0.28, tint], [w * 1.6, 0.9, "255,255,255"]] as [number, number, string][]) {
    g.strokeStyle = `rgba(${col},${al * a})`;
    g.lineWidth = lw;
    path(b.main);
    g.lineWidth = lw * 0.5;
    for (const f of b.forks) path(f);
  }
  g.restore();
}

/** A light flash over the whole stage (lightning, a big hit). */
export function flash(g: CanvasRenderingContext2D, w: number, h: number, a: number, rgb = "200,220,255") {
  if (a <= 0.01) return;
  g.save();
  g.globalCompositeOperation = "lighter";
  g.fillStyle = `rgba(${rgb},${a})`;
  g.fillRect(0, 0, w, h);
  g.restore();
}

/** 0 → 1 → 0 over [a, b] with soft ends. */
export const bell = (p: number, a: number, b: number) => (p <= a || p >= b ? 0 : Math.sin(((p - a) / (b - a)) * Math.PI));
/** 0 before a, 1 after b, smooth between. */
export const step = (p: number, a: number, b: number) => {
  const x = Math.max(0, Math.min(1, (p - a) / (b - a)));
  return x * x * (3 - 2 * x);
};
