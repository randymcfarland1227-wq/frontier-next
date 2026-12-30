"use client";

import { sunTimes, towsonHours, towsonTime } from "../../lib/sun";
import { useThemePack } from "../components/ThemeScene";
import { Icon } from "./Icon";
import "./dayline.css";

/**
 * Home header's day line: the whole day, midnight to midnight, as a thin horizon with the sun's
 * path arcing over it from today's real Towson sunrise to sunset. A glowing sun rides the arc in
 * daylight; at night a moon sits on the horizon. The part of the day already gone is drawn solid,
 * the rest dashed. Next to it: the time and how long until the next sunrise or sunset. Under it:
 * midnight, sunrise, noon, sunset, midnight. It's for a sense of where the day is, so no events.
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

/** Drawing area: 1000 wide (percent × 10) by 45 tall; horizon at 31, arc peaks 25 above it. */
const W = 10;
const HORIZON = 31;
const PEAK = 25;
const STEPS = 48;

export function DayLine({ now }: { now: Date }) {
  // Mission liftoff: midnight to midnight is the trip out, Earth at one end and the Moon at the other
  const trip = useThemePack() === "liftoff";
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

  const y = (x: number) =>
    x <= riseAt || x >= setAt ? HORIZON : HORIZON - PEAK * Math.sin((Math.PI * (x - riseAt)) / (setAt - riseAt));
  const path: string[] = [];
  const done: string[] = [];
  for (let i = 0; i <= STEPS; i++) {
    const x = riseAt + ((setAt - riseAt) * i) / STEPS;
    path.push(`${x * W},${y(x)}`);
    if (x <= nowAt) done.push(`${x * W},${y(x)}`);
  }
  if (daytime) done.push(`${nowAt * W},${y(nowAt)}`);
  const orbTop = daytime ? y(nowAt) : HORIZON;

  // A label too close to the sun or moon steps aside so the two don't overlap.
  const near = (x: number) => (Math.abs(x - nowAt) < 4 ? { visibility: "hidden" as const } : {});
  const left = nowAt > 70 ? " is-left" : nowAt < 30 ? " is-early" : "";

  return (
    <section
      className="sk-dl"
      aria-label={`Today: ${time(now)}${toSun ? `, ${toSun}` : ""}. Sunrise ${towsonTime(sun.rise)}, sunset ${towsonTime(sun.set)}.`}
    >
      <div className="sk-dl-area">
        <svg className="sk-dl-svg" viewBox="0 0 1000 45" preserveAspectRatio="none" aria-hidden="true">
          <defs>
            <linearGradient id="sk-dl-arc-fill" x1="0" x2="1">
              <stop offset="0" stopColor="var(--sk-dl-dawn)" />
              <stop offset=".5" stopColor="var(--sk-dl-day)" />
              <stop offset="1" stopColor="var(--sk-dl-dusk)" />
            </linearGradient>
            <linearGradient id="sk-dl-arc-glow" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="var(--sk-dl-day)" stopOpacity=".22" />
              <stop offset="1" stopColor="var(--sk-dl-day)" stopOpacity="0" />
            </linearGradient>
          </defs>
          <polygon points={path.join(" ")} fill="url(#sk-dl-arc-glow)" />
          <line x1="0" y1={HORIZON} x2="1000" y2={HORIZON} className="sk-dl-horizon" />
          <line x1="0" y1={HORIZON} x2={nowAt * W} y2={HORIZON} className="sk-dl-horizon is-done" />
          <polyline points={path.join(" ")} className="sk-dl-path" />
          {done.length > 1 ? <polyline points={done.join(" ")} className="sk-dl-path is-done" /> : null}
        </svg>
        {trip ? <i className="sk-dl-earth" aria-hidden="true" /> : null}
        {trip ? <i className="sk-dl-moon" aria-hidden="true" /> : null}
        <div
          className={`sk-dl-orb${daytime ? " is-sun" : " is-moon"}${left}`}
          style={{ left: `${nowAt}%`, top: `${orbTop}px` }}
          aria-hidden="true"
        >
          <span className="sk-dl-say">
            <b>{time(now)}</b>
            {toSun ? ` · ${toSun}` : null}
          </span>
        </div>
        <div className="sk-dl-marks" aria-hidden="true">
          <span style={{ left: "0%", ...near(0) }}>12 AM</span>
          <span className="sk-dl-sun" style={{ left: `${riseAt}%`, ...near(riseAt) }}>
            <Icon name="sun" size={10} />
            {towsonTime(sun.rise)}
          </span>
          <span style={{ left: "50%", ...near(50) }}>Noon</span>
          <span className="sk-dl-sun" style={{ left: `${setAt}%`, ...near(setAt) }}>
            <Icon name="moon" size={10} />
            {towsonTime(sun.set)}
          </span>
          <span style={{ left: "100%", ...near(100) }}>12 AM</span>
        </div>
      </div>
    </section>
  );
}
