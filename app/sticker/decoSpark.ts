/**
 * Art Deco 1927: a small gold spark wherever something gets finished (Randy 2026-12-29). Listens in the capture phase
 * for a press on any completion control (round check, checkbox, Done button) that is not already done, then draws a
 * short burst on one fixed canvas: a ring of Deco rays, gold sparks with trails and a soft flash. Purely decorative:
 * it never stops or changes the press. Runs its loop only while a burst is alive; reduced motion shows a quiet glow.
 */

const DONE_CONTROLS = ".sk-circle, .row-check, .plan-panel-done, input[type='checkbox'], [data-complete]";

type Bit = { x: number; y: number; vx: number; vy: number; px: number; py: number; age: number; life: number; w: number; hot: boolean; col: string };
/** Gold plus the Gatsby jewels: emerald, ruby, sapphire, amethyst. */
const JEWEL = ["233,199,123", "60,210,145", "233,199,123", "240,80,110", "233,199,123", "100,160,255", "190,130,255"];
type Ring = { x: number; y: number; age: number };

export function installDecoSpark(app: HTMLElement): () => void {
  const reduce = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
  const cv = document.createElement("canvas");
  cv.className = "dc-spark-layer";
  cv.setAttribute("aria-hidden", "true");
  app.appendChild(cv);
  const g = cv.getContext("2d")!;
  let bits: Bit[] = [];
  let rings: Ring[] = [];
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
    if (!raf) { last = 0; raf = requestAnimationFrame(loop); }
  }

  function loop(now: number) {
    const dt = Math.min(0.05, last ? (now - last) / 1000 : 1 / 60);
    last = now;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, cv.width, cv.height);
    g.globalCompositeOperation = "lighter";
    // Deco ray ring: twelve short gold rays opening out, with a soft centre glow
    for (let i = rings.length - 1; i >= 0; i--) {
      const r = rings[i];
      r.age += dt;
      const p = r.age / (reduce ? 0.6 : 0.7);
      if (p >= 1) { rings.splice(i, 1); continue; }
      const e = 1 - (1 - p) ** 3;
      const a = 1 - p;
      const glow = g.createRadialGradient(r.x, r.y, 0, r.x, r.y, 26 + e * 20);
      glow.addColorStop(0, `rgba(255,236,190,${0.55 * a})`);
      glow.addColorStop(1, "rgba(255,214,140,0)");
      g.fillStyle = glow;
      g.beginPath(); g.arc(r.x, r.y, 46, 0, Math.PI * 2); g.fill();
      if (!reduce) {
        g.strokeStyle = `rgba(246,220,156,${0.9 * a})`;
        g.lineWidth = 1.6;
        for (let k = 0; k < 12; k++) {
          const ang = (k / 12) * Math.PI * 2;
          const r0 = 8 + e * 16, r1 = r0 + (k % 2 ? 6 : 12) * (1 - p * 0.5);
          g.beginPath();
          g.moveTo(r.x + Math.cos(ang) * r0, r.y + Math.sin(ang) * r0);
          g.lineTo(r.x + Math.cos(ang) * r1, r.y + Math.sin(ang) * r1);
          g.stroke();
        }
      }
    }
    for (let i = bits.length - 1; i >= 0; i--) {
      const b = bits[i];
      b.age += dt;
      if (b.age > b.life) { bits.splice(i, 1); continue; }
      b.px = b.x; b.py = b.y;
      b.vx *= 1 - 3 * dt; b.vy *= 1 - 3 * dt; b.vy += 260 * dt;
      b.x += b.vx * dt; b.y += b.vy * dt;
      const l = 1 - b.age / b.life;
      g.strokeStyle = b.hot ? `rgba(255,248,226,${l})` : `rgba(${b.col},${l})`;
      g.lineWidth = b.w;
      g.beginPath(); g.moveTo(b.px, b.py); g.lineTo(b.x, b.y); g.stroke();
    }
    g.globalCompositeOperation = "source-over";
    if (bits.length || rings.length) raf = requestAnimationFrame(loop);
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
