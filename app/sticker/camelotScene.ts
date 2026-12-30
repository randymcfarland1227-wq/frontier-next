/**
 * The Sword in the Stone (Randy 2026-12-30: "inspirational", not medieval). Backdrop and finish spark.
 *  - Day: the sun breaking through over the cliffs at Tintagel, where Arthur was said to be born (Tony Hisgett,
 *    CC BY 2.0), with slow sun rays and specks of light rising on the warm air.
 *  - Night: granite cliffs under the stars (Unsplash, CC0), a few stars twinkling and now and then a shooting star.
 *  - Finish: a flash of sunlight off steel, rays thrown outward, then a green ring (green = done).
 * Day: about 80 specks of light rise on the warm air; night: about 140 stars twinkle and drift, a shooting star every
 * 5 to 14 seconds (Randy 2026-12-30: "nothing behind it is moving").
 * Pure DOM/canvas, no React; ThemeSky mounts it. Pauses when the tab is hidden; reduced motion paints no movement.
 * Photos and credits: public/themes/camelot-*.webp, public/themes/CREDITS.txt. Styles: theme-camelot.css.
 */

const base = () => (import.meta as ImportMeta & { env?: { BASE_URL?: string } }).env?.BASE_URL ?? "/";
export const camelotPhoto = (name: string) => `${base()}themes/${name}`;
const reduce = () => typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;

type Star = { x: number; y: number; r: number; t: number; s: number; vx: number; vy: number; a: number };

export type CamelotHandle = { setNight: (night: boolean) => void; destroy: () => void };

export function mountCamelot(el: HTMLElement, startNight: boolean): CamelotHandle {
  let night = startNight;
  el.innerHTML = `<div class="cm-photo"></div><div class="cm-rays"></div><div class="cm-glow"></div><canvas></canvas>`;
  const photo = el.querySelector(".cm-photo") as HTMLDivElement;
  const cv = el.querySelector("canvas") as HTMLCanvasElement;
  const cx = cv.getContext("2d")!;
  let W = 0, H = 0, pts: Star[] = [];
  let shoot: { x: number; y: number; life: number } | null = null;
  let nextShoot = 0, raf = 0, last = 0;

  const mk = (any: boolean): Star =>
    night
      ? { x: Math.random() * W, y: Math.random() * H * 0.7, r: 0.5 + Math.random() * 1.5, t: Math.random() * 6.28, s: 0.015 + Math.random() * 0.04, vx: 0.04 + Math.random() * 0.06, vy: 0, a: 1 }
      : { x: Math.random() * W, y: any ? Math.random() * H : H + 8, r: 0.8 + Math.random() * 2.2, t: Math.random() * 6.28, s: 0.025, vx: (Math.random() - 0.5) * 0.2, vy: -(0.25 + Math.random() * 0.55), a: 0.3 + Math.random() * 0.55 };

  const size = () => {
    const d = Math.min(window.devicePixelRatio || 1, 2);
    W = el.clientWidth; H = el.clientHeight;
    cv.width = W * d; cv.height = H * d;
    cx.setTransform(d, 0, 0, d, 0, 0);
    pts = Array.from({ length: night ? 140 : 80 }, () => mk(true));
  };

  const setMode = () => {
    el.dataset.mode = night ? "night" : "day";
    const src = camelotPhoto(night ? "camelot-night.webp" : "camelot-day.webp");
    photo.classList.remove("is-in");
    photo.style.backgroundImage = `url("${src}")`;
    const img = new Image();
    img.onload = () => photo.classList.add("is-in");
    img.src = src;
    size();
    shoot = null;
    nextShoot = performance.now() + 2500;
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
        const k = Math.max(0, Math.sin(p.t)) ** 3;
        cx.fillStyle = `rgba(226,236,255,${0.15 + 0.75 * k})`;
        cx.shadowColor = "rgba(160,200,255,.9)";
        cx.shadowBlur = 4 + 6 * k;
        cx.beginPath(); cx.arc(p.x, p.y, p.r * (0.8 + 0.5 * k), 0, 6.283); cx.fill();
      } else {
        p.x += p.vx + Math.sin(p.t) * 0.15; p.y += p.vy;
        if (p.y < -8) Object.assign(p, mk(false));
        cx.fillStyle = `rgba(255,236,196,${p.a * (0.6 + 0.4 * Math.sin(p.t))})`;
        cx.shadowColor = "rgba(255,214,140,.8)";
        cx.shadowBlur = 5;
        cx.beginPath(); cx.arc(p.x, p.y, p.r, 0, 6.283); cx.fill();
      }
    }
    if (night) {
      if (!shoot && now > nextShoot) shoot = { x: W * (0.15 + Math.random() * 0.6), y: H * (0.05 + Math.random() * 0.2), life: 0 };
      if (shoot) {
        shoot.life += dt;
        const k = shoot.life / 900, len = 160;
        const x = shoot.x + k * 420, y = shoot.y + k * 150;
        const g = cx.createLinearGradient(x - len, y - len * 0.36, x, y);
        g.addColorStop(0, "rgba(255,255,255,0)");
        g.addColorStop(1, `rgba(236,244,255,${Math.max(0, 1 - k)})`);
        cx.strokeStyle = g; cx.lineWidth = 1.6; cx.shadowBlur = 8;
        cx.beginPath(); cx.moveTo(x - len, y - len * 0.36); cx.lineTo(x, y); cx.stroke();
        if (k >= 1) { shoot = null; nextShoot = now + 5000 + Math.random() * 9000; }
      }
    }
    cx.shadowBlur = 0;
    raf = requestAnimationFrame(tick);
  };

  const start = () => { if (!raf && !reduce() && !document.hidden) { last = 0; raf = requestAnimationFrame(tick); } };
  const stop = () => { cancelAnimationFrame(raf); raf = 0; };
  const onVis = () => (document.hidden ? stop() : start());

  const ro = new ResizeObserver(size);
  ro.observe(el);
  document.addEventListener("visibilitychange", onVis);
  setMode();
  start();

  return {
    setNight(n) {
      if (n === night) return;
      night = n;
      setMode();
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
