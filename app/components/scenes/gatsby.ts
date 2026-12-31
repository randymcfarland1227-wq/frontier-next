/**
 * The Party (Art Deco 1927 theme). A summer night on the terrace of a great house by the water: gold lanterns strung
 * across the lawn, the bay below with a green light burning on the far dock, the band playing and fireworks now and
 * then. The sky, the far shore and the water (with every light's reflection rippling in it) are WebGL; the house, the
 * terrace, the guests and the effects are 2D. Each act:
 *  - The host (focus): lifts a coupe and toasts each thing on the list, then the sky answers with a gold burst.
 *  - The roadster (week): a yellow roadster runs the shore road while a guest dances the Charleston; a lantern lights
 *    for each stop this week.
 *  - The bartender (money): stacks a champagne tower, one coupe per bill, then pours it full from the top.
 *  - The band (goals): the trumpeter plays up to the high note and a firework opens for each goal.
 *  - The green light (next): it brightens across the bay and the host walks to the rail and reaches for it.
 */

import { draw, into, program, rgb, type Program, type Target } from "./gl";
import { palAt, rgbOf, type Keys } from "./sky";
import { BODY_HERO, BODY_HEROINE, drawFigure, ease, figure, lerp, pose, track, type Fig, type Light, type Pose } from "./rig";
import { Particles, glow, step } from "./fx";
import type { WorldDef, WorldRun } from "./world";

type Pal = {
  top: string; mid: string; hor: string; stars: number;
  shore: string; water: string; waterHi: string;
  house: string; houseShade: string; guest?: string; trim: string; win: string; winA: number;
  lawn: string; lawnShade: string; stone: string; stoneShade: string;
  rim: string; amb: string; ambA: number; key: string; lantern: number;
};
const NIGHT: Pal = {
  top: "#03030a", mid: "#0b0d22", hor: "#2a2030", stars: 1,
  shore: "#07070c", water: "#04060f", waterHi: "#1c2238",
  house: "#17131a", houseShade: "#0b090d", trim: "#e2c27e", win: "#ffcf6a", winA: 1,
  lawn: "#0a0d0b", lawnShade: "#040505", stone: "#1d1813", stoneShade: "#090705",
  rim: "#ffd88a", amb: "#0a0c22", ambA: 0.32, key: "#ffe2a8", lantern: 1,
};
const DUSK: Pal = {
  top: "#1b2150", mid: "#7a4a6a", hor: "#ffb070", stars: 0.2,
  shore: "#2a1a24", water: "#2a2440", waterHi: "#ffb27a",
  house: "#22161f", houseShade: "#120b11", trim: "#e9c77b", win: "#ffd27a", winA: 0.9,
  lawn: "#120d12", lawnShade: "#070507", stone: "#241a17", stoneShade: "#0e0a08",
  rim: "#ffc890", amb: "#2a1a44", ambA: 0.18, key: "#ffd2a0", lantern: 0.8,
};
// Day is a golden afternoon in poster colours: a warm sky over the bay, the house and guests in dark silhouette.
const DAY: Pal = {
  top: "#2c3a66", mid: "#b8768a", hor: "#f4cf96", stars: 0,
  shore: "#3a2a3a", water: "#3a3456", waterHi: "#ffd9a0",
  house: "#2a1d22", houseShade: "#170f13", trim: "#e9c77b", win: "#ffe0a0", winA: 0.55,
  lawn: "#18121a", lawnShade: "#0a070a", stone: "#2b201b", stoneShade: "#120d0a",
  rim: "#ffdca0", amb: "#2a1a30", ambA: 0.1, key: "#fff0d0", lantern: 0.45,
};
// Day mode (Randy 2026-12-31: "lighter and day time bound"): a garden party under a clear sky, whatever the clock says.
// Its colours are the --dp-* tokens in theme-daylight.css; read once, the first time day mode draws.
let noon: Pal | null = null;
function noonPal(): Pal {
  if (noon) return noon;
  const css = getComputedStyle(document.documentElement);
  const c = (name: string, fallback: string) => css.getPropertyValue(`--dp-${name}`).trim() || fallback;
  const pal: Pal = { ...DAY, guest: DAY.houseShade, winA: 0.35, ambA: 0.06, lantern: 0.15 };
  for (const [k, v] of Object.entries(DAY)) if (typeof v === "string" && k !== "guest") Object.assign(pal, { [k]: c(k, v) });
  if (css.getPropertyValue("--dp-top").trim()) noon = pal;
  return pal;
}
const dayMode = () => document.documentElement.dataset.theme === "light";
// A party runs late: dusk from 5, night from 7 until the sun comes back.
const KEYS: Keys<Pal> = [[0, NIGHT], [6, NIGHT], [7.5, DUSK], [9.5, DAY], [16.5, DAY], [18.5, DUSK], [20, NIGHT]];

const HORIZON = 0.5; // uv height of the far shore
const TERRACE = 0.27; // uv height of the terrace's back edge (front canvas covers below)

export const SKY = `
uniform vec3 u_top, u_mid, u_hor, u_shore, u_water, u_waterHi, u_win;
uniform float u_stars, u_flash, u_green, u_winA;
uniform vec2 u_greenPos, u_moon;
float shoreAt(float x){ return ${HORIZON} + .018 + .012 * fbm3(vec2(x * 3., 2.)) + .006 * sin(x * 9.); }
void main(){
  vec2 uv = v_uv;
  float a = u_res.x / u_res.y;
  vec2 p = vec2(uv.x * a, uv.y);
  vec3 col;
  float sh = shoreAt(uv.x);
  if (uv.y > sh){
    // sky: deep at the top, warm at the horizon, stars, the moon
    float t = sat((uv.y - ${HORIZON}) / (1. - ${HORIZON}));
    col = mix(u_hor, u_mid, smoothstep(0., .4, t));
    col = mix(col, u_top, smoothstep(.35, 1., t));
    if (u_stars > .01){
      vec2 sp = p * 90.;
      vec2 id = floor(sp);
      float hh = hash(id);
      if (hh > .955){
        vec2 o = vec2(hash(id + 3.1), hash(id + 7.7)) * .7 + .15;
        float b = smoothstep(.12, 0., length(fract(sp) - o));
        b *= .55 + .45 * sin(u_time * (1. + hh * 3.) + hh * 40.);
        col += vec3(1., .93, .8) * b * u_stars * t;
      }
    }
    float md = length(vec2((uv.x - u_moon.x) * a, uv.y - u_moon.y));
    col += vec3(1., .9, .7) * (smoothstep(.045, .04, md) * .85 * u_stars + exp(-md * 9.) * .12 * u_stars);
  } else if (uv.y > ${HORIZON}){
    // far shore: dark trees and a few house lights
    col = u_shore * (.8 + .4 * fbm(vec2(uv.x * 40., uv.y * 60.)));
    vec2 lp = vec2(uv.x * 160., 1.);
    float lh = hash(floor(lp));
    if (lh > .82 && abs(uv.y - (${HORIZON} + .008)) < .004) col += u_win * u_winA * .8 * smoothstep(.5, .1, abs(fract(lp.x) - .5));
  } else {
    // the bay: ripples, a sheen toward the horizon, and every light reflected as a broken streak
    float d = (${HORIZON} - uv.y) / ${HORIZON};
    float rip = fbm(vec2(uv.x * 30. + u_time * .05, uv.y * 140. / (.2 + d) - u_time * .6));
    float rip2 = noise(vec2(uv.x * 90., uv.y * 400. / (.3 + d) + u_time));
    col = mix(u_waterHi * .55, u_water, smoothstep(0., .35, d));
    col *= .85 + .3 * rip;
    float wob = (rip - .5) * .03 * (.4 + d);
    // moon
    float mx = abs(uv.x + wob - u_moon.x) * a;
    col += vec3(1., .9, .7) * u_stars * .35 * exp(-mx * mx * 600.) * smoothstep(.25, .65, rip2 + rip * .4);
    // the green light
    float gx = abs(uv.x + wob * 1.4 - u_greenPos.x) * a;
    float gs = exp(-gx * gx * (1400. - u_green * 700.)) * smoothstep(.2, .7, rip2 + rip * .5);
    col += vec3(.2, 1., .45) * gs * (.35 + .9 * u_green) * (1. - d * .6);
    // the house's windows on the left, warm
    float hx = smoothstep(.36, .05, uv.x + wob);
    col += u_win * u_winA * .28 * hx * smoothstep(.35, .8, rip2) * (1. - d * .8);
  }
  // the green light itself, with a halo
  float gd = length(vec2((uv.x - u_greenPos.x) * a, uv.y - u_greenPos.y));
  col += vec3(.25, 1., .5) * (smoothstep(.006, .002, gd) * 1.2 + exp(-gd * (60. - u_green * 25.)) * (.18 + .35 * u_green));
  col += vec3(1., .86, .6) * u_flash * smoothstep(${TERRACE}, .9, uv.y) * .25;
  col += (hash(gl_FragCoord.xy) - .5) / 255.;
  gl_FragColor = vec4(col, 1.);
}`;

/* ───────────── Cast ───────────── */

const HOST = () =>
  figure({ ...BODY_HERO, wWaist: 0.74 }, {
    skin: "#e6b48e", skinShade: "#7a4a34",
    hair: { color: "#d8b46a", shade: "#7a5a22", long: 0, style: "short" },
    suit: { top: "#f3eee2", topShade: "#a39a86", legs: "#141218", legsShade: "#040306", trim: "#16141a", boots: "#0b0a0c", hemLen: 0.32 },
  });
const DANCER = () =>
  figure(BODY_HEROINE, {
    skin: "#c88e6a", skinShade: "#6a3e2a",
    hair: { color: "#120c0a", shade: "#000000", long: 0, style: "short" },
    robe: { color: "#e2b862", shade: "#7a5a1e", trim: "#fff0c4", hem: 0.42, flare: 0.45, bare: false },
    hat: { kind: "diadem", color: "#f6dc9c" },
    sandals: "#1a1210",
  });
const BARMAN = () =>
  figure(BODY_HERO, {
    skin: "#d9a27a", skinShade: "#6a4028",
    hair: { color: "#2a1a10", shade: "#0a0604", long: 0, style: "short" },
    suit: { top: "#f6f3ec", topShade: "#aaa392", legs: "#1a1816", legsShade: "#060504", trim: "#1a1816", boots: "#0b0a0c", hemLen: 0.26 },
  });
const PLAYER = () =>
  figure({ ...BODY_HERO, wShoulder: 1.08 }, {
    skin: "#7a4a30", skinShade: "#321a10",
    hair: { color: "#0c0806", shade: "#000000", long: 0, style: "short" },
    suit: { top: "#121016", topShade: "#000000", legs: "#121016", legsShade: "#000000", trim: "#f2eee4", boots: "#0b0a0c", hemLen: 0.34 },
  });

/* ───────────── Poses ───────────── */

const TOAST = (() => {
  const idle = pose({ yaw: 0.2, aAb: 0.2, aEl: 0.35, bFl: 0.55, bAb: 0.2, bEl: 1.55 });
  const lift = pose({ yaw: 0.3, turn: 0.2, nod: -0.05, bFl: 1.35, bAb: 0.3, bEl: 1.1, aAb: 0.25, aEl: 0.5 });
  const high = pose({ yaw: 0.25, nod: -0.25, lean: -0.05, bFl: 2.5, bAb: 0.25, bEl: 0.25, aFl: 0.2, aAb: 0.5, aEl: 0.9 });
  const sip = pose({ yaw: 0.15, nod: -0.15, bFl: 1.0, bAb: 0.55, bEl: 2.1, aAb: 0.25, aEl: 0.4 });
  return [[0, idle], [0.12, idle], [0.22, lift], [0.3, high], [0.4, lift], [0.46, high], [0.56, lift], [0.62, high], [0.74, high], [0.84, sip], [0.94, idle], [1, idle]] as [number, Pose][];
})();
const CHARLESTON = (t: number, k: number): Pose => {
  // swivel on the balls of the feet, knees in and out, alternating kicks, arms swinging opposite
  const s = Math.sin(t * 7.5), c = Math.cos(t * 7.5);
  return pose({
    yaw: 0.15 + s * 0.25 * k, twist: -s * 0.2 * k, tilt: s * 0.06 * k, bend: 0.08, nod: -0.05,
    aHip: s > 0 ? 0.9 * s * k : 0.1, aKn: s > 0 ? 1.1 * s * k : 0.25, aLegAb: 0.08 + Math.abs(c) * 0.2 * k,
    bHip: s < 0 ? -0.9 * s * k : 0.1, bKn: s < 0 ? -1.1 * s * k : 0.25, bLegAb: 0.08 + Math.abs(c) * 0.2 * k,
    aFl: -s * 0.9 * k, aAb: 0.5 + 0.3 * k, aEl: 0.5, aWr: s * 0.6,
    bFl: s * 0.9 * k, bAb: 0.5 + 0.3 * k, bEl: 0.5, bWr: -s * 0.6,
  });
};
const POUR = (() => {
  const idle = pose({ yaw: 0.3, aAb: 0.2, aEl: 0.4, bAb: 0.2, bEl: 0.4 });
  const place = pose({ yaw: 0.5, bend: 0.25, aFl: 1.1, aAb: 0.2, aEl: 0.5, bFl: 0.9, bAb: 0.15, bEl: 0.6, nod: 0.25 });
  const pour = pose({ yaw: 0.45, lean: 0.04, aFl: 1.4, aAb: 0.3, aEl: 0.35, aWr: 0.4, bFl: 0.9, bAb: 0.25, bEl: 1.3, nod: 0.1 });
  return [[0, idle], [0.1, idle], [0.16, place], [0.24, idle], [0.3, place], [0.38, idle], [0.44, place], [0.52, idle], [0.6, pour], [0.86, pour], [0.94, idle], [1, idle]] as [number, Pose][];
})();
const TRUMPET = (t: number, high: number): Pose =>
  pose({
    yaw: 0.35, lean: -0.08 * high, bend: -0.12 * high + Math.sin(t * 4) * 0.03, nod: -0.25 - 0.45 * high,
    aFl: 1.55 + 0.6 * high, aAb: 0.15, aEl: 1.65 - 0.2 * high, bFl: 1.35 + 0.6 * high, bAb: 0.35, bEl: 1.85 - 0.2 * high,
    aKn: 0.12 + Math.max(0, Math.sin(t * 5)) * 0.15, bKn: 0.12, aHip: 0.05, bHip: 0.12,
  });
const REACH = (k: number) =>
  pose({ yaw: 0.85, lean: 0.06 * k, turn: 0.15, bFl: 0.4 + 1.25 * k, bAb: 0.1 + 0.15 * k, bEl: 0.5 - 0.4 * k, bWr: -0.2 * k, aAb: 0.15, aEl: 0.3 });
const WALK = (t: number, k: number) =>
  pose({ yaw: 0.9, aHip: Math.sin(t * 6) * 0.45 * k, bHip: -Math.sin(t * 6) * 0.45 * k, aKn: Math.max(0, Math.sin(t * 6 + 1)) * 0.6 * k, bKn: Math.max(0, -Math.sin(t * 6 + 1)) * 0.6 * k, aFl: -Math.sin(t * 6) * 0.3 * k, bFl: Math.sin(t * 6) * 0.3 * k, aAb: 0.12, bAb: 0.12, aEl: 0.3, bEl: 0.3 });

/* ───────────── Props ───────────── */

/** A champagne coupe: shallow bowl, stem, foot. (x, y) = bottom of the foot; fill 0..1. */
function coupe(g: CanvasRenderingContext2D, x: number, y: number, s: number, fill: number, lit: number) {
  const bw = s * 0.5, bh = s * 0.17, st = s * 0.36;
  g.save();
  g.translate(x, y);
  // foot and stem
  g.strokeStyle = `rgba(235,240,250,${0.75})`;
  g.lineWidth = Math.max(0.8, s * 0.045);
  g.beginPath(); g.moveTo(-s * 0.16, 0); g.lineTo(s * 0.16, 0); g.moveTo(0, 0); g.lineTo(0, -st); g.stroke();
  // bowl
  const by = -st;
  g.beginPath();
  g.moveTo(-bw, by - bh);
  g.quadraticCurveTo(-bw * 0.9, by + bh * 0.2, 0, by);
  g.quadraticCurveTo(bw * 0.9, by + bh * 0.2, bw, by - bh);
  g.closePath();
  g.fillStyle = "rgba(220,235,255,.16)";
  g.fill();
  if (fill > 0.01) {
    const lvl = by - bh * fill;
    g.save();
    g.clip();
    const cg = g.createLinearGradient(0, by - bh, 0, by);
    cg.addColorStop(0, `rgba(255,236,170,${0.9})`);
    cg.addColorStop(1, `rgba(214,160,60,${0.95})`);
    g.fillStyle = cg;
    g.fillRect(-bw, lvl, bw * 2, by - lvl + 2);
    g.restore();
  }
  g.strokeStyle = `rgba(245,248,255,${0.6 + 0.4 * lit})`;
  g.lineWidth = Math.max(0.7, s * 0.035);
  g.beginPath(); g.moveTo(-bw, by - bh); g.lineTo(bw, by - bh); g.stroke();
  // rim glint
  g.globalCompositeOperation = "lighter";
  g.fillStyle = `rgba(255,240,200,${0.35 * lit})`;
  g.beginPath(); g.arc(bw * 0.6, by - bh, Math.max(1, s * 0.05), 0, Math.PI * 2); g.fill();
  g.restore();
}

/** A trumpet held level from the lips, bell to the right. */
function trumpet(g: CanvasRenderingContext2D, x: number, y: number, s: number, ang: number) {
  g.save();
  g.translate(x, y);
  g.rotate(ang);
  const brass = g.createLinearGradient(0, -s * 0.2, 0, s * 0.2);
  brass.addColorStop(0, "#fff0b8"); brass.addColorStop(0.5, "#d9a63a"); brass.addColorStop(1, "#7a5212");
  g.fillStyle = brass;
  g.strokeStyle = brass;
  g.lineWidth = Math.max(1, s * 0.08);
  g.beginPath(); g.moveTo(0, 0); g.lineTo(s * 1.6, 0); g.stroke();
  g.beginPath(); g.moveTo(s * 0.4, s * 0.14); g.lineTo(s * 1.2, s * 0.14); g.stroke();
  g.beginPath(); g.moveTo(s * 1.5, -s * 0.06); g.quadraticCurveTo(s * 1.9, -s * 0.08, s * 2.1, -s * 0.32); g.lineTo(s * 2.1, s * 0.32); g.quadraticCurveTo(s * 1.9, s * 0.08, s * 1.5, s * 0.06); g.fill();
  for (const vx of [0.6, 0.75, 0.9]) g.fillRect(s * vx, -s * 0.22, s * 0.06, s * 0.2);
  g.restore();
}

/** The 1920s roadster in side view, facing left (it drives right to left). Wheels spin with `spin`. */
type Paint = [string, string, string]; // highlight, body, shadow
const YELLOW: Paint = ["#fff1a8", "#f0c23a", "#9a6a12"];
const EMERALD: Paint = ["#7fe3b6", "#147a55", "#06301f"];
const RUBY: Paint = ["#ff9aa8", "#a3182f", "#3e0611"];
const SAPPHIRE: Paint = ["#a8c8ff", "#1f4f9e", "#0a1a3a"];
function roadster(g: CanvasRenderingContext2D, x: number, y: number, L: number, spin: number, lamps: number, paint: Paint = YELLOW, driver = true) {
  const s = L / 100;
  g.save();
  g.translate(x, y);
  g.scale(s, s);
  // headlight beam
  if (lamps > 0.05) {
    g.globalCompositeOperation = "lighter";
    const bg = g.createLinearGradient(-4, -24, -90, -18);
    bg.addColorStop(0, `rgba(255,236,190,${0.45 * lamps})`);
    bg.addColorStop(1, "rgba(255,236,190,0)");
    g.fillStyle = bg;
    g.beginPath(); g.moveTo(-6, -26); g.lineTo(-95, -38); g.lineTo(-95, -6); g.lineTo(-6, -20); g.closePath(); g.fill();
    g.globalCompositeOperation = "source-over";
  }
  // body: long yellow hood, cream fenders, black running board
  const body = g.createLinearGradient(0, -40, 0, -10);
  body.addColorStop(0, paint[0]); body.addColorStop(0.45, paint[1]); body.addColorStop(1, paint[2]);
  g.fillStyle = body;
  g.beginPath();
  g.moveTo(-2, -24); g.lineTo(2, -33); g.lineTo(46, -36); g.lineTo(54, -44); g.lineTo(60, -44); g.lineTo(62, -34);
  g.lineTo(88, -34); g.quadraticCurveTo(100, -32, 100, -20); g.lineTo(98, -14); g.lineTo(0, -14); g.closePath(); g.fill();
  // radiator grille and windscreen
  g.fillStyle = "#e9c77b"; g.fillRect(-2, -33, 5, 18);
  g.strokeStyle = "#cfe2f0"; g.lineWidth = 1.5; g.beginPath(); g.moveTo(50, -36); g.lineTo(55, -52); g.stroke();
  // fenders
  g.fillStyle = "#1a1410";
  g.beginPath(); g.moveTo(4, -14); g.quadraticCurveTo(10, -30, 28, -28); g.quadraticCurveTo(36, -22, 34, -14); g.closePath(); g.fill();
  g.beginPath(); g.moveTo(68, -14); g.quadraticCurveTo(72, -30, 88, -28); g.quadraticCurveTo(98, -22, 98, -14); g.closePath(); g.fill();
  g.fillRect(30, -16, 40, 4);
  // chrome line along the body
  g.fillStyle = "rgba(255,244,214,.55)"; g.fillRect(4, -30, 84, 1.2);
  // driver: a boater hat
  if (driver) {
    g.fillStyle = "#14100c"; g.beginPath(); g.ellipse(66, -46, 6, 7, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = "#f0dca0"; g.fillRect(58, -55, 16, 3); g.fillRect(61, -60, 10, 5);
    g.fillStyle = "#7a1a1a"; g.fillRect(61, -57, 10, 1.5);
  }
  // lamps
  g.fillStyle = lamps > 0.05 ? "#fff6d6" : "#e9e2c8";
  g.beginPath(); g.arc(-3, -27, 4, 0, Math.PI * 2); g.fill();
  // wheels with spokes
  for (const wx of [20, 84]) {
    g.fillStyle = "#0c0a08"; g.beginPath(); g.arc(wx, -10, 11, 0, Math.PI * 2); g.fill();
    g.fillStyle = "#e9dcc0"; g.beginPath(); g.arc(wx, -10, 7.5, 0, Math.PI * 2); g.fill();
    g.strokeStyle = "#7a1a1a"; g.lineWidth = 1;
    for (let k = 0; k < 8; k++) {
      const a = spin + (k * Math.PI) / 4;
      g.beginPath(); g.moveTo(wx, -10); g.lineTo(wx + Math.cos(a) * 7, -10 + Math.sin(a) * 7); g.stroke();
    }
    g.fillStyle = "#d9b26a"; g.beginPath(); g.arc(wx, -10, 2, 0, Math.PI * 2); g.fill();
  }
  g.restore();
}

/* ───────────── Set piece: the house and terrace (painted once per size and hour) ───────────── */

function house(H: number, pal: Pal, dpr: number) {
  const h = H * 0.62, w = h * 1.25;
  const c = document.createElement("canvas");
  c.width = Math.ceil(w * dpr); c.height = Math.ceil(h * dpr);
  const g = c.getContext("2d")!;
  g.scale(dpr, dpr);
  const base = h;
  const wall = (x: number, y: number, ww: number, hh: number) => {
    const gr = g.createLinearGradient(x, 0, x + ww, 0);
    gr.addColorStop(0, pal.house); gr.addColorStop(1, pal.houseShade);
    g.fillStyle = gr; g.fillRect(x, y, ww, hh);
  };
  // central tower block with a stepped Deco crown
  wall(w * 0.34, h * 0.18, w * 0.32, base - h * 0.18);
  g.fillStyle = pal.houseShade;
  for (let k = 0; k < 4; k++) g.fillRect(w * (0.36 + k * 0.025), h * (0.18 - k * 0.04), w * (0.28 - k * 0.05), h * 0.04);
  // spire
  g.fillStyle = pal.trim; g.fillRect(w * 0.497, h * 0.0, w * 0.006, h * 0.08);
  // wings
  wall(w * 0.02, h * 0.42, w * 0.33, base - h * 0.42);
  wall(w * 0.65, h * 0.42, w * 0.33, base - h * 0.42);
  // cornices in gold
  g.fillStyle = pal.trim;
  g.globalAlpha = 0.85;
  g.fillRect(w * 0.0, h * 0.415, w * 0.36, h * 0.012);
  g.fillRect(w * 0.64, h * 0.415, w * 0.36, h * 0.012);
  g.fillRect(w * 0.33, h * 0.175, w * 0.34, h * 0.012);
  g.globalAlpha = 1;
  // pilasters
  g.fillStyle = pal.trim;
  g.globalAlpha = 0.16;
  for (let k = 0; k < 7; k++) g.fillRect(w * (0.36 + k * 0.045), h * 0.2, Math.max(0.6, w * 0.002), base - h * 0.2);
  g.globalAlpha = 1;
  // windows: tall arched, lit
  const lights: [number, number, number, number][] = [];
  const win = (x: number, y: number, ww: number, hh: number) => {
    g.fillStyle = "#1a1410";
    g.beginPath(); g.moveTo(x, y + hh); g.lineTo(x, y + ww / 2); g.arc(x + ww / 2, y + ww / 2, ww / 2, Math.PI, 0); g.lineTo(x + ww, y + hh); g.closePath(); g.fill();
    if (pal.winA > 0.05) {
      const wg = g.createLinearGradient(0, y, 0, y + hh);
      wg.addColorStop(0, pal.win); wg.addColorStop(1, `rgba(255,170,70,${pal.winA})`);
      g.globalAlpha = pal.winA;
      g.fillStyle = wg;
      g.beginPath(); g.moveTo(x + 1, y + hh - 1); g.lineTo(x + 1, y + ww / 2); g.arc(x + ww / 2, y + ww / 2, ww / 2 - 1, Math.PI, 0); g.lineTo(x + ww - 1, y + hh - 1); g.closePath(); g.fill();
      g.globalAlpha = 1;
      lights.push([x + ww / 2, y + hh / 2, ww, hh]);
    }
    // muntins
    g.strokeStyle = "rgba(40,30,20,.5)"; g.lineWidth = 0.8;
    g.beginPath(); g.moveTo(x + ww / 2, y + 2); g.lineTo(x + ww / 2, y + hh); g.moveTo(x, y + hh * 0.55); g.lineTo(x + ww, y + hh * 0.55); g.stroke();
  };
  for (let k = 0; k < 5; k++) win(w * (0.375 + k * 0.055), h * 0.3, w * 0.035, h * 0.13);
  for (let k = 0; k < 5; k++) win(w * (0.375 + k * 0.055), h * 0.55, w * 0.035, h * 0.2);
  for (const ox of [0.05, 0.68]) for (let k = 0; k < 5; k++) win(w * (ox + k * 0.055), h * 0.55, w * 0.035, h * 0.2);
  // a grand door with a fan light
  g.fillStyle = "#1a1410"; g.fillRect(w * 0.465, h * 0.8, w * 0.07, h * 0.2);
  g.fillStyle = pal.trim; g.globalAlpha = 0.9;
  g.beginPath(); g.arc(w * 0.5, h * 0.8, w * 0.035, Math.PI, 0); g.fill();
  g.globalAlpha = 1;
  return { c, w, h, lights };
}

/** Rich Gatsby colours for fireworks, lanterns and confetti (rgb triplets). */
const JEWELS = ["255,206,120", "70,225,155", "245,80,110", "100,160,255", "195,130,255", "255,244,226"];

/** A party guest at the back: a silhouette edged in gold on the lit side, some in a fringed dress with a feather,
 *  most with a coupe raised. */
function guest(g: CanvasRenderingContext2D, x: number, ground: number, s: number, t: number, ph: number, ink: string, rim: string, dress: boolean, glass: boolean) {
  const sway = Math.sin(t * 3 + ph) * s * 0.08;
  g.save();
  g.globalAlpha = 0.8;
  silhouette(g, x + s * 0.07, ground, s, t * 0.75, ph, rim);
  g.globalAlpha = 1;
  silhouette(g, x, ground, s, t * 0.75, ph, ink);
  g.fillStyle = ink;
  if (dress) {
    // a dropped-waist fringed dress and a feather in the headband
    g.beginPath();
    g.moveTo(x + sway * 0.6 - s * 0.7, ground - s * 3.6); g.lineTo(x + sway * 0.6 + s * 0.7, ground - s * 3.6);
    g.lineTo(x + s * 1.05, ground - s * 1.6); g.lineTo(x - s * 1.05, ground - s * 1.6); g.closePath(); g.fill();
    g.strokeStyle = rim; g.globalAlpha = 0.55; g.lineWidth = Math.max(0.6, s * 0.04);
    for (let k = 0; k < 9; k++) {
      const fx = x - s * 1.0 + (k / 8) * s * 2.0, sw = Math.sin(t * 5 + k + ph) * s * 0.08;
      g.beginPath(); g.moveTo(fx, ground - s * 1.65); g.lineTo(fx + sw, ground - s * 1.15); g.stroke();
    }
    g.globalAlpha = 1;
    g.beginPath(); g.moveTo(x + sway * 1.2 + s * 0.2, ground - s * 6.8); g.quadraticCurveTo(x + sway * 1.2 + s * 0.9, ground - s * 7.8, x + sway * 1.2 + s * 0.4, ground - s * 8.2);
    g.strokeStyle = rim; g.lineWidth = Math.max(1, s * 0.12); g.stroke();
  }
  if (glass) {
    // an arm raised with a coupe catching the light
    const sx = x + sway + s * 0.8, sy = ground - s * 5.4, hx = sx + s * 0.5, hy = sy - s * 1.3;
    g.strokeStyle = ink; g.lineWidth = s * 0.32; g.lineCap = "round";
    g.beginPath(); g.moveTo(sx, sy); g.quadraticCurveTo(sx + s * 0.6, sy - s * 0.3, hx, hy); g.stroke();
    coupe(g, hx, hy + s * 0.05, s * 0.9, 0.85, 0.6 + 0.4 * Math.sin(t * 2 + ph));
  }
  g.restore();
}

/** A guest in silhouette (for the back of the stage): head, shoulders and legs in one ink shape, swaying to the music. */
function silhouette(g: CanvasRenderingContext2D, x: number, ground: number, s: number, t: number, ph: number, ink: string) {
  const sway = Math.sin(t * 4 + ph) * s * 0.08;
  g.save();
  g.translate(x, ground);
  g.fillStyle = ink;
  g.beginPath();
  g.arc(sway * 1.2, -s * 6.55, s * 0.42, 0, Math.PI * 2);
  g.fill();
  g.beginPath();
  g.moveTo(sway - s * 0.18, -s * 6.1);
  g.quadraticCurveTo(sway - s * 0.95, -s * 6.0, sway - s * 0.95, -s * 5.2);
  g.lineTo(sway * 0.6 - s * 0.62, -s * 3.4);
  g.lineTo(-s * 0.5, -s * 0.05);
  g.lineTo(-s * 0.1, -s * 0.05);
  g.lineTo(0, -s * 2.8);
  g.lineTo(s * 0.1, -s * 0.05);
  g.lineTo(s * 0.5, -s * 0.05);
  g.lineTo(sway * 0.6 + s * 0.62, -s * 3.4);
  g.lineTo(sway + s * 0.95, -s * 5.2);
  g.quadraticCurveTo(sway + s * 0.95, -s * 6.0, sway + s * 0.18, -s * 6.1);
  g.closePath();
  g.fill();
  g.restore();
}

type Burst = { x: number; y: number; age: number; n: number; r: number; col: string; col2?: string };
type Bit = { x: number; y: number; vx: number; vy: number; rot: number; vr: number; age: number; life: number; col: string; size: number };

function makeRun(): WorldRun {
  let skyProg: Program | null = null;
  let pal: Pal = palAt(KEYS, 22);
  let home: ReturnType<typeof house> | null = null;
  let homeKey = "";
  const figs: Record<string, Fig> = {};
  const fig = (id: string, make: () => Fig) => (figs[id] ||= make());
  const parts = new Particles();
  let bursts: Burst[] = [];
  let flash = 0;
  let green = 0;
  let lastSlot = "";
  let lastP = 0;
  const fired = new Set<string>();
  let nextShow = 2;
  const notes: { x: number; y: number; vx: number; vy: number; age: number; ch: string }[] = [];
  let bits: Bit[] = [];
  const jewel = () => JEWELS[Math.floor(Math.random() * JEWELS.length)];
  /** A pop of jewel-coloured confetti (paper squares that flutter down). */
  const confetti = (x: number, y: number, n: number, speed: number, size: number) => {
    for (let i = 0; i < n; i++) {
      const a = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 1.4, v = speed * (0.4 + Math.random() * 0.8);
      bits.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, rot: Math.random() * 6, vr: (Math.random() - 0.5) * 12, age: 0, life: 2.4 + Math.random() * 1.6, col: jewel(), size: size * (0.6 + Math.random() * 0.8) });
    }
  };

  // fireworks after dark; by day the same moments throw gold confetti
  const firework = (x: number, y: number, r: number, col: string) => {
    if ((pal.stars as number) < 0.15) { confetti(x, y, 46, r * 2.4, r * 0.09); return; }
    let col2: string | undefined = jewel();
    if (col2 === col || Math.random() < 0.35) col2 = undefined;
    bursts.push({ x, y, age: 0, n: 40, r, col, col2 });
    flash = Math.min(1, flash + 0.45);
  };

  return {
    resize(gl) {
      homeKey = "";
      if (!gl) return;
      skyProg ||= program(gl, SKY);
    },

    back(gl, gw, gh, f) {
      pal = dayMode() ? noonPal() : palAt(KEYS, f.hour);
      const moon: [number, number] = [0.78, 0.86];
      const gPos: [number, number] = [0.86, HORIZON + 0.022];
      if (!gl || !skyProg) {
        const g = f.g;
        const sky = g.createLinearGradient(0, 0, 0, f.h * (1 - HORIZON));
        sky.addColorStop(0, pal.top); sky.addColorStop(0.6, pal.mid); sky.addColorStop(1, pal.hor);
        g.fillStyle = sky; g.fillRect(0, 0, f.w, f.h * (1 - HORIZON));
        g.fillStyle = pal.water; g.fillRect(0, f.h * (1 - HORIZON), f.w, f.h * HORIZON);
        g.fillStyle = "#3dff8a";
        g.beginPath(); g.arc(f.w * gPos[0], f.h * (1 - gPos[1]), 3, 0, Math.PI * 2); g.fill();
        return;
      }
      into(gl, null as Target | null, gw, gh);
      draw(gl, skyProg, {
        u_res: [gw, gh], u_time: f.level === "off" ? 30 : f.t, u_top: rgb(pal.top), u_mid: rgb(pal.mid), u_hor: rgb(pal.hor),
        u_shore: rgb(pal.shore), u_water: rgb(pal.water), u_waterHi: rgb(pal.waterHi), u_win: rgb(pal.win),
        u_stars: pal.stars as number, u_flash: flash, u_green: green, u_winA: pal.winA as number, u_greenPos: gPos, u_moon: moon,
      });
    },

    front(f) {
      const { g, w, h, p, dt, t } = f;
      const slot = f.act.slot;
      if (slot !== lastSlot || p < lastP - 0.2) {
        fired.clear();
        lastSlot = slot;
      }
      lastP = p;
      const once = (k: string, at: number) => (p >= at && !fired.has(k) ? (fired.add(k), true) : false);
      const narrow = w / h < 1.3;
      const terraceY = h * (1 - TERRACE);
      const ground = h * 0.9;
      const s = h * 0.058;
      const lit = pal.lantern as number;

      // the house, on the left, its terrace running to the right
      const hk = `${Math.round(h)}|${dayMode() ? "day" : Math.round(f.hour * 4)}|${f.dpr}`;
      if (!home || hk !== homeKey) { home = house(h, pal, f.dpr); homeKey = hk; }
      const hx = narrow ? -home.w * 0.32 : -home.w * 0.12, hy = terraceY + h * 0.04 - home.h;
      g.drawImage(home.c, hx, hy, home.w, home.h);
      // guests dancing behind the lit windows
      if (pal.winA > 0.3) {
        g.fillStyle = "rgba(30,18,8,.55)";
        home.lights.slice(10, 15).forEach(([lx, ly, ww, hh], i) => {
          const bob = Math.sin(t * 4 + i * 1.3) * hh * 0.05;
          const px = hx + lx + Math.sin(t * 1.3 + i) * ww * 0.18;
          g.beginPath(); g.arc(px, hy + ly + hh * 0.05 + bob, ww * 0.16, 0, Math.PI * 2); g.fill();
          g.fillRect(px - ww * 0.14, hy + ly + hh * 0.15 + bob, ww * 0.28, hh * 0.4);
        });
        // window glow onto the lawn
        g.save();
        g.globalCompositeOperation = "lighter";
        g.globalAlpha = 0.3 * (pal.winA as number);
        const R = home.w * 0.6;
        g.translate(hx + home.w * 0.5, terraceY + h * 0.08);
        g.scale(1, 0.22);
        g.drawImage(glow("255,190,100", 0.15), -R, -R, R * 2, R * 2);
        g.restore();
      }

      // terrace: lawn, stone floor and a balustrade with Deco posts
      const lawn = g.createLinearGradient(0, terraceY, 0, h);
      lawn.addColorStop(0, pal.lawnShade); lawn.addColorStop(0.25, pal.lawn); lawn.addColorStop(1, pal.lawnShade);
      g.fillStyle = lawn;
      g.fillRect(0, terraceY + h * 0.035, w, h);
      const floor = g.createLinearGradient(0, ground - h * 0.06, 0, h);
      floor.addColorStop(0, pal.stone); floor.addColorStop(1, pal.stoneShade);
      g.fillStyle = floor;
      g.fillRect(0, ground - h * 0.02, w, h);
      // floor inlay: a gold sunburst fan centred on the stage
      g.save();
      g.beginPath(); g.rect(0, ground - h * 0.02, w, h); g.clip();
      g.strokeStyle = "rgba(226,194,126,.32)";
      g.lineWidth = 1;
      for (let k = -9; k <= 9; k++) {
        g.beginPath(); g.moveTo(w * 0.55, ground - h * 0.02); g.lineTo(w * 0.55 + k * w * 0.09, h + 2); g.stroke();
      }
      // a gold edge where the floor meets the lawn, and a soft sheen on the polished floor
      g.fillStyle = "rgba(226,194,126,.55)";
      g.fillRect(0, ground - h * 0.02, w, Math.max(1, h * 0.003));
      const sheen = g.createLinearGradient(0, ground - h * 0.02, 0, h);
      sheen.addColorStop(0, "rgba(255,214,150,.10)"); sheen.addColorStop(1, "rgba(255,214,150,0)");
      g.fillStyle = sheen; g.fillRect(0, ground - h * 0.02, w, h);
      g.restore();
      const railY = terraceY + h * 0.035;
      // the roadster runs the shore road behind the balustrade (week act)
      if (slot === "week") {
        const k = step(p, 0.05, 0.9);
        const L = h * 0.36;
        const rx = lerp(w * 1.1, -L * 1.2, ease.inOut(k));
        const ry = railY + h * 0.05;
        roadster(g, rx, ry, L, -t * 9, (pal.stars as number) > 0.5 ? 1 : 0.35);
        if (once("honk", 0.45)) parts.burst("gold", rx + L * 0.02, ry - L * 0.32, 16, 120, h * 0.03, 0.8);
        if (Math.random() < dt * 20 && k > 0.02 && k < 0.98) parts.add({ kind: "mist", x: rx + L, y: ry - L * 0.1, vx: 20, vy: -6, size: h * 0.05, life: 1.6 });
      }
      // the guests' motorcars parked along the drive: an emerald tourer and a ruby roadster, chrome catching the light
      {
        const L = h * 0.3;
        const cy = railY + h * 0.05;
        roadster(g, narrow ? w * 0.36 : w * 0.31, cy, L, 0, 0, EMERALD, false);
        roadster(g, narrow ? w * 0.86 : w * 0.76, cy, L * 0.94, 0, 0, slot === "week" ? SAPPHIRE : RUBY, false);
      }
      // balustrade at the water's edge
      g.fillStyle = (pal.guest ?? pal.houseShade);
      for (let x = w * 0.27; x < w; x += h * 0.034) {
        // slim Deco balusters: a dark shaft with a hairline of gold on the lit side
        g.fillRect(x, railY, h * 0.008, h * 0.045);
      }
      g.fillStyle = pal.trim;
      g.globalAlpha = 0.45;
      for (let x = w * 0.27; x < w; x += h * 0.034) g.fillRect(x + h * 0.0065, railY, Math.max(0.6, h * 0.0015), h * 0.045);
      g.globalAlpha = 0.9;
      g.fillRect(w * 0.25, railY - h * 0.004, w * 0.75, Math.max(1, h * 0.004));
      g.globalAlpha = 0.55;
      g.fillRect(w * 0.25, railY + h * 0.045, w * 0.75, Math.max(1, h * 0.003));
      g.globalAlpha = 1;

      // lantern string from the house to a post on the right, swaying a little
      const lanterns: [number, number][] = [];
      const ax = hx + home.w * 0.62, ay = hy + home.h * 0.45, bx2 = w * 0.98, by2 = h * 0.32;
      g.strokeStyle = "rgba(226,194,126,.35)";
      g.lineWidth = 1;
      g.beginPath();
      const N = narrow ? 9 : 14;
      for (let i = 0; i <= N; i++) {
        const k = i / N;
        const x = lerp(ax, bx2, k);
        const y = lerp(ay, by2, k) + Math.sin(k * Math.PI) * h * 0.1 + Math.sin(t * 0.8 + k * 4) * h * 0.004;
        if (i === 0) g.moveTo(x, y); else g.lineTo(x, y);
        if (i > 0 && i < N) lanterns.push([x, y]);
      }
      g.stroke();
      // post
      g.fillStyle = "#14100c";
      g.fillRect(bx2 - 2, by2, 4, ground - by2);
      // the week act lights one lantern per stop; otherwise they all glow
      const weekLit = slot === "week" ? Math.min(lanterns.length, Math.floor(step(p, 0.15, 0.7) * Math.max(1, Math.min(lanterns.length, f.act.count)) + 0.0001)) : lanterns.length;
      lanterns.forEach(([x, y], i) => {
        const on = i < weekLit ? 1 : 0.18;
        const flick = 0.85 + 0.15 * Math.sin(t * 3 + i * 1.7);
        g.fillStyle = "#2a1c10";
        g.fillRect(x - 0.5, y, 1, h * 0.012);
        const lc = JEWELS[i % 5];
        g.fillStyle = `rgb(${lc})`;
        g.globalAlpha = 0.6 + 0.4 * on;
        g.beginPath(); g.ellipse(x, y + h * 0.022, h * 0.008, h * 0.012, 0, 0, Math.PI * 2); g.fill();
        g.globalAlpha = 1;
        if (lit > 0.1 || slot === "week") {
          g.globalCompositeOperation = "lighter";
          g.globalAlpha = on * flick * Math.max(lit, slot === "week" ? 0.6 : 0);
          const R = h * 0.05;
          g.drawImage(glow(lc), x - R, y + h * 0.022 - R, R * 2, R * 2);
          g.globalAlpha = 1;
          g.globalCompositeOperation = "source-over";
        }
        if (slot === "week" && once("lan" + i, 0.15 + (i / Math.max(1, Math.min(lanterns.length, f.act.count))) * 0.55) && i < f.act.count) parts.burst("gold", x, y + h * 0.02, 10, 70, h * 0.02, 0.7);
      });

      // guests mingling at the back of the terrace, glasses up
      {
        const gy = ground - h * 0.045, gs2 = s * 0.6;
        const ink = (pal.guest ?? pal.houseShade) as string, rim = `rgb(${rgbOf(pal.rim)})`;
        const spots: [number, boolean, boolean][] = slot === "goals"
          ? [[0.08, true, true], [0.9, false, true]]
          : [[0.08, true, true], [0.15, false, true], [0.24, true, false], [0.9, false, true]];
        spots.forEach(([fx, dress, glass], i) => guest(g, w * fx, gy, gs2, t, i * 1.9, ink, rim, dress, glass));
      }
      // a cocktail table with coupes and a bottle on ice (the bartender builds the tower in the money act instead)
      if (slot !== "money") {
        const tx = w * (narrow ? 0.66 : 0.68), ty = ground - s * 2.1;
        g.fillStyle = (pal.guest ?? pal.houseShade) as string; g.fillRect(tx - s * 1.8, ty, s * 3.3, s * 0.18);
        g.fillStyle = pal.trim as string; g.fillRect(tx - s * 1.8, ty + s * 0.18, s * 3.3, Math.max(1, s * 0.05));
        g.fillStyle = (pal.guest ?? pal.houseShade) as string; g.fillRect(tx - s * 0.1, ty + s * 0.23, s * 0.2, ground - ty - s * 0.23);
        g.fillRect(tx - s * 0.7, ground - s * 0.08, s * 1.4, s * 0.08);
        // silver bucket with a green bottle
        g.fillStyle = "#b9c2cc"; g.beginPath(); g.moveTo(tx + s * 0.7, ty); g.lineTo(tx + s * 1.2, ty); g.lineTo(tx + s * 1.13, ty - s * 0.6); g.lineTo(tx + s * 0.77, ty - s * 0.6); g.closePath(); g.fill();
        g.fillStyle = "#0f4a2a"; g.save(); g.translate(tx + s * 0.95, ty - s * 0.6); g.rotate(0.35); g.scale(0.7, 0.7);
        g.fillRect(-s * 0.16, -s * 1.0, s * 0.32, s * 1.0); g.fillRect(-s * 0.07, -s * 1.45, s * 0.14, s * 0.5);
        g.fillStyle = "#e9c77b"; g.fillRect(-s * 0.08, -s * 1.5, s * 0.16, s * 0.2); g.fillRect(-s * 0.16, -s * 0.7, s * 0.32, s * 0.28); g.restore();
        for (let k = 0; k < 2; k++) coupe(g, tx - s * (1.25 - k * 0.95), ty, s * 0.85, 0.8, 0.6 + 0.4 * Math.sin(t * 2 + k));
      }

      const light: Light = { x: 0.6, y: 0.5, z: 0.5, rim: `rgb(${rgbOf(pal.rim)})`, rimA: 1, amb: pal.amb, ambA: pal.ambA, key: `rgba(${rgbOf(pal.key)},1)` };
      const enter = Math.min(1, p / 0.05) * (1 - step(p, 0.95, 1));
      const contact = (x: number, r: number) => {
        g.fillStyle = "rgba(10,8,4,.3)";
        g.beginPath(); g.ellipse(x, ground, r, r * 0.2, 0, 0, Math.PI * 2); g.fill();
      };
      const stand = (id: string, make: () => Fig, q: Pose, x: number, sc: number, extra: Partial<Parameters<typeof drawFigure>[3]> = {}, lift = 0) => {
        const fg = fig(id, make);
        const foot = fg.body.thigh + fg.body.shin + fg.body.ankle;
        contact(x, sc * 1.1);
        return drawFigure(g, fg, q, { x, y: ground - foot * sc - lift, scale: sc, light, t, dt, alpha: enter, wind: 0.08, ink: (pal.guest ?? pal.houseShade) as string, inkA: 0.93, ...extra }, f.dpr);
      };
      green = Math.max(0, green - dt * 0.5);

      if (slot === "focus") {
        // ── The host toasts the list ──
        const x = w * (narrow ? 0.42 : 0.4);
        const q = track(TOAST, p);
        const toasts = Math.min(5, Math.max(1, f.act.count));
        stand("host", HOST, q, x, s, {
          reach: 2,
          props: (gg, P, j, sc, back) => {
            if (back) return;
            const [cx, cy] = P(j.haB);
            coupe(gg, cx + sc * 0.05, cy + sc * 0.45, sc * 0.95, 0.8 - step(p, 0.8, 0.9) * 0.5, 1);
          },
        });
        for (let i = 0; i < toasts; i++) {
          const at = 0.3 + (i * 0.44) / toasts;
          if (once("toast" + i, at)) parts.burst("gold", x + s * 0.6, ground - s * 7.6, 14, 110, s * 0.5, 0.8);
        }
        if (once("sky", 0.74)) firework(w * 0.62, h * 0.2, h * 0.16, JEWELS[1]);
        if (once("cheer", 0.5)) confetti(x + s * 0.6, ground - s * 7.6, 30, h * 0.5, s * 0.35);
      } else if (slot === "week") {
        // ── The roadster runs the shore road (drawn behind the rail above); a guest dances the Charleston ──
        const dk = step(p, 0.06, 0.16) * (1 - step(p, 0.88, 0.95));
        stand("dancer", DANCER, CHARLESTON(t, dk), w * (narrow ? 0.48 : 0.5), s * 0.96, {}, Math.abs(Math.sin(t * 7.5)) * s * 0.12 * dk);
      } else if (slot === "money") {
        // ── The bartender builds the champagne tower ──
        const tx = w * (narrow ? 0.58 : 0.6);
        const bills = Math.min(10, Math.max(1, f.act.count));
        // table
        const tableY = ground - s * 2.3;
        g.fillStyle = "#0c0a08"; g.fillRect(tx - s * 2.9, tableY, s * 5.8, s * 0.22);
        g.fillStyle = "#d9b26a"; g.fillRect(tx - s * 2.9, tableY + s * 0.22, s * 5.8, s * 0.06);
        g.fillStyle = "#14100c"; g.fillRect(tx - s * 0.12, tableY + s * 0.28, s * 0.24, ground - tableY - s * 0.28);
        g.fillRect(tx - s * 1.1, ground - s * 0.1, s * 2.2, s * 0.1);
        // pyramid: rows from the bottom (4,3,2,1)
        const placed = Math.min(bills, Math.floor(step(p, 0.14, 0.55) * bills + 0.0001 + (p > 0.55 ? bills : 0)));
        const pour = step(p, 0.6, 0.86);
        const gs = s * 1.35;
        let idx = 0;
        const glasses: [number, number, number][] = [];
        for (let row = 0, n = 4; row < 4 && idx < bills; row++, n--) {
          for (let k = 0; k < n && idx < bills; k++, idx++) {
            const gx = tx + (k - (n - 1) / 2) * gs * 1.02;
            const gy = tableY - row * gs * 0.56;
            glasses.push([gx, gy, row]);
          }
        }
        glasses.forEach(([gx, gy, row], i) => {
          if (i >= placed) return;
          const fill = clampN(pour * 4 - (3 - row) * 0.9 - (glasses.length > 6 ? 0 : 0) + 0.4);
          coupe(g, gx, gy, gs, fill, 0.6 + 0.4 * Math.sin(t * 2 + i));
          if (once("glass" + i, 0.14 + ((i + 1) / bills) * 0.41)) parts.burst("spark", gx, gy - gs * 0.5, 8, 60, s * 0.25, 0.5);
        });
        const q = track(POUR, p);
        const bx = tx - s * 4.2;
        const tipAng = 1.05 + pour * 0.75;
        const bar = stand("barman", BARMAN, q, bx, s, {
          reach: 3,
          props: (gg, P, j, sc, back) => {
            if (back || pour <= 0) return;
            const [hx2, hy2] = P(j.haA);
            // the bottle, tipped toward the top coupe
            gg.save();
            gg.translate(hx2, hy2);
            gg.rotate(tipAng);
            const bg = gg.createLinearGradient(-sc * 0.2, 0, sc * 0.2, 0);
            bg.addColorStop(0, "#0a2a14"); bg.addColorStop(0.5, "#1f5a30"); bg.addColorStop(1, "#06140a");
            gg.fillStyle = bg;
            gg.fillRect(-sc * 0.2, -sc * 0.2, sc * 0.4, sc * 1.1);
            gg.fillRect(-sc * 0.08, -sc * 0.6, sc * 0.16, sc * 0.45);
            gg.fillStyle = "#e9c77b";
            gg.fillRect(-sc * 0.09, -sc * 0.62, sc * 0.18, sc * 0.2);
            gg.fillRect(-sc * 0.2, sc * 0.2, sc * 0.4, sc * 0.3);
            gg.restore();
          },
        });
        if (pour > 0.02 && pour < 0.98 && glasses.length) {
          // the stream from the bottle into the top glass, then spilling down the sides
          const top = glasses[glasses.length - 1];
          const hand = bar ? bar.S(bar.j.haA) : [bx + s * 1.9, ground - s * 6.3];
          const sx = hand[0] + Math.sin(tipAng) * s * 0.6, sy = hand[1] - Math.cos(tipAng) * s * 0.6;
          g.strokeStyle = "rgba(255,226,150,.85)";
          g.lineWidth = Math.max(1, s * 0.08);
          g.beginPath(); g.moveTo(sx, sy); g.quadraticCurveTo(top[0] - s * 0.5, sy - s * 0.2, top[0], top[1] - gs * 0.55); g.stroke();
          if (Math.random() < dt * 40) parts.add({ kind: "gold", x: top[0] + (Math.random() - 0.5) * gs, y: top[1] - gs * 0.45, vx: (Math.random() - 0.5) * 30, vy: 40, size: s * 0.18, life: 0.7 });
        }
        if (bar && once("pop", 0.6)) { const hd = bar.S(bar.j.haA); parts.burst("spark", hd[0] + Math.sin(tipAng) * s * 0.6, hd[1] - Math.cos(tipAng) * s * 0.6, 20, 140, s * 0.3, 0.7); }
      } else if (slot === "goals") {
        // ── The band: the trumpeter plays up to the high note ──
        const px = w * (narrow ? 0.44 : 0.42);
        const high = step(p, 0.55, 0.68) * (1 - step(p, 0.86, 0.94));
        const q = TRUMPET(t, high);
        const goals = Math.min(5, Math.max(1, f.act.count));
        let bell: [number, number] = [px + s * 2.5, ground - s * 6.8];
        stand("player", PLAYER, q, px, s, {
          reach: 3,
          props: (gg, P, j, sc, back) => {
            if (back) return;
            const [mx, my] = P(j.head);
            const ang = -0.12 - 0.45 * high;
            trumpet(gg, mx + sc * 0.5, my + sc * 0.35, sc * 1.1, ang);
          },
        });
        bell = [px + s * 2.4, ground - s * (6.6 + high * 1.4)];
        // music notes drift up from the bell
        if (Math.random() < dt * (3 + high * 8)) notes.push({ x: bell[0], y: bell[1], vx: 20 + Math.random() * 30, vy: -40 - Math.random() * 30, age: 0, ch: Math.random() < 0.5 ? "♪" : "♫" });
        for (let i = 0; i < goals; i++) {
          if (once("goal" + i, 0.66 + i * 0.045)) firework(w * (0.35 + 0.12 * i + (i % 2) * 0.05), h * (0.12 + (i % 3) * 0.06), h * (0.11 + 0.03 * (i % 2)), JEWELS[i % JEWELS.length]);
        }
        // the rest of the band in silhouette by the house: a bass player and a drummer
        const ink = (pal.winA as number) > 0.3 ? "rgba(8,6,4,.9)" : "rgba(24,26,40,.82)";
        silhouette(g, w * 0.2, ground, s * 0.82, t, 0, ink);
        silhouette(g, w * 0.29, ground, s * 0.8, t, 1.7, ink);
        // the double bass in front of its player
        const bxx = w * 0.205;
        const wood = g.createLinearGradient(bxx - s * 0.7, 0, bxx + s * 0.7, 0);
        wood.addColorStop(0, "#3a1a08"); wood.addColorStop(0.5, "#9a5a24"); wood.addColorStop(1, "#2a1206");
        g.fillStyle = wood;
        g.beginPath();
        g.ellipse(bxx, ground - s * 1.3, s * 0.72, s * 1.05, 0, 0, Math.PI * 2);
        g.ellipse(bxx, ground - s * 2.6, s * 0.55, s * 0.75, 0, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = "#14100c";
        g.fillRect(bxx - s * 0.05, ground - s * 5.4, s * 0.1, s * 2.4);
        // a drum with a gold Deco sunburst on its head
        const dx = w * 0.29, dy = ground - s * 1.1;
        g.fillStyle = "#1a1410"; g.beginPath(); g.ellipse(dx, dy, s * 0.95, s * 0.95, 0, 0, Math.PI * 2); g.fill();
        g.strokeStyle = "#d9b26a"; g.lineWidth = Math.max(1, s * 0.06);
        g.beginPath(); g.ellipse(dx, dy, s * 0.95, s * 0.95, 0, 0, Math.PI * 2); g.stroke();
        for (let k = 0; k < 12; k++) {
          const a = (k / 12) * Math.PI * 2 + t * 0.2;
          g.beginPath(); g.moveTo(dx, dy); g.lineTo(dx + Math.cos(a) * s * 0.8, dy + Math.sin(a) * s * 0.8); g.stroke();
        }
      } else if (slot === "next") {
        // ── The green light: the host walks to the rail and reaches for it ──
        green = Math.min(1, green + dt * 1.2 * step(p, 0.2, 0.5));
        const walk = step(p, 0.08, 0.42);
        const x = lerp(w * 0.38, w * (narrow ? 0.78 : 0.8), ease.inOut(walk));
        const reach = step(p, 0.48, 0.62) * (1 - step(p, 0.88, 0.95));
        const moving = walk > 0 && walk < 1 ? 1 : 0;
        const q = reach > 0 ? REACH(reach) : WALK(t, moving);
        stand("host", HOST, q, x, s * 0.92);
        if (once("glint", 0.6)) parts.burst("teal", w * 0.86, h * (1 - HORIZON - 0.022), 18, 60, s * 0.3, 1.2);
      }

      // occasional fireworks over the bay at night, between the acts' own
      if (f.level !== "off") {
        nextShow -= dt;
        if (nextShow <= 0) {
          firework(w * (0.3 + Math.random() * 0.62), h * (0.08 + Math.random() * 0.2), h * (0.08 + Math.random() * 0.09), jewel());
          nextShow = (pal.stars as number) > 0.5 ? 3 + Math.random() * 4 : 6 + Math.random() * 5;
        }
      }
      // confetti: paper squares that flutter, turning to show their colour
      for (let i = bits.length - 1; i >= 0; i--) {
        const b = bits[i];
        b.age += dt;
        if (b.age > b.life || b.y > h + 10) { bits.splice(i, 1); continue; }
        b.vx *= 1 - 1.6 * dt; b.vy = b.vy * (1 - 1.6 * dt) + h * 0.12 * dt;
        b.x += (b.vx + Math.sin(b.age * 3 + b.rot) * h * 0.02) * dt; b.y += b.vy * dt; b.rot += b.vr * dt;
        g.globalAlpha = Math.min(1, (b.life - b.age) / 0.6);
        g.fillStyle = `rgb(${b.col})`;
        g.save(); g.translate(b.x, b.y); g.rotate(b.rot);
        g.fillRect(-b.size / 2, -b.size * Math.abs(Math.cos(b.rot * 1.3)) / 2, b.size, b.size * Math.abs(Math.cos(b.rot * 1.3)) + 0.5);
        g.restore();
      }
      g.globalAlpha = 1;

      // music notes
      g.fillStyle = "rgba(246,220,156,.9)";
      g.font = `${Math.round(s * 0.9)}px Georgia, serif`;
      for (let i = notes.length - 1; i >= 0; i--) {
        const n = notes[i];
        n.age += dt;
        if (n.age > 2.2) { notes.splice(i, 1); continue; }
        n.x += n.vx * dt + Math.sin(n.age * 4) * 0.6; n.y += n.vy * dt;
        g.globalAlpha = Math.min(1, (2.2 - n.age) / 0.8) * Math.min(1, n.age * 4);
        g.fillText(n.ch, n.x, n.y);
      }
      g.globalAlpha = 1;

      // fireworks: a ring of gold streaks that sag and fade, with a bright core
      g.globalCompositeOperation = "lighter";
      for (let i = bursts.length - 1; i >= 0; i--) {
        const b = bursts[i];
        b.age += dt;
        const life = 2.2;
        if (b.age > life) { bursts.splice(i, 1); continue; }
        const e = 1 - Math.exp(-b.age * 3);
        const a = Math.max(0, 1 - b.age / life);
        g.strokeStyle = `rgba(${b.col},${a})`;
        g.lineWidth = Math.max(1, h * 0.003);
        for (let k = 0; k < b.n; k++) {
          const ang = (k / b.n) * Math.PI * 2;
          const r1 = b.r * e, r0 = Math.max(0, r1 - b.r * 0.22);
          const sag = b.age * b.age * h * 0.03;
          g.beginPath();
          g.moveTo(b.x + Math.cos(ang) * r0, b.y + Math.sin(ang) * r0 + sag * 0.6);
          g.lineTo(b.x + Math.cos(ang) * r1, b.y + Math.sin(ang) * r1 + sag);
          g.stroke();
        }
        if (b.col2) {
          g.strokeStyle = `rgba(${b.col2},${a})`;
          for (let k = 0; k < b.n / 2; k++) {
            const ang = ((k + 0.5) / (b.n / 2)) * Math.PI * 2;
            const r1 = b.r * 0.55 * e, r0 = Math.max(0, r1 - b.r * 0.14);
            const sag = b.age * b.age * h * 0.03;
            g.beginPath();
            g.moveTo(b.x + Math.cos(ang) * r0, b.y + Math.sin(ang) * r0 + sag * 0.5);
            g.lineTo(b.x + Math.cos(ang) * r1, b.y + Math.sin(ang) * r1 + sag * 0.8);
            g.stroke();
          }
        }
        if (b.age < 0.3) {
          const R = b.r * 0.5;
          g.globalAlpha = 1 - b.age / 0.3;
          g.drawImage(glow(b.col, 0.2), b.x - R, b.y - R, R * 2, R * 2);
          g.globalAlpha = 1;
        }
      }
      g.globalCompositeOperation = "source-over";
      flash = Math.max(0, flash - dt * 1.5);

      parts.max = f.level === "calm" ? 300 : 600;
      parts.step(dt);
      parts.draw(g);

      // gold dust drifting through the whole scene
      const want = f.level === "calm" ? 24 : 50;
      g.fillStyle = "#f6dc9c";
      for (let i = 0; i < want; i++) {
        const sp = 0.02 + ((i * 37) % 11) / 300;
        const yy = ((t * sp + (i * 0.618) % 1) % 1) * h;
        const xx = ((i * 0.381) % 1) * w + Math.sin(t * 0.6 + i) * w * 0.01;
        g.globalAlpha = (0.25 + 0.6 * Math.max(0, Math.sin(t * 2 + i)) ** 3) * (0.5 + 0.5 * lit);
        g.fillRect(xx, yy, 1.6, 1.6);
      }
      g.globalAlpha = 1;
    },

    dispose(gl) {
      if (gl && skyProg) gl.deleteProgram(skyProg.prog);
    },
  };
}

const clampN = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);

export const GATSBY: WorldDef = {
  id: "gatsby",
  title: "The Party",
  icon: "🥂",
  accent: "#e9c77b",
  meta: "Tap anyone to go",
  roles: {
    focus: { name: "The host", icon: "🥂", verb: "raises a toast", tint: "#f6dc9c" },
    week: { name: "The roadster", icon: "🚗", verb: "runs the shore road", tint: "#f0c23a" },
    money: { name: "The bartender", icon: "🍾", verb: "builds the tower", tint: "#e9c77b" },
    goals: { name: "The band", icon: "🎺", verb: "hits the high note", tint: "#ffb85a" },
    next: { name: "The green light", icon: "💚", verb: "calls across the bay", tint: "#5dffa0" },
  },
  make: makeRun,
};
