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
type Arrow = { from: [number, number]; to: [number, number]; t0: number; dur: number; silver: boolean; hit: boolean };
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
    let twinkle: { x: number; y: number; r: number; f: number; o: number }[] = [];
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
        twinkle = Array.from({ length: 34 }, () => ({ x: r() * W, y: Math.pow(r(), 1.4) * horizon() * 0.85, r: 0.9 + r() * 1.1, f: 0.4 + r() * 0.9, o: r() * 6 }));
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
      ridge = [];
      const n = 26;
      for (let i = 0; i <= n; i++) {
        const t = i / n;
        ridge.push([lerp(L, px, t), lerp(horizon(), py, Math.pow(t, 0.75)) + (i && i < n ? (r() - 0.5) * H * 0.035 + Math.sin(t * 9) * H * 0.012 : 0)]);
      }
      for (let i = 1; i <= n; i++) {
        const t = i / n;
        ridge.push([lerp(px, R, t), lerp(py, horizon(), Math.pow(t, 1.3)) + (i < n ? (r() - 0.5) * H * 0.035 + Math.sin(t * 7) * H * 0.012 : 0)]);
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
      const ty = py - th + 3;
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
        ctx.drawImage(sprite.silver, s.x - s.r * 3, s.y - s.r * 3, s.r * 6, s.r * 6);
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

      // Hermes circles the peak once; the back half of the loop passes behind it.
      const hermes = act === "hermes" ? bell(p, 0.03, 0.97) : 0;
      const hermesAt = (k: number): [number, number, number] => {
        const a = k * Math.PI * 2 - Math.PI / 2;
        return [px + Math.cos(a) * W * 0.27, H * 0.36 + Math.sin(a) * H * 0.12, Math.sin(a)];
      };
      const drawHermes = (front: boolean) => {
        if (!hermes) return;
        const k = smooth((p - 0.06) / 0.88);
        const trail = 40;
        for (let i = trail; i >= 0; i--) {
          const kk = k - i * 0.0035;
          if (kk < 0) continue;
          const [x, y, z] = hermesAt(kk);
          if (z > 0 !== front) continue;
          const sz = i ? 14 * (1 - i / trail) : 26;
          ctx.globalAlpha = hermes * (i ? (1 - i / trail) * 0.7 : 1) * (front ? 1 : 0.45);
          ctx.drawImage(sprite.hermes, x - sz / 2, y - sz / 2, sz, sz);
        }
        ctx.globalAlpha = 1;
        const [x, y, z] = hermesAt(k);
        if (z > 0 === front) {
          const flap = Math.sin(t * 0.012) * 0.5;
          ctx.fillStyle = `rgba(245,255,235,${hermes * (front ? 0.95 : 0.4)})`;
          for (const s of [-1, 1]) {
            ctx.beginPath();
            ctx.moveTo(x, y);
            ctx.quadraticCurveTo(x + 6 * s, y - 10 - flap * 6, x + 13 * s, y - 7 - flap * 5);
            ctx.quadraticCurveTo(x + 7 * s, y - 3, x, y);
            ctx.fill();
          }
          if (front && Math.random() < sec * 30) emit({ x, y, vx: (Math.random() - 0.5) * 10, vy: 8 + Math.random() * 10, life: 1.6, size: 6, kind: "spark" });
        }
      };
      drawHermes(false);

      if (landL) ctx.drawImage(landL, 0, 0, W, H);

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
        const spread = W * 0.035 * hades;
        for (let i = 0; i < n; i++) {
          emit({ x: fx + (Math.random() - 0.5) * spread, y: fy, vx: (Math.random() - 0.5) * 14, vy: -(45 + Math.random() * 55) * (0.6 + hades * 0.6), life: 1.4 + Math.random() * 0.9, size: 18 + Math.random() * 26 * hades, kind: "fire" });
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

      // Zeus: storm clouds gather over the peak; three strikes that flicker like real lightning.
      if (zeus) {
        storm.forEach((img, i) => {
          ctx.globalAlpha = zeus * 0.95;
          ctx.drawImage(img, px - img.width / 2 + (i - 1) * W * 0.17 + Math.sin(t * 0.00015 + i * 2) * W * 0.02, -img.height * 0.42 - (i % 2) * H * 0.02);
        });
        ctx.globalAlpha = 1;
        [0.3, 0.52, 0.74].forEach((at, i) => {
          if (once(`b${i}`, at)) {
            const x0 = px + (Math.random() - 0.5) * W * 0.25;
            const to: [number, number] = i === 2 ? [px, py] : [W * (0.2 + Math.random() * 0.6), lerp(H * 0.5, hz, Math.random())];
            const pts = makeBolt(x0, H * 0.08, to[0], to[1]);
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
        // One long swell rolls in from the left and breaks against the foot of the mountain.
        const k = smooth((p - 0.08) / 0.5);
        if (p > 0.08 && p < 0.66) {
          const cx = lerp(-W * 0.15, W * 0.36, k);
          const hgt = H * 0.26 * Math.sin(Math.min(1, k * 1.1) * Math.PI * 0.85 + 0.15);
          const wave = ctx.createLinearGradient(0, sTop - hgt, 0, sTop);
          wave.addColorStop(0, "rgba(210,250,255,.95)");
          wave.addColorStop(0.25, "rgba(70,200,225,.95)");
          wave.addColorStop(1, "rgba(22,110,160,1)");
          ctx.fillStyle = wave;
          ctx.beginPath();
          ctx.moveTo(cx - W * 0.34, sTop + 3);
          ctx.bezierCurveTo(cx - W * 0.16, sTop, cx - W * 0.06, sTop - hgt * 0.9, cx, sTop - hgt);
          ctx.bezierCurveTo(cx + W * 0.04, sTop - hgt * 1.04, cx + W * 0.07, sTop - hgt * 0.8, cx + W * 0.055, sTop - hgt * 0.55);
          ctx.bezierCurveTo(cx + W * 0.04, sTop - hgt * 0.4, cx + W * 0.06, sTop - hgt * 0.1, cx + W * 0.08, sTop + 3);
          ctx.closePath();
          ctx.fill();
          const n = Math.floor(60 * sec + Math.random());
          for (let i = 0; i < n; i++) emit({ x: cx + W * 0.05 + Math.random() * 8, y: sTop - hgt * (0.55 + Math.random() * 0.45), vx: 30 + Math.random() * 60, vy: -40 - Math.random() * 50, life: 1.1, size: 10 + Math.random() * 10, kind: "spray" });
        }
        if (once("crash", 0.58)) for (let i = 0; i < 70; i++) emit({ x: W * 0.38 + Math.random() * 30, y: sTop - Math.random() * 20, vx: (Math.random() - 0.3) * 120, vy: -60 - Math.random() * 140, life: 1.6, size: 10 + Math.random() * 14, kind: "spray" });
        const tri = bell(p, 0.55, 0.98);
        if (tri) {
          const x = W * 0.3;
          const y0 = sTop + 8 - smooth((p - 0.55) / 0.22) * H * 0.4;
          ctx.lineCap = "round";
          const stroke = (w: number, col: string) => {
            ctx.strokeStyle = col;
            ctx.lineWidth = w;
            ctx.beginPath();
            ctx.moveTo(x, sTop + 8);
            ctx.lineTo(x, y0);
            ctx.moveTo(x - 15, y0 - 12);
            ctx.lineTo(x - 15, y0 + 6);
            ctx.quadraticCurveTo(x - 15, y0 + 16, x, y0 + 16);
            ctx.quadraticCurveTo(x + 15, y0 + 16, x + 15, y0 + 6);
            ctx.lineTo(x + 15, y0 - 12);
            ctx.moveTo(x, y0 + 16);
            ctx.lineTo(x, y0 - 20);
            ctx.stroke();
          };
          stroke(10, `rgba(120,240,255,${tri * 0.22})`);
          stroke(3.2, `rgba(255,232,160,${tri})`);
        }
      }

      // Apollo (gold, from the sun) and Artemis (silver, from the moon) loose arrows at the summit.
      if (act === "twins") {
        [0.12, 0.3, 0.48, 0.66].forEach((at, i) => {
          if (once(`a${i}`, at)) {
            const silver = i % 2 === 1;
            const from: [number, number] = silver ? moon || [W * 0.96, H * 0.22] : sun || [W * 0.04, H * 0.3];
            arrows.push({ from, to: [px + (Math.random() - 0.5) * W * 0.1, py + H * (0.02 + Math.random() * 0.12)], t0: t, dur: 2600, silver, hit: false });
          }
        });
        for (const a of arrows) {
          const k = smooth((t - a.t0) / a.dur);
          const at = (q: number): [number, number] => [lerp(a.from[0], a.to[0], q), lerp(a.from[1], a.to[1], q) - Math.sin(q * Math.PI) * H * 0.2];
          const [x, y] = at(k);
          const spr = a.silver ? sprite.silver : sprite.spark;
          for (let i = 1; i <= 24; i++) {
            const q = k - i * 0.008;
            if (q <= 0) break;
            const [qx, qy] = at(q);
            const sz = 10 * (1 - i / 25);
            ctx.globalAlpha = (1 - i / 25) * 0.55;
            ctx.drawImage(spr, qx - sz / 2, qy - sz / 2, sz, sz);
          }
          ctx.globalAlpha = 1;
          if (k < 1) {
            const [bx, by] = at(Math.max(0, k - 0.01));
            ctx.save();
            ctx.translate(x, y);
            ctx.rotate(Math.atan2(y - by, x - bx));
            const col = a.silver ? "#e6edff" : "#ffd88a";
            ctx.strokeStyle = col;
            ctx.fillStyle = col;
            ctx.lineWidth = 1.8;
            ctx.beginPath();
            ctx.moveTo(-24, 0);
            ctx.lineTo(0, 0);
            ctx.moveTo(-20, 0);
            ctx.lineTo(-26, -4);
            ctx.moveTo(-20, 0);
            ctx.lineTo(-26, 4);
            ctx.stroke();
            ctx.beginPath();
            ctx.moveTo(5, 0);
            ctx.lineTo(-3, -3.5);
            ctx.lineTo(-3, 3.5);
            ctx.closePath();
            ctx.fill();
            ctx.restore();
          } else if (!a.hit) {
            a.hit = true;
            for (let i = 0; i < 26; i++) {
              const ang = Math.random() * Math.PI * 2;
              const sp = 30 + Math.random() * 70;
              emit({ x, y, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp, life: 1.2, size: 8, kind: a.silver ? "silver" : "spark" });
            }
          }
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
