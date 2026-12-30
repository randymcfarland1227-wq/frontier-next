"use client";

import { memo, useEffect, useRef, useState, useSyncExternalStore, type CSSProperties } from "react";
import type { MotionLevel } from "./DashMotion";
import { ACT_S, Stage, type Slot, type WorldDef } from "./scenes/world";
import { OLYMPUS } from "./scenes/olympus";
import { NORTH_POLE } from "./scenes/northPole";
import { GATSBY } from "./scenes/gatsby";
import { MAGICIAN, MagicianTable } from "./MagicianTable";

/**
 * Today › Dashboard: the animated centrepiece. Which world it shows follows the theme pack (Aurora → the North Pole,
 * Art Deco → the Party, The Magician → his table, everything else → Mount Olympus). Every 16 seconds the next character takes a turn, tied to one live number on the
 * board; tapping the scene or the caption opens it. The drawing itself lives in ./scenes.
 */

export type SceneAct = { slot: Slot; line: string; count: number; open: () => void };

export function worldFor(pack: string | undefined): WorldDef {
  return pack === "aurora" ? NORTH_POLE : pack === "deco" ? GATSBY : pack === "magician" ? MAGICIAN : OLYMPUS;
}

/** The theme pack the shell has put on <html data-pack>, kept in step when it changes. */
const subscribePack = (cb: () => void) => {
  const mo = new MutationObserver(cb);
  mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-pack"] });
  return () => mo.disconnect();
};
export function useThemePack(): string {
  return useSyncExternalStore(subscribePack, () => document.documentElement.dataset.pack || "classic", () => "classic");
}

function Scene(props: { world: WorldDef; acts: SceneAct[]; level: MotionLevel }) {
  // The Magician lays out the real card in HTML; every other world paints on the canvas stage.
  return props.world.id === "magician" ? <MagicianTable acts={props.acts} level={props.level} /> : <CanvasScene {...props} />;
}

function CanvasScene({ world, acts, level }: { world: WorldDef; acts: SceneAct[]; level: MotionLevel }) {
  const back = useRef<HTMLCanvasElement>(null);
  const fore = useRef<HTMLCanvasElement>(null);
  const stage = useRef<Stage | null>(null);
  const [idx, setIdx] = useState(0);
  const actsRef = useRef(acts);
  useEffect(() => {
    actsRef.current = acts;
  }, [acts]);

  useEffect(() => {
    const t = window.setInterval(() => setIdx((i) => (i + 1) % Math.max(1, actsRef.current.length)), ACT_S * 1000);
    return () => window.clearInterval(t);
  }, []);

  useEffect(() => {
    if (!back.current || !fore.current) return;
    const s = new Stage(back.current, fore.current, world, level);
    stage.current = s;
    return () => {
      s.dispose();
      stage.current = null;
    };
  }, [world, level]);

  const act = acts[idx % Math.max(1, acts.length)];
  useEffect(() => {
    if (act) stage.current?.setAct({ slot: act.slot, count: act.count });
  }, [act, world, level]);

  const role = act ? world.roles[act.slot] : null;
  const k = `${world.id}-${level}`;
  return (
    <div className="ol-stage">
      <canvas key={`b-${k}`} ref={back} className="ol-canvas ol-back" aria-hidden="true" />
      <canvas key={`f-${k}`} ref={fore} className="ol-canvas" aria-hidden="true" onClick={() => act?.open()} />
      {role && act ? (
        <button type="button" key={`${world.id}-${idx}`} className="ol-cap" style={{ "--ol-tint": role.tint } as CSSProperties} onClick={act.open} title={`Open: ${act.line}`}>
          <span className="ol-cap-icon" aria-hidden="true">{role.icon}</span>
          <span className="ol-cap-text">
            <b>{role.name}</b> <i>{role.verb}</i>
            <span className="ol-cap-line">{act.line} →</span>
          </span>
        </button>
      ) : null}
      <div className="ol-dots" aria-hidden="true">
        {acts.map((a, i) => (
          <span key={a.slot} className={i === idx % acts.length ? "is-on" : ""} style={{ "--ol-tint": world.roles[a.slot].tint } as CSSProperties} />
        ))}
      </div>
    </div>
  );
}

/** The board re-renders every second for its clock; only re-render the scene when its words, counts or world change. */
export const ThemeScene = memo(
  Scene,
  (a, b) => a.world === b.world && a.level === b.level && a.acts.length === b.acts.length && a.acts.every((x, i) => x.slot === b.acts[i].slot && x.line === b.acts[i].line && x.count === b.acts[i].count),
);
