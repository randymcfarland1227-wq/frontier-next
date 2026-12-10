/**
 * Painters for the Olympus backdrop in OlympusScene.tsx: value noise, the shaded massif, the temple, cloud sprites
 * and the sea's still water. Plain canvas code with no React, so the scene file stays choreography. Everything here is
 * painted once per size / time of day into offscreen layers; the scene only composites and animates.
 */

export type RGB = [number, number, number];

export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const clamp01 = (t: number) => (t < 0 ? 0 : t > 1 ? 1 : t);
export const smooth = (t: number) => {
  const x = clamp01(t);
  return x * x * (3 - 2 * x);
};
/** 0 below lo, 1 above hi. */
const rise = (v: number, lo: number, hi: number) => smooth((v - lo) / (hi - lo));
export const hex = (h: string): RGB => {
  const n = parseInt(h.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
export const mix = (a: string, b: string, t: number, alpha = 1) => {
  const pa = hex(a);
  const pb = hex(b);
  return `rgba(${Math.round(lerp(pa[0], pb[0], t))},${Math.round(lerp(pa[1], pb[1], t))},${Math.round(lerp(pa[2], pb[2], t))},${alpha})`;
};
export const layer = (w: number, h: number) => {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
};

/* Value noise on a fixed permutation table, so the mountain never reshuffles between builds or resizes. */
const PERM = new Uint8Array(512);
{
  const p = new Uint8Array(256);
  for (let i = 0; i < 256; i++) p[i] = i;
  let s = 20261210;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    const t = p[i];
    p[i] = p[j];
    p[j] = t;
  }
  for (let i = 0; i < 512; i++) PERM[i] = p[i & 255];
}
const fade = (t: number) => t * t * (3 - 2 * t);
/** 0 → 1, smooth, averaging 0.5. */
function noise(x: number, y: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const X = xi & 255;
  const Y = yi & 255;
  const u = fade(x - xi);
  const v = fade(y - yi);
  const a = PERM[PERM[X] + Y];
  const b = PERM[PERM[X + 1] + Y];
  const c = PERM[PERM[X] + Y + 1];
  const d = PERM[PERM[X + 1] + Y + 1];
  return lerp(lerp(a, b, u), lerp(c, d, u), v) / 255;
}
/** Fractal noise: octaves of `noise`, each finer and fainter. */
function fbm(x: number, y: number, oct: number): number {
  let sum = 0;
  let amp = 1;
  let norm = 0;
  for (let i = 0; i < oct; i++) {
    sum += noise(x, y) * amp;
    norm += amp;
    amp *= 0.5;
    x = x * 2.03 + 17.17;
    y = y * 2.01 + 9.13;
  }
  return sum / norm;
}

export type LandPal = { rockLit: string; rockShade: string; snowLit: string; snowShade: string; haze: string };

/**
/**
/**
 * The main massif, shaded pixel by pixel at half resolution: a smooth profile (steep by the summit, easing to the
 * foot) with a jagged outline, lit from one side so the far flank falls into shadow, big lit faces and shadowed bowls,
 * gullies that bend as they fan out from the summit, and snow that holds on the upper slopes and runs down the gullies.
 * `lightX` is −1 (left) to 1 (right), `lightUp` how high the light stands. Returns the skyline (foot to foot over the
 * top) for the rim light.
 */
export function paintMassif(g: CanvasRenderingContext2D, m: { px: number; py: number; hz: number; halfL: number; halfR: number; pw: number; pal: LandPal; lightX: number; lightUp: number }): [number, number][] {
  const { px, py, hz, pw, pal } = m;
  const L = px - m.halfL;
  const R = px + m.halfR;
  const tall = hz - py;
  const top = 0.66 * pw;
  const spanL = px - top - L;
  const spanR = R - px - top;
  // e = 0 at the summit, 1 at the foot; t = how far down a flank. The flanks are steep by the summit and ease to the
  // foot, each on its own curve, so the peak never reads as an even cone.
  const kL = 1.75;
  const kR = 1.45;
  const tOf = (e: number, k: number) => 1 - Math.pow(1 - e, 1 / k);
  const eOf = (t: number, k: number) => 1 - Math.pow(1 - t, k);
  const reach = (t: number) => Math.pow(t, 0.85);

  // Skyline: the smooth flanks pushed in and out by buttresses and gullies (roughest by the summit), each side with its own shoulders.
  const N = 190;
  const flank = (dir: -1 | 1, span: number, k: number) => {
    const pts: [number, number][] = [];
    const a = dir < 0 ? [0.36, 0.09, 0.66, 0.05] : [0.3, 0.06, 0.56, 0.11];
    for (let i = 0; i <= N; i++) {
      const t = i / N;
      const rough = tall * (0.01 + 0.052 * Math.pow(1 - t, 1.2));
      const jag = (noise(t * 13 + dir * 40, dir * 3.3) - 0.5) * 2 * rough + (noise(t * 41, 7.7 + dir) - 0.5) * rough * 0.8 + (noise(t * 97, 3.1 + dir * 5) - 0.5) * rough * 0.4;
      const shoulder = span * (a[1] * Math.exp(-Math.pow((t - a[0]) / 0.09, 2)) + a[3] * Math.exp(-Math.pow((t - a[2]) / 0.14, 2)));
      pts.push([px + dir * (top + span * reach(t) + jag + shoulder), py + tall * eOf(t, k)]);
    }
    return pts;
  };
  const left = flank(-1, spanL, kL);
  const right = flank(1, spanR, kR);
  const outline: [number, number][] = [...left.reverse()];
  const l0 = outline[outline.length - 1];
  for (let i = 1; i < 14; i++) {
    // Summit plateau: a gently domed, uneven top the temple stands on.
    const u = i / 14;
    const bump = Math.sin(u * Math.PI);
    outline.push([lerp(l0[0], right[0][0], u), py - bump * tall * 0.004 + (noise(u * 6, 2.2) - 0.5) * bump * tall * 0.012]);
  }
  outline.push(...right);

  // Shading buffer below full resolution, capped near 150k pixels so a resize stays quick.
  const bx0 = L - tall * 0.06;
  const by0 = py - tall * 0.05;
  const rs = Math.min(0.75, Math.sqrt(150000 / Math.max(1, (R - L + tall * 0.12) * (hz - by0))));
  const bw = Math.max(2, Math.ceil((R - L + tall * 0.12) * rs));
  const bh = Math.max(2, Math.ceil((hz - by0) * rs));
  // Coverage: the skyline filled on a scratch canvas gives an anti-aliased mask for free.
  const maskC = layer(bw, bh);
  const mg = maskC.getContext("2d")!;
  mg.fillStyle = "#fff";
  mg.beginPath();
  outline.forEach(([x, y], i) => (i ? mg.lineTo((x - bx0) * rs, (y - by0) * rs) : mg.moveTo((x - bx0) * rs, (y - by0) * rs)));
  mg.lineTo((R + 8 - bx0) * rs, (hz + 2 - by0) * rs);
  mg.lineTo((L - 8 - bx0) * rs, (hz + 2 - by0) * rs);
  mg.closePath();
  mg.fill();
  const mask = mg.getImageData(0, 0, bw, bh).data;

  const rockLit = hex(pal.rockLit);
  const rockShade = hex(pal.rockShade);
  const snowLit = hex(pal.snowLit);
  const snowShade = hex(pal.snowShade);
  const haze = hex(pal.haze);
  const buf = layer(bw, bh);
  const bg = buf.getContext("2d")!;
  const img = bg.createImageData(bw, bh);
  const data = img.data;
  const lx = m.lightX;
  for (let j = 0; j < bh; j++) {
    const e = clamp01((by0 + (j + 0.5) / rs - py) / tall);
    const xL = px - (top + spanL * reach(tOf(e, kL)));
    const xR = px + (top + spanR * reach(tOf(e, kR)));
    const c = (xL + xR) / 2;
    const hw = Math.max(1, (xR - xL) / 2);
    const du = 6 / (rs * hw);
    const v = e * 8.5;
    const fineV = e * 17;
    const streakV = e * 2.7;
    const up = lerp(0.16, 0.8, e) * m.lightUp;
    const hazeK = 0.52 * Math.pow(e, 1.7);
    let prev = NaN;
    let prevSlope = 0;
    for (let i = 0; i < bw; i++) {
      const k = (j * bw + i) * 4;
      const a = mask[k + 3];
      if (!a) {
        prev = NaN;
        prevSlope = 0;
        continue;
      }
      // s = −1 at the left skyline, 0 on the crest, 1 at the right; e runs down the slope. Noise sampled in this space
      // fans out from the summit the way fall lines do on a real mountain; the warp bends them so they stay crooked.
      const s = Math.max(-1.15, Math.min(1.15, (bx0 + (i + 0.5) / rs - c) / hw));
      const n1 = fbm(s * 6 + (fbm(s * 2.2 + 31.7, e * 1.4 + 12.9, 2) - 0.5) * 2.2, v + 1.3, 4);
      const slope = prev === prev ? (n1 - prev) / du : 0;
      // A spur's crest: the high ground between two gullies, where the light catches the edge.
      const crest = Math.max(0, Math.min(0.36, (prevSlope - slope) * 0.9));
      prevSlope = slope;
      prev = n1;
      const face = fbm(s * 2.4 + 5.1, e * 1.1 + 2.2, 3);
      const fine = fbm(s * 26 + 7.7, fineV + 4.4, 3);
      const streak = fbm(s * 6.5 + 21.7, streakV + 8.2, 3);
      // Light: the flank facing the light is lit, faces and bowls turn toward it or away, gullies and spurs shade
      // themselves, and lower ground faces the sky.
      const lam = Math.min(1.3, Math.max(0.02, 0.46 + 0.62 * s * lx + (face - 0.5) * 1.1 - slope * lx * 1.5 + 0.3 * up + (fine - 0.5) * 0.34 + crest));
      const rk = clamp01(lam);
      const sk = clamp01(lam + 0.12);
      // Snow holds on the upper slopes, reaches lower down the gullies, and thins on the exposed ribs.
      const line = 0.2 + (streak - 0.5) * 0.3 + (n1 - 0.5) * 0.1 + (face - 0.5) * 0.14;
      const snow = rise(e, line + 0.05, line - 0.05) * (1 - 0.55 * rise(fine, 0.58, 0.9) * rise(e, 0.04, 0.16));
      const tex = 0.78 + 0.44 * fine;
      const hzK = hazeK * (1 - snow * 0.4);
      for (let n = 0; n < 3; n++) {
        const rock = lerp(rockShade[n] * tex, rockLit[n] * tex, rk);
        const value = lerp(lerp(rock, lerp(snowShade[n], snowLit[n], sk), snow), haze[n], hzK);
        data[k + n] = value > 255 ? 255 : value;
      }
      data[k + 3] = a;
    }
  }
  bg.putImageData(img, 0, 0);
  g.imageSmoothingEnabled = true;
  g.imageSmoothingQuality = "high";
  g.drawImage(buf, bx0, by0, bw / rs, bh / rs);

  // Rim light: the skyline on the light side catches it.
  const litSide = mix(pal.snowLit, "#ffffff", 0.35, 0.75);
  const farSide = mix(pal.snowLit, "#ffffff", 0.35, 0.12);
  const rim = g.createLinearGradient(L, 0, R, 0);
  rim.addColorStop(0, lx >= 0 ? farSide : litSide);
  rim.addColorStop(1, lx >= 0 ? litSide : farSide);
  g.strokeStyle = rim;
  g.lineWidth = 1.2;
  g.lineJoin = "round";
  g.beginPath();
  outline.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
  g.stroke();
  return outline;
}

/** Distant ranges: soft, irregular ridges that fade into the haze, the further ones lighter. */
export function paintRanges(g: CanvasRenderingContext2D, o: { W: number; H: number; hz: number; rock: string; haze: string }) {
  // Centre (× W), top (× H), half-width (× W), how far into the haze.
  const rows: [number, number, number, number][] = [
    [0.1, 0.3, 0.36, 0.86],
    [0.9, 0.27, 0.32, 0.8],
    [0.28, 0.4, 0.28, 0.68],
    [0.74, 0.38, 0.3, 0.62],
    [0.02, 0.48, 0.26, 0.52],
    [0.97, 0.46, 0.24, 0.5],
  ];
  rows.forEach(([cx, top, half, fade], k) => {
    const topY = top * o.H;
    const n = 90;
    const pts: [number, number][] = [];
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const peak = Math.pow(Math.abs(t - 0.5) * 2, 1.6);
      const rough = (fbm(t * 7 + k * 11, k * 3.1, 3) - 0.5) * (o.hz - topY) * 0.09 * (1 - peak * 0.6) + (fbm(t * 23 + k * 5, 9.3, 2) - 0.5) * (o.hz - topY) * 0.03;
      pts.push([cx * o.W + (t - 0.5) * 2 * half * o.W, topY + peak * (o.hz - topY) + rough]);
    }
    const gr = g.createLinearGradient(0, topY, 0, o.hz);
    gr.addColorStop(0, mix(o.rock, o.haze, fade));
    gr.addColorStop(1, mix(o.rock, o.haze, Math.min(1, fade * 0.8 + 0.25)));
    g.fillStyle = gr;
    g.beginPath();
    pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
    g.lineTo(pts[pts.length - 1][0], o.hz + 2);
    g.lineTo(pts[0][0], o.hz + 2);
    g.closePath();
    g.fill();
  });
}

export type TemplePal = { lit: string; mid: string; shade: string; deep: string; inner?: string };

/** A Doric temple in front elevation (three steps, six fluted columns, architrave, frieze, pediment), drawn at 6× and scaled down. */
export function templeSprite(w: number, h: number, pal: TemplePal, lightX: number): HTMLCanvasElement {
  const c = layer(w * 6, h * 6);
  const g = c.getContext("2d")!;
  const FW = c.width;
  const FH = c.height;
  const R = (u0: number, v0: number, u1: number, v1: number, fill: string | CanvasGradient) => {
    g.fillStyle = fill;
    g.fillRect(u0 * FW, v0 * FH, (u1 - u0) * FW, (v1 - v0) * FH);
  };
  const grad = (u0: number, u1: number, stops: [number, string][]) => {
    const gr = g.createLinearGradient(u0 * FW, 0, u1 * FW, 0);
    stops.forEach(([p, col]) => gr.addColorStop(p, col));
    return gr;
  };
  /** Dark on the side away from the light, bright on the side facing it. */
  const side = (dark: string, mid: string, lit: string) => {
    const s: [number, string][] = [[0, dark], [0.42, mid], [0.84, lit], [1, mid]];
    return lightX >= 0 ? s : s.map(([p, col]) => [1 - p, col] as [number, string]);
  };
  const colL = 0.125;
  const colR = 0.875;
  const half = 0.036;

  // Steps: each riser shaded across, its top face catching the sky, a shadow line under the step above.
  for (let i = 0; i < 3; i++) {
    const out = 0.048 * (2 - i);
    const v1 = 1 - i * 0.0383;
    const v0 = v1 - 0.03;
    R(out, v0, 1 - out, v1, grad(out, 1 - out, side(pal.shade, pal.mid, pal.lit)));
    R(out, v0 - 0.008, 1 - out, v0, pal.lit);
    R(out, v0 - 0.0095, 1 - out, v0 - 0.008, "rgba(0,0,0,.18)");
  }
  // The room behind the columns sits in shade, with a warm light inside after dark.
  R(colL - half * 1.4, 0.425, colR + half * 1.4, 0.8853, pal.deep);
  if (pal.inner) {
    const ig = g.createRadialGradient(FW / 2, FH * 0.84, 0, FW / 2, FH * 0.84, FW * 0.4);
    ig.addColorStop(0, pal.inner);
    ig.addColorStop(1, "rgba(0,0,0,0)");
    R(0, 0.425, 1, 0.8853, ig);
  }
  for (let i = 0; i < 6; i++) {
    const cx = lerp(colL, colR, i / 5);
    const across = side(pal.shade, pal.mid, pal.lit);
    // Shaft, a touch narrower at the top (entasis), with three flutes.
    g.fillStyle = grad(cx - half, cx + half, across);
    g.beginPath();
    g.moveTo((cx - half) * FW, 0.856 * FH);
    g.lineTo((cx - half * 0.82) * FW, 0.47 * FH);
    g.lineTo((cx + half * 0.82) * FW, 0.47 * FH);
    g.lineTo((cx + half) * FW, 0.856 * FH);
    g.closePath();
    g.fill();
    g.fillStyle = "rgba(30,22,44,.14)";
    for (const f of [0.34, 0.5, 0.66]) g.fillRect((cx + (half * 2) * (f - 0.5)) * FW, 0.478 * FH, half * 0.07 * FW, 0.372 * FH);
    // Capital (abacus over the echinus) and base.
    R(cx - half * 1.34, 0.425, cx + half * 1.34, 0.443, grad(cx - half * 1.34, cx + half * 1.34, across));
    g.fillStyle = pal.mid;
    g.beginPath();
    g.moveTo((cx - half * 1.2) * FW, 0.47 * FH);
    g.lineTo((cx - half * 0.98) * FW, 0.443 * FH);
    g.lineTo((cx + half * 0.98) * FW, 0.443 * FH);
    g.lineTo((cx + half * 1.2) * FW, 0.47 * FH);
    g.closePath();
    g.fill();
    R(cx - half * 1.14, 0.856, cx + half * 1.14, 0.87, pal.mid);
    R(cx - half * 1.26, 0.87, cx + half * 1.26, 0.8853, pal.lit);
  }
  // Architrave and frieze, then the cornice over them.
  const eL = colL - half * 1.6;
  const eR = colR + half * 1.6;
  R(eL, 0.355, eR, 0.425, grad(eL, eR, side(pal.mid, pal.lit, pal.lit)));
  R(eL, 0.419, eR, 0.425, "rgba(255,255,255,.4)");
  R(eL, 0.285, eR, 0.355, grad(eL, eR, side(pal.mid, pal.lit, pal.lit)));
  g.fillStyle = pal.shade;
  for (let i = 0; i < 11; i++) g.fillRect((lerp(colL, colR, i / 10) - 0.013) * FW, 0.29 * FH, 0.026 * FW, 0.06 * FH);
  g.fillStyle = "rgba(0,0,0,.2)";
  for (let i = 0; i < 11; i++) for (const f of [-0.0055, 0.0055]) g.fillRect((lerp(colL, colR, i / 10) + f) * FW, 0.293 * FH, half * 0.06 * FW, 0.054 * FH);
  R(0, 0.25, 1, 0.285, grad(0, 1, side(pal.mid, pal.lit, pal.lit)));
  R(0, 0.25, 1, 0.256, "rgba(255,255,255,.5)");
  R(0, 0.285, 1, 0.293, "rgba(0,0,0,.28)");
  // Pediment: the recessed tympanum under two raking cornices, a finial at the apex.
  const ty = g.createLinearGradient(0, 0.02 * FH, 0, 0.25 * FH);
  ty.addColorStop(0, pal.shade);
  ty.addColorStop(1, pal.deep);
  g.fillStyle = ty;
  g.beginPath();
  g.moveTo(0.02 * FW, 0.25 * FH);
  g.lineTo(0.5 * FW, 0.03 * FH);
  g.lineTo(0.98 * FW, 0.25 * FH);
  g.closePath();
  g.fill();
  g.strokeStyle = pal.lit;
  g.lineWidth = Math.max(1.5, 0.012 * FH);
  g.lineJoin = "miter";
  g.beginPath();
  g.moveTo(0, 0.262 * FH);
  g.lineTo(0.5 * FW, 0.012 * FH);
  g.lineTo(FW, 0.262 * FH);
  g.stroke();
  g.fillStyle = pal.lit;
  g.beginPath();
  g.arc(0.5 * FW, 0.016 * FH, 0.022 * FW, 0, Math.PI * 2);
  g.fill();
  return c;
}

/**
/**
/**
 * One cumulus: a flat base under round lobes, broken up by noise and lit like a surface from above and from the sun's
 * side (lightX), so each lobe has a bright face and a shaded one. Painted at half resolution and scaled up, which keeps
 * the edges soft.
 */
export function cloudSprite(w: number, h: number, lit: string, shade: string, seed: number, lightX = 1): HTMLCanvasElement {
  const bw = Math.max(8, Math.round(w * 0.5));
  const bh = Math.max(8, Math.round(h * 0.5));
  const dens = new Float32Array(bw * bh);
  const top = new Float32Array(bw);
  let s = (seed * 9301 + 49297) % 233280;
  const rnd = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
  const lobes = Array.from({ length: 6 }, () => [0.08 + rnd() * 0.84, 0.13 + rnd() * 0.15, 0.55 + rnd() * 0.45]);
  for (let i = 0; i < bw; i++) {
    const u = (i + 0.5) / bw;
    const ex = 1 - Math.pow((u - 0.5) / 0.5, 2);
    let lobe = 0;
    for (const [c, lw, a] of lobes) lobe = Math.max(lobe, a * Math.exp(-Math.pow((u - c) / lw, 2)));
    top[i] = 0.93 - ex * 0.08 - lobe * Math.pow(ex, 0.35) * 0.74;
  }
  const p = 4.6 + rnd() * 1.6;
  for (let j = 0; j < bh; j++) {
    for (let i = 0; i < bw; i++) {
      const u = (i + 0.5) / bw;
      const v = (j + 0.5) / bh;
      const d = v - top[i];
      const body = d < 0 ? d * 6 : Math.min(d * 6, (0.96 - v) * 12);
      const churn = (fbm(u * p + seed * 3.17, v * p * 1.1 + seed * 1.71, 4) - 0.5) * 1.05 + (fbm(u * p * 2.7 + seed, v * p * 2.9 + 5.5, 3) - 0.5) * 0.34;
      dens[j * bw + i] = body + churn;
    }
  }
  const c = layer(bw, bh);
  const g = c.getContext("2d")!;
  const img = g.createImageData(bw, bh);
  const data = img.data;
  const A = hex(lit);
  const B = hex(shade);
  // Solid cloud as a height field, so its slope can be lit like a surface.
  const solid = new Float32Array(bw * bh);
  for (let k = 0; k < dens.length; k++) solid[k] = clamp01(dens[k] / 0.9);
  const hf = (i: number, j: number) => (i < 0 || j < 0 || i >= bw || j >= bh ? 0 : solid[j * bw + i]);
  const toward = lightX >= 0 ? 1 : -1;
  for (let j = 0; j < bh; j++) {
    for (let i = 0; i < bw; i++) {
      const k = (j * bw + i) * 4;
      const a = smooth(dens[j * bw + i] / 0.4);
      if (a < 0.004) continue;
      // Light from above and from the sun's side: every lobe gets a face turned to the light and one turned away.
      const gx = (hf(i + 2, j) + hf(i + 1, j) - hf(i - 2, j) - hf(i - 1, j)) * 0.5;
      const gy = (hf(i, j + 2) + hf(i, j + 1) - hf(i, j - 2) - hf(i, j - 1)) * 0.5;
      const lam = clamp01(0.52 + (0.9 * -gx * toward + 0.8 * -gy) / (Math.hypot(gx, gy) + 0.6));
      const depth = smooth(((j + 0.5) / bh - top[i]) / 0.85);
      const q = clamp01((1 - lam) * 0.9 + depth * 0.24);
      const lining = (1 - a) * lam * lam * 0.5;
      for (let n = 0; n < 3; n++) data[k + n] = lerp(B[n], A[n], 1 - q) + (255 - A[n]) * lining;
      data[k + 3] = a * 255;
    }
  }
  g.putImageData(img, 0, 0);
  return c;
}

/**
 * Still water for the foot of the scene: the sea's own depth colours with the finished backdrop mirrored into it
 * (squashed, softened and tinted). The scene lays this under its moving surface.
 */
export function seaLayer(W: number, H: number, hz: number, dpr: number, still: HTMLCanvasElement, pal: string[], show: number): HTMLCanvasElement {
  const h = H - hz;
  const c = layer(W * dpr, h * dpr);
  const g = c.getContext("2d")!;
  g.scale(dpr, dpr);
  const water = g.createLinearGradient(0, 0, 0, h);
  water.addColorStop(0, pal[0]);
  water.addColorStop(0.26, pal[1]);
  water.addColorStop(1, pal[2]);
  g.fillStyle = water;
  g.fillRect(0, 0, W, h);
  // The backdrop shrunk to a twelfth and stretched back: a soft blur without ctx.filter (Safari only has it from 18).
  const small = layer(W / 12, H / 12);
  small.getContext("2d")!.drawImage(still, 0, 0, small.width, small.height);
  const squash = 0.2;
  g.globalAlpha = show;
  g.translate(0, hz * squash);
  g.scale(1, -squash);
  g.drawImage(small, 0, 0, W, H);
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  // Water tint over the mirror so it reads as sea, not sky.
  g.globalAlpha = 0.5;
  g.fillStyle = water;
  g.fillRect(0, 0, W, h);
  // The mirror fades in below the horizon line, so water and sky meet in haze instead of a seam.
  const seam = g.createLinearGradient(0, 0, 0, h * 0.4);
  seam.addColorStop(0, pal[0]);
  seam.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = seam;
  g.fillRect(0, 0, W, h * 0.4);
  g.globalAlpha = 1;
  return c;
}

/** Two colours blended, as a hex colour (for palettes that get passed on as plain colours). */
export const mixHex = (a: string, b: string, t: number) => {
  const pa = hex(a);
  const pb = hex(b);
  return `#${[0, 1, 2].map((n) => Math.round(lerp(pa[n], pb[n], t)).toString(16).padStart(2, "0")).join("")}`;
};
