"use client";

import { memo, useSyncExternalStore, type CSSProperties } from "react";
import { camelotPhoto } from "../sticker/camelotScene";

/**
 * Today › Dashboard under The Sword in the Stone look (Randy 2026-12-30). The sword waits in real granite; each thing
 * done today lifts it a little higher and fills its blade with light (a hand-and-a-half sword of about 1400, the Met,
 * CC0). By day the sun breaks through over Tintagel and the pre-dawn blue lifts as work gets done. By night the seven
 * stars of the Plough, long called Arthur's Wain, light one by one at their real positions. Styles: camelot-story.css.
 */

// The Plough from the stars' real positions: Dubhe, Merak, Phecda, Megrez, Alioth, Mizar, Alkaid.
const WAIN: [number, number][] = [[92.6, 0], [100, 20.7], [72.5, 37.2], [59.4, 24.8], [38, 28.2], [20.4, 29.6], [0, 48.1]];
const WAIN_NAMES = ["Dubhe", "Merak", "Phecda", "Megrez", "Alioth", "Mizar", "Alkaid"];
const LINES: [number, number][] = [[0, 1], [1, 2], [2, 3], [3, 0], [3, 4], [4, 5], [5, 6]];
const sx = (x: number) => 4 + x * 0.92;
const sy = (y: number) => 6 + y * 0.92;

// The shell stays dark under this look (deep glass by day too), so day or night comes from the sky layer.
const subscribeMode = (cb: () => void) => {
  const mo = new MutationObserver(cb);
  mo.observe(document.body, { attributes: true, subtree: true, attributeFilter: ["data-mode", "data-color-mode"] });
  return () => mo.disconnect();
};
const readNight = () => {
  const sky = document.querySelector(".tp-camelot");
  if (sky) return sky.getAttribute("data-mode") === "night";
  return document.querySelector(".frontier-shell")?.getAttribute("data-color-mode") === "dark";
};

function phaseOf(h: number) {
  return h < 11 ? "morning" : h < 16 ? "midday" : "evening";
}

function Story({ done, open, hour, onOpen }: { done: number; open: number; hour: number; onOpen: () => void }) {
  const night = useSyncExternalStore(subscribeMode, readNight, () => true);
  const total = done + open;
  const frac = total ? Math.max(0, Math.min(1, done / total)) : 0;
  const lit = Math.round(frac * 7);
  const whole = total > 0 && frac >= 1;
  let title: string;
  let line: string;
  if (!total) {
    title = night ? "Arthur's Wain" : "A clear sky";
    line = "Nothing on the list yet. Pick what's next.";
  } else if (night) {
    title = done ? (whole ? "Arthur's Wain is whole" : "Arthur's Wain") : "The sword waits in the stone";
    line = done ? `${done} of ${total} done · ${lit} of 7 stars lit` : `${total} to do tonight. Each one lights a star.`;
  } else {
    title = done ? (whole ? "The sword is drawn" : "The sun is breaking through") : "The sword waits in the stone";
    line = done ? `${done} of ${total} done · the blade is ${Math.round(frac * 100)}% lit` : `${total} to do today. Each one lifts the sword.`;
  }
  const plate = camelotPhoto(night ? "camelot-night.webp" : "camelot-day.webp");
  return (
    <div
      className={`cm-stage${whole ? " is-whole" : ""}`}
      data-mode={night ? "night" : "day"}
      data-phase={phaseOf(hour)}
      style={{ "--f": frac.toFixed(3), "--cm-plate": `url("${plate}")` } as CSSProperties}
      role="button"
      tabIndex={0}
      title="Open Focus"
      onClick={onOpen}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onOpen();
        }
      }}
    >
      <div className="cm-plate" />
      <div className="cm-predawn" />
      <div className="cm-sun" />
      <div className="cm-sunrays" />
      <div className="cm-haze" />
      {night ? (
        <svg className="cm-wain" viewBox="0 0 100 52" aria-label={`Arthur's Wain, ${lit} of 7 stars lit`}>
          {LINES.map(([a, b], i) => (
            <line key={i} className={a < lit && b < lit ? "is-lit" : undefined} x1={sx(WAIN[a][0])} y1={sy(WAIN[a][1])} x2={sx(WAIN[b][0])} y2={sy(WAIN[b][1])} />
          ))}
          {WAIN.map(([x, y], i) => (
            <g key={i} className={i < lit ? "is-lit" : undefined}>
              <circle className="halo" cx={sx(x)} cy={sy(y)} r={3.2} />
              <circle className="core" cx={sx(x)} cy={sy(y)} r={1.05} />
              <title>{WAIN_NAMES[i]}</title>
            </g>
          ))}
        </svg>
      ) : null}
      <div className="cm-rock">
        <div className="cm-blade">
          <img src={camelotPhoto("camelot-sword.webp")} alt="Hand-and-a-half sword, about 1400 to 1430, the Met" />
          <i className="cm-light" />
        </div>
        <img className="cm-stone" src={camelotPhoto("camelot-stone.webp")} alt="" />
      </div>
      <div className="cm-cap">
        <span className="cm-cap-tx">
          <b>{title}</b>
          <i>{line}</i>
        </span>
        <span className="cm-meter" aria-hidden="true">
          <i />
        </span>
      </div>
    </div>
  );
}

/** The board re-renders every second for its clock; only re-render when the counts or the part of the day change. */
export const CamelotStory = memo(Story, (a, b) => a.done === b.done && a.open === b.open && phaseOf(a.hour) === phaseOf(b.hour));
