"use client";

import { describe, useWeather } from "../../lib/weather";
import { useEffect, useState } from "react";
import type { SourceId, SourceSnapshot, SpaceId, TaskItem } from "../../lib/types";
import type { CompletionLedger, CompletionStats } from "../../lib/completions";
import {
  eventEnd,
  eventStart,
  onDay,
  type BillDue,
  type CalEvent,
  type ScheduleSnapshot,
} from "../../lib/schedule";
import { briefParts, useBrief } from "../components/DailyBrief";
import { useTickTickDay } from "../components/TickTickRings";
import { reveal } from "./kit";
import { Icon, type IconName } from "./Icon";
import { sunTimes, towsonHours, towsonTime } from "../../lib/sun";
import { useFold } from "../components/Collapsible";

const DAY_START = 6;
const DAY_HOURS = 18;
const time = (d: Date) =>
  d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
const pct = (d: Date) =>
  Math.min(
    100,
    Math.max(
      0,
      ((d.getHours() + d.getMinutes() / 60 - DAY_START) / DAY_HOURS) * 100,
    ),
  );
/** 6 AM–noon morning, noon–6:30 PM afternoon, the rest night. */
const greeting = (d: Date) => {
  const h = d.getHours() + d.getMinutes() / 60;
  return h >= 6 && h < 12
    ? "Good Morning"
    : h >= 12 && h < 18.5
      ? "Good Afternoon"
      : "Goodnight";
};
const plural = (n: number, one: string, many: string) =>
  `${n} ${n === 1 ? one : many}`;

/** Re-render each minute so "now" and "in 18 min" stay true. */
function useNow() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(t);
  }, []);
  return now;
}

/**
 * One sticker, two halves: habits and tasks, each with how much of today is marked or done.
 * Hovering a half shows what's still open; each row has its own check, so an item can be
 * completed right there without leaving Home. Anywhere else on the sticker opens TickTick.
 */
function SplitReadout({
  icon,
  parts,
  onPress,
  onComplete,
  hint,
}: {
  icon: IconName;
  parts: { label: string; done: number; total: number; open: TaskItem[] }[];
  onPress: () => void;
  onComplete?: (task: TaskItem) => void;
  hint: string;
}) {
  return (
    <div
      role="button"
      tabIndex={0}
      className="sk-ro sk-ro-split tone-habit"
      onClick={onPress}
      onKeyDown={(e) => {
        if (e.target !== e.currentTarget || (e.key !== "Enter" && e.key !== " ")) return;
        e.preventDefault();
        onPress();
      }}
      aria-label={hint}
    >
      <span className="sk-ro-top">
        <span>
          <Icon name={icon} />
          Habits &amp; Tasks
        </span>
        <Icon name="chevron" className="sk-ro-chev" />
      </span>
      <span className="sk-ro-halves">
        {parts.map((p) => {
          const pc = p.total ? Math.round((p.done / p.total) * 100) : 0;
          const habit = p.label === "Habits";
          return (
            <span key={p.label} className="sk-ro-half">
              <span className="sk-pie-row">
                <span
                  className="sk-pie"
                  role="img"
                  aria-label={`${pc}% of ${p.label.toLowerCase()} done`}
                  style={{ "--pc": `${pc}%` } as React.CSSProperties}
                />
                <b className="sk-figure">{pc}%</b>
              </span>
              <small className="sk-pie-count">
                {p.label} · {p.done}/{p.total}
              </small>
              {/* Hover / focus: what's still open in this half, each with its own check. Clicks
                  inside never open TickTick. */}
              <span
                className="sk-ro-openpop"
                role="group"
                aria-label={`Open ${p.label.toLowerCase()}`}
                onClick={(e) => e.stopPropagation()}
                onKeyDown={(e) => e.stopPropagation()}
              >
                <b>
                  {p.open.length ? `${p.open.length} open ${p.label.toLowerCase()}` : `All ${p.label.toLowerCase()} done`}
                </b>
                {p.open.length ? (
                  <span className="sk-ro-openlist">
                    {p.open.slice(0, 12).map((t) => (
                      <span key={t.id} className="sk-ro-openrow">
                        {onComplete ? (
                          <button
                            type="button"
                            className="sk-ro-check"
                            onClick={() => onComplete(t)}
                            aria-label={`${habit ? "Check in" : "Complete"}: ${t.title}`}
                            title={habit ? "Check in" : "Complete"}
                          >
                            <Icon name="check" size={10} />
                          </button>
                        ) : (
                          <i className="sk-ro-dot" aria-hidden="true" />
                        )}
                        <span>{t.title}</span>
                      </span>
                    ))}
                    {p.open.length > 12 ? <i>+{p.open.length - 12} more</i> : null}
                  </span>
                ) : null}
              </span>
            </span>
          );
        })}
      </span>
    </div>
  );
}

function Readout({
  tone,
  icon,
  label,
  figure,
  of,
  note,
  meter,
  onPress,
  hint,
}: {
  tone: string;
  icon: IconName;
  label: string;
  figure: number;
  of?: string;
  note?: string;
  meter?: number;
  onPress: () => void;
  hint: string;
}) {
  return (
    <button
      type="button"
      className={`sk-ro tone-${tone}`}
      onClick={onPress}
      title={hint}
    >
      <span className="sk-ro-top">
        <span>
          <Icon name={icon} />
          {label}
        </span>
        <Icon name="chevron" className="sk-ro-chev" />
      </span>
      <b className="sk-figure">
        {figure.toLocaleString()}
        {of ? <small>{of}</small> : null}
      </b>
      {meter !== undefined ? (
        <span className="sk-meter" aria-hidden="true">
          <i style={{ width: `${Math.round(meter * 100)}%` }} />
        </span>
      ) : (
        <span className="sk-ro-note">{note}</span>
      )}
    </button>
  );
}

/** The day as a strip from 6 AM to midnight: what's past, where now is, and today's events. */
function DayRibbon({ events, now }: { events: CalEvent[]; now: Date }) {
  const timed = events
    .filter((e) => !e.allDay && e.start.length > 10)
    .sort((a, b) => a.start.localeCompare(b.start));
  const allDay = events.filter((e) => e.allDay || e.start.length <= 10);
  const next = timed.find((e) => eventStart(e) > now);
  const mins = next
    ? Math.round((eventStart(next).getTime() - now.getTime()) / 60000)
    : 0;
  const lastEnd = timed.length
    ? timed
        .map(eventEnd)
        .sort((a, b) => a.getTime() - b.getTime())
        .at(-1)!
    : null;
  const headline = next
    ? `Next: ${next.title} ${mins <= 60 ? `in ${mins} min` : `at ${time(eventStart(next))}`}`
    : "Nothing else on the calendar today";
  const side = [
    timed.length ? plural(timed.length, "event", "events") : "No timed events",
    lastEnd && lastEnd > now ? `free after ${time(lastEnd)}` : null,
    allDay.length ? `all day: ${allDay.map((e) => e.title).join(", ")}` : null,
  ].filter(Boolean);
  const nowPct = pct(now);
  const sun = sunTimes(now);
  const riseAt = Math.min(
    100,
    Math.max(0, ((towsonHours(sun.rise) - DAY_START) / DAY_HOURS) * 100),
  );
  const setAt = Math.min(
    100,
    Math.max(0, ((towsonHours(sun.set) - DAY_START) / DAY_HOURS) * 100),
  );
  return (
    <section
      className="sk-ribbon is-compact"
      aria-label="Today's timeline"
      title={side.join(" · ")}
    >
      <div className="sk-rib-top">
        <span className="sk-hl">{headline}</span>
        <span className="sk-sec">{side.join(" · ")}</span>
      </div>
      <div className="sk-track">
        <div
          className="sk-track-day"
          style={{
            left: `${riseAt}%`,
            width: `${Math.max(0, setAt - riseAt)}%`,
          }}
          aria-hidden="true"
        />
        <div className="sk-track-line" />
        <div className="sk-track-past" style={{ width: `${nowPct}%` }} />
        {timed.map((e) => (
          <div
            key={e.id}
            className={`sk-ev${eventEnd(e) < now ? " is-past" : ""}`}
            style={
              {
                left: `${pct(eventStart(e))}%`,
                "--sk-ev": e.color || "var(--sk-sched)",
              } as React.CSSProperties
            }
            title={`${time(eventStart(e))} ${e.title}`}
          >
            <i />
            <span>
              <time>{time(eventStart(e)).replace(/:00(?= )/, "")}</time>
              <span className="sk-ev-name">{e.title}</span>
            </span>
          </div>
        ))}
        <div
          className={`sk-now${nowPct < 8 ? " is-start" : nowPct > 92 ? " is-end" : ""}`}
          style={{ left: `${nowPct}%` }}
        >
          <span>Now {time(now)}</span>
        </div>
      </div>
      <div
        className="sk-sky"
        aria-label={`Towson sunrise ${towsonTime(sun.rise)}, sunset ${towsonTime(sun.set)}`}
      >
        <span
          className="sk-sun"
          style={{ left: `${riseAt}%` }}
          title="Sunrise in Towson, MD"
        >
          <Icon name="sun" />
          <small>{towsonTime(sun.rise)}</small>
        </span>
        <span
          className="sk-moon"
          style={{ left: `${setAt}%` }}
          title="Sunset in Towson, MD"
        >
          <Icon name="moon" />
          <small>{towsonTime(sun.set)}</small>
        </span>
      </div>
      <div className="sk-hours sk-cap" aria-hidden="true">
        <span>6 AM</span>
        <span>9</span>
        <span>Noon</span>
        <span>3 PM</span>
        <span>6</span>
        <span>9</span>
        <span>12 AM</span>
      </div>
    </section>
  );
}

/**
 * Home's top: the day as a Large Title with a one-sentence status, the one prominent action
 * (Update Today), four readout stickers that jump to where each number lives, and the day ribbon.
 */
/** "☀️ 62° · H 66 L 48" after the date; asks for your location once. */
function WeatherChip({ compact = false }: { compact?: boolean }) {
  const { reading, state, retry } = useWeather();
  if (!reading) {
    if (state === "loading" || state === "idle" || compact) return null;
    return (
      <button
        type="button"
        className="sk-weather is-ask"
        onClick={retry}
        title={
          state === "denied"
            ? "Location is blocked for this site — allow it in the browser, then tap"
            : "Couldn't reach the weather — tap to retry"
        }
      >
        {state === "denied" ? "Allow location for weather" : "Weather unavailable · retry"}
      </button>
    );
  }
  const d = describe(reading.code, reading.day);
  return (
    <button
      type="button"
      className={`sk-weather${compact ? " is-compact" : ""}`}
      onClick={retry}
      title={`${d.label} where you are now · H ${reading.high} L ${reading.low} · tap to refresh`}
    >
      <span aria-hidden="true">{d.icon}</span>
      <b>{reading.temp}°</b>
      {compact ? null : (
        <small>
          {d.label} · H {reading.high} L {reading.low}
        </small>
      )}
    </button>
  );
}

export function HomeTop({
  snapshots,
  bills,
  stats,
  ledger,
  schedule,
  openTotal,
  openSites,
  unfinished,
  openFocus,
  enter,
  focusCount,
  onFocusPress,
  onCompleteTask,
}: {
  snapshots: Record<SourceId, SourceSnapshot>;
  bills: BillDue[];
  stats: CompletionStats;
  ledger: CompletionLedger;
  schedule: ScheduleSnapshot | null;
  openTotal: number;
  openSites: number;
  unfinished: number;
  openFocus: () => void;
  enter: (id: SpaceId) => void;
  /** Open items in Today's Short-term focus tab */
  focusCount: number;
  onFocusPress: () => void;
  /** Completes a task or checks in a habit (same path as Home's other TickTick checks). */
  onCompleteTask?: (source: SourceId, task: TaskItem) => void;
}) {
  const [collapsed, toggle] = useFold("hero");
  const now = useNow();
  const brief = useBrief(snapshots, bills);
  const needs = brief.reduce((n, s) => n + s.rows.length, 0);
  const tt = snapshots.ticktick;
  const day = useTickTickDay(ledger);
  // Habits still open: the feed's open habits minus the ones marked skipped / uncompleted today.
  const habitTasks = (tt?.tasks || []).filter((t) => (t.kind === "habit" || t.id.startsWith("habit-")) && t.status !== "done");
  const openHabits = habitTasks.length
    ? habitTasks.filter((t) => !day.offIds.has(t.id)).length
    : Math.max(0, (Number(tt?.metrics?.habits) || 0) - day.skippedHabits);
  const habitsLogged = day.habitsDone + day.skippedHabits;
  const habitsTotal = habitsLogged + openHabits;
  const openHabitItems = habitTasks.filter((t) => !day.offIds.has(t.id));
  const openTaskItems = (tt?.tasks || []).filter(
    (t) =>
      t.status !== "done" && t.kind !== "habit" && !t.id.startsWith("habit-"),
  );
  const openTasks = openTaskItems.length;
  const openTaskSorted = [...openTaskItems].sort((a, b) => (a.due || "9999").localeCompare(b.due || "9999"));
  const tasksLogged = day.tasksDone + day.wontDoTasks;
  const tasksTotal = tasksLogged + openTasks;
  const overdue = Number(tt?.metrics?.overdue) || 0;
  const events = (schedule?.events || []).filter(
    (e) => (e.myStatus === "owner" || e.myStatus === "yes") && onDay(e, now),
  );
  const next = events
    .filter((e) => !e.allDay && e.start.length > 10 && eventStart(e) > now)
    .sort((a, b) => a.start.localeCompare(b.start))[0];

  const weekday = now.toLocaleDateString([], { weekday: "long" });
  const date = now.toLocaleDateString([], { month: "long", day: "numeric" });
  const status = [
    needs
      ? `${plural(needs, "thing needs", "things need")} you.`
      : "Nothing needs a reply from you right now.",
    next ? `Next up: ${next.title} at ${time(eventStart(next))}.` : null,
  ]
    .filter(Boolean)
    .join(" ");

  if (collapsed) {
    return (
      <div className="sk-hero is-collapsed">
        <header className="sk-hero-bar">
          <button
            type="button"
            className="sk-hero-bar-main"
            onClick={toggle}
            aria-expanded={false}
            aria-label="Expand header"
            title="Expand header"
          >
            <Icon name="chevron" size={15} className="sk-hero-chev" />
            <span className="sk-greet sk-hero-greet">{greeting(now)} Randy</span>
            <span className="sk-hero-sep" aria-hidden="true">·</span>
            <span className="sk-hero-date">
              {weekday}, {date}
            </span>
            <span className="sk-hero-sep" aria-hidden="true">·</span>
            <span className="sk-hero-time">{time(now)}</span>
          </button>
          <WeatherChip compact />
          <div className="sk-hero-bar-right">
            <button
              type="button"
              className="sk-btn is-prominent sk-hero-today"
              onClick={openFocus}
              title="Today: what you said you'd do today"
            >
              <Icon name="sparkles" />
              Today&apos;s List
              {unfinished ? (
                <span className="sk-btn-count">{unfinished}</span>
              ) : null}
            </button>
          </div>
        </header>
      </div>
    );
  }

  return (
    <div className="sk-hero">
      <header className="sk-top">
        <div>
          <p className="sk-greet">{greeting(now)} Randy</p>
          <div className="sk-dateline">
            <h1 className="sk-large">
              <span>{weekday}</span>, {date}
            </h1>
            <WeatherChip />
          </div>
          <p className="sk-status">{status}</p>
        </div>
        <DayRibbon events={events} now={now} />
        <div className="sk-hero-actions">
          <button
            type="button"
            className="sk-btn is-prominent"
            onClick={openFocus}
            title="Today: what you said you'd do today"
          >
            <Icon name="sparkles" />
            Today&apos;s List
            {unfinished ? (
              <span className="sk-btn-count">{unfinished}</span>
            ) : null}
          </button>
          <button
            type="button"
            className="sk-hero-fold"
            onClick={toggle}
            aria-expanded={true}
            aria-label="Collapse header"
            title="Collapse header"
          >
            <Icon name="chevronDown" size={16} />
          </button>
        </div>
      </header>

      <section className="sk-readouts" aria-label="Today at a glance">
        <Readout
          tone="needs"
          icon="bell"
          label="Needs You"
          figure={needs}
          note={briefParts(brief).slice(0, 2).join(" · ") || "All clear"}
          onPress={() => reveal("brief")}
          hint="Mail, role replies, sales and money waiting on you — opens the Daily Brief"
        />
        <Readout
          tone="done"
          icon="checks"
          label="Done Today"
          figure={stats.today}
          note={`${stats.last7} in 7 days · about ${Math.round(stats.last7 / 7)} a day`}
          onPress={() => reveal("review")}
          hint="Real completions recorded today, across every site — opens Review"
        />
        <Readout
          tone="open"
          icon="todo"
          label="Open"
          figure={openTotal}
          note={[
            `across ${plural(openSites, "site", "sites")}`,
            overdue ? `${overdue} overdue` : null,
          ]
            .filter(Boolean)
            .join(" · ")}
          onPress={() => reveal("priority")}
          hint={`Open to-dos across every site (each card's number)${overdue ? `; ${overdue} of them overdue in TickTick` : ""} — opens the site rows`}
        />
        <Readout
          tone="focus"
          icon="target"
          label="Short-term Focus"
          figure={focusCount}
          note={focusCount ? "things to focus on now" : "nothing typed in yet"}
          onPress={onFocusPress}
          hint="What needs real attention now and in the next few weeks — opens the Short-term focus tab"
        />
        <SplitReadout
          icon="repeat"
          onPress={() => enter("ticktick")}
          onComplete={onCompleteTask ? (t) => onCompleteTask("ticktick", t) : undefined}
          hint={`TickTick today — habits: ${day.habitsDone} done · ${day.skippedHabits} skipped · ${openHabits} open. Tasks: ${day.tasksDone} done · ${day.wontDoTasks} won't do · ${openTasks} open — opens TickTick`}
          parts={[
            { label: "Habits", done: habitsLogged, total: habitsTotal, open: openHabitItems },
            { label: "Tasks", done: tasksLogged, total: tasksTotal, open: openTaskSorted },
          ]}
        />
      </section>
    </div>
  );
}
