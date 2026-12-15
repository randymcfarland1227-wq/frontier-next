"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { CompletionLedger } from "../../lib/completions";
import type { FocusAreaConfig } from "../../lib/focusAreas";
import {
  computeEnergy,
  loadAvailabilityHistory,
  type Availability,
  type BalanceSettings,
  type EnergyWindow,
  type Suggestion,
} from "../../lib/energy";
import type { Goal } from "../../lib/goals";
import type { BillDue } from "../../lib/schedule";
import { isRealCompletion } from "../../lib/syncState";
import { dayKey } from "../../lib/energy";
import { buildCenter, centerSummary, CHAKRA_ORDER, CHAKRAS, type CenterArea } from "../../lib/center";

const WINDOWS: [EnergyWindow, string][] = [
  ["today", "Today"],
  ["last7", "7 days"],
  ["month", "This month"],
];

const rgba = (h: string, a: number) => {
  const n = parseInt(h.slice(1), 16);
  return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${Math.max(0, Math.min(1, a)).toFixed(3)})`;
};

type Sprite = { key: string; fig: HTMLCanvasElement; mask: HTMLCanvasElement };

/** The figure in light: solid parts unioned into a mask, a glowing edge, soft muscle lines. Cached by size. */
function drawFigure(W: number, H: number, cx: number, top: number, hf: number, sc: number): Sprite {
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
  const fig = mk(), f = fig.getContext("2d")!;
  f.drawImage(mask, 0, 0);
  f.globalCompositeOperation = "source-in";
  const inner = f.createRadialGradient(X(0), Y(0.3), 0, X(0), Y(0.42), S(0.6));
  inner.addColorStop(0, "rgba(255,238,220,.2)");
  inner.addColorStop(1, "rgba(255,238,220,.07)");
  f.fillStyle = inner;
  f.fillRect(0, 0, W, H);
  f.globalCompositeOperation = "source-over";
  f.drawImage(lines, 0, 0);
  f.save();
  f.filter = `blur(${Math.round(5 * sc)}px)`;
  f.globalAlpha = 0.9;
  f.drawImage(ring, 0, 0);
  f.restore();
  f.globalAlpha = 0.85;
  f.drawImage(ring, 0, 0);
  f.globalAlpha = 1;
  return { key: [W, H, cx, top, hf].map(Math.round).join(","), fig, mask };
}

export function CenterView({
  ledger,
  config,
  goals,
  overdue,
  today,
  settings,
  suggestions,
}: {
  ledger: CompletionLedger;
  config: FocusAreaConfig;
  goals: Goal[];
  overdue: BillDue[];
  today: Availability;
  settings: BalanceSettings;
  suggestions?: Record<string, Suggestion[]>;
}) {
  const [win, setWin] = useState<EnergyWindow>("last7");
  const [sel, setSel] = useState("");
  const [narrow, setNarrow] = useState(false);
  const report = useMemo(
    () => computeEnergy(ledger, config, win, settings, loadAvailabilityHistory(), today),
    [ledger, config, win, settings, today],
  );
  const areas = useMemo(
    () => buildCenter({ report, ledger, config, goals, overdue, suggestions }),
    [report, ledger, config, goals, overdue, suggestions],
  );
  const doneToday = useMemo(() => {
    const k = dayKey(new Date());
    return Object.values(ledger.entries).filter((e) => isRealCompletion(e) && dayKey(new Date(e.completedAt)) === k).length;
  }, [ledger]);

  const boxRef = useRef<HTMLElement | null>(null);
  const cvRef = useRef<HTMLCanvasElement | null>(null);
  const els = useRef<Record<string, HTMLElement | null>>({});
  const live = useRef({ areas, sel, narrow });
  const redraw = useRef<(() => void) | null>(null);
  useEffect(() => {
    live.current = { areas, sel, narrow };
    redraw.current?.();
  }, [areas, sel, narrow]);

  useEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    const ro = new ResizeObserver(() => setNarrow(box.clientWidth < 760));
    ro.observe(box);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const cv = cvRef.current;
    if (!cv) return;
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const grain = document.createElement("canvas");
    grain.width = grain.height = 180;
    const gc = grain.getContext("2d")!;
    const img = gc.createImageData(180, 180);
    for (let i = 0; i < img.data.length; i += 4) {
      const v = Math.random() * 255;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
      img.data[i + 3] = 255;
    }
    gc.putImageData(img, 0, 0);
    const mid = document.createElement("canvas");
    let lo: HTMLCanvasElement | null = null;
    let sprite: Sprite | null = null;
    const amp = new Map<string, number>();
    const motes = Array.from({ length: 70 }, () => ({ x: (Math.random() - 0.5) * 0.55, y: Math.random(), sp: 0.015 + Math.random() * 0.03, ph: Math.random() * 10, s: 0.5 + Math.random() }));
    let raf = 0;

    const draw = (t: number) => {
      const { areas: A, sel: on, narrow: nar } = live.current;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const W = Math.round(cv.clientWidth * dpr), H = Math.round(cv.clientHeight * dpr);
      if (!W || !H || !A.length) return;
      if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
      const sc = W / cv.clientWidth;
      const top = nar ? 128 * sc : H * 0.12;
      const hf = nar ? Math.min(490 * sc, W * 1.05) : H * 0.8;
      const cx = W / 2;
      for (const a of A) {
        const was = amp.get(a.id);
        amp.set(a.id, was === undefined ? a.level : was + (a.level - was) * 0.04);
      }
      const lit = A.filter((a) => a.level >= 75).length / A.length;
      const P = (fx: number, fy: number): [number, number] => [cx + fx * hf, top + fy * hf];
      const key = [W, H, cx, top, hf].map(Math.round).join(",");
      if (!sprite || sprite.key !== key) sprite = drawFigure(W, H, cx, top, hf, sc);
      // soft colour clouds at low resolution
      const lw = 120, lh = Math.max(40, Math.round((lw * H) / W)), k = lw / W;
      if (!lo || lo.height !== lh) {
        lo = document.createElement("canvas");
        lo.width = lw;
        lo.height = lh;
        mid.width = lw * 3;
        mid.height = lh * 3;
      }
      const l = lo.getContext("2d")!;
      l.globalCompositeOperation = "source-over";
      const base = l.createLinearGradient(0, 0, 0, lh);
      base.addColorStop(0, "#1f1036");
      base.addColorStop(0.45, "#33195a");
      base.addColorStop(1, "#150b26");
      l.fillStyle = base;
      l.fillRect(0, 0, lw, lh);
      l.globalCompositeOperation = "screen";
      const [hx, hy] = P(0, 0.42);
      const halo = l.createRadialGradient(hx * k, hy * k, 0, hx * k, hy * k, hf * 0.62 * k);
      halo.addColorStop(0, `rgba(255,226,205,${0.16 + 0.16 * lit})`);
      halo.addColorStop(1, "rgba(255,226,205,0)");
      l.fillStyle = halo;
      l.fillRect(0, 0, lw, lh);
      const pts = A.map((a, i) => {
        const col = CHAKRAS[a.chakra].color;
        const p = (amp.get(a.id) || 0) / 100, q = Math.min(1.1, p);
        const [x, y] = P(a.dx, CHAKRAS[a.chakra].y);
        const flick = p < 0.75 ? 0.55 + 0.3 * Math.sin(t * 2.3 + i * 3) * Math.sin(t * 1.1 + i) : 1;
        const me = on === a.id, dim = on && !me ? 0.5 : 1;
        const al = Math.min(1, (0.25 + 0.7 * q) * flick * dim * (me ? 1.3 : 1));
        const r = hf * (0.05 + 0.08 * q) * (me ? 1.3 : 1) * (1 + 0.04 * Math.sin(t * 0.8 + i));
        const gr = l.createRadialGradient(x * k, y * k, 0, x * k, y * k, r * k);
        gr.addColorStop(0, rgba(col, al));
        gr.addColorStop(0.5, rgba(col, al * 0.4));
        gr.addColorStop(1, rgba(col, 0));
        l.fillStyle = gr;
        l.fillRect(0, 0, lw, lh);
        return { x, y, p, col };
      });
      l.globalAlpha = 0.3 + 0.15 * lit;
      l.drawImage(sprite.mask, 0, 0, lw, lh);
      l.globalAlpha = 1;
      const mc = mid.getContext("2d")!;
      mc.imageSmoothingEnabled = true;
      mc.imageSmoothingQuality = "high";
      mc.drawImage(lo, 0, 0, mid.width, mid.height);
      const c = cv.getContext("2d")!;
      c.globalCompositeOperation = "source-over";
      c.globalAlpha = 1;
      c.imageSmoothingEnabled = true;
      c.imageSmoothingQuality = "high";
      c.drawImage(mid, 0, 0, W, H);
      c.globalCompositeOperation = "lighter";
      c.globalAlpha = 0.88 + 0.12 * Math.sin(t * 0.7);
      c.drawImage(sprite.fig, 0, 0);
      c.globalAlpha = 1;
      // threads from each reading to its place on the body
      if (!nar) {
        const cr = cv.getBoundingClientRect(), ux = W / cr.width, uy = H / cr.height;
        A.forEach((a, i) => {
          const el = els.current[a.id];
          if (!el) return;
          const er = el.getBoundingClientRect();
          const { x: bx, y: by, p, col } = pts[i], q = Math.min(1, p);
          const ax = ((a.side === "l" ? er.right : er.left) - cr.left) * ux + (a.side === "l" ? 6 : -6) * sc;
          const ay = (er.top + 30 - cr.top) * uy;
          const me = on === a.id, dim = on && !me ? 0.25 : 1;
          const k1x = ax + (bx - ax) * 0.45, k2x = bx + (ax - bx) * 0.25;
          c.strokeStyle = rgba(col, (0.18 + 0.32 * q) * dim * (me ? 1.6 : 1));
          c.lineWidth = sc * (0.8 + 1.2 * q);
          if (p < 0.75) { c.setLineDash([6 * sc, 7 * sc]); c.lineDashOffset = -t * 14 * sc; } else c.setLineDash([]);
          c.beginPath();
          c.moveTo(ax, ay);
          c.bezierCurveTo(k1x, ay, k2x, by, bx, by);
          c.stroke();
          c.setLineDash([]);
          const u = (((t * (0.12 + 0.25 * q) + i * 0.29) % 1) + 1) % 1, v = 1 - u;
          const px = v * v * v * ax + 3 * v * v * u * k1x + 3 * v * u * u * k2x + u * u * u * bx;
          const py = v * v * v * ay + 3 * v * v * u * ay + 3 * v * u * u * by + u * u * u * by;
          const rr = 7 * sc * (0.6 + q), fade = Math.sin(u * Math.PI) * dim;
          const gl = c.createRadialGradient(px, py, 0, px, py, rr);
          gl.addColorStop(0, `rgba(255,255,255,${(0.9 * fade).toFixed(3)})`);
          gl.addColorStop(0.4, rgba(col, 0.6 * fade));
          gl.addColorStop(1, rgba(col, 0));
          c.fillStyle = gl;
          c.fillRect(px - rr, py - rr, rr * 2, rr * 2);
        });
      }
      // the channel up the spine
      const [rx0, ry0] = P(0, CHAKRAS.root.y), [, ry1] = P(0, CHAKRAS.crown.y);
      const ch = c.createLinearGradient(0, ry0, 0, ry1);
      [...CHAKRA_ORDER].reverse().forEach((id, j) => ch.addColorStop(j / 6, rgba(CHAKRAS[id].color, 0.45)));
      c.strokeStyle = ch;
      c.lineWidth = 2 * sc;
      c.beginPath();
      c.moveTo(rx0, ry0);
      c.lineTo(rx0, ry1);
      c.stroke();
      const up = (t * 0.22) % 1, upY = ry0 + (ry1 - ry0) * up, ur = 14 * sc;
      const ug = c.createRadialGradient(rx0, upY, 0, rx0, upY, ur);
      ug.addColorStop(0, `rgba(255,255,255,${(0.8 * Math.sin(up * Math.PI)).toFixed(3)})`);
      ug.addColorStop(1, "rgba(255,255,255,0)");
      c.fillStyle = ug;
      c.fillRect(rx0 - ur, upY - ur, ur * 2, ur * 2);
      // a turning wheel at each chakra
      CHAKRA_ORDER.forEach((id, j) => {
        const { color: col, y: fy, petals } = CHAKRAS[id];
        const mine = A.filter((a) => a.chakra === id);
        if (!mine.length) return;
        const p = mine.reduce((s, a) => s + (amp.get(a.id) || 0), 0) / mine.length / 100, q = Math.min(1.1, p);
        const me = mine.some((a) => a.id === on), dim = on && !me ? 0.35 : 1;
        const [x, y] = P(0, fy);
        const r = sc * (13 + 11 * q) * (me ? 1.25 : 1);
        const spin = t * (0.15 + 0.35 * q) * (j % 2 ? -1 : 1);
        const flick = p < 0.75 ? 0.55 + 0.35 * Math.abs(Math.sin(t * 2.7 + j * 2)) : 1;
        const n = Math.max(6, petals);
        for (let k2 = 0; k2 < n; k2++) {
          const ang = spin + (k2 * Math.PI * 2) / n;
          const px = x + Math.cos(ang) * r, py = y + Math.sin(ang) * r * 0.92, pr = sc * (2.2 + 2 * q);
          const pg = c.createRadialGradient(px, py, 0, px, py, pr * 2);
          pg.addColorStop(0, rgba(col, 0.9 * flick * dim));
          pg.addColorStop(1, rgba(col, 0));
          c.fillStyle = pg;
          c.fillRect(px - pr * 2, py - pr * 2, pr * 4, pr * 4);
        }
        c.strokeStyle = rgba(col, 0.45 * flick * dim);
        c.lineWidth = 1.2 * sc;
        c.beginPath();
        c.arc(x, y, r * 0.62, 0, Math.PI * 2);
        c.stroke();
        if (p > 1.3) {
          const ph = (t * 0.45 + j * 0.2) % 1;
          c.strokeStyle = rgba(col, (1 - ph) * 0.6 * dim);
          c.lineWidth = 1.5 * sc;
          c.beginPath();
          c.arc(x, y, r * (1 + ph * 2.2), 0, Math.PI * 2);
          c.stroke();
        }
      });
      // each area's own light inside its chakra
      A.forEach((a, i) => {
        const { x, y, p, col } = pts[i], q = Math.min(1.1, p);
        const me = on === a.id, dim = on && !me ? 0.35 : 1;
        const flick = p < 0.75 ? 0.5 + 0.4 * Math.abs(Math.sin(t * 3.1 + i * 2)) : 1;
        const r = sc * (4 + 5 * q) * (me ? 1.35 : 1);
        const g = c.createRadialGradient(x, y, 0, x, y, r * 2.2);
        g.addColorStop(0, `rgba(255,255,255,${(0.95 * flick * dim).toFixed(3)})`);
        g.addColorStop(0.3, rgba(col, 0.85 * flick * dim));
        g.addColorStop(1, rgba(col, 0));
        c.fillStyle = g;
        c.fillRect(x - r * 2.2, y - r * 2.2, r * 4.4, r * 4.4);
      });
      // rising motes of light
      for (const mo of motes) {
        const yy = (((mo.y - t * mo.sp) % 1) + 1) % 1;
        const [x, y] = P(mo.x * (0.6 + 0.4 * yy), yy * 1.02 - 0.02);
        const tw = Math.max(0, Math.sin(t * 1.3 + mo.ph));
        const b = tw * tw * (0.35 + 0.65 * lit) * Math.sin(yy * Math.PI);
        if (b < 0.05) continue;
        const len = 3.5 * sc * mo.s * (0.6 + b);
        c.strokeStyle = `rgba(255,250,240,${(0.8 * b).toFixed(3)})`;
        c.lineWidth = Math.max(1, 0.8 * sc);
        c.beginPath();
        c.moveTo(x - len, y);
        c.lineTo(x + len, y);
        c.moveTo(x, y - len);
        c.lineTo(x, y + len);
        c.stroke();
      }
      c.globalCompositeOperation = "source-over";
      const tg = c.createLinearGradient(0, 0, 0, 170 * sc);
      tg.addColorStop(0, "rgba(14,6,24,.45)");
      tg.addColorStop(1, "rgba(14,6,24,0)");
      c.fillStyle = tg;
      c.fillRect(0, 0, W, 170 * sc);
      c.globalCompositeOperation = "overlay";
      c.globalAlpha = 0.13;
      const pat = c.createPattern(grain, "repeat");
      if (pat) {
        c.save();
        c.translate(-Math.random() * 180, -Math.random() * 180);
        c.fillStyle = pat;
        c.fillRect(0, 0, W + 180, H + 180);
        c.restore();
      }
      c.globalAlpha = 1;
      c.globalCompositeOperation = "source-over";
    };
    const tick = (ms: number) => {
      draw(ms / 1000);
      if (!reduce) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    // With reduced motion there is one still frame: draw it again when the data or the size changes.
    redraw.current = reduce ? () => requestAnimationFrame(tick) : null;
    const ro = reduce ? new ResizeObserver(() => requestAnimationFrame(tick)) : null;
    ro?.observe(cv);
    return () => {
      cancelAnimationFrame(raf);
      ro?.disconnect();
      redraw.current = null;
    };
  }, []);

  const reading = (a: CenterArea) => {
    const col = CHAKRAS[a.chakra].color;
    const me = sel === a.id;
    return (
      <button
        key={a.id}
        type="button"
        className={`ctr-co${me ? " is-on" : ""}${sel && !me ? " is-dim" : ""}`}
        ref={(el) => { els.current[a.id] = el; }}
        aria-pressed={me}
        onClick={() => setSel(me ? "" : a.id)}
      >
        <span className="ctr-co-row">
          <span
            className="ctr-ring"
            aria-hidden="true"
            style={{ background: `conic-gradient(${col} ${a.pct}%, rgba(255,255,255,.14) 0)` }}
          />
          <span className="ctr-co-txt">
            <span className="ctr-co-name">{a.name}</span>
            <span className="ctr-co-meta">
              <span style={{ color: col }}>{CHAKRAS[a.chakra].name}</span> · {a.status}
              {a.goal ? ` · ${a.goal}` : ""}
            </span>
          </span>
        </span>
        <span className="ctr-dots" aria-label={`Something done here on ${a.days.filter(Boolean).length} of the last 7 days`}>
          {a.days.map((hit, i) => (
            <span key={i} style={hit ? { background: col, boxShadow: `0 0 6px ${col}` } : undefined} />
          ))}
        </span>
        <span className={`ctr-fact${a.warn ? " is-warn" : ""}`}>{a.fact}</span>
      </button>
    );
  };

  const late = overdue.length;
  return (
    <section ref={boxRef} className={`ctr${narrow ? " is-narrow" : ""}`} aria-label="Center: how each part of your life is doing">
      <canvas
        ref={cvRef}
        className="ctr-cv"
        role="img"
        aria-label="You, drawn in light, with seven chakras along your spine. Each life area sits in a chakra, bright where it's going well and faint where it needs you."
      />
      <div className="ctr-top">
        <div className="ctr-head">
          <p className="ctr-sum">{centerSummary(areas, win)}</p>
          <div className="ctr-pills">
            <span>{doneToday} done today</span>
            {late ? <span className="is-warn">{late} overdue {late === 1 ? "bill" : "bills"}</span> : null}
          </div>
        </div>
        <div className="ctr-win" role="group" aria-label="Time window">
          {WINDOWS.map(([id, label]) => (
            <button key={id} type="button" aria-pressed={win === id} onClick={() => setWin(id)}>
              {label}
            </button>
          ))}
        </div>
      </div>
      <div className="ctr-figspace" aria-hidden="true" />
      <div className="ctr-col ctr-col-l">{areas.filter((a) => a.side === "l").map(reading)}</div>
      <div className="ctr-col ctr-col-r">{areas.filter((a) => a.side === "r").map(reading)}</div>
    </section>
  );
}
