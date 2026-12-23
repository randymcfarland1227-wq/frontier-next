"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Icon } from "./Icon";
import { startBedtimeMusic, type BedtimeMusic } from "./bedtimeMusic";
import "./bedtime.css";

/**
 * Bedtime (Randy, Dec 17): the calm night-time cousin of Motivate. It lives in the Night-before
 * heads-up in Daily Rhythm (11 PM to 6 AM). One click opens a full-page storybook night: a sleepy
 * moon, twinkling stars and drifting fireflies, a little cottage on the hills, an open book that
 * turns its own pages, slow "dream on" affirmations, a breathing tuck-in, and a made-in-the-browser
 * lullaby that fades itself out after a while. All words and music are original.
 */

const AFFIRMATIONS = [
  "Dream on, Randy.",
  "You did enough today.",
  "Rest is part of the plan.",
  "Tomorrow can wait till tomorrow.",
  "Even stars need the dark to shine.",
  "Your dreams are taking notes.",
  "Safe, loved, and allowed to rest.",
  "The moon has the night shift. Clock out.",
  "Close the tabs. The ones in your head too.",
  "Sleep is your secret weapon.",
  "Soft night. Big dreams.",
  "You were enough before you did a thing.",
  "Goodnight, gorgeous.",
  "Let the day be done.",
];

/* Gentle tuck-ins under the big line, with a little wink. */
const TUCK_INS = [
  "Unclench your jaw. Sleepy face, pretty face.",
  "Phone down soon. The group chat will survive.",
  "Let your shoulders sink into the pillow.",
  "Wiggle your toes, then let them rest.",
  "One slow breath. The day is done.",
  "Dim the lights. Headliners need beauty sleep.",
  "A sip of water, then lights out.",
  "Put tomorrow's worries on the nightstand. They'll keep.",
  "Soften your forehead. No one's grading your dreams.",
  "Breathe in for 4, out for 6. Slower than that, even.",
  "Blanket burrito status: recommended.",
  "Let your hands go heavy.",
];

type Page = { art: string; text: string };
type Story = { title: string; pages: Page[] };

/* Little original storybook tales, a sentence or two a page. Randy is the hero of each one. */
const STORIES: Story[] = [
  {
    title: "The Moon Who Kept the Lists",
    pages: [
      { art: "🌙", text: "Every night, when the last light clicked off, the Moon floated down to Randy's window with a silver basket." },
      { art: "📝", text: "\u201cI'll take those,\u201d she whispered, and one by one his to-do lists folded into paper boats and sailed up into her basket." },
      { art: "⛵", text: "\u201cWill you lose them?\u201d Randy asked. The Moon laughed like a wind chime. \u201cI've kept every list since the dinosaurs. Not one is missing.\u201d" },
      { art: "✨", text: "She tucked the basket behind a cloud, where lists sleep too, and pulled a blanket of quiet over the whole town." },
      { art: "😴", text: "\u201cIn the morning I'll hand them back,\u201d she said. \u201cTonight, they're mine. You only have to dream.\u201d" },
    ],
  },
  {
    title: "The Little Cloud Who Hummed",
    pages: [
      { art: "☁️", text: "High above the hills lived a little cloud who could not stop humming. Do, re, mi, all night long." },
      { art: "🎶", text: "The other clouds said, \u201cShh.\u201d But the little cloud hummed a tune so soft that the stars leaned in to listen." },
      { art: "🎹", text: "Far below, Randy heard it through his window, and his fingers tapped out the chords on his blanket without even trying." },
      { art: "💫", text: "\u201cThat's a good one,\u201d said the little cloud. \u201cSave it for tomorrow. Songs grow best overnight.\u201d" },
      { art: "🌧️", text: "And the little cloud rained a few sleepy notes on the roof, pitter, patter, until everyone was fast asleep." },
    ],
  },
  {
    title: "The Star Who Took a Night Off",
    pages: [
      { art: "⭐", text: "There once was a star who had shone every single night for a thousand years, and she was very, very tired." },
      { art: "🥺", text: "\u201cIf I stop shining, will the sky be cross with me?\u201d she asked. The sky only smiled and made her a cup of moonlight tea." },
      { art: "🫖", text: "So the star dimmed to a soft glow, wrapped herself in a cloud, and put her feet up on a comet." },
      { art: "🌌", text: "And guess what? The sky was still beautiful. The night still came. Everybody still loved her, glowing or not." },
      { art: "💜", text: "Randy, you are allowed a night off too. Shine tomorrow. Tonight, just glow." },
    ],
  },
  {
    title: "The Mountain Goat and the Bed of Stars",
    pages: [
      { art: "🐐", text: "A brave little mountain goat climbed all day long, hoof over hoof, higher than any goat had ever been." },
      { art: "🏔️", text: "At the very top, where the snow sparkled, he found something better than a view: a bed made entirely of stars." },
      { art: "🛏️", text: "\u201cIs this for me?\u201d he asked. \u201cOf course,\u201d said the wind. \u201cEvery climber needs a place to rest before the next peak.\u201d" },
      { art: "🌠", text: "So the goat curled up, the stars tucked in around him, and he snored the tiniest, proudest snore." },
      { art: "♑", text: "The mountain will still be there in the morning, Randy. So will your strength. Climb again after a good night's sleep." },
    ],
  },
  {
    title: "The Cottage at the Edge of the Hills",
    pages: [
      { art: "🏡", text: "At the edge of the hills sat a cottage with one warm window, and in that window, a pup curled up like a cinnamon roll." },
      { art: "🐶", text: "The pup kept one ear up, just in case. \u201cIs everyone home? Is everything okay?\u201d" },
      { art: "🕯️", text: "\u201cEveryone is home,\u201d said the candle. \u201cEverything is okay. The doors are shut and the night is gentle.\u201d" },
      { art: "🦉", text: "An owl on the chimney hooted the all-clear, and the pup's ear finally, finally flopped down." },
      { art: "💤", text: "You can put your ear down too, Randy. You're home. Everything is okay for tonight." },
    ],
  },
  {
    title: "The Lighthouse of Songs",
    pages: [
      { art: "🗼", text: "On a quiet shore stood a lighthouse, but instead of light, it sent out songs across the sleepy sea." },
      { art: "🌊", text: "Every boat that heard a song found its way home, rocking gently on the waves like a cradle." },
      { art: "🎤", text: "The lighthouse keeper was Randy, of course. His voice carried farther than any lamp ever could." },
      { art: "⚓", text: "When the last boat was safe in the harbor, the sea hummed the melody back to him, softer and softer." },
      { art: "🌙", text: "\u201cRest your voice,\u201d said the sea. \u201cThe boats are home. Tomorrow, sing again.\u201d" },
    ],
  },
];

const PAGE_MS = 11000;
const LINE_MS = 7000;
const TUCK_MS = 12000;

const shuffle = <T,>(list: T[]) => {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
};

const reducedMotion = () =>
  typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

let lastStory = -1;
type Night = { story: Story; lines: string[]; tucks: string[]; id: number };
const newNight = (id: number): Night => {
  const pickable = STORIES.map((_, i) => i).filter(i => i !== lastStory);
  const s = pickable[Math.floor(Math.random() * pickable.length)];
  lastStory = s;
  // "Dream on, Randy." always opens; the rest follow in a fresh order.
  return { story: STORIES[s], lines: [AFFIRMATIONS[0], ...shuffle(AFFIRMATIONS.slice(1))], tucks: shuffle(TUCK_INS), id };
};

/* ---------------- Night sky: twinkling stars, fireflies, slow shooting stars ---------------- */

type Star = { x: number; y: number; r: number; tw: number; ph: number };
type Fly = { x: number; y: number; vx: number; vy: number; r: number; ph: number; hue: number };
type Shoot = { x: number; y: number; vx: number; vy: number; life: number };

function runSky(el: HTMLCanvasElement): () => void {
  const ctx = el.getContext("2d");
  if (!ctx) return () => {};
  let w = 0, h = 0, raf = 0, t = 0;
  let stars: Star[] = [];
  const flies: Fly[] = [];
  const shoots: Shoot[] = [];
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const size = () => {
    w = window.innerWidth; h = window.innerHeight;
    el.width = w * dpr; el.height = h * dpr;
    el.style.width = `${w}px`; el.style.height = `${h}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const count = Math.round((w * h) / 4200);
    stars = Array.from({ length: count }, () => ({
      x: Math.random() * w, y: Math.random() * h * 0.78, r: Math.random() < 0.08 ? 1.6 + Math.random() : 0.4 + Math.random() * 0.9,
      tw: 0.6 + Math.random() * 1.6, ph: Math.random() * Math.PI * 2,
    }));
  };
  size();
  window.addEventListener("resize", size);
  for (let i = 0; i < 34; i++) {
    flies.push({ x: Math.random() * w, y: h * (0.45 + Math.random() * 0.55), vx: (Math.random() - .5) * .3, vy: -.08 - Math.random() * .2,
      r: 1.4 + Math.random() * 2.2, ph: Math.random() * 6, hue: 40 + Math.random() * 30 });
  }
  const tick = () => {
    t += 1 / 60;
    ctx.clearRect(0, 0, w, h);
    for (const s of stars) {
      const a = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(t * s.tw + s.ph));
      ctx.globalAlpha = a;
      ctx.fillStyle = "#fffbea";
      ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2); ctx.fill();
      if (s.r > 1.5) {
        // A soft four-point sparkle on the brightest ones.
        ctx.globalAlpha = a * 0.5;
        ctx.fillRect(s.x - s.r * 3, s.y - 0.4, s.r * 6, 0.8);
        ctx.fillRect(s.x - 0.4, s.y - s.r * 3, 0.8, s.r * 6);
      }
    }
    for (const f of flies) {
      f.ph += 0.02;
      f.x += f.vx + Math.sin(f.ph) * 0.35; f.y += f.vy + Math.cos(f.ph * 0.7) * 0.15;
      if (f.y < h * 0.3 || f.x < -20 || f.x > w + 20) { f.x = Math.random() * w; f.y = h + 10; }
      const glow = 0.4 + 0.6 * (0.5 + 0.5 * Math.sin(f.ph * 2.3));
      const g = ctx.createRadialGradient(f.x, f.y, 0, f.x, f.y, f.r * 6);
      g.addColorStop(0, `hsla(${f.hue}, 100%, 75%, ${0.9 * glow})`);
      g.addColorStop(1, `hsla(${f.hue}, 100%, 60%, 0)`);
      ctx.globalAlpha = 1;
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(f.x, f.y, f.r * 6, 0, Math.PI * 2); ctx.fill();
    }
    // A slow shooting star every so often.
    if (Math.random() < 0.004 && shoots.length < 2) {
      shoots.push({ x: Math.random() * w * 0.7, y: Math.random() * h * 0.3, vx: 5 + Math.random() * 3, vy: 2 + Math.random() * 1.5, life: 0 });
    }
    for (let i = shoots.length - 1; i >= 0; i--) {
      const s = shoots[i];
      s.life++; s.x += s.vx; s.y += s.vy;
      const fade = Math.max(0, 1 - s.life / 70);
      const g = ctx.createLinearGradient(s.x, s.y, s.x - s.vx * 18, s.y - s.vy * 18);
      g.addColorStop(0, `rgba(255,250,230,${fade})`); g.addColorStop(1, "rgba(255,250,230,0)");
      ctx.globalAlpha = 1; ctx.strokeStyle = g; ctx.lineWidth = 2; ctx.lineCap = "round";
      ctx.beginPath(); ctx.moveTo(s.x, s.y); ctx.lineTo(s.x - s.vx * 18, s.y - s.vy * 18); ctx.stroke();
      if (fade <= 0) shoots.splice(i, 1);
    }
    ctx.globalAlpha = 1;
    raf = requestAnimationFrame(tick);
  };
  raf = requestAnimationFrame(tick);
  return () => { cancelAnimationFrame(raf); window.removeEventListener("resize", size); ctx.clearRect(0, 0, w, h); };
}

/* ---------------- Illustrated scenery (SVG) ---------------- */

function SleepyMoon() {
  return (
    <svg className="bt-moon" viewBox="0 0 200 200" aria-hidden="true">
      <defs>
        <radialGradient id="bt-moon-fill" cx="40%" cy="38%" r="65%">
          <stop offset="0" stopColor="#fffbe8" />
          <stop offset=".7" stopColor="#ffe9a8" />
          <stop offset="1" stopColor="#f4cf75" />
        </radialGradient>
      </defs>
      <circle cx="100" cy="100" r="78" fill="url(#bt-moon-fill)" />
      <circle cx="62" cy="70" r="10" fill="#f0d28a" opacity=".55" />
      <circle cx="138" cy="128" r="14" fill="#f0d28a" opacity=".5" />
      <circle cx="122" cy="62" r="6" fill="#f0d28a" opacity=".5" />
      {/* Closed sleepy eyes, rosy cheeks and a little smile. */}
      <path d="M68 102q12 10 24 0" stroke="#7a5a2a" strokeWidth="4" fill="none" strokeLinecap="round" />
      <path d="M110 102q12 10 24 0" stroke="#7a5a2a" strokeWidth="4" fill="none" strokeLinecap="round" />
      <ellipse cx="72" cy="122" rx="11" ry="6" fill="#ff9fb0" opacity=".55" />
      <ellipse cx="132" cy="122" rx="11" ry="6" fill="#ff9fb0" opacity=".55" />
      <path d="M92 128q9 7 18 0" stroke="#7a5a2a" strokeWidth="3.5" fill="none" strokeLinecap="round" />
      {/* A nightcap, because of course. */}
      <path d="M40 66 Q70 4 150 26 Q120 34 112 52 Q80 40 40 66Z" fill="#6c4fd6" />
      <path d="M40 66 Q80 40 112 52" stroke="#efe7ff" strokeWidth="9" fill="none" strokeLinecap="round" />
      <circle cx="154" cy="26" r="10" fill="#efe7ff" />
    </svg>
  );
}

function Hills() {
  return (
    <svg className="bt-hills" viewBox="0 0 1200 320" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
      <path className="bt-hill-far" d="M0 320V170q150-70 300-20t300-30q160-60 320 10t280-10v200z" />
      <path className="bt-hill-mid" d="M0 320V220q180-60 360 0t340-20q170-50 320 20t180-10v110z" />
      {/* Cottage with a warm window and a curled-up pup. */}
      <g className="bt-cottage" transform="translate(820 150)">
        <rect x="0" y="40" width="120" height="80" rx="6" fill="#2b2253" />
        <path d="M-12 44 L60 -6 L132 44Z" fill="#3d2f74" />
        <rect x="84" y="-2" width="16" height="30" fill="#2b2253" />
        <rect className="bt-window" x="20" y="60" width="34" height="30" rx="4" />
        <path d="M37 60v30M20 75h34" stroke="#2b2253" strokeWidth="3" />
        <rect x="72" y="72" width="28" height="48" rx="4" fill="#1f1840" />
        <ellipse className="bt-pup" cx="37" cy="86" rx="9" ry="4" />
        <g className="bt-smoke">
          <circle cx="92" cy="-12" r="6" /><circle cx="98" cy="-26" r="8" /><circle cx="92" cy="-44" r="10" />
        </g>
      </g>
      {/* A round tree beside it. */}
      <g transform="translate(1000 170)">
        <rect x="-5" y="40" width="10" height="40" fill="#1f1840" />
        <circle cx="0" cy="28" r="34" fill="#251d4c" />
        <circle cx="-16" cy="14" r="20" fill="#2c2358" />
      </g>
      <path className="bt-hill-near" d="M0 320V262q200-40 420 0t420-10q190-30 360 10v58z" />
    </svg>
  );
}

function Clouds() {
  const puff = "M20 40a18 18 0 0 1 20-22 26 26 0 0 1 48-6 20 20 0 0 1 32 16 16 16 0 0 1-4 32H24a16 16 0 0 1-4-20z";
  return (
    <div className="bt-clouds" aria-hidden="true">
      {[0, 1, 2].map(i => (
        <svg key={i} className={`bt-cloud bt-cloud-${i}`} viewBox="0 0 140 80"><path d={puff} /></svg>
      ))}
    </div>
  );
}

/* ---------------- The overlay ---------------- */

function BedtimeOverlay({ night, close, again, muted, toggleMute, song }: {
  night: Night; close: () => void; again: () => void; muted: boolean; toggleMute: () => void; song: string;
}) {
  const canvas = useRef<HTMLCanvasElement | null>(null);
  const closeBtn = useRef<HTMLButtonElement | null>(null);
  const [page, setPage] = useState(0);
  const [flip, setFlip] = useState<"next" | "prev">("next");
  const [line, setLine] = useState(0);
  const [tuck, setTuck] = useState(0);
  const total = night.story.pages.length + 1; // + "The End"
  const still = reducedMotion();

  useEffect(() => {
    if (!canvas.current || still) return;
    return runSky(canvas.current);
  }, [still]);
  // Pages turn on their own, slowly, and stop at The End.
  useEffect(() => {
    if (page >= total - 1) return;
    const t = window.setTimeout(() => { setFlip("next"); setPage(p => Math.min(p + 1, total - 1)); }, PAGE_MS);
    return () => window.clearTimeout(t);
  }, [page, total]);
  useEffect(() => {
    const a = window.setInterval(() => setLine(i => i + 1), LINE_MS);
    const b = window.setInterval(() => setTuck(i => i + 1), TUCK_MS);
    return () => { window.clearInterval(a); window.clearInterval(b); };
  }, []);
  const go = useCallback((d: 1 | -1) => { setFlip(d > 0 ? "next" : "prev"); setPage(p => Math.max(0, Math.min(total - 1, p + d))); }, [total]);
  useEffect(() => {
    closeBtn.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") { e.preventDefault(); close(); }
      else if (e.key === "ArrowRight") go(1);
      else if (e.key === "ArrowLeft") go(-1);
    };
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { window.removeEventListener("keydown", onKey); document.body.style.overflow = prev; };
  }, [close, go]);

  const end = page === total - 1;
  const p = night.story.pages[page];
  const text = night.lines[line % night.lines.length];
  return (
    <div
      className="bt-root"
      role="dialog"
      aria-modal="true"
      aria-label="Bedtime"
      onClick={e => { if (!(e.target as HTMLElement).closest("button, .bt-book")) close(); }}
    >
      <div className="bt-sky" aria-hidden="true" />
      <canvas ref={canvas} className="bt-canvas" aria-hidden="true" />
      <SleepyMoon />
      <Clouds />
      <Hills />
      <div className="bt-z" aria-hidden="true"><span>z</span><span>z</span><span>z</span></div>

      <div className="bt-bar">
        <button type="button" className="bt-ctl" onClick={toggleMute} aria-pressed={!muted} title={muted ? "Turn the lullaby on" : "Mute the lullaby"}>
          {muted ? "🔇 Lullaby off" : `🎵 ${song || "Lullaby"}`}
        </button>
        <button type="button" className="bt-ctl bt-again" onClick={again} title="A new story and a new lullaby">
          <Icon name="moon" size={15} /> Another story
        </button>
        <button type="button" ref={closeBtn} className="bt-ctl bt-x" onClick={close} aria-label="Close Bedtime" title="Close (Esc)">✕</button>
      </div>

      <div className="bt-stage">
        <p className="bt-kicker">Goodnight, Randy ✦ a little bedtime story</p>
        <h2 key={`${night.id}-${line}`} className="bt-line" aria-live="polite">{text}</h2>
      </div>

      <div className="bt-book" aria-label={`${night.story.title}, page ${page + 1} of ${total}`}>
        <div className="bt-spine" aria-hidden="true" />
        <div key={`${night.id}-${page}`} className={`bt-spread is-${flip}`}>
          <div className="bt-pg bt-pg-l">
            <span className="bt-pg-art" aria-hidden="true">{end ? "🌙" : p.art}</span>
            <span className="bt-pg-title">{night.story.title}</span>
          </div>
          <div className="bt-pg bt-pg-r">
            {end ? (
              <div className="bt-end">
                <p className="bt-end-big">The End</p>
                <p className="bt-end-sub">Dream on, Randy. See you in the morning.</p>
                <button type="button" className="bt-read" onClick={again}>Read another</button>
              </div>
            ) : (
              <p className="bt-text">{p.text}</p>
            )}
            <span className="bt-num" aria-hidden="true">{page + 1}</span>
          </div>
        </div>
        <div className="bt-nav">
          <button type="button" className="bt-turn" onClick={() => go(-1)} disabled={page === 0} aria-label="Previous page">‹</button>
          <span className="bt-dots" aria-hidden="true">
            {Array.from({ length: total }, (_, i) => <i key={i} className={i === page ? "is-on" : undefined} />)}
          </span>
          <button type="button" className="bt-turn" onClick={() => go(1)} disabled={end} aria-label="Next page">›</button>
        </div>
      </div>

      <p key={`t-${tuck}`} className="bt-tuck">
        <span className="bt-breath" aria-hidden="true" />
        <span className="bt-tuck-tag">Tuck-in</span>
        {night.tucks[tuck % night.tucks.length]}
      </p>
    </div>
  );
}

/** The Bedtime button: opens the storybook night and plays the lullaby while it's open. */
export function BedtimeButton({ className = "" }: { className?: string }) {
  const [night, setNight] = useState<Night | null>(null);
  const [muted, setMuted] = useState(false);
  const [song, setSong] = useState("");
  const music = useRef<BedtimeMusic | null>(null);
  const opener = useRef<HTMLButtonElement | null>(null);

  const play = useCallback((m: boolean) => {
    music.current?.stop();
    music.current = startBedtimeMusic(m);
    setSong(music.current?.style ?? "");
  }, []);
  const open = () => { setNight(newNight(Date.now())); play(muted); };
  const close = useCallback(() => {
    music.current?.stop();
    music.current = null;
    setNight(null);
    opener.current?.focus();
  }, []);
  const toggleMute = () => {
    setMuted(m => {
      music.current?.setMuted(!m);
      return !m;
    });
  };
  useEffect(() => () => music.current?.stop(), []);

  return (
    <>
      <button ref={opener} type="button" className={`bt-btn ${className}`.trim()} onClick={open} title="Bedtime: a little storybook goodnight">
        <Icon name="moon" size={16} />
        Bedtime
      </button>
      {night && typeof document !== "undefined"
        ? createPortal(<BedtimeOverlay key={night.id} night={night} close={close} again={open} muted={muted} toggleMute={toggleMute} song={song} />, document.body)
        : null}
    </>
  );
}
