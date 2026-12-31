/**
 * The Magician: a gold ∞ and rising sparks wherever something gets finished (Randy 2026-12-30). Listens in the capture phase
 * for a press on any completion control (round check, checkbox, Done button) that is not already done, then draws a
 * short burst on one fixed canvas: a gold ∞ drawing itself, sparks in the four tools' colours rising, a soft flash. Purely decorative:
 * it never stops or changes the press. Runs its loop only while a burst is alive; reduced motion shows a quiet glow.
 */

const DONE_CONTROLS = ".sk-circle, .row-check, .plan-panel-done, input[type='checkbox'], [data-complete]";

type Bit = { x: number; y: number; vx: number; vy: number; px: number; py: number; age: number; life: number; w: number; hot: boolean; col: number[] };
/** Gold plus the four tools of the card: wand scarlet, cup lapis, sword quicksilver, pentacle leaf. */
const JEWEL = [[251, 224, 138], [240, 190, 60], [224, 68, 42], [80, 130, 240], [60, 200, 232], [60, 199, 127], [255, 242, 196]];
const GOLD = JEWEL[0], GLOW = [255, 236, 190], WARM = [255, 214, 140], WHITE = [255, 248, 226];
const rgba = (c: number[], a: number) => "rgba(" + c.join(",") + "," + a + ")";
type Ring = { x: number; y: number; age: number };
/** A rose petal from his arbour: falls and turns, crimson for what was needing you. */
type Petal = { x: number; y: number; vx: number; vy: number; rot: number; spin: number; age: number; life: number; s: number };
const ROSE = [234, 58, 79], ROSE_HI = [255, 122, 120];

export function installMagicianSpark(app: HTMLElement): () => void {
  const reduce = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
  const cv = document.createElement("canvas");
  cv.className = "mg-spark-layer";
  cv.setAttribute("aria-hidden", "true");
  app.appendChild(cv);
  const g = cv.getContext("2d")!;
  const bits: Bit[] = [];
  const rings: Ring[] = [];
  const petals: Petal[] = [];
  let raf = 0, last = 0;
  let dpr = 1;

  function fit() {
    dpr = Math.min(2, window.devicePixelRatio || 1);
    cv.width = Math.round(window.innerWidth * dpr);
    cv.height = Math.round(window.innerHeight * dpr);
  }
  fit();

  function burst(x: number, y: number) {
    rings.push({ x, y, age: 0 });
    if (reduce) {
      if (!raf) raf = requestAnimationFrame(loop);
      return;
    }
    const n = 26;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + Math.random() * 0.2;
      const sp = 90 + Math.random() * 150;
      bits.push({ x, y, px: x, py: y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 40, age: 0, life: 0.55 + Math.random() * 0.45, w: 1.2 + Math.random() * 1.3, hot: i % 3 === 0, col: JEWEL[i % JEWEL.length] });
    }
    for (let i = 0; i < 5; i++) {
      petals.push({ x: x + (Math.random() - 0.5) * 20, y, vx: (Math.random() - 0.5) * 120, vy: -60 - Math.random() * 60, rot: Math.random() * 6.28, spin: (Math.random() - 0.5) * 7, age: 0, life: 1.4 + Math.random() * 0.6, s: 4 + Math.random() * 3 });
    }
    if (!raf) { last = 0; raf = requestAnimationFrame(loop); }
  }

  function loop(now: number) {
    const dt = Math.min(0.05, last ? (now - last) / 1000 : 1 / 60);
    last = now;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, cv.width, cv.height);
    g.globalCompositeOperation = "lighter";
    // a gold ∞ (the lemniscate over his head) opens out from the point, with a soft centre glow
    for (let i = rings.length - 1; i >= 0; i--) {
      const r = rings[i];
      r.age += dt;
      const p = r.age / (reduce ? 0.6 : 0.9);
      if (p >= 1) { rings.splice(i, 1); continue; }
      const e = 1 - (1 - p) ** 3;
      const a = 1 - p;
      const glow = g.createRadialGradient(r.x, r.y, 0, r.x, r.y, 26 + e * 20);
      glow.addColorStop(0, rgba(GLOW, 0.55 * a));
      glow.addColorStop(1, rgba(WARM, 0));
      g.fillStyle = glow;
      g.beginPath(); g.arc(r.x, r.y, 46, 0, Math.PI * 2); g.fill();
      if (!reduce) {
        // the ∞ draws itself left to right as it widens
        g.strokeStyle = rgba(GOLD, 0.95 * a);
        g.lineWidth = 2;
        const R = 10 + e * 16, n = Math.max(2, Math.floor(80 * Math.min(1, p * 1.8)));
        g.beginPath();
        for (let k = 0; k <= n; k++) {
          const ang = (k / 80) * Math.PI * 2, d = 1 + Math.sin(ang) ** 2;
          const px = r.x + (R * 1.6 * Math.cos(ang)) / d, py = r.y - 14 * e + (R * 0.8 * Math.sin(ang) * Math.cos(ang)) / d;
          if (k) g.lineTo(px, py); else g.moveTo(px, py);
        }
        g.stroke();
      }
    }
    for (let i = bits.length - 1; i >= 0; i--) {
      const b = bits[i];
      b.age += dt;
      if (b.age > b.life) { bits.splice(i, 1); continue; }
      b.px = b.x; b.py = b.y;
      b.vx *= 1 - 3 * dt; b.vy *= 1 - 3 * dt; b.vy -= 60 * dt; // the sparks drift upward
      b.x += b.vx * dt; b.y += b.vy * dt;
      const l = 1 - b.age / b.life;
      g.strokeStyle = rgba(b.hot ? WHITE : b.col, l);
      g.lineWidth = b.w;
      g.beginPath(); g.moveTo(b.px, b.py); g.lineTo(b.x, b.y); g.stroke();
    }
    g.globalCompositeOperation = "source-over";
    // the petals: drawn after the light so they read as solid, falling and turning as they go
    for (let i = petals.length - 1; i >= 0; i--) {
      const q = petals[i];
      q.age += dt;
      if (q.age > q.life) { petals.splice(i, 1); continue; }
      q.vx *= 1 - 1.5 * dt; q.vy += 160 * dt; q.vy *= 1 - 1.2 * dt;
      q.x += (q.vx + Math.sin(q.age * 5 + q.rot) * 30) * dt; q.y += q.vy * dt; q.rot += q.spin * dt;
      const l = Math.min(1, (q.life - q.age) / 0.4);
      g.save();
      g.translate(q.x, q.y); g.rotate(q.rot); g.scale(1, 0.35 + 0.65 * Math.abs(Math.cos(q.age * 4 + q.rot)));
      const f = g.createLinearGradient(-q.s, 0, q.s, 0);
      f.addColorStop(0, rgba(ROSE, 0.95 * l)); f.addColorStop(1, rgba(ROSE_HI, 0.95 * l));
      g.fillStyle = f;
      g.beginPath(); g.ellipse(0, 0, q.s, q.s * 0.62, 0, 0, Math.PI * 2); g.fill();
      g.restore();
    }
    if (bits.length || rings.length || petals.length) raf = requestAnimationFrame(loop);
    else { raf = 0; g.clearRect(0, 0, cv.width, cv.height); }
  }

  const onPress = (ev: MouseEvent) => {
    const el = (ev.target as Element | null)?.closest?.(DONE_CONTROLS) as HTMLElement | null;
    if (!el || !app.contains(el)) return;
    // a checkbox has already flipped by the time the click arrives, so it sparks when it is now ticked
    if (el instanceof HTMLInputElement ? !el.checked || el.disabled : el.classList.contains("is-on") || el.hasAttribute("disabled")) return;
    const r = el.getBoundingClientRect();
    burst(r.left + r.width / 2, r.top + r.height / 2);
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
