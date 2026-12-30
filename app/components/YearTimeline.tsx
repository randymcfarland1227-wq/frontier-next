"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent as ReactMouseEvent } from "react";
import {
  CATEGORIES, CLOCKS, DAYLIGHT, DAYS, ITEMS, LEAD_IN, LUNATIONS, MONTHS, MONTH_START, PHASE_MARKS, YEAR,
  dateText, daylightFacts, daysUntilYear, pack, phaseFacts, todayIndex,
  type Category, type Fact, type Item, type Lane,
} from "../../lib/year2027";
import { Dialog } from "../sticker/Dialog";
import { Icon } from "../sticker/Icon";
import { SegTabs } from "../sticker/SegTabs";
import "./year-timeline.css";
import { tint } from "../../lib/themeTint";

/**
 * Map › 2027 (Randy, Dec 24): the whole year as one moving bar graph. Categories down the side, dates
 * across. Year fits the screen; Season and Month zoom in and scroll sideways (arrows, Jump to, Today).
 * Tap anything for its pop-out. Chips turn categories on and off. Nothing here is saved.
 */

type Zoom = "year" | "season" | "month";
const ZOOM: Record<Zoom, number> = { year: 1, season: 4, month: 12 };
const BAR_H = 17;
const BAR_GAP = 3;
const PT_H = 22;
const labelPx = (t: string) => t.length * 6.3;

type Pop = { title: string; tone: string; facts: Fact[]; note?: string; you?: string; source?: string };

function useNow() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = window.setInterval(() => setNow(new Date()), 60000);
    return () => window.clearInterval(t);
  }, []);
  return now;
}

const catOf = (lane: Lane["id"]) => CATEGORIES.find((c) => c.lanes.some((l) => l.id === lane))!;
const popOf = (it: Item): Pop => ({ title: it.title, tone: it.tone, facts: it.facts, note: it.note, you: it.you, source: catOf(it.lane).source });

function PackedLane({ items, px, open }: { items: Item[]; px: number; open: (p: Pop) => void }) {
  const width = DAYS * px;
  const rows = useMemo(() => pack(items, px, labelPx), [items, px]);
  const count = Math.max(1, ...[...rows.values()].map((r) => r + 1));
  const rowH = items.some((i) => i.end == null) ? PT_H : BAR_H + BAR_GAP;
  return (
    <div className="yt-track" style={{ height: count * rowH + 4 }}>
      {items.map((it) => {
        const top = (rows.get(it.id) || 0) * rowH + 2;
        const style = { left: it.start * px, top, "--c": tint(it.tone), "--d": `${(it.start / DAYS) * 0.5}s` } as CSSProperties;
        const aria = `${it.title}, ${it.facts[0]?.[1] || ""}`;
        if (it.end == null) {
          return (
            <button key={it.id} type="button" className={`yt-pt${it.start * px + 22 + labelPx(it.label) > width ? " is-flip" : ""}`} style={style} onClick={() => open(popOf(it))} aria-label={aria} title={aria}>
              <i aria-hidden="true">{it.glyph || ""}</i>
              <span>{it.label}</span>
            </button>
          );
        }
        const w = Math.max(3, (it.end - it.start) * px);
        const showText = w >= 22;
        return (
          <button
            key={it.id}
            type="button"
            className={`yt-bar${it.core ? " is-shadowed" : ""}${it.stars ? " is-stars" : ""}`}
            style={{ ...style, width: w, height: BAR_H }}
            onClick={() => open(popOf(it))}
            aria-label={aria}
            title={aria}
          >
            {it.ticks?.map((t) => (
              <i key={t} className="yt-tick" style={{ left: (t - it.start) * px }} aria-hidden="true" />
            ))}
            {it.core ? <b className="yt-core" style={{ left: (it.core[0] - it.start) * px, width: Math.max(2, (it.core[1] - it.core[0]) * px) }} aria-hidden="true" /> : null}
            <span>{showText ? it.label : w >= 12 && it.glyph ? it.glyph : ""}</span>
          </button>
        );
      })}
    </div>
  );
}

function StripLane({ items, px, open }: { items: Item[]; px: number; open: (p: Pop) => void }) {
  return (
    <div className="yt-track is-strip">
      {items.map((it) => {
        const w = Math.max(1, ((it.end ?? it.start) - it.start) * px);
        const text = w >= labelPx(it.label) + 12 ? `${it.glyph} ${it.label}` : w >= 13 ? it.glyph : "";
        return (
          <button
            key={it.id}
            type="button"
            className="yt-seg"
            style={{ left: it.start * px, width: w, "--c": tint(it.tone), "--d": `${(it.start / DAYS) * 0.5}s` } as CSSProperties}
            onClick={() => open(popOf(it))}
            aria-label={`${it.title}, ${it.facts[0][1]}`}
            title={`${it.title} · ${it.facts[0][1]}`}
          >
            {text}
          </button>
        );
      })}
    </div>
  );
}

function PhaseLane({ px, open }: { px: number; open: (p: Pop) => void }) {
  const src = "Worked out with an ephemeris, Eastern time. Full moon names are the traditional ones.";
  const pick = (i: number) => {
    const p = PHASE_MARKS[i];
    const f = phaseFacts(p);
    open({ ...f, tone: p.kind === "full" ? "#f4efe6" : "#8f9bff", source: src });
  };
  return (
    <div className="yt-track is-phase">
      {LEAD_IN ? <span className="yt-wane" style={{ left: 0, width: LEAD_IN.end * px }} aria-hidden="true" /> : null}
      {LUNATIONS.map((l) => (
        <span key={l.newAt}>
          <span className="yt-wax" style={{ left: l.start * px, width: (l.full - l.start) * px }} aria-hidden="true" />
          <span className="yt-wane" style={{ left: l.full * px, width: (Math.min(DAYS, l.end) - l.full) * px }} aria-hidden="true" />
          {(l.end - l.start) * px > labelPx(l.name) ? (
            <span className="yt-moon-name" style={{ left: l.full * px }}>{l.name}</span>
          ) : null}
        </span>
      ))}
      {PHASE_MARKS.map((p, i) =>
        p.day < 0 || p.day >= DAYS ? null : (
          <button
            key={p.at}
            type="button"
            className={`yt-ph is-${p.kind}`}
            style={{ left: p.day * px } as CSSProperties}
            onClick={() => pick(i)}
            aria-label={`${phaseFacts(p).title}, ${dateText(p.at)}`}
            title={`${phaseFacts(p).title} · ${dateText(p.at)}`}
          />
        ),
      )}
    </div>
  );
}

const TOP = 22 * 60; // 10 PM at the top
const BOTTOM = 4 * 60; // 4 AM at the bottom
const yOf = (min: number) => ((TOP - min) / (TOP - BOTTOM)) * 100;

function DaylightLane({ px, open }: { px: number; open: (p: Pop) => void }) {
  const [hover, setHover] = useState<number | null>(null);
  const path = useMemo(() => {
    const up = DAYLIGHT.set.map((m, i) => `${i === 0 ? "M" : "L"}${i + 0.5} ${yOf(m).toFixed(2)}`).join(" ");
    const down = DAYLIGHT.rise.map((m, i) => `L${i + 0.5} ${yOf(m).toFixed(2)}`).reverse().join(" ");
    return `${up} ${down} Z`;
  }, []);
  const at = (e: ReactMouseEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return Math.min(DAYS - 1, Math.max(0, Math.floor((e.clientX - r.left) / px)));
  };
  const dayIso = (i: number) => new Date(Date.UTC(YEAR, 0, 1 + i)).toISOString().slice(0, 10);
  return (
    <div
      className="yt-track is-light"
      onPointerMove={(e) => setHover(at(e))}
      onPointerLeave={() => setHover(null)}
      onClick={(e) => {
        const i = at(e);
        open({ title: `Daylight on ${dateText(dayIso(i))}`, tone: "#ffd86b", facts: daylightFacts(i), note: "Baltimore. The band's bottom edge is sunrise and its top edge is sunset, so the jumps in March and November are the clock changes.", source: CATEGORIES.find((c) => c.id === "light")?.source });
      }}
      role="img"
      aria-label="Sunrise and sunset in Baltimore across 2027"
    >
      <svg viewBox={`0 0 ${DAYS} 100`} preserveAspectRatio="none" aria-hidden="true">
        <defs>
          <linearGradient id="yt-sun" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#ff9e6b" />
            <stop offset=".5" stopColor="#ffd86b" />
            <stop offset="1" stopColor="#ffb35c" />
          </linearGradient>
        </defs>
        <line x1="0" x2={DAYS} y1={yOf(12 * 60)} y2={yOf(12 * 60)} className="yt-noon" vectorEffect="non-scaling-stroke" />
        <path d={path} fill="url(#yt-sun)" className="yt-band" />
      </svg>
      {CLOCKS.map((c) => (
        <span key={c.text} className="yt-clock" style={{ left: c.day * px }}>{c.text}</span>
      ))}
      {hover != null ? (
        <span className="yt-light-read" style={{ left: (hover + 0.5) * px }}>
          <b>{dateText(dayIso(hover))}</b> {daylightFacts(hover).map(([k, v]) => `${k} ${v}`).join(" · ")}
        </span>
      ) : null}
    </div>
  );
}

function JumpPop({ onPick, onClose }: { onPick: (m: number) => void; onClose: () => void }) {
  const chunks = [
    { name: "Winter into spring", months: [0, 1, 2] },
    { name: "Spring into summer", months: [3, 4, 5] },
    { name: "Summer into fall", months: [6, 7, 8] },
    { name: "Fall into winter", months: [9, 10, 11] },
  ];
  return (
    <Dialog label="Jump to a month" onClose={onClose} className="yt-pop yt-jump" backClassName="yt-pop-back">
      <header className="yt-pop-head">
        <h2 className="yt-pop-title">Jump to</h2>
        <button type="button" className="yt-x" onClick={onClose} aria-label="Close">
          <Icon name="close" size={14} />
        </button>
      </header>
      <div className="yt-chunks">
        {chunks.map((c, ci) => (
          <section key={c.name} className="yt-chunk" style={{ "--k": ci } as CSSProperties}>
            <h3>{c.name}</h3>
            <div>
              {c.months.map((m) => (
                <button key={m} type="button" onClick={() => onPick(m)} data-autofocus={m === 0 ? true : undefined}>
                  {MONTHS[m]}
                </button>
              ))}
            </div>
          </section>
        ))}
      </div>
    </Dialog>
  );
}

function ItemPop({ pop, onClose }: { pop: Pop; onClose: () => void }) {
  return (
    <Dialog label={pop.title} onClose={onClose} className="yt-pop" backClassName="yt-pop-back">
      <header className="yt-pop-head">
        <span className="yt-pop-dot" style={{ background: tint(pop.tone), color: tint(pop.tone) }} aria-hidden="true" />
        <h2 className="yt-pop-title">{pop.title}</h2>
        <button type="button" className="yt-x" onClick={onClose} aria-label="Close" data-autofocus>
          <Icon name="close" size={14} />
        </button>
      </header>
      <dl className="yt-facts">
        {pop.facts.map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
      {pop.note ? <p className="yt-pop-note">{pop.note}</p> : null}
      {pop.you ? (
        <div className="yt-you">
          <b>For you</b>
          <p>{pop.you}</p>
        </div>
      ) : null}
      {pop.source ? <p className="yt-pop-src">{pop.source}</p> : null}
    </Dialog>
  );
}

function CategoryBlock({ cat, px, open }: { cat: Category; px: number; open: (p: Pop) => void }) {
  return (
    <div className="yt-cat" style={{ "--cat": tint(cat.tone) } as CSSProperties}>
      <div className="yt-cat-head">
        <div className="yt-lab">
          <b>{cat.name}</b>
          {cat.where ? <small>{cat.where}</small> : null}
        </div>
        <div className="yt-cat-rule" />
      </div>
      {cat.lanes.map((lane) => {
        const items = ITEMS.filter((i) => i.lane === lane.id);
        return (
          <div key={lane.id} className={`yt-lane is-${lane.kind || "pack"}`}>
            <div className="yt-lab" title={lane.hint}>
              <span>{lane.name}</span>
              {lane.hint ? <small>{lane.hint}</small> : null}
            </div>
            {lane.kind === "strip" ? (
              <StripLane items={items} px={px} open={open} />
            ) : lane.kind === "phase" ? (
              <PhaseLane px={px} open={open} />
            ) : lane.kind === "light" ? (
              <DaylightLane px={px} open={open} />
            ) : (
              <PackedLane items={items} px={px} open={open} />
            )}
          </div>
        );
      })}
    </div>
  );
}

export function YearTimeline() {
  const now = useNow();
  const today = todayIndex(now);
  const scroller = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState<Zoom>(() => (typeof window !== "undefined" && window.innerWidth < 900 ? "season" : "year"));
  const [viewW, setViewW] = useState(1200);
  const [labelW, setLabelW] = useState(168);
  const [hidden, setHidden] = useState<Set<string>>(() => new Set());
  const [pop, setPop] = useState<Pop | null>(null);
  const [jump, setJump] = useState(false);
  const pendingCenter = useRef<number | null>(null);
  const measured = useRef(false);

  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    // ResizeObserver also fires once right away, so this is the first measure too.
    const ro = new ResizeObserver(() => {
      const lw = el.clientWidth < 700 ? 104 : 168;
      measured.current = true;
      setLabelW(lw);
      setViewW(Math.max(320, el.clientWidth - lw));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const trackW = viewW * ZOOM[zoom];
  const px = trackW / DAYS;

  // Keep the same day in the middle when zooming, and start on today once 2027 is here.
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    if (pendingCenter.current != null) {
      el.scrollLeft = pendingCenter.current * px - viewW / 2;
      pendingCenter.current = null;
    }
  }, [px, viewW]);
  const started = useRef(false);
  useEffect(() => {
    const el = scroller.current;
    if (!el || started.current || !measured.current) return;
    started.current = true;
    if (today != null && ZOOM[zoom] > 1) el.scrollLeft = today * px - viewW / 3;
  }, [today, px, viewW, zoom]);

  const pickZoom = (z: Zoom) => {
    const el = scroller.current;
    pendingCenter.current = el ? (el.scrollLeft + viewW / 2) / px : 0;
    setZoom(z);
  };
  const go = (day: number) => scroller.current?.scrollTo({ left: day * px - 8, behavior: "smooth" });
  const step = (dir: number) => scroller.current?.scrollBy({ left: dir * viewW * 0.9, behavior: "smooth" });
  const toggle = (id: string) =>
    setHidden((h) => {
      const n = new Set(h);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  const until = daysUntilYear(now);
  const shown = CATEGORIES.filter((c) => !hidden.has(c.id));

  return (
    <div className="yt-view">
      <div className="yt-tools">
        <div className="yt-when">
          <b>{YEAR} at a glance</b>
          <span className={`yt-count${today != null ? " is-live" : ""}`}>
            {today != null ? `Today · ${dateText(new Date(Date.UTC(YEAR, 0, 1 + Math.floor(today))).toISOString().slice(0, 10))}` : until > 0 ? `Starts in ${until} day${until === 1 ? "" : "s"}` : "Looking back"}
          </span>
        </div>
        <div className="yt-chips" role="group" aria-label="Show or hide rows">
          {CATEGORIES.map((c) => (
            <button key={c.id} type="button" className="yt-chip" aria-pressed={!hidden.has(c.id)} onClick={() => toggle(c.id)} style={{ "--cat": tint(c.tone) } as CSSProperties}>
              <i aria-hidden="true" />
              {c.name}
            </button>
          ))}
        </div>
        <div className="yt-nav">
          {ZOOM[zoom] > 1 ? (
            <>
              <button type="button" className="yt-icon" onClick={() => step(-1)} aria-label="Earlier">
                <Icon name="chevron" size={15} />
              </button>
              <button type="button" className="yt-icon is-next" onClick={() => step(1)} aria-label="Later">
                <Icon name="chevron" size={15} />
              </button>
              <button type="button" className="yt-jump-btn" onClick={() => setJump(true)}>Jump to</button>
              {today != null ? <button type="button" className="yt-jump-btn" onClick={() => go(today - 3)}>Today</button> : null}
            </>
          ) : null}
          <SegTabs
            label="Zoom"
            value={zoom}
            onPick={pickZoom}
            className="yt-zoom"
            items={[
              { id: "year", label: "Year" },
              { id: "season", label: "Season" },
              { id: "month", label: "Month" },
            ]}
          />
        </div>
      </div>

      <div className="yt-scroll" ref={scroller} style={{ "--lab": `${labelW}px` } as CSSProperties}>
        <div className="yt-canvas" style={{ width: labelW + trackW }}>
          <div className="yt-months">
            <div className="yt-lab yt-corner">{ZOOM[zoom] > 1 ? "Scroll sideways" : ""}</div>
            <div className="yt-track is-months">
              {MONTHS.map((m, i) => (
                <span key={m} className="yt-month" style={{ left: MONTH_START[i] * px, width: ((MONTH_START[i + 1] ?? DAYS) - MONTH_START[i]) * px }}>
                  {ZOOM[zoom] > 1 ? `${m} ${YEAR}` : m}
                  {ZOOM[zoom] > 1 ? (
                    <span className="yt-ticks" aria-hidden="true">
                      {[8, 15, 22].map((d) => (
                        <em key={d} style={{ left: (d - 1) * px }}>{d}</em>
                      ))}
                    </span>
                  ) : null}
                </span>
              ))}
            </div>
          </div>

          <div className="yt-body">
            <div className="yt-grid" style={{ left: labelW, width: trackW }} aria-hidden="true">
              {MONTH_START.map((d, i) => (
                <span key={i} className={`yt-line${i % 3 === 0 ? " is-q" : ""}`} style={{ left: d * px }} />
              ))}
              {today != null ? (
                <span className="yt-today" style={{ left: today * px }}>
                  <b>Today</b>
                </span>
              ) : null}
            </div>
            {shown.map((c) => (
              <CategoryBlock key={c.id} cat={c} px={px} open={setPop} />
            ))}
            {!shown.length ? <p className="yt-empty">Every row is hidden. Tap a chip above to bring one back.</p> : null}
          </div>
        </div>
      </div>

      <p className="yt-foot">
        Tap any bar, dot or moon for its details. Times are Eastern. Produce dates are Maryland’s typical harvest windows and move with the weather.
      </p>

      {pop ? <ItemPop pop={pop} onClose={() => setPop(null)} /> : null}
      {jump ? (
        <JumpPop
          onClose={() => setJump(false)}
          onPick={(m) => {
            setJump(false);
            go(MONTH_START[m]);
          }}
        />
      ) : null}
    </div>
  );
}
