"use client";

/**
 * Theme packs (Randy 2026-12-09): each pack paints the page background, sidebar, top header, the Home dashboard
 * tiles and the section title bars, with a day and a night version (the existing light/dark switch picks which).
 * "Classic" is the original look (DaySky / NightSky). The paint lives in themes.css under html[data-pack].
 * This component draws the moving scenery for the other packs. Decorative only (aria-hidden, no pointer
 * events); everything moves with transform/opacity, and reduced motion stops it.
 */

import type { CSSProperties } from "react";

export type ThemePackId = "classic" | "aurora" | "tide" | "synth";

export const THEME_PACKS: { id: ThemePackId; name: string; hint: string; day: string; night: string }[] = [
  { id: "classic", name: "Classic", hint: "The original park day and starry night", day: "#6cbcf0", night: "#3a2f6b" },
  { id: "aurora", name: "Aurora Holiday", hint: "Northern lights, snowfall and pines", day: "#b8102f", night: "#0b3d33" },
  { id: "tide", name: "Tide", hint: "Sunlit lagoon by day, glowing deep sea by night", day: "#00b3c7", night: "#003b4a" },
  { id: "synth", name: "Synthwave", hint: "Neon sun, grid and mountains", day: "#ff6fb5", night: "#2b0752" },
];

export const PACK_KEY = "lifehub-theme-pack";

/** Small seeded random so the scene is the same on every render. */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A star field as one box-shadow list (cheap: one element). */
function starShadow(seed: number, n: number, color: string) {
  const r = rng(seed);
  return Array.from({ length: n }, () => `${Math.round(r() * 2000)}px ${Math.round(r() * 1100)}px 0 ${r() < 0.15 ? 1 : 0}px ${color}`).join(",");
}

type Bit = CSSProperties & Record<string, string | number>;

/** Falling / rising particles with seeded positions, sizes and timings. */
function particles(seed: number, n: number, size: [number, number], dur: [number, number]): Bit[] {
  const r = rng(seed);
  return Array.from({ length: n }, () => ({
    left: `${(r() * 100).toFixed(2)}%`,
    "--s": `${(size[0] + r() * size[1]).toFixed(1)}px`,
    "--d": `${(dur[0] + r() * dur[1]).toFixed(1)}s`,
    "--dl": `${(-r() * dur[1] * 1.5).toFixed(1)}s`,
    "--x": `${Math.round(-40 + r() * 80)}px`,
    "--o": (0.45 + r() * 0.55).toFixed(2),
  }));
}

/** A row of pines along a ridge (path data), seeded. */
function pines(seed: number, base: number, count: number, hMin: number, hVar: number, width = 1600) {
  const r = rng(seed);
  let d = "";
  for (let i = 0; i < count; i++) {
    const x = (i + r() * 0.8) * (width / count);
    const h = hMin + r() * hVar;
    const w = h * (0.32 + r() * 0.08);
    const y = base + Math.sin(x / 210) * 14;
    d += `M${x.toFixed(0)} ${(y - h).toFixed(0)} L${(x - w * 0.34).toFixed(0)} ${(y - h * 0.62).toFixed(0)} L${(x - w * 0.18).toFixed(0)} ${(y - h * 0.62).toFixed(0)} L${(x - w * 0.5).toFixed(0)} ${(y - h * 0.24).toFixed(0)} L${(x - w * 0.22).toFixed(0)} ${(y - h * 0.24).toFixed(0)} L${(x - w * 0.6).toFixed(0)} ${y.toFixed(0)} L${(x + w * 0.6).toFixed(0)} ${y.toFixed(0)} L${(x + w * 0.22).toFixed(0)} ${(y - h * 0.24).toFixed(0)} L${(x + w * 0.5).toFixed(0)} ${(y - h * 0.24).toFixed(0)} L${(x + w * 0.18).toFixed(0)} ${(y - h * 0.62).toFixed(0)} L${(x + w * 0.34).toFixed(0)} ${(y - h * 0.62).toFixed(0)} Z `;
  }
  return d;
}

const SNOW = particles(11, 70, [2, 4.5], [9, 10]);
const SNOW_DAY = particles(12, 45, [2.5, 4], [11, 9]);
const BUBBLES = particles(21, 26, [4, 12], [10, 12]);
const PLANKTON = particles(22, 40, [1.5, 2.5], [3, 4]);

function Aurora() {
  return (
    <div className="tp-sky tp-aurora" aria-hidden="true">
      <div className="tp-night">
        <i className="tp-stars" style={{ boxShadow: starShadow(5, 260, "#e9f6ff") }} />
        <i className="tp-stars tp-stars-b" style={{ boxShadow: starShadow(6, 90, "#bfe9ff") }} />
        <div className="tp-au-band b1" />
        <div className="tp-au-band b2" />
        <div className="tp-au-band b3" />
        <i className="tp-moon" />
        <svg className="tp-ridge" viewBox="0 0 1600 360" preserveAspectRatio="xMidYMax slice">
          <defs>
            <linearGradient id="tpAuSnowN" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#bfe3f2" />
              <stop offset="1" stopColor="#5d8fb0" />
            </linearGradient>
          </defs>
          <path d="M0 210 C 220 150 420 190 640 160 S 1080 120 1300 170 S 1520 150 1600 160 V360 H0Z" fill="#0d2a3f" />
          <path d={pines(31, 250, 46, 70, 60)} fill="#06202a" />
          <path d="M0 300 C 300 270 520 300 800 285 S 1300 265 1600 290 V360 H0Z" fill="url(#tpAuSnowN)" opacity=".9" />
          <path d={pines(32, 320, 30, 90, 80)} fill="#031417" />
        </svg>
        <div className="tp-snow">{SNOW.map((s, i) => <i key={i} style={s} />)}</div>
      </div>
      <div className="tp-day">
        <i className="tp-sun" />
        <svg className="tp-ridge" viewBox="0 0 1600 420" preserveAspectRatio="xMidYMax slice">
          <defs>
            <linearGradient id="tpAuMtn" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor="#ffffff" />
              <stop offset=".55" stopColor="#dcecff" />
              <stop offset="1" stopColor="#9cc3ea" />
            </linearGradient>
            <linearGradient id="tpAuGround" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#ffffff" />
              <stop offset="1" stopColor="#d6e9fb" />
            </linearGradient>
          </defs>
          <path d="M0 260 L180 120 L300 190 L470 60 L640 200 L820 90 L1010 210 L1200 70 L1390 190 L1600 110 V420 H0Z" fill="url(#tpAuMtn)" />
          <path d="M470 60 L420 110 L455 104 L490 122 L520 96 Z M1200 70 L1150 124 L1192 112 L1230 128 L1255 104 Z M820 90 L780 130 L815 124 L850 138 Z" fill="#7fa9d6" opacity=".55" />
          <path d={pines(41, 300, 40, 70, 60)} fill="#1d5a3c" />
          <path d="M0 330 C 300 300 560 330 820 315 S 1300 300 1600 320 V420 H0Z" fill="url(#tpAuGround)" />
          <path d={pines(42, 380, 26, 90, 70)} fill="#14472f" />
          <path d={pines(42, 380, 26, 90, 70)} fill="none" stroke="#ffffff" strokeWidth="5" strokeDasharray="10 34" opacity=".85" />
        </svg>
        <div className="tp-snow is-day">{SNOW_DAY.map((s, i) => <i key={i} style={s} />)}</div>
      </div>
    </div>
  );
}

function Jelly({ className }: { className: string }) {
  return (
    <svg className={`tp-jelly ${className}`} viewBox="0 0 100 160">
      <defs>
        <radialGradient id={`tpJ-${className}`} cx="50%" cy="35%" r="60%">
          <stop offset="0" stopColor="#ffffff" stopOpacity=".95" />
          <stop offset=".45" stopColor="var(--tp-jelly)" stopOpacity=".7" />
          <stop offset="1" stopColor="var(--tp-jelly)" stopOpacity="0" />
        </radialGradient>
      </defs>
      <path d="M8 52 C 8 10 92 10 92 52 C 80 46 70 56 60 50 C 50 58 42 48 32 54 C 22 46 16 58 8 52Z" fill={`url(#tpJ-${className})`} />
      <g stroke="var(--tp-jelly)" strokeWidth="2" fill="none" strokeLinecap="round" opacity=".7" className="tp-jelly-legs">
        <path d="M24 54 C 18 80 30 100 22 140" />
        <path d="M40 56 C 46 86 34 110 42 156" />
        <path d="M58 54 C 52 84 64 108 56 150" />
        <path d="M76 54 C 82 82 70 104 78 136" />
      </g>
    </svg>
  );
}

function Fish({ className }: { className: string }) {
  return (
    <svg className={`tp-fish ${className}`} viewBox="0 0 60 24">
      <path d="M2 12 C 14 0 36 0 46 12 C 36 24 14 24 2 12Z M46 12 L58 3 L56 12 L58 21Z" fill="currentColor" />
      <circle cx="14" cy="10" r="1.6" fill="#ffffff" />
    </svg>
  );
}

function Tide() {
  return (
    <div className="tp-sky tp-tide" aria-hidden="true">
      <div className="tp-night">
        <i className="tp-caustics" />
        <Jelly className="j1" />
        <Jelly className="j2" />
        <Jelly className="j3" />
        <Jelly className="j4" />
        <div className="tp-plankton">{PLANKTON.map((s, i) => <i key={i} style={{ ...s, top: `${(i * 37) % 100}%` }} />)}</div>
        <div className="tp-bubbles">{BUBBLES.map((s, i) => <i key={i} style={s} />)}</div>
        <svg className="tp-ridge" viewBox="0 0 1600 300" preserveAspectRatio="xMidYMax slice">
          <path d="M0 200 C 200 150 360 230 560 190 S 960 140 1160 200 S 1460 170 1600 190 V300 H0Z" fill="#012733" />
          <g fill="none" stroke="#2cf5d4" strokeWidth="3" strokeLinecap="round" opacity=".55" className="tp-kelp">
            <path d="M120 300 C 100 240 150 200 120 130" />
            <path d="M150 300 C 170 250 130 210 160 160" />
            <path d="M1380 300 C 1360 230 1410 190 1380 110" />
            <path d="M1420 300 C 1440 240 1400 200 1430 150" />
          </g>
          <path d="M0 260 C 300 240 600 270 900 250 S 1400 240 1600 260 V300 H0Z" fill="#001a22" />
        </svg>
      </div>
      <div className="tp-day">
        <i className="tp-rays" />
        <i className="tp-caustics" />
        <Fish className="f1" />
        <Fish className="f2" />
        <Fish className="f3" />
        <div className="tp-bubbles">{BUBBLES.slice(0, 16).map((s, i) => <i key={i} style={s} />)}</div>
        <svg className="tp-ridge" viewBox="0 0 1600 300" preserveAspectRatio="xMidYMax slice">
          <path d="M0 230 C 260 200 520 240 800 222 S 1340 200 1600 228 V300 H0Z" fill="#f6dca6" />
          <g fill="#ff7a5c">
            <path d="M180 236 C 170 200 150 190 160 170 C 175 180 180 200 186 212 C 190 190 200 172 214 168 C 214 190 200 210 196 236Z" />
            <path d="M1300 230 C 1292 196 1276 184 1284 162 C 1300 172 1304 192 1310 204 C 1314 182 1326 166 1340 162 C 1340 184 1326 206 1320 230Z" />
          </g>
          <g fill="#c84fd1" opacity=".85">
            <circle cx="240" cy="228" r="12" />
            <circle cx="1250" cy="224" r="10" />
          </g>
          <path d="M0 268 C 400 252 800 276 1200 258 S 1500 262 1600 266 V300 H0Z" fill="#eacb8c" />
        </svg>
      </div>
    </div>
  );
}

function Synth() {
  return (
    <div className="tp-sky tp-synth" aria-hidden="true">
      <div className="tp-night">
        <i className="tp-stars" style={{ boxShadow: starShadow(7, 180, "#ffd6ff") }} />
        <i className="tp-streak" />
        <i className="tp-sun" />
        <svg className="tp-ridge tp-mtn" viewBox="0 0 1600 300" preserveAspectRatio="xMidYMax slice">
          <path d="M0 300 L140 170 L260 230 L420 110 L560 220 L700 150 L800 300Z M800 300 L900 160 L1040 230 L1180 100 L1320 210 L1460 140 L1600 260 V300Z" fill="#1a0533" stroke="#3ff0ff" strokeWidth="2.5" strokeLinejoin="round" />
          <path d="M420 110 L470 300 M1180 100 L1130 300 M140 170 L200 300 M1460 140 L1400 300" stroke="#3ff0ff" strokeWidth="1.2" opacity=".5" />
        </svg>
        <div className="tp-grid"><i /></div>
      </div>
      <div className="tp-day">
        <i className="tp-cloud c1" />
        <i className="tp-cloud c2" />
        <i className="tp-sun" />
        <svg className="tp-ridge tp-mtn" viewBox="0 0 1600 300" preserveAspectRatio="xMidYMax slice">
          <path d="M0 300 L160 180 L300 240 L460 130 L600 230 L800 300Z M800 300 L940 170 L1080 240 L1220 120 L1360 220 L1600 160 V300Z" fill="#b98cff" stroke="#ffffff" strokeWidth="2.5" strokeLinejoin="round" opacity=".9" />
          <g fill="#6b2fd1">
            <path d="M210 300 C 214 250 220 210 230 170 L236 172 C 228 210 224 250 222 300Z" />
            <path d="M230 172 C 200 160 182 168 170 182 C 196 174 212 176 230 176Z M232 170 C 250 148 272 146 290 156 C 266 158 250 164 234 176Z M231 171 C 214 146 198 140 182 142 C 204 152 218 162 230 176Z M233 172 C 258 168 276 176 288 192 C 268 182 250 178 234 178Z" />
            <path d="M1390 300 C 1386 252 1380 214 1370 176 L1364 178 C 1372 216 1376 254 1378 300Z" />
            <path d="M1370 178 C 1400 166 1418 174 1430 188 C 1404 180 1388 182 1370 182Z M1368 176 C 1350 154 1328 152 1310 162 C 1334 164 1350 170 1366 182Z M1369 177 C 1386 152 1402 146 1418 148 C 1396 158 1382 168 1370 182Z" />
          </g>
        </svg>
        <div className="tp-grid"><i /></div>
      </div>
    </div>
  );
}

export function ThemeSky({ pack }: { pack: ThemePackId }) {
  if (pack === "aurora") return <Aurora />;
  if (pack === "tide") return <Tide />;
  if (pack === "synth") return <Synth />;
  return null;
}
