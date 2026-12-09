"use client";

import { useEffect, useRef, useState } from "react";
import { readSaved, writeSaved } from "../../lib/storage";
import "./dash-motion.css";

/**
 * Today › Dashboard ambient motion: a living backdrop for the always-on screen across the room.
 * Two canvases sit behind the boxes: a low-res aurora (slow colour ribbons, blurred by being scaled up)
 * and a particle field (drifting embers that link into constellations), plus a ripple that leaves the
 * clock every minute (a bigger triple ring on the hour) and shooting stars at night.
 * Colours follow the time of day; a theme can override them with --hb-fx-1 / --hb-fx-2 / --hb-fx-3 on #sk-board.
 * Lively / Calm / Off is saved per device. Pauses when the tab is hidden.
 */

export type MotionLevel = "lively" | "calm" | "off";
const KEY = "lifehub-dash-motion";
const LEVELS: MotionLevel[] = ["lively", "calm", "off"];
export const MOTION_LABEL: Record<MotionLevel, string> = { lively: "✨ Lively", calm: "🌙 Calm", off: "◻ Still" };

export function useDashMotion(): [MotionLevel, () => void] {
  const [level, setLevel] = useState<MotionLevel>(() => {
    const saved = readSaved<string>(KEY, "");
    if ((LEVELS as string[]).includes(saved)) return saved as MotionLevel;
    const reduce = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    return reduce ? "off" : "lively";
  });
  const cycle = () =>
    setLevel((l) => {
      const next = LEVELS[(LEVELS.indexOf(l) + 1) % LEVELS.length];
      writeSaved(KEY, next);
      return next;
    });
  return [level, cycle];
}

type RGB = [number, number, number];
const hex = (h: string): RGB | null => {
  const m = h.trim().match(/^#?([0-9a-f]{6})$/i);
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
/** Time-of-day palettes: night violet/teal, dawn rose/peach, day cyan/mint/gold, dusk amber/magenta. */
const PALETTES: Record<string, RGB[]> = {
  night: [[138, 99, 255], [64, 210, 220], [255, 110, 190]],
  dawn: [[255, 128, 170], [255, 178, 102], [160, 120, 255]],
  day: [[80, 200, 255], [110, 235, 170], [255, 205, 90]],
  dusk: [[255, 150, 70], [235, 90, 170], [140, 100, 255]],
};
const phaseOf = (h: number) => (h < 5 || h >= 21 ? "night" : h < 8 ? "dawn" : h < 17 ? "day" : "dusk");
const rgba = (c: RGB, a: number) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;

type Dot = { x: number; y: number; vx: number; vy: number; r: number; c: number; tw: number };
type Ring = { x: number; y: number; t0: number; big: boolean };
type Star = { x: number; y: number; vx: number; vy: number; t0: number };

export function DashMotion({ level }: { level: MotionLevel }) {
  const auroraRef = useRef<HTMLCanvasElement>(null);
  const dotsRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (level === "off") return;
    const aur = auroraRef.current;
    const cvs = dotsRef.current;
    const board = cvs?.parentElement;
    if (!aur || !cvs || !board) return;
    const actx = aur.getContext("2d");
    const ctx = cvs.getContext("2d");
    if (!actx || !ctx) return;

    const lively = level === "lively";
    const fps = lively ? 30 : 20;
    const speed = lively ? 1 : 0.45;
    let dpr = 1;
    let W = 0;
    let H = 0;
    let dots: Dot[] = [];
    const rings: Ring[] = [];
    let star: Star | null = null;
    let nextStar = performance.now() + 8000;
    let palette: RGB[] = PALETTES.night;
    let sprites: HTMLCanvasElement[] = [];
    let lastMinute = -1;
    let raf = 0;
    let last = 0;

    const makeSprite = (c: RGB) => {
      const s = document.createElement("canvas");
      s.width = s.height = 48;
      const g = s.getContext("2d")!;
      const grad = g.createRadialGradient(24, 24, 0, 24, 24, 24);
      grad.addColorStop(0, rgba([255, 255, 255], 1));
      grad.addColorStop(0.18, rgba(c, 0.95));
      grad.addColorStop(0.5, rgba(c, 0.25));
      grad.addColorStop(1, rgba(c, 0));
      g.fillStyle = grad;
      g.fillRect(0, 0, 48, 48);
      return s;
    };
    const readPalette = () => {
      const css = getComputedStyle(board);
      const base = PALETTES[phaseOf(new Date().getHours())];
      palette = base.map((c, i) => hex(css.getPropertyValue(`--hb-fx-${i + 1}`)) || c);
      sprites = palette.map(makeSprite);
    };
    const spawn = (anywhere: boolean): Dot => ({
      x: Math.random() * W,
      y: anywhere ? Math.random() * H : H + 10,
      vx: (Math.random() - 0.5) * 0.25,
      vy: -(0.12 + Math.random() * 0.35),
      r: 0.8 + Math.random() * 2.2,
      c: Math.floor(Math.random() * 3),
      tw: Math.random() * Math.PI * 2,
    });
    const resize = () => {
      W = board.clientWidth;
      H = board.clientHeight;
      // Sharp on normal screens, but keep the canvas under ~3M pixels on a very tall board.
      dpr = Math.max(0.5, Math.min(1.5, window.devicePixelRatio || 1, Math.sqrt(3e6 / Math.max(1, W * H))));
      cvs.width = Math.round(W * dpr);
      cvs.height = Math.round(H * dpr);
      aur.width = Math.max(1, Math.round(W / 6));
      aur.height = Math.max(1, Math.round(H / 6));
      const want = Math.round(Math.min(lively ? 110 : 45, (W * H) / (lively ? 14000 : 30000)));
      while (dots.length < want) dots.push(spawn(true));
      dots = dots.slice(0, want);
    };
    const clockAt = () => {
      const dial = board.querySelector(".hb-dial");
      const b = board.getBoundingClientRect();
      if (!dial) return { x: W * 0.18, y: H * 0.2 };
      const r = dial.getBoundingClientRect();
      return { x: r.left - b.left + r.width / 2, y: r.top - b.top + r.height / 2 };
    };

    const drawAurora = (t: number) => {
      const w = aur.width;
      const h = aur.height;
      actx.clearRect(0, 0, w, h);
      actx.globalCompositeOperation = "lighter";
      for (let i = 0; i < 3; i++) {
        const c = palette[i];
        const base = h * (0.22 + i * 0.27);
        const amp = h * 0.1;
        actx.beginPath();
        for (let x = 0; x <= w; x += 2) {
          const y = base + Math.sin(x / (w / (2.2 + i)) + t * 0.00018 * speed * (1 + i * 0.4) + i * 2) * amp + Math.sin(x / (w / 5.3) - t * 0.00011 * speed + i) * amp * 0.45;
          if (x === 0) actx.moveTo(x, y);
          else actx.lineTo(x, y);
        }
        actx.strokeStyle = rgba(c, lively ? 0.32 : 0.2);
        actx.lineWidth = Math.max(6, h * 0.16);
        actx.lineCap = "round";
        actx.stroke();
        actx.strokeStyle = rgba(c, lively ? 0.22 : 0.14);
        actx.lineWidth = Math.max(2, h * 0.05);
        actx.stroke();
      }
      actx.globalCompositeOperation = "source-over";
    };

    const drawDots = (t: number, dt: number) => {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);
      const step = (dt / 33) * speed;
      for (const d of dots) {
        d.x += (d.vx + Math.sin(t * 0.0004 + d.tw) * 0.08) * step;
        d.y += d.vy * step;
        if (d.y < -12 || d.x < -12 || d.x > W + 12) Object.assign(d, spawn(false));
      }
      if (lively) {
        const max = 120;
        ctx.lineWidth = 0.7;
        for (let i = 0; i < dots.length; i++) {
          const a = dots[i];
          for (let j = i + 1; j < dots.length; j++) {
            const b = dots[j];
            const dx = a.x - b.x;
            const dy = a.y - b.y;
            const d2 = dx * dx + dy * dy;
            if (d2 > max * max) continue;
            ctx.strokeStyle = rgba(palette[a.c], (1 - Math.sqrt(d2) / max) * 0.18);
            ctx.beginPath();
            ctx.moveTo(a.x, a.y);
            ctx.lineTo(b.x, b.y);
            ctx.stroke();
          }
        }
      }
      ctx.globalCompositeOperation = "lighter";
      for (const d of dots) {
        const glow = 0.55 + 0.45 * Math.sin(t * 0.002 + d.tw);
        const s = d.r * 7 * (0.8 + glow * 0.4);
        ctx.globalAlpha = 0.35 + glow * 0.55;
        ctx.drawImage(sprites[d.c], d.x - s / 2, d.y - s / 2, s, s);
      }
      ctx.globalAlpha = 1;

      // Minute ripple from the clock (triple on the hour).
      for (let i = rings.length - 1; i >= 0; i--) {
        const rg = rings[i];
        const life = (t - rg.t0) / (rg.big ? 4200 : 3000);
        if (life >= 1) {
          rings.splice(i, 1);
          continue;
        }
        const reach = Math.hypot(W, H) * (rg.big ? 0.75 : 0.5);
        const waves = rg.big ? 3 : 1;
        for (let k = 0; k < waves; k++) {
          const l = life - k * 0.12;
          if (l <= 0) continue;
          const ease = 1 - Math.pow(1 - l, 3);
          ctx.strokeStyle = rgba(palette[k % 3], (1 - l) * 0.55);
          ctx.lineWidth = 2 + (1 - l) * 6;
          ctx.beginPath();
          ctx.arc(rg.x, rg.y, 20 + ease * reach, 0, Math.PI * 2);
          ctx.stroke();
        }
      }

      // Shooting star at night (lively only).
      if (star) {
        const life = (t - star.t0) / 1100;
        if (life >= 1) star = null;
        else {
          const x = star.x + star.vx * life;
          const y = star.y + star.vy * life;
          const g = ctx.createLinearGradient(x, y, x - star.vx * 0.25, y - star.vy * 0.25);
          g.addColorStop(0, rgba([255, 255, 255], 0.95 * (1 - life)));
          g.addColorStop(1, rgba(palette[1], 0));
          ctx.strokeStyle = g;
          ctx.lineWidth = 2.2;
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.lineTo(x - star.vx * 0.25, y - star.vy * 0.25);
          ctx.stroke();
        }
      }
      ctx.globalCompositeOperation = "source-over";
    };

    const frame = (t: number) => {
      raf = requestAnimationFrame(frame);
      if (document.hidden) return;
      const dt = Math.min(100, t - last || 33);
      if (dt < 1000 / fps - 2) return;
      last = t;
      const now = new Date();
      const m = now.getMinutes();
      if (m !== lastMinute) {
        if (lastMinute !== -1) {
          const at = clockAt();
          rings.push({ ...at, t0: t, big: m === 0 });
          if (m % 10 === 0) readPalette();
        }
        lastMinute = m;
      }
      const h = now.getHours();
      if (lively && !star && t > nextStar && (h < 6 || h >= 19)) {
        star = { x: W * (0.3 + Math.random() * 0.7), y: H * Math.random() * 0.35, vx: -(W * 0.35), vy: H * 0.18, t0: t };
        nextStar = t + 18000 + Math.random() * 25000;
      }
      drawAurora(t);
      drawDots(t, dt);
    };

    readPalette();
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(board);
    // A first ripple on start so the motion is obvious straight away.
    const kick = window.setTimeout(() => rings.push({ ...clockAt(), t0: performance.now(), big: false }), 900);
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(kick);
      ro.disconnect();
    };
  }, [level]);

  if (level === "off") return null;
  return (
    <>
      <canvas ref={auroraRef} className="hb-fx-aurora" aria-hidden="true" />
      <canvas ref={dotsRef} className="hb-fx-dots" aria-hidden="true" />
    </>
  );
}
