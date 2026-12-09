"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import type { MotionLevel } from "./DashMotion";

/**
 * Today › Dashboard › Olympus: the centrepiece. A mountain above the clouds with a temple on top; every few
 * seconds the next god takes a turn (Zeus lightning, Poseidon's wave + trident, Hades' fire, Apollo & Artemis'
 * arrows, Hermes looping the peak). Each god is tied to one live number on the board and tapping opens it.
 * Drawn on one canvas; sky follows the time of day. Still = one quiet frame, captions keep rotating.
 */

export type GodId = "zeus" | "poseidon" | "hades" | "twins" | "hermes";
export type Act = { god: GodId; line: string; open: () => void };

const ACT_MS = 9000;
const GODS: Record<GodId, { name: string; icon: string; verb: string; tint: string }> = {
  zeus: { name: "Zeus", icon: "⚡", verb: "strikes", tint: "#9fc3ff" },
  poseidon: { name: "Poseidon", icon: "🔱", verb: "raises the sea", tint: "#4fd6e0" },
  hades: { name: "Hades", icon: "🔥", verb: "stokes the fire", tint: "#ff7a3d" },
  twins: { name: "Apollo & Artemis", icon: "🏹", verb: "take aim", tint: "#ffd36a" },
  hermes: { name: "Hermes", icon: "🪽", verb: "brings word", tint: "#b8f28a" },
};

type P = { x: number; y: number; vx: number; vy: number; life: number; max: number; r: number; kind: "fire" | "spray" | "spark" | "feather" };
type Bolt = { pts: [number, number][]; branch: [number, number][][]; t0: number };
type Arrow = { from: [number, number]; to: [number, number]; t0: number; dur: number; silver: boolean; hit: boolean };

/** Small seeded random so the mountain keeps its shape between frames and visits. */
function rng(seed: number) {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
}
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const ease = (t: number) => (t < 0 ? 0 : t > 1 ? 1 : 1 - Math.pow(1 - t, 3));
const win = (p: number, a: number, b: number) => (p <= a || p >= b ? 0 : Math.sin(((p - a) / (b - a)) * Math.PI));

const SKIES: Record<string, [string, string, string]> = {
  night: ["#070720", "#1d1650", "#3a2a78"],
  dawn: ["#2b2466", "#a25a9a", "#f3a07e"],
  day: ["#2a6fd0", "#5fa6ea", "#bfe4f7"],
  dusk: ["#1e1442", "#7a3b78", "#f08a4b"],
};
const phaseOf = (h: number) => (h < 5 || h >= 21 ? "night" : h < 8 ? "dawn" : h < 17 ? "day" : "dusk");

export function OlympusScene({ acts, level }: { acts: Act[]; level: MotionLevel }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [idx, setIdx] = useState(0);
  const actsRef = useRef(acts);
  useEffect(() => {
    actsRef.current = acts;
  }, [acts]);
  const idxRef = useRef(0);
  const startRef = useRef(0);

  // Caption rotation (also runs in Still).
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
    const fps = level === "calm" ? 24 : 30;
    let W = 0;
    let H = 0;
    let dpr = 1;
    let raf = 0;
    let last = 0;
    const parts: P[] = [];
    let bolts: Bolt[] = [];
    let arrows: Arrow[] = [];
    let fired = new Set<string>();
    let lastAct = -1;
    let stars: [number, number, number][] = [];
    let ridge: [number, number][] = [];
    let backL: [number, number][] = [];
    let backR: [number, number][] = [];

    const build = () => {
      const r = rng(7);
      stars = Array.from({ length: 70 }, () => [r() * W, r() * H * 0.6, r()]);
      const peakX = W / 2;
      const peakY = H * 0.14;
      const baseY = H * 0.84;
      const L = W * 0.14;
      const R = W * 0.86;
      // Ridge from left base up to the peak and down to the right base, with jagged shoulders.
      ridge = [];
      const n = 14;
      for (let i = 0; i <= n; i++) {
        const t = i / n;
        const x = lerp(L, peakX, t);
        const y = lerp(baseY, peakY, Math.pow(t, 0.8)) + (i && i < n ? (r() - 0.5) * H * 0.06 : 0);
        ridge.push([x, y]);
      }
      for (let i = 1; i <= n; i++) {
        const t = i / n;
        const x = lerp(peakX, R, t);
        const y = lerp(peakY, baseY, Math.pow(t, 1.25)) + (i < n ? (r() - 0.5) * H * 0.06 : 0);
        ridge.push([x, y]);
      }
      const hill = (cx: number, top: number, half: number) => {
        const pts: [number, number][] = [[cx - half, baseY]];
        for (let i = 1; i < 8; i++) {
          const t = i / 8;
          const x = cx - half + t * half * 2;
          const y = top + Math.abs(t - 0.5) * 2 * (baseY - top) + (r() - 0.5) * H * 0.04;
          pts.push([x, y]);
        }
        pts.push([cx + half, baseY]);
        return pts;
      };
      backL = hill(W * 0.27, H * 0.34, W * 0.2);
      backR = hill(W * 0.74, H * 0.3, W * 0.21);
    };
    const resize = () => {
      W = box.clientWidth;
      H = box.clientHeight;
      dpr = Math.min(1.5, window.devicePixelRatio || 1);
      cvs.width = Math.max(1, Math.round(W * dpr));
      cvs.height = Math.max(1, Math.round(H * dpr));
      build();
    };

    const peak = () => [W / 2, H * 0.14] as [number, number];
    const sunAt = () => [W * 0.12, H * 0.2] as [number, number];
    const moonAt = () => [W * 0.88, H * 0.18] as [number, number];
    const seaY = () => H * 0.84;
    const cleftAt = () => [W * 0.66, H * 0.8] as [number, number];

    const poly = (pts: [number, number][], close = true) => {
      ctx.beginPath();
      pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      if (close) ctx.closePath();
    };

    const makeBolt = (x0: number, y0: number, x1: number, y1: number): [number, number][] => {
      let pts: [number, number][] = [[x0, y0], [x1, y1]];
      let off = Math.hypot(x1 - x0, y1 - y0) * 0.22;
      for (let g = 0; g < 5; g++) {
        const next: [number, number][] = [pts[0]];
        for (let i = 1; i < pts.length; i++) {
          const [ax, ay] = pts[i - 1];
          const [bx, by] = pts[i];
          next.push([(ax + bx) / 2 + (Math.random() - 0.5) * off, (ay + by) / 2 + (Math.random() - 0.5) * off * 0.4], pts[i]);
        }
        pts = next;
        off /= 2;
      }
      return pts;
    };

    const draw = (t: number, dt: number) => {
      const act = actsRef.current[idxRef.current]?.god || "zeus";
      const p = still ? 0 : Math.min(1, (t - startRef.current) / ACT_MS);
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
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      // Thunder shake.
      let shake = 0;
      if (act === "zeus") bolts.forEach((b) => (shake = Math.max(shake, 1 - (t - b.t0) / 350)));
      if (shake > 0) ctx.translate((Math.random() - 0.5) * 6 * shake, (Math.random() - 0.5) * 4 * shake);

      // Sky.
      const phase = phaseOf(new Date().getHours());
      const sky = SKIES[phase];
      const g = ctx.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, sky[0]);
      g.addColorStop(0.6, sky[1]);
      g.addColorStop(1, sky[2]);
      ctx.fillStyle = g;
      ctx.fillRect(-10, -10, W + 20, H + 20);
      const storm = act === "zeus" ? win(p, 0.02, 0.95) : 0;
      if (storm) {
        ctx.fillStyle = `rgba(10,12,30,${storm * 0.45})`;
        ctx.fillRect(-10, -10, W + 20, H + 20);
      }
      if (phase !== "day") {
        for (const [x, y, k] of stars) {
          ctx.globalAlpha = (phase === "night" ? 0.9 : 0.4) * (0.4 + 0.6 * Math.abs(Math.sin(t * 0.001 + k * 20)));
          ctx.fillStyle = "#fff";
          ctx.fillRect(x, y, 1.4 + k, 1.4 + k);
        }
        ctx.globalAlpha = 1;
      }

      // Sun (Apollo) and moon (Artemis) – brighter on their turn.
      const twins = act === "twins" ? win(p, 0, 1) : 0;
      const [sx, sy] = sunAt();
      const sg = ctx.createRadialGradient(sx, sy, 0, sx, sy, H * (0.22 + twins * 0.12));
      sg.addColorStop(0, `rgba(255,236,170,${0.85 + twins * 0.15})`);
      sg.addColorStop(0.25, `rgba(255,200,90,${0.45 + twins * 0.3})`);
      sg.addColorStop(1, "rgba(255,170,60,0)");
      ctx.fillStyle = sg;
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = "#fff4c8";
      ctx.beginPath();
      ctx.arc(sx, sy, H * 0.045, 0, Math.PI * 2);
      ctx.fill();
      if (twins) {
        ctx.save();
        ctx.translate(sx, sy);
        ctx.rotate(t * 0.0004);
        ctx.strokeStyle = `rgba(255,220,120,${twins * 0.6})`;
        ctx.lineWidth = 2;
        for (let i = 0; i < 12; i++) {
          ctx.rotate(Math.PI / 6);
          ctx.beginPath();
          ctx.moveTo(H * 0.06, 0);
          ctx.lineTo(H * (0.1 + 0.03 * Math.sin(t * 0.004 + i)), 0);
          ctx.stroke();
        }
        ctx.restore();
      }
      const [mx, my] = moonAt();
      const mg = ctx.createRadialGradient(mx, my, 0, mx, my, H * (0.15 + twins * 0.08));
      mg.addColorStop(0, `rgba(220,230,255,${0.5 + twins * 0.4})`);
      mg.addColorStop(1, "rgba(200,210,255,0)");
      ctx.fillStyle = mg;
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = "#eef2ff";
      ctx.beginPath();
      ctx.arc(mx, my, H * 0.038, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = sky[0];
      ctx.beginPath();
      ctx.arc(mx + H * 0.018, my - H * 0.01, H * 0.034, 0, Math.PI * 2);
      ctx.fill();

      // Back hills.
      const hg = ctx.createLinearGradient(0, H * 0.3, 0, H * 0.85);
      hg.addColorStop(0, "#4b3f7a");
      hg.addColorStop(1, "#211a3d");
      ctx.fillStyle = hg;
      poly(backL);
      ctx.fill();
      poly(backR);
      ctx.fill();

      // Hermes behind the mountain (back half of his loop).
      const hermes = act === "hermes" ? win(p, 0.04, 0.96) : 0;
      const hermesAt = (k: number): [number, number, number] => {
        const a = k * Math.PI * 2 * 2.2 - Math.PI / 2;
        return [W / 2 + Math.cos(a) * W * 0.3, H * 0.42 + Math.sin(a) * H * 0.2 - k * H * 0.12, Math.sin(a)];
      };
      const drawHermes = (front: boolean) => {
        if (!hermes) return;
        const k = (p - 0.04) / 0.92;
        for (let i = 26; i >= 0; i--) {
          const kk = k - i * 0.006;
          if (kk < 0) continue;
          const [x, y, z] = hermesAt(kk);
          if (z > 0 !== front) continue;
          ctx.globalAlpha = hermes * (1 - i / 27) * (front ? 1 : 0.4);
          ctx.fillStyle = i ? "#d8ffb0" : "#ffffff";
          ctx.beginPath();
          ctx.arc(x, y, i ? 3.2 - i * 0.09 : 5, 0, Math.PI * 2);
          ctx.fill();
          if (!i) {
            const flap = Math.sin(t * 0.03) * 0.6;
            ctx.fillStyle = "#f4ffe6";
            for (const s of [-1, 1]) {
              ctx.beginPath();
              ctx.moveTo(x, y);
              ctx.lineTo(x - 4, y - 12 - flap * 5 * s);
              ctx.lineTo(x + 9 * s, y - 6 - flap * 4);
              ctx.closePath();
              ctx.fill();
            }
          }
        }
        ctx.globalAlpha = 1;
        if (front && Math.random() < 0.5) {
          const [x, y, z] = hermesAt(k);
          if (z > 0) parts.push({ x, y, vx: (Math.random() - 0.5) * 0.6, vy: 0.3 + Math.random() * 0.4, life: 0, max: 1400, r: 2, kind: "feather" });
        }
      };
      drawHermes(false);

      // Mountain: lit left face, shaded right face, snow cap.
      const [px, py] = peak();
      const base = seaY();
      const mgL = ctx.createLinearGradient(W * 0.14, 0, px, 0);
      mgL.addColorStop(0, "#5c4f8f");
      mgL.addColorStop(1, "#8c7fc0");
      ctx.fillStyle = mgL;
      poly([...ridge.filter(([x]) => x <= px), [px, base]]);
      ctx.fill();
      const mgR = ctx.createLinearGradient(px, 0, W * 0.86, 0);
      mgR.addColorStop(0, "#463a78");
      mgR.addColorStop(1, "#2c2350");
      ctx.fillStyle = mgR;
      poly([[px, base], ...ridge.filter(([x]) => x >= px)]);
      ctx.fill();
      const fire = act === "hades" ? win(p, 0.05, 0.98) : 0;
      if (fire) {
        const fg = ctx.createRadialGradient(...cleftAt(), 0, ...cleftAt(), H * 0.6);
        fg.addColorStop(0, `rgba(255,110,40,${fire * 0.55})`);
        fg.addColorStop(1, "rgba(255,60,20,0)");
        ctx.fillStyle = fg;
        poly(ridge.concat([[W * 0.86, base], [W * 0.14, base]]));
        ctx.fill();
      }
      ctx.fillStyle = "#f4f2ff";
      poly([[px, py], ...ridge.filter(([x, y]) => x > px && y < py + H * 0.14).slice(0, 3), [px + W * 0.02, py + H * 0.1], [px - W * 0.015, py + H * 0.12], ...ridge.filter(([x, y]) => x < px && y < py + H * 0.14).reverse().slice(0, 3).reverse()]);
      ctx.fill();

      // Temple on the summit.
      const tw = Math.max(26, W * 0.05);
      const tx = px - tw / 2;
      const ty = py - tw * 0.55;
      const glow = 0.5 + 0.5 * Math.sin(t * 0.002);
      const tg = ctx.createRadialGradient(px, ty, 0, px, ty, tw * 1.6);
      tg.addColorStop(0, `rgba(255,220,130,${0.35 + glow * 0.25})`);
      tg.addColorStop(1, "rgba(255,220,130,0)");
      ctx.fillStyle = tg;
      ctx.fillRect(px - tw * 2, ty - tw * 1.6, tw * 4, tw * 3.2);
      ctx.fillStyle = "#fff6dc";
      ctx.beginPath();
      ctx.moveTo(tx - 3, ty + tw * 0.12);
      ctx.lineTo(px, ty - tw * 0.18);
      ctx.lineTo(tx + tw + 3, ty + tw * 0.12);
      ctx.closePath();
      ctx.fill();
      for (let i = 0; i < 5; i++) ctx.fillRect(tx + 2 + i * ((tw - 6) / 4), ty + tw * 0.14, 2.2, tw * 0.36);
      ctx.fillRect(tx - 2, ty + tw * 0.5, tw + 4, 3);

      // Cloud band round the middle (Olympus sits above the clouds).
      for (let i = 0; i < 9; i++) {
        const cx = ((i * W) / 6 + t * 0.012 * (i % 2 ? 1 : 0.7)) % (W * 1.5) - W * 0.25;
        const cy = H * (0.5 + (i % 3) * 0.05);
        ctx.fillStyle = `rgba(255,255,255,${phase === "night" ? 0.16 : 0.32})`;
        for (let k = 0; k < 4; k++) {
          ctx.beginPath();
          ctx.ellipse(cx + k * W * 0.03, cy - Math.sin(k) * H * 0.02, W * 0.05, H * 0.035, 0, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Storm clouds over the peak (Zeus).
      if (storm) {
        for (let k = 0; k < 7; k++) {
          ctx.fillStyle = `rgba(40,44,70,${storm * 0.85})`;
          ctx.beginPath();
          ctx.ellipse(px + (k - 3) * W * 0.06 + Math.sin(t * 0.0006 + k) * 8, H * 0.05 + (k % 2) * H * 0.03, W * 0.08, H * 0.06, 0, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Sea at the foot + Poseidon's wave and trident.
      const sea = act === "poseidon" ? win(p, 0.02, 0.98) : 0;
      const sTop = base - sea * H * 0.05;
      const wg = ctx.createLinearGradient(0, sTop, 0, H);
      wg.addColorStop(0, "#2aa6c9");
      wg.addColorStop(1, "#0b3a63");
      ctx.fillStyle = wg;
      ctx.beginPath();
      ctx.moveTo(0, H);
      for (let x = 0; x <= W; x += 8) ctx.lineTo(x, sTop + Math.sin(x * 0.03 + t * 0.002) * 3 + Math.sin(x * 0.011 - t * 0.0013) * 4);
      ctx.lineTo(W, H);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = "rgba(255,255,255,.35)";
      ctx.lineWidth = 1.2;
      for (let row = 0; row < 3; row++) {
        ctx.beginPath();
        for (let x = 0; x <= W; x += 10) {
          const y = sTop + 8 + row * 9 + Math.sin(x * 0.05 + t * 0.003 + row) * 2;
          if (x) ctx.lineTo(x, y);
          else ctx.moveTo(x, y);
        }
        ctx.stroke();
      }
      if (sea) {
        const crest = ease((p - 0.08) / 0.45);
        if (p > 0.08 && p < 0.62) {
          const cx = lerp(-W * 0.1, W * 0.38, crest);
          const hgt = H * 0.32 * Math.sin(crest * Math.PI * 0.9 + 0.2);
          const wave = ctx.createLinearGradient(0, sTop - hgt, 0, sTop);
          wave.addColorStop(0, "#c8fbff");
          wave.addColorStop(0.3, "#3cc4dc");
          wave.addColorStop(1, "#1677a4");
          ctx.fillStyle = wave;
          ctx.beginPath();
          ctx.moveTo(cx - W * 0.3, sTop + 4);
          ctx.quadraticCurveTo(cx - W * 0.08, sTop - hgt * 0.3, cx, sTop - hgt);
          ctx.quadraticCurveTo(cx + W * 0.05, sTop - hgt * 1.05, cx + W * 0.06, sTop - hgt * 0.7);
          ctx.quadraticCurveTo(cx + W * 0.03, sTop - hgt * 0.55, cx + W * 0.04, sTop + 4);
          ctx.closePath();
          ctx.fill();
          for (let i = 0; i < 4; i++) parts.push({ x: cx + W * 0.04 + Math.random() * 10, y: sTop - hgt * (0.6 + Math.random() * 0.4), vx: 1 + Math.random() * 2.5, vy: -1.5 - Math.random() * 2, life: 0, max: 900, r: 1.5 + Math.random() * 2, kind: "spray" });
        }
        const tri = win(p, 0.5, 0.97);
        if (tri) {
          const x = W * 0.3;
          const rise = ease((p - 0.5) / 0.2);
          const y0 = sTop + 6 - rise * H * 0.42;
          ctx.save();
          ctx.shadowColor = "#7ff6ff";
          ctx.shadowBlur = 18 * tri;
          ctx.strokeStyle = `rgba(255,230,150,${tri})`;
          ctx.lineWidth = 4;
          ctx.lineCap = "round";
          ctx.beginPath();
          ctx.moveTo(x, sTop + 6);
          ctx.lineTo(x, y0);
          ctx.moveTo(x - 16, y0 + 8);
          ctx.quadraticCurveTo(x - 16, y0 + 18, x, y0 + 18);
          ctx.quadraticCurveTo(x + 16, y0 + 18, x + 16, y0 + 8);
          ctx.moveTo(x - 16, y0 + 8);
          ctx.lineTo(x - 16, y0 - 12);
          ctx.moveTo(x + 16, y0 + 8);
          ctx.lineTo(x + 16, y0 - 12);
          ctx.moveTo(x, y0);
          ctx.lineTo(x, y0 - 18);
          ctx.stroke();
          ctx.restore();
        }
      }

      // Hades: the cleft opens and fire pours up.
      const [fx, fy] = cleftAt();
      ctx.fillStyle = `rgba(255,${fire ? 120 : 70},40,${0.35 + fire * 0.6})`;
      ctx.beginPath();
      ctx.ellipse(fx, fy, W * (0.025 + fire * 0.02), 3 + fire * 4, -0.1, 0, Math.PI * 2);
      ctx.fill();
      if (fire > 0.05) {
        const n = Math.round(fire * 22);
        for (let i = 0; i < n; i++) parts.push({ x: fx + (Math.random() - 0.5) * W * 0.06 * fire, y: fy, vx: (Math.random() - 0.5) * 1.6, vy: -(3 + Math.random() * 5) * (0.5 + fire * 0.8), life: 0, max: 800 + Math.random() * 800, r: 5 + Math.random() * 9 * fire, kind: "fire" });
        // Glowing column and a red cast over the lower sky.
        const col = ctx.createLinearGradient(0, fy - H * 0.7, 0, fy);
        col.addColorStop(0, "rgba(255,80,30,0)");
        col.addColorStop(1, `rgba(255,120,40,${fire * 0.45})`);
        ctx.fillStyle = col;
        ctx.fillRect(fx - W * 0.06, fy - H * 0.7, W * 0.12, H * 0.7);
        ctx.fillStyle = `rgba(160,30,10,${fire * 0.18})`;
        ctx.fillRect(-10, H * 0.35, W + 20, H);
      }

      // Zeus: bolts.
      if (act === "zeus") {
        // Lightning flickers inside the clouds between strikes.
        if (storm > 0.3 && Math.random() < 0.08) {
          ctx.fillStyle = `rgba(200,220,255,${0.08 + Math.random() * 0.12})`;
          ctx.fillRect(-10, -10, W + 20, H * 0.25);
        }
        [0.18, 0.3, 0.38, 0.5, 0.62, 0.74, 0.82].forEach((at, i) => {
          if (once(`b${i}`, at)) {
            const x0 = px + (Math.random() - 0.5) * W * 0.25;
            const target: [number, number] = i === 6 ? [px, py] : [W * (0.15 + Math.random() * 0.7), lerp(H * 0.45, base, Math.random())];
            const pts = makeBolt(x0, H * 0.06, target[0], target[1]);
            const branch = [1, 2].map(() => {
              const s = pts[Math.floor(pts.length * (0.3 + Math.random() * 0.4))];
              return makeBolt(s[0], s[1], s[0] + (Math.random() - 0.5) * W * 0.2, s[1] + H * 0.15);
            });
            bolts.push({ pts, branch, t0: t });
            for (let k = 0; k < 16; k++) parts.push({ x: target[0], y: target[1], vx: (Math.random() - 0.5) * 5, vy: -Math.random() * 4, life: 0, max: 600, r: 1.5, kind: "spark" });
          }
        });
        bolts = bolts.filter((b) => t - b.t0 < 600);
        for (const b of bolts) {
          const a = 1 - (t - b.t0) / 600;
          ctx.save();
          ctx.shadowColor = "#bcd6ff";
          ctx.shadowBlur = 22;
          ctx.strokeStyle = `rgba(255,255,255,${a})`;
          ctx.lineWidth = 4;
          poly(b.pts, false);
          ctx.stroke();
          ctx.lineWidth = 1.2;
          b.branch.forEach((br) => {
            poly(br, false);
            ctx.stroke();
          });
          ctx.restore();
          if (t - b.t0 < 120) {
            ctx.fillStyle = `rgba(220,235,255,${0.35 * (1 - (t - b.t0) / 120)})`;
            ctx.fillRect(-10, -10, W + 20, H + 20);
          }
        }
      }

      // Apollo (gold, from the sun) and Artemis (silver, from the moon) loose arrows at the summit.
      if (act === "twins") {
        [0.12, 0.26, 0.4, 0.54, 0.68].forEach((at, i) => {
          if (once(`a${i}`, at)) {
            const silver = i % 2 === 1;
            const from = silver ? moonAt() : sunAt();
            const to: [number, number] = [px + (Math.random() - 0.5) * W * 0.12, py - H * 0.02 + Math.random() * H * 0.2];
            arrows.push({ from, to, t0: t, dur: 1100, silver, hit: false });
          }
        });
        for (const a of arrows) {
          const k = Math.min(1, (t - a.t0) / a.dur);
          const at = (q: number): [number, number] => [lerp(a.from[0], a.to[0], q), lerp(a.from[1], a.to[1], q) - Math.sin(q * Math.PI) * H * 0.22];
          const [x, y] = at(k);
          const [bx, by] = at(Math.max(0, k - 0.04));
          const col = a.silver ? "220,232,255" : "255,214,110";
          for (let i = 1; i <= 14; i++) {
            const [qx, qy] = at(Math.max(0, k - i * 0.02));
            ctx.fillStyle = `rgba(${col},${(1 - i / 15) * 0.5})`;
            ctx.beginPath();
            ctx.arc(qx, qy, 2.2 - i * 0.12, 0, Math.PI * 2);
            ctx.fill();
          }
          if (k < 1) {
            const ang = Math.atan2(y - by, x - bx);
            ctx.save();
            ctx.translate(x, y);
            ctx.rotate(ang);
            ctx.strokeStyle = `rgb(${col})`;
            ctx.fillStyle = `rgb(${col})`;
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(-22, 0);
            ctx.lineTo(0, 0);
            ctx.stroke();
            ctx.beginPath();
            ctx.moveTo(4, 0);
            ctx.lineTo(-4, -4);
            ctx.lineTo(-4, 4);
            ctx.closePath();
            ctx.fill();
            ctx.beginPath();
            ctx.moveTo(-22, 0);
            ctx.lineTo(-27, -4);
            ctx.moveTo(-22, 0);
            ctx.lineTo(-27, 4);
            ctx.stroke();
            ctx.restore();
          } else if (!a.hit) {
            a.hit = true;
            for (let i = 0; i < 22; i++) {
              const ang = Math.random() * Math.PI * 2;
              const sp = 1 + Math.random() * 3;
              parts.push({ x, y, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp, life: 0, max: 800, r: 1.8, kind: a.silver ? "feather" : "spark" });
            }
          }
        }
      }

      drawHermes(true);

      // Particles.
      ctx.globalCompositeOperation = "lighter";
      for (let i = parts.length - 1; i >= 0; i--) {
        const q = parts[i];
        q.life += dt;
        if (q.life > q.max) {
          parts.splice(i, 1);
          continue;
        }
        const step = dt / 33;
        q.x += q.vx * step;
        q.y += q.vy * step;
        if (q.kind === "spray") q.vy += 0.18 * step;
        if (q.kind === "fire") q.vx += Math.sin(q.life * 0.01 + q.x) * 0.05;
        const k = q.life / q.max;
        let c = "255,255,255";
        let r = q.r;
        if (q.kind === "fire") {
          c = k < 0.25 ? "255,230,140" : k < 0.55 ? "255,140,50" : k < 0.8 ? "220,60,30" : "90,60,70";
          r = q.r * (1 - k * 0.5);
        } else if (q.kind === "spray") c = "210,250,255";
        else if (q.kind === "spark") c = "255,240,180";
        else c = "225,255,200";
        ctx.fillStyle = `rgba(${c},${(1 - k) * 0.9})`;
        ctx.beginPath();
        ctx.arc(q.x, q.y, Math.max(0.5, r), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalCompositeOperation = "source-over";
      if (parts.length > 900) parts.splice(0, parts.length - 900);
    };

    const frame = (t: number) => {
      raf = requestAnimationFrame(frame);
      if (document.hidden) return;
      const dt = Math.min(100, t - last || 33);
      if (dt < 1000 / fps - 2) return;
      last = t;
      draw(t, dt);
    };
    resize();
    const ro = new ResizeObserver(() => {
      resize();
      if (still) draw(performance.now(), 33);
    });
    ro.observe(box);
    if (still) draw(performance.now(), 33);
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
