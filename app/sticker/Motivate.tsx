"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Icon } from "./Icon";
import { startMotivateMusic, type MotivateMusic } from "./motivateMusic";
import "./motivate.css";

/**
 * Motivate: Home's hype button (it took Today's List's spot). One click fills the whole page with
 * confetti, sweeping sparkles, rotating affirmations, funny pep-talk cards and a little made-in-the-
 * browser disco loop. Every click shuffles a fresh mix. Click anywhere, the X, or press Esc to close.
 * All words here are original; the music is synthesized (motivateMusic.ts), so nothing is borrowed.
 */

const AFFIRMATIONS = [
  "You got this, Randy.",
  "You are a bad bitch. Act accordingly.",
  "Randy, you are the moment.",
  "Main character energy. Always.",
  "Your to-do list fears you.",
  "Serve. Slay. Repeat.",
  "Nobody does it like you do.",
  "You've survived every hard day so far. Undefeated.",
  "Your future self is already proud of you.",
  "Hot, capable, and on a roll.",
  "You're not behind. You're building.",
  "One small step today still counts.",
  "Capricorn grind. Superstar shine.",
  "Fierce. Focused. Fabulous.",
  "Breathe. You've handled harder than this.",
  "Today's vibe: unstoppable.",
  "You're not the opening act. You're the headliner.",
  "Glow up in progress. Do not disturb.",
  "Bad bitch battery: fully charged.",
  "That next track? It's gonna slap.",
  "The universe RSVP'd yes to you.",
  "Rest is productive too, babe.",
  "Look at you, doing the thing.",
  "Iconic behavior detected.",
  "You were built for this, Randy.",
];

type Meme = { art: string; top: string; bottom: string; quote?: boolean };
const MEMES: Meme[] = [
  { art: "🧠✨", top: "My brain at 2 AM: what if we redesigned everything", bottom: "Me: honestly? Visionary." },
  { art: "📋🔥", top: "The to-do list: 47 items", bottom: "Me, finishing one: legendary behavior." },
  { art: "💅", top: "Nobody:", bottom: "Me: thriving out of pure spite and good lighting." },
  { art: "🎧🎹", top: "Ableton: this project has 64 tracks", bottom: "Me: and every single one is a hit." },
  { art: "🐶💖", top: "My dog when I walk in the door", bottom: "That's the energy I deserve all day." },
  { art: "🏆", top: "Achievement unlocked: got up and tried", bottom: "+500 XP. The crowd goes wild." },
  { art: "😴➡️😎", top: "Me: I'll rest for five minutes", bottom: "Also me: deserved it, actually." },
  { art: "🌈", top: "Being gay and talented", bottom: "Multitasking at an elite level." },
  { art: "🎤🚿", top: "Shower concert: sold out", bottom: "Audience: one very supportive mirror." },
  { art: "☕", top: "Coffee: I'm the reason you function", bottom: "Me: it's a group project, babe." },
  { art: "🕺", top: "When one thing goes right", bottom: "*full victory lap around the apartment*" },
  { art: "🔋", top: "Social battery: 4%", bottom: "Slay battery: somehow 100%." },
  { art: "🗓️", top: "Calendar: you're so busy", bottom: "Me: it's called being in demand." },
  { art: "🧵", top: "The thread tangled", bottom: "Me: it's couture now." },
  { art: "🎬", top: "Plot twist:", bottom: "You were the main character the whole time." },
  { art: "🦋", top: "Me last year vs. me now", bottom: "Same person. Way more sparkle." },
  { art: "📈", top: "Haters: he won't keep going", bottom: "Me: *keeps going, but cuter*" },
  { art: "👑", top: "Small win today?", bottom: "Crown stays on. Those are the rules." },
  { art: "🧍‍♂️", top: "Me standing up after sitting for 4 hours", bottom: "*every joint plays a different note*" },
  { art: "📬", top: "Me: I'll answer that email right now", bottom: "Also me, 3 days later: right now." },
  { art: "🛌", top: "Bed: stay", bottom: "Goals: go. Me: negotiating like a diplomat." },
  { art: "🪞", top: "Mirror check before leaving", bottom: "Yeah. We're dangerous today." },
  { art: "🍝", top: "Me after eating one vegetable", bottom: "So this is what wellness feels like." },
  { art: "🧹", top: "Cleaned one corner of the room", bottom: "Home makeover reveal energy." },
  { art: "🎚️", top: "Ableton crashed", bottom: "Me: the universe heard the drop and got scared." },
  { art: "🚗", top: "Singing alone in the car", bottom: "Sold-out arena. Every. Single. Time." },
  { art: "🐢", top: "Progress is slow", bottom: "So is a turtle, and that thing lives 100 years." },
  { art: "📱", top: "Screen time report: up 40%", bottom: "Research. I was doing research." },
  { art: "🌧️", top: "Bad day?", bottom: "It's just the dramatic montage before the comeback." },
  { art: "🧃", top: "Me drinking water", bottom: "Healing my ancestors one sip at a time." },
  { art: "🤌", top: "Did the thing badly", bottom: "Still did the thing. That's the trick." },
  { art: "😌", top: "Took a nap", bottom: "Respectfully, I was charging my powers." },
  { art: "🗂️", top: "Made a to-do list for my to-do list", bottom: "Organized? Iconic? Both." },
  { art: "💸", top: "Brain: what if everything goes wrong", bottom: "Me: what if it goes deliciously right." },
  { art: "🎯", top: "Me trying one new thing", bottom: "Look at me, being a whole growth arc." },
  { art: "🛁", top: "Bath, candle, playlist", bottom: "Do not contact me. I am a spa now." },
  { art: "🧑‍🍳", top: "Cooked a real meal", bottom: "Michelin, call me." },
  { art: "🔥", top: "Monday tried me", bottom: "Monday lost." },
  // Funny inspirational bits, quote style.
  { art: "📜", top: "\u201cBe the main character, but hydrate.\u201d", bottom: "\u2014 Ancient proverb, probably", quote: true },
  { art: "🦁", top: "\u201cA lion does not lose sleep over the opinions of sheep. It just naps. A lot.\u201d", bottom: "\u2014 Nature documentary energy", quote: true },
  { art: "🌻", top: "\u201cBloom where you\u2019re planted. Then repot if the vibes are off.\u201d", bottom: "\u2014 Your inner gardener", quote: true },
  { art: "🏔️", top: "\u201cThe mountain is big. You are bigger. Also you have snacks.\u201d", bottom: "\u2014 Hiking wisdom", quote: true },
  { art: "🧘", top: "\u201cInhale confidence. Exhale whatever that was.\u201d", bottom: "\u2014 Yoga teacher, off the record", quote: true },
  { art: "🌙", top: "\u201cEven the moon has phases and nobody calls it inconsistent.\u201d", bottom: "\u2014 Astrology girlies, correctly", quote: true },
  { art: "🐐", top: "\u201cYou can\u2019t pour from an empty cup. Get a bigger cup. Make it a goblet.\u201d", bottom: "\u2014 Self-care, but make it dramatic", quote: true },
  { art: "🪐", top: "\u201cYou are made of stardust and spite, and both are renewable.\u201d", bottom: "\u2014 Science, kinda", quote: true },
  { art: "♑", top: "\u201cCapricorns don\u2019t quit. They just reschedule the victory.\u201d", bottom: "\u2014 The stars, personally", quote: true },
  { art: "🎹", top: "\u201cEvery hit song started as a messy voice memo.\u201d", bottom: "\u2014 Studio truth", quote: true },
];

/* Funny self-regulation check-ins: a little body reset, with jokes. */
const RESETS = [
  "Breathe. Your ass is so phat.",
  "Unclench your jaw, gorgeous.",
  "Drop your shoulders. They're not earrings.",
  "Drink some water. You're basically a fancy houseplant.",
  "Deep breath in\u2026 and out. Hot people breathe.",
  "Roll your neck. Slowly. Sexily.",
  "Relax your forehead. Save the frown for haters.",
  "Unclench your butt. It's doing enough just being that cute.",
  "Stretch. Your spine has been carrying all this talent.",
  "Look away from the screen for 20 seconds. Then come back iconic.",
  "Eat something. Snacks are self-respect.",
  "Breathe in for 4, out for 6. Legends pace themselves.",
  "Put your phone down for a sec. The slay will wait.",
  "Stand up and shake it out. Literally. Shake it.",
  "Soften your shoulders, babe. You're safe right now.",
  "Wiggle your toes. Grounded and gorgeous.",
  "One slow breath. You don't have to fix everything today.",
  "Sit up straight. Crowns slide off when you slouch.",
];

const BANDS = [
  ["YOU GOT THIS", "ICON", "SLAY", "UNSTOPPABLE", "BAD BITCH", "MAIN CHARACTER"],
  ["KEEP GOING", "GLOWING", "LEGEND", "PROUD OF YOU", "SERVE", "RANDY RANDY RANDY"],
];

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

type Mix = { lines: string[]; memes: Meme[]; resets: string[]; hue: number; id: number };
const newMix = (id: number): Mix => {
  const rest = shuffle(AFFIRMATIONS.slice(1));
  // Open on his name half the time, otherwise a random line; the rest follow in a fresh order.
  const lines = Math.random() < 0.5 ? [AFFIRMATIONS[0], ...rest] : [...rest.slice(0, 1), AFFIRMATIONS[0], ...rest.slice(1)];
  return { lines, memes: shuffle(MEMES), resets: shuffle(RESETS), hue: Math.floor(Math.random() * 360), id };
};

/* ---------------- Full-page effects: confetti, emoji, comets ---------------- */

type P = {
  kind: "bit" | "emoji" | "comet";
  x: number; y: number; vx: number; vy: number;
  rot: number; vr: number; size: number; color: string; life: number; max: number; glyph?: string;
};
const GLYPHS = ["✨", "💖", "🔥", "👑", "🌈", "💅", "⭐", "🎉", "💜", "🦋"];

/** Runs the confetti / comet loop on a canvas; returns a stop function. */
function runEffects(el: HTMLCanvasElement, hue: number): () => void {
    const ctx = el.getContext("2d");
    if (!ctx) return () => {};
    let w = 0, h = 0, raf = 0, frame = 0;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const size = () => {
      w = window.innerWidth; h = window.innerHeight;
      el.width = w * dpr; el.height = h * dpr;
      el.style.width = `${w}px`; el.style.height = `${h}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    size();
    window.addEventListener("resize", size);
    const colors = [0, 40, 80, 160, 210, 290].map(d => `hsl(${(hue + d) % 360} 95% 65%)`);
    const pc = (): string => colors[Math.floor(Math.random() * colors.length)];
    const ps: P[] = [];
    // Opening burst from the middle of the screen.
    for (let i = 0; i < 180; i++) {
      const a = Math.random() * Math.PI * 2, s = 4 + Math.random() * 11;
      ps.push({ kind: i % 9 === 0 ? "emoji" : "bit", x: w / 2, y: h * 0.42, vx: Math.cos(a) * s * 1.4, vy: Math.sin(a) * s - 4,
        rot: Math.random() * 6, vr: (Math.random() - .5) * .4, size: 6 + Math.random() * 8, color: pc(), life: 0, max: 220 + Math.random() * 120,
        glyph: GLYPHS[Math.floor(Math.random() * GLYPHS.length)] });
    }
    const tick = () => {
      frame++;
      // Keep it raining across the whole width, plus a comet sweeping across every so often.
      if (ps.length < 320 && frame % 2 === 0) {
        ps.push({ kind: Math.random() < 0.12 ? "emoji" : "bit", x: Math.random() * w, y: -20, vx: (Math.random() - .5) * 1.5, vy: 1.5 + Math.random() * 2.5,
          rot: Math.random() * 6, vr: (Math.random() - .5) * .3, size: 6 + Math.random() * 7, color: pc(), life: 0, max: 600,
          glyph: GLYPHS[Math.floor(Math.random() * GLYPHS.length)] });
      }
      if (frame % 70 === 1) {
        const ltr = Math.random() < 0.5;
        ps.push({ kind: "comet", x: ltr ? -80 : w + 80, y: h * (0.1 + Math.random() * 0.75), vx: (ltr ? 1 : -1) * (14 + Math.random() * 8), vy: (Math.random() - .5) * 2,
          rot: 0, vr: 0, size: 3 + Math.random() * 3, color: pc(), life: 0, max: 200 });
      }
      ctx.clearRect(0, 0, w, h);
      for (let i = ps.length - 1; i >= 0; i--) {
        const p = ps[i];
        p.life++;
        if (p.kind === "comet") {
          p.x += p.vx; p.y += p.vy;
          const g = ctx.createLinearGradient(p.x, p.y, p.x - p.vx * 14, p.y - p.vy * 14);
          g.addColorStop(0, p.color); g.addColorStop(1, "transparent");
          ctx.strokeStyle = g; ctx.lineWidth = p.size; ctx.lineCap = "round";
          ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x - p.vx * 14, p.y - p.vy * 14); ctx.stroke();
          ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(p.x, p.y, p.size * 0.9, 0, Math.PI * 2); ctx.fill();
          if (frame % 2 === 0) ps.push({ kind: "bit", x: p.x, y: p.y, vx: (Math.random() - .5) * 2, vy: Math.random() * 2, rot: 0, vr: .2, size: 3 + Math.random() * 3, color: p.color, life: 0, max: 60 });
          if (p.x < -200 || p.x > w + 200) ps.splice(i, 1);
          continue;
        }
        p.vy += 0.12; p.vx *= 0.985; p.vy *= 0.985;
        p.x += p.vx + Math.sin((p.life + i) / 18) * 0.6; p.y += p.vy; p.rot += p.vr;
        const fade = Math.min(1, (p.max - p.life) / 40);
        if (p.y > h + 40 || fade <= 0) { ps.splice(i, 1); continue; }
        ctx.save(); ctx.globalAlpha = fade; ctx.translate(p.x, p.y); ctx.rotate(p.rot);
        if (p.kind === "emoji") { ctx.font = `${p.size * 2.6}px system-ui, "Apple Color Emoji", "Segoe UI Emoji", sans-serif`; ctx.textAlign = "center"; ctx.fillText(p.glyph || "✨", 0, 0); }
        else { ctx.fillStyle = p.color; ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2 * (0.4 + Math.abs(Math.sin(p.rot * 2)))); }
        ctx.restore();
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(raf); window.removeEventListener("resize", size); ctx.clearRect(0, 0, w, h); };
}

/* ---------------- The overlay ---------------- */

function MotivateOverlay({ mix, close, again, muted, toggleMute, song }: {
  mix: Mix; close: () => void; again: () => void; muted: boolean; toggleMute: () => void; song: string;
}) {
  const canvas = useRef<HTMLCanvasElement | null>(null);
  const closeBtn = useRef<HTMLButtonElement | null>(null);
  const [idx, setIdx] = useState(0);
  useEffect(() => {
    if (!canvas.current || reducedMotion()) return;
    return runEffects(canvas.current, mix.hue);
  }, [mix.hue]);

  // The overlay is keyed by mix, so a new mix starts again at the first line.
  useEffect(() => {
    const t = window.setInterval(() => setIdx(i => i + 1), 1400);
    return () => window.clearInterval(t);
  }, []);
  useEffect(() => {
    closeBtn.current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { e.preventDefault(); close(); } };
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { window.removeEventListener("keydown", onKey); document.body.style.overflow = prev; };
  }, [close]);

  const line = mix.lines[Math.floor(idx / 2) % mix.lines.length];
  const reset = mix.resets[Math.floor(idx / 3) % mix.resets.length];
  const page = Math.floor(idx / 7);
  const cards = [0, 1, 2].map(i => mix.memes[(page * 3 + i) % mix.memes.length]);
  return (
    <div
      className="mv-root"
      role="dialog"
      aria-modal="true"
      aria-label="Motivate"
      style={{ ["--mv-hue" as string]: String(mix.hue) }}
      onClick={e => { if (!(e.target as HTMLElement).closest("button")) close(); }}
    >
      <div className="mv-aurora" aria-hidden="true" />
      {BANDS.map((words, b) => (
        <div key={b} className={`mv-band mv-band-${b}`} aria-hidden="true">
          <div className="mv-band-track">
            {[0, 1].map(copy => (
              <span key={copy}>{words.map(w => `${w} ✦ `).join("")}</span>
            ))}
          </div>
        </div>
      ))}
      <canvas ref={canvas} className="mv-canvas" aria-hidden="true" />

      <div className="mv-bar">
        <button type="button" className="mv-ctl" onClick={toggleMute} aria-pressed={!muted} title={muted ? "Turn the music on" : "Mute the music"}>
          {muted ? "🔇 Music off" : `🔊 ${song || "Music on"}`}
        </button>
        <button type="button" className="mv-ctl mv-again" onClick={again} title="A fresh mix: new words, new beat">
          <Icon name="sparkles" size={16} /> Hype me again
        </button>
        <button type="button" ref={closeBtn} className="mv-ctl mv-x" onClick={close} aria-label="Close Motivate" title="Close (Esc)">
          ✕
        </button>
      </div>

      <div className="mv-stage">
        <p className="mv-kicker">Hey Randy ✦ a little reminder</p>
        <h2 key={`${mix.id}-${line}`} className="mv-line" aria-live="polite">{line}</h2>
        <p key={`r-${reset}`} className="mv-reset">
          <span className="mv-breath" aria-hidden="true" />
          <span className="mv-reset-tag">Quick check-in</span>
          {reset}
        </p>
      </div>

      <div className="mv-cards">
        {cards.map((m, i) => (
          <figure key={`${mix.id}-${page}-${m.top}`} className={`mv-card${m.quote ? " is-quote" : ""}`} style={{ ["--mv-i" as string]: String(i) }}>
            <div className="mv-art" aria-hidden="true">{m.art}</div>
            <figcaption>
              <span className="mv-top">{m.top}</span>
              <span className="mv-bottom">{m.bottom}</span>
            </figcaption>
          </figure>
        ))}
      </div>
      <p className="mv-hint">Tap anywhere or press Esc to close</p>
    </div>
  );
}

/** Home's Motivate button: opens the overlay and runs the music while it's open. */
export function MotivateButton({ className = "" }: { className?: string }) {
  const [mix, setMix] = useState<Mix | null>(null);
  const [muted, setMuted] = useState(false);
  const [song, setSong] = useState("");
  const music = useRef<MotivateMusic | null>(null);
  const opener = useRef<HTMLButtonElement | null>(null);

  const play = useCallback((m: boolean) => {
    music.current?.stop();
    music.current = startMotivateMusic(m);
    setSong(music.current?.style ?? "");
  }, []);
  const open = () => {
    setMix(newMix(Date.now()));
    play(muted);
  };
  const again = () => {
    setMix(newMix(Date.now()));
    play(muted);
  };
  const close = useCallback(() => {
    music.current?.stop();
    music.current = null;
    setMix(null);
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
      <button
        ref={opener}
        type="button"
        className={`sk-btn is-prominent mv-btn ${className}`.trim()}
        onClick={open}
        title="Motivate: a quick hype moment, just for you"
      >
        <Icon name="sparkles" />
        Motivate
      </button>
      {mix && typeof document !== "undefined"
        ? createPortal(<MotivateOverlay key={mix.id} mix={mix} close={close} again={again} muted={muted} toggleMute={toggleMute} song={song} />, document.body)
        : null}
    </>
  );
}
