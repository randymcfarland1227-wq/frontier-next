/** a theme colour by name (theme-liftoff.css), for the canvases */
export const token = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

/**
 * Mission liftoff backdrop and the stage-fire spark (Randy 2026-12-30: themes built on real things, not clip art).
 * Night: the Apollo 4 Saturn V on Pad 39A under floodlights (NASA S67-50531), graded to blue hour, with stars,
 * liquid-oxygen vapour peeling off the cold stages and the pad lamps breathing. Day: Apollo 11 clearing the tower
 * (NASA KSC-69PC-393), the engine light pulsing under the smoke and the exhaust cloud rolling out along the pad.
 * The spark fires a rocket stage from the button you finish with: the pale blue J-2 flame with shock diamonds at
 * night (no orange at night), the orange F-1 flame by day. Photos and credits: public/themes/liftoff-*.webp, CREDITS.txt.
 * Decorative only: aria-hidden, no pointer events; reduced motion keeps the photo still and the spark off.
 */

export type LiftoffHandle = { setNight: (night: boolean) => void; destroy: () => void };

export const liftoffUrl = (name: string) => `${(import.meta as ImportMeta & { env?: { BASE_URL?: string } }).env?.BASE_URL ?? "/"}themes/${name}`;

type Spot = { x: number; y: number };
// where things sit in each photo (fractions of the image), measured on the graded files
const PHOTO = {
  night: { file: "liftoff-night.webp", w: 2560, h: 1580, posY: 0.62, rocket: { x: 0.497, top: 0.27, base: 0.76 }, lamps: [[0.373, 0.745], [0.714, 0.742], [0.69, 0.8]] as [number, number][] },
  day: { file: "liftoff-day.webp", w: 2560, h: 1488, posY: 0.3, engine: { x: 0.479, y: 0.66 } as Spot, plume: { x: 0.48, y: 0.86 } as Spot },
};

const reduced = () => typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;

type Puff = { fx: number; fy: number; vx: number; vy: number; life: number; max: number; r: number; a: number };

function mountMode(el: HTMLElement, night: boolean): () => void {
  const reduce = reduced();
  const P = night ? PHOTO.night : PHOTO.day;
  el.dataset.mode = night ? "night" : "day";
  el.innerHTML = "";
  const photo = document.createElement("div");
  photo.className = "tpl-photo";
  const src = liftoffUrl(P.file);
  photo.style.backgroundImage = `url("${src}")`;
  el.appendChild(photo);
  const img = new Image();
  img.onload = () => photo.classList.add("is-in");
  img.src = src;
  const cv = document.createElement("canvas");
  el.appendChild(cv);
  const ctx = cv.getContext("2d");
  if (!ctx) return () => {};
  let W = 0, H = 0;
  let map: (fx: number, fy: number) => [number, number, number] = () => [0, 0, 1];
  const size = () => {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = el.clientWidth; H = el.clientHeight;
    cv.width = W * dpr; cv.height = H * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    // same maths as background-size: cover on the photo box (4% wider and 6% taller than the screen)
    const bw = W * 1.04, bh = H * 1.06, bx = -W * 0.02, by = -H * 0.03;
    const s = Math.max(bw / P.w, bh / P.h), iw = P.w * s, ih = P.h * s;
    const ox = bx + (bw - iw) * 0.5, oy = by + (bh - ih) * P.posY;
    map = (fx, fy) => [ox + fx * iw, oy + fy * ih, s];
  };
  size();
  window.addEventListener("resize", size);

  const stars = night
    ? Array.from({ length: 170 }, () => ({ x: Math.random(), y: Math.pow(Math.random(), 1.6) * 0.42, r: Math.random() * 0.9 + 0.25, p: Math.random() * 6.28, sp: 0.4 + Math.random() * 1.4 }))
    : [];
  const vapour: Puff[] = [];
  const spawn = () => {
    if (night) {
      // liquid-oxygen venting: thin white vapour peeling off the cold stages and sinking down the side
      const R = PHOTO.night.rocket;
      vapour.push({ fx: R.x + (Math.random() - 0.5) * 0.008, fy: R.top + Math.random() * (R.base - R.top) * 0.85, vx: (Math.random() * 0.6 + 0.2) * (Math.random() < 0.5 ? -1 : 1), vy: Math.random() * 0.15 + 0.05, life: 0, max: 5 + Math.random() * 4, r: 6 + Math.random() * 10, a: 0.05 + Math.random() * 0.06 });
    } else {
      // the exhaust cloud keeps rolling out along the pad
      const Q = PHOTO.day.plume;
      vapour.push({ fx: Q.x + (Math.random() - 0.5) * 0.04, fy: Q.y + (Math.random() - 0.5) * 0.03, vx: (Math.random() < 0.5 ? -1 : 1) * (Math.random() * 14 + 6), vy: -(Math.random() * 4 + 1), life: 0, max: 6 + Math.random() * 5, r: 40 + Math.random() * 60, a: 0.06 + Math.random() * 0.06 });
    }
  };
  const app = el.closest<HTMLElement>(".sk-app");
  let last = performance.now(), acc = 0, raf = 0;
  const frame = (t: number) => {
    raf = requestAnimationFrame(frame);
    // only Home shows the pad; the other pages have their own chapter of the flight (theme-liftoff.css, 27)
    if (document.hidden || document.documentElement.dataset.scrolling || app?.dataset.page !== "home") { last = t; return; }
    const dt = Math.min(0.05, (t - last) / 1000);
    last = t;
    ctx.clearRect(0, 0, W, H);
    const time = t / 1000;
    if (night) {
      for (const s of stars) {
        const [x, y] = map(s.x, s.y);
        ctx.globalAlpha = 0.55 * (0.55 + 0.45 * Math.sin(time * s.sp + s.p));
        ctx.fillStyle = "#e9f0ff";
        ctx.beginPath(); ctx.arc(x, y, s.r, 0, 6.283); ctx.fill();
      }
      // the floodlights on the rocket breathe very slightly
      const R = PHOTO.night.rocket;
      const [rx, ry, sc] = map(R.x, (R.top + R.base) / 2);
      const g = ctx.createRadialGradient(rx, ry, 0, rx, ry, 260 * sc * 3);
      g.addColorStop(0, `rgba(220,235,255,${0.07 + 0.025 * Math.sin(time * 0.7)})`); g.addColorStop(1, "rgba(220,235,255,0)");
      ctx.globalAlpha = 1; ctx.fillStyle = g; ctx.fillRect(rx - 800, ry - 800, 1600, 1600);
      // pad lamps flicker like sodium lights warming
      for (const [lx, ly] of PHOTO.night.lamps) {
        const [x, y] = map(lx, ly);
        ctx.globalAlpha = 0.18 + 0.08 * Math.sin(time * 3 + lx * 40);
        const lg = ctx.createRadialGradient(x, y, 0, x, y, 22);
        lg.addColorStop(0, "#fff8e0"); lg.addColorStop(1, "rgba(255,248,224,0)");
        ctx.fillStyle = lg; ctx.fillRect(x - 22, y - 22, 44, 44);
      }
    } else {
      // the engine light pulses under the smoke
      const E = PHOTO.day.engine;
      const [ex, ey, sc] = map(E.x, E.y);
      const fl = 0.16 + 0.06 * Math.sin(time * 9) + 0.04 * Math.sin(time * 23);
      const g = ctx.createRadialGradient(ex, ey, 0, ex, ey, 420 * sc * 2.2);
      g.addColorStop(0, `rgba(255,236,190,${fl})`); g.addColorStop(0.5, `rgba(255,190,110,${fl * 0.35})`); g.addColorStop(1, "rgba(255,190,110,0)");
      ctx.globalCompositeOperation = "screen"; ctx.fillStyle = g; ctx.fillRect(0, 0, W, H); ctx.globalCompositeOperation = "source-over";
    }
    if (!reduce) {
      acc += dt;
      const every = night ? 0.18 : 0.12;
      while (acc > every) { acc -= every; if (vapour.length < 90) spawn(); }
      for (let i = vapour.length - 1; i >= 0; i--) {
        const v = vapour[i];
        v.life += dt;
        if (v.life > v.max) { vapour.splice(i, 1); continue; }
        const [bx, by, sc] = map(v.fx, v.fy);
        const k = v.life / v.max;
        const x = bx + v.vx * v.life * (night ? 8 : 4) * sc * 3, y = by + v.vy * v.life * (night ? 22 : 8) * sc * 3;
        const r = v.r * (1 + k * 2.2) * Math.max(0.5, sc * 2.4);
        const a = v.a * Math.sin(Math.PI * k);
        const g = ctx.createRadialGradient(x, y, 0, x, y, r);
        g.addColorStop(0, night ? `rgba(225,236,255,${a})` : `rgba(255,244,226,${a})`); g.addColorStop(1, "rgba(255,255,255,0)");
        ctx.globalAlpha = 1; ctx.fillStyle = g; ctx.fillRect(x - r, y - r, r * 2, r * 2);
      }
    }
    ctx.globalAlpha = 1;
  };
  raf = requestAnimationFrame(frame);
  return () => { cancelAnimationFrame(raf); window.removeEventListener("resize", size); };
}

export function mountLiftoff(el: HTMLElement, night: boolean): LiftoffHandle {
  let stop = mountMode(el, night);
  let mode = night;
  return {
    setNight(n: boolean) {
      if (n === mode) return;
      mode = n; stop(); stop = mountMode(el, n);
    },
    destroy() { stop(); el.innerHTML = ""; },
  };
}

const DONE_CONTROLS = ".sk-circle, .row-check, .plan-panel-done, .sk-hp-check, input[type='checkbox'], [data-complete]";

type Fire = { x: number; y: number; t0: number; dur: number; puffs: { dx: number; dy: number }[] };

/** Every finish fires a stage from the button that finished it. Returns the uninstall. */
export function installLiftoffSpark(app: HTMLElement): () => void {
  const cv = document.createElement("canvas");
  cv.className = "ml-spark-layer";
  cv.setAttribute("aria-hidden", "true");
  app.appendChild(cv);
  const ctx = cv.getContext("2d");
  if (!ctx) { cv.remove(); return () => {}; }
  const size = () => { const d = Math.min(window.devicePixelRatio || 1, 2); cv.width = innerWidth * d; cv.height = innerHeight * d; ctx.setTransform(d, 0, 0, d, 0, 0); };
  size();
  window.addEventListener("resize", size);
  const isNight = () => app.closest(".frontier-shell")?.getAttribute("data-color-mode") === "dark";
  const fires: Fire[] = [];
  let raf = 0;
  const draw = (f: Fire, k: number, t: number, night: boolean) => {
    const { x, y } = f;
    const grow = Math.min(1, k * 4), fade = k < 0.6 ? 1 : 1 - (k - 0.6) / 0.4;
    const len = 70 * grow, wid = 9 * (1 - k * 0.4);
    // stage separation ring
    ctx.globalAlpha = (1 - k) * 0.8; ctx.strokeStyle = night ? "#cfe9ff" : "#ffd27a"; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.ellipse(x, y, 14 + k * 46, (14 + k * 46) * 0.32, 0, 0, 6.283); ctx.stroke();
    // the plume, pointing down from the button like an engine bell
    ctx.save(); ctx.translate(x, y + 6); ctx.globalCompositeOperation = "lighter";
    const g = ctx.createLinearGradient(0, 0, 0, len);
    if (night) { g.addColorStop(0, `rgba(255,255,255,${0.95 * fade})`); g.addColorStop(0.35, `rgba(170,215,255,${0.6 * fade})`); g.addColorStop(1, "rgba(80,140,255,0)"); }
    else { g.addColorStop(0, `rgba(255,252,230,${fade})`); g.addColorStop(0.3, `rgba(255,190,80,${0.85 * fade})`); g.addColorStop(0.75, `rgba(255,120,30,${0.45 * fade})`); g.addColorStop(1, "rgba(120,60,20,0)"); }
    ctx.fillStyle = g; ctx.globalAlpha = 1;
    const wob = Math.sin(t / 30) * 1.2;
    ctx.beginPath(); ctx.moveTo(-wid * 0.55, 0); ctx.quadraticCurveTo(-wid - wob, len * 0.5, 0, len); ctx.quadraticCurveTo(wid + wob, len * 0.5, wid * 0.55, 0); ctx.closePath(); ctx.fill();
    if (night) {
      // shock diamonds: the bright beads in a hydrogen exhaust
      for (let d = 1; d <= 4; d++) {
        const dy = (len * d) / 5, r = 3.2 * (1 - d / 6) * fade;
        ctx.fillStyle = `rgba(235,248,255,${0.9 * fade})`;
        ctx.beginPath(); ctx.moveTo(0, dy - r * 1.8); ctx.lineTo(r, dy); ctx.lineTo(0, dy + r * 1.8); ctx.lineTo(-r, dy); ctx.closePath(); ctx.fill();
      }
    } else {
      // F-1 smoke curling off the edges
      for (const p of f.puffs) {
        const pk = Math.min(1, k * 1.4);
        ctx.globalCompositeOperation = "source-over";
        ctx.fillStyle = `rgba(230,214,190,${0.35 * (1 - k)})`;
        ctx.beginPath(); ctx.arc(p.dx * pk * 60, len * 0.6 + p.dy * pk * 30, 6 + pk * 12, 0, 6.283); ctx.fill();
      }
    }
    ctx.restore();
    // Mission Control's answer to every poll before launch
    ctx.globalAlpha = k < 0.12 ? k / 0.12 : fade; ctx.fillStyle = token(night ? "--ml-go" : "--ml-go-day"); ctx.font = '700 15px Jost, Futura, sans-serif'; ctx.textAlign = "left";
    ctx.fillText("GO", x + 20, y - 4 - k * 16);
    // the core glow on the button itself
    ctx.globalAlpha = fade * 0.9; ctx.globalCompositeOperation = "lighter";
    const c = ctx.createRadialGradient(x, y, 0, x, y, 26);
    c.addColorStop(0, night ? "rgba(220,240,255,.9)" : "rgba(255,230,160,.9)"); c.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = c; ctx.fillRect(x - 26, y - 26, 52, 52);
    ctx.globalCompositeOperation = "source-over"; ctx.globalAlpha = 1;
  };
  const tick = (t: number) => {
    ctx.clearRect(0, 0, innerWidth, innerHeight);
    const night = isNight();
    for (let i = fires.length - 1; i >= 0; i--) {
      const f = fires[i], k = (t - f.t0) / f.dur;
      if (k >= 1) { fires.splice(i, 1); continue; }
      draw(f, k, t, night);
    }
    raf = fires.length ? requestAnimationFrame(tick) : 0;
  };
  const onClick = (e: MouseEvent) => {
    if (reduced()) return;
    const b = (e.target as Element | null)?.closest?.(DONE_CONTROLS) as HTMLElement | null;
    if (!b || !app.contains(b)) return;
    // same rule as the Art Deco spark: a checkbox has already flipped, so it fires when it is now ticked
    if (b instanceof HTMLInputElement ? !b.checked || b.disabled : b.classList.contains("is-on") || b.hasAttribute("disabled")) return;
    const r = b.getBoundingClientRect();
    fires.push({ x: r.left + r.width / 2, y: r.top + r.height / 2, t0: performance.now(), dur: 950, puffs: Array.from({ length: 6 }, () => ({ dx: Math.random() * 2 - 1, dy: Math.random() })) });
    if (!raf) raf = requestAnimationFrame(tick);
  };
  document.addEventListener("click", onClick, true);
  return () => {
    document.removeEventListener("click", onClick, true);
    window.removeEventListener("resize", size);
    cancelAnimationFrame(raf);
    cv.remove();
  };
}
