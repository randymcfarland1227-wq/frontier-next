"use client";

/**
 * Today › Dashboard under Mission liftoff: the real Mission Operations Control Room in Houston (NASA S69-40301,
 * 24 July 1969) with its wall screens running your day, in place of the drawn worlds the other looks use.
 *  - left wall screen: today's flight plan (focus items, cyan on black like the real one; finished lines in gold)
 *  - centre screen (the projection-blue one): one board per act, every 16 seconds: stages fired on a Saturn V drawn
 *    to scale, this week's trajectory, propellant (bills due), distance to the Moon (goals), CAPCOM (next event)
 *  - TV screen: a feed that follows the time of day (the pad at dawn, liftoff at midday, the flight plan in the
 *    afternoon, Earthrise in the evening)
 *  - the two event-timer windows: elapsed time since the day began (GET) and T-minus to the next event.
 * The screens are measured on the photo and mapped onto it in perspective (CSS matrix3d). Tapping a screen or the
 * caption opens the part of Life Hub it reads from.
 */

import { memo, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import type { Slot } from "./scenes/world";
import { liftoffUrl } from "../sticker/liftoffScene";

export type MissionData = {
  flight: { title: string; pct: number | null; done: boolean }[];
  weekStops: number;
  money: { name: string; amount: number; due: string }[];
  goals: { pct: number; n: number };
  next: { title: string; at: number } | null;
  lines: Record<Slot, string>;
  open: Record<Slot, () => void>;
};

const ROOM = { w: 2308, top: 170 };
type Quad = [[number, number], [number, number], [number, number], [number, number]];
const SCREENS: Record<"left" | "center" | "tv" | "get" | "next", { w: number; h: number; q: Quad }> = {
  left: { w: 680, h: 360, q: [[308, 355], [984, 348], [996, 690], [312, 740]] },
  center: { w: 340, h: 340, q: [[982, 350], [1322, 336], [1332, 662], [1005, 690]] },
  tv: { w: 320, h: 262, q: [[1328, 327], [1640, 318], [1650, 582], [1335, 586]] },
  get: { w: 230, h: 70, q: [[556, 258], [784, 256], [784, 332], [556, 334]] },
  next: { w: 214, h: 70, q: [[1216, 264], [1430, 262], [1430, 330], [1216, 332]] },
};

/** A w×h rectangle mapped onto four points: the homography written as a CSS matrix3d. */
function quadMatrix(w: number, h: number, q: Quad) {
  const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = q;
  const dx1 = x1 - x2, dx2 = x3 - x2, dy1 = y1 - y2, dy2 = y3 - y2, sx = x0 - x1 + x2 - x3, sy = y0 - y1 + y2 - y3;
  const den = dx1 * dy2 - dx2 * dy1;
  const g = (sx * dy2 - dx2 * sy) / den, hh = (dx1 * sy - sx * dy1) / den;
  const a = x1 - x0 + g * x1, b = x3 - x0 + hh * x3, c = x0, d = y1 - y0 + g * y1, e = y3 - y0 + hh * y3, f = y0;
  return `matrix3d(${a / w},${d / w},0,${g / w},${b / h},${e / h},0,${hh / h},0,0,1,0,${c},${f},0,1)`;
}

const FEEDS = [
  { id: "pad", file: "liftoff-tv-pad.webp", label: "PAD 39A · T-MINUS" },
  { id: "liftoff", file: "liftoff-tv-liftoff.webp", label: "LIFTOFF · 9:32 AM" },
  { id: "coast", file: "liftoff-tv-flightplan.webp", label: "TRANSLUNAR COAST" },
  { id: "earthrise", file: "liftoff-tv-earthrise.webp", label: "EARTHRISE · APOLLO 8" },
];
const feedFor = (h: number) => (h >= 5 && h < 11 ? 0 : h >= 11 && h < 15 ? 1 : h >= 15 && h < 19 ? 2 : 3);

const ROLE: Record<Slot, { name: string; verb: string }> = {
  focus: { name: "Flight plan", verb: "stages fired as you finish" },
  week: { name: "Trajectory", verb: "this week, mark by mark" },
  money: { name: "Propellant", verb: "what's due this week" },
  goals: { name: "Destination", verb: "how far to the Moon" },
  next: { name: "CAPCOM", verb: "the next event" },
};
const SLOTS: Slot[] = ["focus", "week", "money", "goals", "next"];
const ACT_MS = 16000;

const clock = (s: number) => {
  s = Math.max(0, Math.floor(s));
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(Math.floor(s / 3600))}:${p(Math.floor((s % 3600) / 60))}:${p(s % 60)}`;
};

/** The Saturn V to scale (metres): S-IC 42, S-II 24.8, S-IVB 20, CSM with the escape tower; lit stages fill gold. */
function Saturn({ lit }: { lit: number }) {
  const stages: [string, number, number, number, number][] = [["S-IC", 0, 42, 10.1, 10.1], ["S-II", 42, 66.8, 10.1, 10.1], ["S-IVB", 66.8, 87, 6.6, 6.6], ["CSM", 87, 98, 6.6, 3.9]];
  const sx = 2.6, cx = 70, y = (m: number) => 290 - m * 2.5;
  return (
    <svg viewBox="0 0 300 310" aria-hidden="true">
      {stages.map(([n, a, b, wa, wb], i) => {
        const on = i < lit;
        return (
          <g key={n}>
            <path d={`M${cx - (wa * sx) / 2} ${y(a)}H${cx + (wa * sx) / 2}L${cx + (wb * sx) / 2} ${y(b)}H${cx - (wb * sx) / 2}Z`} className={on ? "on" : ""} />
            <text x={cx + 26} y={(y(a) + y(b)) / 2 + 4} className={on ? "on" : ""}>{n}{on ? " · FIRED" : ""}</text>
          </g>
        );
      })}
      <path d={`M${cx} ${y(98)}V${y(110.6)}`} className="tower" />
      {[-2, -1, 0, 1, 2].map((i) => <path key={i} d={`M${cx + i * 9 - 3} ${y(0)}l-2 9h10l-2-9`} className={lit > 0 ? "on" : ""} />)}
    </svg>
  );
}

function Board({ slot, d, now }: { slot: Slot; d: MissionData; now: number }) {
  if (slot === "focus") {
    const done = d.flight.filter((f) => f.done).length, n = d.flight.length;
    return (
      <>
        <p className="mlw-k">STAGES FIRED</p>
        <p className="mlw-big">{done}<small>/{n}</small></p>
        <Saturn lit={n ? Math.round((done / n) * 4) : 0} />
      </>
    );
  }
  if (slot === "week") {
    const days = ["MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"], today = (new Date(now).getDay() + 6) % 7;
    return (
      <>
        <p className="mlw-k">TRAJECTORY · {d.weekStops} STOPS THIS WEEK</p>
        <svg viewBox="0 0 340 280" className="mlw-arc" aria-hidden="true">
          <path d="M40 250H300" className="hz" />
          <path d="M60 250A110 110 0 0 1 280 250" className="moon" />
          {days.map((n, i) => {
            const a = Math.PI * (1 - i / 6), x = 170 + Math.cos(a) * 130, yy = 250 - Math.sin(a) * 130;
            return (
              <g key={n} className={i < today ? "past" : i === today ? "now" : ""}>
                <line x1="170" y1="250" x2={x} y2={yy} />
                <circle cx={x} cy={yy} r={i === today ? 7 : 4} />
                <text x={x} y={yy - 12}>{n}</text>
              </g>
            );
          })}
          <text x="170" y="272" className="lbl">MARK NO. {today + 1}</text>
        </svg>
      </>
    );
  }
  if (slot === "money") {
    const max = Math.max(1, ...d.money.map((m) => m.amount));
    const total = d.money.reduce((s, m) => s + m.amount, 0);
    return (
      <>
        <p className="mlw-k">PROPELLANT · {d.money.length ? `${d.money.length} DUE` : "NOTHING DUE"}</p>
        <div className="mlw-fuel">
          {d.money.slice(0, 4).map((m) => (
            <div key={m.name + m.due}>
              <span>{m.name}</span>
              <i style={{ "--w": `${Math.round((m.amount / max) * 100)}%` } as CSSProperties} />
              <b>${Math.round(m.amount).toLocaleString()}</b>
              <em>{m.due}</em>
            </div>
          ))}
        </div>
        {d.money.length ? <p className="mlw-sum">TOTAL ${Math.round(total).toLocaleString()}</p> : null}
      </>
    );
  }
  if (slot === "goals") {
    const km = Math.round(384400 * d.goals.pct);
    return (
      <>
        <p className="mlw-k">DISTANCE TO THE MOON</p>
        <p className="mlw-big">{Math.round(d.goals.pct * 100)}<small>%</small></p>
        <div className="mlw-way"><span>EARTH</span><i style={{ "--w": `${d.goals.pct * 100}%` } as CSSProperties} /><span>MOON</span></div>
        <p className="mlw-sum">{km.toLocaleString()} OF 384,400 KM · {d.goals.n} GOALS</p>
      </>
    );
  }
  return (
    <>
      <p className="mlw-k">CAPCOM · NEXT EVENT</p>
      <p className="mlw-big mlw-t">{d.next ? `T–${clock((d.next.at - now) / 1000)}` : "—"}</p>
      <p className="mlw-sum">{d.next ? d.next.title : "No more events today"}</p>
    </>
  );
}

function Room({ data }: { data: MissionData }) {
  const room = useRef<HTMLDivElement>(null);
  const [k, setK] = useState(0);
  const [idx, setIdx] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const feed = FEEDS[feedFor(new Date(now).getHours())];

  useEffect(() => {
    const el = room.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setK(el.clientWidth / ROOM.w));
    ro.observe(el);
    setK(el.clientWidth / ROOM.w);
    return () => ro.disconnect();
  }, []);
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, []);
  useEffect(() => {
    const t = window.setInterval(() => setIdx((i) => (i + 1) % SLOTS.length), ACT_MS);
    return () => window.clearInterval(t);
  }, [idx]);

  const slot = SLOTS[idx];
  const place = useMemo(() => {
    const out = {} as Record<keyof typeof SCREENS, CSSProperties>;
    for (const [id, S] of Object.entries(SCREENS) as [keyof typeof SCREENS, (typeof SCREENS)["left"]][]) {
      const q = S.q.map(([x, y]) => [x * k, (y - ROOM.top) * k]) as Quad;
      out[id] = { width: S.w, height: S.h, transform: quadMatrix(S.w, S.h, q) };
    }
    return out;
  }, [k]);
  const start = new Date(now);
  start.setHours(6, 0, 0, 0);
  if (+start > now) start.setDate(start.getDate() - 1); // before 6 AM the clock still counts the day you're in, not 00:00:00
  const lit = slot === "focus" ? "left" : slot === "next" ? "next" : "center";

  return (
    <div className="ml-mocr" data-feed={feed.id}>
      <div className="ml-room" ref={room}>
        <img className="ml-room-photo" src={liftoffUrl("liftoff-mocr.webp")} alt="" draggable={false} />
        {k ? (
          <>
            <button type="button" className={`ml-scr ml-scr-left${lit === "left" ? " is-lit" : ""}`} style={place.left} onClick={data.open.focus} aria-label={`Flight plan: ${data.lines.focus}`}>
              <div className="mlw-left">
                <p className="mlw-k">FLIGHT PLAN · TODAY</p>
                <ol>
                  {data.flight.slice(0, 6).map((f, i) => (
                    <li key={i} className={f.done ? "is-done" : ""}>
                      <span>{f.done ? "■" : "□"}</span>
                      <em>{f.pct === null ? "--" : `${String(Math.round(f.pct)).padStart(2, " ")}%`}</em>
                      {f.title}
                    </li>
                  ))}
                  {!data.flight.length ? <li><span>□</span><em>--</em>Nothing on the plan yet</li> : null}
                </ol>
              </div>
            </button>
            <button type="button" className={`ml-scr ml-scr-center${lit === "center" ? " is-lit" : ""}`} style={place.center} onClick={data.open[slot]} aria-label={`${ROLE[slot].name}: ${data.lines[slot]}`}>
              <div className="mlw-center" key={slot}><Board slot={slot} d={data} now={now} /></div>
            </button>
            <div className="ml-scr ml-scr-tv" style={place.tv} aria-hidden="true">
              <div className="mlw-tv" key={feed.id}><img src={liftoffUrl(feed.file)} alt="" /><span>{feed.label}</span></div>
            </div>
            <div className="ml-scr ml-scr-clock" style={place.get} aria-hidden="true">
              <div className="mlw-clock"><i>GET</i><b>{clock((now - +start) / 1000)}</b></div>
            </div>
            <button type="button" className={`ml-scr ml-scr-clock${lit === "next" ? " is-lit" : ""}`} style={place.next} onClick={data.open.next} aria-label={data.lines.next}>
              <div className="mlw-clock"><i>T–</i><b>{data.next ? clock((data.next.at - now) / 1000) : "--:--:--"}</b></div>
            </button>
          </>
        ) : null}
        <div className="ml-room-light" />
      </div>
      <button type="button" className="ml-cap" onClick={data.open[slot]} title={`Open: ${data.lines[slot]}`}>
        <span className="ml-cap-text">
          <b>{ROLE[slot].name}</b> <i>{ROLE[slot].verb}</i>
          <span className="ml-cap-line">{data.lines[slot]} →</span>
        </span>
      </button>
      <div className="ml-dots" aria-hidden="true">
        {SLOTS.map((s, i) => <span key={s} className={i === idx ? "is-on" : ""} />)}
      </div>
    </div>
  );
}

/** The board re-renders every second for its own clock; only re-render the room when its numbers change. */
export const MissionControl = memo(
  Room,
  (a, b) => JSON.stringify({ ...a.data, open: 0 }) === JSON.stringify({ ...b.data, open: 0 }),
);
