/**
 * The Magician (Randy 2026-12-30): the backdrop behind the page. Night is Edmund Dulac's 1908 Prospero plate ("We are
 * such stuff as dreams are made on"), graded deep violet; day is a real white garden in bloom (Sissinghurst), the
 * roses and lilies at the Magician's feet. Over it, fireflies at night and slow sunlit motes by day, with now and then
 * a faint ∞ traced in light. Photos and credits: public/themes/magician-*.webp, public/themes/CREDITS.txt.
 * Decorative only; the canvas loop runs only while the tab is visible, and reduced motion paints one still frame.
 */

import { mountMagicianTraffic } from "./magicianTraffic";

export type MagicianHandle = { setNight(night: boolean): void; destroy(): void };

const photoUrl = (name: string) => `${(import.meta as ImportMeta & { env?: { BASE_URL?: string } }).env?.BASE_URL ?? "/"}themes/${name}`;

type Mote = { x: number; y: number; s: number; p: number; v: number };
/** The card's gold and the day's sunlight, as red, green, blue (the Magician's own palette, see theme-magician.css). */
const GOLD = [251, 224, 138], SUN = [255, 250, 228];
const rgba = (c: number[], a: number) => "rgba(" + c.join(",") + "," + a + ")";

/** Pieces cut from the real 1909 card (public/themes/magician-*.webp), handed to the stylesheet as --mg-i-* images. */
const PIECES = ["lemn", "wand", "card"];

export function mountMagician(host: HTMLElement, night0: boolean): MagicianHandle {
  const root = document.documentElement;
  for (const p of PIECES) root.style.setProperty(`--mg-i-${p}`, `url("${photoUrl(`magician-${p}.webp`)}")`);
  // his symbols drifting in the sky: three ∞ of light and the raised wand
  const syms = ["lemn", "lemn", "wand", "lemn"].map((k, i) => {
    const d = document.createElement("i");
    d.className = `tpm-sym tpm-sym-${k} tpm-sym-${i + 1}`;
    host.appendChild(d);
    return d;
  });
  const reduce = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
  const photo = document.createElement("div");
  photo.className = "tpm-photo";
  const cv = document.createElement("canvas");
  // on every page but Home the card itself stands in his sky, as it lies on his table (theme-magician.css)
  const stand = document.createElement("i");
  stand.className = "mg-stand";
  host.appendChild(photo); host.appendChild(cv); host.appendChild(stand);
  const g = cv.getContext("2d")!;
  let night = night0;
  let w = 0, h = 0, dpr = 1, raf = 0, last = 0, t = 0;
  let lemnAt = 3 + Math.random() * 4;
  const motes: Mote[] = Array.from({ length: 120 }, () => ({ x: Math.random(), y: Math.random(), s: 0.5 + Math.random() * 1.2, p: Math.random() * 6.28, v: 0.004 + Math.random() * 0.01 }));

  // the photo fades in once loaded, and again on each switch between night and day
  let want = "";
  const setPhoto = () => {
    host.dataset.mode = night ? "night" : "day";
    const url = photoUrl(night ? "magician-night.webp" : "magician-day.webp");
    want = url;
    photo.classList.remove("is-in");
    const img = new Image();
    img.onload = img.onerror = () => {
      if (want !== url) return;
      host.style.setProperty("--mg-sky", `url("${url}")`);
      photo.classList.add("is-in");
    };
    img.src = url;
  };
  const fit = () => {
    dpr = Math.min(2, window.devicePixelRatio || 1);
    w = window.innerWidth; h = window.innerHeight;
    cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
  };

  function paint(dt: number) {
    t += dt;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);
    g.globalCompositeOperation = "lighter";
    for (const m of motes) {
      if (!reduce) {
        m.y -= m.v * dt * (night ? 1 : 0.6);
        m.x += Math.sin(t * 0.4 + m.p) * 0.0006;
        if (m.y < -0.03) { m.y = 1.03; m.x = Math.random(); }
      }
      const a = ((Math.sin(t * 1.4 + m.p) + 1) / 2) * (night ? 0.95 : 0.6);
      const x = m.x * w, y = m.y * h, r = m.s * (night ? 2.2 : 1.6);
      const grd = g.createRadialGradient(x, y, 0, x, y, r * 5);
      grd.addColorStop(0, rgba(night ? GOLD : SUN, a));
      grd.addColorStop(1, rgba(GOLD, 0));
      g.fillStyle = grd;
      g.beginPath(); g.arc(x, y, r * 5, 0, Math.PI * 2); g.fill();
    }
    // now and then a faint ∞ of light draws itself high in the sky and fades
    if (!reduce && night) {
      lemnAt -= dt;
      if (lemnAt < 0) {
        const k = Math.min(1, -lemnAt / 3.2), fade = -lemnAt > 4.6 ? Math.max(0, 1 - (-lemnAt - 4.6) / 1.4) : 1;
        if (-lemnAt > 6) lemnAt = 9 + Math.random() * 9;
        else {
          const cx = w * 0.72, cy = h * 0.16, R = Math.min(w, h) * 0.06;
          g.strokeStyle = rgba(GOLD, 0.7 * fade);
          g.lineWidth = 1.6;
          g.beginPath();
          const n = Math.floor(120 * k);
          for (let i = 0; i <= n; i++) {
            const a = (i / 120) * Math.PI * 2;
            const d = 1 + Math.sin(a) ** 2;
            const px = cx + (R * 2 * Math.cos(a)) / d, py = cy + (R * Math.sin(a) * Math.cos(a)) / d;
            if (i) g.lineTo(px, py); else g.moveTo(px, py);
          }
          g.stroke();
        }
      }
    }
    g.globalCompositeOperation = "source-over";
  }
  function loop(now: number) {
    const dt = Math.min(0.05, last ? (now - last) / 1000 : 1 / 60);
    last = now;
    paint(dt);
    raf = document.hidden || reduce ? 0 : requestAnimationFrame(loop);
  }
  const onVis = () => { if (!document.hidden && !raf && !reduce) { last = 0; raf = requestAnimationFrame(loop); } };

  // now and then something from the card crosses the world behind the page (magicianTraffic.ts)
  let stopTraffic = mountMagicianTraffic(host, night, "page");
  setPhoto(); fit();
  if (reduce) paint(0); else raf = requestAnimationFrame(loop);
  window.addEventListener("resize", fit);
  document.addEventListener("visibilitychange", onVis);
  return {
    setNight(n: boolean) {
      if (n !== night) { stopTraffic(); stopTraffic = mountMagicianTraffic(host, n, "page"); }
      night = n; setPhoto(); if (reduce) paint(0);
    },
    destroy() {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", fit);
      document.removeEventListener("visibilitychange", onVis);
      stopTraffic();
      photo.remove(); cv.remove(); stand.remove();
      syms.forEach((d) => d.remove());
      for (const p of PIECES) root.style.removeProperty(`--mg-i-${p}`);
    },
  };
}
