"use client";

/**
 * Theme packs (Randy 2026-12-09, reworked after the first round read as colour swaps): each pack is one whole,
 * committed scene with a day and a night version (the existing light/dark switch picks which).
 *  - Classic: the original look (DaySky / NightSky); this component draws nothing for it.
 *  - Aurora Holiday (realistic): a rendered snowy mountain range, aurora curtains in the sky only (night),
 *    falling snow, and now and then a sleigh team or a leaping reindeer. Canvas engine in auroraScene.ts.
 *  - Pop Art Comic (cartoon): Ben-Day halftone sky, inked comic skyline, POW/ZAP/BAM starbursts and a
 *    generic caped hero flying past now and then. SVG + CSS (themes.css).
 * The paint for the sidebar, header, tiles and section title bars lives in themes.css under html[data-pack].
 * Decorative only: aria-hidden, no pointer events; reduced motion stops the movement.
 */

import { useEffect, useRef, type ReactElement } from "react";
import { mountAurora, type AuroraHandle } from "./auroraScene";
import { mountDeco, type DecoHandle } from "./decoScene";
import { installDecoSpark } from "./decoSpark";
import { mountMagician, type MagicianHandle } from "./magicianScene";
import { installMagicianSpark } from "./magicianSpark";
import { mountTraffic } from "./liftoffTraffic";
import { installLiftoffSpark, liftoffUrl, mountLiftoff, type LiftoffHandle } from "./liftoffScene";
import { installCamelotSpark, mountCamelot, type CamelotHandle } from "./camelotScene";

export type ThemePackId = "classic" | "aurora" | "comic" | "deco" | "liftoff" | "magician" | "camelot";

export const THEME_PACKS: { id: ThemePackId; name: string; hint: string; day: string; night: string }[] = [
  { id: "classic", name: "Classic", hint: "The original park day and starry night", day: "#6cbcf0", night: "#3a2f6b" },
  { id: "aurora", name: "Aurora Holiday", hint: "Snowy mountains, northern lights and a sleigh now and then", day: "#0e3a2b", night: "#062a2c" },
  { id: "comic", name: "Pop Art Comic", hint: "Halftone skies, an inked city, POW and a flying hero", day: "#e8202a", night: "#5a0f8f" },
  { id: "deco", name: "Art Deco 1927", hint: "Black and gold, the Chrysler crown, searchlights and fireworks", day: "#d9a441", night: "#14100a" },
  { id: "liftoff", name: "Mission liftoff", hint: "Real Apollo craft fly past, from the pad to the Moon to splashdown; every finish fires a stage", day: "#2b4ea6", night: "#04060b" },
  { id: "magician", name: "The Magician", hint: "Cards on his velvet table under Dulac's night sky; his garden by day", day: "var(--mg-sw-day)", night: "var(--mg-sw-night)" }, // swatch colours live in theme-magician.css
  { id: "camelot", name: "The Sword in the Stone", hint: "Dawn over Tintagel, a real sword rising from the stone, Arthur's stars at night", day: "#f2b54f", night: "#0d1424" },
];

export const PACK_KEY = "lifehub-theme-pack";

function Aurora({ night }: { night: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const handle = useRef<AuroraHandle | null>(null);
  useEffect(() => {
    if (!ref.current) return;
    handle.current = mountAurora(ref.current, night);
    return () => {
      handle.current?.destroy();
      handle.current = null;
    };
    // mount once; mode changes go through setNight below
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    handle.current?.setNight(night);
  }, [night]);
  return <div ref={ref} className="tp-sky tp-aurora" aria-hidden="true" />;
}

/* ── Art Deco 1927 ── */

/** The Deco fonts (display + spaced capitals) load only once the pack is first used. */
const DECO_FONTS =
  "https://fonts.googleapis.com/css2?family=Bodoni+Moda:ital,opsz,wght@0,6..96,400..700;1,6..96,400..600&family=Josefin+Sans:wght@400;600;700&display=swap";
function useDecoFonts() {
  useEffect(() => {
    if (document.querySelector("link[data-deco-fonts]")) return;
    const l = document.createElement("link");
    l.rel = "stylesheet";
    l.href = DECO_FONTS;
    l.dataset.decoFonts = "1";
    document.head.appendChild(l);
  }, []);
}

function Deco({ night }: { night: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const handle = useRef<DecoHandle | null>(null);
  useDecoFonts();
  useEffect(() => {
    if (!ref.current) return;
    handle.current = mountDeco(ref.current, night);
    return () => {
      handle.current?.destroy();
      handle.current = null;
    };
    // mount once; mode changes go through setNight below
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    handle.current?.setNight(night);
  }, [night]);
  // the gold spark on finishing something lives as long as the pack does
  useEffect(() => {
    const app = ref.current?.closest(".sk-app") as HTMLElement | null;
    return app ? installDecoSpark(app) : undefined;
  }, []);
  return <div ref={ref} className="tp-sky tp-deco" aria-hidden="true" />;
}

/* ── Mission liftoff ── */

/** Jost (close to the Futura used on Apollo) and B612 Mono (made for cockpit displays) load once the pack is used. */
const LIFTOFF_FONTS = "https://fonts.googleapis.com/css2?family=Jost:wght@400;500;600;700&family=B612+Mono:wght@400;700&family=IBM+Plex+Sans:wght@400;500;600&family=IBM+Plex+Mono:wght@400;500&family=Michroma&family=Red+Hat+Text:wght@400;500;600&family=League+Spartan:wght@500;600;700&family=Albert+Sans:wght@400;500;600&family=Space+Mono:wght@400;700&display=swap";

function Liftoff({ night }: { night: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const handle = useRef<LiftoffHandle | null>(null);
  useEffect(() => {
    if (document.querySelector("link[data-liftoff-fonts]")) return;
    const l = document.createElement("link");
    l.rel = "stylesheet";
    l.href = LIFTOFF_FONTS;
    l.dataset.liftoffFonts = "1";
    document.head.appendChild(l);
  }, []);
  useEffect(() => {
    if (!ref.current) return;
    handle.current = mountLiftoff(ref.current, night);
    // the Apollo 11 flight plan drawing behind the task pop-out's header
    document.documentElement.style.setProperty("--ml-fplines", `url("${liftoffUrl("liftoff-flightplan-lines.webp")}")`);
    // the same two NASA photos fill the right side of the Home header
    document.documentElement.style.setProperty("--ml-photo-night", `url("${liftoffUrl("liftoff-night.webp")}")`);
    document.documentElement.style.setProperty("--ml-photo-day", `url("${liftoffUrl("liftoff-day.webp")}")`);
    // the header timeline's two ends and the ship that travels it
    document.documentElement.style.setProperty("--ml-orbit", `url("${liftoffUrl("liftoff-moon.webp")}")`);
    document.documentElement.style.setProperty("--ml-return", `url("${liftoffUrl("liftoff-home.webp")}")`);
    for (const n of ["earth", "moon", "csm"]) document.documentElement.style.setProperty(`--ml-${n}`, `url("${liftoffUrl(`liftoff-fly-${n}.webp`)}")`);
    return () => {
      handle.current?.destroy();
      handle.current = null;
    };
    // mount once; mode changes go through setNight below
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    handle.current?.setNight(night);
  }, [night]);
  // craft cross the whole page too, seen in the gaps and through the clear bays at night
  const traffic = useRef<HTMLDivElement>(null);
  useEffect(() => (traffic.current ? mountTraffic(traffic.current, night, "page") : undefined), [night]);
  // every finish fires a stage, for as long as the pack is on
  useEffect(() => {
    const app = ref.current?.closest(".sk-app") as HTMLElement | null;
    return app ? installLiftoffSpark(app) : undefined;
  }, []);
  return (
    <>
      <div ref={ref} className="tp-sky tp-liftoff" aria-hidden="true" />
      {/* Home is the launch. Every other page is further along: lunar orbit at night, coming home by day. */}
      <div className="tp-sky ml-chapter" data-mode={night ? "night" : "day"} aria-hidden="true"><i /><b /></div>
      <div ref={traffic} className="tp-sky ml-window is-page" aria-hidden="true" />
    </>
  );
}

/* ── The Magician (Randy 2026-12-30) ── */

const MAGICIAN_FONTS = "https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,500;0,600;1,500;1,600&family=Marcellus&display=swap";

function Magician({ night }: { night: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const handle = useRef<MagicianHandle | null>(null);
  useEffect(() => {
    if (document.querySelector("link[data-magician-fonts]")) return;
    const l = document.createElement("link");
    l.rel = "stylesheet";
    l.href = MAGICIAN_FONTS;
    l.dataset.magicianFonts = "1";
    document.head.appendChild(l);
  }, []);
  useEffect(() => {
    if (!ref.current) return;
    handle.current = mountMagician(ref.current, night);
    return () => {
      handle.current?.destroy();
      handle.current = null;
    };
    // mount once; mode changes go through setNight below
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    handle.current?.setNight(night);
  }, [night]);
  // the gold ∞ on finishing something lives as long as the pack does
  useEffect(() => {
    const app = ref.current?.closest(".sk-app") as HTMLElement | null;
    return app ? installMagicianSpark(app) : undefined;
  }, []);
  return <div ref={ref} className="tp-sky tp-mage" aria-hidden="true" />;
}

/* ── The Sword in the Stone ── */

const CAMELOT_FONTS = "https://fonts.googleapis.com/css2?family=Sora:wght@400;500;600;700&family=Manrope:wght@400;500;600;700;800&display=swap";

function Camelot({ night }: { night: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const handle = useRef<CamelotHandle | null>(null);
  useEffect(() => {
    if (document.querySelector("link[data-camelot-fonts]")) return;
    const l = document.createElement("link");
    l.rel = "stylesheet";
    l.href = CAMELOT_FONTS;
    l.dataset.camelotFonts = "1";
    document.head.appendChild(l);
  }, []);
  useEffect(() => {
    if (!ref.current) return;
    handle.current = mountCamelot(ref.current, night);
    return () => {
      handle.current?.destroy();
      handle.current = null;
    };
    // mount once; mode changes go through setNight below
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    handle.current?.setNight(night);
  }, [night]);
  useEffect(() => {
    const app = ref.current?.closest(".sk-app") as HTMLElement | null;
    return app ? installCamelotSpark(app) : undefined;
  }, []);
  return <div ref={ref} className="tp-sky tp-camelot" aria-hidden="true" />;
}

/* ── Pop Art Comic ── */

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

/** Starburst polygon points around (cx, cy). */
function burst(cx: number, cy: number, r1: number, r2: number, n: number, seed: number) {
  const r = rng(seed);
  const pts: string[] = [];
  for (let i = 0; i < n * 2; i++) {
    const a = (i / (n * 2)) * Math.PI * 2;
    const rad = i % 2 ? r2 * (0.85 + r() * 0.3) : r1 * (0.8 + r() * 0.4);
    pts.push(`${(cx + Math.cos(a) * rad).toFixed(1)},${(cy + Math.sin(a) * rad).toFixed(1)}`);
  }
  return pts.join(" ");
}

type Bldg = { x: number; w: number; h: number; fill: string; roof: number; seed: number };

/** The inked skyline: seeded buildings in flat comic colours with window grids. */
function skyline(): Bldg[] {
  const r = rng(12);
  const fills = ["red", "yellow", "blue", "teal", "pink", "purple"];
  const out: Bldg[] = [];
  let x = -20;
  while (x < 1620) {
    const w = 70 + Math.round(r() * 90);
    out.push({ x, w, h: 150 + Math.round(r() * 260), fill: fills[Math.floor(r() * fills.length)], roof: Math.floor(r() * 4), seed: Math.floor(r() * 1e6) });
    x += w - 6 + Math.round(r() * 14);
  }
  return out;
}
const BLDGS = skyline();

function Building({ b }: { b: Bldg }) {
  const r = rng(b.seed);
  const top = 900 - b.h;
  const cols = Math.max(2, Math.floor((b.w - 16) / 18));
  const rows = Math.floor((b.h - 40) / 26);
  const wins: ReactElement[] = [];
  for (let i = 0; i < rows; i++)
    for (let j = 0; j < cols; j++) {
      const lit = r() < 0.55;
      wins.push(
        <rect key={`${i}-${j}`} className={lit ? "cw-lit" : "cw"} x={b.x + 10 + j * ((b.w - 20) / cols) + 2} y={top + 24 + i * 26} width={(b.w - 20) / cols - 6} height={14} />,
      );
    }
  return (
    <g>
      {b.roof === 1 && <rect className="cb-ink" x={b.x + b.w / 2 - 3} y={top - 60} width={6} height={62} />}
      {b.roof === 1 && <circle className="cb-beacon" cx={b.x + b.w / 2} cy={top - 62} r={6} />}
      {b.roof === 2 && (
        <g className="cb-tower">
          <rect x={b.x + 14} y={top - 46} width={34} height={30} rx={4} />
          <path d={`M${b.x + 10} ${top - 46} L${b.x + 31} ${top - 64} L${b.x + 52} ${top - 46} Z`} />
          <path d={`M${b.x + 18} ${top - 16} V${top} M${b.x + 44} ${top - 16} V${top}`} />
        </g>
      )}
      {b.roof === 3 && <path className={`cb cb-${b.fill}`} d={`M${b.x + 8} ${top} L${b.x + b.w / 2} ${top - 40} L${b.x + b.w - 8} ${top} Z`} />}
      <rect className={`cb cb-${b.fill}`} x={b.x} y={top} width={b.w} height={b.h + 10} />
      <rect className="cb-shade" x={b.x + b.w * 0.62} y={top} width={b.w * 0.38} height={b.h} />
      {wins}
    </g>
  );
}

const BURSTS = [
  { x: 32, y: 13, word: "POW!", fill: "#ffe600", core: "#ff2a2a", rot: -12, seed: 3, delay: 0 },
  { x: 90, y: 34, word: "ZAP!", fill: "#2ee6ff", core: "#ffe600", rot: 10, seed: 8, delay: -4.5 },
  { x: 66, y: 46, word: "BAM!", fill: "#ff4fd1", core: "#ffe600", rot: -6, seed: 14, delay: -9 },
  { x: 46, y: 30, word: "WHAM!", fill: "#7dff4f", core: "#ff7a00", rot: 8, seed: 21, delay: -13.5 },
];

function Hero() {
  // a generic caped flyer: no real character, just the archetype
  return (
    <svg className="cm-hero" viewBox="0 0 260 120" aria-hidden="true">
      <g className="cm-speed">
        <path d="M2 46 H70 M18 60 H84 M6 74 H64 M26 88 H78" />
      </g>
      <path className="cm-cape" d="M120 44 C96 40 70 46 52 58 C70 60 74 70 60 84 C82 82 96 74 112 64 Z" />
      <path className="cm-suit" d="M112 44 C136 36 168 38 196 46 L200 58 C172 64 140 66 114 62 Z" />
      <path className="cm-belt" d="M138 42 L142 64" />
      <path className="cm-suit" d="M112 58 C96 62 86 66 74 66 L72 74 C90 76 104 72 118 64 Z" />
      <path className="cm-suit" d="M196 46 C210 42 222 40 236 40 L238 48 C224 50 212 54 200 58 Z" />
      <circle className="cm-fist" cx={242} cy={44} r={8} />
      <circle className="cm-head" cx={182} cy={30} r={13} />
      <path className="cm-mask" d="M172 27 H194 V33 H172 Z" />
      <path className="cm-hair" d="M170 26 C170 14 190 12 196 22 C188 20 180 22 170 26 Z" />
      <path className="cm-emblem" d="M150 46 L156 40 L162 46 L156 54 Z" />
    </svg>
  );
}

function Comic() {
  const rs = rng(31);
  const stars = Array.from({ length: 26 }, () => ({ x: rs() * 100, y: rs() * 50, s: 8 + rs() * 14, d: -rs() * 4 }));
  return (
    <div className="tp-sky tp-comic" aria-hidden="true">
      <div className="cm-rays" />
      <div className="cm-dots" />
      <div className="cm-sun" />
      <div className="cm-moon" />
      <div className="cm-stars">
        {stars.map((s, i) => (
          <svg key={i} viewBox="0 0 20 20" style={{ left: `${s.x}%`, top: `${s.y}%`, width: s.s, animationDelay: `${s.d.toFixed(1)}s` }}>
            <path d="M10 0 L12.5 7.5 L20 10 L12.5 12.5 L10 20 L7.5 12.5 L0 10 L7.5 7.5 Z" />
          </svg>
        ))}
      </div>
      <div className="cm-clouds">
        {[0, 1, 2].map((i) => (
          <svg key={i} className={`cm-cloud c${i}`} viewBox="0 0 220 90">
            <path d="M30 76 C6 76 4 50 26 46 C22 24 52 14 66 30 C74 8 112 4 122 28 C138 12 170 18 168 40 C196 38 210 70 184 76 Z" />
          </svg>
        ))}
      </div>
      <div className="cm-beams">
        <i />
        <i />
      </div>
      <div className="cm-flyer">
        <Hero />
      </div>
      {BURSTS.map((b) => (
        <svg
          key={b.word}
          className="cm-burst"
          viewBox="0 0 240 180"
          style={{ left: `${b.x}%`, top: `${b.y}%`, animationDelay: `${b.delay}s`, ["--rot" as string]: `${b.rot}deg` }}
        >
          <polygon className="cm-burst-out" points={burst(120, 90, 64, 112, 14, b.seed)} style={{ fill: b.fill }} />
          <polygon className="cm-burst-in" points={burst(120, 90, 40, 70, 11, b.seed + 1)} style={{ fill: b.core }} />
          <text x="120" y="104" textAnchor="middle">
            {b.word}
          </text>
        </svg>
      ))}
      <svg className="cm-city" viewBox="0 0 1600 900" preserveAspectRatio="xMidYMax slice">
        <defs>
          <pattern id="cm-ht" width="9" height="9" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <circle cx="4.5" cy="4.5" r="2.4" />
          </pattern>
        </defs>
        {BLDGS.map((b, i) => (
          <Building key={i} b={b} />
        ))}
        <rect className="cb-street" x="-10" y="884" width="1620" height="30" />
      </svg>
    </div>
  );
}

export function ThemeSky({ pack, night }: { pack: ThemePackId; night: boolean }) {
  if (pack === "aurora") return <Aurora night={night} />;
  if (pack === "comic") return <Comic />;
  if (pack === "deco") return <Deco night={night} />;
  if (pack === "liftoff") return <Liftoff night={night} />;
  if (pack === "magician") return <Magician night={night} />;
  if (pack === "camelot") return <Camelot night={night} />;
  return null;
}
