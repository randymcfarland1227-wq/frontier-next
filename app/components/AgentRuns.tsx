"use client";

import { useEffect, useState, type CSSProperties } from "react";
import { AGENTS, CHECKED_ON, SYNC, clockText, daysText, etClock, etDay, nextRun, runsOn, untilText, weekDays, type Agent, type Run } from "../../lib/agentRuns";
import { Dialog } from "../sticker/Dialog";
import { Icon } from "../sticker/Icon";
import "./agent-runs.css";
import { tint } from "../../lib/themeTint";

/**
 * Map › Agent runs (Randy, Dec 23): a 24-hour dial with noon at the top and night at the bottom,
 * a dot for every run today, a hand at "now", and what runs next in the middle. Beside it, today's
 * runs in order and one card per agent; a card opens the full story in a pop-out. Under it, the
 * week (Monday to Sunday): one glass column per day, night at the top and bottom, a dot per run.
 */

const C = 150; // dial centre
const R = 100; // run ring
const angle = (min: number) => ((min / 1440) * 360 + 180) % 360; // noon at the top
const at = (min: number, r: number) => {
  const a = (angle(min) * Math.PI) / 180;
  return { x: C + r * Math.sin(a), y: C - r * Math.cos(a) };
};
/** An arc along the ring from one minute of the day to another, clockwise. */
function arc(from: number, to: number, r: number) {
  const span = ((to - from + 1440) % 1440) || 1440;
  const a = at(from, r);
  const b = at(from + Math.min(span, 1439.9), r);
  return `M ${a.x} ${a.y} A ${r} ${r} 0 ${span > 720 ? 1 : 0} 1 ${b.x} ${b.y}`;
}

function useNow() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = window.setInterval(() => setNow(new Date()), 30000);
    return () => window.clearInterval(t);
  }, []);
  return now;
}

function Dial({ runs, now, next }: { runs: Run[]; now: Date; next: Run | null }) {
  const nowMin = etClock(now).min;
  const hand = at(nowMin, R + 16);
  const labels = [
    { min: 720, text: "Noon" },
    { min: 1080, text: "6 PM" },
    { min: 0, text: "12 AM" },
    { min: 360, text: "6 AM" },
  ];
  return (
    <svg className="ar-dial" viewBox="0 0 300 300" role="img" aria-label={`Today’s runs on a 24-hour dial. ${next ? `Next: ${next.agent.name} at ${clockText(next.at)}.` : ""}`}>
      <defs>
        <radialGradient id="ar-face" cx="50%" cy="38%" r="70%">
          <stop offset="0" stopColor="var(--ar-face-hi)" />
          <stop offset="1" stopColor="var(--ar-face-lo)" />
        </radialGradient>
      </defs>
      <circle cx={C} cy={C} r={R + 30} className="ar-face" fill="url(#ar-face)" />
      <path d={arc(1080, 360, R)} className="ar-night" />
      <path d={arc(360, 1080, R)} className="ar-day" />
      <path d={arc(0, nowMin, R)} className="ar-past" />
      {Array.from({ length: 24 }, (_, h) => {
        const big = h % 6 === 0;
        const a = at(h * 60, R + 22);
        const b = at(h * 60, R + (big ? 13 : 17));
        return <line key={h} x1={a.x} y1={a.y} x2={b.x} y2={b.y} className={`ar-tick${big ? " is-big" : ""}`} />;
      })}
      {labels.map((l) => {
        const p = at(l.min, R + 36);
        return (
          <text key={l.text} x={p.x} y={p.y} className="ar-hour" textAnchor="middle" dominantBaseline="middle">
            {l.text}
          </text>
        );
      })}
      <line x1={C} y1={C} x2={hand.x} y2={hand.y} className="ar-hand" />
      <circle cx={hand.x} cy={hand.y} r={3.5} className="ar-hand-tip" />
      {runs.map((r) => {
        const p = at(r.min, R);
        const done = r.at.getTime() <= now.getTime();
        const isNext = next?.at.getTime() === r.at.getTime() && next.agent.id === r.agent.id;
        return (
          <g key={`${r.agent.id}-${r.at.getTime()}`} className={`ar-run${done ? " is-done" : ""}${isNext ? " is-next" : ""}`} style={{ color: tint(r.agent.color) }}>
            {isNext ? <circle cx={p.x} cy={p.y} r={13} className="ar-halo" /> : null}
            <circle cx={p.x} cy={p.y} r={8} className="ar-pin" />
            <title>{`${r.agent.name} · ${clockText(r.at)}${done ? " · ran" : ""}`}</title>
          </g>
        );
      })}
      <circle cx={C} cy={C} r={58} className="ar-hub" />
      {next ? (
        <>
          <text x={C} y={C - 24} className="ar-hub-k" textAnchor="middle">Next up</text>
          <text x={C} y={C - 3} className="ar-hub-name" textAnchor="middle" style={{ fill: tint(next.agent.color) }}>{next.agent.name}</text>
          <text x={C} y={C + 17} className="ar-hub-time" textAnchor="middle">{clockText(next.at)}</text>
          <text x={C} y={C + 34} className="ar-hub-k" textAnchor="middle">{untilText(now, next.at)}</text>
        </>
      ) : (
        <text x={C} y={C} className="ar-hub-k" textAnchor="middle">Nothing scheduled</text>
      )}
    </svg>
  );
}

function AgentPop({ agent, now, onClose }: { agent: Agent; now: Date; onClose: () => void }) {
  const today = runsOn(now).filter((r) => r.agent.id === agent.id);
  return (
    <Dialog label={agent.name} onClose={onClose} className="ar-pop">
      <header className="sk-dialog-head">
        <span className="ar-swatch" style={{ background: tint(agent.color) }} aria-hidden="true" />
        <h2 className="ar-pop-title">{agent.name}</h2>
        <button type="button" className="sk-btn is-small is-icon" onClick={onClose} aria-label="Close" data-autofocus>
          <Icon name="close" size={16} />
        </button>
      </header>
      <p className="ar-pop-what">{agent.what}</p>
      <div className="ar-pop-times">
        {today.map((r) => (
          <span key={r.at.getTime()} className={`ar-chip${r.at.getTime() <= now.getTime() ? " is-done" : ""}`} style={{ "--ar-c": tint(agent.color) } as CSSProperties}>
            {clockText(r.at)}
          </span>
        ))}
      </div>
      <dl className="ar-pop-facts">
        <dt>How often</dt>
        <dd>{daysText(agent)}{today.length > 1 ? `, ${today.length} times` : ""}</dd>
        {agent.reads ? <><dt>What it reads</dt><dd>{agent.reads}</dd></> : null}
        <dt>Where you see it</dt>
        <dd>{agent.lands}</dd>
        <dt>Runs as</dt>
        <dd>{agent.kind === "claude" ? "A Claude routine (Claude Duet calls these scheduled tasks)" : "An email routine"}</dd>
      </dl>
      <p className="ar-pop-note">Times show on your clock and follow daylight saving the way the routine does.</p>
    </Dialog>
  );
}

/** Spread runs that sit close together into side-by-side lanes, so dots never stack. */
function lanes(runs: Run[]): number[] {
  const last: number[] = [];
  return runs.map((r) => {
    let lane = last.findIndex((m) => r.min - m >= 60);
    if (lane < 0) lane = last.length < 3 ? last.length : 0;
    last[lane] = r.min;
    return lane;
  });
}
const LANE_X = ["50%", "24%", "76%"];

function Week({ now, open }: { now: Date; open: (a: Agent) => void }) {
  const today = etDay(now);
  const nowMin = etClock(now).min;
  const days = weekDays(now).map((d) => ({ d, key: etDay(d), runs: runsOn(d) }));
  const total = days.reduce((n, x) => n + x.runs.length, 0);
  return (
    <section className="ar-week" aria-label="This week">
      <header className="ar-week-head">
        <h3 className="ar-h">This week</h3>
        <span className="ar-week-sum">{total} runs · Monday to Sunday</span>
      </header>
      <div className="ar-week-grid">
        <div className="ar-week-axis" aria-hidden="true">
          {["12 AM", "6 AM", "Noon", "6 PM", "12 AM"].map((t, i) => (
            <span key={i} style={{ top: `${i * 25}%` }}>{t}</span>
          ))}
        </div>
        {days.map(({ d, key, runs }) => {
          const isToday = key === today;
          const past = key < today;
          const lane = lanes(runs);
          return (
            <div key={key} className={`ar-col${isToday ? " is-today" : ""}${past ? " is-past" : ""}`}>
              <span className="ar-col-name">
                {d.toLocaleDateString("en-US", { timeZone: "America/New_York", weekday: "short" })}
                <b>{d.toLocaleDateString("en-US", { timeZone: "America/New_York", day: "numeric" })}</b>
              </span>
              <div className="ar-col-track">
                {isToday ? <span className="ar-col-now" style={{ top: `${(nowMin / 1440) * 100}%` }} aria-hidden="true" /> : null}
                {runs.map((r, i) => {
                  const done = r.at.getTime() <= now.getTime();
                  return (
                    <button
                      key={`${r.agent.id}-${r.at.getTime()}`}
                      type="button"
                      className={`ar-col-run${done ? " is-done" : ""}`}
                      style={{ top: `${(r.min / 1440) * 100}%`, left: LANE_X[lane[i]], "--ar-c": tint(r.agent.color) } as CSSProperties}
                      title={`${r.agent.name} · ${clockText(r.at)}`}
                      aria-label={`${r.agent.name} at ${clockText(r.at)}`}
                      onClick={() => open(r.agent)}
                    />
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
      <div className="ar-week-key">
        {AGENTS.map((a) => (
          <span key={a.id} style={{ "--ar-c": tint(a.color) } as CSSProperties}><i aria-hidden="true" />{a.name}</span>
        ))}
      </div>
    </section>
  );
}

export function AgentRuns() {
  const now = useNow();
  const runs = runsOn(now);
  const next = nextRun(now);
  const [open, setOpen] = useState<Agent | null>(null);
  const checked = new Date(`${CHECKED_ON}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric" });
  const dayName = now.toLocaleDateString("en-US", { timeZone: "America/New_York", weekday: "long", month: "short", day: "numeric" });

  return (
    <div className="ar-view">
      <section className="ar-stage">
        <div className="ar-dial-wrap">
          <Dial runs={runs} now={now} next={next} />
        </div>

        <div className="ar-side">
          <div className="ar-today">
            <h3 className="ar-h">Today · {dayName}</h3>
            <ol className="ar-steps">
              {runs.map((r) => {
                const done = r.at.getTime() <= now.getTime();
                const isNext = next?.at.getTime() === r.at.getTime() && next.agent.id === r.agent.id;
                return (
                  <li key={`${r.agent.id}-${r.at.getTime()}`} className={`ar-step${done ? " is-done" : ""}${isNext ? " is-next" : ""}`} style={{ "--ar-c": tint(r.agent.color) } as CSSProperties}>
                    <span className="ar-step-time">{clockText(r.at)}</span>
                    <span className="ar-step-dot" aria-hidden="true" />
                    <button type="button" className="ar-step-name" onClick={() => setOpen(r.agent)}>{r.agent.name}</button>
                    <span className="ar-step-state">{done ? "Ran" : isNext ? untilText(now, r.at) : "Later"}</span>
                  </li>
                );
              })}
            </ol>
          </div>

          <div className="ar-cards">
            {AGENTS.map((a) => {
              const mine = runs.filter((r) => r.agent.id === a.id);
              return (
                <button key={a.id} type="button" className="ar-card" style={{ "--ar-c": tint(a.color) } as CSSProperties} onClick={() => setOpen(a)}>
                  <span className="ar-card-top">
                    <span className="ar-swatch" aria-hidden="true" />
                    <b>{a.name}</b>
                    <small>{a.kind === "claude" ? "Claude" : "Email"}</small>
                  </span>
                  <span className="ar-card-when">{daysText(a)} · {mine.map((r) => clockText(r.at)).join(", ")}</span>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      <Week now={now} open={setOpen} />

      <footer className="ar-foot">
        <span className="ar-sync"><i aria-hidden="true" />Life Hub’s own sync, not an agent: {SYNC.what.toLowerCase()}, every {SYNC.every} minutes</span>
        <span className="ar-kept">Kept by hand, since Life Hub can’t read your routines itself. Checked {checked}.</span>
      </footer>

      {open ? <AgentPop agent={open} now={now} onClose={() => setOpen(null)} /> : null}
    </div>
  );
}
