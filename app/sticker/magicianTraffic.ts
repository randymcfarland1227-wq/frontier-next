/**
 * The Magician's sky traffic (Randy 2026-12-30: "there is no movement or animation behind it").
 * Every so often something from his card crosses the world behind the page: the card itself, turning slowly in the
 * air with gold light trailing it; one of the four tools from his table (wand, cup, sword, pentacle) drifting past;
 * a gust of his roses tumbling past; a spell of gold sparks sweeping an arc.
 * Every piece is cut from Pamela Colman Smith's 1909 cards (public/themes/CREDITS.txt).
 * Each piece is one element moved by the browser's own animator (transform and opacity only), so it glides.
 * Decorative: aria-hidden, no pointer events. Reduced motion sends nothing.
 */

export type MageKind = "header" | "page";

const base = () => (import.meta as ImportMeta & { env?: { BASE_URL?: string } }).env?.BASE_URL ?? "/";
const art = (n: string) => `${base()}themes/magician-${n}.webp`;
const reduced = () => typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;
const rnd = (a: number, b: number) => a + Math.random() * (b - a);

function el(cls: string, parent: HTMLElement, css: Partial<CSSStyleDeclaration> = {}) {
  const d = document.createElement("i");
  d.className = cls;
  Object.assign(d.style, css);
  parent.appendChild(d);
  return d;
}

function pic(n: string, cls: string, w: number, parent: HTMLElement, css: Partial<CSSStyleDeclaration> = {}) {
  const i = new Image();
  i.src = art(n);
  i.alt = "";
  i.decoding = "async";
  i.draggable = false;
  i.className = cls;
  Object.assign(i.style, { width: `${w}px`, ...css });
  parent.appendChild(i);
  return i;
}

type Trip = { box: HTMLElement; ms: number };

/** The four tools from the Aces, with each picture's width over its height. */
const TOOLS: [string, number][] = [
  ["wand", 146 / 300],
  ["cup", 172 / 300],
  ["sword", 250 / 300],
  ["pentacle", 1],
];
let tools = Math.floor(Math.random() * TOOLS.length);

export function mountMagicianTraffic(host: HTMLElement, night: boolean, kind: MageKind): () => void {
  if (reduced()) return () => {};
  const lane = el("mg-window", host);
  const timers = new Set<number>();
  let gone = false;
  const later = (ms: number, fn: () => void) => {
    const id = window.setTimeout(() => {
      timers.delete(id);
      if (!gone) fn();
    }, ms);
    timers.add(id);
  };
  const box = () => ({ W: lane.clientWidth, H: lane.clientHeight });
  const head = kind === "header";

  /** A gentle arc from one side to the other: start, a high (or low) middle, end. */
  const arc = (w: number, h: number, pxPerSec: number, toRight: boolean, y0: number, lift: number): Trip => {
    const { W } = box();
    const b = el("mg-fly", lane);
    const a = toRight ? -w - 30 : W + 30, z = toRight ? W + 30 : -w - 30;
    const ms = (Math.abs(z - a) / pxPerSec) * 1000;
    const mid = (a + z) / 2;
    b.animate(
      [
        { transform: `translate3d(${a}px,${y0}px,0)` },
        { transform: `translate3d(${mid}px,${y0 - lift}px,0)`, offset: 0.5 },
        { transform: `translate3d(${z}px,${y0 + lift * 0.3}px,0)` },
      ],
      { duration: ms, easing: "linear", fill: "both" },
    );
    b.style.height = `${h}px`;
    return { box: b, ms };
  };

  /** Gold light shed behind a moving piece: little motes that rise and fade where it passed. */
  const motes = (b: HTMLElement, w: number, h: number, ms: number, n: number, toRight: boolean) => {
    for (let i = 0; i < n; i++) {
      const m = el("mg-mote", b, { left: `${toRight ? rnd(-10, w * 0.3) : rnd(w * 0.7, w + 10)}px`, top: `${rnd(h * 0.15, h * 0.85)}px` });
      const drift = toRight ? -rnd(30, 90) : rnd(30, 90);
      m.animate(
        [
          { opacity: 0, transform: "translate3d(0,0,0) scale(.4)" },
          { opacity: 1, transform: `translate3d(${drift * 0.3}px,-6px,0) scale(1)`, offset: 0.2 },
          { opacity: 0, transform: `translate3d(${drift}px,${rnd(-30, 10)}px,0) scale(.3)` },
        ],
        { duration: rnd(1400, 2400), delay: rnd(0, ms), iterations: 1, easing: "ease-out", fill: "both" },
      );
    }
  };

  const trips: Record<string, () => Trip> = {
    /** The card itself, conjured: it crosses on an arc, turning once in the air. */
    card() {
      const { H } = box();
      const h = head ? Math.min(78, H * 0.55) : rnd(150, 210), w = h * (795 / 1300), right = Math.random() < 0.5;
      const y0 = head ? H * 0.5 - h / 2 + rnd(-4, 4) : rnd(H * 0.22, H * 0.55);
      const t = arc(w, h, head ? 46 : 64, right, y0, head ? rnd(4, 10) : rnd(50, 120));
      const turn = el("mg-turn", t.box, { width: `${w}px`, height: `${h}px` });
      pic("card", "mg-card", w, turn, { height: `${h}px` });
      // the back of the card: his violet night with the gold ∞, so the turn never shows the picture mirrored
      el("mg-lemn", el("mg-back", turn));
      turn.animate(
        [
          { transform: `rotate(${right ? -8 : 8}deg) rotateY(0deg)` },
          { transform: `rotate(0deg) rotateY(${right ? 180 : -180}deg)`, offset: 0.5 },
          { transform: `rotate(${right ? 7 : -7}deg) rotateY(${right ? 360 : -360}deg)` },
        ],
        { duration: t.ms, easing: "ease-in-out", fill: "both" },
      );
      motes(t.box, w, h, t.ms, head ? 10 : 18, right);
      return t;
    },
    /** One of the four tools on his table, the four Aces of the same deck, drifting across upright and rocking gently. */
    tool() {
      const { H } = box(), right = Math.random() < 0.5;
      const [n, ratio] = TOOLS[tools++ % TOOLS.length];
      const disc = ratio === 1;
      const h = head ? Math.min(disc ? 40 : 58, H * 0.6) : disc ? rnd(84, 112) : rnd(130, 175), w = h * ratio;
      const y0 = head ? H * 0.5 - h / 2 + rnd(-6, 6) : rnd(H * 0.18, H * 0.5);
      const t = arc(w, h, head ? 40 : 56, right, y0, head ? rnd(3, 8) : rnd(40, 100));
      const tip = pic(`fly-${n}`, "mg-suit", w, t.box, { height: `${h}px` });
      const lean = disc ? 0 : right ? 10 : -10;
      tip.animate(
        disc
          ? [{ transform: "rotate(0deg)" }, { transform: `rotate(${right ? 200 : -200}deg)` }]
          : [{ transform: `rotate(${lean}deg)` }, { transform: `rotate(${-lean * 0.6}deg)`, offset: 0.5 }, { transform: `rotate(${lean}deg)` }],
        { duration: t.ms, easing: "ease-in-out", fill: "both" },
      );
      motes(t.box, w, h, t.ms, head ? 8 : 14, right);
      return t;
    },
    /** A gust of roses from his arbour tumbling past. */
    roses() {
      const { W, H } = box(), right = Math.random() < 0.6;
      const b = el("mg-fly", lane);
      const n = head ? 5 : Math.round(rnd(6, 9));
      let longest = 0;
      for (let i = 0; i < n; i++) {
        const s = head ? rnd(28, 40) : rnd(38, 62);
        const r = pic(Math.random() < 0.5 ? "fly-rose" : "fly-rose-2", "mg-rose", s, b, { position: "absolute", left: "0", top: "0" });
        const y = head ? rnd(H * 0.1, H * 0.8) : rnd(H * 0.08, H * 0.7), fall = head ? rnd(-6, 10) : rnd(60, 220);
        const a = right ? -s - rnd(20, 260) : W + rnd(20, 260), z = right ? W + 40 : -s - 40;
        const ms = (Math.abs(z - a) / (head ? rnd(55, 80) : rnd(80, 130))) * 1000;
        longest = Math.max(longest, ms);
        const spin = rnd(260, 620) * (Math.random() < 0.5 ? -1 : 1);
        r.animate(
          [
            { transform: `translate3d(${a}px,${y}px,0) rotate(0deg)` },
            { transform: `translate3d(${(a + z) / 2}px,${y + fall * 0.35 + rnd(-30, 30)}px,0) rotate(${spin / 2}deg)`, offset: 0.5 },
            { transform: `translate3d(${z}px,${y + fall}px,0) rotate(${spin}deg)` },
          ],
          { duration: ms, delay: i * rnd(250, 700), easing: "ease-in-out", fill: "both" },
        );
      }
      return { box: b, ms: longest + n * 700 };
    },
    /** A spell: a ribbon of gold sparks sweeping one arc across the sky, then gone. */
    spell() {
      const { W, H } = box(), right = Math.random() < 0.5;
      const b = el("mg-fly", lane);
      const y = head ? H * rnd(0.3, 0.6) : H * rnd(0.15, 0.4), lift = head ? 12 : rnd(60, 140), ms = head ? 5200 : 7000;
      for (let i = 0; i < (head ? 14 : 26); i++) {
        const m = el("mg-mote", b, { left: "0", top: "0" });
        const k = i * 70, a = right ? -20 : W + 20, z = right ? W + 20 : -20;
        m.animate(
          [
            { opacity: 0, transform: `translate3d(${a}px,${y}px,0) scale(.5)` },
            { opacity: 1, transform: `translate3d(${(a + z) / 2}px,${y - lift}px,0) scale(${1.2 - i * 0.03})`, offset: 0.5 },
            { opacity: 0, transform: `translate3d(${z}px,${y + lift * 0.2}px,0) scale(.4)` },
          ],
          { duration: ms, delay: k, easing: "ease-in-out", fill: "both" },
        );
      }
      return { box: b, ms: ms + 2000 };
    },
  };

  let seen = true;
  const eye = new IntersectionObserver(([e]) => {
    seen = e.isIntersecting;
  });
  eye.observe(host);
  const order = night ? ["card", "tool", "roses", "spell", "tool", "roses"] : ["roses", "tool", "card", "roses", "tool", "spell"];
  let turn = Math.floor(Math.random() * order.length);
  const send = () => {
    if (document.hidden || !seen || !host.isConnected || lane.clientWidth < 40) return later(4000, send);
    const t = trips[order[turn++ % order.length]]();
    later(t.ms, () => t.box.remove());
    later(t.ms * (head ? 0.85 : 1) + (head ? rnd(6000, 14000) : rnd(14000, 30000)), send);
  };
  later(head ? 1500 : 5000, send);

  return () => {
    gone = true;
    eye.disconnect();
    timers.forEach((id) => window.clearTimeout(id));
    lane.remove();
  };
}
