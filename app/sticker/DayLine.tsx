"use client";

import { sunTimes, towsonHours, towsonTime } from "../../lib/sun";
import { Icon } from "./Icon";
import "./dayline.css";

/**
 * Home header's day line: a slim glass tube of the whole day, midnight to midnight, tinted like the
 * sky (night, sunrise glow, daylight, sunset glow, night) from today's real Towson sunrise and
 * sunset. A small glowing bead shows where you are in the day, with the time and how long until
 * the next sunrise or sunset above it. Under the tube: midnight, sunrise, noon, sunset, midnight.
 * It's for a sense of where the day is, so it carries no events.
 */

const time = (d: Date) => d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
const hours = (d: Date) => d.getHours() + d.getMinutes() / 60;
const at = (h: number) => Math.min(100, Math.max(0, (h / 24) * 100));
/** "52 min", "1 hr", "3 hr 44 min" */
const span = (mins: number) => {
  const m = Math.max(1, Math.round(mins));
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  const r = m % 60;
  return r ? `${h} hr ${r} min` : `${h} hr`;
};

export function DayLine({ now }: { now: Date }) {
  const sun = sunTimes(now);
  const nowAt = at(hours(now));
  const riseAt = at(towsonHours(sun.rise));
  const setAt = at(towsonHours(sun.set));
  const daytime = now >= sun.rise && now < sun.set;
  const minsTo = (d: Date) => (d.getTime() - now.getTime()) / 60000;
  const toSun =
    now < sun.rise
      ? `sunrise in ${span(minsTo(sun.rise))}`
      : now < sun.set
        ? `sunset in ${span(minsTo(sun.set))}`
        : null;

  const g = 4;
  const sky = `linear-gradient(90deg, var(--sk-dl-night) 0%, var(--sk-dl-night) ${riseAt - g * 1.5}%, var(--sk-dl-dawn) ${riseAt}%, var(--sk-dl-day) ${riseAt + g * 2}%, var(--sk-dl-day) ${setAt - g * 2}%, var(--sk-dl-dusk) ${setAt}%, var(--sk-dl-night) ${setAt + g * 1.5}%, var(--sk-dl-night) 100%)`;

  const edge = nowAt < 14 ? " is-start" : nowAt > 86 ? " is-end" : "";

  return (
    <section
      className="sk-dl"
      aria-label={`Today: ${time(now)}${toSun ? `, ${toSun}` : ""}. Sunrise ${towsonTime(sun.rise)}, sunset ${towsonTime(sun.set)}.`}
    >
      <div className="sk-dl-tube">
        <div className="sk-dl-sky" style={{ background: sky }} aria-hidden="true" />
        <div className="sk-dl-gone" style={{ width: `${nowAt}%` }} aria-hidden="true" />
        <div
          className={`sk-dl-now${daytime ? " is-day" : ""}${edge}`}
          style={{ left: `${nowAt}%` }}
          aria-hidden="true"
        >
          <span className="sk-dl-say">
            <b>{time(now)}</b>
            {toSun ? ` · ${toSun}` : null}
          </span>
        </div>
      </div>
      <div className="sk-dl-marks" aria-hidden="true">
        <span style={{ left: "0%" }}>12 AM</span>
        <span className="sk-dl-sun" style={{ left: `${riseAt}%` }}>
          <Icon name="sun" size={10} />
          {towsonTime(sun.rise)}
        </span>
        <span style={{ left: "50%" }}>Noon</span>
        <span className="sk-dl-sun" style={{ left: `${setAt}%` }}>
          <Icon name="moon" size={10} />
          {towsonTime(sun.set)}
        </span>
        <span style={{ left: "100%" }}>12 AM</span>
      </div>
    </section>
  );
}
