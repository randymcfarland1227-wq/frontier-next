"use client";

import { LampRow, Seat } from "./LiftoffBits";
import { inFocusPlan, useFocusLinks } from "../../lib/focusLinks";
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { startMotion } from "../../lib/motion";
import type { SourceId, SourceSnapshot, SpaceId } from "../../lib/types";
import { sourceById } from "../../lib/sources";
import { DisplayControls } from "./DisplayControls";
import { LookMenu } from "./LookMenu";
import { useSavedPageZoom } from "../components/ZoomControl";
import { DISPLAY_KEY, displaySettings, type DisplaySettings } from "../../lib/displaySettings";
import { Icon, type IconName } from "./Icon";
import { DaySky } from "./DaySky";
import { NightSky } from "./NightSky";
import { readSaved, writeSaved } from "../../lib/storage";
import { useSiteIcons } from "../../lib/siteIcons";
import { shownMetric } from "../../lib/actionable";
import { usePriorityPins } from "../../lib/priorityPins";
import { PACK_KEY, THEME_PACKS, ThemeSky, type ThemePackId } from "./ThemeSky";
import { useShipCover } from "../components/useShipCover";

/** Sites in the sidebar, in the same three groups as the Home site rows. */
export const SITE_GROUPS: {
  label: string;
  tone: "ops" | "role" | "vent";
  ids: SourceId[];
}[] = [
  {
    label: "Daily ops",
    tone: "ops",
    ids: ["ticktick", "radall", "self", "gmail", "outlook", "repair"],
  },
  { label: "Role · move", tone: "role", ids: ["role", "move"] },
  { label: "Ventures", tone: "vent", ids: ["income", "resale", "candle"] },
];

/** Sidebar colours Randy can pick from; the paint lives in sticker.css under [data-tint]. */
const SIDE_TINTS: { id: string; name: string; swatch: string }[] = [
  { id: "brown", name: "Brown", swatch: "#7a5238" },
  { id: "chocolate", name: "Chocolate", swatch: "#3f2b22" },
  { id: "tan", name: "Tan", swatch: "#d8b999" },
  { id: "rose", name: "Rose", swatch: "#b5586e" },
  { id: "forest", name: "Forest", swatch: "#2f5a45" },
  { id: "ocean", name: "Ocean", swatch: "#2f5b7e" },
  { id: "plum", name: "Plum", swatch: "#5d3d7a" },
  { id: "slate", name: "Slate", swatch: "#4a4f5e" },
  { id: "cream", name: "Cream", swatch: "#efe4d0" },
];

/** Sites with no logo of their own (yet) show a symbol, not an initial; an uploaded picture still wins. */
const SITE_FALLBACK: Partial<Record<SourceId, IconName>> = {
  role: "briefcase",
  self: "sparkles",
};

/** `tab: false` = sidebar and the phone's More sheet only (the phone tab bar holds 5). */
const PAGES: { id: SpaceId; label: string; icon: IconName; hint: string; tab?: false }[] = [
  { id: "home", label: "Home", icon: "navHome", hint: "Everything at a glance" },
  { id: "why", label: "Why", icon: "navWhy", hint: "Summary, 2027 Vision, goals & effort, logs and Being" },
  {
    id: "money",
    label: "Money",
    icon: "navMoney",
    hint: "Bills, cards, pay later and plans from the Radall sheet",
  },
  {
    id: "body",
    label: "Body",
    icon: "navBody",
    hint: "Daylight Matrix: food and movement logs",
    tab: false,
  },
  { id: "musichub", label: "Music", icon: "navMusic", hint: "My Music Hub", tab: false },
  { id: "marvel", label: "Marvel", icon: "navMarvel", hint: "Marvel's Den", tab: false },
];

/**
 * The sticker app frame: a sidebar that is navigation only (pages, then sites by group, then sync,
 * Refresh and Settings) — a 5-tab bar under 960px, with everything else in More.
 * Carries every action the old top bar had: sites, Why, the log sites, Money, zoom, Settings, theme,
 * Refresh and the Today drawer.
 */
export function StickerShell({
  active,
  enter,
  onRefresh,
  syncing,
  syncLabel,
  snapshots,
  theme,
  onToggleTheme,
  children,
}: {
  active: SpaceId;
  enter: (id: SpaceId) => void;
  unfinished: number;
  openFocus: () => void;
  onRefresh?: () => void;
  syncing?: boolean;
  syncLabel: string;
  /** For the per-site open-task numbers shown on the slim sidebar */
  snapshots: Record<SourceId, SourceSnapshot>;
  theme: "light" | "dark";
  onToggleTheme: () => void;
  children: ReactNode;
}) {
  const [more, setMore] = useState(false);
  useSavedPageZoom();
  const [display, setDisplay] = useState(() => displaySettings(readSaved(DISPLAY_KEY, null)));
  const changeDisplay = (next: DisplaySettings) => {
    setDisplay(next);
    writeSaved(DISPLAY_KEY, next);
  };
  const { iconFor } = useSiteIcons();
  const { lanes } = usePriorityPins();
  const focusLinks = useFocusLinks();
  const shipCover = useShipCover();
  const openOf = (id: SourceId) =>
    shownMetric(id, snapshots[id], lanes, (k, t) => inFocusPlan(focusLinks, k, t), shipCover).value || 0;
  // Sidebar colour: brown to start, changeable at the bottom of the sidebar, remembered per device.
  const [tint, setTint] = useState<string>(() =>
    readSaved("sk-side-tint", "brown"),
  );
  const pickTint = (id: string) => {
    setTint(id);
    writeSaved("sk-side-tint", id);
  };
  // Theme pack (background, sidebar, header, tiles, section titles), day + night each; remembered per device.
  const [pack, setPack] = useState<ThemePackId>(() => {
    const v = readSaved<string>(PACK_KEY, "classic");
    return (THEME_PACKS.some((p) => p.id === v) ? v : "classic") as ThemePackId;
  });
  useEffect(() => {
    document.documentElement.dataset.pack = pack;
  }, [pack]);
  const pickPack = (id: ThemePackId) => {
    setPack(id);
    writeSaved(PACK_KEY, id);
  };
  // Sidebar groups fold; which ones are folded is remembered per device.
  const [folded, setFolded] = useState<Record<string, boolean>>(() =>
    readSaved("sk-side-folded", {}),
  );
  const toggleGroup = (label: string) =>
    setFolded((f) => {
      const next = { ...f, [label]: !f[label] };
      writeSaved("sk-side-folded", next);
      return next;
    });
  // Collapsed = a slim icon rail; remembered per device.
  const [slim, setSlim] = useState(() => {
    try {
      return localStorage.getItem("sk-side-slim") === "1";
    } catch {
      return false;
    }
  });
  const toggleSlim = () =>
    setSlim((v) => {
      try {
        localStorage.setItem("sk-side-slim", v ? "0" : "1");
      } catch {
        /* private window: just don't remember */
      }
      return !v;
    });
  useEffect(() => {
    if (!more) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setMore(false);
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [more]);

  // While anything scrolls, <html data-scrolling> tells smooth.css to hold the sky still behind the glass
  // (every glass panel re-blurs whatever moves behind it). It clears a moment after the scroll stops.
  useEffect(() => {
    const root = document.documentElement;
    let timer = 0;
    const onScroll = () => {
      if (timer) window.clearTimeout(timer);
      else root.dataset.scrolling = "1";
      timer = window.setTimeout(() => {
        delete root.dataset.scrolling;
        timer = 0;
      }, 180);
    };
    window.addEventListener("scroll", onScroll, { passive: true, capture: true });
    return () => {
      window.removeEventListener("scroll", onScroll, { capture: true });
      if (timer) window.clearTimeout(timer);
      delete root.dataset.scrolling;
    };
  }, []);

  // Things that appear or disappear right after a click ease in and out (lib/motion.ts). Quiet while the
  // hub first loads and while a new page is drawn, so a whole page never fades in piece by piece.
  const appRef = useRef<HTMLDivElement>(null);
  const quietUntil = useRef(0);
  useLayoutEffect(() => {
    quietUntil.current = performance.now() + 700;
  }, [active]);
  useEffect(() => {
    const el = appRef.current;
    if (!el) return;
    quietUntil.current = performance.now() + 1500;
    return startMotion(el, () => performance.now() < quietUntil.current);
  }, []);

  // A new page settles in with a short glide (movement only: fading would switch off the glass blur mid-way).
  const mainRef = useRef<HTMLDivElement>(null);
  const firstPage = useRef(true);
  useEffect(() => {
    if (firstPage.current) {
      firstPage.current = false;
      return;
    }
    const el = mainRef.current;
    if (!el || typeof el.animate !== "function") return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    el.animate([{ transform: "translate3d(0, 10px, 0)" }, { transform: "translate3d(0, 0, 0)" }], {
      duration: 360,
      easing: "cubic-bezier(.22, 1, .36, 1)",
    });
  }, [active]);

  const go = (id: SpaceId) => {
    setMore(false);
    enter(id);
    window.scrollTo({ top: 0 });
  };
  const current = (id: SpaceId) =>
    active === id ? ("page" as const) : undefined;

  const sites = SITE_GROUPS.map((g) => {
    const closed = Boolean(folded[g.label]) && !slim; // the slim icon rail always shows every site
    return (
      <div key={g.label} className={`sk-navgroup${closed ? " is-folded" : ""}`}>
        <h2 className="sk-navh">
          <button
            type="button"
            className="sk-navh-btn"
            aria-expanded={!closed}
            onClick={() => toggleGroup(g.label)}
            title={closed ? `Show ${g.label}` : `Fold ${g.label}`}
          >
            <Icon name="chevron" className="sk-navh-chev" />
            {g.label}
          </button>
        </h2>
        {closed
          ? null
          : g.ids.map((id) => (
              <button
                key={id}
                type="button"
                className="sk-navi is-site"
                aria-current={current(id)}
                onClick={() => go(id)}
                title={sourceById[id].label}
              >
                <span
                  className={`sk-sw tone-${g.tone}`}
                  aria-hidden="true"
                  data-initial={sourceById[id].name.slice(0, 1)}
                />
                <span className="sk-siteico" aria-hidden="true">
                  {iconFor(id) ? (
                    <>
                      {/* Plain <img>: Vite site, tiny bundled logos */}
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={iconFor(id)} alt="" />
                    </>
                  ) : (
                    <Icon name={SITE_FALLBACK[id] || "star"} />
                  )}
                </span>
                <span className="sk-navl">{sourceById[id].name}</span>
                <span className="sk-navs" aria-hidden="true">
                  {sourceById[id].shortName}
                </span>
                {openOf(id) > 0 ? (
                  <span
                    className="sk-navbadge"
                    title={`${openOf(id)} open on ${sourceById[id].name}`}
                  >
                    {openOf(id) > 99 ? "99+" : openOf(id)}
                  </span>
                ) : null}
              </button>
            ))}
      </div>
    );
  });

  const tools = (
    <>
      <p className="sk-sec">{syncing ? "Syncing every source…" : syncLabel}</p>
      <div className="sk-tools">
        {onRefresh ? (
          <button
            type="button"
            className="sk-btn is-small"
            onClick={onRefresh}
            disabled={syncing}
            title="Sync Gmail, Radall, calendar, bills and TickTick now"
          >
            <Icon name="refresh" size={14} />
            {syncing ? "Syncing" : "Refresh"}
          </button>
        ) : null}
        <button
          type="button"
          className="sk-btn is-small is-icon"
          aria-pressed={active === "settings"}
          onClick={() => go(active === "settings" ? "home" : "settings")}
          aria-label="Settings — task sorting"
          title="Settings · Task sorting"
        >
          <Icon name="settings" size={14} />
        </button>
        <LookMenu pack={pack} onPack={pickPack} night={theme === "dark"} onToggleNight={onToggleTheme}>
          {pack === "classic" ? (
              <div className="sk-tints" role="group" aria-label="Sidebar colour">
                <span className="sk-cap">Sidebar</span>
                {SIDE_TINTS.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    className="sk-tint"
                    style={{ background: t.swatch }}
                    aria-pressed={tint === t.id}
                    aria-label={`${t.name} sidebar`}
                    title={t.name}
                    onClick={() => pickTint(t.id)}
                  />
                ))}
              </div>
          ) : null}
        </LookMenu>
        <DisplayControls settings={display} onChange={changeDisplay} />
      </div>
    </>
  );

  // Map took Today's List's place here; Today's List opens from Home's Today button.
  const mapButton = (
    <button
      type="button"
      className="sk-navi"
      aria-current={current("map")}
      onClick={() => {
        setMore(false);
        go("map");
      }}
      title="Map: every site you've built, in one place"
    >
      <Icon name="navMap" />
      <span className="sk-navl">Map</span>
      <Seat page="map" />
    </button>
  );

  return (
    <div
      ref={appRef}
      className="sk-app"
      data-page={
        active === "home"
          ? "home"
          : active === "money"
            ? "money"
            : sourceById[active as SourceId]
              ? "site"
              : "classic"
      }
      data-side={slim ? "slim" : "full"}
      data-headers={display.headers}
      data-tabs={display.tabs}
      data-spacing={display.spacing}
    >
      {/* Night mode only (CSS): stars, planets, constellations, shooting stars and an astronaut. */}
      <DaySky />
      <NightSky />
      <ThemeSky pack={pack} night={theme === "dark"} />
      <aside className="sk-side" data-tint={tint} aria-label="Life Hub">
        <div className="sk-sidehead">
          <button type="button" className="sk-brand" onClick={() => go("home")}>
            Randy&apos;s Life Hub
          </button>
          <button
            type="button"
            className="sk-btn is-small is-icon sk-slimtoggle"
            onClick={toggleSlim}
            aria-pressed={slim}
            aria-label={slim ? "Expand sidebar" : "Collapse sidebar"}
            title={slim ? "Expand sidebar" : "Collapse sidebar"}
          >
            <Icon name="sidebar" size={14} />
          </button>
        </div>
        <LampRow />
        <nav className="sk-nav" aria-label="Pages">
          {PAGES.map((p) => (
            <button
              key={p.id}
              type="button"
              className="sk-navi"
              aria-current={current(p.id)}
              onClick={() => go(p.id)}
              title={p.hint}
            >
              <Icon name={p.icon} />
              <span className="sk-navl">{p.label}</span>
              <Seat page={p.id} />
            </button>
          ))}
          {mapButton}
        </nav>
        <nav className="sk-nav" aria-label="Sites">
          {sites}
        </nav>
        <div className="sk-sidefoot">
          {tools}
        </div>
      </aside>

      <div className="sk-main" ref={mainRef}>
        {active === "home" ? (
          <div className="sk-content">{children}</div>
        ) : (
          children
        )}
      </div>

      <nav className="sk-tabbar" aria-label="Pages">
        {PAGES.filter((p) => p.tab !== false).map((p) => (
          <button
            key={p.id}
            type="button"
            aria-current={current(p.id)}
            onClick={() => go(p.id)}
          >
            <Icon name={p.icon} size={22} />
            {p.label}
          </button>
        ))}
        <button
          type="button"
          aria-expanded={more}
          aria-current={
            more || active === "settings" || active === "body" || active === "marvel" || active === "musichub" || sourceById[active as SourceId]
              ? "page"
              : undefined
          }
          onClick={() => setMore((m) => !m)}
        >
          <Icon name="more" size={22} />
          More
        </button>
      </nav>

      {more ? (
        <div className="sk-sheet-wrap" onClick={() => setMore(false)}>
          <div
            className="sk-sheet"
            role="dialog"
            aria-modal="true"
            aria-label="More"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="sk-sheet-head">
              <h2 className="sk-title">More</h2>
              <button
                type="button"
                className="sk-btn is-small is-icon"
                onClick={() => setMore(false)}
                aria-label="Close"
              >
                <Icon name="close" size={14} />
              </button>
            </div>
            <nav className="sk-nav" aria-label="Logs">
              {PAGES.filter((p) => p.tab === false).map((p) => (
                <button
                  key={p.id}
                  type="button"
                  className="sk-navi"
                  aria-current={current(p.id)}
                  onClick={() => go(p.id)}
                  title={p.hint}
                >
                  <Icon name={p.icon} />
                  <span className="sk-navl">{p.label}</span>
                </button>
              ))}
            </nav>
            {mapButton}
            {sites}
            <div className="sk-sidefoot">{tools}</div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
