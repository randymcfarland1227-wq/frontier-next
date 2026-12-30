/**
 * Mission liftoff's sky traffic (Randy 2026-12-30: "there's not any kind of animation or movement in the background…
 * a Santa ship would fly through every so often").
 * Every so often something real from the 1960s programme crosses the sky. Night: the Apollo command ship, the Eagle,
 * the two of them closing to dock, a Gemini with Ed White on his gold tether, satellites and shooting stars, under
 * the Moon in tonight's real phase. Day: Navy recovery helicopter 66, a capsule under its three parachutes, and a pair
 * of chase-plane contrails. All cut from NASA photographs (public/themes/CREDITS.txt).
 * Each craft is one element moved by the browser's own animator (transform only), so it glides instead of stepping.
 * Decorative: aria-hidden, no pointer events. Reduced motion keeps the stars and Moon and sends no traffic.
 */
import { liftoffUrl, token } from "./liftoffScene";

export type SkyKind = "header" | "clock" | "page";

const art = (n: string) => liftoffUrl(`liftoff-fly-${n}.webp`);
const reduced = () => typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;
const rnd = (a: number, b: number) => a + Math.random() * (b - a);

function el(cls: string, parent: HTMLElement, css: Partial<CSSStyleDeclaration> = {}) {
  const d = document.createElement("i");
  d.className = cls;
  Object.assign(d.style, css);
  parent.appendChild(d);
  return d;
}

function sprite(n: string, w: number, parent: HTMLElement, css: Partial<CSSStyleDeclaration> = {}) {
  const i = new Image();
  i.src = art(n);
  i.alt = "";
  i.decoding = "async"; // it starts off screen, so it never holds up a scroll
  i.draggable = false;
  i.className = `mlt-${n}`;
  Object.assign(i.style, { width: `${w}px`, ...css });
  parent.appendChild(i);
  return i;
}

/** 0 = new, .5 = full, from a known new moon (6 Jan 2000, 18:14 UTC). */
export function moonPhase(d: Date) {
  const p = ((d.getTime() - Date.UTC(2000, 0, 6, 18, 14)) / 86400000 / 29.530588853) % 1;
  return p < 0 ? p + 1 : p;
}

/** The Apollo 11 photograph of the Moon with tonight's shadow drawn on it. */
function drawMoon(cv: HTMLCanvasElement, size: number) {
  const d = Math.min(window.devicePixelRatio || 1, 2);
  cv.width = cv.height = size * d;
  const c = cv.getContext("2d");
  if (!c) return;
  const img = new Image();
  img.onload = () => {
    const S = size * d, r = S / 2, p = moonPhase(new Date());
    c.clearRect(0, 0, S, S);
    c.drawImage(img, 0, 0, S, S);
    // the unlit part: a half disc plus or minus the ellipse of the terminator
    const k = Math.cos(p * 2 * Math.PI), waxing = p < 0.5;
    c.globalCompositeOperation = "source-atop";
    c.filter = `blur(${S * 0.018}px)`;
    c.fillStyle = token("--ml-moon-dark");
    c.beginPath();
    c.arc(r, r, r * 1.04, Math.PI / 2, -Math.PI / 2, !waxing);
    c.ellipse(r, r, r * Math.abs(k), r * 1.04, 0, -Math.PI / 2, Math.PI / 2, waxing ? k < 0 : k > 0);
    c.fill();
    c.filter = "none";
    c.globalCompositeOperation = "source-over";
  };
  img.src = art("moon");
}

function drawStars(cv: HTMLCanvasElement, W: number, H: number, n: number) {
  const d = Math.min(window.devicePixelRatio || 1, 2);
  cv.width = W * d;
  cv.height = H * d;
  const c = cv.getContext("2d");
  if (!c) return;
  c.scale(d, d);
  const white = token("--ml-star"), blue = token("--ml-star-blue"), warm = token("--ml-star-warm");
  for (let i = 0; i < n; i++) {
    const m = Math.random();
    c.globalAlpha = 0.25 + m * 0.65;
    c.fillStyle = m > 0.86 ? blue : m < 0.1 ? warm : white;
    c.beginPath();
    c.arc(Math.random() * W, Math.random() * H, 0.35 + m * m * 0.85, 0, 6.283);
    c.fill();
  }
}

type Trip = { box: HTMLElement; ms: number };

export function mountTraffic(host: HTMLElement, night: boolean, kind: SkyKind): () => void {
  const still = reduced();
  const timers = new Set<number>();
  let gone = false;
  const later = (ms: number, fn: () => void) => {
    const id = window.setTimeout(() => {
      timers.delete(id);
      if (!gone) fn();
    }, ms);
    timers.add(id);
  };
  // in the header, traffic keeps to the open side: it fades out before it reaches the words
  const lanes = kind === "header" ? el("mlt-lane", host) : host;
  const box = () => ({ W: lanes.clientWidth, H: host.clientHeight });

  // ── what is always there ──
  let sky: HTMLCanvasElement | null = null;
  const paint = () => {
    const W = host.clientWidth, H = host.clientHeight;
    if (sky && W && H) drawStars(sky, W, H, Math.round(Math.min(260, (W * H) / (kind === "header" ? 950 : 1700))));
  };
  if (night) {
    sky = document.createElement("canvas");
    sky.className = "mlt-stars";
    host.insertBefore(sky, host.firstChild);
    paint();
    for (let i = 0; i < 9; i++) el("mlt-twinkle", host, { left: `${rnd(4, 97)}%`, top: `${rnd(6, 90)}%`, animationDelay: `${-rnd(0, 6)}s`, animationDuration: `${rnd(3.5, 7)}s` });
  }
  if (kind === "header" && night) {
    const m = document.createElement("canvas");
    m.className = "mlt-moon";
    host.insertBefore(m, lanes);
    drawMoon(m, 64);
  }
  let rz = 0;
  const onSize = () => {
    window.clearTimeout(rz);
    rz = window.setTimeout(paint, 250);
  };
  window.addEventListener("resize", onSize);

  // ── craft ──
  const cross = (w: number, y0: number, y1: number, pxPerSec: number, toRight: boolean): Trip => {
    const { W } = box();
    const b = el("mlt-craft", lanes);
    const a = toRight ? -w - 20 : W + 20, z = toRight ? W + 20 : -w - 20;
    const ms = (Math.abs(z - a) / pxPerSec) * 1000;
    b.animate([{ transform: `translate3d(${a}px,${y0}px,0)` }, { transform: `translate3d(${z}px,${y1}px,0)` }], { duration: ms, easing: "linear", fill: "both" });
    return { box: b, ms };
  };
  const roll = (n: HTMLElement, from: number, to: number, ms: number) => n.animate([{ transform: `rotate(${from}deg)` }, { transform: `rotate(${to}deg)` }], { duration: ms, easing: "linear", fill: "both" });
  /** Attitude thrusters: two or three short white puffs along the way. */
  const puffs = (b: HTMLElement, at: [number, number][], ms: number) => {
    for (let i = 0; i < 5; i++) {
      const [x, y] = at[i % at.length];
      const p = el("mlt-puff", b, { left: `${x}px`, top: `${y}px` });
      p.animate([{ opacity: 0, transform: "scale(.2)" }, { opacity: 0.85, transform: "scale(.7)", offset: 0.25 }, { opacity: 0, transform: "scale(1.7)" }], { duration: 900, delay: ms * (0.14 + i * 0.16), easing: "ease-out", fill: "both" });
    }
  };

  const size = () => (kind === "header" ? 92 : kind === "clock" ? Math.min(170, box().H * 0.52) : 230);
  const lane = (h: number) => {
    const { H } = box();
    if (kind === "header") return [H * 0.42 - h / 2 + rnd(-6, 8), H * 0.42 - h / 2 + rnd(-8, 6)];
    if (kind === "clock") {
      // between the greeting and the day's name, so nothing ever passes behind a word
      const hi = H * 0.12, lo = Math.max(hi, H * 0.66 - h);
      return Math.random() < 0.5 ? [hi, lo] : [lo, hi];
    }
    const y = rnd(H * 0.24, H * 0.6);
    return [y, y - rnd(40, 170)];
  };
  const pace = () => (kind === "header" ? 42 : kind === "clock" ? 40 : 52);

  const nightTrips: Record<string, () => Trip> = {
    csm() {
      const s = size(), [a, z] = lane(s), t = cross(s, a, z, pace(), Math.random() < 0.5);
      roll(sprite("csm", s, t.box), rnd(-30, 10), rnd(50, 110), t.ms);
      puffs(t.box, [[-2, s * 0.45], [s - 10, s * 0.5]], t.ms);
      return t;
    },
    lm() {
      const s = size() * 1.05, [a, z] = lane(s * 0.92), t = cross(s, a, z, pace(), false);
      roll(sprite("lm", s, t.box), 14, -22, t.ms);
      puffs(t.box, [[s * 0.1, s * 0.3], [s * 0.72, s * 0.18]], t.ms);
      return t;
    },
    /** Eagle comes home: the lander closes the last stretch to the command ship as they cross together. */
    dock() {
      const s = size(), gap = s * 1.9, [a, z] = lane(s), t = cross(s * 2 + gap, a, z, pace(), true);
      const eagle = el("mlt-part", t.box);
      sprite("lm", s * 0.9, eagle, { transform: "rotate(-14deg)" });
      eagle.animate([{ transform: "translate3d(0,6px,0)" }, { transform: `translate3d(${gap + s * 0.22}px,0,0)`, offset: 0.72, easing: "ease-out" }, { transform: `translate3d(${gap + s * 0.22}px,0,0)` }], { duration: t.ms, easing: "ease-in-out", fill: "both" });
      sprite("csm", s, t.box, { position: "absolute", left: `${s + gap}px`, top: "0", transform: "rotate(-64deg)" });
      puffs(t.box, [[s + gap - 12, s * 0.4]], t.ms);
      return t;
    },
    /** Ed White, 3 June 1965: twenty-three minutes outside on a gold line, trailing a Gemini. */
    walk() {
      const s = size() * 1.06, w = s * 0.79, cord = s * 1.15, [a, z] = lane(s), t = cross(w + cord + s * 0.86, a, z, pace() * 0.86, true);
      const NS = "http://www.w3.org/2000/svg", v = document.createElementNS(NS, "svg");
      v.setAttribute("class", "mlt-cord");
      v.setAttribute("width", String(cord + s * 0.2));
      v.setAttribute("height", String(s));
      v.style.left = `${w - s * 0.02}px`;
      const y = s * 0.625, d = (k: number) => `M0 ${y} C ${cord * 0.3} ${y + s * 0.24 * k}, ${cord * 0.62} ${y - s * 0.42 * k}, ${cord + s * 0.12} ${s * 0.46}`;
      for (const cls of ["is-dark", "is-gold"]) {
        const p = document.createElementNS(NS, "path");
        p.setAttribute("class", cls);
        p.setAttribute("d", d(1));
        p.animate([{ d: `path("${d(1)}")` }, { d: `path("${d(0.35)}")` }] as Keyframe[], { duration: 7000, direction: "alternate", iterations: Infinity, easing: "ease-in-out" });
        v.appendChild(p);
      }
      t.box.appendChild(v);
      sprite("eva", w, t.box, { position: "absolute", left: "0", top: "0" });
      const g = sprite("gemini", s * 0.86, t.box, { position: "absolute", left: `${w + cord}px`, top: `${s * 0.04}px` });
      g.animate([{ transform: "rotate(-5deg)" }, { transform: "rotate(5deg)" }], { duration: 9000, direction: "alternate", iterations: Infinity, easing: "ease-in-out" });
      return t;
    },
    gemini() {
      const s = size() * 0.94, [a, z] = lane(s), t = cross(s, a, z, pace(), false);
      roll(sprite("gemini", s, t.box), -12, 26, t.ms);
      puffs(t.box, [[-6, s * 0.4], [s * 0.4, s - 6]], t.ms);
      return t;
    },
  };

  const dayTrips: Record<string, () => Trip> = {
    heli() {
      const s = size() * (kind === "header" ? 1.9 : 1.5), h = s * 0.34, [a, z] = lane(h + 14), t = cross(s, a, z, pace() * 1.7, true);
      const bob = el("mlt-part mlt-bob", t.box);
      sprite("heli", s, bob);
      const rotor = el("mlt-rotor", bob, { width: `${s * 1.12}px`, height: `${s * 1.12}px`, left: `${s * 0.704 - s * 0.56}px`, top: `${h * 0.07 - s * 0.56}px` });
      el("mlt-blades", rotor);
      const tail = el("mlt-tail", bob, { width: `${s * 0.17}px`, height: `${s * 0.17}px`, left: `${-s * 0.045}px`, top: `${h * 0.42 - s * 0.085}px` });
      el("mlt-blades", tail);
      return t;
    },
    chutes() {
      const { W, H } = box(), s = kind === "header" ? 132 : size() * 1.25, x = kind === "header" ? W - rnd(440, 475) : W * (Math.random() < 0.5 ? rnd(0.06, 0.2) : rnd(0.7, 0.84));
      const b = el("mlt-craft", lanes), ms = ((H + s * 2) / (kind === "header" ? 13 : 19)) * 1000;
      b.animate([{ transform: `translate3d(${x}px,${-s - 10}px,0)` }, { transform: `translate3d(${x + 46}px,${H + 10}px,0)` }], { duration: ms, easing: "linear", fill: "both" });
      sprite("chutes", s, el("mlt-part mlt-sway", b));
      return { box: b, ms };
    },
    /** Two T-38 chase planes: all you see from the ground is two chalk lines drawing themselves. */
    jets() {
      const { W, H } = box(), b = el("mlt-craft mlt-jets", lanes, { width: `${W * 0.9}px`, left: `${W * 0.1}px`, top: `${H * (kind === "header" ? 0.5 : 0.42)}px` });
      el("mlt-trail", b);
      el("mlt-trail", b);
      return { box: b, ms: 21000 };
    },
  };

  // nothing is sent across a window that has scrolled out of view
  let seen = true;
  const eye = new IntersectionObserver(([e]) => { seen = e.isIntersecting; });
  eye.observe(host);
  const book = night ? nightTrips : dayTrips;
  const order = night ? (kind === "page" ? ["csm", "lm", "gemini"] : ["csm", "walk", "lm", "dock", "gemini"]) : (kind === "page" ? ["heli", "jets"] : ["chutes", "heli", "jets"]);
  // the header and the clock start at different places in the list so they never show the same thing at once
  let turn = Math.floor(Math.random() * order.length);
  const send = () => {
    if (document.hidden || !seen || !host.isConnected || host.clientWidth < 40) return later(4000, send);
    const t = book[order[turn++ % order.length]]();
    later(t.ms, () => t.box.remove());
    later(t.ms * (kind === "header" ? 0.8 : 1) + (kind === "page" ? rnd(26000, 48000) : rnd(5000, 13000)), send);
  };
  // small things, night only: a satellite now and then, and shooting stars
  const satellite = () => {
    const { W, H } = box(), s = el("mlt-sat", lanes), y = rnd(0.1, 0.7) * H, right = Math.random() < 0.5;
    const ms = rnd(24000, 34000);
    s.animate([{ transform: `translate3d(${right ? -6 : W + 6}px,${y}px,0)` }, { transform: `translate3d(${right ? W + 6 : -6}px,${y + rnd(-30, 30)}px,0)` }], { duration: ms, easing: "linear", fill: "both" });
    later(ms, () => s.remove());
    later(ms + rnd(8000, 26000), satellite);
  };
  const meteor = () => {
    const { W, H } = box(), m = el("mlt-meteor", lanes, { left: `${rnd(0.35, 0.95) * W}px`, top: `${rnd(0, 0.35) * H}px` });
    m.animate([{ opacity: 0, transform: "rotate(158deg) translate3d(0,0,0) scaleX(.2)" }, { opacity: 1, transform: "rotate(158deg) translate3d(70px,0,0) scaleX(1)", offset: 0.35 }, { opacity: 0, transform: "rotate(158deg) translate3d(230px,0,0) scaleX(.7)" }], { duration: 950, easing: "ease-out", fill: "both" });
    later(1000, () => m.remove());
    later(rnd(9000, 24000), meteor);
  };
  if (!still) {
    later(kind === "header" ? 1200 : kind === "clock" ? 2600 : 9000, send);
    if (night) {
      later(rnd(2000, 7000), satellite);
      later(rnd(3500, 9000), meteor);
    }
  }

  return () => {
    gone = true;
    eye.disconnect();
    timers.forEach((id) => window.clearTimeout(id));
    window.clearTimeout(rz);
    window.removeEventListener("resize", onSize);
    host.innerHTML = "";
  };
}
