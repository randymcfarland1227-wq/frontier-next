"use client";

import { useEffect, useRef, useState } from "react";
import { useThemePack } from "../components/ThemeScene";
import { mountMagicianTraffic } from "./magicianTraffic";

/**
 * The Magician's small parts in the header (Randy 2026-12-30). They draw only in that look; every other look gets
 * nothing. None of them hold data of their own.
 */
const useMagician = () => useThemePack() === "magician";

/** Night comes from the shell's own switch, so the window changes with the page. */
function useNight(ref: React.RefObject<HTMLElement | null>, on: boolean) {
  const [night, setNight] = useState<boolean | null>(null);
  useEffect(() => {
    const shell = on ? ref.current?.closest(".frontier-shell") : null;
    if (!shell) return;
    const read = () => setNight(shell.getAttribute("data-color-mode") === "dark");
    read();
    const mo = new MutationObserver(read);
    mo.observe(shell, { attributes: true, attributeFilter: ["data-color-mode"] });
    return () => mo.disconnect();
  }, [ref, on]);
  return night;
}

/** The header's own window on his world: the card, his roses and his sparks pass behind the words. */
export function MageWindow() {
  const on = useMagician();
  const ref = useRef<HTMLDivElement>(null);
  const night = useNight(ref, on);
  useEffect(() => {
    if (!on || night === null || !ref.current) return;
    return mountMagicianTraffic(ref.current, night, "header");
  }, [on, night]);
  return on ? <div ref={ref} className="mg-window mg-head" aria-hidden="true" /> : null;
}

/** Lines from his world: Prospero in The Tempest (1611) and the Emerald Tablet, the source of "as above, so below". */
const SPELLS: [string, string][] = [
  ["We are such stuff as dreams are made on", "The Tempest"],
  ["As above, so below", "Emerald Tablet"],
  ["Our revels now are ended", "The Tempest"],
  ["What's past is prologue", "The Tempest"],
  ["Thou shalt separate the earth from the fire", "Emerald Tablet"],
  ["The isle is full of noises, sounds and sweet airs", "The Tempest"],
  ["Thus thou hast the glory of the whole world", "Emerald Tablet"],
  ["Full fathom five thy father lies", "The Tempest"],
];

/** Under the status line, one line from his world, changing every half minute. Plain nothing in other looks. */
export function Spell() {
  const on = useMagician();
  const [i, setI] = useState(() => Math.floor(Date.now() / 86400000) % SPELLS.length);
  const [out, setOut] = useState(false);
  useEffect(() => {
    if (!on) return;
    const still = typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (still) return;
    let swap = 0;
    const id = window.setInterval(() => {
      setOut(true);
      swap = window.setTimeout(() => {
        setI((n) => (n + 1) % SPELLS.length);
        setOut(false);
      }, 900);
    }, 30000);
    return () => {
      window.clearInterval(id);
      window.clearTimeout(swap);
    };
  }, [on]);
  if (!on) return null;
  const [line, from] = SPELLS[i];
  return (
    <p className={`mg-spell${out ? " is-out" : ""}`} aria-hidden="true">
      “{line}”<cite>{from}</cite>
    </p>
  );
}
