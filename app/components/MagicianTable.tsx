"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import type { MotionLevel } from "./DashMotion";
import { ACT_S, type Slot, type WorldDef, type WorldRun } from "./scenes/world";
import type { SceneAct } from "./ThemeScene";

/**
 * The Magician's dashboard (Randy 2026-12-30): the real 1909 card (Pamela Colman Smith, public domain) laid on the
 * velvet table under Dulac's sky. "As above, so below": each of his four tools stands for one live number and lights
 * when there is something there, the ∞ over his head is what comes next. Every 16 seconds the next tool takes its turn
 * (the same rhythm as the other worlds); tapping a tool or the caption opens that page. Plain HTML, no canvas.
 * The tools' colours are tokens in theme-magician.css (--mg-wand, --mg-cup, --mg-pent, --mg-sword, --mg-lemn).
 */

const BASE = (import.meta as ImportMeta & { env?: { BASE_URL?: string } }).env?.BASE_URL ?? "/";

/** Where each tool sits on the card art (fractions of the 795 x 1300 picture). */
const SPOT: Record<Slot, { x: number; y: number; r: number }> = {
  focus: { x: 0.166, y: 0.131, r: 0.11 }, // the wand raised in his right hand
  week: { x: 0.189, y: 0.6, r: 0.12 }, // the cup on the table
  goals: { x: 0.399, y: 0.663, r: 0.13 }, // the sword
  money: { x: 0.088, y: 0.645, r: 0.1 }, // the pentacle
  next: { x: 0.448, y: 0.21, r: 0.1 }, // the ∞ over his head
};

const noRun: WorldRun = { resize() {}, back() {}, front() {}, dispose() {} };

export const MAGICIAN: WorldDef = {
  id: "magician",
  title: "The Magician's table",
  icon: "∞",
  accent: "var(--mg-gold)",
  meta: "Tap a tool to go",
  roles: {
    focus: { name: "The wand", icon: "🪄", verb: "is raised", tint: "var(--mg-wand)" },
    week: { name: "The cup", icon: "🏆", verb: "holds the week", tint: "var(--mg-cup)" },
    money: { name: "The pentacle", icon: "⛤", verb: "counts the coin", tint: "var(--mg-pent)" },
    goals: { name: "The sword", icon: "🗡️", verb: "points the way", tint: "var(--mg-sword)" },
    next: { name: "The ∞", icon: "∞", verb: "turns over his head", tint: "var(--mg-lemn)" },
  },
  make: () => noRun,
};

export function MagicianTable({ acts, level }: { acts: SceneAct[]; level: MotionLevel }) {
  const [idx, setIdx] = useState(0);
  const n = useRef(acts.length);
  n.current = acts.length;
  useEffect(() => {
    const t = window.setInterval(() => setIdx((i) => (i + 1) % Math.max(1, n.current)), ACT_S * 1000);
    return () => window.clearInterval(t);
  }, []);
  const act = acts[idx % Math.max(1, acts.length)];
  const role = act ? MAGICIAN.roles[act.slot] : null;
  return (
    <div className={`ol-stage mg-table mg-fx-${level}`} style={{ "--mg-table-sky": `url("${BASE}themes/magician-night.webp")` } as CSSProperties}>
      <div className="mg-table-card">
        <img src={`${BASE}themes/magician-card.webp`} alt="" draggable={false} />
        {acts.map((a) => {
          const s = SPOT[a.slot];
          const on = a === act;
          return (
            <button
              type="button"
              key={a.slot}
              className={`mg-tool${a.count ? " is-lit" : ""}${on ? " is-on" : ""}`}
              style={{ left: `${s.x * 100}%`, top: `${s.y * 100}%`, width: `${s.r * 200}%`, "--ol-tint": MAGICIAN.roles[a.slot].tint } as CSSProperties}
              onClick={a.open}
              title={`${MAGICIAN.roles[a.slot].name}: ${a.line}`}
              aria-label={`${MAGICIAN.roles[a.slot].name}: ${a.line}`}
            />
          );
        })}
      </div>
      {role && act ? (
        <button type="button" key={`mg-${idx}`} className="ol-cap" style={{ "--ol-tint": role.tint } as CSSProperties} onClick={act.open} title={`Open: ${act.line}`}>
          <span className="ol-cap-icon" aria-hidden="true">{role.icon}</span>
          <span className="ol-cap-text">
            <b>{role.name}</b> <i>{role.verb}</i>
            <span className="ol-cap-line">{act.line} →</span>
          </span>
        </button>
      ) : null}
      <div className="ol-dots" aria-hidden="true">
        {acts.map((a, i) => (
          <span key={a.slot} className={i === idx % acts.length ? "is-on" : ""} style={{ "--ol-tint": MAGICIAN.roles[a.slot].tint } as CSSProperties} />
        ))}
      </div>
    </div>
  );
}
