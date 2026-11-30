"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import type { SourceId, SourceSnapshot, TaskItem } from "../../lib/types";
import type { CompletionLedger } from "../../lib/completions";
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
const colorOf = (e: CalEvent, i: number) => e.color || PALETTE[i % PALETTE.length];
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
          stroke={color}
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

/* Each box keeps its own box size, text size and collapse on this device ("sk-board-boxes"), keyed by its title.
 * size = the box's share of its row (or of its column in a stack) · text = how big the words are inside it.
 * The two are separate: bigger text wraps inside the same box instead of making the box bigger. */
type BoxPref = { size?: number; text?: number; /** old single zoom: read as text size */ zoom?: number; closed?: boolean; /** box height (px at box size 100) held while text size isn't 100 */ h?: number };
const BOX_KEY = "sk-board-boxes";
const BOX_EVENT = "lifehub:board-boxes";
const textOf = (p: BoxPref) => p.text ?? p.zoom ?? 100;
function useBoxPref(id: string): [BoxPref, (patch: BoxPref) => void] {
  const [pref, setPref] = useState<BoxPref>(() => readSaved<Record<string, BoxPref>>(BOX_KEY, {})[id] || {});
  useEffect(() => {
    const on = () => setPref(readSaved<Record<string, BoxPref>>(BOX_KEY, {})[id] || {});
    window.addEventListener(BOX_EVENT, on);
    return () => window.removeEventListener(BOX_EVENT, on);
  }, [id]);
  const update = (patch: BoxPref) => {
    const all = readSaved<Record<string, BoxPref>>(BOX_KEY, {});
    const next = { ...(all[id] || {}), ...patch };
    if ("text" in patch) delete next.zoom;
    if (next.text === 100) {
      delete next.text;
      delete next.h;
    }
    if (next.size === 100) delete next.size;
    if (next.zoom === 100) delete next.zoom;
    if (!next.closed) delete next.closed;
    if (Object.keys(next).length) all[id] = next;
    else delete all[id];
    writeSaved(BOX_KEY, all);
    setPref(next);
    window.dispatchEvent(new CustomEvent(BOX_EVENT));
  };
  return [pref, update];
}

/** One − 100% + stepper (box size or text size). */
function Stepper({ label, icon, title, value, min, max, set }: { label: string; icon: string; title: string; value: number; min: number; max: number; set: (v: number) => void }) {
  return (
    <span className="hb-step" title={label}>
      <i aria-hidden="true">{icon}</i>
      <button type="button" onClick={() => set(Math.max(min, value - 10))} disabled={value <= min} aria-label={`${label} smaller: ${title}`}>−</button>
      <button type="button" className="hb-zoom" onClick={() => set(100)} title={`${label}: back to 100%`}>{value}%</button>
      <button type="button" onClick={() => set(Math.min(max, value + 10))} disabled={value >= max} aria-label={`${label} bigger: ${title}`}>+</button>
    </span>
  );
}

/** ⬌ box size, Aa text size, and ▾ for one box. */
function BoxTools({ title, pref, update, noSize, setText }: { title: string; pref: BoxPref; update: (p: BoxPref) => void; noSize?: boolean; setText?: (v: number) => void }) {
  return (
    <span className="hb-tools">
      {!pref.closed ? (
        <>
          {noSize ? null : <Stepper label="Box size" icon="⬌" title={title} value={pref.size || 100} min={50} max={250} set={(v) => update({ size: v })} />}
          <Stepper label="Text size" icon="Aa" title={title} value={textOf(pref)} min={70} max={200} set={setText || ((v) => update({ text: v }))} />
        </>
      ) : null}
      <button type="button" className="hb-fold" onClick={() => update({ closed: !pref.closed })} aria-expanded={!pref.closed} aria-label={`${pref.closed ? "Open" : "Collapse"} ${title}`} title={pref.closed ? "Open" : "Collapse"}>
        {pref.closed ? "▸" : "▾"}
      </button>
    </span>
  );
}

/** Text size only: zoom the words, and widen the inside by the same amount so it still fits the box exactly. */
const textStyle = (t: number): CSSProperties | undefined => (t !== 100 ? { zoom: t / 100, width: `${10000 / t}%` } : undefined);

/**
 * Text size never moves the box: at 100% we keep measuring the box's height; the first step away from 100
 * saves that height (as px at box size 100), and from then on the box holds it and the words scroll inside.
 * Only Box size changes the box (its width share, and this held height).
 */
function useHeldHeight<T extends HTMLElement = HTMLDivElement>(pref: BoxPref, update: (p: BoxPref) => void) {
  const ref = useRef<T>(null);
  const natural = useRef(0);
  const text = textOf(pref);
  const scale = (pref.size || 100) / 100;
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || text !== 100) return;
    const read = () => (natural.current = el.getBoundingClientRect().height / scale);
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, [text, scale]);
  const setText = (v: number) => update(text === 100 && v !== 100 ? { text: v, h: Math.round(natural.current) || undefined } : { text: v });
  const held = text !== 100 && pref.h ? Math.round(pref.h * scale) : null;
  return { ref, setText, held };
}

function Panel({ title, icon, accent, meta, onOpen, className = "", children }: { title: string; icon: string; accent: string; meta?: ReactNode; onOpen?: () => void; className?: string; children: ReactNode }) {
  const [pref, update] = useBoxPref(title);
  const { ref, setText, held } = useHeldHeight<HTMLElement>(pref, update);
  return (
    <section ref={ref} className={`hb-panel ${className}${pref.closed ? " is-closed" : ""}${held ? " is-held" : ""}`} style={{ "--acc": accent, ...(held ? { height: held } : {}), ...(pref.size ? { "--grow": pref.size / 100 } : {}) } as CSSProperties}>
      <header className="hb-head">
        <button type="button" className="hb-title" onClick={onOpen} title={`Open ${title}`}>
          <span className="hb-chip" aria-hidden="true">{icon}</span>
          {title}
        </button>
        {meta != null && !pref.closed ? <span className="hb-meta">{meta}</span> : null}
        <BoxTools title={title} pref={pref} update={update} setText={setText} />
      </header>
      {pref.closed ? null : (
        <div className="hb-hold">
          <div className="hb-body" style={textStyle(textOf(pref))}>{children}</div>
        </div>
      )}
    </section>
  );
}

/**
 * Nutrition | Fitness | Marvel line up like Daily Rhythm: each box is Habits → Tool → Goals, and each row gets
 * the height of the tallest of the three, so the rows start at the same line. Off when the boxes stack.
 */
function useAlignedRows() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const box = ref.current;
    if (!box) return;
    let raf = 0;
    const run = () => {
      raf = 0;
      const panels = [...box.children] as HTMLElement[];
      const tops = new Set(panels.map((p) => Math.round(p.getBoundingClientRect().top)));
      const lined = panels.length > 1 && tops.size === 1;
      const rows = new Map<string, HTMLElement[]>();
      for (const z of box.querySelectorAll<HTMLElement>(".hb-zone[data-row]")) rows.set(z.dataset.row || "", [...(rows.get(z.dataset.row || "") || []), z]);
      const zoomOf = (z: HTMLElement) => (z as HTMLElement & { currentCSSZoom?: number }).currentCSSZoom || 1;
      for (const list of rows.values()) {
        // Natural height = content + the row's own padding and top line (min-height counts them too).
        const natural = (z: HTMLElement) => {
          const cs = getComputedStyle(z);
          const edge = parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom) + parseFloat(cs.borderTopWidth) + parseFloat(cs.borderBottomWidth);
          return ((z.firstElementChild as HTMLElement | null)?.getBoundingClientRect().height || 0) + edge * zoomOf(z);
        };
        const tall = Math.max(...list.map(natural));
        for (const z of list) z.style.minHeight = lined && tall ? `${Math.ceil(tall / zoomOf(z))}px` : "";
      }
    };
    const kick = () => {
      if (!raf) raf = requestAnimationFrame(run);
    };
    const ro = new ResizeObserver(kick);
    const watch = () => {
      ro.disconnect();
      ro.observe(box);
      for (const e of box.querySelectorAll(".hb-zone-in")) ro.observe(e);
      kick();
    };
    const mo = new MutationObserver(watch);
    mo.observe(box, { childList: true, subtree: true });
    watch();
    return () => {
      ro.disconnect();
      mo.disconnect();
      if (raf) cancelAnimationFrame(raf);
    };
  }, []);
  return ref;
}

/* ── Sky clock ── */
function SkyClock({ now, events }: { now: Date; events: CalEvent[] }) {
  const [pref, update] = useBoxPref("Sky clock");
  const { ref: skyRef, held: skyHeld, setText: skyText } = useHeldHeight<HTMLElement>(pref, update);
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
    <section ref={skyRef} className={`hb-panel hb-sky${pref.closed ? " is-closed" : ""}${skyHeld ? " is-held" : ""}`} data-phase={phase} style={{ ...(skyHeld ? { height: skyHeld } : {}), ...(pref.size ? { "--grow": pref.size / 100 } : {}), ...(textOf(pref) !== 100 ? { "--tz": textOf(pref) / 100 } : {}) } as CSSProperties}>
      <div className="hb-stars" aria-hidden="true" />
      <div className="hb-sky-top">
        <span className="hb-greet">{greet(now.getHours())}, Randy</span>
        <BoxTools title="Sky clock" pref={pref} update={update} setText={skyText} />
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
    <Panel title="Countdown" icon="⏳" accent="#ff8fb1" meta="⏳ any calendar event to add it" onOpen={onOpen} className="hb-count">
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
    <Panel title="Money" icon="💰" accent="#f5b942" meta={late.length ? `${late.length} late · ${usd(sum(late))}` : "Nothing late"} onOpen={onOpen} className="hb-money">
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
              <i className="hb-card-dot" style={{ background: color }} aria-hidden="true" />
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
  const trioRef = useAlignedRows();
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

  const fullscreen = () => {
    const el = document.getElementById("sk-board");
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    else el?.requestFullscreen?.().catch(() => {});
  };

  return (
    <div id="sk-board" className="hb hb-v4 hb-v5 hb-v6">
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
            <div className="hb-top">
              <SkyClock now={now} events={today} />
              <div className="hb-stack-col">
                <Panel title="Short-term focus" icon="🎯" accent="#b48cff" meta={focusItems.length ? `${focusItems.length} open · ${focusAvg}% avg` : undefined} onOpen={() => openTab("focus")} className="hb-focus">
                  <CardGrid items={focusItems} now={now} empty="Nothing in focus." color="#b48cff" onOpen={() => openTab("focus")} />
                </Panel>
                <Panel title="Goals" icon="🏔️" accent="#7be0a6" meta={goalItems.length ? `${goalItems.length} ongoing · ${goalAvg}% avg` : undefined} onOpen={() => openTab("goals")} className="hb-goals">
                  <CardGrid items={goalItems} now={now} empty="No ongoing goals yet." color="#7be0a6" onOpen={() => openTab("goals")} />
                </Panel>
              </div>
              <MoneyBox bills={bills} now={now} onOpen={() => openTab("money")} />
            </div>
            <div className="hb-pair hb-pair-rest">
              {part.rest}
              <div className="hb-stack-col">
                <Countdowns now={now} onOpen={() => openTab("calendar")} />
              </div>
            </div>
            <div className="hb-trio" ref={trioRef}>
              {part.nut}
              {part.fit}
              {part.mvl}
            </div>
            <Panel title="Next 7 days" icon="🗓️" accent="#5fd4e6" meta={`${week.reduce((s, d) => s + d.items.length, 0)} events`} onOpen={() => openTab("calendar")} className="hb-week">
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

      <button type="button" className="hb-fs" onClick={fullscreen} title="Fill the whole screen (Esc to leave)">
        ⤢ Full screen
      </button>
    </div>
  );
}
