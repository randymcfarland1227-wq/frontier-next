/**
 * The North Pole (Aurora theme). Northern lights ripple over snowy peaks and a pine ridge; Santa's workshop glows on
 * the right with a lit tree and the striped pole beside it; snow falls the whole time. Each act:
 *  - Santa (focus): unrolls his list, reads it and ticks items off, then laughs.
 *  - The sleigh (week): Santa and his reindeer fly across the aurora while an elf waves.
 *  - The elves (money): carry presents out of the workshop and stack them, one per bill.
 *  - Snowball practice (goals): an elf throws at a target while the other cheers each hit.
 *  - Rudolph (next): flies down nose glowing, lands with a letter, and takes off again.
 */

import { draw, into, program, rgb, target, type Program, type Target } from "./gl";
import { palAt, rgbOf, type Keys } from "./sky";
import { CAST } from "./cast";
import { drawFigure, ease, lerp, pose, track, type Fig, type Light, type Pose } from "./rig";
import { Particles, glow, step } from "./fx";
import type { WorldDef, WorldRun } from "./world";

type Pal = {
  top: string; mid: string; hor: string; aurora: number; stars: number;
  snowLit: string; snowShade: string; hill: string; pine: string; haze: string; far: string;
  wall: string; wallShade: string; win: string; winA: number;
  rim: string; amb: string; ambA: number; sun: string;
};
const NIGHT: Pal = {
  top: "#01040e", mid: "#06173a", hor: "#0e3552", aurora: 1, stars: 1,
  snowLit: "#c6d8f4", snowShade: "#3a5486", hill: "#2a4272", pine: "#081a26", haze: "#173a5e", far: "#5a78aa",
  wall: "#7a3a22", wallShade: "#2a120a", win: "#ffc65a", winA: 1,
  rim: "#9ff0d0", amb: "#0a1a44", ambA: 0.3, sun: "#7fe0c0",
};
const TWILIGHT: Pal = {
  top: "#0b1a48", mid: "#2b4a8e", hor: "#f0a6a0", aurora: 0.35, stars: 0.25,
  snowLit: "#f2f0ff", snowShade: "#6a7ab8", hill: "#5a6aa8", pine: "#14243c", haze: "#8a8ec0", far: "#a8b0dc",
  wall: "#9a4a2c", wallShade: "#3a1a10", win: "#ffc65a", winA: 0.8,
  rim: "#ffd0c0", amb: "#1a2a6a", ambA: 0.18, sun: "#ffb8a0",
};
const NOON: Pal = {
  top: "#1c3a86", mid: "#4f7cc6", hor: "#d6e4f6", aurora: 0.12, stars: 0,
  snowLit: "#ffffff", snowShade: "#8ea4d2", hill: "#7c92c4", pine: "#1a2e44", haze: "#b4c6e6", far: "#c4d2ee",
  wall: "#a4522e", wallShade: "#4a2214", win: "#ffd27a", winA: 0.45,
  rim: "#fff2e0", amb: "#2a4a8a", ambA: 0.08, sun: "#fff2d6",
};
// Polar winter: the sun barely rises, so most hours are night or twilight.
const KEYS: Keys<Pal> = [[0, NIGHT], [7.5, NIGHT], [9.5, TWILIGHT], [12.5, NOON], [14.5, TWILIGHT], [16.8, NIGHT]];

const GROUND = 0.3; // uv height of the near snow field's far edge

const LAND = `
uniform vec3 u_snowLit, u_snowShade, u_hill, u_pine, u_haze, u_far;
vec3 snowAt(vec2 p, float h, float slope, vec3 lit, vec3 shade){
  float l = sat(.55 + slope * 1.6 + (fbm(p * vec2(9., 30.)) - .5) * .25);
  return mix(shade, lit, l);
}
void main(){
  float a = u_res.x / u_res.y;
  vec2 p = vec2(v_uv.x * a, v_uv.y);
  float e = 1.5 / u_res.y;
  vec4 col = vec4(0.);
  // far peaks
  float r1 = .5 + .2 * ridge(vec2(p.x * 1.3 + 2., 1.)) + (fbm(vec2(p.x * 6., 3.)) - .5) * .04;
  if (p.y < r1 + e){
    float k = smoothstep(r1 + e, r1 - e, p.y);
    float sl = (ridge(vec2(p.x * 1.3 + 2.02, 1.)) - ridge(vec2(p.x * 1.3 + 2., 1.))) / .02;
    float rib = fbm(vec2(p.x * 18., p.y * 4.));
    vec3 c = mix(u_far * .55, u_far, sat(.5 - sl * .25 + (rib - .5) * .9));
    c = mix(c, u_haze, .35 + .4 * sat(1. - (p.y - .4) * 4.));
    col = vec4(c, k);
  }
  // rolling hills with pines
  float r2 = .36 + .07 * fbm(vec2(p.x * 1.8, 7.));
  float tr = 0.;
  {
    float cell = p.x * 22.;
    float id = floor(cell);
    for (int k = -1; k <= 1; k++){
      float cid = id + float(k);
      float hh = hash(vec2(cid, 2.));
      if (hh > .25){
        float cx = (cid + .5 + (hash(vec2(cid, 5.)) - .5) * .6) / 22.;
        float base = .36 + .07 * fbm(vec2(cx * 1.8, 7.)) - .004;
        float th = .05 + .07 * hash(vec2(cid, 9.));
        float y = (p.y - base) / th;
        float halfw = (1. - y) * .022 * (.8 + hh * .5) * (1. + .25 * sin(y * 28.));
        if (y > 0. && y < 1. && abs(p.x - cx) < halfw) tr = max(tr, 1. - y * .3);
      }
    }
  }
  if (p.y < r2 + e || tr > 0.){
    float k = max(smoothstep(r2 + e, r2 - e, p.y), step(.01, tr));
    float sl = (fbm(vec2((p.x + .02) * 1.8, 7.)) - fbm(vec2(p.x * 1.8, 7.))) / .02;
    vec3 c = snowAt(p, r2, -sl * .2, mix(u_snowLit, u_hill, .35), u_hill * .7);
    if (tr > 0.) c = mix(u_pine, u_pine * 1.6 + vec3(.05), sat(fbm(p * 90.) - .4)) ;
    c = mix(c, u_haze, .25);
    col = mix(col, vec4(c, 1.), k);
  }
  // near snow field with drifts
  float r3 = ${GROUND} + .03 * fbm(vec2(p.x * 2.4, 4.)) + .012 * sin(p.x * 5.);
  if (p.y < r3 + e){
    float k = smoothstep(r3 + e, r3 - e, p.y);
    float dr = fbm3(vec2(p.x * 2.2, p.y * 5.));
    float dr2 = fbm3(vec2(p.x * 2.2, (p.y + .01) * 5.));
    float sl = (dr2 - dr) / .01;
    vec3 c = mix(u_snowShade, u_snowLit, sat(.7 + sl * .05 + (p.y - ${GROUND}) * 1.2));
    c *= .97 + .03 * noise(p * 300.);
    c *= .9 + .1 * smoothstep(0., .3, p.y);
    col = mix(col, vec4(c, 1.), k);
  }
  gl_FragColor = col;
}`;

const SKY = `
uniform sampler2D u_land;
uniform vec3 u_top, u_mid, u_hor;
uniform float u_aurora, u_stars, u_flash;
uniform vec2 u_nose; // Rudolph's nose (uv) for a red glow on the snow
uniform float u_noseA;
vec3 curtain(vec2 p, float base, float amp, float f, float seed, float sp){
  float x = p.x * f + seed;
  float wave = base + amp * (sin(x * 1.3 + u_time * sp) * .5 + fbm3(vec2(x * .7 + u_time * sp * .3, seed)) - .5);
  float d = p.y - wave;
  if (d < -.02) return vec3(0.);
  // vertical rays that shimmer sideways
  float rays = fbm(vec2(x * 9. + u_time * sp * 1.5 + fbm3(vec2(x * 2., u_time * .05)) * 2., d * 1.2));
  rays = pow(sat(rays * 1.3 - .2), 1.6);
  float body = exp(-max(d, 0.) * 5.5) * smoothstep(-.02, .015, d);
  float fold = .6 + .4 * sin(x * 3. - u_time * sp * 2.);
  vec3 c = mix(vec3(.15, 1., .55), vec3(.25, .85, 1.), sat(d * 3.));
  c = mix(c, vec3(.75, .3, .95), sat(d * 2.5 - .45));
  return c * body * (.35 + rays * 1.4) * fold;
}
void main(){
  vec2 uv = v_uv;
  float a = u_res.x / u_res.y;
  vec2 p = vec2(uv.x * a, uv.y);
  float t = sat((uv.y - .4) / .6);
  vec3 col = mix(u_hor, u_mid, smoothstep(0., .45, t));
  col = mix(col, u_top, smoothstep(.4, 1., t));
  if (u_stars > .01){
    for (int L = 0; L < 2; L++){
      float sc = L == 0 ? 60. : 140.;
      vec2 sp = p * sc;
      vec2 id = floor(sp);
      float hh = hash(id + float(L) * 13.);
      if (hh > (L == 0 ? .965 : .94)){
        vec2 o = vec2(hash(id + 3.1), hash(id + 7.7)) * .7 + .15;
        float b = smoothstep(L == 0 ? .13 : .08, 0., length(fract(sp) - o));
        b *= .6 + .4 * sin(u_time * (1.2 + hh * 3.) + hh * 50.);
        col += vec3(.85, .92, 1.) * b * u_stars * (L == 0 ? 1. : .55);
      }
    }
  }
  vec3 au = curtain(p, .66, .1, 1.1, 1.7, .05) + curtain(p, .74, .08, 1.6, 9.3, -.035) * .7 + curtain(p, .58, .06, 2.4, 4.1, .07) * .45;
  col += au * u_aurora;
  // the aurora's light spills onto the snow below
  vec4 land = texture2D(u_land, uv);
  vec3 lc = land.rgb + vec3(.1, .45, .3) * u_aurora * .25 * smoothstep(.45, .1, uv.y);
  col = mix(col, lc, land.a);
  // snow glints
  vec2 gp = floor(uv * u_res / 2.);
  float gh = hash(gp);
  if (land.a > .5 && uv.y < ${GROUND} + .04 && gh > .992){
    col += vec3(.9, .95, 1.) * (.5 + .5 * sin(u_time * 3. + gh * 90.)) * .6;
  }
  float nd = length(vec2((uv.x - u_nose.x) * a, uv.y - u_nose.y));
  col += vec3(1., .1, .05) * u_noseA * exp(-nd * nd * 160.) * .35;
  col += vec3(.8, .9, 1.) * u_flash;
  col *= .9 + .1 * smoothstep(1.2, .2, length(uv - .5));
  col += (hash(gl_FragCoord.xy) - .5) / 255.;
  gl_FragColor = vec4(col, 1.);
}`;

/* ───────────── Set pieces (painted once per size and hour) ───────────── */

function workshop(H: number, pal: Pal, dpr: number) {
  const w = H * 0.62;
  const h = H * 0.5;
  const c = document.createElement("canvas");
  c.width = Math.ceil(w * dpr);
  c.height = Math.ceil(h * dpr);
  const g = c.getContext("2d")!;
  g.scale(dpr, dpr);
  const wallTop = h * 0.5;
  const x0 = w * 0.1, x1 = w * 0.9;
  // log walls
  const logs = 7;
  for (let i = 0; i < logs; i++) {
    const y = wallTop + ((h - wallTop) * i) / logs;
    const lh = (h - wallTop) / logs;
    const lg = g.createLinearGradient(0, y, 0, y + lh);
    lg.addColorStop(0, pal.wall);
    lg.addColorStop(0.55, pal.wall);
    lg.addColorStop(1, pal.wallShade);
    g.fillStyle = lg;
    g.beginPath();
    g.roundRect(x0 - lh * 0.3, y, x1 - x0 + lh * 0.6, lh * 1.02, lh / 2);
    g.fill();
  }
  // shade toward the bottom and under the eaves
  const sg = g.createLinearGradient(0, wallTop, 0, h);
  sg.addColorStop(0, "rgba(0,0,0,.45)");
  sg.addColorStop(0.25, "rgba(0,0,0,0)");
  sg.addColorStop(1, "rgba(0,0,0,.25)");
  g.fillStyle = sg;
  g.fillRect(x0, wallTop, x1 - x0, h - wallTop);
  // windows with warm light
  const win = (x: number, y: number, ww: number, wh: number) => {
    g.fillStyle = pal.wallShade;
    g.fillRect(x - 3, y - 3, ww + 6, wh + 6);
    const wg = g.createRadialGradient(x + ww / 2, y + wh * 0.6, 0, x + ww / 2, y + wh * 0.6, ww);
    wg.addColorStop(0, "#fff3c0");
    wg.addColorStop(0.5, pal.win);
    wg.addColorStop(1, "#c4641c");
    g.fillStyle = wg;
    g.fillRect(x, y, ww, wh);
    g.fillStyle = pal.wallShade;
    g.fillRect(x + ww / 2 - 1, y, 2, wh);
    g.fillRect(x, y + wh / 2 - 1, ww, 2);
    // snow on the sill
    g.fillStyle = pal.snowLit;
    g.beginPath();
    g.roundRect(x - 4, y + wh + 1, ww + 8, 4, 2);
    g.fill();
  };
  const ww = w * 0.13, wh = h * 0.17;
  win(w * 0.2, wallTop + h * 0.1, ww, wh);
  win(w * 0.67, wallTop + h * 0.1, ww, wh);
  // door with a wreath
  const dw = w * 0.15, dh = h * 0.32;
  const dx = w * 0.5 - dw / 2, dy = h - dh;
  g.fillStyle = "#1f5a34";
  g.beginPath();
  g.roundRect(dx, dy, dw, dh, [dw / 2, dw / 2, 0, 0]);
  g.fill();
  g.strokeStyle = "rgba(0,0,0,.3)";
  g.lineWidth = 1;
  for (let i = 1; i < 3; i++) {
    g.beginPath();
    g.moveTo(dx + (dw * i) / 3, dy + dw * 0.4);
    g.lineTo(dx + (dw * i) / 3, h);
    g.stroke();
  }
  g.strokeStyle = "#2f7a3a";
  g.lineWidth = dw * 0.16;
  g.beginPath();
  g.arc(w * 0.5, dy + dh * 0.33, dw * 0.24, 0, Math.PI * 2);
  g.stroke();
  g.fillStyle = "#d4202c";
  g.beginPath();
  g.arc(w * 0.5, dy + dh * 0.33 + dw * 0.24, dw * 0.08, 0, Math.PI * 2);
  g.fill();
  // chimney
  g.fillStyle = "#6a2c20";
  g.fillRect(w * 0.7, h * 0.08, w * 0.08, h * 0.3);
  g.fillStyle = pal.snowLit;
  g.beginPath();
  g.roundRect(w * 0.69, h * 0.06, w * 0.1, h * 0.04, 3);
  g.fill();
  // roof: thick snow with a blue underside and icicles
  const roofY = wallTop + 2;
  g.fillStyle = pal.wallShade;
  g.beginPath();
  g.moveTo(0, roofY);
  g.lineTo(w * 0.5, h * 0.12);
  g.lineTo(w, roofY);
  g.closePath();
  g.fill();
  const rg = g.createLinearGradient(w * 0.2, h * 0.1, w * 0.8, roofY);
  rg.addColorStop(0, pal.snowLit);
  rg.addColorStop(1, pal.snowShade);
  g.fillStyle = rg;
  g.beginPath();
  g.moveTo(-w * 0.02, roofY - h * 0.02);
  g.quadraticCurveTo(w * 0.25, h * 0.26, w * 0.5, h * 0.09);
  g.quadraticCurveTo(w * 0.75, h * 0.26, w * 1.02, roofY - h * 0.02);
  g.quadraticCurveTo(w * 1.03, roofY + h * 0.035, w * 0.96, roofY + h * 0.03);
  for (let i = 0; i <= 10; i++) g.quadraticCurveTo(w * (0.96 - i * 0.092 + 0.046), roofY + h * (0.05 + (i % 2) * 0.012), w * (0.96 - (i + 1) * 0.092), roofY + h * 0.03);
  g.closePath();
  g.fill();
  g.fillStyle = pal.snowLit;
  for (let i = 0; i < 12; i++) {
    const x = w * (0.04 + i * 0.08);
    const len = h * (0.03 + ((i * 37) % 5) * 0.008);
    g.globalAlpha = 0.85;
    g.beginPath();
    g.moveTo(x - 2, roofY + h * 0.035);
    g.lineTo(x, roofY + h * 0.035 + len);
    g.lineTo(x + 2, roofY + h * 0.035);
    g.fill();
  }
  g.globalAlpha = 1;
  return { c, w, h, roofY, chimney: { x: w * 0.74, y: h * 0.06 }, door: { x: w * 0.5, y: h } };
}

function tree(H: number, pal: Pal, dpr: number) {
  const w = H * 0.3;
  const h = H * 0.5;
  const c = document.createElement("canvas");
  c.width = Math.ceil(w * dpr);
  c.height = Math.ceil(h * dpr);
  const g = c.getContext("2d")!;
  g.scale(dpr, dpr);
  g.fillStyle = "#3a2214";
  g.fillRect(w * 0.46, h * 0.74, w * 0.08, h * 0.24);
  const tiers = 5;
  const lights: [number, number][] = [];
  for (let i = 0; i < tiers; i++) {
    const k = i / tiers;
    const top = h * (0.06 + k * 0.21);
    const bot = h * (0.3 + k * 0.6);
    const half = w * (0.16 + k * 0.4);
    const tg = g.createLinearGradient(w / 2 - half, 0, w / 2 + half, 0);
    tg.addColorStop(0, "#0e3a24");
    tg.addColorStop(0.45, "#1f6a3a");
    tg.addColorStop(1, "#08261a");
    g.fillStyle = tg;
    g.beginPath();
    g.moveTo(w / 2, top);
    g.quadraticCurveTo(w / 2 - half * 0.5, (top + bot) / 2, w / 2 - half, bot);
    for (let j = 0; j <= 6; j++) g.quadraticCurveTo(w / 2 - half + ((j + 0.5) * half * 2) / 7, bot + h * 0.025, w / 2 - half + ((j + 1) * half * 2) / 7, bot);
    g.quadraticCurveTo(w / 2 + half * 0.5, (top + bot) / 2, w / 2, top);
    g.fill();
    // snow on the tips
    g.fillStyle = pal.snowLit;
    g.globalAlpha = 0.85;
    for (let j = 0; j < 5; j++) {
      const x = w / 2 - half * 0.85 + (j * half * 1.7) / 4;
      g.beginPath();
      g.ellipse(x, bot - h * 0.008, half * 0.13, h * 0.012, 0, 0, Math.PI * 2);
      g.fill();
    }
    g.globalAlpha = 1;
    for (let j = 0; j < 4 + i; j++) lights.push([w / 2 - half * 0.8 + ((j + 0.5) * half * 1.6) / (4 + i), top + (bot - top) * (0.55 + ((j * 7) % 5) * 0.08)]);
  }
  return { c, w, h, lights, star: [w / 2, h * 0.07] as [number, number] };
}

/* ───────────── Reindeer, sleigh, presents ───────────── */

/** A reindeer in side view facing right (dir = 1) or left (-1). `run` 0..1 phase of the gallop. */
function reindeer(g: CanvasRenderingContext2D, x: number, y: number, s: number, run: number, dir: number, nose: number, rim: string, flying: boolean) {
  g.save();
  g.translate(x, y);
  g.scale(dir, 1);
  const ph = run * Math.PI * 2;
  const body = "#8a5a36", dark = "#4a2c18", light = "#c8986a";
  // legs: two segments each, phase-shifted (flying gallop stretches them fore and aft)
  const leg = (hx: number, hy: number, a: number, len: number, front: boolean, near: boolean) => {
    g.strokeStyle = near ? body : dark;
    g.lineWidth = s * 0.11;
    g.lineCap = "round";
    const still = !flying && run === 0;
    const k1 = flying ? (front ? 0.9 : -0.9) + Math.sin(a) * 0.35 : still ? (front ? 0.08 : -0.06) : Math.sin(a) * 0.6;
    const k2 = flying ? (front ? -0.9 : 0.7) : still ? (front ? -0.06 : 0.1) : Math.max(0, Math.cos(a)) * (front ? -1.1 : 1.1);
    const kx = hx + Math.sin(k1) * len, ky = hy + Math.cos(k1) * len;
    const fx = kx + Math.sin(k1 + k2) * len * 0.9, fy = ky + Math.cos(k1 + k2) * len * 0.9;
    g.beginPath();
    g.moveTo(hx, hy);
    g.lineTo(kx, ky);
    g.lineTo(fx, fy);
    g.stroke();
    g.fillStyle = "#2a1a10";
    g.beginPath();
    g.ellipse(fx, fy, s * 0.07, s * 0.05, 0, 0, Math.PI * 2);
    g.fill();
  };
  leg(s * 0.45, s * 0.05, ph + 0.6, s * 0.4, true, false);
  leg(-s * 0.4, s * 0.05, ph + 2.6, s * 0.4, false, false);
  // body
  const bg = g.createLinearGradient(0, -s * 0.25, 0, s * 0.28);
  bg.addColorStop(0, light);
  bg.addColorStop(0.5, body);
  bg.addColorStop(1, dark);
  g.fillStyle = bg;
  g.beginPath();
  g.ellipse(0, 0, s * 0.62, s * 0.26, -0.04, 0, Math.PI * 2);
  g.fill();
  // pale belly and rump
  g.fillStyle = "#e8d2b0";
  g.globalAlpha = 0.7;
  g.beginPath();
  g.ellipse(-s * 0.05, s * 0.16, s * 0.4, s * 0.08, 0, 0, Math.PI * 2);
  g.fill();
  g.beginPath();
  g.ellipse(-s * 0.58, -s * 0.06, s * 0.09, s * 0.12, 0, 0, Math.PI * 2);
  g.fill();
  g.globalAlpha = 1;
  // neck and head
  const bob = Math.sin(ph * 2) * s * 0.03;
  g.fillStyle = body;
  g.beginPath();
  g.moveTo(s * 0.35, -s * 0.18);
  g.quadraticCurveTo(s * 0.6, -s * 0.5 + bob, s * 0.72, -s * 0.62 + bob);
  g.lineTo(s * 0.86, -s * 0.5 + bob);
  g.quadraticCurveTo(s * 0.7, -s * 0.2, s * 0.55, s * 0.1);
  g.fill();
  g.fillStyle = "#f0e2c8";
  g.beginPath();
  g.ellipse(s * 0.6, -s * 0.28 + bob, s * 0.1, s * 0.16, 0.5, 0, Math.PI * 2);
  g.fill();
  const hx = s * 0.82, hy = -s * 0.64 + bob;
  const hg = g.createLinearGradient(hx, hy - s * 0.12, hx, hy + s * 0.1);
  hg.addColorStop(0, light);
  hg.addColorStop(1, body);
  g.fillStyle = hg;
  g.beginPath();
  g.ellipse(hx, hy, s * 0.17, s * 0.11, 0.35, 0, Math.PI * 2);
  g.fill();
  g.beginPath();
  g.ellipse(hx + s * 0.15, hy + s * 0.06, s * 0.1, s * 0.07, 0.4, 0, Math.PI * 2);
  g.fill();
  // ear and eye
  g.fillStyle = dark;
  g.beginPath();
  g.ellipse(hx - s * 0.1, hy - s * 0.1, s * 0.09, s * 0.035, -0.7, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = "#120a06";
  g.beginPath();
  g.arc(hx + s * 0.03, hy - s * 0.02, s * 0.025, 0, Math.PI * 2);
  g.fill();
  // antlers
  g.strokeStyle = "#d8c4a0";
  g.lineWidth = s * 0.04;
  g.lineCap = "round";
  for (const k of [0, 1]) {
    const ax = hx - s * 0.02 - k * s * 0.06, ay = hy - s * 0.09;
    const sw = k ? 0.85 : 1;
    g.globalAlpha = k ? 0.6 : 1;
    g.beginPath();
    g.moveTo(ax, ay);
    g.quadraticCurveTo(ax - s * 0.25 * sw, ay - s * 0.15, ax - s * 0.2 * sw, ay - s * 0.42 * sw);
    g.moveTo(ax - s * 0.12 * sw, ay - s * 0.12);
    g.lineTo(ax + s * 0.02, ay - s * 0.26 * sw);
    g.moveTo(ax - s * 0.2 * sw, ay - s * 0.28 * sw);
    g.lineTo(ax - s * 0.06 * sw, ay - s * 0.4 * sw);
    g.moveTo(ax - s * 0.22 * sw, ay - s * 0.2 * sw);
    g.lineTo(ax - s * 0.34 * sw, ay - s * 0.3 * sw);
    g.stroke();
  }
  g.globalAlpha = 1;
  // tail
  g.fillStyle = "#f0e2c8";
  g.beginPath();
  g.ellipse(-s * 0.64, -s * 0.12, s * 0.06, s * 0.04, 0.6, 0, Math.PI * 2);
  g.fill();
  // near legs in front of the body
  leg(s * 0.38, s * 0.12, ph, s * 0.4, true, true);
  leg(-s * 0.45, s * 0.12, ph + 2.0, s * 0.4, false, true);
  // harness strap
  g.strokeStyle = "#7a1418";
  g.lineWidth = s * 0.07;
  g.beginPath();
  g.ellipse(s * 0.2, 0, s * 0.06, s * 0.25, 0, 0, Math.PI * 2);
  g.stroke();
  g.fillStyle = "#f0c84a";
  g.beginPath();
  g.arc(s * 0.2, -s * 0.24, s * 0.04, 0, Math.PI * 2);
  g.fill();
  // rim light along the back
  g.strokeStyle = rim;
  g.globalAlpha = 0.6;
  g.lineWidth = s * 0.03;
  g.beginPath();
  g.ellipse(0, 0, s * 0.6, s * 0.245, -0.04, Math.PI * 1.1, Math.PI * 1.85);
  g.stroke();
  g.globalAlpha = 1;
  // nose
  const nx = hx + s * 0.24, ny = hy + s * 0.07;
  g.fillStyle = nose > 0 ? "#ff2a1a" : "#2a1a10";
  g.beginPath();
  g.arc(nx, ny, s * (nose > 0 ? 0.055 : 0.035), 0, Math.PI * 2);
  g.fill();
  if (nose > 0) {
    g.globalCompositeOperation = "lighter";
    const R = s * (0.4 + nose * 0.5);
    g.globalAlpha = nose;
    g.drawImage(glow("255,60,40", 0.25), nx - R, ny - R, R * 2, R * 2);
  }
  g.restore();
  return { nose: [x + dir * (hx + s * 0.24), y + hy + s * 0.07] as [number, number] };
}

function sleigh(g: CanvasRenderingContext2D, x: number, y: number, s: number) {
  g.save();
  g.translate(x, y);
  // runners
  g.strokeStyle = "#f0c84a";
  g.lineWidth = s * 0.06;
  g.beginPath();
  g.moveTo(-s * 0.7, s * 0.38);
  g.lineTo(s * 0.55, s * 0.38);
  g.quadraticCurveTo(s * 0.85, s * 0.38, s * 0.8, s * 0.1);
  g.stroke();
  // sack
  g.fillStyle = "#8a6a3a";
  g.beginPath();
  g.ellipse(-s * 0.45, -s * 0.25, s * 0.3, s * 0.32, -0.3, 0, Math.PI * 2);
  g.fill();
  // Santa: red coat, white beard, hat
  g.fillStyle = "#c81e2a";
  g.beginPath();
  g.ellipse(s * 0.1, -s * 0.22, s * 0.24, s * 0.3, 0, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = "#f2d2b6";
  g.beginPath();
  g.arc(s * 0.16, -s * 0.58, s * 0.12, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = "#fff";
  g.beginPath();
  g.ellipse(s * 0.2, -s * 0.46, s * 0.13, s * 0.14, 0.2, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = "#c81e2a";
  g.beginPath();
  g.moveTo(s * 0.03, -s * 0.66);
  g.quadraticCurveTo(s * 0.12, -s * 0.9, -s * 0.12, -s * 0.8);
  g.lineTo(s * 0.28, -s * 0.66);
  g.fill();
  g.fillStyle = "#fff";
  g.beginPath();
  g.arc(-s * 0.13, -s * 0.8, s * 0.05, 0, Math.PI * 2);
  g.fill();
  // body of the sleigh
  const sg = g.createLinearGradient(0, -s * 0.2, 0, s * 0.35);
  sg.addColorStop(0, "#e0303a");
  sg.addColorStop(1, "#6a0c14");
  g.fillStyle = sg;
  g.beginPath();
  g.moveTo(-s * 0.8, -s * 0.25);
  g.quadraticCurveTo(-s * 0.85, s * 0.3, -s * 0.5, s * 0.3);
  g.lineTo(s * 0.4, s * 0.3);
  g.quadraticCurveTo(s * 0.75, s * 0.25, s * 0.7, -s * 0.05);
  g.quadraticCurveTo(s * 0.4, -s * 0.05, s * 0.3, s * 0.05);
  g.lineTo(-s * 0.6, s * 0.05);
  g.quadraticCurveTo(-s * 0.65, -s * 0.2, -s * 0.8, -s * 0.25);
  g.fill();
  g.strokeStyle = "#f0c84a";
  g.lineWidth = s * 0.035;
  g.stroke();
  g.restore();
}

function present(g: CanvasRenderingContext2D, x: number, y: number, s: number, hue: number) {
  const cols = [["#d4202c", "#7a0c14"], ["#2f8a4a", "#0f4a22"], ["#2a6ac8", "#103a7a"], ["#e0a020", "#8a5a08"], ["#8a3ac8", "#4a1a7a"]][hue % 5];
  const d = s * 0.35;
  g.fillStyle = cols[1];
  g.beginPath();
  g.moveTo(x + s / 2, y - s);
  g.lineTo(x + s / 2 + d, y - s - d * 0.5);
  g.lineTo(x + s / 2 + d, y - d * 0.5);
  g.lineTo(x + s / 2, y);
  g.fill();
  g.fillStyle = cols[0];
  g.fillRect(x - s / 2, y - s, s, s);
  g.fillStyle = "#fff";
  g.globalAlpha = 0.25;
  g.beginPath();
  g.moveTo(x - s / 2, y - s);
  g.lineTo(x - s / 2 + d, y - s - d * 0.5);
  g.lineTo(x + s / 2 + d, y - s - d * 0.5);
  g.lineTo(x + s / 2, y - s);
  g.fill();
  g.globalAlpha = 1;
  g.fillStyle = "#f6e08a";
  g.fillRect(x - s * 0.08, y - s, s * 0.16, s);
  g.beginPath();
  g.ellipse(x - s * 0.14, y - s - s * 0.1, s * 0.16, s * 0.09, 0.5, 0, Math.PI * 2);
  g.ellipse(x + s * 0.14, y - s - s * 0.1, s * 0.16, s * 0.09, -0.5, 0, Math.PI * 2);
  g.fill();
}

/* ───────────── Poses ───────────── */

const walk = (ph: number, dir: number, carry = false): Pose => {
  const s = Math.sin(ph), c = Math.cos(ph);
  return pose({
    yaw: dir * 1.15, bend: 0.06, nod: -0.05,
    aHip: s * 0.5, bHip: -s * 0.5, aKn: Math.max(0, -c) * 0.8 + 0.08, bKn: Math.max(0, c) * 0.8 + 0.08,
    aFl: carry ? 1.25 : -s * 0.55, bFl: carry ? 1.25 : s * 0.55, aEl: carry ? 0.9 : 0.4, bEl: carry ? 0.9 : 0.4, aAb: carry ? 0.15 : 0.12, bAb: carry ? 0.15 : 0.12,
  });
};
const SANTA_LIST = (() => {
  const idle = pose({ yaw: 0.25, aEl: 0.3, bEl: 0.3, aAb: 0.25, bAb: 0.25 });
  const hold = pose({ yaw: 0.1, turn: 0.45, nod: 0.12, bFl: 0.75, bAb: 0.75, bEl: 0.9, aFl: 0.5, aAb: 0.2, aEl: 1.5 });
  const read = pose({ ...hold, nod: 0.2, cock: 0.1, turn: 0.5 }, hold);
  const tick = pose({ ...hold, aFl: 0.9, aAb: 0.7, aEl: 1.1, nod: 0.25 }, hold);
  const laugh = pose({ yaw: 0.1, lean: -0.14, nod: -0.32, aFl: 0.5, aAb: 0.4, aEl: 1.7, bFl: 0.5, bAb: 0.4, bEl: 1.7 });
  return [[0, idle], [0.12, idle], [0.2, hold], [0.36, read], [0.42, tick], [0.48, read], [0.54, tick], [0.6, read], [0.66, tick], [0.72, read], [0.78, laugh], [0.92, laugh], [1, idle]] as [number, Pose][];
})();
const WAVE = (t: number) => pose({ yaw: 0.5, nod: -0.3, bAb: 2.5, bEl: 0.5 + Math.sin(t * 9) * 0.45, bFl: 0.2, aAb: 0.2, aEl: 0.3 });
const CHEER = (k: number, t: number) => pose({ yaw: 0.3, nod: -0.2 * k, aAb: 0.3 + 2.2 * k, bAb: 0.3 + 2.2 * k, aEl: 0.3 + Math.sin(t * 10) * 0.2 * k, bEl: 0.3 - Math.sin(t * 10) * 0.2 * k, aKn: 0.2 * (1 - k), bKn: 0.2 * (1 - k) });
const THROW = (k: number): Pose => {
  // k: 0 ready → 0.5 wind-up → 1 release follow-through
  const ready = pose({ yaw: 0.9, bFl: 0.6, bEl: 1.4, aFl: 0.5, aEl: 0.6 });
  const wind = pose({ yaw: 1.2, twist: -0.4, lean: -0.08, bFl: -0.6, bAb: 1.6, bEl: 1.6, aFl: 1.2, aAb: 0.2, aEl: 0.2, aHip: 0.35, bHip: -0.2, bKn: 0.3 });
  const rel = pose({ yaw: 0.9, twist: 0.45, bend: 0.2, bFl: 1.9, bAb: 0.6, bEl: 0.1, aFl: -0.2, aEl: 0.5, aHip: -0.1, bHip: 0.35, aKn: 0.3 });
  return k < 0.5 ? track([[0, ready], [1, wind]], k * 2) : track([[0, wind], [0.35, rel], [1, ready]], (k - 0.5) * 2, ease.out);
};

/* ───────────── The world ───────────── */

type Ball = { x0: number; y0: number; x1: number; y1: number; t0: number; dur: number; done: boolean };

function makeRun(): WorldRun {
  let land: Target | null = null;
  let landProg: Program | null = null;
  let skyProg: Program | null = null;
  let landKey = "";
  let shop: ReturnType<typeof workshop> | null = null;
  let fir: ReturnType<typeof tree> | null = null;
  let setKey = "";
  let pal: Pal = palAt(KEYS, 0);
  const figs: Partial<Record<string, Fig>> = {};
  const fig = (id: keyof typeof CAST, k = "") => (figs[id + k] ||= CAST[id]());
  const parts = new Particles();
  const flakes: { x: number; y: number; r: number; v: number; ph: number }[] = [];
  let balls: Ball[] = [];
  let wobble = 0;
  let noseUV: [number, number] = [-1, -1];
  let noseA = 0;
  let lastSlot = "";
  let lastP = 0;
  const fired = new Set<string>();

  return {
    resize(gl, gw, gh) {
      landKey = "";
      shop = null;
      if (!gl) return;
      landProg ||= program(gl, LAND);
      skyProg ||= program(gl, SKY);
      land = target(gl, gw, gh, land);
    },

    back(gl, gw, gh, f) {
      pal = palAt(KEYS, f.hour);
      if (!gl || !land || !landProg || !skyProg) {
        const g = f.g;
        const sky = g.createLinearGradient(0, 0, 0, f.h);
        sky.addColorStop(0, pal.top);
        sky.addColorStop(0.5, pal.mid);
        sky.addColorStop(0.7, pal.hor);
        g.fillStyle = sky;
        g.fillRect(0, 0, f.w, f.h);
        g.fillStyle = pal.hill;
        g.fillRect(0, f.h * 0.6, f.w, f.h * 0.1);
        const sn = g.createLinearGradient(0, f.h * (1 - GROUND), 0, f.h);
        sn.addColorStop(0, pal.snowLit);
        sn.addColorStop(1, pal.snowShade);
        g.fillStyle = sn;
        g.fillRect(0, f.h * (1 - GROUND), f.w, f.h * GROUND);
        return;
      }
      const key = `${gw}x${gh}|${Math.round(f.hour * 8)}`;
      if (key !== landKey) {
        landKey = key;
        into(gl, land, gw, gh);
        draw(gl, landProg, {
          u_res: [gw, gh], u_time: 0, u_snowLit: rgb(pal.snowLit), u_snowShade: rgb(pal.snowShade), u_hill: rgb(pal.hill),
          u_pine: rgb(pal.pine), u_haze: rgb(pal.haze), u_far: rgb(pal.far),
        });
      }
      into(gl, null, gw, gh);
      draw(gl, skyProg, {
        u_res: [gw, gh], u_time: f.level === "off" ? 40 : f.t, u_top: rgb(pal.top), u_mid: rgb(pal.mid), u_hor: rgb(pal.hor),
        u_aurora: pal.aurora as number, u_stars: pal.stars as number, u_flash: 0, u_nose: noseUV, u_noseA: noseA,
      }, { u_land: land.tex });
    },

    front(f) {
      const { g, w, h, p, dt, t } = f;
      const slot = f.act.slot;
      if (slot !== lastSlot || p < lastP - 0.2) {
        fired.clear();
        balls = [];
        lastSlot = slot;
      }
      lastP = p;
      const once = (k: string, at: number) => (p >= at && !fired.has(k) ? (fired.add(k), true) : false);
      const ground = h * (1 - GROUND) + h * 0.13;
      const narrow = w / h < 1.3;

      // Set pieces
      const sk = `${Math.round(h)}|${Math.round(f.hour * 8)}|${f.dpr}`;
      if (!shop || sk !== setKey) {
        shop = workshop(h, pal, f.dpr);
        fir = tree(h, pal, f.dpr);
        setKey = sk;
      }
      const shopX = w * (narrow ? 0.8 : 0.76) - shop.w / 2;
      const shopY = h * (1 - GROUND) + h * 0.05 - shop.h;
      // warm light from the windows onto the snow
      if (pal.winA > 0.1) {
        g.save();
        g.globalCompositeOperation = "lighter";
        g.globalAlpha = 0.35 * (pal.winA as number);
        const R = shop.w * 0.9;
        g.translate(shopX + shop.w / 2, shopY + shop.h + h * 0.03);
        g.scale(1, 0.25);
        g.drawImage(glow("255,170,80", 0.15), -R, -R, R * 2, R * 2);
        g.restore();
      }
      g.drawImage(shop.c, shopX, shopY, shop.w, shop.h);
      // string lights along the eaves
      for (let i = 0; i < 12; i++) {
        const k = i / 11;
        const lx = shopX + shop.w * (0.02 + k * 0.96);
        const ly = shopY + shop.roofY + shop.h * (0.06 + Math.sin(k * Math.PI * 6) * 0.01);
        const on = 0.55 + 0.45 * Math.sin(t * 2 + i * 1.7);
        const col = ["255,80,80", "120,255,140", "255,220,90", "110,170,255"][i % 4];
        g.globalCompositeOperation = "lighter";
        g.globalAlpha = on;
        const R = h * 0.022;
        g.drawImage(glow(col), lx - R, ly - R, R * 2, R * 2);
      }
      g.globalAlpha = 1;
      g.globalCompositeOperation = "source-over";
      // chimney smoke
      if (Math.random() < dt * 6) parts.add({ kind: "smoke", x: shopX + shop.chimney.x, y: shopY + shop.chimney.y, vx: 8 + Math.random() * 6, vy: -18, size: h * 0.06, life: 4 });

      // Tree with twinkling lights and a glowing star
      const treeX = w * (narrow ? 0.56 : 0.56) - fir!.w / 2;
      const treeY = h * (1 - GROUND) + h * 0.1 - fir!.h;
      g.drawImage(fir!.c, treeX, treeY, fir!.w, fir!.h);
      g.globalCompositeOperation = "lighter";
      fir!.lights.forEach(([lx, ly], i) => {
        const on = 0.5 + 0.5 * Math.sin(t * (1.5 + (i % 3) * 0.7) + i * 2.1);
        g.globalAlpha = on;
        const R = h * 0.018;
        g.drawImage(glow(["255,80,80", "255,220,90", "110,170,255", "200,120,255"][i % 4]), treeX + lx - R, treeY + ly - R, R * 2, R * 2);
      });
      const [sx, sy] = fir!.star;
      g.globalAlpha = 0.8 + 0.2 * Math.sin(t * 3);
      const SR = h * 0.07;
      g.drawImage(glow("255,220,120", 0.2), treeX + sx - SR, treeY + sy - SR, SR * 2, SR * 2);
      g.globalAlpha = 1;
      g.globalCompositeOperation = "source-over";
      g.fillStyle = "#ffe48a";
      g.beginPath();
      for (let i = 0; i < 10; i++) {
        const a = -Math.PI / 2 + (i * Math.PI) / 5;
        const r = i % 2 ? h * 0.012 : h * 0.028;
        g.lineTo(treeX + sx + Math.cos(a) * r, treeY + sy + Math.sin(a) * r);
      }
      g.fill();

      // The pole
      const poleX = w * (narrow ? 0.94 : 0.92);
      const poleTop = h * 0.46;
      const poleBot = ground - h * 0.06;
      const pw = h * 0.024;
      g.save();
      g.beginPath();
      g.rect(poleX - pw, poleTop, pw * 2, poleBot - poleTop);
      g.clip();
      g.fillStyle = "#f6f2ea";
      g.fillRect(poleX - pw, poleTop, pw * 2, poleBot - poleTop);
      g.fillStyle = "#d4202c";
      for (let y = poleTop - pw * 4; y < poleBot; y += pw * 2.4) {
        g.beginPath();
        g.moveTo(poleX - pw, y);
        g.lineTo(poleX + pw, y - pw * 1.2);
        g.lineTo(poleX + pw, y - pw * 0.1);
        g.lineTo(poleX - pw, y + pw * 1.1);
        g.fill();
      }
      const sh = g.createLinearGradient(poleX - pw, 0, poleX + pw, 0);
      sh.addColorStop(0, "rgba(0,0,40,.35)");
      sh.addColorStop(0.4, "rgba(255,255,255,.15)");
      sh.addColorStop(1, "rgba(0,0,40,.45)");
      g.fillStyle = sh;
      g.fillRect(poleX - pw, poleTop, pw * 2, poleBot - poleTop);
      g.restore();
      const bg = g.createRadialGradient(poleX - pw * 0.6, poleTop - pw * 1.8, 0, poleX, poleTop - pw * 1.2, pw * 2);
      bg.addColorStop(0, "#fff6c0");
      bg.addColorStop(0.5, "#e8b830");
      bg.addColorStop(1, "#7a5208");
      g.fillStyle = bg;
      g.beginPath();
      g.arc(poleX, poleTop - pw * 1.2, pw * 1.7, 0, Math.PI * 2);
      g.fill();

      const light: Light = {
        x: -0.6, y: 0.5, z: 0.5, rim: `rgb(${rgbOf(pal.rim)})`, rimA: 0.75, amb: pal.amb, ambA: pal.ambA, key: `rgba(${rgbOf(pal.sun)},1)`,
      };
      const s = h * 0.06;
      const enter = Math.min(1, p / 0.05) * (1 - step(p, 0.95, 1));
      const contact = (x: number, y: number, r: number) => {
        g.fillStyle = "rgba(10,20,50,.28)";
        g.beginPath();
        g.ellipse(x, y, r, r * 0.22, 0, 0, Math.PI * 2);
        g.fill();
      };
      const stand = (id: keyof typeof CAST, q: Pose, x: number, sc: number, extra: Partial<Parameters<typeof drawFigure>[3]> = {}, k = "", lift = 0) => {
        const fg = fig(id, k);
        const foot = 4.15 * (fg.body.thigh + fg.body.shin + fg.body.ankle) / 4.15;
        contact(x, ground, sc * 1.2);
        return drawFigure(g, fg, q, { x, y: ground - foot * sc - lift, scale: sc, light, t, dt, alpha: enter, wind: 0.2, ...extra }, f.dpr);
      };
      noseA = Math.max(0, noseA - dt * 2);

      if (slot === "focus") {
        // ── Santa checks his list ──
        const x = w * (narrow ? 0.3 : 0.3);
        const q = track(SANTA_LIST, p);
        const laugh = step(p, 0.76, 0.8) * (1 - step(p, 0.92, 0.96));
        const bounce = laugh * Math.abs(Math.sin(t * 9)) * s * 0.15;
        const unroll = step(p, 0.18, 0.34) * (1 - step(p, 0.74, 0.8));
        const checks = Math.min(5, Math.max(1, f.act.count));
        const ticked = Math.min(checks, Math.floor(step(p, 0.4, 0.7) * checks + 0.0001 + (p > 0.7 ? checks : 0)));
        stand("santa", { ...q, bend: q.bend + Math.sin(t * 1.6) * 0.012 }, x, s * 1.05, {
          reach: 3,
          props: (gg, P, j, sc, back) => {
            if (back || unroll <= 0.02) return;
            const [bx, by] = P(j.haB);
            const top = by - sc * 0.1;
            const len = sc * 4.2 * unroll;
            const l = bx - sc * 0.15, r = bx + sc * 1.25;
            const pg = gg.createLinearGradient(0, top, 0, top + len);
            pg.addColorStop(0, "#fff8e0");
            pg.addColorStop(1, "#e8d2a0");
            gg.fillStyle = pg;
            gg.beginPath();
            gg.moveTo(l, top);
            gg.lineTo(r, top);
            gg.quadraticCurveTo(r + sc * 0.2, top + len * 0.6, r + sc * 0.1, top + len);
            gg.lineTo(l - sc * 0.1, top + len);
            gg.quadraticCurveTo(l - sc * 0.2, top + len * 0.6, l, top);
            gg.fill();
            gg.fillStyle = "#c8a870";
            gg.beginPath();
            gg.ellipse((l + r) / 2, top + len, (r - l) / 2 + sc * 0.15, sc * 0.12, 0, 0, Math.PI * 2);
            gg.fill();
            gg.strokeStyle = "rgba(80,50,20,.5)";
            gg.lineWidth = Math.max(0.6, sc * 0.04);
            const rows = Math.floor(7 * unroll);
            for (let i = 0; i < rows; i++) {
              const yy = top + sc * 0.3 + i * sc * 0.42;
              gg.beginPath();
              gg.moveTo(l + sc * 0.35, yy);
              gg.lineTo(r - sc * (0.1 + (i % 3) * 0.15), yy);
              gg.stroke();
              if (i < ticked) {
                gg.strokeStyle = "#1f9a4a";
                gg.lineWidth = Math.max(1, sc * 0.09);
                gg.beginPath();
                gg.moveTo(l + sc * 0.06, yy - sc * 0.02);
                gg.lineTo(l + sc * 0.14, yy + sc * 0.08);
                gg.lineTo(l + sc * 0.3, yy - sc * 0.14);
                gg.stroke();
                gg.strokeStyle = "rgba(80,50,20,.5)";
                gg.lineWidth = Math.max(0.6, sc * 0.04);
              }
            }
          },
        }, "", bounce);
        for (let i = 0; i < 5; i++) {
          if (once("tick" + i, 0.4 + (i * 0.3) / checks) && i < checks) parts.burst("gold", x + s * 0.2, ground - s * 5.6 + i * s * 0.42, 10, 90, s * 0.5, 0.6);
        }
        if (once("ho", 0.8)) parts.burst("gold", x, ground - s * 8, 18, 120, s * 0.6, 0.9);
      } else if (slot === "week") {
        // ── The sleigh crosses the sky ──
        const k = step(p, 0.08, 0.86);
        const sx2 = lerp(-w * 0.35, w * 1.25, k);
        const sy2 = h * (0.3 - 0.1 * Math.sin(k * Math.PI)) + Math.sin(t * 2) * h * 0.01;
        const rs = h * 0.07;
        if (k > 0 && k < 1) {
          for (let i = 0; i < 4; i++) {
            for (const row of [0, 1]) {
              const rx2 = sx2 + rs * 1.3 + i * rs * 1.25 + row * rs * 0.25;
              const ry = sy2 - rs * 0.25 - i * rs * 0.08 - row * rs * 0.15;
              g.globalAlpha = row ? 0.75 : 1;
              const r = reindeer(g, rx2, ry, rs * (row ? 0.9 : 1), t * 1.6 + i * 0.25 + row * 0.5, 1, i === 3 && row === 0 ? 0.9 : 0, `rgb(${rgbOf(pal.rim)})`, true);
              if (i === 3 && row === 0) {
                const nx = r.nose[0], ny = r.nose[1];
                g.globalAlpha = 1;
                g.globalCompositeOperation = "lighter";
                g.drawImage(glow("255,60,40", 0.2), nx - rs * 0.8, ny - rs * 0.8, rs * 1.6, rs * 1.6);
                g.globalCompositeOperation = "source-over";
              }
            }
          }
          g.globalAlpha = 1;
          // reins
          g.strokeStyle = "rgba(120,30,20,.8)";
          g.lineWidth = 1;
          g.beginPath();
          g.moveTo(sx2 + rs * 0.3, sy2 - rs * 0.3);
          g.lineTo(sx2 + rs * 1.5, sy2 - rs * 0.3);
          g.stroke();
          sleigh(g, sx2, sy2, rs * 1.1);
          if (Math.random() < dt * 50) parts.add({ kind: "gold", x: sx2 - rs * 0.6, y: sy2 + rs * 0.3, vx: -40, vy: 20, size: rs * 0.4, life: 1.2 });
        }
        stand("elfA", WAVE(t), w * (narrow ? 0.24 : 0.26), s * 0.95);
      } else if (slot === "money") {
        // ── Elves stack presents ──
        const n = Math.min(7, Math.max(1, f.act.count || 1));
        const pileX = w * (narrow ? 0.34 : 0.36);
        const door = shopX + shop.door.x;
        const trip = 0.8 / n;
        const placed = Math.min(n, Math.floor(Math.max(0, p - 0.08) / trip));
        // the pile
        const ps = s * 0.85;
        for (let i = 0; i < placed; i++) {
          const row = i < 3 ? 0 : i < 5 ? 1 : 2;
          const col = i < 3 ? i : i < 5 ? i - 3 : 0;
          const per = [3, 2, 2][row];
          const px = pileX + (col - (per - 1) / 2) * ps * 1.05 + row * ps * 0.1;
          present(g, px, ground - row * ps * 0.98, ps, i);
        }
        // the carrier walks door → pile → door
        const k = ((Math.max(0, p - 0.08)) % trip) / trip;
        const out = k < 0.5;
        const kk = out ? k * 2 : (k - 0.5) * 2;
        const cx = out ? lerp(door, pileX + ps * 1.8, ease.inOut(kk)) : lerp(pileX + ps * 1.8, door, ease.inOut(kk));
        const working = p > 0.08 && p < 0.88 && placed < n;
        const ph = t * 9;
        const r = stand("elfA", working ? walk(ph, out ? -1 : 1, out) : pose({ yaw: -0.4, aAb: 0.3, bAb: 0.3 }), working ? cx : door - s, s * 0.95, {
          props: (gg, P, j, sc, back) => {
            if (back || !working || !out) return;
            const [hx, hy] = P(j.haA);
            const [bx, by] = P(j.haB);
            present(gg, (hx + bx) / 2, Math.min(hy, by) + sc * 0.2, sc * 0.8, placed);
          },
        }, "", working ? Math.abs(Math.sin(ph)) * s * 0.15 : 0);
        void r;
        // the stacker straightens the pile and hops when one lands
        const hop = placed > 0 ? Math.max(0, 1 - (Math.max(0, p - 0.08) % trip) / (trip * 0.3)) : 0;
        stand("elfB", CHEER(hop, t), pileX - ps * 2.1, s * 0.9, {}, "", Math.sin(hop * Math.PI) * s * 0.6);
        if (placed > 0 && once("land" + placed, 0.08 + placed * trip)) parts.burst("snow", pileX, ground - s * 0.2, 10, 80, s * 0.8, 0.6, -Math.PI / 2, Math.PI);
      } else if (slot === "goals") {
        // ── Snowball practice ──
        const tgX = w * (narrow ? 0.66 : 0.64);
        const tgY = ground - s * 3.4;
        const tR = s * 1.05;
        // post and target (wobbles on a hit)
        g.fillStyle = "#5a3a20";
        g.fillRect(tgX - s * 0.12, tgY, s * 0.24, ground - tgY);
        contact(tgX, ground, s * 0.6);
        g.save();
        g.translate(tgX, tgY);
        g.rotate(Math.sin(t * 18) * wobble * 0.25);
        ["#f6f2ea", "#d4202c", "#f6f2ea", "#d4202c", "#f0c84a"].forEach((c, i) => {
          g.fillStyle = c;
          g.beginPath();
          g.arc(0, 0, tR * (1 - i * 0.2), 0, Math.PI * 2);
          g.fill();
        });
        g.restore();
        wobble = Math.max(0, wobble - dt * 1.5);
        const throws = [0.26, 0.46, 0.66];
        let tk = 0;
        for (const at of throws) if (p > at - 0.08 && p < at + 0.06) tk = (p - (at - 0.08)) / 0.14;
        const thrower = stand("elfA", THROW(tk), w * (narrow ? 0.2 : 0.22), s * 0.95, {
          props: (gg, P, j, sc, back) => {
            if (back || tk <= 0 || tk > 0.62) return;
            const [hx, hy] = P(j.haB);
            gg.fillStyle = "#f4f8ff";
            gg.beginPath();
            gg.arc(hx, hy, sc * 0.22, 0, Math.PI * 2);
            gg.fill();
          },
        });
        throws.forEach((at, i) => {
          if (thrower && once("t" + i, at - 0.08 + 0.14 * 0.6)) {
            const [hx, hy] = thrower.S(thrower.j.haB);
            const miss = i === 0 ? tR * 0.6 : 0;
            balls.push({ x0: hx, y0: hy, x1: tgX - miss * 0.3, y1: tgY - miss, t0: t, dur: 0.55, done: false });
          }
        });
        const hits = balls.filter((b) => b.done).length;
        const cheerK = hits ? Math.max(0, 1 - (t - (balls.filter((b) => b.done).slice(-1)[0].t0 + 0.55)) / 1.2) : 0;
        stand("elfB", cheerK > 0 ? CHEER(cheerK, t) : pose({ yaw: 0.5, aAb: 0.25, bAb: 0.25, nod: -0.1 }), w * (narrow ? 0.42 : 0.42), s * 0.9, {}, "", Math.abs(Math.sin(t * 8)) * cheerK * s * 0.5);
        for (const b of balls) {
          const k = (t - b.t0) / b.dur;
          if (k >= 1) {
            if (!b.done) {
              b.done = true;
              wobble = 1;
              parts.burst("snow", b.x1, b.y1, 22, 180, s * 0.9, 0.8, Math.PI, Math.PI * 1.4);
              parts.burst("spark", b.x1, b.y1, 10, 140, s * 0.4, 0.5);
            }
            continue;
          }
          const bx = lerp(b.x0, b.x1, k);
          const by = lerp(b.y0, b.y1, k) - Math.sin(k * Math.PI) * h * 0.14;
          g.fillStyle = "#f4f8ff";
          g.beginPath();
          g.arc(bx, by, s * 0.2, 0, Math.PI * 2);
          g.fill();
          g.fillStyle = "rgba(90,120,180,.35)";
          g.beginPath();
          g.arc(bx + s * 0.05, by + s * 0.05, s * 0.14, 0, Math.PI * 2);
          g.fill();
        }
      } else {
        // ── Rudolph brings a letter ──
        const rs = h * 0.15;
        const landX = w * (narrow ? 0.34 : 0.36);
        let x: number, y: number, run: number, flying: boolean, dir = -1;
        if (p < 0.3) {
          const k = ease.out(p / 0.3);
          x = lerp(w * 1.15, landX, k);
          y = lerp(h * 0.12, ground - rs * 0.72, k) - Math.sin(k * Math.PI) * h * 0.05;
          run = t * 1.6;
          flying = k < 0.92;
        } else if (p < 0.82) {
          x = landX;
          y = ground - rs * 0.72;
          run = 0;
          flying = false;
          dir = p < 0.4 ? -1 : 1;
        } else {
          const k = ease.in((p - 0.82) / 0.18);
          x = lerp(landX, w * 1.2, k);
          y = lerp(ground - rs * 0.72, h * 0.05, k);
          run = t * 1.8;
          flying = true;
          dir = 1;
        }
        const pulse = 0.65 + 0.35 * Math.sin(t * 4);
        contact(x, ground, rs * 0.55 * (y > ground - rs ? 1 : 0.4));
        const r = reindeer(g, x, y, rs, run, dir, pulse, `rgb(${rgbOf(pal.rim)})`, flying);
        noseUV = [r.nose[0] / w, 1 - r.nose[1] / h];
        noseA = pulse * (y > ground - rs ? 1 : 0.4);
        g.globalCompositeOperation = "lighter";
        const NR = rs * (0.3 + pulse * 0.2);
        g.drawImage(glow("255,50,30", 0.2), r.nose[0] - NR, r.nose[1] - NR, NR * 2, NR * 2);
        g.globalCompositeOperation = "source-over";
        // the letter floats up from him
        const show = step(p, 0.34, 0.42) * (1 - step(p, 0.76, 0.82));
        if (show > 0) {
          const lx = x + rs * 0.1, ly = y - rs * 1.25 - Math.sin(t * 2) * rs * 0.05;
          g.globalAlpha = show;
          g.globalCompositeOperation = "lighter";
          g.drawImage(glow("255,230,150"), lx - rs * 0.7, ly - rs * 0.6, rs * 1.4, rs * 1.2);
          g.globalCompositeOperation = "source-over";
          const ew = rs * 0.62, eh = rs * 0.4;
          g.fillStyle = "#fbf4e2";
          g.fillRect(lx - ew / 2, ly - eh / 2, ew, eh);
          g.strokeStyle = "#c8b48a";
          g.lineWidth = 1;
          g.beginPath();
          g.moveTo(lx - ew / 2, ly - eh / 2);
          g.lineTo(lx, ly + eh * 0.05);
          g.lineTo(lx + ew / 2, ly - eh / 2);
          g.stroke();
          g.fillStyle = "#c81e2a";
          g.beginPath();
          g.arc(lx, ly + eh * 0.02, eh * 0.13, 0, Math.PI * 2);
          g.fill();
          g.globalAlpha = 1;
        }
        if (Math.random() < dt * 30 && flying) parts.add({ kind: "gold", x: x - dir * rs * 0.5, y: y + rs * 0.2, vx: -dir * 30, vy: 10, size: rs * 0.2, life: 1 });
      }

      parts.max = f.level === "calm" ? 400 : 800;
      parts.step(dt);
      parts.draw(g);

      // Falling snow, two depths
      const want = f.level === "calm" ? 60 : 130;
      while (flakes.length < want) flakes.push({ x: Math.random(), y: Math.random(), r: Math.random(), v: 0.04 + Math.random() * 0.06, ph: Math.random() * 6 });
      flakes.length = want;
      g.fillStyle = "#f4f8ff";
      for (const fl of flakes) {
        fl.y += fl.v * dt * (0.6 + fl.r);
        fl.x += Math.sin(t * 0.8 + fl.ph) * dt * 0.01 + dt * 0.006;
        if (fl.y > 1.02) {
          fl.y = -0.02;
          fl.x = Math.random();
        }
        g.globalAlpha = 0.35 + fl.r * 0.55;
        g.beginPath();
        g.arc(((fl.x % 1) + 1) % 1 * w, fl.y * h, 0.6 + fl.r * 1.8, 0, Math.PI * 2);
        g.fill();
      }
      g.globalAlpha = 1;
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

export const NORTH_POLE: WorldDef = {
  id: "northPole",
  title: "North Pole",
  icon: "🎅",
  accent: "#3fd6a0",
  meta: "Tap anyone to go",
  roles: {
    focus: { name: "Santa", icon: "📜", verb: "checks his list", tint: "#ff6a6a" },
    week: { name: "The sleigh", icon: "🛷", verb: "flies the route", tint: "#7fe8c8" },
    money: { name: "The elves", icon: "🎁", verb: "wrap the bills", tint: "#ffd36a" },
    goals: { name: "Snowball practice", icon: "🎯", verb: "aim true", tint: "#9fd0ff" },
    next: { name: "Rudolph", icon: "🦌", verb: "brings word", tint: "#ff5a4a" },
  },
  make: makeRun,
};
