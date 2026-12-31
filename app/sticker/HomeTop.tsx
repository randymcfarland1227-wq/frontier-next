"use client";

import { describe, useWeather } from "../../lib/weather";
import { useEffect, useState } from "react";
import type { SourceId, SourceSnapshot, SpaceId, TaskItem } from "../../lib/types";
import type { CompletionLedger, CompletionStats } from "../../lib/completions";
import {
  eventStart,
  onDay,
  type BillDue,
  type ScheduleSnapshot,
} from "../../lib/schedule";
import { briefParts, useBrief } from "../components/DailyBrief";
import { useTickTickDay } from "../components/TickTickRings";
import { reveal } from "./kit";
import { Icon, type IconName } from "./Icon";
import { DayLine } from "./DayLine";
import { useFold } from "../components/Collapsible";
import { MotivateButton } from "./Motivate";
import { DirectionReadout } from "./Direction";
import { DoneTodayPop, HabitsTasksPop, NeedsYouPop, OpenPop, type OpenSite } from "./HeaderPops";
import type { useShortTermFocus } from "../components/FocusSection";
import { useThemePack } from "../components/ThemeScene";
import { AirToGround, Dsky, SkyWindow } from "./LiftoffBits";
import { CamelotWindow } from "./CamelotBits";
import { MageWindow, Spell } from "./MagicianBits";

const time = (d: Date) =>
  d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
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
                <b className="sk-figure"><Dsky>{`${pc}%`}</Dsky></b>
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
      data-lit={figure > 0 ? "" : undefined}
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
        <Dsky>{figure.toLocaleString()}</Dsky>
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
  openLists,
  enter,
  focus,
  onFocusPress,
  onGoalsPress,
  onCompleteTask,
}: {
  snapshots: Record<SourceId, SourceSnapshot>;
  bills: BillDue[];
  stats: CompletionStats;
  ledger: CompletionLedger;
  schedule: ScheduleSnapshot | null;
  openTotal: number;
  openSites: number;
  /** Each site's open to-dos (count = the site card's number), for the Open pop-out */
  openLists: OpenSite[];
  /** Today's List count and opener: no longer shown here (Motivate took the button's spot). */
  unfinished?: number;
  openFocus?: () => void;
  enter: (id: SpaceId) => void;
  /** Short-term focus, goals and projects (one shared record) for the Direction readout */
  focus: ReturnType<typeof useShortTermFocus>;
  /** Opens Today's Short-term focus tab */
  onFocusPress: () => void;
  /** Opens Today's Goals tab */
  onGoalsPress: () => void;
  /** Completes a task or checks in a habit (same path as Home's other TickTick checks). */
  onCompleteTask?: (source: SourceId, task: TaskItem) => void;
}) {
  const [collapsed, toggle] = useFold("hero");
  const now = useNow();
  // Needs You / Done Today / Open open a pop-out (like Direction) instead of scrolling the page.
  const [pop, setPop] = useState<"needs" | "done" | "open" | "habits" | null>(null);
  const closePop = () => setPop(null);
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

  // Mission liftoff: the next event as a launch countdown beside the date
  const pack = useThemePack();
  const tMinus = (() => {
    if (pack !== "liftoff" || !next) return null;
    const m = Math.max(0, Math.round((+eventStart(next) - +now) / 60000));
    return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
  })();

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
          <button
            type="button"
            className="sk-hero-rings tone-habit"
            onClick={() => setPop("habits")}
            title={`TickTick today — habits ${habitsLogged}/${habitsTotal} · tasks ${tasksLogged}/${tasksTotal} — opens a quick view of each`}
          >
            {[
              { label: "Habits", done: habitsLogged, total: habitsTotal },
              { label: "Tasks", done: tasksLogged, total: tasksTotal },
            ].map((p) => {
              const pc = p.total ? Math.round((p.done / p.total) * 100) : 0;
              return (
                <span key={p.label} className="sk-hero-ring" title={`${p.label} · ${p.done}/${p.total}`}>
                  <span
                    className="sk-pie"
                    role="img"
                    aria-label={`${pc}% of ${p.label.toLowerCase()} done`}
                    style={{ "--pc": `${pc}%` } as React.CSSProperties}
                  />
                  <b>{pc}%</b>
                </span>
              );
            })}
          </button>
          <div className="sk-hero-bar-right">
            <MotivateButton className="sk-hero-today" />
          </div>
        </header>
        {pop === "habits" ? (
          <HabitsTasksPop
            openHabits={openHabitItems}
            openTasks={openTaskSorted}
            habitsLogged={habitsLogged}
            tasksLogged={tasksLogged}
            complete={onCompleteTask ? (t) => onCompleteTask("ticktick", t) : undefined}
            openTickTick={() => enter("ticktick")}
            onClose={closePop}
          />
        ) : null}
      </div>
    );
  }

  return (
    <div className="sk-hero">
      <SkyWindow kind="header" />
      <CamelotWindow done={tasksLogged} total={tasksTotal} />
      <MageWindow />
      <header className="sk-top">
        <div>
          <p className="sk-greet">{greeting(now)} Randy</p>
          <div className="sk-dateline">
            <h1 className="sk-large">
              <span>{weekday}</span>, {date}
            </h1>
            <WeatherChip />
            {tMinus && next ? (
              <span className="ml-tminus" title={`Next: ${next.title} at ${time(eventStart(next))}`}>
                <i>T–</i>
                <b>{tMinus}</b> <span className="ml-tm-t">{next.title}</span>
              </span>
            ) : null}
          </div>
          {pack === "liftoff" ? (
            <div className="ml-status">
              <p className="sk-status">{status}</p>
              <AirToGround />
            </div>
          ) : (
            <>
              <p className="sk-status">{status}</p>
              <Spell />
            </>
          )}
        </div>
        <DayLine now={now} />
        <div className="sk-hero-actions">
          <MotivateButton />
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
          onPress={() => setPop("needs")}
          hint="Mail, role replies, sales and money waiting on you — opens a quick view of each one"
        />
        <Readout
          tone="done"
          icon="checks"
          label="Done Today"
          figure={stats.today}
          note={`${stats.last7} in 7 days · about ${Math.round(stats.last7 / 7)} a day`}
          onPress={() => setPop("done")}
          hint="Real completions recorded today, across every site — opens a quick view of what you finished"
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
          onPress={() => setPop("open")}
          hint={`Open to-dos across every site (each card's number)${overdue ? `; ${overdue} of them overdue in TickTick` : ""} — opens a quick view by site`}
        />
        <DirectionReadout focus={focus} openFocus={onFocusPress} openGoals={onGoalsPress} />
        <SplitReadout
          icon="repeat"
          onPress={() => setPop("habits")}
          onComplete={onCompleteTask ? (t) => onCompleteTask("ticktick", t) : undefined}
          hint={`TickTick today — habits: ${day.habitsDone} done · ${day.skippedHabits} skipped · ${openHabits} open. Tasks: ${day.tasksDone} done · ${day.wontDoTasks} won't do · ${openTasks} open — opens a quick view of each`}
          parts={[
            { label: "Habits", done: habitsLogged, total: habitsTotal, open: openHabitItems },
            { label: "Tasks", done: tasksLogged, total: tasksTotal, open: openTaskSorted },
          ]}
        />
      </section>
      {pop === "needs" ? <NeedsYouPop brief={brief} enter={enter} openBrief={() => reveal("brief")} onClose={closePop} /> : null}
      {pop === "done" ? <DoneTodayPop ledger={ledger} enter={enter} openReview={() => reveal("review")} onClose={closePop} /> : null}
      {pop === "open" ? <OpenPop sites={openLists} enter={enter} openSites={() => reveal("priority")} onClose={closePop} /> : null}
      {pop === "habits" ? (
        <HabitsTasksPop
          openHabits={openHabitItems}
          openTasks={openTaskSorted}
          habitsLogged={habitsLogged}
          tasksLogged={tasksLogged}
          complete={onCompleteTask ? (t) => onCompleteTask("ticktick", t) : undefined}
          openTickTick={() => enter("ticktick")}
          onClose={closePop}
        />
      ) : null}
    </div>
  );
}
