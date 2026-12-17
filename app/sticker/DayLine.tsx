"use client";

import { eventEnd, eventStart, type CalEvent } from "../../lib/schedule";
import { sunTimes, towsonHours, towsonTime } from "../../lib/sun";
import { Icon } from "./Icon";
import "./dayline.css";

/**
 * Home header's day line: one smooth strip of today, shaded like the sky (night, sunrise glow,
 * daylight, sunset glow, night), with what's already gone dimmed, a glowing "now" playhead, and
 * today's calendar events as blocks sized to how long they run. Above it, one line on what's next
 * and when the sun rises or sets. Hover an event for its time; click it to open it in Google Calendar.
 *
 * The line normally runs 6 AM to midnight. Up before 6 (or an event before 6)? It starts at that
 * hour instead, so "now" is never pinned off the left edge.
 */

const time = (d: Date) => d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
const short = (d: Date) => time(d).replace(/:00(?= )/, "");
const hours = (d: Date) => d.getHours() + d.getMinutes() / 60;
/** "52 min", "1 hr", "3 hr 43 min" */
const span = (mins: number) => {
  const m = Math.max(1, Math.round(mins));
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  const r = m % 60;
  return r ? `${h} hr ${r} min` : `${h} hr`;
};
const hourLabel = (h: number) =>
  h === 0 || h === 24 ? "12 AM" : h === 12 ? "Noon" : h < 12 ? `${h} AM` : `${h - 12} PM`;

export function DayLine({ events, now }: { events: CalEvent[]; now: Date }) {
  const timed = events
    .filter((e) => !e.allDay && e.start.length > 10)
    .sort((a, b) => a.start.localeCompare(b.start));
  const allDay = events.filter((e) => e.allDay || e.start.length <= 10);

  // The window: 6 AM to midnight, opened earlier when you (or an event) are up before 6.
  const earliest = timed.length ? hours(eventStart(timed[0])) : 24;
  const startH = Math.max(0, Math.floor(Math.min(6, hours(now), earliest)));
  const endH = 24;
  const at = (h: number) => Math.min(100, Math.max(0, ((h - startH) / (endH - startH)) * 100));

  const nowAt = at(hours(now));
  const sun = sunTimes(now);
  const riseAt = at(towsonHours(sun.rise));
  const setAt = at(towsonHours(sun.set));

  const current = timed.find((e) => eventStart(e) <= now && eventEnd(e) > now);
  const next = timed.find((e) => eventStart(e) > now);
  const minsTo = (d: Date) => (d.getTime() - now.getTime()) / 60000;

  let headline: string;
  let dot: string | undefined;
  if (current) {
    headline = `Now: ${current.title} until ${short(eventEnd(current))}`;
    dot = current.color;
  } else if (next) {
    const m = minsTo(eventStart(next));
    headline = `Next: ${next.title} ${m <= 90 ? `in ${span(m)}` : `at ${short(eventStart(next))}`}`;
    dot = next.color;
  } else if (timed.length) {
    headline = "Clear for the rest of today";
  } else {
    headline = "Calendar's clear today";
  }
  if (allDay.length && !current) headline += ` · All day: ${allDay.map((e) => e.title).join(", ")}`;

  const sunLine =
    now < sun.rise
      ? { icon: "sun" as const, text: `Sunrise in ${span(minsTo(sun.rise))}` }
      : now < sun.set
        ? { icon: "sun" as const, text: `Sunset in ${span(minsTo(sun.set))}` }
        : { icon: "moon" as const, text: `Sun set at ${towsonTime(sun.set)}` };

  // Sky shading along the line, keyed to today's real sunrise and sunset in Towson.
  const glow = 3.5;
  const sky = `linear-gradient(90deg,
    var(--sk-dl-night) 0%,
    var(--sk-dl-night) ${Math.max(0, riseAt - glow * 2)}%,
    var(--sk-dl-dawn) ${riseAt}%,
    var(--sk-dl-day) ${Math.min(100, riseAt + glow * 2)}%,
    var(--sk-dl-day) ${Math.max(0, setAt - glow * 2)}%,
    var(--sk-dl-dusk) ${setAt}%,
    var(--sk-dl-night) ${Math.min(100, setAt + glow * 2)}%,
    var(--sk-dl-night) 100%)`.replace(/\s+/g, " ");

  // Hour marks every 3 hours, plus the two ends; marks too close together are dropped.
  const marks: { h: number; at: number }[] = [];
  for (const h of [startH, ...[3, 6, 9, 12, 15, 18, 21].filter((h) => h > startH), endH]) {
    const p = at(h);
    if (marks.length && p - marks[marks.length - 1].at < 7) continue;
    marks.push({ h, at: p });
  }

  return (
    <section
      className="sk-dl"
      aria-label={`Today's timeline. ${headline}. ${sunLine.text}.`}
    >
      <div className="sk-dl-top">
        <span className="sk-dl-next">
          {next || current ? (
            <i
              className="sk-dl-dot"
              style={{ "--sk-dl-ev": dot || "var(--sk-dl-accent)" } as React.CSSProperties}
              aria-hidden="true"
            />
          ) : null}
          <span>{headline}</span>
        </span>
        <span
          className="sk-dl-sun"
          title={`Towson sunrise ${towsonTime(sun.rise)} · sunset ${towsonTime(sun.set)}`}
        >
          <Icon name={sunLine.icon} size={12} />
          {sunLine.text}
        </span>
      </div>

      <div className="sk-dl-track">
        <div className="sk-dl-sky" style={{ background: sky }} aria-hidden="true" />
        <div className="sk-dl-gone" style={{ width: `${nowAt}%` }} aria-hidden="true" />
        {timed.map((e) => {
          const s = eventStart(e);
          const en = eventEnd(e);
          const left = at(hours(s));
          const right = en.getDate() !== s.getDate() ? 100 : at(hours(en));
          const past = en <= now;
          const label = `${short(s)}–${short(en)} · ${e.title}`;
          const cls = `sk-dl-ev${past ? " is-past" : ""}${e === next || e === current ? " is-next" : ""}`;
          const style = {
            left: `${left}%`,
            width: `${Math.max(0.8, right - left)}%`,
            "--sk-dl-ev": e.color || "var(--sk-dl-accent)",
          } as React.CSSProperties;
          const tip = (
            <span className={`sk-dl-tip${left > 75 ? " is-end" : left < 25 ? " is-start" : ""}`} role="tooltip">
              <b>{short(s)}–{short(en)}</b> {e.title}
            </span>
          );
          return e.url ? (
            <a
              key={e.id}
              className={cls}
              style={style}
              href={e.url}
              target="_blank"
              rel="noreferrer"
              aria-label={`${label} (opens Google Calendar)`}
            >
              {tip}
            </a>
          ) : (
            <span key={e.id} className={cls} style={style} tabIndex={0} aria-label={label}>
              {tip}
            </span>
          );
        })}
        <div
          className={`sk-dl-now${nowAt < 6 ? " is-start" : nowAt > 94 ? " is-end" : ""}`}
          style={{ left: `${nowAt}%` }}
        >
          <span>{time(now)}</span>
        </div>
      </div>

      <div className="sk-dl-hours" aria-hidden="true">
        {marks.map((m) => (
          <span
            key={m.h}
            style={{ left: `${m.at}%` }}
            className={m.h % 6 && m.h !== startH ? "is-minor" : undefined}
          >
            {hourLabel(m.h)}
          </span>
        ))}
      </div>
    </section>
  );
}
