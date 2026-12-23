"use client";

import { memo, useEffect, useMemo, useRef, useState } from "react";
import type { CompletionLedger } from "../../lib/completions";
import type { HabitSchedule } from "../../lib/energy";
import type { BillDue } from "../../lib/schedule";
import { isProject } from "../../lib/selfProjects";
import { goalGroupOf } from "../../lib/goalTypes";
import { buildCenter, centerSummary, CHAKRA_ORDER, CHAKRAS, LEVEL_NAME, type Card, type CenterInput, type Gauge, type Panel, type Tile } from "../../lib/center";
import type { Pursuit } from "../../lib/goalLinks";
import { isTaskList, useShortTermFocus, type Entry } from "./FocusSection";

/*
 * How it's drawn, kept cheap so it stays smooth on a phone:
 *  - ctr-glow: the colour clouds, drawn on a tiny canvas the browser stretches (no full-size pass).
 *  - ctr-fig:  the figure, drawn once per size; its slow breathing is a CSS opacity animation.
 *  - ctr-fx:   the moving lights (wheels, lights, threads, motes), all from small pre-drawn glows.
 *  - ctr-grain: still film grain, a CSS layer (it used to be redrawn as moving static every frame).
 * Thread anchors are measured only when the layout changes, never per frame, and nothing runs
 * while Center is off screen.
 */

const rgba = (h: string, a: number) => {
  const n = parseInt(h.slice(1), 16);
  return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${Math.max(0, Math.min(1, a)).toFixed(3)})`;
};

/** Where the figure stands, in CSS pixels of the stage. Wide: inside the middle cell `m` (measured). */
const geometry = (w: number, h: number, narrow: boolean, m?: { x: number; y: number; w: number; h: number }) => {
  if (narrow || !m) {
    const hf = Math.min(h - 70, w * 0.95);
    return { cx: w / 2, top: 58, hf };
  }
  // The body is about 0.42 of its height wide.
  const hf = Math.min(m.h * 0.94, m.w / 0.46);
  return { cx: m.x + m.w / 2, top: m.y + (m.h - hf) / 2, hf };
};

/** Width of the cloud canvas; the browser stretches it to the stage. */
const CLOUD_W = 200;

let grainUrl = "";
/** One still tile of film grain, made once per page load. */
function grain(): string {
  if (grainUrl) return grainUrl;
  const e = document.createElement("canvas");
  e.width = e.height = 160;
  const g = e.getContext("2d")!;
  const img = g.createImageData(160, 160);
  for (let i = 0; i < img.data.length; i += 4) {
    const v = Math.random() * 255;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
    img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  grainUrl = e.toDataURL("image/png");
  return grainUrl;
}

/**
 * The figure in light: solid parts unioned into a mask, a glowing edge, soft muscle lines. Drawn
 * once per size into its own canvas (it never changes frame to frame). Returns the body mask.
 */
function drawFigure(fig: HTMLCanvasElement, W: number, H: number, cx: number, top: number, hf: number, sc: number): HTMLCanvasElement {
  const mk = () => {
    const e = document.createElement("canvas");
    e.width = W;
    e.height = H;
    return e;
  };
  const X = (x: number) => cx + x * hf, Y = (y: number) => top + y * hf, S = (r: number) => r * hf;
  const mask = mk(), m = mask.getContext("2d")!;
  m.fillStyle = "#fff";
  const circle = (x: number, y: number, r: number) => { m.beginPath(); m.arc(X(x), Y(y), S(r), 0, Math.PI * 2); m.fill(); };
  const oval = (x: number, y: number, rx: number, ry: number, rot = 0) => { m.beginPath(); m.ellipse(X(x), Y(y), S(rx), S(ry), rot, 0, Math.PI * 2); m.fill(); };
  const limb = (ax: number, ay: number, ar: number, bx: number, by: number, br: number) => {
    const dx = X(bx) - X(ax), dy = Y(by) - Y(ay), d = Math.hypot(dx, dy) || 1, nx = -dy / d, ny = dx / d;
    m.beginPath();
    m.moveTo(X(ax) + nx * S(ar), Y(ay) + ny * S(ar));
    m.lineTo(X(bx) + nx * S(br), Y(by) + ny * S(br));
    m.lineTo(X(bx) - nx * S(br), Y(by) - ny * S(br));
    m.lineTo(X(ax) - nx * S(ar), Y(ay) - ny * S(ar));
    m.closePath();
    m.fill();
    circle(ax, ay, ar);
    circle(bx, by, br);
  };
  const poly = (pts: number[][]) => {
    m.beginPath();
    const all = pts.concat(pts.slice().reverse().map(([x, y]) => [-x, y]));
    const n = all.length, mid = (a: number[], b: number[]) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    const s0 = mid(all[n - 1], all[0]);
    m.moveTo(X(s0[0]), Y(s0[1]));
    for (let i = 0; i < n; i++) {
      const a = all[i], q = mid(a, all[(i + 1) % n]);
      m.quadraticCurveTo(X(a[0]), Y(a[1]), X(q[0]), Y(q[1]));
    }
    m.closePath();
    m.fill();
  };
  // head with a jaw
  m.beginPath();
  m.moveTo(X(0), Y(0.002));
  m.bezierCurveTo(X(0.026), Y(0.002), X(0.042), Y(0.022), X(0.041), Y(0.055));
  m.bezierCurveTo(X(0.04), Y(0.085), X(0.031), Y(0.11), X(0.013), Y(0.122));
  m.quadraticCurveTo(X(0), Y(0.127), X(-0.013), Y(0.122));
  m.bezierCurveTo(X(-0.031), Y(0.11), X(-0.04), Y(0.085), X(-0.041), Y(0.055));
  m.bezierCurveTo(X(-0.042), Y(0.022), X(-0.026), Y(0.002), X(0), Y(0.002));
  m.fill();
  // neck and torso
  poly([[0.024, 0.11], [0.03, 0.14], [0.07, 0.155], [0.11, 0.168], [0.126, 0.185], [0.128, 0.215], [0.118, 0.25], [0.108, 0.28], [0.1, 0.33], [0.088, 0.38], [0.086, 0.42], [0.094, 0.46], [0.098, 0.49], [0.055, 0.515], [0.01, 0.525]]);
  for (const s of [1, -1]) {
    circle(s * 0.118, 0.2, 0.03);
    limb(s * 0.125, 0.21, 0.03, s * 0.15, 0.34, 0.024);
    limb(s * 0.15, 0.34, 0.025, s * 0.175, 0.46, 0.017);
    oval(s * 0.183, 0.5, 0.018, 0.036, s * -0.2);
    limb(s * 0.05, 0.5, 0.05, s * 0.06, 0.735, 0.03);
    limb(s * 0.06, 0.735, 0.03, s * 0.066, 0.8, 0.032);
    limb(s * 0.066, 0.8, 0.032, s * 0.066, 0.94, 0.018);
    oval(s * 0.075, 0.975, 0.028, 0.017, s * 0.15);
  }
  // a thin edge of light just outside the body
  const ring = mk(), r = ring.getContext("2d")!, d = Math.max(1.5, 1.6 * sc);
  for (let a = 0; a < 8; a++) r.drawImage(mask, Math.cos((a * Math.PI) / 4) * d, Math.sin((a * Math.PI) / 4) * d);
  r.globalCompositeOperation = "destination-out";
  r.drawImage(mask, 0, 0);
  r.globalCompositeOperation = "source-in";
  r.fillStyle = "rgba(255,244,232,1)";
  r.fillRect(0, 0, W, H);
  // soft lines of muscle, kept inside the body
  const lines = mk(), g = lines.getContext("2d")!;
  g.strokeStyle = "rgba(255,240,228,.28)";
  g.lineWidth = Math.max(1, 1.1 * sc);
  g.lineCap = "round";
  type P = [number, number];
  const q = (a: P, b: P, c: P) => { g.beginPath(); g.moveTo(X(a[0]), Y(a[1])); g.quadraticCurveTo(X(b[0]), Y(b[1]), X(c[0]), Y(c[1])); g.stroke(); };
  const cb = (a: P, b: P, c: P, e: P) => { g.beginPath(); g.moveTo(X(a[0]), Y(a[1])); g.bezierCurveTo(X(b[0]), Y(b[1]), X(c[0]), Y(c[1]), X(e[0]), Y(e[1])); g.stroke(); };
  q([0, 0.16], [0, 0.205], [0, 0.245]);
  q([0, 0.258], [0, 0.35], [0, 0.44]);
  for (const s of [1, -1]) {
    q([s * 0.03, 0.152], [s * 0.07, 0.158], [s * 0.108, 0.17]);
    cb([s * 0.005, 0.25], [s * 0.04, 0.272], [s * 0.095, 0.262], [s * 0.112, 0.215]);
    for (const y of [0.29, 0.33, 0.37]) q([s * 0.005, y], [s * 0.028, y + 0.005], [s * 0.046, y - 0.003]);
    q([s * 0.052, 0.27], [s * 0.062, 0.35], [s * 0.05, 0.43]);
    q([s * 0.085, 0.415], [s * 0.062, 0.465], [s * 0.02, 0.505]);
    q([s * 0.105, 0.19], [s * 0.12, 0.225], [s * 0.136, 0.255]);
    q([s * 0.124, 0.25], [s * 0.124, 0.29], [s * 0.142, 0.325]);
    q([s * 0.148, 0.36], [s * 0.155, 0.41], [s * 0.17, 0.45]);
    cb([s * 0.082, 0.53], [s * 0.092, 0.6], [s * 0.082, 0.68], [s * 0.068, 0.714]);
    q([s * 0.028, 0.62], [s * 0.024, 0.69], [s * 0.046, 0.722]);
    g.beginPath();
    g.ellipse(X(s * 0.06), Y(0.738), S(0.014), S(0.017), 0, Math.PI * 0.15, Math.PI * 0.85);
    g.stroke();
    q([s * 0.082, 0.775], [s * 0.09, 0.83], [s * 0.076, 0.9]);
    q([s * 0.058, 0.772], [s * 0.062, 0.84], [s * 0.064, 0.905]);
  }
  g.globalCompositeOperation = "destination-in";
  g.drawImage(mask, 0, 0);
  const f = fig.getContext("2d")!;
  f.clearRect(0, 0, W, H);
  f.drawImage(mask, 0, 0);
  f.globalCompositeOperation = "source-in";
  const inner = f.createRadialGradient(X(0), Y(0.3), 0, X(0), Y(0.42), S(0.6));
  inner.addColorStop(0, "rgba(255,238,220,.2)");
  inner.addColorStop(1, "rgba(255,238,220,.07)");
  f.fillStyle = inner;
  f.fillRect(0, 0, W, H);
  f.globalCompositeOperation = "source-over";
  f.drawImage(lines, 0, 0);
  // The soft halo round the edge. Canvas blur isn't in every Safari, so fall back to a
  // shrink-and-stretch blur that looks the same.
  f.save();
  f.globalAlpha = 0.9;
  if ("filter" in CanvasRenderingContext2D.prototype) {
    f.filter = `blur(${Math.round(5 * sc)}px)`;
    f.drawImage(ring, 0, 0);
  } else {
    const small = document.createElement("canvas"), k = 1 / Math.max(4, Math.round(5 * sc));
    small.width = Math.max(1, Math.round(W * k));
    small.height = Math.max(1, Math.round(H * k));
    const sm = small.getContext("2d")!;
    sm.imageSmoothingQuality = "high";
    sm.drawImage(ring, 0, 0, small.width, small.height);
    f.imageSmoothingQuality = "high";
    f.globalAlpha = 1;
    f.drawImage(small, 0, 0, W, H);
  }
  f.restore();
  f.globalAlpha = 0.85;
  f.drawImage(ring, 0, 0);
  f.globalAlpha = 1;
  return mask;
}
type MoneyIn = Pick<CenterInput, "cards" | "debts" | "savings" | "incoming" | "month">;
type Props = {
  ledger: CompletionLedger;
  habits: HabitSchedule[] | null;
  /** Overdue bills, the most important first */
  overdue: BillDue[];
  bills: BillDue[];
  /** Venture Lab ideas marked active or building (Today › Active Pursuits) */
  pursuits: Pursuit[];
  /** Cards, debts, savings and money in, when Money has loaded */
  money?: MoneyIn;
  /** Job search from Role Hub, when it has loaded */
  job?: CenterInput["job"];
};

type Light = { a: Panel; i: number; x: number; y: number; p: number; q: number; col: string; foc: number };

/** Share of a card's steps done (task lists only, like the card's own ring). */
function pctOf(e: Entry): number | null {
  const tasks = (e.lists || []).filter(isTaskList).flatMap((l) => l.tasks);
  if (!tasks.length) return e.done ? 100 : null;
  return Math.round((tasks.filter((t) => t.done).length / tasks.length) * 100);
}
const nextOf = (e: Entry) => (e.lists || []).filter(isTaskList).flatMap((l) => l.tasks).find((t) => !t.done)?.text;
const cardOf = (e: Entry, now?: boolean): Card => ({
  title: e.title, pct: pctOf(e), group: e.goalType || goalGroupOf(e), date: e.date, touched: e.at || e.added || e.since, next: nextOf(e), running: Boolean(e.venture && e.noRing), now,
});

function CenterViewInner({ ledger, habits, overdue, bills, pursuits, money, job }: Props) {
  const f = useShortTermFocus();
  const input = useMemo<CenterInput>(() => {
    const open = (l: Entry[]) => l.filter((e) => !e.done);
    const all = [...open(f.now[0]), ...open(f.weeks[0]), ...open(f.ongoing[0])];
    const seen = new Set<string>();
    const projects = all.filter((e) => isProject(e) && !e.venture && !seen.has(e.id) && Boolean(seen.add(e.id))).map((e) => cardOf(e));
    const focus = [
      ...open(f.now[0]).filter((e) => !isProject(e) && !e.venture).map((e) => cardOf(e, true)),
      ...open(f.weeks[0]).filter((e) => !isProject(e) && !e.venture).map((e) => cardOf(e, false)),
      ...open(f.ongoing[0]).filter((e) => e.inFocus && !isProject(e)).map((e) => cardOf(e, false)),
    ];
    const goals = open(f.ongoing[0]).filter((e) => !isProject(e)).map((e) => cardOf(e));
    // Each pursuit's card is a project card on the Right now list, linked by its Venture Lab idea.
    const ventures = all.filter((e) => e.venture);
    const pursuitCards = pursuits.map((p) => {
      const c = ventures.find((e) => `pursuit:${e.venture}` === p.id);
      return c ? { ...cardOf(c), title: p.title } : { title: p.title, pct: null };
    });
    return {
      ledger, habits, goals, focus, projects, pursuits: pursuitCards, bills: [...overdue, ...bills.filter((d) => d.days >= 0)],
      cards: money?.cards || [], debts: money?.debts || null, savings: money?.savings || [], incoming: money?.incoming || [], month: money?.month || null, job: job || null,
    };
  }, [f.now[0], f.weeks[0], f.ongoing[0], ledger, habits, overdue, bills, pursuits, money, job]); // eslint-disable-line react-hooks/exhaustive-deps
  return <CenterBoard input={input} />;
}

/** The drawing and the seven panels, from what Center reads. Exported for the sample preview. */
export function CenterBoard({ input }: { input: CenterInput }) {
  const [sel, setSel] = useState("");
  const [narrow, setNarrow] = useState(false);
  const [fitH, setFitH] = useState(0);
  const areas = useMemo(() => buildCenter(input), [input]);
  const boxRef = useRef<HTMLElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const midRef = useRef<HTMLDivElement | null>(null);
  const glowRef = useRef<HTMLCanvasElement | null>(null);
  const figRef = useRef<HTMLCanvasElement | null>(null);
  const fxRef = useRef<HTMLCanvasElement | null>(null);
  const grainRef = useRef<HTMLDivElement | null>(null);
  const els = useRef<Record<string, HTMLElement | null>>({});
  const live = useRef({ areas, sel, narrow });
  const changed = useRef<(() => void) | null>(null);
  useEffect(() => {
    live.current = { areas, sel, narrow };
    changed.current?.();
  }, [areas, sel, narrow]);

  useEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    // Wide: the whole view fits the screen below where Center starts (no scrolling inside or past it).
    const fit = () => {
      const wide = box.clientWidth >= 820;
      setNarrow(!wide);
      const top = box.getBoundingClientRect().top + window.scrollY;
      setFitH(wide ? Math.max(520, Math.round(window.innerHeight - Math.min(top, 240) - 12)) : 0);
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(box);
    window.addEventListener("resize", fit);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", fit);
    };
  }, []);

  useEffect(() => {
    const stage = stageRef.current, glow = glowRef.current, figCv = figRef.current, fx = fxRef.current;
    if (!stage || !glow || !figCv || !fx) return;
    if (grainRef.current) grainRef.current.style.backgroundImage = `url(${grain()})`;
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

    // Small pre-drawn glows, stretched with drawImage: far cheaper than a new gradient per light per frame.
    const sprites = new Map<string, HTMLCanvasElement>();
    const glowOf = (col: string, core: boolean) => {
      const id = col + (core ? "*" : "");
      let e = sprites.get(id);
      if (!e) {
        e = document.createElement("canvas");
        e.width = e.height = 64;
        const g = e.getContext("2d")!, gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
        if (core) {
          gr.addColorStop(0, "rgba(255,255,255,1)");
          gr.addColorStop(0.3, rgba(col, 0.85));
        } else {
          gr.addColorStop(0, rgba(col, 1));
          gr.addColorStop(0.5, rgba(col, 0.4));
        }
        gr.addColorStop(1, rgba(col, 0));
        g.fillStyle = gr;
        g.fillRect(0, 0, 64, 64);
        sprites.set(id, e);
      }
      return e;
    };

    let w = 0, h = 0, dpr = 1, G = geometry(1, 1, false), figKey = "";
    let lowMask: HTMLCanvasElement | null = null;
    let base: CanvasGradient | null = null;
    let spine: CanvasGradient | null = null;
    let dirty = true;
    const anchors = new Map<string, [number, number]>();
    const eased = new Map<string, { amp: number; foc: number }>();
    const motes = Array.from({ length: 44 }, () => ({ x: (Math.random() - 0.5) * 0.55, y: Math.random(), sp: 0.015 + Math.random() * 0.03, ph: Math.random() * 10, s: 0.5 + Math.random() }));

    const layout = () => {
      dirty = false;
      w = stage.clientWidth;
      h = stage.clientHeight;
      if (!w || !h) return;
      dpr = Math.min(2, window.devicePixelRatio || 1);
      const sr0 = stage.getBoundingClientRect(), mr = midRef.current?.getBoundingClientRect();
      G = geometry(w, h, live.current.narrow, mr && mr.width ? { x: mr.left - sr0.left, y: mr.top - sr0.top, w: mr.width, h: mr.height } : undefined);
      const W = Math.round(w * dpr), H = Math.round(h * dpr);
      const key = [W, H, G.cx, G.top, G.hf].map(Math.round).join(",");
      if (fx.width !== W || fx.height !== H) {
        fx.width = W;
        fx.height = H;
      }
      const lw = CLOUD_W, lh = Math.max(40, Math.round((CLOUD_W * h) / w));
      if (glow.width !== lw || glow.height !== lh) {
        glow.width = lw;
        glow.height = lh;
        base = null;
      }
      if (key !== figKey) {
        figKey = key;
        figCv.width = W;
        figCv.height = H;
        const mask = drawFigure(figCv, W, H, G.cx * dpr, G.top * dpr, G.hf * dpr, dpr);
        lowMask = document.createElement("canvas");
        lowMask.width = lw;
        lowMask.height = lh;
        const lm = lowMask.getContext("2d")!;
        lm.imageSmoothingQuality = "high";
        lm.drawImage(mask, 0, 0, lw, lh);
        spine = null;
      }
      if (!base) {
        const l = glow.getContext("2d")!;
        base = l.createLinearGradient(0, 0, 0, lh);
        base.addColorStop(0, "#1f1036");
        base.addColorStop(0.45, "#33195a");
        base.addColorStop(1, "#150b26");
      }
      if (!spine) {
        const c = fx.getContext("2d")!;
        spine = c.createLinearGradient(0, G.top + CHAKRAS.root.y * G.hf, 0, G.top + CHAKRAS.crown.y * G.hf);
        [...CHAKRA_ORDER].reverse().forEach((id, j) => spine!.addColorStop(j / 6, rgba(CHAKRAS[id].color, 0.45)));
      }
      // Where each box's thread starts: the inner edge of its header (wide screens only).
      anchors.clear();
      if (!live.current.narrow) {
        const sr = stage.getBoundingClientRect();
        for (const a of live.current.areas) {
          const el = els.current[a.id];
          if (!el) continue;
          const r = el.getBoundingClientRect();
          anchors.set(a.id, a.id === "root" ? [r.left + r.width / 2 - sr.left, r.top - 4 - sr.top] : [(a.side === "l" ? r.right + 4 : r.left - 4) - sr.left, r.top + 18 - sr.top]);
        }
      }
    };

    const draw = (t: number, dt: number) => {
      if (dirty) layout();
      const { areas: A, sel: on } = live.current;
      if (!w || !h || !A.length) return;
      // Values glide to new numbers and to a new selection instead of jumping.
      const kAmp = 1 - Math.exp(-dt * 1.6), kFoc = 1 - Math.exp(-dt * 7);
      const L: Light[] = A.map((a, i) => {
        let e = eased.get(a.id);
        if (!e) eased.set(a.id, (e = { amp: a.level, foc: 1 }));
        const target = !on ? 1 : on === a.id ? 1.3 : 0.4;
        e.amp += (a.level - e.amp) * (dt ? kAmp : 1);
        e.foc += (target - e.foc) * (dt ? kFoc : 1);
        const p = e.amp / 100;
        return {
          a, i, p, q: Math.min(1.1, p), foc: e.foc, col: CHAKRAS[a.id].color,
          x: G.cx + a.dx * G.hf, y: G.top + (CHAKRAS[a.id].y + a.dy) * G.hf,
        };
      });
      // Areas that need you breathe slowly and dimly; bright ones hold steady.
      const breath = (p: number, i: number) => (p < 0.75 ? 0.66 + 0.24 * Math.sin(t * 1.1 + i * 1.7) : 1);
      const lit = A.filter((a) => a.level >= 75).length / A.length;

      // 1. Colour clouds, on the small canvas.
      const l = glow.getContext("2d")!, k = glow.width / w;
      l.globalCompositeOperation = "source-over";
      l.globalAlpha = 1;
      l.fillStyle = base!;
      l.fillRect(0, 0, glow.width, glow.height);
      l.globalCompositeOperation = "screen";
      const blot = (col: string, x: number, y: number, r: number, alpha: number) => {
        l.globalAlpha = Math.max(0, Math.min(1, alpha));
        l.drawImage(glowOf(col, false), (x - r) * k, (y - r) * k, 2 * r * k, 2 * r * k);
      };
      blot("#ffe2cd", G.cx, G.top + 0.42 * G.hf, G.hf * 0.62, 0.16 + 0.16 * lit);
      for (const { col, x, y, q, foc, i, p } of L) {
        const big = foc > 1 ? foc : 1;
        blot(col, x, y, G.hf * (0.05 + 0.08 * q) * big * (1 + 0.04 * Math.sin(t * 0.8 + i)), (0.25 + 0.7 * q) * breath(p, i) * Math.min(1.3, foc));
      }
      for (const id of CHAKRA_ORDER)
        if (!L.some((x) => x.a.id === id)) blot(CHAKRAS[id].color, G.cx, G.top + CHAKRAS[id].y * G.hf, G.hf * 0.05, 0.22);
      if (lowMask) {
        l.globalAlpha = 0.3 + 0.15 * lit;
        l.drawImage(lowMask, 0, 0);
      }
      l.globalAlpha = 1;
      l.globalCompositeOperation = "source-over";

      // 2. Moving lights, at full sharpness.
      const c = fx.getContext("2d")!;
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.clearRect(0, 0, fx.width, fx.height);
      c.setTransform(dpr, 0, 0, dpr, 0, 0);
      c.globalCompositeOperation = "lighter";
      const dot = (col: string, core: boolean, x: number, y: number, r: number, alpha: number) => {
        if (alpha <= 0.01) return;
        c.globalAlpha = Math.min(1, alpha);
        c.drawImage(glowOf(col, core), x - r, y - r, 2 * r, 2 * r);
      };

      // Threads from each box to its place on the body, a pulse of light running inward.
      {
        for (const { a, i, x: bx, y: by, p, q, col, foc } of L) {
          const an = anchors.get(a.id);
          if (!an) continue;
          const [ax, ay] = an, qq = Math.min(1, q), dim = Math.min(1.5, foc);
          const k1x = ax + (bx - ax) * 0.45, k2x = bx + (ax - bx) * 0.25;
          c.globalAlpha = 1;
          c.strokeStyle = rgba(col, (0.14 + 0.3 * qq) * dim);
          c.lineWidth = 0.8 + 1.2 * qq;
          c.beginPath();
          c.moveTo(ax, ay);
          c.bezierCurveTo(k1x, ay, k2x, by, bx, by);
          c.stroke();
          const u = (t * (0.1 + 0.22 * qq) + i * 0.29) % 1, v = 1 - u;
          const px = v * v * v * ax + 3 * v * v * u * k1x + 3 * v * u * u * k2x + u * u * u * bx;
          const py = v * v * v * ay + 3 * v * v * u * ay + 3 * v * u * u * by + u * u * u * by;
          dot(col, true, px, py, 7 * (0.6 + qq), 0.85 * Math.sin(u * Math.PI) * Math.min(1, foc) * breath(p, i));
        }
      }

      // The channel up the spine, with a light rising through it.
      const rootY = G.top + CHAKRAS.root.y * G.hf, crownY = G.top + CHAKRAS.crown.y * G.hf;
      c.globalAlpha = 1;
      c.strokeStyle = spine!;
      c.lineWidth = 2;
      c.beginPath();
      c.moveTo(G.cx, rootY);
      c.lineTo(G.cx, crownY);
      c.stroke();
      const up = (t * 0.2) % 1;
      dot("#ffffff", false, G.cx, rootY + (crownY - rootY) * up, 14, 0.8 * Math.sin(up * Math.PI));

      // A turning wheel at each chakra, brighter and faster the better its areas are doing.
      CHAKRA_ORDER.forEach((id, j) => {
        const { color: col, y: fy, petals } = CHAKRAS[id];
        const mine = L.filter((x) => x.a.id === id);
        const empty = !mine.length;
        const p = empty ? 0.3 : mine.reduce((s, x) => s + x.p, 0) / mine.length, q = Math.min(1.1, p);
        const foc = empty ? (on ? 0.4 : 0.75) : Math.max(...mine.map((x) => x.foc));
        const x = G.cx, y = G.top + fy * G.hf;
        const r = (13 + 11 * q) * (foc > 1 ? foc * 0.96 : 1);
        const spin = t * (0.12 + 0.3 * q) * (j % 2 ? -1 : 1);
        const b = empty ? 1 : breath(p, j) * Math.min(1, foc);
        const n = Math.max(6, petals), pr = 2.2 + 2 * q;
        for (let m = 0; m < n; m++) {
          const ang = spin + (m * Math.PI * 2) / n;
          dot(col, false, x + Math.cos(ang) * r, y + Math.sin(ang) * r * 0.92, pr * 2, 0.9 * b * (empty ? foc * 0.6 : 1));
        }
        c.globalAlpha = 1;
        c.strokeStyle = rgba(col, 0.45 * b * (empty ? foc * 0.6 : 1));
        c.lineWidth = 1.2;
        c.beginPath();
        c.arc(x, y, r * 0.62, 0, Math.PI * 2);
        c.stroke();
      });

      // Each reading's own light inside its chakra.
      for (const { col, x, y, p, q, foc, i } of L) {
        const r = (4 + 5 * q) * (foc > 1 ? foc * 1.04 : 1);
        dot(col, true, x, y, r * 2.2, 0.95 * breath(p, i) * Math.max(0.35, Math.min(1, foc)));
      }

      // Motes of light rising round the figure.
      c.strokeStyle = "rgb(255,250,240)";
      c.lineWidth = 0.9;
      for (const mo of motes) {
        const yy = (((mo.y - t * mo.sp) % 1) + 1) % 1;
        const mx = G.cx + mo.x * (0.6 + 0.4 * yy) * G.hf, my = G.top + (yy * 1.02 - 0.02) * G.hf;
        const tw = Math.max(0, Math.sin(t * 1.3 + mo.ph));
        const bright = tw * tw * (0.35 + 0.65 * lit) * Math.sin(yy * Math.PI);
        if (bright < 0.05) continue;
        const len = 3.5 * mo.s * (0.6 + bright);
        c.globalAlpha = 0.8 * bright;
        c.beginPath();
        c.moveTo(mx - len, my);
        c.lineTo(mx + len, my);
        c.moveTo(mx, my - len);
        c.lineTo(mx, my + len);
        c.stroke();
      }
      c.globalAlpha = 1;
      c.globalCompositeOperation = "source-over";
    };

    let raf = 0, last = 0, t = 0, onScreen = true;
    const frame = (ms: number) => {
      raf = 0;
      const dt = last ? Math.min(0.1, (ms - last) / 1000) : 0;
      last = ms;
      t += dt;
      draw(t, dt);
      if (onScreen && !reduce) raf = requestAnimationFrame(frame);
    };
    const kick = () => {
      if (!raf) {
        last = 0;
        raf = requestAnimationFrame(frame);
      }
    };
    // With reduced motion there is one still frame, drawn again when the data, selection or size changes.
    const relayout = () => {
      dirty = true;
      if (reduce || !onScreen) kick();
    };
    changed.current = relayout;
    const ro = new ResizeObserver(relayout);
    ro.observe(stage);
    document.fonts?.ready.then(relayout).catch(() => {});
    const io = new IntersectionObserver(([e]) => {
      onScreen = e.isIntersecting;
      if (onScreen) kick();
    });
    io.observe(stage);
    kick();
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      changed.current = null;
    };
  }, []);

  const ring = (pct: number, cls = "ctr-ring") => (
    <span className={cls} style={{ ["--p" as string]: pct }} aria-label={`${pct}%`}>
      <b>{pct}</b>
    </span>
  );
  const tile = (t: Tile, i: number) => (
    <li key={`${t.title}${i}`} className={`ctr-tile${t.warn ? " is-warn" : ""}${t.done ? " is-done" : ""}`}>
      {t.pct === null ? <span className="ctr-dot" aria-hidden="true" /> : ring(t.pct)}
      <span className="ctr-tile-t">{t.title}</span>
      {t.note ? <span className="ctr-tile-n">{t.note}</span> : null}
    </li>
  );
  const gauge = (g: Gauge) => (
    <div key={g.label} className={`ctr-gauge${g.warn ? " is-warn" : ""}${g.bad ? " is-bad" : ""}`}>
      {g.pct === null ? <span className="ctr-gauge-fig">{g.value}</span> : ring(g.pct, "ctr-ring is-big")}
      <span className="ctr-gauge-l">{g.label}</span>
      <span className="ctr-gauge-v">{g.pct === null ? g.sub || "" : g.value}</span>
    </div>
  );

  // One open panel per chakra: a header line with its numbers, then everything behind it as rings. Nothing to tap.
  // Hovering a panel (or focusing it) brightens its chakra on the figure.
  const panel = (a: Panel) => {
    const ch = CHAKRAS[a.id];
    return (
      <div
        key={a.id}
        className={`ctr-pan is-${a.id === "root" ? "b" : a.side}${sel === a.id ? " is-on" : ""}`}
        ref={(el) => { els.current[a.id] = el; }}
        tabIndex={0}
        aria-label={`${ch.name}, ${ch.theme}: ${ch.area}.${a.state === null ? "" : ` ${LEVEL_NAME[a.state]}.`}`}
        onMouseEnter={() => setSel(a.id)}
        onMouseLeave={() => setSel("")}
        onFocus={() => setSel(a.id)}
        onBlur={() => setSel("")}
        style={{ ["--ch" as string]: ch.color }}
      >
        <p className="ctr-pan-head">
          <span className="ctr-pan-dot" aria-hidden="true" />
          <span className="ctr-pan-name">{ch.name}</span>
          <span className="ctr-pan-area">{ch.area}</span>
          {a.state !== null ? <span className={`ctr-st is-${a.state}`}>{LEVEL_NAME[a.state]}</span> : null}
        </p>
        {a.stats.length ? (
          <p className="ctr-stats">
            {a.stats.map((st) => (
              <span key={st.label} className={st.warn ? "is-warn" : undefined}>
                <b>{st.value}</b> {st.label}
              </span>
            ))}
          </p>
        ) : null}
        <div className="ctr-pan-body">
          {a.gauges?.length ? <div className="ctr-gauges">{a.gauges.map(gauge)}</div> : null}
          {a.tiles.length ? (
            <ul className="ctr-tiles">
              {a.tiles.map(tile)}
              {a.more ? <li className="ctr-more">{a.more}</li> : null}
            </ul>
          ) : a.empty ? <p className="ctr-empty">{a.empty}</p> : null}
        </div>
      </div>
    );
  };
  const side = (s: "l" | "r") => areas.filter((a) => a.side === s && a.id !== "root").map(panel);
  const root = areas.find((a) => a.id === "root");

  return (
    <section
      ref={boxRef}
      className={`ctr${narrow ? " is-narrow" : ""}`}
      style={fitH ? { maxHeight: fitH } : undefined}
      aria-label="Center: the state of everything, one chakra each"
    >
      <div ref={stageRef} className="ctr-stage">
        <canvas ref={glowRef} className="ctr-glow" aria-hidden="true" />
        <canvas
          ref={figRef}
          className="ctr-fig"
          role="img"
          aria-label="You, drawn in light, with seven chakras along your spine. Each one glows by how that part of your life is doing: bright when open, faint when it needs you."
        />
        <canvas ref={fxRef} className="ctr-fx" aria-hidden="true" />
        <div ref={grainRef} className="ctr-grain" aria-hidden="true" />
        <div className="ctr-top">
          <p className="ctr-sum">{centerSummary(areas)}</p>
          <p className="ctr-key">Brighter chakra, better that part of life is going. Rings show how far along each thing is.</p>
        </div>
        {!narrow ? (
          <div className="ctr-cols">
            <div className="ctr-col is-l">{side("l")}</div>
            <div ref={midRef} className="ctr-mid" aria-hidden="true" />
            <div className="ctr-col is-r">{side("r")}</div>
            {root ? <div className="ctr-base">{panel(root)}</div> : null}
          </div>
        ) : null}
      </div>
      {narrow ? <div className="ctr-list">{CHAKRA_ORDER.map((id) => areas.find((a) => a.id === id)!).map(panel)}</div> : null}
    </section>
  );
}

const pursuitsKey = (o: Pursuit[]) => o.map((p) => `${p.id}:${p.status || ""}`).join("|");
const billsKey = (o: BillDue[]) => o.map((d) => `${d.key}:${d.due}:${d.bill.amount || 0}:${d.skipped ? 1 : 0}`).join("|");
/**
 * Home re-renders often (clock, syncs) and hands Center fresh bill lists each time. Compare those by
 * content so Center only re-renders when something it shows has changed.
 */
export const CenterView = memo(
  CenterViewInner,
  (a, b) =>
    a.ledger === b.ledger &&
    a.habits === b.habits &&
    a.money === b.money &&
    a.job === b.job &&
    (a.overdue === b.overdue || billsKey(a.overdue) === billsKey(b.overdue)) &&
    (a.bills === b.bills || billsKey(a.bills) === billsKey(b.bills)) &&
    (a.pursuits === b.pursuits || pursuitsKey(a.pursuits) === pursuitsKey(b.pursuits)),
);
