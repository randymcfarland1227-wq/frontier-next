"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { useThemePack } from "../components/ThemeScene";
import { camelotPhoto, mountCamelot } from "./camelotScene";

/**
 * The Sword in the Stone's header window (Randy 2026-12-30: "unless I read what theme it's on, I'd have no clue").
 * The Home header opens onto the same living sky as the page, sharp instead of behind glass: dawn over Tintagel by
 * day with birds crossing, the Moon and the wheeling Wain by night, and on the right the real sword standing in its
 * stone under a shaft of light. The blade rises out of the stone as today's tasks get done (the app's own count), and
 * Malory's gold letters stand beside it. Draws only in this look; decorative (aria-hidden), no data of its own.
 */
export function CamelotWindow({ done, total }: { done: number; total: number }) {
  const on = useThemePack() === "camelot";
  const ref = useRef<HTMLDivElement>(null);
  const [night, setNight] = useState<boolean | null>(null);
  // night comes from the page's own sky, so the window always matches it
  useEffect(() => {
    if (!on) return;
    const read = () => setNight(document.querySelector(".tp-camelot:not(.cmw-sky)")?.getAttribute("data-mode") === "night");
    read();
    const mo = new MutationObserver(read);
    mo.observe(document.body, { attributes: true, subtree: true, attributeFilter: ["data-mode"] });
    return () => mo.disconnect();
  }, [on]);
  useEffect(() => {
    if (!on || night === null || !ref.current) return;
    const h = mountCamelot(ref.current, night);
    return () => h.destroy();
  }, [on, night]);
  if (!on) return null;
  const f = total > 0 ? Math.max(0, Math.min(1, done / total)) : 0;
  return (
    <div className="cmw" aria-hidden="true">
      <div ref={ref} className="tp-camelot cmw-sky" />
      <div className={`cmw-relic${f >= 1 ? " is-drawn" : ""}`} style={{ "--rise": f.toFixed(3) } as CSSProperties}>
        <i className="cm-shaft" />
        <div className="cmw-sword">
          {/* eslint-disable-next-line @next/next/no-img-element -- static cut-out, not an LCP image (Vite app) */}
          <img alt="" src={camelotPhoto("camelot-sword.webp")} />
          <i className="cm-glint" />
        </div>
        {/* eslint-disable-next-line @next/next/no-img-element -- static cut-out, not an LCP image (Vite app) */}
        <img className="cmw-stone" alt="" src={camelotPhoto("camelot-block.webp")} />
      </div>
      <p className="cmw-words">
        Whoso pulleth out this sword of this stone and anvil, is rightwise king born of all England.
        <span>Malory, Le Morte d’Arthur</span>
      </p>
    </div>
  );
}
