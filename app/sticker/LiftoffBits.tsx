"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useThemePack } from "../components/ThemeScene";
import { mountTraffic, type SkyKind } from "./liftoffTraffic";

/**
 * Mission liftoff's small parts, each copied from the real thing. They draw only in that look; every other look gets
 * the plain version. None of them hold data of their own: the numbers, dates and counts are the app's.
 */
const useLiftoff = () => useThemePack() === "liftoff";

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

/** A spacecraft window: the sky with its traffic, behind whatever the panel says. */
export function SkyWindow({ kind }: { kind: SkyKind }) {
  const on = useLiftoff();
  const ref = useRef<HTMLDivElement>(null);
  const night = useNight(ref, on);
  useEffect(() => {
    if (!on || night === null || !ref.current) return;
    return mountTraffic(ref.current, night, kind);
  }, [on, night, kind]);
  return on ? <div ref={ref} className={`ml-window is-${kind}`} aria-hidden="true" /> : null;
}

/* ── DSKY: the green-lit numbers of the Apollo guidance computer ── */
const SEG: Record<string, string> = {
  a: "1.6,.6 8.4,.6 7,2.2 3,2.2",
  b: "8.9,1 8.9,8.5 7.4,7.6 7.4,2.6",
  c: "8.9,9.5 8.9,17 7.4,15.4 7.4,10.4",
  d: "1.6,17.4 8.4,17.4 7,15.8 3,15.8",
  e: "1.1,9.5 1.1,17 2.6,15.4 2.6,10.4",
  f: "1.1,1 1.1,8.5 2.6,7.6 2.6,2.6",
  g: "2.2,9 3.2,8.2 6.8,8.2 7.8,9 6.8,9.8 3.2,9.8",
};
const LIT = ["abcdef", "bc", "abged", "abgcd", "fgbc", "afgcd", "afgedc", "abc", "abcdefg", "abcfgd"];

/** The same number, in the segments of the Apollo DSKY. Plain text in every other look. */
export function Dsky({ children }: { children: string }) {
  const on = useLiftoff();
  if (!on) return <>{children}</>;
  return (
    <span className="ml-dsky">
      <span className="sr-only">{children}</span>
      <span aria-hidden="true">
        {[...children].map((ch, i) =>
          ch >= "0" && ch <= "9" ? (
            <svg key={i} viewBox="0 0 10 18">
              {Object.entries(SEG).map(([k, p]) => (
                <polygon key={k} points={p} className={LIT[+ch].includes(k) ? "is-lit" : undefined} />
              ))}
            </svg>
          ) : (
            <em key={i}>{ch}</em>
          ),
        )}
      </span>
    </span>
  );
}

/* ── Air to ground: the real Apollo 11 calls, in the order they were made ── */
const CALLS: [string, string, string][] = [
  ["000:00:13", "CDR", "We got a roll program."],
  ["000:02:03", "CAPCOM", "You are Go for staging."],
  ["000:03:13", "CDR", "We got skirt sep."],
  ["000:12:06", "CAPCOM", "You are confirmed Go for orbit."],
  ["002:26:38", "CAPCOM", "You are Go for TLI."],
  ["102:28:08", "CAPCOM", "You're Go for powered descent."],
  ["102:38:30", "CDR", "It's a 1202."],
  ["102:38:53", "CAPCOM", "We're Go on that alarm."],
  ["102:42:08", "CAPCOM", "You're Go for landing."],
  ["102:45:02", "CAPCOM", "60 seconds."],
  ["102:45:31", "CAPCOM", "30 seconds."],
  ["102:45:40", "LMP", "Contact light."],
  ["102:45:57", "CAPCOM", "We copy you down, Eagle."],
  ["102:45:58", "CDR", "The Eagle has landed."],
];

export function AirToGround() {
  const [n, setN] = useState(0);
  useEffect(() => {
    const id = window.setInterval(() => {
      if (!document.hidden) setN((x) => (x + 1) % CALLS.length);
    }, 13000);
    return () => window.clearInterval(id);
  }, []);
  const [t, who, words] = CALLS[n];
  return (
    <span className="ml-a2g" title={`Apollo 11 air-to-ground, ${t} into the flight`} aria-hidden="true">
      <i>{t}</i>
      <b>{who}</b>
      <span key={n} style={{ "--n": words.length } as React.CSSProperties}>{words}</span>
    </span>
  );
}

/* ── Orbit plot: the wave across the front wall of Mission Control ── */
const STATIONS: [string, number, number][] = [
  ["HAWAII", 22.1, -159.7], ["GOLDSTONE", 35.3, -116.9], ["TEXAS", 27.7, -97.4], ["MERRITT IS", 28.5, -80.7], ["BERMUDA", 32.4, -64.7],
  ["ASCENSION", -8, -14.4], ["CANARY", 27.7, -15.6], ["MADRID", 40.5, -4.2], ["TANANARIVE", -19, 47.3], ["CARNARVON", -24.9, 113.7], ["GUAM", 13.3, 144.7], ["HONEYSUCKLE", -35.6, 149],
];
const OW = 330, OH = 30, REV_MS = 75000;
const ox = (lon: number) => ((lon + 180) / 360) * OW;
const oy = (lat: number) => OH / 2 - (lat / 46) * (OH / 2);
/** Latitude over a longitude on revolution r of a 32.5° parking orbit; the Earth turns 22.5° under it each time round. */
const track = (lon: number, r: number) => (Math.atan(Math.tan((32.5 * Math.PI) / 180) * Math.sin(((lon + 96 + r * 22.5) * Math.PI) / 180)) * 180) / Math.PI;

export function OrbitPlot() {
  const on = useLiftoff();
  return on ? <Orbit /> : null;
}

function Orbit() {
  const blip = useRef<HTMLElement>(null);
  const [call, setCall] = useState("REV 1");
  const paths = useMemo(() => [0, 1, 2].map((r) => Array.from({ length: 73 }, (_, i) => `${i ? "L" : "M"}${ox(i * 5 - 180).toFixed(1)} ${oy(track(i * 5 - 180, r)).toFixed(1)}`).join("")), []);
  useEffect(() => {
    const b = blip.current;
    if (!b) return;
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const frames: Keyframe[] = [];
    for (let r = 0; r < 3; r++) for (let i = 0; i <= 36; i++) frames.push({ offset: (r + i / 36.001) / 3, transform: `translate3d(${ox(i * 10 - 180)}px,${oy(track(i * 10 - 180, r))}px,0)` });
    const a = b.animate(frames, { duration: REV_MS * 3, iterations: Infinity, easing: "linear" });
    a.currentTime = Date.now() % (REV_MS * 3);
    if (still) a.pause();
    const say = () => {
      const t = Number(a.currentTime) % (REV_MS * 3), r = Math.floor(t / REV_MS), lon = ((t % REV_MS) / REV_MS) * 360 - 180, lat = track(lon, r);
      const s = STATIONS.find(([, la, lo]) => Math.abs(lo - lon) < 11 && Math.abs(la - lat) < 24);
      setCall(s ? `AOS ${s[0]}` : `REV ${r + 1}`);
    };
    say();
    const id = still ? 0 : window.setInterval(say, 1000);
    return () => {
      a.cancel();
      window.clearInterval(id);
    };
  }, []);
  return (
    <span className="ml-orbit" aria-hidden="true" title="Orbit plot: a parking orbit over the Apollo tracking stations">
      <span className="ml-orbit-map">
        <svg viewBox={`0 0 ${OW} ${OH}`} width={OW} height={OH}>
          {[-120, -60, 0, 60, 120].map((l) => <line key={l} x1={ox(l)} x2={ox(l)} y1="0" y2={OH} />)}
          <line x1="0" x2={OW} y1={OH / 2} y2={OH / 2} />
          {paths.map((p, i) => <path key={i} d={p} />)}
          {STATIONS.map(([n, la, lo]) => <circle key={n} cx={ox(lo)} cy={oy(la)} r="1.5" />)}
        </svg>
        <i ref={blip} className="ml-orbit-blip" />
      </span>
      <b>{call}</b>
    </span>
  );
}

/* ── Sidebar: each page is a Mission Control seat, and the lamp row tells the time in binary ── */
const SEATS: Record<string, [string, string]> = {
  home: ["FLIGHT", "Flight director"],
  why: ["GUIDO", "Guidance officer"],
  money: ["EECOM", "Watches the consumables"],
  body: ["SURGEON", "Flight surgeon"],
  musichub: ["CAPCOM", "The voice to the crew"],
  marvel: ["RECOVERY", "Brings everyone home"],
  map: ["FIDO", "Plots the trajectory"],
};

export function Seat({ page }: { page: string }) {
  const on = useLiftoff();
  const s = SEATS[page];
  return on && s ? <span className="ml-seat" aria-hidden="true" title={s[1]}>{s[0]}</span> : null;
}

export function LampRow() {
  const on = useLiftoff();
  return on ? <Lamps /> : null;
}

function Lamps() {
  const [d, setD] = useState(() => new Date());
  useEffect(() => {
    const id = window.setInterval(() => {
      if (!document.hidden) setD(new Date());
    }, 1000);
    return () => window.clearInterval(id);
  }, []);
  const bank = (v: number, bits: number, k: string) => (
    <span key={k}>
      {Array.from({ length: bits }, (_, i) => <i key={i} className={(v >> (bits - 1 - i)) & 1 ? "is-on" : undefined} />)}
    </span>
  );
  return (
    <div className="ml-lamps" aria-hidden="true" title="The time in binary: hours, minutes, seconds">
      {bank(d.getHours(), 5, "h")}
      {bank(d.getMinutes(), 6, "m")}
      {bank(d.getSeconds(), 6, "s")}
    </div>
  );
}
