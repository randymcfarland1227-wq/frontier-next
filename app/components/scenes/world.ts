/**
 * The dashboard scene engine. A "world" (Olympus, North Pole, …) paints its sky and land with WebGL on a back canvas
 * and its characters and effects with 2D canvas on a front canvas. The stage runs the loop:
 *  - it only animates while the scene is on screen and the tab is visible;
 *  - "lively" runs at the screen's rate, "calm" at 30 fps with softer GL resolution, "off" paints one still frame
 *    per caption (the captions keep rotating);
 *  - every motion is timed in seconds, so a slow phone shows the same scene with fewer frames.
 * Adding a theme = adding one world file and naming it in `worldFor`.
 */

import { makeGL } from "./gl";
import { hourNow } from "./sky";

export type Slot = "focus" | "week" | "money" | "goals" | "next";
export type Role = { name: string; icon: string; verb: string; tint: string };
export type ActData = { slot: Slot; count: number };
export type MotionLevel = "lively" | "calm" | "off";

export type Frame = {
  g: CanvasRenderingContext2D;
  w: number; h: number; // CSS pixels
  dpr: number;
  t: number; // seconds since the stage started
  dt: number; // seconds since the last frame
  act: ActData;
  p: number; // 0..1 through the current act
  at: number; // seconds into the current act
  hour: number; // fractional hour of day
  level: MotionLevel;
};

export interface WorldRun {
  /** GL canvas was resized (pixels). */
  resize(gl: WebGLRenderingContext | null, gw: number, gh: number, f: Frame): void;
  /** Paint the sky and land (back canvas). With no WebGL, paint a simpler version into `f.g` instead. */
  back(gl: WebGLRenderingContext | null, gw: number, gh: number, f: Frame): void;
  /** Paint characters and effects (front canvas, already cleared and scaled to CSS pixels). */
  front(f: Frame): void;
  dispose(gl: WebGLRenderingContext | null): void;
}

export type WorldDef = {
  id: string;
  title: string;
  icon: string;
  accent: string;
  meta: string;
  roles: Record<Slot, Role>;
  make(): WorldRun;
};

export const ACT_S = 16;

export class Stage {
  private gl: WebGLRenderingContext | null;
  private g: CanvasRenderingContext2D;
  private run: WorldRun;
  private raf = 0;
  private t0 = performance.now();
  private last = 0;
  private lastPaint = 0;
  private actStart = performance.now();
  private act: ActData = { slot: "focus", count: 0 };
  private w = 0;
  private h = 0;
  private dpr = 1;
  private gw = 0;
  private gh = 0;
  private visible = true;
  private io: IntersectionObserver | null = null;
  private ro: ResizeObserver;
  private onVis = () => this.kick();
  private broken = false;

  constructor(private back: HTMLCanvasElement, private fore: HTMLCanvasElement, world: WorldDef, private level: MotionLevel) {
    this.gl = makeGL(back);
    this.g = fore.getContext("2d")!;
    this.run = world.make();
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(fore.parentElement!);
    if ("IntersectionObserver" in window) {
      this.io = new IntersectionObserver((e) => {
        this.visible = e.some((x) => x.isIntersecting);
        this.kick();
      });
      this.io.observe(fore);
    }
    document.addEventListener("visibilitychange", this.onVis);
    this.resize();
    this.kick();
  }

  setAct(a: ActData) {
    const changed = a.slot !== this.act.slot;
    this.act = a;
    if (changed) {
      this.actStart = performance.now();
      if (this.level === "off") this.still();
    }
  }

  private frame(now: number, dt: number, p?: number): Frame {
    const at = (now - this.actStart) / 1000;
    return {
      g: this.g, w: this.w, h: this.h, dpr: this.dpr, t: (now - this.t0) / 1000, dt, act: this.act,
      p: p ?? Math.min(1, at / ACT_S), at, hour: hourNow(), level: this.level,
    };
  }

  private resize() {
    const box = this.fore.parentElement!;
    const w = box.clientWidth;
    const h = box.clientHeight;
    if (!w || !h) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (w === this.w && h === this.h && dpr === this.dpr) return;
    this.w = w;
    this.h = h;
    this.dpr = dpr;
    this.fore.width = Math.round(w * dpr);
    this.fore.height = Math.round(h * dpr);
    // The sky and clouds are soft, so the GL canvas runs below full resolution to save battery.
    const gs = this.level === "lively" ? Math.min(dpr, 1.5) : 1;
    this.gw = Math.max(2, Math.round(w * gs));
    this.gh = Math.max(2, Math.round(h * gs));
    this.back.width = this.gw;
    this.back.height = this.gh;
    try {
      this.run.resize(this.gl, this.gw, this.gh, this.frame(performance.now(), 0));
    } catch (e) {
      this.fail(e);
    }
    if (this.level === "off") this.still();
  }

  private fail(e: unknown) {
    // A GL error on an odd device: fall back to the 2D look instead of a blank panel.
    console.warn("scene: falling back to 2D", e);
    this.broken = true;
    this.gl = null;
    this.back.style.display = "none";
  }

  private paint(f: Frame) {
    const g = this.g;
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    g.clearRect(0, 0, this.w, this.h);
    try {
      this.run.back(this.broken ? null : this.gl, this.gw, this.gh, f);
    } catch (e) {
      this.fail(e);
      this.run.back(null, this.gw, this.gh, f);
    }
    this.run.front(f);
  }

  /** One quiet frame for "off": the act's pose a little before its peak, with its effects warmed up. */
  private still() {
    if (!this.w) return;
    const now = performance.now();
    const n = 18;
    for (let i = 0; i <= n; i++) {
      const f = this.frame(now, 1 / 20, 0.34 + (0.1 * i) / n);
      if (i < n) {
        // warm-up frames: run the world without keeping the pixels
        this.g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
        this.run.front(f);
      } else this.paint(f);
    }
  }

  private kick() {
    if (this.level === "off") return;
    if (!this.raf && this.visible && !document.hidden) {
      this.last = 0;
      this.raf = requestAnimationFrame(this.loop);
    }
  }

  private loop = (now: number) => {
    this.raf = 0;
    if (!this.visible || document.hidden) return;
    this.raf = requestAnimationFrame(this.loop);
    const minGap = this.level === "calm" ? 1000 / 30 - 2 : 0;
    if (now - this.lastPaint < minGap) return;
    this.lastPaint = now;
    const dt = Math.min(0.05, this.last ? (now - this.last) / 1000 : 1 / 60);
    this.last = now;
    if (now - this.actStart > ACT_S * 1000 + 600) this.actStart = now; // caption timer lagged: restart the act
    this.paint(this.frame(now, dt));
  };

  dispose() {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.ro.disconnect();
    this.io?.disconnect();
    document.removeEventListener("visibilitychange", this.onVis);
    this.run.dispose(this.gl);
  }
}
