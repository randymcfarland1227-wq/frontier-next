"use client";

import { memo, useEffect, useRef, useState, type CSSProperties } from "react";
import type { MotionLevel } from "./DashMotion";

/**
 * Today › Dashboard › Olympus: the centrepiece. A mountain above the clouds with a temple on top; every 16 seconds
 * the next god takes a turn (Zeus lightning, Poseidon's wave + trident, Hades' fire, Apollo & Artemis' arrows,
 * Hermes circling the peak). Each god is tied to one live number on the board and tapping opens it.
 *
 * Smoothness: the still parts (sky, stars, Milky Way, moon/sun, ranges, mountain, temple, cloud sprites) are painted
 * once into offscreen canvases and only redrawn when the size or time of day changes. Each animation frame copies
 * those and draws the moving pieces at the screen's full frame rate, with every motion timed in seconds.
 * Still = one quiet frame; captions keep rotating.
 */

export type GodId = "zeus" | "poseidon" | "hades" | "twins" | "hermes";
export type Act = { god: GodId; line: string; open: () => void };

const ACT_MS = 16000;
const GODS: Record<GodId, { name: string; icon: string; verb: string; tint: string }> = {
  zeus: { name: "Zeus", icon: "⚡", verb: "strikes", tint: "#9fc3ff" },
  poseidon: { name: "Poseidon", icon: "🔱", verb: "raises the sea", tint: "#4fd6e0" },
  hades: { name: "Hades", icon: "🔥", verb: "stokes the fire", tint: "#ff7a3d" },
  twins: { name: "Apollo & Artemis", icon: "🏹", verb: "take aim", tint: "#ffd36a" },
  hermes: { name: "Hermes", icon: "🪽", verb: "brings word", tint: "#b8f28a" },
};

type Phase = "night" | "dawn" | "day" | "dusk";
const phaseOf = (h: number): Phase => (h < 5 || h >= 19 ? "night" : h < 8 ? "dawn" : h < 17 ? "day" : "dusk");
/** Sky gradient stops (top → horizon), the haze distant ranges fade into, and cloud lighting. */
const SKY: Record<Phase, { stops: string[]; haze: string; cloudLit: string; cloudShade: string; cloudA: number }> = {
  night: { stops: ["#010208", "#040a1c", "#0b1430", "#16213f"], haze: "#1b2746", cloudLit: "#7d89a8", cloudShade: "#1c2338", cloudA: 0.55 },
  dawn: { stops: ["#141d45", "#3d3f78", "#a9739a", "#f4b88e"], haze: "#c4909c", cloudLit: "#ffd6c0", cloudShade: "#6d5a85", cloudA: 0.85 },
  day: { stops: ["#2c66c0", "#4d8fdc", "#8fc1ec", "#d4eaf7"], haze: "#a9cbe8", cloudLit: "#ffffff", cloudShade: "#a9b9cf", cloudA: 0.92 },
  dusk: { stops: ["#0f1534", "#3b2f63", "#a4567a", "#f08a4b"], haze: "#9a6a86", cloudLit: "#ffc49a", cloudShade: "#4a3a63", cloudA: 0.85 },
};

function rng(seed: number) {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
}
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp01 = (t: number) => (t < 0 ? 0 : t > 1 ? 1 : t);
const smooth = (t: number) => {
  const x = clamp01(t);
  return x * x * (3 - 2 * x);
};
/** 0 → 1 → 0 over [a, b] with soft ends. */
const bell = (p: number, a: number, b: number) => (p <= a || p >= b ? 0 : Math.sin(((p - a) / (b - a)) * Math.PI));
const mixRgb = (a: string, b: string, t: number) => {
  const pa = parseInt(a.slice(1), 16);
  const pb = parseInt(b.slice(1), 16);
  const ch = (s: number) => Math.round(lerp((pa >> s) & 255, (pb >> s) & 255, t));
  return [ch(16), ch(8), ch(0)];
};
const mix = (a: string, b: string, t: number, alpha = 1) => `rgba(${mixRgb(a, b, t).join(",")},${alpha})`;
const layer = (w: number, h: number) => {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
};
/** Soft round glow sprite for particles. */
function glowSprite(rgb: string, size = 64) {
  const c = layer(size, size);
  const g = c.getContext("2d")!;
  const r = size / 2;
  const grad = g.createRadialGradient(r, r, 0, r, r, r);
  grad.addColorStop(0, `rgba(${rgb},1)`);
  grad.addColorStop(0.35, `rgba(${rgb},.45)`);
  grad.addColorStop(1, `rgba(${rgb},0)`);
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
  return c;
}

type Kind = "fire" | "smoke" | "spray" | "spark" | "silver";
type P = { x: number; y: number; vx: number; vy: number; age: number; life: number; size: number; kind: Kind };
type Bolt = { pts: [number, number][]; branch: [number, number][][]; t0: number };
type Arrow = { from: [number, number]; to: [number, number]; t0: number; dur: number; silver: boolean; hit: boolean; hitT?: number };
type Cloud = { img: HTMLCanvasElement; x: number; y: number; speed: number; front: boolean; alpha: number };

function Scene({ acts, level }: { acts: Act[]; level: MotionLevel }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [idx, setIdx] = useState(0);
  const actsRef = useRef(acts);
  useEffect(() => {
    actsRef.current = acts;
  }, [acts]);
  const idxRef = useRef(0);
  const startRef = useRef(0);

  useEffect(() => {
    startRef.current = performance.now();
    const t = window.setInterval(() => {
      idxRef.current = (idxRef.current + 1) % Math.max(1, actsRef.current.length);
      startRef.current = performance.now();
      setIdx(idxRef.current);
    }, ACT_MS);
    return () => window.clearInterval(t);
  }, []);

  useEffect(() => {
    const cvs = ref.current;
    const box = cvs?.parentElement;
    const ctx = cvs?.getContext("2d");
    if (!cvs || !box || !ctx) return;
    const still = level === "off";
    const pace = level === "calm" ? 0.6 : 1;
    let W = 0;
    let H = 0;
    let dpr = 1;
    let raf = 0;
    let last = 0;
    let phase: Phase = phaseOf(new Date().getHours());
    let skyL: HTMLCanvasElement | null = null;
    let landL: HTMLCanvasElement | null = null;
    let clouds: Cloud[] = [];
    let storm: HTMLCanvasElement[] = [];
    let twinkle: { x: number; y: number; r: number; f: number; o: number; c: number }[] = [];
    // Snow: flakes shed off the summit drift down and downwind; spindrift blows off the plateau.
    type Flake = { x: number; y: number; vy: number; sw: number; ph: number; r: number; a: number };
    const flakes: Flake[] = [];
    let drift: { x: number; y: number; age: number; life: number; s: number }[] = [];
    const parts: P[] = [];
    let bolts: Bolt[] = [];
    let arrows: Arrow[] = [];
    let fired = new Set<string>();
    let lastAct = -1;
    let ridge: [number, number][] = [];
    const sprite: Record<Kind | "core" | "hermes", HTMLCanvasElement> = {
      fire: glowSprite("255,150,60"),
      core: glowSprite("255,230,170"),
      smoke: glowSprite("70,60,70"),
      spray: glowSprite("215,248,255"),
      spark: glowSprite("255,236,170"),
      silver: glowSprite("215,228,255"),
      hermes: glowSprite("220,255,190"),
    };
    const flakeSpr = glowSprite("255,255,255", 16);
    const starSpr = [sprite.silver, glowSprite("200,140,255"), glowSprite("130,170,255"), glowSprite("255,150,210")];

    const horizon = () => H * 0.84;
    const peak = (): [number, number] => [W / 2, H * 0.16];
    const lights = () => {
      const sun: [number, number] | null = phase === "day" ? [W * 0.17, H * 0.2] : phase === "dawn" ? [W * 0.12, H * 0.66] : phase === "dusk" ? [W * 0.86, H * 0.64] : null;
      const moon: [number, number] | null = phase === "night" ? [W * 0.8, H * 0.2] : phase === "dawn" ? [W * 0.84, H * 0.18] : null;
      return { sun, moon };
    };
    const cleft = (): [number, number] => [W * 0.64, H * 0.8];

    /* ── still layers ── */
    const paintSky = () => {
      const c = layer(W * dpr, H * dpr);
      const g = c.getContext("2d")!;
      g.scale(dpr, dpr);
      const s = SKY[phase];
      const grad = g.createLinearGradient(0, 0, 0, horizon());
      s.stops.forEach((col, i) => grad.addColorStop(i / (s.stops.length - 1), col));
      g.fillStyle = grad;
      g.fillRect(0, 0, W, H);
      const r = rng(11);
      if (phase === "night" || phase === "dawn") {
        const dim = phase === "night" ? 1 : 0.35;
        // Milky Way: a soft diagonal band of glow, dense faint stars and a dark dust lane.
        const [bx0, by0, bx1, by1] = [W * 0.05, H * 0.75, W * 0.95, H * 0.02];
        for (let i = 0; i < 26; i++) {
          const t = i / 25;
          const x = lerp(bx0, bx1, t);
          const y = lerp(by0, by1, t);
          const gg = g.createRadialGradient(x, y, 0, x, y, H * 0.22);
          gg.addColorStop(0, `rgba(175,168,225,${0.085 * dim})`);
          gg.addColorStop(1, "rgba(170,160,220,0)");
          g.fillStyle = gg;
          g.fillRect(x - H * 0.3, y - H * 0.3, H * 0.6, H * 0.6);
        }
        const nx = -(by1 - by0);
        const ny = bx1 - bx0;
        const nl = Math.hypot(nx, ny);
        for (let i = 0; i < 4200; i++) {
          const t = r();
          const off = ((r() + r() + r() - 1.5) / 1.5) * H * 0.12;
          g.fillStyle = `rgba(230,232,255,${(0.12 + r() * 0.38) * dim})`;
          g.fillRect(lerp(bx0, bx1, t) + (nx / nl) * off, lerp(by0, by1, t) + (ny / nl) * off, 0.7, 0.7);
        }
        for (let i = 0; i < 14; i++) {
          const t = 0.15 + (i / 13) * 0.7;
          const x = lerp(bx0, bx1, t) + (r() - 0.5) * 12;
          const y = lerp(by0, by1, t) + (r() - 0.5) * 12;
          const dg = g.createRadialGradient(x, y, 0, x, y, H * 0.05);
          dg.addColorStop(0, `rgba(4,8,22,${0.35 * dim})`);
          dg.addColorStop(1, "rgba(4,8,22,0)");
          g.fillStyle = dg;
          g.fillRect(x - H * 0.06, y - H * 0.06, H * 0.12, H * 0.12);
        }
        // Field stars: many faint, a few bright, slight colour.
        const tints = ["255,255,255", "205,220,255", "255,240,215", "255,225,200"];
        for (let i = 0; i < 520; i++) {
          const x = r() * W;
          const y = Math.pow(r(), 1.3) * horizon() * 0.95;
          const m = Math.pow(r(), 3);
          g.fillStyle = `rgba(${tints[Math.floor(r() * 4)]},${(0.25 + m * 0.75) * dim})`;
          g.beginPath();
          g.arc(x, y, (0.5 + m * 1.4) / 2, 0, Math.PI * 2);
          g.fill();
        }
        // Galaxy colour, only in places: two faint nebula clouds on the Milky Way and a scatter of tinted stars near them.
        g.globalCompositeOperation = "lighter";
        const neb: [number, number, number, string[]][] = [
          [0.3, 0.06, 0.16, ["150,70,200", "70,110,230", "230,90,170"]],
          [0.72, -0.05, 0.12, ["80,130,240", "170,80,210", "240,110,190"]],
        ];
        const nebCols: string[] = [];
        for (const [t, off, rad, cols] of neb) {
          const cx = lerp(bx0, bx1, t) + (nx / nl) * off * H;
          const cy = lerp(by0, by1, t) + (ny / nl) * off * H;
          cols.forEach((col, k) => {
            for (let j = 0; j < 7; j++) {
              const x = cx + (r() - 0.5) * H * rad * 1.6 + k * H * 0.03;
              const y = cy + (r() - 0.5) * H * rad + k * H * 0.015;
              const rr = H * rad * (0.35 + r() * 0.5);
              const ng = g.createRadialGradient(x, y, 0, x, y, rr);
              ng.addColorStop(0, `rgba(${col},${0.05 * dim})`);
              ng.addColorStop(1, `rgba(${col},0)`);
              g.fillStyle = ng;
              g.fillRect(x - rr, y - rr, rr * 2, rr * 2);
            }
            nebCols.push(col);
          });
          for (let j = 0; j < 40; j++) {
            const x = cx + (r() + r() - 1) * H * rad * 1.4;
            const y = cy + (r() + r() - 1) * H * rad;
            g.fillStyle = `rgba(${cols[j % 3].split(",").map((v) => Math.min(255, +v + 60)).join(",")},${(0.4 + r() * 0.5) * dim})`;
            g.beginPath();
            g.arc(x, y, 0.5 + r() * 0.7, 0, Math.PI * 2);
            g.fill();
          }
        }
        g.globalCompositeOperation = "source-over";
        twinkle = Array.from({ length: 34 }, (_, i) => ({ x: r() * W, y: Math.pow(r(), 1.4) * horizon() * 0.85, r: 0.9 + r() * 1.1, f: 0.4 + r() * 0.9, o: r() * 6, c: i % 5 === 0 ? 1 + (i % 3) : 0 }));
      } else twinkle = [];
      const hg = g.createLinearGradient(0, horizon() - H * 0.25, 0, horizon());
      hg.addColorStop(0, "rgba(0,0,0,0)");
      hg.addColorStop(1, phase === "night" ? "rgba(60,80,130,.25)" : "rgba(255,220,190,.25)");
      g.fillStyle = hg;
      g.fillRect(0, horizon() - H * 0.25, W, H * 0.25);
      const { sun, moon } = lights();
      if (moon) {
        const [mx, my] = moon;
        const mr = H * 0.042;
        const halo = g.createRadialGradient(mx, my, mr, mx, my, mr * 9);
        halo.addColorStop(0, `rgba(200,214,255,${phase === "night" ? 0.28 : 0.12})`);
        halo.addColorStop(1, "rgba(200,214,255,0)");
        g.fillStyle = halo;
        g.fillRect(mx - mr * 9, my - mr * 9, mr * 18, mr * 18);
        const disc = g.createRadialGradient(mx - mr * 0.3, my - mr * 0.3, 0, mx, my, mr);
        disc.addColorStop(0, "#fbfaf2");
        disc.addColorStop(0.8, "#e4e0d2");
        disc.addColorStop(1, "#c9c4b4");
        g.fillStyle = disc;
        g.beginPath();
        g.arc(mx, my, mr, 0, Math.PI * 2);
        g.fill();
        const mr2 = rng(5);
        g.fillStyle = "rgba(120,118,110,.18)";
        for (let i = 0; i < 6; i++) {
          g.beginPath();
          g.ellipse(mx + (mr2() - 0.55) * mr, my + (mr2() - 0.5) * mr, mr * (0.12 + mr2() * 0.18), mr * (0.1 + mr2() * 0.14), mr2() * 3, 0, Math.PI * 2);
          g.fill();
        }
        const sh = g.createLinearGradient(mx - mr, 0, mx + mr * 0.2, 0);
        sh.addColorStop(0, "rgba(10,14,30,.55)");
        sh.addColorStop(1, "rgba(10,14,30,0)");
        g.save();
        g.beginPath();
        g.arc(mx, my, mr, 0, Math.PI * 2);
        g.clip();
        g.fillStyle = sh;
        g.fillRect(mx - mr, my - mr, mr * 2, mr * 2);
        g.restore();
      }
      if (sun) {
        const [sx, sy] = sun;
        const low = phase !== "day";
        const glow = g.createRadialGradient(sx, sy, 0, sx, sy, H * (low ? 0.7 : 0.45));
        glow.addColorStop(0, low ? "rgba(255,190,120,.75)" : "rgba(255,248,220,.8)");
        glow.addColorStop(0.15, low ? "rgba(255,150,90,.35)" : "rgba(255,240,200,.3)");
        glow.addColorStop(1, "rgba(255,200,150,0)");
        g.fillStyle = glow;
        g.fillRect(0, 0, W, H);
        g.fillStyle = low ? "#ffd9a8" : "#fffbe8";
        g.beginPath();
        g.arc(sx, sy, H * (low ? 0.06 : 0.045), 0, Math.PI * 2);
        g.fill();
      }
      skyL = c;
    };

    const range = (r: () => number, cx: number, top: number, half: number, rough: number) => {
      const pts: [number, number][] = [[cx - half, horizon()]];
      const n = 22;
      for (let i = 1; i < n; i++) {
        const t = i / n;
        pts.push([cx - half + t * half * 2, top + Math.pow(Math.abs(t - 0.5) * 2, 1.15) * (horizon() - top) + (r() - 0.5) * rough]);
      }
      pts.push([cx + half, horizon()]);
      return pts;
    };

    const paintLand = () => {
      const c = layer(W * dpr, H * dpr);
      const g = c.getContext("2d")!;
      g.scale(dpr, dpr);
      const r = rng(23);
      const s = SKY[phase];
      const night = phase === "night";
      const rock = night ? ["#2a3150", "#1a2038", "#10142a"] : phase === "day" ? ["#8d8aa8", "#6a6688", "#4a4766"] : ["#7a5f86", "#57446a", "#382c4c"];
      const path = (pts: [number, number][]) => {
        g.beginPath();
        pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
        g.closePath();
      };
      // Far ranges fading into the haze (atmospheric depth).
      [
        [W * 0.2, H * 0.4, W * 0.28, 0.72],
        [W * 0.8, H * 0.36, W * 0.3, 0.68],
        [W * 0.33, H * 0.5, W * 0.22, 0.5],
        [W * 0.7, H * 0.48, W * 0.22, 0.48],
      ].forEach(([cx, top, half, fade]) => {
        const gr = g.createLinearGradient(0, top, 0, horizon());
        gr.addColorStop(0, mix(rock[1], s.haze, fade));
        gr.addColorStop(1, mix(rock[2], s.haze, fade * 0.8));
        g.fillStyle = gr;
        path(range(r, cx, top, half, H * 0.035));
        g.fill();
      });
      // The main peak.
      const [px, py] = peak();
      const L = W * 0.12;
      const R = W * 0.88;
      // A broad summit plateau the temple stands on (shoulders fall away under it), not a single spike.
      const pw = Math.max(34, W * 0.06);
      ridge = [];
      const n = 26;
      for (let i = 0; i <= n; i++) {
        const t = i / n;
        ridge.push([lerp(L, px - pw, t), lerp(horizon(), py + H * 0.012, Math.pow(t, 0.75)) + (i && i < n ? (r() - 0.5) * H * 0.035 + Math.sin(t * 9) * H * 0.012 : 0)]);
      }
      // Rounded lip, then a gently uneven flat top.
      ridge.push([px - pw * 0.82, py + H * 0.002]);
      for (let i = 0; i <= 6; i++) ridge.push([lerp(px - pw * 0.66, px + pw * 0.66, i / 6), py + (i % 2 ? 0.6 : -0.4) + (r() - 0.5) * 1.2]);
      ridge.push([px + pw * 0.82, py + H * 0.003]);
      for (let i = 0; i <= n; i++) {
        const t = i / n;
        ridge.push([lerp(px + pw, R, t), lerp(py + H * 0.014, horizon(), Math.pow(t, 1.3)) + (i && i < n ? (r() - 0.5) * H * 0.035 + Math.sin(t * 7) * H * 0.012 : 0)]);
      }
      const outline: [number, number][] = [...ridge, [R, horizon()], [L, horizon()]];
      const body = g.createLinearGradient(0, py, 0, horizon());
      body.addColorStop(0, rock[0]);
      body.addColorStop(0.55, rock[1]);
      body.addColorStop(1, rock[2]);
      g.fillStyle = body;
      path(outline);
      g.fill();
      g.save();
      path(outline);
      g.clip();
      // Light comes from the moon/sun side; the far face sits in shadow.
      const { sun, moon } = lights();
      const lightX = (sun || moon || [W * 0.8, 0])[0];
      const shadeLeft = lightX > px;
      const face = g.createLinearGradient(px - W * 0.05, 0, px + W * 0.05, 0);
      face.addColorStop(0, shadeLeft ? "rgba(0,0,10,.38)" : "rgba(0,0,10,0)");
      face.addColorStop(1, shadeLeft ? "rgba(0,0,10,0)" : "rgba(0,0,10,.38)");
      g.fillStyle = face;
      g.fillRect(0, 0, W, H);
      // Rock texture: soft shadowed folds that curve down the slopes, with faint lit spurs beside them.
      for (let i = 0; i < 70; i++) {
        const [sx, sy] = ridge[1 + Math.floor(r() * (ridge.length - 3))];
        const dir = sx < px ? -1 : 1;
        const len = (horizon() - sy) * (0.12 + r() * 0.32);
        const pts: [number, number][] = [];
        let x = sx;
        let y = sy + 3;
        for (let k = 0; k <= 10; k++) {
          pts.push([x, y]);
          x += dir * (len / 10) * (0.35 + r() * 0.25) + Math.sin(k + i) * 1.5;
          y += (len / 10) * (0.85 + r() * 0.3);
        }
        const w = 3 + r() * 9;
        for (const [off, col] of [[0, `rgba(4,6,20,${0.06 + r() * 0.07})`], [w * 0.7 * -dir, `rgba(255,255,255,${0.025 + r() * 0.03})`]] as [number, string][]) {
          g.beginPath();
          pts.forEach(([qx, qy], k) => (k ? g.lineTo(qx + off, qy) : g.moveTo(qx + off, qy)));
          g.strokeStyle = col;
          g.lineWidth = w;
          g.lineCap = "round";
          g.lineJoin = "round";
          g.stroke();
        }
      }
      // Snow cap with a ragged lower edge.
      const capY = py + H * 0.16;
      const top = ridge.filter(([, y]) => y < capY);
      g.beginPath();
      top.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
      const xr = top[top.length - 1][0];
      const xl = top[0][0];
      for (let i = 0; i <= 16; i++) {
        const t = i / 16;
        const drip = Math.abs(Math.sin(t * 23)) * H * 0.035 + r() * H * 0.02;
        g.lineTo(lerp(xr, xl, t), lerp(capY - H * 0.04, capY, 1 - Math.abs(t - 0.5) * 2) + drip - H * 0.02);
      }
      g.closePath();
      const snow = g.createLinearGradient(px - W * 0.06, 0, px + W * 0.06, 0);
      const snowLit = night ? "#c9d4ee" : phase === "day" ? "#ffffff" : "#ffe2d2";
      const snowShade = night ? "#5c6888" : phase === "day" ? "#b9c6dc" : "#8f7aa0";
      snow.addColorStop(0, shadeLeft ? snowShade : snowLit);
      snow.addColorStop(1, shadeLeft ? snowLit : snowShade);
      g.fillStyle = snow;
      g.fill();
      g.restore();
      // Low mist at the foot.
      const mist = g.createLinearGradient(0, horizon() - H * 0.22, 0, horizon());
      mist.addColorStop(0, "rgba(0,0,0,0)");
      mist.addColorStop(1, mix(s.haze, "#ffffff", 0.1, 0.55));
      g.fillStyle = mist;
      g.fillRect(0, horizon() - H * 0.22, W, H * 0.22);
      // Temple: steps, columns, entablature, pediment; warm light inside after dark.
      const tw = Math.max(30, W * 0.05);
      const th = tw * 0.62;
      const tx = px - tw / 2;
      const ty = py - th + 1;
      // Plinth: a stone terrace cut into the plateau, wider than the temple, with a soft contact shadow.
      const sh2 = g.createRadialGradient(px, py + 2, 0, px, py + 2, pw * 1.1);
      sh2.addColorStop(0, "rgba(0,0,12,.35)");
      sh2.addColorStop(1, "rgba(0,0,12,0)");
      g.fillStyle = sh2;
      g.fillRect(px - pw * 1.2, py - 4, pw * 2.4, 14);
      g.fillStyle = night ? "#6f7896" : "#cdbf9f";
      g.fillRect(px - pw * 0.72, py - 2, pw * 1.44, 4);
      const marble = night ? "#cfd6ea" : "#fff8e6";
      const marbleShade = night ? "#8892b0" : "#d8ccb0";
      if (night || phase === "dusk") {
        const warm = g.createRadialGradient(px, ty + th * 0.55, 0, px, ty + th * 0.55, tw * 1.4);
        warm.addColorStop(0, "rgba(255,196,110,.55)");
        warm.addColorStop(1, "rgba(255,196,110,0)");
        g.fillStyle = warm;
        g.fillRect(px - tw * 1.5, ty - tw, tw * 3, tw * 2.5);
        g.fillStyle = "rgba(255,206,130,.85)";
        g.fillRect(tx + tw * 0.08, ty + th * 0.32, tw * 0.84, th * 0.5);
      }
      g.fillStyle = marbleShade;
      g.fillRect(tx - tw * 0.08, ty + th * 0.86, tw * 1.16, th * 0.14);
      g.fillStyle = marble;
      g.fillRect(tx - tw * 0.04, ty + th * 0.8, tw * 1.08, th * 0.08);
      for (let i = 0; i < 6; i++) {
        const cx = tx + tw * 0.06 + (i * (tw * 0.88)) / 5;
        g.fillStyle = marble;
        g.fillRect(cx - tw * 0.028, ty + th * 0.32, tw * 0.056, th * 0.48);
        g.fillStyle = marbleShade;
        g.fillRect(cx + tw * 0.008, ty + th * 0.32, tw * 0.02, th * 0.48);
      }
      g.fillStyle = marble;
      g.fillRect(tx - tw * 0.03, ty + th * 0.22, tw * 1.06, th * 0.1);
      g.beginPath();
      g.moveTo(tx - tw * 0.06, ty + th * 0.22);
      g.lineTo(px, ty);
      g.lineTo(tx + tw * 1.06, ty + th * 0.22);
      g.closePath();
      g.fill();
      g.fillStyle = marbleShade;
      g.beginPath();
      g.moveTo(px - tw * 0.32, ty + th * 0.19);
      g.lineTo(px, ty + th * 0.06);
      g.lineTo(px + tw * 0.32, ty + th * 0.19);
      g.closePath();
      g.fill();
      landL = c;
    };

    /** Soft shaded cumulus: many overlapping puffs, lit from above, shaded underneath. */
    const cloudSprite = (seed: number, w: number, h: number, dark = false) => {
      const c = layer(w, h);
      const g = c.getContext("2d")!;
      const r = rng(seed);
      const s = SKY[phase];
      for (let i = 0; i < 42; i++) {
        const t = r();
        const x = w * (0.12 + t * 0.76);
        const hump = Math.sin(t * Math.PI);
        const y = h * (0.62 - hump * 0.28 * r()) + (r() - 0.5) * h * 0.08;
        const rad = h * (0.12 + hump * 0.22 * (0.5 + r() * 0.5));
        const pg = g.createRadialGradient(x, y, 0, x, y, rad);
        pg.addColorStop(0, "rgba(255,255,255,.9)");
        pg.addColorStop(0.6, "rgba(255,255,255,.55)");
        pg.addColorStop(1, "rgba(255,255,255,0)");
        g.fillStyle = pg;
        g.beginPath();
        g.arc(x, y, rad, 0, Math.PI * 2);
        g.fill();
      }
      g.globalCompositeOperation = "source-atop";
      const shade = g.createLinearGradient(0, h * 0.2, 0, h * 0.85);
      shade.addColorStop(0, dark ? "#5a6078" : s.cloudLit);
      shade.addColorStop(1, dark ? "#14161f" : s.cloudShade);
      g.fillStyle = shade;
      g.fillRect(0, 0, w, h);
      return c;
    };
    const makeClouds = () => {
      const r = rng(31);
      const s = SKY[phase];
      clouds = [];
      for (let i = 0; i < 4; i++) {
        const w = W * (0.22 + r() * 0.12);
        clouds.push({ img: cloudSprite(100 + i, w, w * 0.32), x: r() * W * 1.3 - W * 0.15, y: H * (0.18 + r() * 0.22), speed: 3 + r() * 3, front: false, alpha: s.cloudA * 0.55 });
      }
      for (let i = 0; i < 6; i++) {
        const w = W * (0.2 + r() * 0.14);
        clouds.push({ img: cloudSprite(200 + i, w, w * 0.34), x: (i / 6) * W * 1.4 - W * 0.2, y: H * (0.5 + r() * 0.14), speed: 5 + r() * 5, front: true, alpha: s.cloudA });
      }
    };
    const build = () => {
      paintSky();
      paintLand();
      makeClouds();
      storm = [0, 1, 2].map((i) => cloudSprite(400 + i, W * 0.36, W * 0.13, true));
    };
    const resize = () => {
      const w = box.clientWidth;
      const h = box.clientHeight;
      if (Math.abs(w - W) < 2 && Math.abs(h - H) < 2) return false;
      W = w;
      H = h;
      dpr = Math.min(1.5, window.devicePixelRatio || 1);
      cvs.width = Math.max(1, Math.round(W * dpr));
      cvs.height = Math.max(1, Math.round(H * dpr));
      build();
      return true;
    };

    const makeBolt = (x0: number, y0: number, x1: number, y1: number): [number, number][] => {
      let pts: [number, number][] = [[x0, y0], [x1, y1]];
      let off = Math.hypot(x1 - x0, y1 - y0) * 0.2;
      for (let gen = 0; gen < 6; gen++) {
        const next: [number, number][] = [pts[0]];
        for (let i = 1; i < pts.length; i++) {
          const [ax, ay] = pts[i - 1];
          const [bx, by] = pts[i];
          next.push([(ax + bx) / 2 + (Math.random() - 0.5) * off, (ay + by) / 2 + (Math.random() - 0.5) * off * 0.3], pts[i]);
        }
        pts = next;
        off /= 2;
      }
      return pts;
    };
    const line = (pts: [number, number][]) => {
      ctx.beginPath();
      pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    };
    const emit = (q: Omit<P, "age">) => parts.push({ ...q, age: 0 });

    /* ── the gods: cut-out bronze/silver statue figures (public/olympus), lit to sit in the scene ── */
    type Fig = "poseidon" | "zeus" | "hades" | "apollo" | "artemis";
    const imgs: Partial<Record<Fig, HTMLImageElement>> = {};
    const litCache = new Map<string, HTMLCanvasElement>();
    (["poseidon", "zeus", "hades", "apollo", "artemis"] as Fig[]).forEach((n) => {
      const im = new Image();
      im.decoding = "async";
      im.onload = () => {
        imgs[n] = im;
        if (still) draw(performance.now(), 16);
      };
      im.src = `${import.meta.env.BASE_URL}olympus/${n}.png`;
    });
    /** The statue at 2× with ambient shade for the time of day and a coloured rim light from (lx, ly). */
    const litFig = (n: Fig, rim: string, lx: number, ly: number, dark: number, under = "") => {
      const key = `${n}|${rim}|${lx}|${ly}|${dark}|${under}|${phase}`;
      const hit = litCache.get(key);
      if (hit) return hit;
      const im = imgs[n];
      if (!im) return null;
      const s = 2;
      const w = im.width * s;
      const h = im.height * s;
      const c = layer(w, h);
      const g = c.getContext("2d")!;
      g.imageSmoothingQuality = "high";
      g.drawImage(im, 0, 0, w, h);
      g.globalCompositeOperation = "source-atop";
      g.fillStyle = phase === "night" ? `rgba(10,16,40,${dark + 0.15})` : phase === "day" ? `rgba(30,24,20,${dark * 0.6})` : `rgba(40,20,40,${dark})`;
      g.fillRect(0, 0, w, h);
      if (under) {
        // Light thrown up from below (fire) or from the water.
        const ug = g.createLinearGradient(0, h, 0, h * 0.25);
        ug.addColorStop(0, `rgba(${under},.55)`);
        ug.addColorStop(1, `rgba(${under},0)`);
        g.fillStyle = ug;
        g.fillRect(0, 0, w, h);
      }
      // Rim: the silhouette minus itself shifted away from the light leaves a thin lit edge on the light side.
      const m = layer(w, h);
      const mg = m.getContext("2d")!;
      mg.drawImage(im, 0, 0, w, h);
      mg.globalCompositeOperation = "source-in";
      mg.fillStyle = `rgb(${rim})`;
      mg.fillRect(0, 0, w, h);
      mg.globalCompositeOperation = "destination-out";
      mg.drawImage(im, -lx * 2.4 * s, -ly * 2.4 * s, w, h);
      g.globalCompositeOperation = "lighter";
      g.globalAlpha = 0.9;
      g.drawImage(m, 0, 0);
      g.globalAlpha = 0.25;
      for (const [ox, oy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) g.drawImage(m, ox * s, oy * s);
      litCache.set(key, c);
      return c;
    };
    const scratch = layer(8, 8);
    const sg = scratch.getContext("2d")!;
    /**
     * Draw a figure `hgt` px tall with its anchor (ax, ay as 0–1 of the sprite) at (x, y). `fadeBottom` melts the
     * lower part (into cloud/fire), `clipY` hides everything below a surface line (water, ground).
     */
    const drawFig = (c: HTMLCanvasElement | null, x: number, y: number, hgt: number, o: { ax?: number; ay?: number; a?: number; rot?: number; flip?: boolean; fadeBottom?: number; clipY?: number } = {}) => {
      if (!c || hgt < 2) return null;
      const w = (hgt * c.width) / c.height;
      const ax = o.ax ?? 0.5;
      const ay = o.ay ?? 1;
      let src: HTMLCanvasElement = c;
      if (o.fadeBottom) {
        if (scratch.width !== c.width || scratch.height !== c.height) {
          scratch.width = c.width;
          scratch.height = c.height;
        } else sg.clearRect(0, 0, c.width, c.height);
        sg.globalCompositeOperation = "source-over";
        sg.drawImage(c, 0, 0);
        sg.globalCompositeOperation = "destination-out";
        const fg = sg.createLinearGradient(0, c.height * (1 - o.fadeBottom), 0, c.height);
        fg.addColorStop(0, "rgba(0,0,0,0)");
        fg.addColorStop(1, "rgba(0,0,0,1)");
        sg.fillStyle = fg;
        sg.fillRect(0, 0, c.width, c.height);
        src = scratch;
      }
      ctx.save();
      if (o.clipY !== undefined) {
        ctx.beginPath();
        ctx.rect(0, 0, W, o.clipY);
        ctx.clip();
      }
      ctx.globalAlpha = o.a ?? 1;
      ctx.translate(x, y);
      if (o.rot) ctx.rotate(o.rot);
      if (o.flip) ctx.scale(-1, 1);
      ctx.drawImage(src, -w * ax, -hgt * ay, w, hgt);
      ctx.restore();
      ctx.globalAlpha = 1;
      // Where a point on the sprite (0–1) lands on screen (no rotation/flip).
      return (u: number, v: number): [number, number] => [x + (u - ax) * w, y + (v - ay) * hgt];
    };
    /** In 0→1, hold, out 1→0 over an act. */
    const present = (p: number, a = 0.04, b = 0.86) => smooth((p - a) / 0.16) * (1 - smooth((p - b) / 0.11));
    const glint = (x: number, y: number, k: number, col = "255,240,200") => {
      if (k <= 0) return;
      ctx.globalCompositeOperation = "lighter";
      ctx.globalAlpha = k;
      ctx.drawImage(sprite.core, x - 14, y - 14, 28, 28);
      ctx.strokeStyle = `rgba(${col},${0.8 * k})`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x - 18 * k, y);
      ctx.lineTo(x + 18 * k, y);
      ctx.moveTo(x, y - 12 * k);
      ctx.lineTo(x, y + 12 * k);
      ctx.stroke();
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = "source-over";
    };

    const draw = (t: number, dt: number) => {
      const sec = dt / 1000;
      const ph = phaseOf(new Date().getHours());
      if (ph !== phase) {
        phase = ph;
        build();
      }
      const act = actsRef.current[idxRef.current]?.god || "zeus";
      const p = still ? 0.5 : Math.min(1, (t - startRef.current) / ACT_MS);
      if (idxRef.current !== lastAct) {
        lastAct = idxRef.current;
        fired = new Set();
        bolts = [];
        arrows = [];
      }
      const once = (k: string, at: number) => {
        if (p >= at && !fired.has(k)) {
          fired.add(k);
          return true;
        }
        return false;
      };
      const [px, py] = peak();
      const hz = horizon();
      const { sun, moon } = lights();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (skyL) ctx.drawImage(skyL, 0, 0, W, H);

      // Twinkling stars (slow).
      for (const s of twinkle) {
        ctx.globalAlpha = (phase === "night" ? 1 : 0.35) * (0.35 + 0.65 * (0.5 + 0.5 * Math.sin(t * 0.001 * s.f + s.o)));
        ctx.drawImage(starSpr[s.c] || sprite.silver, s.x - s.r * 3, s.y - s.r * 3, s.r * 6, s.r * 6);
      }
      ctx.globalAlpha = 1;

      const zeus = act === "zeus" ? bell(p, 0.02, 0.98) : 0;
      if (zeus) {
        ctx.fillStyle = `rgba(4,6,16,${zeus * 0.35})`;
        ctx.fillRect(0, 0, W, hz);
      }

      // Clouds behind the mountain.
      for (const c of clouds) {
        if (!still) c.x += c.speed * pace * sec;
        if (c.x > W + 20) c.x = -c.img.width - 20;
        if (!c.front) {
          ctx.globalAlpha = c.alpha;
          ctx.drawImage(c.img, c.x, c.y);
        }
      }
      ctx.globalAlpha = 1;

      // Hermes flies a wide loop round the peak on winged sandals; the far half of the loop passes behind it.
      const hermes = act === "hermes" ? present(p, 0.03, 0.9) : 0;
      const hermesAt = (k: number): [number, number, number] => {
        const a = k * Math.PI * 2 - Math.PI / 2;
        return [px + Math.cos(a) * W * 0.3, H * 0.34 + Math.sin(a) * H * 0.1, Math.sin(a)];
      };
      const drawHermes = (front: boolean) => {
        if (!hermes) return;
        const k = smooth((p - 0.05) / 0.85);
        const [x, y, z] = hermesAt(k);
        if (z > 0 !== front) return;
        const right = hermesAt(k + 0.002)[0] >= x;
        const depth = 0.72 + 0.28 * z;
        const hgt = H * 0.26 * depth;
        ctx.globalCompositeOperation = "lighter";
        for (let i = 2; i < 30; i++) {
          const kk = k - i * 0.0035;
          if (kk < 0) break;
          const [tx, ty, tz] = hermesAt(kk);
          if (tz > 0 !== front) continue;
          ctx.globalAlpha = hermes * (1 - i / 30) * 0.14;
          ctx.drawImage(sprite.hermes, tx - 6, ty - 6 + hgt * 0.25, 12, 12);
        }
        ctx.globalCompositeOperation = "source-over";
        const yy = y + Math.sin(t * 0.004) * 2;
        const rot = (right ? 1 : -1) * 0.95;
        const a = hermes * (front ? 1 : 0.75);
        drawFig(litFig("zeus", "225,255,205", right ? 1 : -1, -0.6, 0.2), x, yy, hgt, { ax: 0.45, ay: 0.55, a, rot, flip: !right });
        // Winged sandals: small feathered wings at both heels, flapping.
        const im = imgs.zeus;
        if (!im) return;
        const fw = (hgt * im.width) / im.height;
        const flap = Math.sin(t * 0.03) * 0.5;
        const cr = Math.cos(rot);
        const sr = Math.sin(rot);
        for (const u of [0.12, 0.62]) {
          const lx = (u - 0.45) * fw * (right ? 1 : -1);
          const ly = (0.98 - 0.55) * hgt;
          const fx2 = x + lx * cr - ly * sr;
          const fy2 = yy + lx * sr + ly * cr;
          const back = right ? -1 : 1;
          ctx.fillStyle = `rgba(250,250,240,${a * 0.9})`;
          for (let f = 0; f < 3; f++) {
            const len = hgt * (0.1 - f * 0.018);
            const ang = -0.9 + f * 0.35 + flap;
            ctx.beginPath();
            ctx.moveTo(fx2, fy2);
            ctx.quadraticCurveTo(fx2 + back * len * 0.5, fy2 - len * 0.6 * Math.cos(ang), fx2 + back * len * Math.cos(ang * 0.5), fy2 - len * Math.sin(-ang));
            ctx.lineTo(fx2 + back * 1.5, fy2 - 1);
            ctx.fill();
          }
        }
      };
      drawHermes(false);

      if (landL) ctx.drawImage(landL, 0, 0, W, H);

      // Snow. Flakes are born around the summit and fall slowly, swaying, carried downwind (to the right) and
      // fading as they sink into the cloud band; spindrift plumes stream off the plateau edge.
      if (!still) {
        const want = Math.round(W * 0.1);
        while (flakes.length < want) {
          const born = flakes.length < want * 0.6 && !flakes.length ? Math.random() : 0;
          flakes.push({ x: px + (Math.random() - 0.5) * W * 0.22, y: py - H * 0.06 + born * H * 0.4 + Math.random() * H * 0.05, vy: 9 + Math.random() * 12, sw: 6 + Math.random() * 10, ph: Math.random() * 6, r: 0.8 + Math.random() * 1.4, a: 0.4 + Math.random() * 0.45 });
        }
        const wind = 10 + Math.sin(t * 0.00023) * 6;
        for (let i = flakes.length - 1; i >= 0; i--) {
          const f = flakes[i];
          f.y += f.vy * pace * sec;
          f.x += (wind + Math.sin(t * 0.0011 + f.ph) * f.sw) * pace * sec;
          if (f.y > H * 0.56 || f.x > W + 4) flakes.splice(i, 1);
        }
        if (Math.random() < sec * 1.4 * pace) drift.push({ x: px + W * 0.02, y: py - 2, age: 0, life: 2.4 + Math.random() * 1.6, s: 0.7 + Math.random() * 0.6 });
        drift = drift.filter((d) => (d.age += sec) < d.life);
      }
      const snowA = phase === "night" ? 0.8 : 1;
      for (const d of drift) {
        const k = d.age / d.life;
        for (let j = 0; j < 9; j++) {
          const q = k - j * 0.025;
          if (q < 0) break;
          const x = d.x + q * W * 0.16 * d.s + j * 1.5;
          const y = d.y - Math.sin(q * 2.4) * H * 0.03 * d.s + q * H * 0.05;
          const sz = (6 + q * 26) * d.s;
          ctx.globalAlpha = snowA * 0.11 * Math.sin(Math.PI * k) * (1 - j / 9);
          ctx.drawImage(flakeSpr, x - sz / 2, y - sz / 2, sz, sz);
        }
      }
      for (const f of flakes) {
        const fade = 1 - smooth((f.y - H * 0.4) / (H * 0.16));
        ctx.globalAlpha = snowA * f.a * fade;
        ctx.drawImage(flakeSpr, f.x - f.r * 1.6, f.y - f.r * 1.6, f.r * 3.2, f.r * 3.2);
      }
      ctx.globalAlpha = 1;

      // The temple glows softly.
      ctx.globalAlpha = 0.18 + (0.5 + 0.5 * Math.sin(t * 0.0012)) * 0.14;
      ctx.drawImage(sprite.core, px - W * 0.05, py - H * 0.14, W * 0.1, H * 0.2);
      ctx.globalAlpha = 1;

      // Hades: the cleft at the foot glows and pours fire.
      const hades = act === "hades" ? bell(p, 0.04, 0.98) : 0;
      const [fx, fy] = cleft();
      ctx.globalAlpha = 0.25 + hades * 0.75;
      ctx.drawImage(sprite.fire, fx - W * 0.05, fy - 12, W * 0.1, 24);
      ctx.globalAlpha = 1;
      if (hades > 0.03) {
        ctx.globalCompositeOperation = "lighter";
        const red = ctx.createRadialGradient(fx, fy, 0, fx, fy, H * 0.75);
        red.addColorStop(0, `rgba(255,90,30,${hades * 0.35})`);
        red.addColorStop(1, "rgba(255,60,20,0)");
        ctx.fillStyle = red;
        ctx.fillRect(0, 0, W, H);
        ctx.globalCompositeOperation = "source-over";
        const n = Math.floor(90 * hades * sec + Math.random());
        const spread = W * 0.07 * hades;
        for (let i = 0; i < n; i++) {
          emit({ x: fx + (Math.random() - 0.5) * spread, y: fy, vx: (Math.random() - 0.5) * 14, vy: -(30 + Math.random() * 40) * (0.6 + hades * 0.5), life: 0.8 + Math.random() * 0.6, size: 12 + Math.random() * 16 * hades, kind: "fire" });
          if (Math.random() < 0.25) emit({ x: fx + (Math.random() - 0.5) * spread, y: fy - 30, vx: (Math.random() - 0.5) * 8, vy: -(20 + Math.random() * 20), life: 3 + Math.random() * 2, size: 30 + Math.random() * 30, kind: "smoke" });
        }
      }

      // Clouds in front (the band Olympus rises above).
      for (const c of clouds) {
        if (!c.front) continue;
        ctx.globalAlpha = c.alpha;
        ctx.drawImage(c.img, c.x, c.y);
      }
      ctx.globalAlpha = 1;

      // Hades rises out of the burning cleft, lit from below by the fire.
      if (hades) {
        const hh = H * 0.58;
        const rise = present(p, 0.05, 0.84);
        drawFig(litFig("hades", "255,160,80", 0, 1, 0.2, "255,120,50"), fx, fy + hh * (1 - 0.82 * rise), hh, { clipY: fy + 2, a: Math.min(1, rise * 1.3), fadeBottom: 0.22, rot: Math.sin(t * 0.0006) * 0.01 });
      }

      // Zeus: storm clouds gather over the peak; three strikes that flicker like real lightning.
      if (zeus) {
        storm.forEach((img, i) => {
          ctx.globalAlpha = zeus * 0.95;
          ctx.drawImage(img, px - img.width / 2 + (i - 1) * W * 0.17 + Math.sin(t * 0.00015 + i * 2) * W * 0.02, -img.height * 0.42 - (i % 2) * H * 0.02);
        });
        ctx.globalAlpha = 1;
        // Zeus stands in the storm, dark against the cloud until his own lightning lights him up.
        let flash = 0;
        for (const b of bolts) {
          const age = (t - b.t0) / 700;
          flash = Math.max(flash, age < 0.08 ? 1 : age < 0.14 ? 0.35 : age < 0.24 ? 0.95 : 1 - smooth((age - 0.24) / 0.76));
        }
        const zIn = present(p, 0.02, 0.88);
        const zh = H * 0.56;
        const zx = px - W * 0.21;
        const zy = H * 0.03 + zh + (1 - zIn) * H * 0.05;
        const zMap = drawFig(litFig("zeus", "160,190,255", 1, -0.3, 0.6), zx, zy, zh, { a: zIn * 0.9, fadeBottom: 0.42 });
        if (flash > 0.02) drawFig(litFig("zeus", "230,240,255", 1, -0.5, 0), zx, zy, zh, { a: zIn * flash * 0.85, fadeBottom: 0.42 });
        ctx.globalAlpha = zIn * 0.85;
        ctx.drawImage(storm[1], zx - storm[1].width * 0.5, zy - zh * 0.38);
        ctx.globalAlpha = 1;
        const hand: [number, number] = zMap ? zMap(0.1, 0.05) : [zx, H * 0.08];
        [0.3, 0.52, 0.74].forEach((at, i) => {
          if (once(`b${i}`, at)) {
            const x0 = hand[0];
            const to: [number, number] = i === 2 ? [px, py] : [W * (0.2 + Math.random() * 0.6), lerp(H * 0.5, hz, Math.random())];
            const pts = makeBolt(x0, hand[1], to[0], to[1]);
            const branch = [0, 1, 2].map(() => {
              const s = pts[Math.floor(pts.length * (0.25 + Math.random() * 0.45))];
              return makeBolt(s[0], s[1], s[0] + (Math.random() - 0.5) * W * 0.16, s[1] + H * (0.1 + Math.random() * 0.12));
            });
            bolts.push({ pts, branch, t0: t });
            for (let k = 0; k < 18; k++) emit({ x: to[0], y: to[1], vx: (Math.random() - 0.5) * 120, vy: -Math.random() * 90, life: 0.8, size: 7, kind: "spark" });
          }
        });
        bolts = bolts.filter((b) => t - b.t0 < 700);
        for (const b of bolts) {
          const age = (t - b.t0) / 700;
          const flick = age < 0.08 ? 1 : age < 0.14 ? 0.35 : age < 0.24 ? 0.95 : 1 - smooth((age - 0.24) / 0.76);
          ctx.globalCompositeOperation = "lighter";
          ctx.strokeStyle = `rgba(150,180,255,${flick * 0.25})`;
          ctx.lineWidth = 12;
          line(b.pts);
          ctx.stroke();
          ctx.strokeStyle = `rgba(235,242,255,${flick})`;
          ctx.lineWidth = 2.6;
          line(b.pts);
          ctx.stroke();
          ctx.lineWidth = 1;
          ctx.strokeStyle = `rgba(210,225,255,${flick * 0.7})`;
          b.branch.forEach((br) => {
            line(br);
            ctx.stroke();
          });
          ctx.globalCompositeOperation = "source-over";
          if (age < 0.25) {
            ctx.fillStyle = `rgba(200,215,255,${0.16 * flick})`;
            ctx.fillRect(0, 0, W, hz);
          }
        }
      }

      // Sea at the foot, with a glitter path under the moon or sun.
      const poseidon = act === "poseidon" ? bell(p, 0.02, 0.98) : 0;
      const sTop = hz - poseidon * H * 0.03;
      const wg = ctx.createLinearGradient(0, sTop, 0, H);
      wg.addColorStop(0, "#2aa6c9");
      wg.addColorStop(1, "#0b3a63");
      ctx.fillStyle = wg;
      ctx.beginPath();
      ctx.moveTo(0, H);
      for (let x = 0; x <= W; x += 6) ctx.lineTo(x, sTop + Math.sin(x * 0.02 + t * 0.0008) * 1.6 + Math.sin(x * 0.007 - t * 0.0005) * 2.2);
      ctx.lineTo(W, H);
      ctx.closePath();
      ctx.fill();
      if (phase === "night") {
        ctx.fillStyle = "rgba(0,8,30,.35)";
        ctx.fillRect(0, sTop, W, H - sTop);
      }
      const src = moon && phase === "night" ? moon : sun;
      if (src) {
        for (let i = 0; i < 36; i++) {
          const y = sTop + 3 + i * ((H - sTop) / 36);
          const wobble = Math.sin(t * 0.0015 + i * 1.7) * (4 + i * 0.6);
          const len = 6 + i * 0.9 + Math.sin(t * 0.002 + i) * 4;
          ctx.fillStyle = phase === "night" ? `rgba(220,230,255,${0.32 - i * 0.006})` : `rgba(255,236,200,${0.4 - i * 0.008})`;
          ctx.fillRect(src[0] + wobble - len / 2, y, len, 1.2);
        }
      }

      if (poseidon) {
        // Poseidon rises out of the sea to the thighs, trident raised, water streaming off him; then sinks back.
        const rise = present(p, 0.04, 0.84);
        const ppx = W * 0.25;
        const phg = H * 0.66;
        const py0 = sTop + phg * (1 - 0.6 * rise);
        const rot = Math.sin(t * 0.0007) * 0.012;
        const lit = litFig("poseidon", phase === "night" ? "190,215,255" : "255,236,200", src && src[0] < ppx ? -1 : 1, -0.4, 0.35, "60,200,220");
        // Reflection, broken up by the swell.
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, sTop + 1, W, H - sTop);
        ctx.clip();
        ctx.translate(0, sTop * 2);
        ctx.scale(1, -1);
        drawFig(lit, ppx, py0, phg, { a: 0.14 * rise, rot: -rot });
        ctx.restore();
        const pMap = drawFig(lit, ppx, py0, phg, { clipY: sTop + 1.5, a: Math.min(1, rise * 1.5), rot });
        // Foam where he breaks the surface and rings spreading out.
        const fwid = phg * 0.2;
        const fg = ctx.createRadialGradient(ppx, sTop, 0, ppx, sTop, fwid);
        fg.addColorStop(0, `rgba(235,252,255,${0.7 * rise})`);
        fg.addColorStop(1, "rgba(235,252,255,0)");
        ctx.fillStyle = fg;
        ctx.beginPath();
        ctx.ellipse(ppx, sTop + 1, fwid, fwid * 0.16, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.lineWidth = 1;
        for (let j = 0; j < 4; j++) {
          const k = ((t / 1000) * 0.35 + j / 4) % 1;
          const rx = fwid * 0.8 + k * W * 0.16;
          ctx.strokeStyle = `rgba(220,248,255,${(1 - k) * 0.35 * rise})`;
          ctx.beginPath();
          ctx.ellipse(ppx, sTop + 2 + k * 4, rx, rx * 0.09, 0, 0, Math.PI * 2);
          ctx.stroke();
        }
        if (!still && pMap) {
          // Water pouring off him while he rises, then drips.
          const rising = p > 0.04 && p < 0.24 ? 1 : p > 0.84 ? 0.6 : 0;
          const n = Math.floor((rising * 70 + 10 * rise) * sec + Math.random());
          for (let i = 0; i < n; i++) {
            const [qx, qy] = pMap(0.2 + Math.random() * 0.6, 0.15 + Math.random() * 0.4);
            if (qy < sTop) emit({ x: qx, y: qy, vx: (Math.random() - 0.5) * 8, vy: 10 + Math.random() * 20, life: 0.9, size: 3 + Math.random() * 3, kind: "spray" });
          }
          if (rising) for (let i = 0; i < Math.floor(40 * sec * rising + Math.random()); i++) emit({ x: ppx + (Math.random() - 0.5) * fwid * 1.6, y: sTop, vx: (Math.random() - 0.5) * 50, vy: -50 - Math.random() * 70, life: 1.1, size: 3 + Math.random() * 5, kind: "spray" });
          // He raises the sea: a burst of spray all round him.
          if (once("surge", 0.5)) for (let i = 0; i < 140; i++) emit({ x: ppx + (Math.random() - 0.5) * fwid * 2.4, y: sTop, vx: (Math.random() - 0.5) * 110, vy: -70 - Math.random() * 160, life: 1.5, size: 3 + Math.random() * 6, kind: "spray" });
          const [gx, gy] = pMap(0.93, 0.04);
          glint(gx, gy, Math.max(bell(p, 0.3, 0.42), bell(p, 0.48, 0.6)) * rise, "210,250,255");
        }
      }

      // Apollo (gold, on the sun side) and Artemis (silver, on the moon side) stand on the cloud band and loose
      // arrows of light at the summit; each leans into the draw just before letting go.
      if (act === "twins") {
        const vis = present(p, 0.03, 0.88);
        const th2 = H * 0.46;
        const by = H * 0.68 + (1 - vis) * H * 0.06;
        const shots: [number, boolean][] = [[0.2, false], [0.34, true], [0.52, false], [0.66, true]];
        const lean = (silver: boolean) => shots.reduce((m, [at, s2]) => (s2 === silver ? Math.max(m, bell(p, at - 0.09, at + 0.015)) : m), 0) * 0.03;
        const aMap = drawFig(litFig("apollo", "255,214,130", -1, -0.3, 0.3), W * 0.15, by, th2, { a: vis, fadeBottom: 0.3, rot: -lean(false) });
        const rMap = drawFig(litFig("artemis", "215,228,255", 1, -0.3, 0.2), W * 0.85, by, th2, { a: vis, fadeBottom: 0.3, rot: lean(true) });
        shots.forEach(([at, silver], i) => {
          if (once(`a${i}`, at)) {
            const from: [number, number] = silver ? (rMap ? rMap(0.03, 0.27) : [W * 0.8, H * 0.4]) : aMap ? aMap(0.97, 0.3) : [W * 0.2, H * 0.4];
            arrows.push({ from, to: [px + (Math.random() - 0.5) * W * 0.06, py + H * (0.01 + Math.random() * 0.06)], t0: t, dur: 1500, silver, hit: false });
          }
        });
        for (const ar of arrows) {
          const k = ar.hit ? 1 : clamp01((t - ar.t0) / ar.dur);
          const at = (q: number): [number, number] => [lerp(ar.from[0], ar.to[0], q), lerp(ar.from[1], ar.to[1], q) - Math.sin(q * Math.PI) * H * 0.06];
          const [x, y] = at(k);
          if (k < 1) {
            const [bx, by2] = at(Math.max(0, k - 0.06));
            const col = ar.silver ? "225,235,255" : "255,215,140";
            const streak = ctx.createLinearGradient(bx, by2, x, y);
            streak.addColorStop(0, `rgba(${col},0)`);
            streak.addColorStop(1, `rgba(${col},.5)`);
            ctx.globalCompositeOperation = "lighter";
            ctx.strokeStyle = streak;
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(bx, by2);
            ctx.lineTo(x, y);
            ctx.stroke();
            ctx.globalCompositeOperation = "source-over";
            ctx.save();
            ctx.translate(x, y);
            ctx.rotate(Math.atan2(y - by2, x - bx));
            ctx.strokeStyle = `rgb(${col})`;
            ctx.fillStyle = `rgb(${col})`;
            ctx.lineWidth = 1.2;
            ctx.beginPath();
            ctx.moveTo(-18, 0);
            ctx.lineTo(0, 0);
            ctx.moveTo(-15, 0);
            ctx.lineTo(-19, -2.5);
            ctx.moveTo(-15, 0);
            ctx.lineTo(-19, 2.5);
            ctx.stroke();
            ctx.beginPath();
            ctx.moveTo(3.5, 0);
            ctx.lineTo(-2, -2);
            ctx.lineTo(-2, 2);
            ctx.closePath();
            ctx.fill();
            ctx.restore();
          } else if (!ar.hit) {
            ar.hit = true;
            ar.hitT = t;
            for (let i = 0; i < 14; i++) {
              const ang = Math.random() * Math.PI * 2;
              const sp = 20 + Math.random() * 45;
              emit({ x, y, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp, life: 1, size: 6, kind: ar.silver ? "silver" : "spark" });
            }
          } else glint(x, y, 1 - clamp01((t - (ar.hitT ?? t)) / 600), ar.silver ? "225,235,255" : "255,225,160");
        }
      }

      drawHermes(true);

      // Particles (time-based).
      for (let i = parts.length - 1; i >= 0; i--) {
        const q = parts[i];
        q.age += sec;
        if (q.age >= q.life) {
          parts.splice(i, 1);
          continue;
        }
        q.x += q.vx * sec;
        q.y += q.vy * sec;
        if (q.kind === "spray") q.vy += 160 * sec;
        else if (q.kind === "spark" || q.kind === "silver") {
          q.vx *= 1 - 1.2 * sec;
          q.vy = q.vy * (1 - 1.2 * sec) + 20 * sec;
        } else if (q.kind === "fire") q.vx += Math.sin(q.age * 6 + q.x * 0.05) * 30 * sec;
      }
      for (const q of parts) {
        if (q.kind !== "smoke") continue;
        const k = q.age / q.life;
        const sz = q.size * (1 + k * 1.5);
        ctx.globalAlpha = (1 - k) * 0.35;
        ctx.drawImage(sprite.smoke, q.x - sz / 2, q.y - sz / 2, sz, sz);
      }
      ctx.globalCompositeOperation = "lighter";
      for (const q of parts) {
        if (q.kind === "smoke") continue;
        const k = q.age / q.life;
        let sz = q.size;
        let img = sprite[q.kind];
        if (q.kind === "fire") {
          sz = q.size * (1 - k * 0.6);
          if (k < 0.2) img = sprite.core;
          ctx.globalAlpha = (1 - k) * 0.55;
        } else ctx.globalAlpha = (1 - k) * 0.85;
        ctx.drawImage(img, q.x - sz / 2, q.y - sz / 2, sz, sz);
      }
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = "source-over";
      if (parts.length > 1400) parts.splice(0, parts.length - 1400);
    };

    const frame = (t: number) => {
      raf = requestAnimationFrame(frame);
      if (document.hidden) {
        last = t;
        return;
      }
      const dt = Math.min(50, last ? t - last : 16);
      last = t;
      draw(t, dt);
    };
    resize();
    const ro = new ResizeObserver(() => {
      if (resize() && still) draw(performance.now(), 16);
    });
    ro.observe(box);
    if (still) draw(performance.now(), 16);
    else raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, [level]);

  const act = acts[idx % Math.max(1, acts.length)];
  const god = act ? GODS[act.god] : null;
  return (
    <div className="ol-stage">
      <canvas ref={ref} className="ol-canvas" aria-hidden="true" onClick={() => act?.open()} />
      {god && act ? (
        <button type="button" key={idx} className="ol-cap" style={{ "--ol-tint": god.tint } as CSSProperties} onClick={act.open} title={`Open: ${act.line}`}>
          <span className="ol-cap-icon" aria-hidden="true">{god.icon}</span>
          <span className="ol-cap-text">
            <b>{god.name}</b> <i>{god.verb}</i>
            <span className="ol-cap-line">{act.line} →</span>
          </span>
        </button>
      ) : null}
      <div className="ol-dots" aria-hidden="true">
        {acts.map((a, i) => (
          <span key={a.god} className={i === idx % acts.length ? "is-on" : ""} style={{ "--ol-tint": GODS[a.god].tint } as CSSProperties} />
        ))}
      </div>
    </div>
  );
}

/** The board re-renders every second for its clock; only re-render the scene when a caption's words change. */
export const OlympusScene = memo(Scene, (a, b) => a.level === b.level && a.acts.length === b.acts.length && a.acts.every((x, i) => x.god === b.acts[i].god && x.line === b.acts[i].line));
