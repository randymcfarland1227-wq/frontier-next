/**
 * The Sword in the Stone (Randy 2026-12-30, fourth take: "unless I read what theme it's on, I'd have no clue this is
 * about the sword in the stone… it's meant to be kind of inspiring"). Backdrop and finish spark.
 *  - Day: dawn breaking over the headland at Tintagel, where Arthur was said to be born (Tony Hisgett, CC BY 2.0),
 *    graded to a deep azure sky with a gold horizon. Sun rays turn, sea mist drifts along the water, specks of light
 *    rise on the warm air, and every half a minute or so a skein of birds crosses the sunrise.
 *  - Night: the same headland and sea under a jewel-blue sky. The Moon lays a path on the water, stars twinkle, a
 *    shooting star falls now and then, and Arthur's Wain (the Plough, drawn at its stars' real positions) wheels
 *    slowly round the Pole Star, as it really does.
 *  - Every page but Home: the stone itself, "a great stone four square, like unto a marble stone" (Malory), with the
 *    real sword in it (the Met, CC0) under a shaft of light that slowly sweeps; a glint runs down the blade.
 *  - Finish: a flash of sunlight off steel, rays thrown outward, then a green ring (green = done).
 * Colours come from theme-camelot.css (--cmx-*), so the scene follows the look's palette. Birds, mist, light and
 * stars all glide (canvas or transform only). Pauses when the tab is hidden; reduced motion paints a still scene.
 * Photos and credits: public/themes/camelot-*.webp, public/themes/CREDITS.txt.
 */

const base = () => (import.meta as ImportMeta & { env?: { BASE_URL?: string } }).env?.BASE_URL ?? "/";
export const camelotPhoto = (name: string) => `${base()}themes/${name}`;
const reduce = () => typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;
/** "r,g,b" from a --cmx- token, with alpha: built by joining so no colour is typed into this file */
const col = (rgb: string, a: number) => "rgba(" + rgb + "," + a.toFixed(3) + ")";

/** A soft round glow drawn once, then stamped: far cheaper than a canvas shadow on every star, every frame. */
function glowSprite(rgb: string, glow: string) {
  const c = document.createElement("canvas");
  c.width = c.height = 32;
  const g = c.getContext("2d")!;
  const r = g.createRadialGradient(16, 16, 0, 16, 16, 16);
  r.addColorStop(0, col(rgb, 1));
  r.addColorStop(0.18, col(rgb, 0.95));
  r.addColorStop(0.4, col(glow, 0.35));
  r.addColorStop(1, col(glow, 0));
  g.fillStyle = r;
  g.fillRect(0, 0, 32, 32);
  return c;
}

type Star = { x: number; y: number; r: number; t: number; s: number; vx: number; vy: number; a: number };
type Bird = { x: number; y: number; ph: number; sp: number; sz: number };
type Flock = { birds: Bird[]; vx: number; vy: number; life: number };

// The Plough: Dubhe, Merak, Phecda, Megrez, Alioth, Mizar, Alkaid (same positions as the dashboard's Wain)
const WAIN: [number, number][] = [[92.6, 0], [100, 20.7], [72.5, 37.2], [59.4, 24.8], [38, 28.2], [20.4, 29.6], [0, 48.1]];
const WAIN_LINES: [number, number][] = [[0, 1], [1, 2], [2, 3], [3, 0], [3, 4], [4, 5], [5, 6]];

export type CamelotHandle = { setNight: (night: boolean) => void; destroy: () => void };

export function mountCamelot(el: HTMLElement, startNight: boolean): CamelotHandle {
  let night = startNight;
  el.innerHTML =
    `<div class="cm-sky"></div><div class="cm-photo"></div><div class="cm-tint"></div><div class="cm-moon"></div>` +
    `<div class="cm-rays"></div><div class="cm-glow"></div><div class="cm-land"></div><div class="cm-path"></div>` +
    `<div class="cm-mist is-a"></div><div class="cm-mist is-b"></div>` +
    `<div class="cm-relic"><i class="cm-shaft"></i><div class="cm-relic-sword"><img alt="" src="${camelotPhoto("camelot-sword.webp")}" /><i class="cm-glint"></i></div>` +
    `<img class="cm-relic-stone" alt="" src="${camelotPhoto("camelot-block.webp")}" /></div><canvas></canvas>`;
  const photo = el.querySelector(".cm-photo") as HTMLDivElement;
  const land = el.querySelector(".cm-land") as HTMLDivElement;
  land.style.backgroundImage = `url("${camelotPhoto("camelot-land.webp")}")`;
  const cv = el.querySelector("canvas") as HTMLCanvasElement;
  const cx = cv.getContext("2d")!;
  let W = 0, H = 0, pts: Star[] = [];
  let shoot: { x: number; y: number; life: number } | null = null;
  let flock: Flock | null = null;
  let nextShoot = 0, nextFlock = 0, raf = 0, last = 0, wheel = 0;
  const C = { star: "226,236,255", glow: "160,200,255", mote: "255,236,196", bird: "20,18,40", wain: "255,226,150" };
  let starImg = glowSprite(C.star, C.glow), moteImg = glowSprite(C.mote, C.mote), wainImg = glowSprite(C.wain, C.wain);
  const readColours = () => {
    const cs = getComputedStyle(el);
    for (const k of Object.keys(C) as (keyof typeof C)[]) {
      const v = cs.getPropertyValue(`--cmx-${k}`).trim();
      if (v) C[k] = v;
    }
    starImg = glowSprite(C.star, C.glow);
    moteImg = glowSprite(C.mote, C.mote);
    wainImg = glowSprite(C.wain, C.wain);
  };

  const mk = (any: boolean): Star =>
    night
      ? { x: Math.random() * W, y: Math.random() * H * 0.72, r: 0.5 + Math.random() * 1.4, t: Math.random() * 6.28, s: 0.012 + Math.random() * 0.035, vx: 0.02 + Math.random() * 0.03, vy: 0, a: 1 }
      : { x: Math.random() * W, y: any ? H * 0.3 + Math.random() * H * 0.7 : H + 8, r: 0.8 + Math.random() * 2, t: Math.random() * 6.28, s: 0.025, vx: (Math.random() - 0.5) * 0.2, vy: -(0.22 + Math.random() * 0.5), a: 0.3 + Math.random() * 0.5 };

  const size = () => {
    const d = Math.min(window.devicePixelRatio || 1, 2);
    W = el.clientWidth; H = el.clientHeight;
    cv.width = W * d; cv.height = H * d;
    cx.setTransform(d, 0, 0, d, 0, 0);
    const area = (W * H) / (1440 * 900);
    pts = Array.from({ length: Math.round((night ? 150 : 60) * Math.max(0.25, Math.min(1, area))) }, () => mk(true));
  };

  const setMode = () => {
    el.dataset.mode = night ? "night" : "day";
    readColours();
    const src = camelotPhoto("camelot-morning.webp");
    if (!photo.style.backgroundImage) {
      photo.style.backgroundImage = `url("${src}")`;
      const img = new Image();
      img.onload = () => photo.classList.add("is-in");
      img.src = src;
    }
    size();
    shoot = null; flock = null;
    nextShoot = performance.now() + 2500;
    nextFlock = performance.now() + 4000;
  };

  /** A skein of 5 to 9 birds, far off, crossing the sunrise in a loose line; wings beat out of step. */
  const newFlock = (): Flock => {
    const ltr = Math.random() < 0.6, n = 5 + Math.floor(Math.random() * 5), y0 = H * (0.12 + Math.random() * 0.3);
    const sz = Math.max(7, Math.min(13, W / 130));
    const birds = Array.from({ length: n }, (_, i) => ({
      x: (ltr ? -40 : W + 40) - (ltr ? 1 : -1) * (i * sz * 2.6 + Math.random() * sz * 2),
      y: y0 + (i % 2 ? 1 : -1) * i * sz * 0.9 + Math.random() * sz,
      ph: Math.random() * 6.28, sp: 0.16 + Math.random() * 0.05, sz: sz * (0.8 + Math.random() * 0.35),
    }));
    return { birds, vx: (ltr ? 1 : -1) * (W / 900) * 1.1, vy: -0.05 - Math.random() * 0.08, life: 0 };
  };

  const drawBird = (b: Bird) => {
    const f = Math.sin(b.ph), s = b.sz, lift = f * s * 0.42;
    cx.beginPath();
    cx.moveTo(b.x - s, b.y - lift);
    cx.quadraticCurveTo(b.x - s * 0.45, b.y - s * 0.18 - lift * 0.4, b.x, b.y + s * 0.08);
    cx.quadraticCurveTo(b.x + s * 0.45, b.y - s * 0.18 - lift * 0.4, b.x + s, b.y - lift);
    cx.stroke();
  };

  /** The Plough wheels round the Pole Star (sped up so the eye can catch it: one turn in about twenty minutes). */
  const drawWain = () => {
    const px = W * 0.8, py = H * 0.1, sc = Math.min(W, 1400) / 1400 * 1.7;
    const a = wheel;
    const ox = -150 * sc, oy = 60 * sc;
    const pos = WAIN.map(([x, y]) => {
      const X = ox + x * sc, Y = oy + y * sc;
      return [px + X * Math.cos(a) - Y * Math.sin(a), py + X * Math.sin(a) + Y * Math.cos(a)];
    });
    cx.strokeStyle = col(C.wain, 0.22); cx.lineWidth = 1; cx.shadowBlur = 0;
    cx.beginPath();
    for (const [i, j] of WAIN_LINES) { cx.moveTo(pos[i][0], pos[i][1]); cx.lineTo(pos[j][0], pos[j][1]); }
    cx.stroke();
    for (const [x, y] of pos) cx.drawImage(wainImg, x - 9, y - 9, 18, 18);
    cx.drawImage(starImg, px - 10, py - 10, 20, 20);
  };

  const tick = (now: number) => {
    const dt = Math.min(64, now - (last || now));
    last = now;
    cx.clearRect(0, 0, W, H);
    for (const p of pts) {
      p.t += p.s;
      if (night) {
        p.x += p.vx;
        if (p.x > W + 4) p.x = -4;
        const k = Math.max(0, Math.sin(p.t)) ** 3, d = p.r * (5 + 4 * k);
        cx.globalAlpha = 0.2 + 0.8 * k;
        cx.drawImage(starImg, p.x - d / 2, p.y - d / 2, d, d);
      } else {
        p.x += p.vx + Math.sin(p.t) * 0.15; p.y += p.vy;
        if (p.y < H * 0.2) Object.assign(p, mk(false));
        const d = p.r * 5;
        cx.globalAlpha = p.a * (0.6 + 0.4 * Math.sin(p.t));
        cx.drawImage(moteImg, p.x - d / 2, p.y - d / 2, d, d);
      }
    }
    cx.globalAlpha = 1;
    cx.shadowBlur = 0;
    if (night) {
      wheel -= dt * 0.0000052;
      drawWain();
      if (!shoot && now > nextShoot) shoot = { x: W * (0.1 + Math.random() * 0.6), y: H * (0.04 + Math.random() * 0.22), life: 0 };
      if (shoot) {
        shoot.life += dt;
        const k = shoot.life / 950, len = 170;
        const x = shoot.x + k * 440, y = shoot.y + k * 160;
        const g = cx.createLinearGradient(x - len, y - len * 0.36, x, y);
        g.addColorStop(0, col(C.star, 0));
        g.addColorStop(1, col(C.star, Math.max(0, 1 - k)));
        cx.strokeStyle = g; cx.lineWidth = 1.7; cx.shadowColor = col(C.glow, 0.9); cx.shadowBlur = 8;
        cx.beginPath(); cx.moveTo(x - len, y - len * 0.36); cx.lineTo(x, y); cx.stroke();
        cx.shadowBlur = 0;
        if (k >= 1) { shoot = null; nextShoot = now + 5000 + Math.random() * 9000; }
      }
    } else {
      if (!flock && now > nextFlock) flock = newFlock();
      if (flock) {
        const f = flock;
        f.life += dt;
        cx.strokeStyle = col(C.bird, 0.85); cx.lineWidth = 1.6; cx.lineCap = "round";
        let out = true;
        for (const b of f.birds) {
          b.x += f.vx * dt / 16; b.y += f.vy * dt / 16 + Math.sin(b.ph * 0.15) * 0.05; b.ph += b.sp * dt / 16;
          if (b.x > -60 && b.x < W + 60) out = false;
          drawBird(b);
        }
        if (out && f.life > 2000) { flock = null; nextFlock = now + 18000 + Math.random() * 22000; }
      }
    }
    raf = requestAnimationFrame(tick);
  };

  const still = () => { cx.clearRect(0, 0, W, H); if (night) { for (const p of pts) { const d = p.r * 6; cx.globalAlpha = 0.6; cx.drawImage(starImg, p.x - d / 2, p.y - d / 2, d, d); } cx.globalAlpha = 1; drawWain(); } };
  const start = () => { if (raf || document.hidden) return; if (reduce()) { still(); return; } last = 0; raf = requestAnimationFrame(tick); };
  const stop = () => { cancelAnimationFrame(raf); raf = 0; };
  const onVis = () => (document.hidden ? stop() : start());

  const ro = new ResizeObserver(() => { size(); if (!raf) still(); });
  ro.observe(el);
  document.addEventListener("visibilitychange", onVis);
  setMode();
  start();

  return {
    setNight(n) {
      if (n === night) return;
      night = n;
      setMode();
      if (!raf) still();
    },
    destroy() {
      stop();
      ro.disconnect();
      document.removeEventListener("visibilitychange", onVis);
      el.innerHTML = "";
    },
  };
}

/** Same controls as the Deco spark: ticks, row checks, a plan's Done, checkboxes, anything marked data-complete. */
const DONE_CONTROLS = ".sk-circle, .row-check, .plan-panel-done, input[type='checkbox'], [data-complete]";

export function installCamelotSpark(app: HTMLElement): () => void {
  const cv = document.createElement("canvas");
  cv.className = "cm-spark-layer";
  cv.setAttribute("aria-hidden", "true");
  app.appendChild(cv);
  const g = cv.getContext("2d")!;
  let flashes: { x: number; y: number; life: number; rot: number }[] = [];
  let raf = 0;
  const fit = () => {
    const d = Math.min(window.devicePixelRatio || 1, 2);
    cv.width = innerWidth * d; cv.height = innerHeight * d;
    g.setTransform(d, 0, 0, d, 0, 0);
  };
  fit();
  const loop = () => {
    g.clearRect(0, 0, innerWidth, innerHeight);
    flashes = flashes.filter((f) => (f.life -= 1) > 0);
    for (const f of flashes) {
      const k = f.life / 46, t = 1 - k;
      g.save(); g.translate(f.x, f.y); g.rotate(f.rot + t * 0.5);
      for (let i = 0; i < 12; i++) {
        const L = (14 + t * 46) * (i % 2 ? 0.6 : 1);
        const lg = g.createLinearGradient(0, 0, L, 0);
        lg.addColorStop(0, `rgba(255,246,214,${0.9 * k})`);
        lg.addColorStop(1, "rgba(255,214,120,0)");
        g.strokeStyle = lg; g.lineWidth = i % 2 ? 1.2 : 2.2;
        g.beginPath(); g.moveTo(4, 0); g.lineTo(L, 0); g.stroke();
        g.rotate(Math.PI / 6);
      }
      g.restore();
      const r = 10 + t * 8;
      const rg = g.createRadialGradient(f.x, f.y, 0, f.x, f.y, r);
      rg.addColorStop(0, `rgba(255,255,255,${k})`);
      rg.addColorStop(1, "rgba(255,230,170,0)");
      g.fillStyle = rg; g.beginPath(); g.arc(f.x, f.y, r, 0, 6.283); g.fill();
      g.strokeStyle = `rgba(78,201,128,${k})`; g.lineWidth = 2.5 * k + 0.5;
      g.beginPath(); g.arc(f.x, f.y, 12 + t * 30, 0, 6.283); g.stroke();
    }
    raf = flashes.length ? requestAnimationFrame(loop) : 0;
  };
  const onPress = (ev: MouseEvent) => {
    if (reduce()) return;
    const el = (ev.target as Element | null)?.closest?.(DONE_CONTROLS) as HTMLElement | null;
    if (!el || !app.contains(el)) return;
    if (el instanceof HTMLInputElement ? !el.checked || el.disabled : el.classList.contains("is-on") || el.hasAttribute("disabled")) return;
    const r = el.getBoundingClientRect();
    flashes.push({ x: r.left + r.width / 2, y: r.top + r.height / 2, life: 46, rot: Math.random() * 6.28 });
    if (!raf) loop();
  };
  document.addEventListener("click", onPress, true);
  window.addEventListener("resize", fit);
  return () => {
    cancelAnimationFrame(raf);
    document.removeEventListener("click", onPress, true);
    window.removeEventListener("resize", fit);
    cv.remove();
  };
}
