/**
 * Mount Olympus (Classic and Comic themes). A snow-capped massif rises out of a sea of clouds, a temple on its summit;
 * the sky, sun or moon and the light on everything follow the real time of day. Each act a god rises out of the
 * clouds in front of the mountain and does their thing:
 *  - Zeus (focus): winds up and hurls two bolts at the mountain's flank.
 *  - Poseidon (week): raises his trident and drives it down; the cloud sea erupts and rolls.
 *  - Hades (money): splits the clouds; fire and embers pour out of the gap.
 *  - Apollo & Artemis (goals): draw their bows and shoot glowing arrows at the summit.
 *  - Hermes (next): circles the peak on winged sandals, lands and holds out a message.
 *
 * The mountain is lit per pixel from a height field (ridges, gullies, snow that settles on the gentler slopes, haze
 * toward the base), painted once into a texture; the sky, stars and the perspective cloud sea are drawn every frame.
 */

import { draw, into, program, rgb, target, type Program, type Target } from "./gl";
import { palAt, rgbOf, type Keys } from "./sky";
import { CAST } from "./cast";
import { drawFigure, ease, lerp, pose, track, type Fig, type Light, type Pose, type V3 } from "./rig";
import { Particles, bell, drawBolt, flash, glow, makeBolt, puff, step, type Bolt } from "./fx";
import type { WorldDef, WorldRun } from "./world";

type Pal = {
  top: string; mid: string; hor: string; sun: string; disc: string; stars: number;
  cLit: string; cShade: string; cHaze: string;
  rockLit: string; rockShade: string; snowLit: string; snowShade: string; haze: string;
  marble: string; marbleShade: string; inner: string; innerA: number;
  rim: string; amb: string; ambA: number;
};

const NIGHT: Pal = {
  top: "#02040c", mid: "#081230", hor: "#1b2950", sun: "#5d75b8", disc: "#eef2ff", stars: 1,
  cLit: "#7d8fbf", cShade: "#141c38", cHaze: "#24315a",
  rockLit: "#46527c", rockShade: "#0b1024", snowLit: "#c4d2f2", snowShade: "#3c4a78", haze: "#1e2a50",
  marble: "#cdd6ee", marbleShade: "#4c5878", inner: "#ffb45a", innerA: 0.9,
  rim: "#9fb8ff", amb: "#0c1640", ambA: 0.32,
};
const DAWN: Pal = {
  top: "#1c2558", mid: "#6a5a98", hor: "#ffb48a", sun: "#ff9a5a", disc: "#fff2d6", stars: 0.15,
  cLit: "#ffe2cc", cShade: "#6a5a86", cHaze: "#e8a898",
  rockLit: "#d79c8c", rockShade: "#3a2e56", snowLit: "#ffe0cc", snowShade: "#8a7aa8", haze: "#c99aa6",
  marble: "#fff0dc", marbleShade: "#a08aa0", inner: "#ffb45a", innerA: 0.45,
  rim: "#ffc89a", amb: "#3a2a6a", ambA: 0.16,
};
const DAY: Pal = {
  top: "#1f5ab8", mid: "#4f93de", hor: "#cfe6f6", sun: "#fff1c8", disc: "#ffffff", stars: 0,
  cLit: "#ffffff", cShade: "#93a6c8", cHaze: "#d6e6f4",
  rockLit: "#9a8c86", rockShade: "#2e2c42", snowLit: "#ffffff", snowShade: "#9db0d2", haze: "#b8d2ea",
  marble: "#fffdf6", marbleShade: "#b8ae9c", inner: "#ffcf80", innerA: 0.15,
  rim: "#fff4dc", amb: "#3a5aa0", ambA: 0.06,
};
const DUSK: Pal = {
  top: "#141a40", mid: "#4a3270", hor: "#ff8f52", sun: "#ff7a3a", disc: "#ffe0b8", stars: 0.2,
  cLit: "#ffd2b4", cShade: "#4e3a6c", cHaze: "#d88a86",
  rockLit: "#cf8a86", rockShade: "#2a1f44", snowLit: "#ffd6bc", snowShade: "#7a6696", haze: "#a8708a",
  marble: "#ffe8cc", marbleShade: "#987a92", inner: "#ffb45a", innerA: 0.6,
  rim: "#ffb27a", amb: "#3a1c5a", ambA: 0.18,
};
const KEYS: Keys<Pal> = [[0, NIGHT], [5.2, NIGHT], [6.6, DAWN], [8.6, DAY], [16.2, DAY], [18.1, DUSK], [19.6, NIGHT]];

/** Where the sun (day) or moon (night) sits, in uv (y up), and whether it is the moon. */
function orb(h: number) {
  const day = h >= 6 && h < 18.5;
  const k = day ? (h - 6) / 12.5 : (((h + 24 - 18.5) % 24) / 11.5);
  return { x: 0.08 + 0.84 * k, y: 0.42 + 0.46 * Math.sin(Math.PI * Math.min(1, Math.max(0, k))), moon: !day };
}

const Y_H = 0.4; // the cloud sea's far edge (uv)

/* ───────────── Shaders ───────────── */

const LAND = `
uniform vec2 u_peak;
uniform vec3 u_sun;
uniform vec3 u_rockLit, u_rockShade, u_snowLit, u_snowShade, u_haze;
float massif(float x, float a, out float s){
  float dx = x - u_peak.x * a;
  s = max(abs(dx) - .075, 0.);
  float h = u_peak.y - 1.25 * s + .8 * s * s;
  h += (ridge(vec2(x * 3.6, 1.3)) - .42) * .11 * smoothstep(0., .14, s);
  h += (fbm(vec2(x * 13., 5.)) - .5) * .028 * smoothstep(0., .06, s);
  // a shoulder peak on the far side of the sun-facing flank
  float sh = u_peak.y - .13 - 1.7 * abs(dx + .27) + (fbm(vec2(x * 9., 2.)) - .5) * .04;
  return max(h, sh);
}
float range(float x, float base, float amp, float f, float seed){
  return base + amp * ridge(vec2(x * f + seed, seed)) + (fbm(vec2(x * f * 4., seed)) - .5) * amp * .25;
}
vec3 litRock(vec2 p, vec3 n, float alt, float hazeK){
  float lam = sat(dot(n, normalize(u_sun)));
  float amb = .28 + .22 * n.y;
  float snow = smoothstep(.52, .64, n.y * .45 + alt * .75 + (fbm(p * 22.) - .5) * .45);
  vec3 rock = mix(u_rockShade, u_rockLit, lam) * (amb + .75);
  rock *= .82 + .36 * fbm(p * vec2(40., 9.));
  vec3 sn = mix(u_snowShade, u_snowLit, pow(lam, .8)) * (.9 + .1 * amb);
  vec3 c = mix(rock, sn, snow);
  return mix(c, u_haze, hazeK);
}
void main(){
  float a = u_res.x / u_res.y;
  vec2 p = vec2(v_uv.x * a, v_uv.y);
  float e = 1.5 / u_res.y;
  vec4 col = vec4(0.);
  // far ranges (back to front)
  float r1 = range(p.x, ${Y_H} + .03, .2, 1.1, 3.);
  if (p.y < r1 + e){
    float k = smoothstep(r1 + e, r1 - e, p.y);
    vec3 n = normalize(vec3((fbm(p * vec2(5., 9.)) - .5) * 1.6, .6, 1.));
    col = vec4(litRock(p, n, (p.y - ${Y_H}) * 3., .72), k);
  }
  float r2 = range(p.x, ${Y_H} - .02, .16, 1.9, 11.);
  if (p.y < r2 + e){
    float k = smoothstep(r2 + e, r2 - e, p.y);
    vec3 n = normalize(vec3((fbm(p * vec2(7., 12.)) - .5) * 2., .5, 1.));
    col = mix(col, vec4(litRock(p, n, (p.y - ${Y_H}) * 3., .55), 1.), k);
  }
  float s;
  float h = massif(p.x, a, s);
  if (p.y < h + e){
    float k = smoothstep(h + e, h - e, p.y);
    float dx = p.x - u_peak.x * a;
    float below = max(u_peak.y - p.y, 0.);
    // fall-line coordinates: gullies run down and outward from the summit
    vec2 q = vec2(dx * 5. / (1. + below * 2.2), below * 3.4);
    float d = .012;
    float z0 = ridge(q * 1.7 + 2.) + fbm(p * 16.) * .16;
    float zx = ridge((q + vec2(d, 0.)) * 1.7 + 2.) + fbm((p + vec2(d / 5., 0.)) * 16.) * .16;
    float zy = ridge((q + vec2(0., d)) * 1.7 + 2.) + fbm((p + vec2(0., d / 3.4)) * 16.) * .16;
    vec2 gq = vec2(zx - z0, zy - z0) / d;
    float face = sign(dx) * smoothstep(0., .16, s);
    vec3 n = normalize(vec3(face * .85 - gq.x * .5, .42 + gq.y * .3 + (s < .001 ? .6 : 0.), 1.));
    float alt = (p.y - ${Y_H}) / (u_peak.y - ${Y_H});
    float hz = sat(1. - alt * 1.6) * .6;
    vec3 c = litRock(p, n, alt, hz);
    // creases hold shadow
    c *= .72 + .28 * smoothstep(.15, .6, z0);
    col = mix(col, vec4(c, 1.), k);
  }
  gl_FragColor = col;
}`;

const SKY = `
uniform sampler2D u_land;
uniform vec3 u_top, u_mid, u_hor, u_sunCol, u_disc, u_cLit, u_cShade, u_cHaze;
uniform vec3 u_orb; // x, y (uv), moon
uniform float u_stars, u_flash, u_surge;
uniform vec2 u_surgeAt;
void main(){
  vec2 uv = v_uv;
  float a = u_res.x / u_res.y;
  vec2 p = vec2(uv.x * a, uv.y);
  float t = sat((uv.y - ${Y_H}) / (1. - ${Y_H}));
  vec3 col = mix(u_hor, u_mid, smoothstep(0., .4, t));
  col = mix(col, u_top, smoothstep(.35, 1., t));
  // stars and the Milky Way
  if (u_stars > .01){
    vec2 mw = mat2(.8, -.6, .6, .8) * (p - vec2(a * .4, .7));
    float band = exp(-mw.y * mw.y * 22.);
    float neb = fbm(mw * vec2(4., 14.) + 3.) * band;
    col += vec3(.55, .6, .85) * neb * neb * .55 * u_stars;
    for (int L = 0; L < 2; L++){
      float sc = L == 0 ? 70. : 150.;
      vec2 sp = p * sc;
      vec2 id = floor(sp);
      float hh = hash(id + float(L) * 17.);
      float th = L == 0 ? .965 : .93 - band * .12;
      if (hh > th){
        vec2 o = vec2(hash(id + 3.1), hash(id + 7.7)) * .7 + .15;
        float r = length(fract(sp) - o);
        float tw = .65 + .35 * sin(u_time * (1. + hh * 3.) + hh * 40.);
        float b = smoothstep(L == 0 ? .14 : .09, 0., r) * tw * (L == 0 ? 1. : .6);
        col += mix(vec3(.75, .85, 1.), vec3(1., .9, .75), hash(id + 1.3)) * b * u_stars;
      }
    }
  }
  // sun or moon
  vec2 op = vec2(u_orb.x * a, u_orb.y);
  float d = length(p - op);
  col += u_sunCol * (exp(-d * 5.) * .45 + exp(-d * 22.) * .5) * (u_orb.z > .5 ? .45 : 1.);
  float R = u_orb.z > .5 ? .045 : .05;
  float disc = smoothstep(R, R * .92, d);
  vec3 dc = u_disc;
  if (u_orb.z > .5) dc *= .82 + .3 * fbm((p - op) * 60.);
  col = mix(col, dc, disc);
  // land
  vec4 land = texture2D(u_land, uv);
  col = mix(col, land.rgb, land.a);
  // sea of clouds: five banks of billows, far to near, each drifting at its own pace (parallax)
  float sunSide = u_orb.x < .5 ? -1. : 1.;
  for (int i = 0; i < 5; i++){
    float fi = float(i);
    float base = ${Y_H} + .015 - fi * .072;
    float amp = .028 + fi * .022;
    float fq = 5.5 / (1. + fi * .7);
    float xx = p.x * fq + fi * 7.3 + u_time * (.006 + fi * .004);
    float e1 = fbm3(vec2(xx, fi * 3.1));
    float e2 = 1. - abs(noise(vec2(xx * 3.2, fi)) * 2. - 1.);
    float edge = base + amp * (e1 * 1.3 + e2 * .35);
    // Poseidon's surge lifts the banks near the eruption
    float sd = p.x - u_surgeAt.x * a;
    edge += u_surge * .09 * exp(-sd * sd * 18.) * (1. - fi * .15);
    float soft = (1.2 + fi * 1.4) / u_res.y;
    float inside = smoothstep(edge + soft, edge - soft, uv.y);
    if (inside > 0.){
      float slope = (fbm3(vec2(xx + .05, fi * 3.1)) - e1) / .05;
      float dIn = (edge - uv.y) / (amp * 1.6);
      float lump = fbm(vec2(p.x * fq * 2.6 + fi * 5. + u_time * (.006 + fi * .004) * 2.6, uv.y * fq * 5.));
      float lit = sat(.75 - dIn * .55 + slope * sunSide * .25 + (lump - .5) * .7);
      vec3 cc = mix(u_cShade, u_cLit, lit);
      cc += u_sunCol * exp(-abs(p.x - op.x) * 3.) * sat(1. - dIn * 2.) * .18;
      cc = mix(cc, u_cHaze, (1. - fi / 4.) * .55);
      col = mix(col, cc, inside);
    }
  }
  col += vec3(.75, .85, 1.) * u_flash;
  // gentle vignette and dither against banding
  col *= .92 + .08 * smoothstep(1.2, .2, length(uv - .5));
  col += (hash(gl_FragCoord.xy) - .5) / 255.;
  gl_FragColor = vec4(col, 1.);
}`;

/* ───────────── Temple ───────────── */

function paintTemple(w: number, pal: Pal, sunLeft: boolean, dpr: number) {
  const W = Math.ceil(w * 1.15);
  const H = Math.ceil(w * 0.78);
  const c = document.createElement("canvas");
  c.width = W * dpr;
  c.height = H * dpr;
  const g = c.getContext("2d")!;
  g.scale(dpr, dpr);
  const cx = W / 2;
  const base = H - 1;
  const sw = w; // stylobate width
  const stepH = w * 0.035;
  const colH = w * 0.36;
  const nCol = 6;
  const lit = pal.marble;
  const dark = pal.marbleShade;
  // steps
  for (let i = 0; i < 3; i++) {
    const ww = sw - i * w * 0.04;
    const y = base - (i + 1) * stepH;
    g.fillStyle = dark;
    g.fillRect(cx - ww / 2, y, ww, stepH);
    g.fillStyle = lit;
    g.fillRect(cx - ww / 2, y, ww, stepH * 0.45);
  }
  const top = base - 3 * stepH;
  const inner = sw * 0.84;
  // cella: dark interior with warm light
  const cg = g.createLinearGradient(0, top - colH, 0, top);
  cg.addColorStop(0, "#1a1424");
  cg.addColorStop(1, "#2a2030");
  g.fillStyle = cg;
  g.fillRect(cx - inner / 2, top - colH, inner, colH);
  if (pal.innerA > 0.05) {
    const ig = g.createRadialGradient(cx, top - colH * 0.35, 0, cx, top - colH * 0.35, inner * 0.45);
    ig.addColorStop(0, `rgba(${rgbOf(pal.inner)},${pal.innerA})`);
    ig.addColorStop(1, `rgba(${rgbOf(pal.inner)},0)`);
    g.fillStyle = ig;
    g.fillRect(cx - inner / 2, top - colH, inner, colH);
  }
  // columns: fluted shading, entasis, capitals
  const gap = inner / (nCol - 1);
  const cw = w * 0.07;
  for (let i = 0; i < nCol; i++) {
    const x = cx - inner / 2 + i * gap;
    const gr = g.createLinearGradient(x - cw / 2, 0, x + cw / 2, 0);
    gr.addColorStop(0, sunLeft ? lit : dark);
    gr.addColorStop(0.45, lit);
    gr.addColorStop(1, sunLeft ? dark : lit);
    g.fillStyle = gr;
    g.beginPath();
    g.moveTo(x - cw / 2, top);
    g.quadraticCurveTo(x - cw * 0.56, top - colH * 0.5, x - cw * 0.4, top - colH);
    g.lineTo(x + cw * 0.4, top - colH);
    g.quadraticCurveTo(x + cw * 0.56, top - colH * 0.5, x + cw / 2, top);
    g.closePath();
    g.fill();
    g.strokeStyle = "rgba(0,0,0,.12)";
    g.lineWidth = Math.max(0.5, cw * 0.08);
    for (const f of [-0.2, 0.05, 0.28]) {
      g.beginPath();
      g.moveTo(x + f * cw, top - 1);
      g.lineTo(x + f * cw * 0.8, top - colH + 2);
      g.stroke();
    }
    g.fillStyle = lit;
    g.fillRect(x - cw * 0.65, top - colH - stepH * 0.8, cw * 1.3, stepH * 0.8);
  }
  // entablature
  const eTop = top - colH - stepH * 0.8;
  const eH = w * 0.085;
  g.fillStyle = dark;
  g.fillRect(cx - sw * 0.47, eTop - eH, sw * 0.94, eH);
  g.fillStyle = lit;
  g.fillRect(cx - sw * 0.47, eTop - eH, sw * 0.94, eH * 0.38);
  // frieze triglyphs
  g.fillStyle = "rgba(0,0,0,.18)";
  for (let i = 0; i < 11; i++) g.fillRect(cx - sw * 0.45 + (i * sw * 0.9) / 10.5, eTop - eH * 0.58, sw * 0.018, eH * 0.5);
  // pediment
  const pTop = eTop - eH;
  const pH = w * 0.17;
  const pg = g.createLinearGradient(sunLeft ? cx - sw / 2 : cx + sw / 2, 0, sunLeft ? cx + sw / 2 : cx - sw / 2, 0);
  pg.addColorStop(0, lit);
  pg.addColorStop(1, dark);
  g.fillStyle = pg;
  g.beginPath();
  g.moveTo(cx - sw * 0.52, pTop);
  g.lineTo(cx, pTop - pH);
  g.lineTo(cx + sw * 0.52, pTop);
  g.closePath();
  g.fill();
  g.fillStyle = "rgba(0,0,0,.2)";
  g.beginPath();
  g.moveTo(cx - sw * 0.4, pTop - pH * 0.12);
  g.lineTo(cx, pTop - pH * 0.8);
  g.lineTo(cx + sw * 0.4, pTop - pH * 0.12);
  g.closePath();
  g.fill();
  // roof edge highlight
  g.strokeStyle = lit;
  g.lineWidth = Math.max(1, w * 0.018);
  g.beginPath();
  g.moveTo(cx - sw * 0.53, pTop + 0.5);
  g.lineTo(cx, pTop - pH - 0.5);
  g.lineTo(cx + sw * 0.53, pTop + 0.5);
  g.stroke();
  return { c, W, H, apex: H - (base - (pTop - pH)) };
}

/* ───────────── Props ───────────── */

type PropFn = NonNullable<Parameters<typeof drawFigure>[3]["props"]>;

const trident = (glowK: number): PropFn => (g, P, j, s, back) => {
  if (back) return;
  const h = j.haB;
  const dir: V3 = [j.haB[0] - j.wrB[0], j.haB[1] - j.wrB[1], j.haB[2] - j.wrB[2]];
  const l = Math.hypot(dir[0], dir[1], dir[2]) || 1;
  // The staff runs through the fist, roughly along the forearm's normal: keep it mostly upright.
  let ux = -dir[1] / l * 0.25, uy = 1;
  const n = Math.hypot(ux, uy);
  ux /= n; uy /= n;
  const top: V3 = [h[0] + ux * 3.6, h[1] + uy * 3.6, h[2]];
  const bot: V3 = [h[0] - ux * 2.6, h[1] - uy * 2.6, h[2]];
  const [ax, ay] = P(bot);
  const [bx, by] = P(top);
  const gr = g.createLinearGradient(ax, ay, bx, by);
  gr.addColorStop(0, "#5a4a1c");
  gr.addColorStop(1, "#e8c45a");
  g.strokeStyle = gr;
  g.lineWidth = Math.max(1.5, s * 0.12);
  g.beginPath();
  g.moveTo(ax, ay);
  g.lineTo(bx, by);
  g.stroke();
  // three tines
  const px = -uy, py = ux; // perpendicular (model)
  g.strokeStyle = "#f2d677";
  g.lineWidth = Math.max(1.2, s * 0.1);
  for (const k of [-1, 0, 1]) {
    const base: V3 = [top[0] + px * k * 0.05, top[1] - 0.1, top[2]];
    const mid: V3 = [top[0] + px * k * 0.42, top[1] + py * k * 0.42 + 0.1, top[2]];
    const tip: V3 = [top[0] + px * k * 0.42 + ux * (k ? 0.75 : 1.0), top[1] + uy * (k ? 0.75 : 1.0) + 0.1, top[2]];
    const [x0, y0] = P(base), [x1, y1] = P(mid), [x2, y2] = P(tip);
    g.beginPath();
    g.moveTo(x0, y0);
    g.quadraticCurveTo(x1, y1, x2, y2);
    g.stroke();
  }
  if (glowK > 0) {
    const [tx, ty] = P([top[0] + ux * 0.6, top[1] + uy * 0.6, top[2]]);
    const R = s * (1.2 + glowK * 1.6);
    g.globalCompositeOperation = "lighter";
    g.globalAlpha = glowK;
    g.drawImage(glow("120,240,255"), tx - R, ty - R, R * 2, R * 2);
    g.globalAlpha = 1;
    g.globalCompositeOperation = "source-over";
  }
};

/** A recurve bow in the far (b) hand; the string runs to the near hand while drawn. */
const bow = (col: string, drawK: number, nocked: boolean, arrowCol: string): PropFn => (g, P, j, s, back) => {
  if (back) return;
  const [hx, hy] = P(j.haB);
  const [dx2, dy2] = P(j.haA);
  // aim direction: from the draw hand to the bow hand
  let ax = hx - dx2, ay = hy - dy2;
  const al = Math.hypot(ax, ay) || 1;
  ax /= al; ay /= al;
  const nx = -ay, ny = ax;
  const L = s * 1.55;
  const bend = s * (0.35 + 0.25 * drawK);
  const t1 = [hx + nx * L - ax * bend * 0.4, hy + ny * L - ay * bend * 0.4];
  const t2 = [hx - nx * L - ax * bend * 0.4, hy - ny * L - ay * bend * 0.4];
  g.strokeStyle = col;
  g.lineWidth = Math.max(1.4, s * 0.11);
  g.beginPath();
  g.moveTo(t1[0], t1[1]);
  g.quadraticCurveTo(hx + ax * bend, hy + ay * bend, t2[0], t2[1]);
  g.stroke();
  // string
  const sx = drawK > 0.05 ? dx2 : (t1[0] + t2[0]) / 2;
  const sy = drawK > 0.05 ? dy2 : (t1[1] + t2[1]) / 2;
  g.strokeStyle = "rgba(255,255,255,.7)";
  g.lineWidth = Math.max(0.6, s * 0.03);
  g.beginPath();
  g.moveTo(t1[0], t1[1]);
  g.lineTo(sx, sy);
  g.lineTo(t2[0], t2[1]);
  g.stroke();
  if (nocked) {
    g.strokeStyle = arrowCol;
    g.lineWidth = Math.max(1, s * 0.06);
    g.beginPath();
    g.moveTo(sx, sy);
    g.lineTo(hx + ax * s * 0.7, hy + ay * s * 0.7);
    g.stroke();
    g.globalCompositeOperation = "lighter";
    const R = s * 0.7;
    g.drawImage(glow(arrowCol === "#ffe08a" ? "255,214,110" : "220,235,255"), hx + ax * s * 0.7 - R, hy + ay * s * 0.7 - R, R * 2, R * 2);
    g.globalCompositeOperation = "source-over";
  }
};

const scroll = (k: number): PropFn => (g, P, j, s, back) => {
  if (back || k <= 0) return;
  const [hx, hy] = P(j.haB);
  const w = s * 1.1 * k;
  const h = s * 1.4;
  g.save();
  g.globalCompositeOperation = "lighter";
  const R = s * 2.2;
  g.globalAlpha = 0.6 * k;
  g.drawImage(glow("255,230,150"), hx - R, hy - R * 1.1, R * 2, R * 2);
  g.restore();
  const pg = g.createLinearGradient(hx, hy - h, hx + w, hy);
  pg.addColorStop(0, "#fff3d0");
  pg.addColorStop(1, "#d6b77a");
  g.fillStyle = pg;
  g.fillRect(hx - w * 0.1, hy - h * 0.85, w, h);
  g.fillStyle = "#a07a3a";
  g.fillRect(hx - w * 0.16, hy - h * 0.9, w * 1.12, s * 0.16);
  g.fillRect(hx - w * 0.16, hy + h * 0.12, w * 1.12, s * 0.16);
  g.strokeStyle = "rgba(90,60,20,.45)";
  g.lineWidth = Math.max(0.5, s * 0.04);
  for (let i = 0; i < 4; i++) {
    g.beginPath();
    g.moveTo(hx + w * 0.05, hy - h * 0.62 + i * h * 0.17);
    g.lineTo(hx + w * (0.7 - (i % 2) * 0.2), hy - h * 0.62 + i * h * 0.17);
    g.stroke();
  }
};

/* ───────────── Poses ───────────── */

const STAND = pose({ yaw: 0.35, aAb: 0.16, bAb: 0.16, aEl: 0.25, bEl: 0.25, aHip: 0.04, bHip: -0.06, bKn: 0.12 });
const ZEUS = (() => {
  const wind = pose({ yaw: 0.55, twist: -0.4, lean: -0.06, side: -0.08, bFl: -0.3, bAb: 2.45, bEl: 1.9, aFl: 0.9, aAb: 0.45, aEl: 0.2, bHip: -0.15, aHip: 0.25, aKn: 0.15 });
  const hurl = pose({ yaw: 0.75, twist: 0.4, bend: 0.18, side: 0.05, bFl: 1.65, bAb: 0.85, bEl: 0.05, aFl: -0.35, aAb: 0.5, aEl: 0.4, aHip: -0.1, bHip: 0.35, bKn: 0.35 });
  const follow = pose({ ...hurl, bend: 0.22, bFl: 1.25, bAb: 0.6, twist: 0.5 }, hurl);
  const glory = pose({ yaw: 0.25, aAb: 2.55, bAb: 2.55, aEl: 0.25, bEl: 0.25, lean: -0.08, nod: -0.25 });
  return [[0, STAND], [0.14, STAND], [0.24, wind], [0.3, hurl], [0.4, follow], [0.5, STAND], [0.58, wind], [0.64, hurl], [0.74, follow], [0.82, glory], [0.92, glory], [1, STAND]] as [number, Pose][];
})();
const POSEIDON = (() => {
  const hold = pose({ yaw: 0.3, bFl: 0.25, bAb: 0.55, bEl: 1.25, aAb: 0.3, aEl: 0.3 });
  const raise = pose({ yaw: 0.4, lean: -0.1, nod: -0.2, bFl: 0.2, bAb: 2.5, bEl: 0.3, aAb: 0.9, aFl: 0.3, aEl: 0.3, aHip: -0.1, bHip: 0.1 });
  const drive = pose({ yaw: 0.45, bend: 0.32, nod: 0.15, bFl: 1.1, bAb: 0.45, bEl: 0.9, aFl: 0.2, aAb: 0.6, aHip: 0.35, aKn: 0.45, bHip: -0.25, bKn: 0.1 });
  const sweep = pose({ yaw: -0.15, twist: -0.4, aFl: 1.3, aAb: 1.1, aEl: 0.2, bFl: 0.3, bAb: 0.6, bEl: 1.1 });
  const sweep2 = pose({ ...sweep, yaw: 0.6, twist: 0.4, aFl: 0.6, aAb: 1.5 }, sweep);
  return [[0, hold], [0.16, hold], [0.28, raise], [0.36, raise], [0.42, drive], [0.52, drive], [0.6, sweep], [0.74, sweep2], [0.84, hold], [1, hold]] as [number, Pose][];
})();
const HADES = (() => {
  const brood = pose({ yaw: 0.15, nod: 0.2, aFl: 0.3, aAb: 0.25, aEl: 1.4, bFl: 0.3, bAb: 0.25, bEl: 1.4 });
  const call = pose({ yaw: 0.1, bend: 0.25, nod: 0.25, aFl: 0.7, aAb: 0.55, aEl: 0.2, bFl: 0.7, bAb: 0.55, bEl: 0.2, aHip: 0.2, aKn: 0.3, bHip: -0.1 });
  const rise = pose({ yaw: 0.1, lean: -0.1, nod: -0.25, aAb: 2.2, aFl: 0.4, aEl: 0.35, bAb: 2.2, bFl: 0.4, bEl: 0.35 });
  const spread = pose({ yaw: 0.2, aAb: 1.45, bAb: 1.45, aEl: 0.1, bEl: 0.1, nod: -0.1 });
  return [[0, brood], [0.14, brood], [0.24, call], [0.34, rise], [0.46, rise], [0.56, call], [0.66, rise], [0.8, spread], [0.9, brood], [1, brood]] as [number, Pose][];
})();
/** Archer facing right: far arm holds the bow toward the target, near arm draws to the cheek. */
const archer = (drawK: number, aimUp: number): Pose =>
  pose({
    yaw: 1.15, twist: -0.25 * drawK, lean: -0.04, nod: -aimUp * 0.5, turn: 0.15,
    bFl: Math.PI / 2 + aimUp, bAb: 0.05, bEl: 0.05, bTw: 0,
    aFl: Math.PI / 2 + aimUp * 0.9, aAb: 0.1 + 0.15 * drawK, aEl: lerp(0.3, 2.5, drawK), aTw: 0.2,
    aHip: 0.25, bHip: -0.3, bKn: 0.1,
  });
const HERMES_FLY = pose({ yaw: 0.9, lean: 0.75, nod: -0.5, bFl: 1.2, bAb: 0.3, bEl: 0.2, aFl: -0.6, aAb: 0.4, aEl: 0.5, aHip: -0.3, aKn: 0.9, bHip: 0.15, bKn: 0.35 });
const HERMES_LAND = pose({ yaw: 0.3, bFl: 1.3, bAb: 0.3, bEl: 0.6, aAb: 0.3, aEl: 0.4, aHip: 0.15, aKn: 0.25 });

/* ───────────── The world ───────────── */

type Arrow = { x0: number; y0: number; x1: number; y1: number; t0: number; dur: number; silver: boolean; hit: boolean };

function makeRun(): WorldRun {
  let land: Target | null = null;
  let landProg: Program | null = null;
  let skyProg: Program | null = null;
  let landHour = -99;
  let landKey = "";
  let temple: ReturnType<typeof paintTemple> | null = null;
  let templeKey = "";
  const figs: Partial<Record<string, Fig>> = {};
  const fig = (id: keyof typeof CAST) => (figs[id] ||= CAST[id]());
  const parts = new Particles();
  let bolt: Bolt | null = null;
  let boltT = -9;
  let flashA = 0;
  let shake = 0;
  let arrows: Arrow[] = [];
  let lastP = 0;
  let lastSlot = "";
  const fired = new Set<string>();
  let surge = 0;
  let pal: Pal = palAt(KEYS, 12);

  const peak = (w: number, h: number) => {
    const narrow = w / h < 1.3;
    return { u: narrow ? 0.64 : 0.66, v: narrow ? 0.8 : 0.82 };
  };

  return {
    resize(gl, gw, gh) {
      landHour = -99;
      temple = null;
      if (!gl) return;
      landProg ||= program(gl, LAND);
      skyProg ||= program(gl, SKY);
      land = target(gl, gw, gh, land);
    },

    back(gl, gw, gh, f) {
      pal = palAt(KEYS, f.hour);
      const o = orb(f.hour);
      const pk = peak(f.w, f.h);
      if (!gl || !land || !landProg || !skyProg) {
        // 2D fallback: gradient sky, a painted mountain silhouette and a cloud band.
        const g = f.g;
        const sky = g.createLinearGradient(0, 0, 0, f.h);
        sky.addColorStop(0, pal.top);
        sky.addColorStop(0.45, pal.mid);
        sky.addColorStop(0.62, pal.hor);
        g.fillStyle = sky;
        g.fillRect(0, 0, f.w, f.h);
        const mx = pk.u * f.w, my = (1 - pk.v) * f.h;
        const mg = g.createLinearGradient(mx - f.h * 0.3, 0, mx + f.h * 0.3, 0);
        mg.addColorStop(0, pal.rockLit);
        mg.addColorStop(1, pal.rockShade);
        g.fillStyle = mg;
        g.beginPath();
        g.moveTo(mx - f.h * 0.6, f.h * 0.62);
        g.lineTo(mx - f.h * 0.075, my);
        g.lineTo(mx + f.h * 0.075, my);
        g.lineTo(mx + f.h * 0.6, f.h * 0.62);
        g.fill();
        const cg = g.createLinearGradient(0, f.h * 0.56, 0, f.h);
        cg.addColorStop(0, pal.cHaze);
        cg.addColorStop(0.3, pal.cLit);
        cg.addColorStop(1, pal.cShade);
        g.fillStyle = cg;
        g.fillRect(0, f.h * 0.58, f.w, f.h * 0.42);
        return;
      }
      const sunDir: [number, number, number] = [o.x < 0.5 ? -0.75 : 0.75, 0.35 + o.y * 0.4, 0.55];
      const key = `${gw}x${gh}`;
      if (Math.abs(f.hour - landHour) > 0.08 || key !== landKey) {
        landHour = f.hour;
        landKey = key;
        into(gl, land, gw, gh);
        draw(gl, landProg, {
          u_res: [gw, gh], u_time: 0, u_peak: [pk.u, pk.v], u_sun: sunDir,
          u_rockLit: rgb(pal.rockLit), u_rockShade: rgb(pal.rockShade), u_snowLit: rgb(pal.snowLit), u_snowShade: rgb(pal.snowShade), u_haze: rgb(pal.haze),
        });
      }
      into(gl, null, gw, gh);
      draw(gl, skyProg, {
        u_res: [gw, gh], u_time: f.level === "off" ? 30 : f.t, u_top: rgb(pal.top), u_mid: rgb(pal.mid), u_hor: rgb(pal.hor), u_sunCol: rgb(pal.sun), u_disc: rgb(pal.disc),
        u_cLit: rgb(pal.cLit), u_cShade: rgb(pal.cShade), u_cHaze: rgb(pal.cHaze), u_orb: [o.x, o.y, o.moon ? 1 : 0], u_stars: pal.stars as number,
        u_flash: flashA * 0.35, u_surge: surge, u_surgeAt: [0.52, Y_H - 0.06],
      }, { u_land: land.tex });
    },

    front(f) {
      const { g, w, h, p, dt, t } = f;
      const o = orb(f.hour);
      const pk = peak(w, h);
      const slot = f.act.slot;
      if (slot !== lastSlot || p < lastP - 0.2) {
        fired.clear();
        arrows = [];
        lastSlot = slot;
      }
      lastP = p;
      const once = (k: string, at: number) => {
        if (p >= at && !fired.has(k)) {
          fired.add(k);
          return true;
        }
        return false;
      };

      // Temple on the summit
      const tw = Math.min(h * 0.17, w * 0.2);
      const sunLeft = o.x < 0.5;
      const tk = `${Math.round(tw)}|${Math.round(f.hour * 10)}|${f.dpr}`;
      if (!temple || tk !== templeKey) {
        temple = paintTemple(tw, pal, sunLeft, f.dpr);
        templeKey = tk;
      }
      const tx = pk.u * w;
      const ty = (1 - pk.v) * h + 1;
      g.drawImage(temple.c, tx - temple.W / 2, ty - temple.H, temple.W, temple.H);
      const summit = { x: tx, y: ty - temple.H * 0.45 };

      // Figure lighting from the sun/moon and the palette
      const light: Light = {
        x: sunLeft ? -0.8 : 0.8, y: 0.45 + o.y * 0.3, z: 0.5,
        rim: `rgb(${rgbOf(pal.rim)})`, rimA: o.moon ? 0.55 : 0.85, amb: pal.amb, ambA: pal.ambA, key: `rgba(${rgbOf(pal.sun)},1)`,
      };

      // Entrance out of the clouds and exit back into them
      const rise = ease.out(p / 0.1) * (1 - ease.in((p - 0.9) / 0.1));
      const alpha = Math.min(1, p / 0.06) * (1 - step(p, 0.94, 1));
      const s = h * 0.064;
      const groundY = h * 0.64;
      const lift = (1 - rise) * h * 0.22;
      const breathe = Math.sin(t * 1.7) * 0.012;
      const idle = (q: Pose): Pose => ({ ...q, bend: q.bend + breathe, side: q.side + Math.sin(t * 0.6) * 0.015, aEl: q.aEl + breathe * 2, bEl: q.bEl + breathe * 2 });
      const glowCol = (tint: string, a: number) => ({ glow: `rgba(${tint},.9)`, glowA: a });
      const gx = w * (w / h < 1.3 ? 0.3 : 0.28);

      g.save();
      if (shake > 0) {
        g.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);
        shake = Math.max(0, shake - dt * 30);
      }

      if (slot === "focus") {
        // ── Zeus ──
        const q = idle(track(ZEUS, p));
        const charge = Math.max(bell(p, 0.16, 0.31), bell(p, 0.5, 0.65));
        const r = drawFigure(g, fig("zeus"), q, {
          x: gx, y: groundY + lift, scale: s, light, t, dt, alpha, fade: 0.32, wind: 0.25, ...glowCol("160,200,255", 0.25 + charge * 0.4), reach: 1,
        }, f.dpr);
        if (r) {
          const [hx, hy] = r.S(r.j.haB);
          if (charge > 0.05) {
            g.globalCompositeOperation = "lighter";
            const R = s * (1 + charge * 2.2);
            g.globalAlpha = charge;
            g.drawImage(glow("190,220,255"), hx - R, hy - R, R * 2, R * 2);
            g.globalAlpha = 1;
            g.globalCompositeOperation = "source-over";
            if (Math.random() < charge * dt * 40) parts.add({ kind: "spark", x: hx, y: hy, vx: (Math.random() - 0.5) * 120, vy: (Math.random() - 0.5) * 120, size: s * 0.5, life: 0.3 });
          }
          for (const [k, at, tgt] of [["b1", 0.3, -0.16], ["b2", 0.64, 0.14]] as [string, number, number][]) {
            if (once(k, at)) {
              const bx = tx + tgt * h;
              const by = ty + h * (0.1 + Math.abs(tgt) * 0.9);
              bolt = makeBolt(hx, hy, bx, by, h * 0.14);
              boltT = t;
              flashA = 1;
              shake = 7;
              parts.burst("spark", bx, by, 40, 260, s * 0.6, 0.6, -Math.PI / 2, Math.PI * 1.4);
              parts.burst("ember", bx, by, 14, 140, s * 0.5, 1.2);
              parts.burst("mist", bx, by, 6, 40, s * 3, 1.6);
            }
          }
        }
      } else if (slot === "week") {
        // ── Poseidon ──
        const q = idle(track(POSEIDON, p));
        const tg = Math.max(bell(p, 0.24, 0.5), bell(p, 0.58, 0.82) * 0.6);
        const r = drawFigure(g, fig("poseidon"), q, {
          x: gx, y: groundY + lift, scale: s, light, t, dt, alpha, fade: 0.32, wind: 0.3, ...glowCol("100,230,240", 0.22 + tg * 0.3), props: trident(tg), reach: 4.2,
        }, f.dpr);
        surge = bell(p, 0.42, 0.75) + bell(p, 0.6, 0.85) * 0.5;
        if (r) {
          const sx = w * 0.53;
          const sy = h * (1 - Y_H) + h * 0.06;
          if (p > 0.42 && p < 0.62) {
            const k = bell(p, 0.42, 0.62);
            for (let i = 0; i < Math.ceil(dt * 90 * k); i++) {
              parts.add({ kind: "spray", x: sx + (Math.random() - 0.5) * h * 0.2, y: sy, vx: (Math.random() - 0.5) * 60, vy: -h * (1.1 + Math.random() * 0.9), size: s * (1.8 + Math.random() * 2), life: 1.6 });
            }
            if (Math.random() < dt * 30) parts.add({ kind: "teal", x: sx + (Math.random() - 0.5) * h * 0.2, y: sy - Math.random() * h * 0.3, vx: 0, vy: -80, size: s * 0.8, life: 0.8 });
          }
          if (once("slam", 0.43)) {
            shake = 5;
            const [hx, hy] = r.S(r.j.haB);
            parts.burst("teal", hx, hy + s * 2.5, 30, 240, s * 0.6, 0.7, -Math.PI / 2, Math.PI * 1.6);
          }
          if (p > 0.6 && p < 0.84) {
            const k = (p - 0.6) / 0.24;
            const wx = lerp(w * 0.15, w * 0.95, k);
            for (let i = 0; i < Math.ceil(dt * 50); i++) {
              parts.add({ kind: "spray", x: wx + (Math.random() - 0.5) * h * 0.15, y: h * 0.62 + Math.random() * h * 0.08, vx: 120, vy: -h * (0.4 + Math.random() * 0.4), size: s * (1.5 + Math.random() * 1.6), life: 1.2 });
            }
          }
        }
      } else if (slot === "money") {
        // ── Hades ──
        const q = idle(track(HADES, p));
        const heat = step(p, 0.18, 0.34) * (1 - step(p, 0.86, 0.98));
        const fx = gx + s * 0.2;
        const fy = groundY + s * 4.0;
        // the gap in the clouds glows under his feet
        if (heat > 0.01) {
          g.save();
          g.globalCompositeOperation = "lighter";
          const R = s * (4 + heat * 3);
          g.globalAlpha = heat;
          g.translate(fx, fy);
          g.scale(1, 0.3);
          g.drawImage(glow("255,110,40", 0.2), -R, -R, R * 2, R * 2);
          g.restore();
        }
        drawFigure(g, fig("hades"), q, {
          x: gx, y: groundY + lift, scale: s, light: { ...light, rim: "rgb(255,140,60)", rimA: 0.4 + heat * 0.6, x: 0.2, y: -0.6 }, t, dt, alpha, fade: 0.32, wind: 0.1,
          ...glowCol("255,120,40", 0.15 + heat * 0.35),
        }, f.dpr);
        const surgeK = Math.max(bell(p, 0.3, 0.52), bell(p, 0.62, 0.84));
        const n = Math.ceil(dt * (20 + 160 * surgeK) * heat);
        for (let i = 0; i < n; i++) {
          const side = Math.random() < 0.5 ? -1 : 1;
          const ox = side * s * (1.2 + Math.random() * 2.6);
          parts.add({ kind: "fire", x: fx + ox, y: fy, vx: ox * 0.4 + (Math.random() - 0.5) * 30, vy: -h * (0.3 + surgeK * 0.9 + Math.random() * 0.4), size: s * (1.4 + surgeK * 1.6 + Math.random()), life: 0.7 + Math.random() * 0.5 });
          if (Math.random() < 0.15) parts.add({ kind: "ember", x: fx + ox, y: fy - Math.random() * s * 3, vx: (Math.random() - 0.5) * 120, vy: -h * (0.5 + Math.random() * 0.6), size: s * 0.35, life: 1.4 + Math.random() });
          if (Math.random() < 0.06) parts.add({ kind: "smoke", x: fx + ox, y: fy - s * 6, vx: 10, vy: -40, size: s * 4, life: 2.6 });
        }
      } else if (slot === "goals") {
        // ── Apollo & Artemis ──
        const shots: [string, number, boolean][] = [["a1", 0.3, false], ["s1", 0.42, true], ["a2", 0.6, false], ["s2", 0.72, true]];
        const drawK = (silver: boolean) => shots.filter((x) => x[2] === silver).reduce((m, [, at]) => Math.max(m, step(p, at - 0.1, at - 0.02) * (1 - step(p, at, at + 0.012))), 0);
        const nocked = (silver: boolean) => shots.some(([, at, sv]) => sv === silver && p > at - 0.11 && p < at);
        const ax = w * (w / h < 1.3 ? 0.17 : 0.18);
        const bx2 = w * (w / h < 1.3 ? 0.4 : 0.36);
        const aim = 0.45;
        for (const [id, x, silver] of [["apollo", ax, false], ["artemis", bx2, true]] as [keyof typeof CAST, number, boolean][]) {
          const dk = drawK(silver);
          const q = idle(archer(dk, aim));
          const r = drawFigure(g, fig(id), q, {
            x, y: groundY + lift + (silver ? s * 0.4 : 0), scale: silver ? s * 0.95 : s, light, t, dt, alpha, fade: 0.32, wind: 0.2,
            ...glowCol(silver ? "210,225,255" : "255,214,110", 0.18 + dk * 0.2),
            props: bow(silver ? "#dfe8f6" : "#e8b84a", dk, nocked(silver), silver ? "#e8f0ff" : "#ffe08a"), reach: 2,
          }, f.dpr);
          if (r) {
            for (const [k, at, sv] of shots) {
              if (sv !== silver || !once(k, at)) continue;
              const [hx, hy] = r.S(r.j.haB);
              const jitter = (Math.random() - 0.5) * tw * 0.4;
              arrows.push({ x0: hx, y0: hy, x1: summit.x + jitter, y1: summit.y - Math.random() * tw * 0.15, t0: t, dur: 0.9, silver, hit: false });
            }
          }
        }
      } else {
        // ── Hermes ──
        let x: number, y: number, sc: number, q: Pose;
        const loopK = p < 0.5 ? (p - 0.02) / 0.48 : 1;
        if (p < 0.46) {
          const th = loopK * Math.PI * 2.4 - 0.5;
          x = tx + Math.cos(th) * h * 0.42;
          y = ty + h * 0.05 + Math.sin(th * 2) * h * 0.08 - Math.sin(th) * h * 0.04;
          sc = s * (0.5 + 0.12 * Math.sin(th));
          const dirX = -Math.sin(th);
          q = pose({ ...HERMES_FLY, yaw: dirX > 0 ? 1.1 : -1.1 }, HERMES_FLY);
        } else if (p < 0.58) {
          const k = ease.inOut((p - 0.46) / 0.12);
          const th = 0.46 / 0.48 * Math.PI * 2.4 - 0.5;
          const x0 = tx + Math.cos(th) * h * 0.42;
          const y0 = ty + h * 0.05 + Math.sin(th * 2) * h * 0.08 - Math.sin(th) * h * 0.04;
          x = lerp(x0, gx, k);
          y = lerp(y0, groundY, k) - Math.sin(k * Math.PI) * h * 0.12;
          sc = lerp(s * 0.55, s, k);
          q = track([[0, pose({ ...HERMES_FLY, yaw: -1.1 }, HERMES_FLY)], [0.75, pose({ ...HERMES_FLY, lean: 0.2, yaw: -0.4 }, HERMES_FLY)], [1, HERMES_LAND]], k);
        } else if (p < 0.88) {
          x = gx;
          y = groundY + Math.sin(t * 2.4) * s * 0.12;
          sc = s;
          q = HERMES_LAND;
        } else {
          const k = ease.in((p - 0.88) / 0.12);
          x = lerp(gx, -w * 0.1, k);
          y = lerp(groundY, -h * 0.2, k);
          sc = s;
          q = pose({ ...HERMES_FLY, yaw: -1.1, lean: 0.4 }, HERMES_FLY);
        }
        const show = step(p, 0.6, 0.66) * (1 - step(p, 0.86, 0.9));
        const r = drawFigure(g, fig("hermes"), idle(q), {
          x, y, scale: sc, light, t, dt, alpha: Math.min(1, p / 0.04), wind: 0.35, ...glowCol("190,250,150", 0.2 + show * 0.2), props: scroll(show), reach: 1.5,
        }, f.dpr);
        if (r && Math.random() < dt * 40 && (p < 0.58 || p > 0.88)) {
          for (const an of [r.j.anA, r.j.anB]) {
            const [fx2, fy2] = r.S(an);
            parts.add({ kind: Math.random() < 0.5 ? "silver" : "gold", x: fx2, y: fy2, vx: (Math.random() - 0.5) * 30, vy: 20, size: sc * 0.5, life: 0.7 });
          }
        }
      }

      // Arrows in flight: a bright head and a glowing trail along an arc
      for (const a of arrows) {
        const k = (t - a.t0) / a.dur;
        if (k < 0) continue;
        if (k >= 1) {
          if (!a.hit) {
            a.hit = true;
            parts.burst(a.silver ? "silver" : "gold", a.x1, a.y1, 34, 200, s * 0.6, 0.8, -Math.PI / 2, Math.PI * 2);
            flashA = Math.max(flashA, 0.25);
          }
          continue;
        }
        const pt = (u: number) => [lerp(a.x0, a.x1, u), lerp(a.y0, a.y1, u) - Math.sin(u * Math.PI) * h * 0.12] as const;
        g.save();
        g.globalCompositeOperation = "lighter";
        const col = a.silver ? "220,235,255" : "255,214,110";
        for (let i = 0; i < 10; i++) {
          const u = Math.max(0, k - i * 0.025);
          const [x, y] = pt(u);
          const R = s * (0.8 - i * 0.06);
          g.globalAlpha = 1 - i / 10;
          g.drawImage(glow(col), x - R, y - R, R * 2, R * 2);
        }
        g.restore();
      }

      // Lightning
      if (bolt) {
        const age = t - boltT;
        const a = age < 0.08 ? 1 : age < 0.12 ? 0.3 : age < 0.2 ? 0.9 : Math.max(0, 1 - (age - 0.2) / 0.35);
        drawBolt(g, bolt, a, Math.max(1.2, s * 0.09));
        if (age > 0.6) bolt = null;
      }

      parts.max = f.level === "calm" ? 450 : 900;
      parts.step(dt);
      parts.draw(g);

      // Front mist: soft cloud wisps the gods stand in
      const mist = g.createLinearGradient(0, h * 0.7, 0, h);
      mist.addColorStop(0, `rgba(${rgbOf(pal.cLit)},0)`);
      mist.addColorStop(0.55, `rgba(${rgbOf(pal.cLit)},.35)`);
      mist.addColorStop(1, `rgba(${rgbOf(pal.cShade)},.6)`);
      g.fillStyle = mist;
      g.fillRect(0, h * 0.7, w, h * 0.3);
      const pf = puff(rgbOf(pal.cLit));
      for (let i = 0; i < 7; i++) {
        const x = ((i * 0.19 + t * 0.006 * (1 + (i % 3) * 0.4)) % 1.3 - 0.15) * w;
        const y = h * (0.84 + (i % 3) * 0.05);
        const R = h * (0.32 + (i % 2) * 0.12);
        g.globalAlpha = 0.55;
        g.drawImage(pf, x - R, y - R * 0.5, R * 2, R);
      }
      g.globalAlpha = 1;
      g.restore();

      flash(g, w, h, flashA * 0.18);
      flashA = Math.max(0, flashA - dt * 3.5);
    },

    dispose(gl) {
      if (!gl) return;
      if (land) {
        gl.deleteFramebuffer(land.fb);
        gl.deleteTexture(land.tex);
      }
      if (landProg) gl.deleteProgram(landProg.prog);
      if (skyProg) gl.deleteProgram(skyProg.prog);
    },
  };
}

export const OLYMPUS: WorldDef = {
  id: "olympus",
  title: "Olympus",
  icon: "🏛️",
  accent: "#c9a227",
  meta: "Tap a god to go",
  roles: {
    focus: { name: "Zeus", icon: "⚡", verb: "strikes", tint: "#9fc3ff" },
    week: { name: "Poseidon", icon: "🔱", verb: "raises the sea", tint: "#4fd6e0" },
    money: { name: "Hades", icon: "🔥", verb: "stokes the fire", tint: "#ff7a3d" },
    goals: { name: "Apollo & Artemis", icon: "🏹", verb: "take aim", tint: "#ffd36a" },
    next: { name: "Hermes", icon: "🪽", verb: "brings word", tint: "#b8f28a" },
  },
  make: makeRun,
};
