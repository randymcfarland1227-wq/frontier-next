"use client";

import { createContext, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type DragEvent, type ReactNode } from "react";
import type { SourceId, SourceSnapshot, TaskItem } from "../../lib/types";
import { computeStats, type CompletionLedger } from "../../lib/completions";
import { CamelotStory } from "./CamelotStory";
import { addDays, eventStart, onDay, type BillDue, type CalEvent, type ScheduleSnapshot } from "../../lib/schedule";
import { isOverdue } from "../../lib/billEdits";
import { loadCachedMoney, parseMoney } from "../../lib/money";
import { countdowns, useEventMarks } from "../../lib/events";
import { PackagesPanel } from "./PackagesPanel";
import { describe, useWeather } from "../../lib/weather";
import { sunTimes, towsonTime } from "../../lib/sun";
import { readSaved, writeSaved } from "../../lib/storage";
import { useFocusProgress, type LinkItem } from "./FocusCards";
import { isProject } from "../../lib/selfProjects";
import { DashRhythm, type Entry, type useShortTermFocus } from "./FocusSection";
import { DashMotion, MOTION_LABEL, useDashMotion } from "./DashMotion";
import { ThemeScene, useThemePack, worldFor, type SceneAct } from "./ThemeScene";
import { MissionControl, type MissionData } from "./MissionControl";
import { tint } from "../../lib/themeTint";
import { Icon, type IconName } from "../sticker/Icon";
import { SkyWindow } from "../sticker/LiftoffBits";

/**
 * Today › Dashboard: the always-on second screen. A living wall, not a list: a sky that follows the
 * time of day around a 24-hour dial, today's hours as a timeline with a moving now-line, rings for the
 * day's habits / tasks / water, money as bars, focus as progress bars. Panel titles open the owning tab.
 */

type Tab = "calendar" | "money" | "focus" | "brief" | "rhythm" | "goals";

const H = 3600000;
const usd = (n: number) => `$${Math.round(n).toLocaleString()}`;
const hm = (d: Date) => d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }).replace(":00", "");
const going = (e: CalEvent) => e.myStatus === "owner" || e.myStatus === "yes";
const hourOf = (d: Date) => d.getHours() + d.getMinutes() / 60;
const clamp = (n: number, a = 0, b = 100) => Math.min(b, Math.max(a, n));
const until = (ms: number) => {
  const m = Math.max(0, Math.round(ms / 60000));
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  return `${h}h${m % 60 ? ` ${m % 60}m` : ""}`;
};
const greet = (h: number) => (h < 5 ? "Goodnight" : h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : h < 22 ? "Good evening" : "Goodnight");
const PALETTE = ["#7aa7ff", "#ff8fb1", "#7be0a6", "#f5b942", "#b48cff", "#5fd4e6"];
const colorOf = (e: CalEvent, i: number) => tint(e.color || PALETTE[i % PALETTE.length]);
const endH = (e: CalEvent) => {
  const d = new Date(e.end);
  return d.toDateString() !== eventStart(e).toDateString() ? 24 : hourOf(d);
};

function useNow(ms: number) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = window.setInterval(() => setNow(new Date()), ms);
    return () => window.clearInterval(t);
  }, [ms]);
  return now;
}

/* ── drawing helpers ── */
const polar = (r: number, deg: number) => {
  const a = ((deg - 90) * Math.PI) / 180;
  return [150 + r * Math.cos(a), 150 + r * Math.sin(a)];
};
/** 24h dial: midnight at the bottom, noon at the top. */
const dialDeg = (h: number) => (h / 24) * 360 + 180;
const arc = (r: number, h0: number, h1: number) => {
  const a0 = dialDeg(h0);
  let a1 = dialDeg(h1);
  if (a1 <= a0) a1 += 360;
  if (a1 - a0 >= 359.9) a1 = a0 + 359.9;
  const [x0, y0] = polar(r, a0);
  const [x1, y1] = polar(r, a1);
  return `M ${x0} ${y0} A ${r} ${r} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${x1} ${y1}`;
};

function Ring({ pct, color, size = 92, stroke = 10, children }: { pct: number; color: string; size?: number; stroke?: number; children?: ReactNode }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  return (
    <div className="hb-ring" style={{ width: size, height: size }}>
      <svg viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        <circle cx={size / 2} cy={size / 2} r={r} className="hb-ring-track" strokeWidth={stroke} fill="none" />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke={tint(color)}
          strokeWidth={stroke}
          strokeLinecap="round"
          fill="none"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - clamp(pct) / 100)}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
          className="hb-ring-bar"
          style={{ filter: `drop-shadow(0 0 6px ${color}88)` }}
        />
      </svg>
      <div className="hb-ring-in">{children}</div>
    </div>
  );
}

/* Each box keeps its own width, text size and collapse on this device ("sk-board-boxes"), keyed by its title.
 * cols = how many of the board's 12 columns the box asks for (its row then stretches to fill) · text = how big the words are.
 * Text size never changes the box: the words grow inside it and shrink back to fit when they run out of room
 * (useFitText). auto = always as big as fits (Tasks & habits starts that way). */
type BoxPref = { cols?: number; text?: number; auto?: boolean; /** old single zoom: read as text size */ zoom?: number; closed?: boolean; /** old flex share and held height: dropped on the next change */ size?: number; h?: number };
const BOX_KEY = "sk-board-boxes";
const BOX_EVENT = "lifehub:board-boxes";
const ORDER_KEY = "sk-board-order";
const textOf = (p: BoxPref) => p.text ?? p.zoom ?? 100;
/** Boxes whose words fill the box by default. */
const AUTO_DEFAULT = new Set(["Tasks & habits"]);
const autoOf = (id: string, p: BoxPref) => p.auto ?? AUTO_DEFAULT.has(id);
/** Biggest Auto goes (x the board's base size). */
const AUTO_MAX = 1.8;
/** Smallest Auto goes when its row is short (x the board's base size). */
const AUTO_MIN = 0.75;

/**
 * Size the words inside a box that stays put. The box keeps the height its words need at 100% (its row may make
 * it taller, never the words). Auto: the words grow to fill that room and shrink back whenever they'd overflow.
 * A set Aa size: the words take exactly that size, and if they no longer fit, the box scrolls inside.
 */
function useFitText(text: number, auto: boolean, on: boolean) {
  const hold = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const h = hold.current;
    const b = body.current;
    const panel = h?.parentElement;
    if (!on || !h || !b || !panel) return;
    if (text === 100 && !auto) {
      h.style.height = "";
      h.classList.remove("is-fit", "is-scroll");
      b.style.removeProperty("--hb-fit");
      return;
    }
    let timer = 0;
    const run = () => {
      timer = 0;
      panel.classList.add("is-measuring");
      const cs = getComputedStyle(h);
      const pad = parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom);
      const size = (z: number) => {
        b.style.setProperty("--hb-fit", String(z));
        return b.getBoundingClientRect().height;
      };
      h.style.height = "";
      const top = panel.getBoundingClientRect().top;
      const mates = [...(panel.parentElement?.children || [])].filter((e) => e !== panel && e.classList.contains("hb-panel") && !e.classList.contains("is-closed") && Math.abs(e.getBoundingClientRect().top - top) < 2);
      // Auto with other boxes in its row: take the row's height and fill it (bigger or smaller words).
      // Otherwise the box keeps the height its words need at 100%.
      const fill = auto && mates.length > 0;
      h.style.height = fill ? "0px" : `${Math.ceil(size(1) + pad)}px`;
      h.classList.add("is-fit");
      const room = h.clientHeight - pad + 0.5;
      const want = auto ? AUTO_MAX : text / 100;
      let z = want;
      if (auto && size(want) > room) {
        let lo = fill ? AUTO_MIN : 1;
        let hi = want;
        for (let i = 0; i < 8; i++) {
          const mid = (lo + hi) / 2;
          if (size(mid) <= room) lo = mid;
          else hi = mid;
        }
        z = Math.floor(lo * 100) / 100;
      }
      b.style.setProperty("--hb-fit", String(z));
      h.classList.toggle("is-scroll", size(z) > room);
      panel.classList.remove("is-measuring");
    };
    // A timer, not requestAnimationFrame: a hidden or background tab must still re-fit.
    const kick = () => {
      if (!timer) timer = window.setTimeout(run, 30);
    };
    run();
    // Re-fit when the box or its words change size (late lists, fonts loading); our own zoom ends where it began.
    const ro = new ResizeObserver(kick);
    ro.observe(panel);
    const watchKids = () => {
      for (const k of b.children) ro.observe(k);
    };
    watchKids();
    // Re-fit when the words change (new rows, ticks, lists that lay out late); skip our own size change on the body.
    const mo = new MutationObserver((list) => {
      if (list.some((m) => m.target !== b)) {
        watchKids();
        kick();
      }
    });
    mo.observe(b, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ["class", "style", "open", "hidden"] });
    return () => {
      ro.disconnect();
      mo.disconnect();
      if (timer) window.clearTimeout(timer);
    };
  }, [text, auto, on]);
  return { hold, body };
}

/** Default layout: each box and how many of 12 columns it takes. Randy reorders by dragging (saved in "sk-board-order"). */
const LAYOUT: Array<[string, number]> = [
  ["Sky clock", 3],
  ["Olympus", 9],
  ["Short-term focus", 5],
  ["Countdown", 4],
  ["Tasks & habits", 8],
  ["Money", 4],
  ["Goals", 12],
  ["Nutrition", 4],
  ["Fitness", 4],
  ["Marvel · This or That", 4],
  ["Next 7 days", 12],
  ["Packages", 12],
];
const DEFAULT_COLS = new Map(LAYOUT);
const IDS = LAYOUT.map(([id]) => id);
/** Saved order, with any box it doesn't know yet slotted in after its default neighbour. */
function readOrder(): string[] {
  const out = readSaved<string[]>(ORDER_KEY, []).filter((id, i, a) => IDS.includes(id) && a.indexOf(id) === i);
  IDS.forEach((id, i) => {
    if (out.includes(id)) return;
    const prev = IDS.slice(0, i).reverse().find((p) => out.includes(p));
    out.splice(prev ? out.indexOf(prev) + 1 : 0, 0, id);
  });
  return out;
}
const isClosed = (id: string) => !!readSaved<Record<string, BoxPref>>(BOX_KEY, {})[id]?.closed;

/** The box being dragged right now (one board on screen at a time). */
const dragging: { id: string | null } = { id: null };
type Board = { order: string[]; move: (id: string, to: string, after: boolean) => void; step: (id: string, dir: number) => void; reset: () => void };
const BoardCtx = createContext<Board | null>(null);

function useBoard(): Board {
  const [order, setOrder] = useState<string[]>(readOrder);
  const save = (next: string[]) => {
    writeSaved(ORDER_KEY, next);
    setOrder(next);
  };
  const move = (id: string, to: string, after: boolean) => {
    if (id === to) return;
    const next = order.filter((x) => x !== id);
    const at = next.indexOf(to);
    if (at < 0) return;
    next.splice(after ? at + 1 : at, 0, id);
    save(next);
  };
  // Keyboard: swap with the next open (or next collapsed) box in that direction.
  const step = (id: string, dir: number) => {
    const same = order.filter((x) => isClosed(x) === isClosed(id));
    const n = same[same.indexOf(id) + dir];
    if (n) move(id, n, dir > 0);
  };
  const reset = () => {
    const all = readSaved<Record<string, BoxPref>>(BOX_KEY, {});
    for (const k of Object.keys(all)) {
      delete all[k].cols;
      delete all[k].size;
      if (!Object.keys(all[k]).length) delete all[k];
    }
    writeSaved(BOX_KEY, all);
    window.dispatchEvent(new CustomEvent(BOX_EVENT));
    save([...IDS]);
  };
  return { order, move, step, reset };
}

/** ⠿ handle: drag it onto another box, or focus it and press the arrow keys. */
function Grip({ id }: { id: string }) {
  const board = useContext(BoardCtx);
  if (!board) return null;
  return (
    <button
      type="button"
      className="hb-grip"
      draggable
      aria-label={`Move ${id}: drag onto another box, or use the arrow keys`}
      title="Drag to move this box (or focus and use ← →)"
      onDragStart={(e) => {
        dragging.id = id;
        e.dataTransfer.effectAllowed = "move";
        e.dataTransfer.setData("text/plain", id);
        const box = e.currentTarget.closest<HTMLElement>(".hb-panel");
        if (box) {
          e.dataTransfer.setDragImage(box, 30, 24);
          requestAnimationFrame(() => box.classList.add("is-dragging"));
        }
      }}
      onDragEnd={(e) => {
        dragging.id = null;
        e.currentTarget.closest(".hb-panel")?.classList.remove("is-dragging");
      }}
      onKeyDown={(e) => {
        const dir = e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : 0;
        if (!dir) return;
        e.preventDefault();
        board.step(id, dir);
        requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-box="${CSS.escape(id)}"] .hb-grip`)?.focus());
      }}
    >
      ⠿
    </button>
  );
}

/** Where a box sits (order, collapsed ones last), how many columns it takes, and its drop target. */
function useBoxFrame(id: string, pref: BoxPref) {
  const board = useContext(BoardCtx);
  const [drop, setDrop] = useState<"" | "before" | "after">("");
  const idx = board ? board.order.indexOf(id) : -1;
  const cols = pref.closed ? 3 : Math.min(12, Math.max(2, pref.cols || DEFAULT_COLS.get(id) || 4));
  const style = { order: (pref.closed ? 100 : 0) + (idx < 0 ? 99 : idx), "--span": cols } as CSSProperties;
  const after = (e: DragEvent<HTMLElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return e.clientX > r.left + r.width / 2;
  };
  const dropProps = board
    ? {
        "data-box": id,
        onDragOver: (e: DragEvent<HTMLElement>) => {
          if (!dragging.id || dragging.id === id) return;
          e.preventDefault();
          e.dataTransfer.dropEffect = "move";
          const side = after(e) ? "after" : "before";
          if (side !== drop) setDrop(side);
        },
        onDragLeave: (e: DragEvent<HTMLElement>) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDrop("");
        },
        onDrop: (e: DragEvent<HTMLElement>) => {
          e.preventDefault();
          const from = dragging.id;
          setDrop("");
          if (from && from !== id) board.move(from, id, after(e));
        },
      }
    : { "data-box": id };
  return { style, dropClass: drop ? ` is-drop-${drop}` : "", dropProps };
}

function useBoxPref(id: string): [BoxPref, (patch: BoxPref) => void] {
  const [pref, setPref] = useState<BoxPref>(() => readSaved<Record<string, BoxPref>>(BOX_KEY, {})[id] || {});
  useEffect(() => {
    const on = () => setPref(readSaved<Record<string, BoxPref>>(BOX_KEY, {})[id] || {});
    window.addEventListener(BOX_EVENT, on);
    return () => window.removeEventListener(BOX_EVENT, on);
  }, [id]);
  const update = (patch: BoxPref) => {
    const all = readSaved<Record<string, BoxPref>>(BOX_KEY, {});
    const next: BoxPref = { ...(all[id] || {}), ...patch };
    if ("text" in patch) delete next.zoom;
    delete next.size;
    delete next.h;
    if (next.text === 100) delete next.text;
    if (next.auto === AUTO_DEFAULT.has(id)) delete next.auto;
    if (next.zoom === 100) delete next.zoom;
    if (!next.cols || next.cols === DEFAULT_COLS.get(id)) delete next.cols;
    if (!next.closed) delete next.closed;
    if (Object.keys(next).length) all[id] = next;
    else delete all[id];
    writeSaved(BOX_KEY, all);
    setPref(next);
    window.dispatchEvent(new CustomEvent(BOX_EVENT));
  };
  return [pref, update];
}

/** One − value + stepper (box width or text size); the middle button resets it (or does `mid` instead). */
function Stepper({ label, icon, title, value, min, max, step = 10, reset, fmt = (v) => `${v}%`, set, mid }: { label: string; icon: string; title: string; value: number; min: number; max: number; step?: number; reset: number; fmt?: (v: number) => string; set: (v: number) => void; mid?: { text: string; title: string; run: () => void } }) {
  return (
    <span className="hb-step" title={label}>
      <i aria-hidden="true">{icon}</i>
      <button type="button" onClick={() => set(Math.max(min, value - step))} disabled={value <= min} aria-label={`${label} smaller: ${title}`}>−</button>
      {mid ? (
        <button type="button" className="hb-zoom" onClick={mid.run} title={mid.title}>{mid.text}</button>
      ) : (
        <button type="button" className="hb-zoom" onClick={() => set(reset)} title={`${label}: back to ${fmt(reset)}`}>{fmt(value)}</button>
      )}
      <button type="button" onClick={() => set(Math.min(max, value + step))} disabled={value >= max} aria-label={`${label} bigger: ${title}`}>+</button>
    </span>
  );
}

/** ⬌ width (columns of 12), Aa text size, and ▾ for one box. */
function BoxTools({ title, pref, update, noSize, noText }: { title: string; pref: BoxPref; update: (p: BoxPref) => void; noSize?: boolean; noText?: boolean }) {
  const def = DEFAULT_COLS.get(title) || 4;
  const auto = autoOf(title, pref);
  return (
    <span className="hb-tools">
      {!pref.closed ? (
        <>
          {noSize ? null : <Stepper label="Box width (of 12 columns)" icon="⬌" title={title} value={pref.cols || def} min={2} max={12} step={1} reset={def} fmt={(v) => `${v}/12`} set={(v) => update({ cols: v })} />}
          {noText ? null : (
            <Stepper
              label="Text size (the box stays put; words shrink to fit if they run out of room)"
              icon="Aa"
              title={title}
              value={auto ? 100 : textOf(pref)}
              min={70}
              max={200}
              reset={100}
              set={(v) => update({ text: v, auto: false })}
              mid={auto ? { text: "Auto", title: "Auto: words as big as fit the box. Click for 100%", run: () => update({ text: 100, auto: false }) } : { text: `${textOf(pref)}%`, title: "Click for Auto: words as big as fit the box", run: () => update({ auto: true }) }}
            />
          )}
        </>
      ) : null}
      <button type="button" className="hb-fold" onClick={() => update({ closed: !pref.closed })} aria-expanded={!pref.closed} aria-label={`${pref.closed ? "Open" : "Collapse"} ${title}`} title={pref.closed ? "Open (moves back to its place)" : "Collapse (moves to the bottom)"}>
        {pref.closed ? "▸" : "▾"}
      </button>
    </span>
  );
}

/** Mission liftoff: panel emoji become the app's own line icons, like engraved console legends. */
const MISSION_ICONS: Record<string, IconName> = { "🚀": "rocket", "🎯": "target", "⏳": "clock", "💰": "wallet", "🏔️": "star", "🗓️": "calendar", "✅": "checks", "🔁": "repeat", "🍎": "apple", "🐾": "paw", "🏋️": "steps", "💧": "sprout" };

function Panel({ title, label, icon, accent, meta, onOpen, className = "", children }: { title: string; label?: string; icon: string; accent: string; meta?: ReactNode; onOpen?: () => void; className?: string; children: ReactNode }) {
  const [pref, update] = useBoxPref(title);
  const { style, dropClass, dropProps } = useBoxFrame(title, pref);
  const { hold, body } = useFitText(textOf(pref), autoOf(title, pref), !pref.closed);
  const glyph = useThemePack() === "liftoff" ? MISSION_ICONS[icon] : undefined;
  return (
    <section className={`hb-panel ${className}${pref.closed ? " is-closed" : ""}${dropClass}`} style={{ "--acc": tint(accent), ...style } as CSSProperties} {...dropProps}>
      <i className="hb-fx-light" aria-hidden="true" />
      <header className="hb-head">
        <Grip id={title} />
        <button type="button" className="hb-title" onClick={onOpen} title={`Open ${label ?? title}`}>
          <span className="hb-chip" aria-hidden="true">{glyph ? <Icon name={glyph} size={16} /> : icon}</span>
          <span className="hb-title-t">{label ?? title}</span>
        </button>
        {meta != null && !pref.closed ? <span className="hb-meta">{meta}</span> : null}
        <BoxTools title={title} pref={pref} update={update} />
      </header>
      {pref.closed ? null : (
        <div className="hb-hold" ref={hold}>
          <div className="hb-body" ref={body}>
            {children}
          </div>
        </div>
      )}
    </section>
  );
}

/* ── Sky clock ── */
function SkyClock({ now, events }: { now: Date; events: CalEvent[] }) {
  const [pref, update] = useBoxPref("Sky clock");
  const { style: skyStyle, dropClass: skyDrop, dropProps: skyDropProps } = useBoxFrame("Sky clock", pref);
  const sun = sunTimes(now);
  const { reading, state, retry } = useWeather();
  useEffect(() => {
    const t = window.setInterval(retry, 30 * 60 * 1000);
    return () => window.clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const rise = hourOf(sun.rise);
  const set = hourOf(sun.set);
  const h = hourOf(now);
  const phase = h < rise - 1 || h > set + 1.2 ? "night" : h < rise + 1 ? "dawn" : h > set - 1 ? "dusk" : "day";
  const [nx, ny] = polar(128, dialDeg(h));
  const wx = reading ? describe(reading.code, reading.day) : null;
  const range = reading ? Math.max(1, reading.high - reading.low) : 1;
  const dayLeft = sun.set.getTime() - now.getTime();
  const lightNote =
    now < sun.rise
      ? `Sunrise in ${until(sun.rise.getTime() - now.getTime())}`
      : dayLeft > 0
        ? `${until(dayLeft)} of daylight left`
        : `Sunrise in ${until(sun.rise.getTime() + 24 * H - now.getTime())}`;
  const timed = events.filter((e) => !e.allDay);

  return (
    <section className={`hb-panel hb-sky${pref.closed ? " is-closed" : ""}${skyDrop}`} data-phase={phase} style={skyStyle} {...skyDropProps}>
      <i className="hb-fx-light" aria-hidden="true" />
      <SkyWindow kind="clock" />
      <div className="hb-stars" aria-hidden="true" />
      <div className="hb-sky-top">
        <Grip id="Sky clock" />
        <span className="hb-greet">{greet(now.getHours())}, Randy</span>
        <BoxTools title="Sky clock" pref={pref} update={update} noText />
        <span className="hb-phase">{phase === "night" ? "🌙 Night" : phase === "dawn" ? "🌅 Sunrise" : phase === "dusk" ? "🌇 Golden hour" : "☀️ Daytime"}</span>
      </div>
      <div className="hb-dial">
        <svg viewBox="0 0 300 300" aria-hidden="true">
          <circle cx="150" cy="150" r="128" className="hb-dial-night" />
          <path d={arc(128, rise, set)} className="hb-dial-day" />
          <path d={arc(128, 0, Math.max(0.05, h))} className="hb-dial-past" />
          {timed.map((e, i) => (
            <path key={e.id} d={arc(110, hourOf(eventStart(e)), Math.max(hourOf(eventStart(e)) + 0.25, endH(e)))} stroke={colorOf(e, i)} className="hb-dial-ev" />
          ))}
          {[0, 3, 6, 9, 12, 15, 18, 21].map((t) => {
            const [x, y] = polar(146, dialDeg(t));
            const [x1, y1] = polar(139, dialDeg(t));
            const [lx, ly] = polar(94, dialDeg(t));
            return (
              <g key={t}>
                <line x1={x} y1={y} x2={x1} y2={y1} className="hb-dial-tick" />
                {t % 6 === 0 ? (
                  <text x={lx} y={ly} className="hb-dial-lbl">{t === 0 ? "12a" : t === 12 ? "12p" : t < 12 ? `${t}a` : `${t - 12}p`}</text>
                ) : null}
              </g>
            );
          })}
          <circle cx={nx} cy={ny} r="14" className="hb-dial-halo" />
          <circle cx={nx} cy={ny} r="7" className="hb-dial-now" />
        </svg>
        <div className="hb-dial-in">
          <div className="hb-time">
            {now.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }).replace(/\s?[AP]M$/i, "")}
          </div>
          <div className="hb-ampm">
            {now.getHours() < 12 ? "AM" : "PM"} <span className="hb-sec">:{String(now.getSeconds()).padStart(2, "0")}</span>
          </div>
        </div>
      </div>
      <div className="hb-date">
        <b>{now.toLocaleDateString([], { weekday: "long" })}</b>
        <span>{now.toLocaleDateString([], { month: "long", day: "numeric" })}</span>
      </div>
      {reading && wx ? (
        <button type="button" className="hb-wx" onClick={retry} title="Tap to refresh the weather">
          <span className="hb-wx-icon" aria-hidden="true">{wx.icon}</span>
          <span className="hb-wx-temp">{reading.temp}°</span>
          <span className="hb-wx-sub">
            <b>{wx.label}</b>
            <span className="hb-wx-range">
              <small>{reading.low}°</small>
              <span className="hb-wx-bar">
                <i style={{ left: `${clamp(((reading.temp - reading.low) / range) * 100)}%` }} />
              </span>
              <small>{reading.high}°</small>
            </span>
          </span>
        </button>
      ) : (
        <button type="button" className="hb-wx is-off" onClick={retry}>
          ⛅ {state === "denied" ? "Allow location for weather" : state === "loading" ? "Getting the weather…" : "Weather unavailable · tap to retry"}
        </button>
      )}
      <div className="hb-sun">
        <span>🌅 {towsonTime(sun.rise)}</span>
        <span className="hb-sun-note">{lightNote}</span>
        <span>🌇 {towsonTime(sun.set)}</span>
      </div>
    </section>
  );
}

/* ── Countdowns ── */
function holidays(now: Date) {
  const y = now.getFullYear();
  const thanks = (yr: number) => {
    const d = new Date(yr, 10, 1);
    const first = (11 - d.getDay()) % 7; // first Thursday offset
    return new Date(yr, 10, 1 + first + 21);
  };
  const out: Array<{ title: string; date: Date; icon: string }> = [];
  for (const yr of [y, y + 1]) {
    out.push({ title: "Thanksgiving", date: thanks(yr), icon: "🦃" });
    out.push({ title: "Christmas", date: new Date(yr, 11, 25), icon: "🎄" });
    out.push({ title: "New Year's Day", date: new Date(yr, 0, 1), icon: "🎆" });
  }
  return out;
}
const dayStart = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());

function Countdowns({ now, onOpen }: { now: Date; onOpen: () => void }) {
  const marks = useEventMarks();
  const today = dayStart(now).getTime();
  const mine = countdowns(marks).map((c) => ({ key: c.id, title: c.title, date: new Date(`${c.date}T00:00:00`), icon: "⏳", from: new Date(c.at).getTime() }));
  const hol = holidays(now)
    .filter((h) => !mine.some((m) => m.title.toLowerCase().includes(h.title.toLowerCase().split(" ")[0])))
    .map((h) => ({ key: h.title + h.date.getFullYear(), title: h.title, date: h.date, icon: h.icon, from: 0 }));
  const items = [...mine, ...hol]
    .map((x) => ({ ...x, days: Math.round((dayStart(x.date).getTime() - today) / (24 * H)) }))
    .filter((x) => x.days >= 0 && (x.from || x.days <= 75))
    .sort((a, b) => a.days - b.days)
    .slice(0, 6);
  return (
    <Panel title="Countdown" icon="⏳" accent="#d9731f" meta="⏳ any calendar event to add it" onOpen={onOpen} className="hb-count">
      <ul className="hb-cdlist">
        {items.map((x) => {
          const span = x.from ? Math.max(1, dayStart(x.date).getTime() - x.from) : 60 * 24 * H;
          const pct = clamp(100 - ((dayStart(x.date).getTime() - today) / span) * 100);
          return (
            <li key={x.key} className={x.days <= 7 ? "is-near" : x.days <= 21 ? "is-mid" : ""}>
              <Ring pct={pct} color={x.days <= 7 ? "#ff8fb1" : x.days <= 21 ? "#f5b942" : "#7aa7ff"} size={56} stroke={6}>
                <b className="hb-cd-n">{x.days === 0 ? "🎉" : x.days}</b>
              </Ring>
              <div>
                <b>
                  {x.icon} {x.title}
                </b>
                <small>
                  {x.days === 0 ? "Today!" : x.days === 1 ? "Tomorrow" : `${x.days} days`} · {x.date.toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" })}
                </small>
              </div>
            </li>
          );
        })}
        {!items.length ? <li className="hb-allclear">Tap ⏳ on any calendar event to count down to it.</li> : null}
      </ul>
    </Panel>
  );
}



function useCash() {
  return useMemo(() => {
    try {
      const snap = loadCachedMoney();
      const text = snap ? parseMoney(snap).cashOnHand?.text : undefined;
      const n = text ? Number(text.replace(/[^0-9.-]/g, "")) : NaN;
      return { text: text || null, n: Number.isFinite(n) ? n : null };
    } catch {
      return { text: null, n: null };
    }
  }, []);
}

/** Money: what's late or due within a week vs. cash on hand, the next 14 days as bars, the biggest bills. */
function MoneyBox({ bills, now, onOpen }: { bills: BillDue[]; now: Date; onOpen: () => void }) {
  const cash = useCash();
  const live = bills.filter((b) => !b.skipped && b.bill.kind !== "plan");
  const late = live.filter(isOverdue);
  const upcoming = live.filter((b) => !isOverdue(b) && b.days >= 0).sort((a, b) => a.days - b.days);
  const rows = [...late, ...upcoming].slice(0, 8);
  const sum = (l: BillDue[]) => l.reduce((s, b) => s + (b.bill.amount || 0), 0);
  const days14 = Array.from({ length: 14 }, (_, i) => {
    const l = upcoming.filter((b) => b.days === i);
    return { i, amt: sum(l), n: l.length };
  });
  const maxDay = Math.max(...days14.map((d) => d.amt), 1);
  const when = (b: BillDue) => (isOverdue(b) ? "Late" : b.days === 0 ? "Today" : b.days === 1 ? "Tomorrow" : addDays(now, b.days).toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" }));
  return (
    <Panel title="Money" icon="💰" accent="#c58b0f" meta={late.length ? `${late.length} late · ${usd(sum(late))}` : "Nothing late"} onOpen={onOpen} className="hb-money">
      <div className="hb-cash">
        <small>Cash on hand</small>
        <b>{cash.text || "—"}</b>
      </div>
      <h4 className="hb-sub">Coming up</h4>
      <ul className="hb-rows hb-upcoming">
        {rows.map((b) => (
          <li key={b.key} className={isOverdue(b) ? "is-late" : ""}>
            <time>{when(b)}</time>
            <span className="hb-row-t">{b.bill.name}</span>
            <b>{usd(b.bill.amount || 0)}</b>
          </li>
        ))}
        {!rows.length ? <li className="hb-allclear">No bills coming up.</li> : null}
      </ul>
      <div className="hb-bars14" aria-label="Bills by day, next two weeks">
        {days14.map((d) => (
          <div key={d.i} className={`hb-bar14${d.i === 0 ? " is-today" : ""}`} title={d.amt ? `${usd(d.amt)} · ${d.n} due` : "Nothing due"}>
            <span style={{ height: `${(d.amt / maxDay) * 100}%` }} />
            <small>{d.i === 0 ? "T" : addDays(now, d.i).toLocaleDateString([], { weekday: "narrow" })}</small>
          </div>
        ))}
      </div>
    </Panel>
  );
}

type Prog = { pct: number | null; done: number; total: number; added: Date | null; target: { date: Date } | null };

/** Short-term focus / goals as cards: % ring, title, the next open step, days left. Tap a card to open its tab. */
function CardGrid({ items, now, empty, color, onOpen }: { items: Array<{ e: Entry; p: Prog }>; now: Date; empty: string; color: string; onOpen: () => void }) {
  if (!items.length) return <p className="hb-allclear">{empty}</p>;
  return (
    <div className="hb-cards">
      {items.map(({ e, p }) => {
        const days = p.target ? Math.ceil((p.target.date.getTime() - now.getTime()) / (24 * H)) : null;
        const next = (e.lists || []).flatMap((l) => (l.kind === "notes" ? [] : l.tasks)).find((t) => !t.done)?.text;
        return (
          <button key={e.id} type="button" className="hb-card" onClick={onOpen} title={`${e.title}${p.total ? ` · ${p.done} of ${p.total} steps` : ""}`}>
            {p.total ? (
              <Ring pct={p.pct ?? 0} color={p.pct != null && p.pct >= 100 ? "#7be0a6" : color} size={46} stroke={5}>
                <b>{`${p.pct ?? 0}%`}</b>
              </Ring>
            ) : (
              <i className="hb-card-dot" style={{ background: tint(color) }} aria-hidden="true" />
            )}
            <span className="hb-card-body">
              <b className="hb-card-t">{e.title}</b>
              {next ? <small>Next: {next}</small> : p.total ? <small>{p.done} of {p.total} steps</small> : e.why ? <small>{e.why}</small> : null}
              {days != null ? <em className={days < 0 ? "is-late" : days <= 3 ? "is-soon" : ""}>{days < 0 ? `${-days}d past` : days === 0 ? "Today" : `${days}d left`}</em> : null}
            </span>
          </button>
        );
      })}
    </div>
  );
}

export function HubBoard({
  snapshots,
  bills,
  schedule,
  focus,
  ledger,
  events: linkEvents,
  openTab,
  completeTask,
}: {
  snapshots: Record<SourceId, SourceSnapshot>;
  bills: BillDue[];
  schedule: ScheduleSnapshot | null;
  focus: ReturnType<typeof useShortTermFocus>;
  ledger: CompletionLedger;
  events: LinkItem[];
  openTab: (t: Tab) => void;
  completeTask: (t: TaskItem) => void;
}) {
  const board = useBoard();
  const [motion, cycleMotion] = useDashMotion();
  const now = useNow(1000);
  const progress = useFocusProgress([focus.now, focus.weeks, focus.ongoing], bills, linkEvents, ledger, snapshots.ticktick);
  const all = (schedule?.events || []).filter((e) => e.myStatus !== "no");
  const today = all.filter((e) => onDay(e, now)).sort((a, b) => +eventStart(a) - +eventStart(b));

  // Week: today + 6, with a load meter.
  const week = Array.from({ length: 7 }, (_, i) => {
    const day = addDays(now, i);
    const items = all.filter((e) => onDay(e, day)).sort((a, b) => +eventStart(a) - +eventStart(b));
    return { day, items, i };
  });
  const maxLoad = Math.max(3, ...week.map((d) => d.items.length));

  // Focus with % done.
  const focusItems = [...focus.now[0], ...focus.weeks[0], ...focus.ongoing[0].filter((i) => i.inFocus)]
    .filter((i) => !i.done && !isProject(i))
    .map((e) => ({ e, p: progress(e) }));
  const goalItems = focus.ongoing[0].filter((i) => !i.done && !isProject(i)).map((e) => ({ e, p: progress(e) }));
  const goalAvg = goalItems.length ? Math.round(goalItems.reduce((s, x) => s + (x.p.pct ?? 0), 0) / goalItems.length) : 0;
  const focusAvg = focusItems.length ? Math.round(focusItems.reduce((s, x) => s + (x.p.pct ?? 0), 0) / focusItems.length) : 0;

  // The centrepiece scene: each character takes a turn and points at one live number on the board.
  // The box keeps the id "Olympus" so its saved size and place stay put when the theme changes its name.
  const liveBills = bills.filter((b) => !b.skipped && b.bill.kind !== "plan");
  const lateBills = liveBills.filter(isOverdue);
  const soonBills = liveBills.filter((b) => !isOverdue(b) && b.days >= 0 && b.days <= 7);
  const billSum = (l: BillDue[]) => usd(l.reduce((s, b) => s + (b.bill.amount || 0), 0));
  const weekCount = week.reduce((s, d) => s + d.items.length, 0);
  const nextEv = today.find((e) => !e.allDay && +eventStart(e) > +now);
  const pack = useThemePack();
  const world = worldFor(pack);
  const liftoff = pack === "liftoff";
  // The Sword in the Stone has its own dashboard story: done today against what is still open in focus.
  const camelot = pack === "camelot";
  const doneToday = useMemo(() => (camelot ? computeStats(ledger, snapshots).today : 0), [camelot, ledger, snapshots]);
  const pole = world.id === "northPole";
  const dueBills = lateBills.length ? lateBills : soonBills;
  const party = world.id === "gatsby";
  const magi = world.id === "magician";
  const acts: SceneAct[] = magi
    ? [
        { slot: "focus", count: focusItems.length, line: focusItems.length ? `${focusItems.length} in hand · ${focusAvg}% done` : "Nothing in hand: pick what's next", open: () => openTab("focus") },
        { slot: "week", count: weekCount, line: weekCount ? `${weekCount} things fill this week's cup` : "An empty cup: nothing planned this week", open: () => openTab("calendar") },
        { slot: "money", count: dueBills.length, line: lateBills.length ? `${lateBills.length} late · ${billSum(lateBills)} to settle` : soonBills.length ? `${soonBills.length} due this week · ${billSum(soonBills)}` : "The coin is counted: no bills due", open: () => openTab("money") },
        { slot: "goals", count: goalItems.length, line: goalItems.length ? `${goalItems.length} goals · ${goalAvg}% on target` : "No direction set yet", open: () => openTab("goals") },
        { slot: "next", count: nextEv ? 1 : 0, line: nextEv ? `Next: ${nextEv.title} in ${until(+eventStart(nextEv) - +now)}` : "No more events today", open: () => openTab("calendar") },
      ]
    : party
    ? [
        { slot: "focus", count: focusItems.length, line: focusItems.length ? `${focusItems.length} toasts on the list · ${focusAvg}% done` : "No toasts yet: pick what's next", open: () => openTab("focus") },
        { slot: "week", count: weekCount, line: weekCount ? `${weekCount} stops on this week's road` : "An open road: nothing planned this week", open: () => openTab("calendar") },
        { slot: "money", count: dueBills.length, line: lateBills.length ? `${lateBills.length} late · ${billSum(lateBills)} to settle` : soonBills.length ? `${soonBills.length} due this week · ${billSum(soonBills)}` : "The bar's settled: no bills due", open: () => openTab("money") },
        { slot: "goals", count: goalItems.length, line: goalItems.length ? `${goalItems.length} goals · ${goalAvg}% on target` : "No high notes set yet", open: () => openTab("goals") },
        { slot: "next", count: nextEv ? 1 : 0, line: nextEv ? `Next: ${nextEv.title} in ${until(+eventStart(nextEv) - +now)}` : "No more events today", open: () => openTab("calendar") },
      ]
    : pole
    ? [
        { slot: "focus", count: focusItems.length, line: focusItems.length ? `${focusItems.length} on the list · ${focusAvg}% checked off` : "The list is empty: pick what's next", open: () => openTab("focus") },
        { slot: "week", count: weekCount, line: weekCount ? `${weekCount} stops on this week's route` : "A quiet week: no stops planned", open: () => openTab("calendar") },
        { slot: "money", count: dueBills.length, line: lateBills.length ? `${lateBills.length} late · ${billSum(lateBills)} to wrap up` : soonBills.length ? `${soonBills.length} due this week · ${billSum(soonBills)}` : "Nothing to wrap: no bills due", open: () => openTab("money") },
        { slot: "goals", count: goalItems.length, line: goalItems.length ? `${goalItems.length} goals · ${goalAvg}% on target` : "No targets set yet", open: () => openTab("goals") },
        { slot: "next", count: nextEv ? 1 : 0, line: nextEv ? `Next: ${nextEv.title} in ${until(+eventStart(nextEv) - +now)}` : "No more events today", open: () => openTab("calendar") },
      ]
    : [
        { slot: "focus", count: focusItems.length, line: focusItems.length ? `${focusItems.length} in focus · ${focusAvg}% done` : "Nothing in focus: pick your next strike", open: () => openTab("focus") },
        { slot: "week", count: weekCount, line: weekCount ? `${weekCount} events roll in over the next 7 days` : "Calm seas: a free week ahead", open: () => openTab("calendar") },
        { slot: "money", count: dueBills.length, line: lateBills.length ? `${lateBills.length} late · ${billSum(lateBills)} to settle` : soonBills.length ? `${soonBills.length} due this week · ${billSum(soonBills)}` : "The vault is quiet: nothing due", open: () => openTab("money") },
        { slot: "goals", count: goalItems.length, line: goalItems.length ? `${goalItems.length} goals · ${goalAvg}% on target` : "No goals in sight yet", open: () => openTab("goals") },
        { slot: "next", count: nextEv ? 1 : 0, line: nextEv ? `Next: ${nextEv.title} in ${until(+eventStart(nextEv) - +now)}` : "No more events today", open: () => openTab("calendar") },
      ];

  // Mission liftoff: the real Mission Control room runs the same five numbers on its wall screens
  const mission: MissionData | null = liftoff
    ? {
        flight: [...focus.now[0], ...focus.weeks[0]]
          .filter((i) => !isProject(i))
          .slice(0, 6)
          .map((e) => ({ title: e.title, pct: progress(e).pct ?? null, done: !!e.done })),
        weekStops: weekCount,
        money: dueBills.map((b) => ({
          name: b.bill.name,
          amount: b.bill.amount || 0,
          due: b.days < 0 ? `${-b.days}D LATE` : b.days === 0 ? "TODAY" : new Date(`${b.due}T12:00`).toLocaleDateString([], { weekday: "short" }).toUpperCase(),
        })),
        goals: { pct: goalAvg / 100, n: goalItems.length },
        next: nextEv ? { title: nextEv.title, at: +eventStart(nextEv) } : null,
        lines: {
          focus: focusItems.length ? `${focusItems.length} on the flight plan · ${focusAvg}% fired` : "Nothing on the flight plan: pick what's next",
          week: weekCount ? `${weekCount} stops on this week's trajectory` : "A clear trajectory: nothing planned this week",
          money: lateBills.length ? `${lateBills.length} late · ${billSum(lateBills)} to settle` : soonBills.length ? `${soonBills.length} due this week · ${billSum(soonBills)}` : "Tanks full: no bills due",
          goals: goalItems.length ? `${goalItems.length} goals · ${goalAvg}% of the way` : "No destination set yet",
          next: nextEv ? `Next: ${nextEv.title} in ${until(+eventStart(nextEv) - +now)}` : "No more events today",
        },
        open: { focus: () => openTab("focus"), week: () => openTab("calendar"), money: () => openTab("money"), goals: () => openTab("goals"), next: () => openTab("calendar") },
      }
    : null;

  const fullscreen = () => {
    const el = document.getElementById("sk-board");
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    else el?.requestFullscreen?.().catch(() => {});
  };

  return (
    <BoardCtx.Provider value={board}>
      <div id="sk-board" className={`hb hb-v4 hb-v5 hb-v6 hb-v7 hb-fx-${motion}`}>
        <DashMotion level={motion} />
        <DashRhythm
          Panel={Panel}
          snapshots={snapshots}
          ledger={ledger}
          completeHabit={completeTask}
          focus={focus}
          progress={progress}
          openRhythm={() => openTab("rhythm")}
        >
          {(part) => (
            <>
              {part.sum}
              <SkyClock now={now} events={today} />
              {camelot ? (
                <Panel title="Olympus" label="The Sword in the Stone" icon="🗡️" accent="var(--cm-gold)" meta={`${doneToday} done today`} onOpen={() => openTab("focus")} className="hb-olympus hb-camelot">
                  <CamelotStory done={doneToday} open={focusItems.length} hour={now.getHours()} onOpen={() => openTab("focus")} />
                </Panel>
              ) : (
                <Panel
                  title="Olympus"
                  label={mission ? "Mission Control" : world.title}
                  icon={mission ? "🚀" : world.icon}
                  accent={mission ? "var(--ml-teal)" : world.accent}
                  meta={mission ? "Houston · live" : world.meta}
                  onOpen={() => openTab("focus")}
                  className="hb-olympus"
                >
                  {mission ? <MissionControl data={mission} /> : <ThemeScene world={world} acts={acts} level={motion} />}
                </Panel>
              )}
              <Panel title="Short-term focus" icon="🎯" accent="#6a4fd6" meta={focusItems.length ? `${focusItems.length} open · ${focusAvg}% avg` : undefined} onOpen={() => openTab("focus")} className="hb-focus">
                <CardGrid items={focusItems} now={now} empty="Nothing in focus." color="#6a4fd6" onOpen={() => openTab("focus")} />
              </Panel>
              <MoneyBox bills={bills} now={now} onOpen={() => openTab("money")} />
              <Panel title="Goals" icon="🏔️" accent="#5f8f1e" meta={goalItems.length ? `${goalItems.length} ongoing · ${goalAvg}% avg` : undefined} onOpen={() => openTab("goals")} className="hb-goals">
                <CardGrid items={goalItems} now={now} empty="No ongoing goals yet." color="#5f8f1e" onOpen={() => openTab("goals")} />
              </Panel>
              <Countdowns now={now} onOpen={() => openTab("calendar")} />
              {part.rest}
              {part.nut}
              {part.fit}
              {part.mvl}
              <Panel title="Next 7 days" icon="🗓️" accent="#1f7fb8" meta={`${week.reduce((s, d) => s + d.items.length, 0)} events`} onOpen={() => openTab("calendar")} className="hb-week">
                <div className="hb-days">
                  {week.map(({ day, items, i }) => (
                    <div key={i} className={`hb-day${i === 0 ? " is-today" : ""}${items.length ? "" : " is-free"}`}>
                      <div className="hb-day-h">
                        <small>{i === 0 ? "Today" : day.toLocaleDateString([], { weekday: "short" })}</small>
                        <b>{day.getDate()}</b>
                      </div>
                      <div className="hb-load" title={`${items.length} events`}>
                        <i style={{ width: `${(items.length / maxLoad) * 100}%` }} />
                      </div>
                      {items.slice(0, 3).map((e, k) => (
                        <div key={e.id} className={`hb-day-ev${going(e) ? "" : " is-maybe"}`} style={{ "--c": colorOf(e, k) } as CSSProperties}>
                          <time>{e.allDay ? "All day" : hm(eventStart(e))}</time>
                          <span>{e.title}</span>
                        </div>
                      ))}
                      {items.length > 3 ? <div className="hb-day-more">+{items.length - 3} more</div> : null}
                      {!items.length ? <div className="hb-day-free">Free ✨</div> : null}
                    </div>
                  ))}
                </div>
              </Panel>
              <PackagesPanel Panel={Panel} />
            </>
          )}
        </DashRhythm>

        <div className="hb-foot">
          <button type="button" className="hb-fs hb-fx-toggle" onClick={cycleMotion} title="Background motion: Lively → Calm → Still (this device)">
            {MOTION_LABEL[motion]}
          </button>
          <button type="button" className="hb-fs hb-reset" onClick={board.reset} title="Put every box back in its starting place and width">
            ↺ Reset layout
          </button>
          <button type="button" className="hb-fs" onClick={fullscreen} title="Fill the whole screen (Esc to leave)">
            ⤢ Full screen
          </button>
        </div>
      </div>
    </BoardCtx.Provider>
  );
}
