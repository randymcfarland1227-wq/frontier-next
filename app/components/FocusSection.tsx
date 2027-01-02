"use client";

import type { AutoRule } from "../../lib/autoLists";
import { OPEN_PROJECT_EVENT, isProject, openProject } from "../../lib/selfProjects";

import { Fragment, useCallback, useEffect, useMemo, useState, type CSSProperties, type ReactNode } from "react";
import { Circle, Group, ListHead, PaneHeadContext, Section } from "../sticker/kit";
import { useFold } from "./Collapsible";
import { useRowMenu, type RowMenuItem } from "./RowMenu";
import { useInProgress } from "../../lib/inProgress";
import { useHabitReview } from "../../lib/habitReview";
import { ReviewDot } from "./HabitReview";
import { LogChip } from "./CompletionLog";
import { goalGroupOf } from "../../lib/goalTypes";
import { habitOptions } from "../../lib/locks";
import { FocusCards, FocusEntryDialog, useFinSummary, type LinkItem, type OpenFinance } from "./FocusCards";
import type { BillDue } from "../../lib/schedule";
import { Icon } from "../sticker/Icon";
import type { SourceId, SourceSnapshot, SpaceId, TaskItem } from "../../lib/types";
import { readSaved, writeSaved } from "../../lib/storage";
import { FOCUS_LIST_EVENT, ONGOING_KEY } from "../../lib/ongoingGoals";
import type { HabitGoal } from "../../lib/locks";
import { mondayScope, stampChanges } from "../../lib/focusSync";
import { dayRecord, localDayKey, useDayKey } from "../../lib/dayKey";
import { DAY_RECORD_EVENT } from "../../lib/mealLog";
import { isReopened, type CompletionLedger } from "../../lib/completions";
import { tickTickToday } from "../../lib/tickTickToday";
import { LOG_LABEL, clearTickTickLog, logTickTick, useLoggedToday, useTickTickOff, type LogOutcome } from "../../lib/ticktickLog";
import { loadDayLog, TICKTICK_DAYLOG_EVENT } from "../../lib/ticktickDone";
import { useSiteLists } from "../../lib/siteLists";
import type { FocusPriority } from "../../lib/focusPriority";
import type { FocusRef } from "../../lib/focusRefs";
import { activePursuits, type GoalLink } from "../../lib/goalLinks";
import { queueVentureChanges } from "../../lib/ventureLists";
import { assignedFocusLists, focusListView, type FocusSectionId } from "../../lib/focusRouting";
import flowMap from "../../public/data/flow-map.json";
import { DECK, PLAN, linkedChildren, pinKey, placePin, unpin, usePriorityPins, type LaneMap } from "../../lib/priorityPins";
import { focusCardId, focusListId, focusTaskId } from "../../lib/focusPins";
import { EatingCheck } from "./EatingCheck";
import { MACROS_HABIT_ID } from "../../lib/habitTiming";
import { HABIT_TYPES, HABIT_TYPE_CHUNKS, habitTypeLabel, habitTypeOf, habitTypeRank, setHabitType, type HabitTypeId } from "../../lib/habitTypes";
import { useMoneyMeta } from "../../lib/moneyMeta";
import "./rhythm-polish.css";
import { tint } from "../../lib/themeTint";

type Snaps = Record<SourceId, SourceSnapshot>;

/** A remembered open/shut for a small list on this device. */
function useShut(key: string): [boolean, () => void] {
  const k = `sk-fold-${key}`;
  const [shut, setShut] = useState(() => readSaved<boolean>(k, false));
  return [
    shut,
    () => {
      writeSaved(k, !shut);
      setShut(!shut);
    },
  ];
}

/** A tiny per-day record on this device (starts empty every new day). */
function useDayState<T>(key: string, fallback: T) {
  const day = useDayKey();
  const [state, setState] = useState<{ day: string; v: T }>(() => ({
    day,
    v: dayRecord(key, day, fallback),
  }));
  // Written elsewhere (the water pop-out after a check-off, lib/mealLog.ts): read it again.
  useEffect(() => {
    const on = (e: Event) => (e as CustomEvent<string>).detail === key && setState({ day: localDayKey(), v: dayRecord(key, localDayKey(), fallback) });
    window.addEventListener(DAY_RECORD_EVENT, on);
    return () => window.removeEventListener(DAY_RECORD_EVENT, on);
  }, [key, fallback]);
  // A new day shows the empty fallback until something is logged.
  const value = state.day === day ? state.v : fallback;
  const set = useCallback(
    (next: T) => {
      setState({ day, v: next });
      writeSaved(key, { day, v: next });
    },
    [key, day],
  );
  return [value, set] as const;
}

/** One subtask inside a list item. */
export type SubStep = { id: string; text: string; done: boolean };
export type SubTask = {
  id: string;
  text: string;
  done: boolean;
  /** Sub-details typed in its pop-out */
  note?: string;
  /** Optional due day (YYYY-MM-DD) */
  due?: string;
  /** Its own subtasks, added in its pop-out (same as a single task's Subtasks). Never counted in the card's %. */
  steps?: SubStep[];
  /** Worksheets linked inside it (ids in Home › Worksheet) */
  worksheets?: string[];
  /** A read-only Finance reference, rendered as one row in this list. */
  fin?: { key: string; label: string };
  /** A task from any site linked into this list (pin key `site:id`); it stays on its site, and checking it here checks it there */
  pin?: string;
  /** Doing Now lane it sat in before a Combine pulled it in: it goes back there if the project is deleted */
  wasLane?: 'now' | 'next';
  /** A research task that fills in a Finance item (its amount / payment plan): checking it off asks for what you found. */
  fills?: { key: string; label: string };
  /** Habits lists: the TickTick habit this row shows today's state of (bare id, no "habit-") */
  habitId?: string;
  /** Waits for another step in the same card (its id): locked until that one is done */
  after?: string;
  /** Locked until a TickTick habit is checked in N times since a day (lib/locks.ts counts); then it's a normal step */
  unlock?: { habitId: string; title: string; count: number; from: string };
  /** A grouped "Pay laters" row (fin key plg:…): the bill keys it stands for */
  group?: string[];
  /** A calendar event linked into this list (from the Calendar's "Add to a list"): its id and start (ISO, or YYYY-MM-DD all day) */
  cal?: { id: string; start: string; allDay?: boolean };
};
/** tasks (default): checkable steps + finance rows · notes: plain bullet details · habits: today's TickTick habits. Only tasks count toward %. */
export type SubListKind = "tasks" | "pay" | "buy" | "notes" | "habits";
export type SubList = { id: string; name: string; tasks: SubTask[]; kind?: SubListKind; /** Fills itself with bills (lib/autoLists.ts) */ auto?: AutoRule; /** Bills taken off this auto list: not added back */ autoSkip?: string[];
  /** An Action List list (e.g. Items to ship) held inside this project until it's done; new matching rows keep joining it */ mix?: string;
  /** Came from another project when they were combined: goes back there if this project is deleted */ from?: { code: string; card: string; title: string }; /** Folded shut on the project (just its header shows) */ collapsed?: boolean };
export const isTaskList = (l: SubList) => l.kind !== "notes" && l.kind !== "habits";

export type Entry = {
  continuedFrom?: string;
  continuedAs?: string;
  id: string;
  title: string;
  /** Scope (what it is) — the old "detail" note */
  note?: string;
  done?: boolean;
  /** Optional ranking shared by the card and Daily Brief. */
  priority?: FocusPriority;
  push?: number;
  /** Day (YYYY-MM-DD) it started — drives "Day 3 · started 2 days ago" */
  since?: string;
  /** Short-term focus cards: why it matters */
  why?: string;
  /** Free notes / details (pop-out Notes box). Venture cards share it with the Venture Lab's Notes / Path to achieve */
  notes?: string;
  /** Venture cards only: a running business shows "Running" instead of the % ring (synced with the Venture Lab) */
  noRing?: boolean;
  /** Named sub-task lists, layered under the card */
  lists?: SubList[];
  /** One-time setups already applied to this card (e.g. 'reg-lists-v1') so they never run twice */
  seeded?: string[];
  /** Day (YYYY-MM-DD) it counts down to, and the calendar item it's linked to (if any) */
  date?: string;
  eventId?: string;
  eventTitle?: string;
  /** Day (YYYY-MM-DD) it was added */
  added?: string;
  /** When this card last changed (set on save; the cloud backup keeps the newest) */
  at?: string;
  /** The site it belongs to — colours its card */
  site?: SourceId;
  /** A Home focus section, using the same record as the main Short-term Focus view. */
  section?: FocusSectionId;
  /** Explicitly remove a legacy section assignment without moving its saved record. */
  unassigned?: boolean;
  /** Site lists (tasks grouped in one site) linked into this goal; they stay in the pool too (lib/siteLists.ts) */
  siteLists?: string[];
  /** Single site tasks linked in by search, as pin keys (`source:id`); they stay in their site too */
  siteTasks?: string[];
  /** An ongoing goal also shown in the Short-term focus view at the top of Today (same record, so edits mirror) */
  inFocus?: boolean;
  /** An ongoing goal: a direction, not a one-time task (made from Self) */
  ongoing?: boolean;
  /** 'project' = a plain project: pinnable to Doing Now, kept out of Short-term focus and Goals (lib/selfProjects isProject) */
  kind?: "project";
  /** A Venture Lab pursuit's project (its idea id): shown under Active Pursuits, lists shared with the Venture Lab (lib/ventureLists.ts) */
  venture?: string;
  /** Goals page grouping ("Move", "Fitness"…); empty = grouped by its site / section */
  goalType?: string;
  /** Finance lists linked in as sub-task lists (key says which debt-file items: see lib/finLinks) */
  fin?: Array<{ key: string; label: string }>;
  /** Finished by itself once a TickTick habit is checked in N times (then a "delete the habit" task is added) */
  habitGoal?: HabitGoal;
  /** References: links, documents and images for this focus (lib/focusRefs.ts) */
  refs?: FocusRef[];
  /** A worksheet (lib/worksheets.ts id) kept inside this card */
  worksheet?: string;
  /** All linked worksheets, in order (the first is also in `worksheet`) */
  worksheets?: string[];
  /** Projects merged into this one by Combine (lib/combineProjects.ts) */
  combinedFrom?: string[];
  /** Doing Now lane this card sat in before Combine folded it into another project (restored if that one is deleted) */
  combinedLane?: 'now' | 'next';
  /** Ongoing goals: TickTick habits / recurring tasks that move it forward (lib/goalLinks.ts) */
  links?: GoalLink[];
};

const mondayKey = () => mondayScope();

/** A saved typed list; `week` lists start empty every Monday. */
function useFocusList(storageKey: string, week?: boolean) {
  const scope = week ? mondayKey() : "";
  const [state, setState] = useState(() =>
    readSaved<{ scope: string; items: Entry[] }>(storageKey, {
      scope,
      items: [],
    }),
  );
  // Something else (Self's capture box) can add to a list; pick it up when it says so.
  useEffect(() => {
    const reload = (e: Event) => {
      if ((e as CustomEvent).detail !== storageKey) return;
      setState(readSaved(storageKey, { scope, items: [] as Entry[] }));
    };
    // The cloud backup merged cards in from another device.
    const synced = () => setState(readSaved(storageKey, { scope, items: [] as Entry[] }));
    window.addEventListener(FOCUS_LIST_EVENT, reload);
    window.addEventListener('lifehub:synced', synced);
    return () => {
      window.removeEventListener(FOCUS_LIST_EVENT, reload);
      window.removeEventListener('lifehub:synced', synced);
    };
  }, [storageKey, scope]);
  // Only a `week` list empties itself on Monday. Every other list shows all its cards whatever scope
  // was saved (a stray scope hid the restored MD Registration card on 2026-11-05).
  const items = !week || state.scope === scope ? state.items : [];
  const save = (changed: Entry[]) => {
    // New and edited cards get a change time, removed ones a tombstone, so the cloud backup can merge them.
    // Pursuit cards: queue exactly what this save changed for the Venture Lab (lib/ventureLists.ts).
    if (storageKey === "lifehub-focus-now2") queueVentureChanges(items, changed);
    const next = stampChanges(storageKey, items, changed);
    const v = { scope, items: next };
    setState(v);
    writeSaved(storageKey, v);
    window.dispatchEvent(new CustomEvent(FOCUS_LIST_EVENT, { detail: storageKey }));
  };
  return [items, save] as const;
}

/** The existing fitness key stores a plain array; keep that shape and key unchanged. */
function useFitnessFocus() {
  const key = 'lifehub-focus-fit-areas';
  const [items, setItems] = useState(() => readSaved<Entry[]>(key, []));
  useEffect(() => {
    const reload = (e: Event) => { if ((e as CustomEvent).detail === key) setItems(readSaved<Entry[]>(key, [])); };
    const synced = () => setItems(readSaved<Entry[]>(key, []));
    window.addEventListener(FOCUS_LIST_EVENT, reload);
    window.addEventListener('lifehub:synced', synced);
    return () => {
      window.removeEventListener(FOCUS_LIST_EVENT, reload);
      window.removeEventListener('lifehub:synced', synced);
    };
  }, []);
  const save = (changed: Entry[]) => {
    const next = stampChanges(key, items, changed);
    setItems(next); writeSaved(key, next);
    window.dispatchEvent(new CustomEvent(FOCUS_LIST_EVENT, { detail: key }));
  };
  return [items, save] as const;
}

const BOTTLES = 5;
function Water({
  water,
  setWater,
}: {
  water: number;
  setWater: (n: number) => void;
}) {
  return (
    <>
      <p className="sk-water-name">
        Drink 5 bottles of water{" "}
        <small>
          {water} of {BOTTLES}
        </small>
      </p>
      <div
        className="sk-bottles"
        role="group"
        aria-label="Bottles of water today"
      >
        {Array.from({ length: BOTTLES }, (_, i) => (
          <button
            key={i}
            type="button"
            className={i < water ? "is-on" : ""}
            aria-label={`Bottle ${i + 1}`}
            aria-pressed={i < water}
            onClick={() => setWater(i + 1 === water ? i : i + 1)}
          />
        ))}
      </div>
    </>
  );
}

/** Marvel's options for today, straight from the Calm Plan in his Den: this OR that in each group, then mark it done. */
const MARVEL_MENU: {
  id: string;
  label: string;
  options: { id: string; t: string; d: string }[];
}[] = [
  {
    id: "sniff",
    label: "Sniff",
    options: [
      { id: "walk", t: "Sniff walk", d: "15–25 min, quiet route" },
      {
        id: "scatter",
        t: "Scatter a meal",
        d: "In the grass, bowl up after 15 min",
      },
    ],
  },
  {
    id: "move",
    label: "Move",
    options: [
      { id: "tug", t: "Tug with rules", d: "5 min · sit, get it, drop" },
      { id: "outlet", t: "Walk", d: "15–25 min, slack leash" },
    ],
  },
  {
    id: "think",
    label: "Think",
    options: [
      { id: "findit", t: "Find it", d: "Hide 10 kibble, he finds it" },
      { id: "paycalm", t: "Pay calm", d: "Lies down quiet → toss kibble ×10" },
    ],
  },
];
type MarvelPicks = Record<string, { pick?: string; done?: boolean }>;

type DayTask = { title: string; done: boolean; off?: LogOutcome; id?: string; habit?: boolean };
const dayRowClass = (t: DayTask) => (t.done ? "is-done" : t.off ? "is-off" : "");

/** Right-click / long-press menu for a TickTick row: built when it opens. */
export type TickMenu = (t: { id: string; title: string; habit?: boolean }, here?: FocusSectionId) => RowMenuItem[];

/** A list row with a right-click / long-press menu (falls back to a plain row without one). */
function MenuLi({ items, label, className, title, children }: { items?: () => RowMenuItem[]; label: string; className?: string; title?: string; children: ReactNode }) {
  const { bind, menu } = useRowMenu(items || [], label);
  return (
    <li className={className} title={title} {...(items ? bind : {})}>
      {children}
      {menu}
    </li>
  );
}

/** Today's tasks and habits for an area (from TickTick), struck through once done, skipped or uncompleted. */
function DayTasks({ tasks, complete, reopen, menu, here }: { tasks: DayTask[]; complete?: (id: string) => void; reopen?: (id: string) => void; menu?: TickMenu; here?: FocusSectionId }) {
  const ip = useInProgress();
  if (!tasks.length) return <p className="sk-empty">Nothing today</p>;
  return (
    <ul className="sk-daytasks" aria-label="Today's tasks and habits">
      {tasks.map((t) => (
        <MenuLi key={t.title} className={dayRowClass(t)} label={t.title} items={menu && t.id ? () => [...(t.habit ? [] : [ip.menuItem(`ticktick:${t.id}`, t.done)]), ...menu({ id: t.id!, title: t.title, habit: t.habit }, here)] : undefined}>
          {t.done && t.id && reopen ? (
            <button type="button" className="sk-circle is-done" onClick={() => reopen(t.id!)} aria-label={`Uncheck ${t.title}`} title="Uncheck (undo today’s check-off)">
              <Icon name="check" size={12} />
            </button>
          ) : !t.done && !t.off && t.id && complete ? (
            <Circle onDone={() => complete(t.id!)} label={`${t.habit ? "Check in" : "Complete"}: ${t.title}`} className={t.habit ? undefined : ip.checkClass(`ticktick:${t.id}`)} />
          ) : (
            <Icon name={t.done ? "check" : "minus"} size={13} />
          )}
          {/* In progress: a yellow highlight on the circle; the yellow line only where there's no circle. */}
          <span className={t.id && !t.habit && !complete ? ip.lineClass(`ticktick:${t.id}`, t.done || Boolean(t.off)) : undefined}>{t.title}</span>
          {t.habit ? <ReviewDot id={t.id} title={t.title} /> : null}
          {/* Its log, before it's checked off (Randy, Jan 2 2027) */}
          {!t.done && !t.off ? <LogChip id={t.id} title={t.title} /> : null}
          {t.off ? <em className="sk-habit-tag">{LOG_LABEL[t.off]}</em> : null}
        </MenuLi>
      ))}
    </ul>
  );
}

/** Manual Daily Rhythm list membership (right-click add / remove): TickTick id → sections. Never deletes anything. */
const RHYTHM_KEY = "lifehub-rhythm-lists";
const RHYTHM_EVENT = "lifehub:rhythm-lists";
type RhythmLists = { add: Record<string, FocusSectionId[]>; hide: Record<string, FocusSectionId[]> };
function useRhythmLists() {
  const [v, setV] = useState<RhythmLists>(() => readSaved<RhythmLists>(RHYTHM_KEY, { add: {}, hide: {} }));
  useEffect(() => {
    const on = () => setV(readSaved<RhythmLists>(RHYTHM_KEY, { add: {}, hide: {} }));
    window.addEventListener(RHYTHM_EVENT, on);
    return () => window.removeEventListener(RHYTHM_EVENT, on);
  }, []);
  const save = (next: RhythmLists) => {
    writeSaved(RHYTHM_KEY, next);
    setV(next);
    window.dispatchEvent(new Event(RHYTHM_EVENT));
  };
  const flip = (m: Record<string, FocusSectionId[]>, id: string, sec: FocusSectionId, on: boolean) => {
    const cur = (m[id] || []).filter((x) => x !== sec);
    const out = { ...m, [id]: on ? [...cur, sec] : cur };
    if (!out[id].length) delete out[id];
    return out;
  };
  return {
    lists: v,
    add: (id: string, sec: FocusSectionId) => save({ add: flip(v.add, id, sec, true), hide: flip(v.hide, id, sec, false) }),
    remove: (id: string, sec: FocusSectionId) => save({ add: flip(v.add, id, sec, false), hide: flip(v.hide, id, sec, true) }),
  };
}
const SECTION_NAME: Record<FocusSectionId, string> = { nutrition: "Nutrition", fitness: "Fitness", marvel: "Marvel" };
/** Habits that always belong in Nutrition today (every device), whatever their titles: TickTick section "Nutrition" (Body cut, 2026-11-17). */
const NUTRITION_HABIT_IDS = new Set([
  "6afc0f948f088035a8cda5f6", // Hit Macros — 2,450 kcal · 205g Protein
  "6afc0f8e8f087a59c826d494", // Weigh-in — Morning, Before Food
  "6afc0f928f08cf67d963cb7a", // Measure Belly (Waist at Navel)
  "6afc0f938f08eed2a016c3d9", // Progress Photos — Every 2 Weeks
  "6a939b9a8f08defd959116e4", // Drink 5 Bottles of Water
  "6a93a4728f08defd9591a2d1", // Eat a Fruit or Vegetable
  "6a939b9e8f08defd95911710", // Creatine and Fiber Supplements
]);
const baseHabitId = (id: string) => id.replace(/^habit-/, "").split("::")[0];
const MACROS_BASE_ID = baseHabitId(MACROS_HABIT_ID);
/** The cut's daily target (Body site, 2026-11-17): cutting toward 209–214 lb. */
const CUT_MACROS = { kcal: "2,450", p: 205, c: 250, f: 70 };
const BODY_FOOD_URL = "https://randymcfarland1227-wq.github.io/#/food/plan";
const NUTRITION_RE =
  /nutri|protein|meal|eat\b|food|calorie|vitamin|supplement|creatine|breakfast|lunch|dinner|water|bottle|drink|fiber|veg/i;
const FITNESS_RE =
  /workout|gym|lift|run\b|walk|stretch|fitness|exercise|cardio|steps|mobility|posture|abs\b|strength|squat|push.?up|yoga|recovery|physical therapy|\bpt\b/i;

const isHabit = (t: TaskItem) => t.kind === "habit" || t.id.startsWith("habit-");

// TickTick's own habit sections, folded into the four times of day Randy sorts them by.
/** True while the hub is in dark mode (follows the html data-theme the shell sets). */
function useDarkMode() {
  const read = () => typeof document !== "undefined" && document.documentElement.dataset.theme === "dark";
  const [dark, setDark] = useState(read);
  useEffect(() => {
    const mo = new MutationObserver(() => setDark(read()));
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    return () => mo.disconnect();
  }, []);
  return dark;
}

const HABIT_GROUPS = [
  { id: "pregym", label: "Pre-gym" },
  { id: "day", label: "Daytime" },
  { id: "optional", label: "Optional" },
  { id: "night", label: "Night" },
] as const;
const HABIT_SECTIONS = new Map<string, string>();
const HABIT_TITLES = new Map<string, string>();
const HABIT_NAMES = new Map<string, string>();
for (const r of (flowMap as { records?: Array<{ id: string; title?: string; name?: string; sectionName?: string; executionType?: string }> }).records || []) {
  if (r.executionType !== "Habit" || !r.sectionName) continue;
  HABIT_SECTIONS.set(r.id, r.sectionName);
  HABIT_NAMES.set(r.id, r.title || r.name || "Habit");
  HABIT_TITLES.set((r.title || r.name || "").toLowerCase(), r.sectionName);
}
/**
 * A habit's name by feed id. TickTick drops a skipped / uncompleted habit from today's feed, so fall back to the
 * built-in map, then the last habit schedule pulled from TickTick (habitOptions, cached).
 */
function habitTitle(id: string): string | undefined {
  return HABIT_NAMES.get(id) || habitOptions().find((h) => h.id === id || `habit-${h.id}` === id)?.title;
}
function habitGroupOf(id: string, title: string): (typeof HABIT_GROUPS)[number]["id"] {
  const sec = HABIT_SECTIONS.get(id) || HABIT_TITLES.get(title.toLowerCase()) || "";
  if (/gym/i.test(sec)) return "pregym";
  if (/night/i.test(sec)) return "night";
  if (/optional/i.test(sec)) return "optional";
  return "day";
}

/**
 * Every TickTick habit for today (moved here from Doing Now and the TickTick tab, 2026-11-04):
 * open ones to check in, then the ones already checked in today (struck through).
 */
function TickTickHabits({
  ticktick,
  ledger,
  day,
  complete,
  menu,
  exclude,
  band,
}: {
  ticktick?: SourceSnapshot;
  ledger?: CompletionLedger;
  day: string;
  complete?: (t: TaskItem) => void;
  menu?: TickMenu;
  /** Leave out habits shown elsewhere (the Dashboard's area boxes) */
  exclude?: (id: string, title: string) => boolean;
  /** Daily Rhythm's top band: the four times of day side by side, every group shown (open by default) with a progress bar */
  band?: boolean;
}) {
  const { reopen } = useSiteLists();
  const logged = useLoggedToday();
  const [dayLog, setDayLog] = useState(loadDayLog);
  useEffect(() => {
    const on = () => setDayLog(loadDayLog());
    window.addEventListener(TICKTICK_DAYLOG_EVENT, on);
    return () => window.removeEventListener(TICKTICK_DAYLOG_EVENT, on);
  }, []);
  const [shutGroups, setShutGroups] = useState<Record<string, boolean>>(band ? {} : { optional: true, night: true });
  const dark = useDarkMode();
  const [msg, setMsg] = useState("");
  const { meta: typeMeta } = useMoneyMeta();
  const [keptGroups, setKeptGroups] = useState<{ day: string; ids: string[] }>({ day: "", ids: [] });
  const skippedIds = new Set([...Object.keys(logged), ...dayLog.skippedHabits, ...(dayLog.notDoneHabits || [])]);
  const offLabel = (id: string) => (logged[id] ? logged[id] === 'notdone' : (dayLog.notDoneHabits || []).includes(id) && !dayLog.skippedHabits.includes(id)) ? 'uncompleted' : 'skipped';
  const all = (ticktick?.tasks || []).filter((t) => isHabit(t) && t.status !== "done" && !exclude?.(t.id, t.title));
  const open = all.filter((t) => !skippedIds.has(t.id));
  const titleOf = (id: string) => all.find((t) => t.id === id)?.title || habitTitle(id) || "Habit";
  const skipped = [...skippedIds]
    .filter((id) => (Boolean(habitTitle(id)) || all.some((t) => t.id === id)) && !exclude?.(id, titleOf(id)))
    .map((id) => ({ id, title: titleOf(id) }));
  const openIds = new Set(all.map((t) => t.id));
  const done = Object.entries(ledger?.entries || {})
    .filter(
      ([k, e]) =>
        e.source === "ticktick" &&
        !isReopened(e) &&
        (k.split("::").length === 3 || e.taskId.startsWith("habit-")) &&
        !openIds.has(e.taskId) &&
        !exclude?.(e.taskId.split("::")[0], e.title || "") &&
        localDayKey(new Date(e.completedAt)) === day,
    )
    .map(([k, e]) => ({ key: k, id: e.taskId, title: e.title || "Habit" }));
  if (!open.length && !done.length && !skipped.length) return <p className="sk-empty">No TickTick habits today.</p>;
  const say = (m: string) => {
    setMsg(m);
    window.setTimeout(() => setMsg(""), 4000);
  };
  const skip = async (t: TaskItem) => {
    if (!(await logTickTick(t, "skipped"))) say("Skip wasn’t saved to TickTick");
  };
  const notDone = async (t: TaskItem) => {
    if (!(await logTickTick(t, "notdone"))) say("Uncompleted wasn’t saved to TickTick");
  };
  const unskip = async (id: string) => {
    if (!(await clearTickTickLog(id))) say("Undo wasn’t saved to TickTick");
  };
  // Band: one row, each time of day as wide as the sub-columns its list needs (up to 10 rows per sub-column), so a
  // long Daytime list spreads sideways instead of making the band tall. Folded or empty groups stay narrow.
  const BAND_ROWS = 10;
  const groupCount = (id: string) =>
    [open, done, skipped].reduce((n, list) => n + list.filter((t) => habitGroupOf(t.id, t.title) === id).length, 0);
  const subCols = (id: string) => (shutGroups[id] ? 0 : Math.ceil(groupCount(id) / BAND_ROWS));
  // Band: a time of day drops out once every habit in it is marked (done, skipped or uncompleted) and comes back
  // with tomorrow's list; Night only shows in dark mode, when it's actually night.
  const leftIn = (id: string) => open.filter((t) => habitGroupOf(t.id, t.title) === id).length;
  // A time of day Randy marked something in on this page stays put once it's all marked (struck through), so the
  // band doesn't reflow under his finger; it drops out on the next load, as before.
  const kept = keptGroups.day === day ? keptGroups.ids : [];
  const keep = (t: { id: string; title: string }) => {
    const g = habitGroupOf(t.id, t.title);
    if (!kept.includes(g)) setKeptGroups({ day, ids: [...kept, g] });
  };
  const groups = band
    ? HABIT_GROUPS.filter((g) => (g.id !== "night" || dark) && (kept.includes(g.id) || !(groupCount(g.id) > 0 && leftIn(g.id) === 0)))
    : HABIT_GROUPS;
  if (band && !groups.length) return <p className="sk-empty">All habits marked for today.</p>;
  const bandStyle = band
    ? ({ "--band-cols": groups.map((g) => `minmax(0, ${!subCols(g.id) ? 0.55 : subCols(g.id)}fr)`).join(" ") } as CSSProperties)
    : undefined;
  // One fixed order per time of day: by type (Cleaning, Marvel, …), then name. A habit keeps its spot when it's
  // checked in, skipped or uncompleted; only its look changes.
  type Row = { key: string; id: string; title: string; state: "open" | "done" | "off"; task?: TaskItem; type: HabitTypeId };
  const rowsOf = (gid: string): Row[] =>
    [
      ...open.map((t): Omit<Row, "type"> => ({ key: t.id, id: t.id, title: t.title, state: "open", task: t })),
      ...done.map((t): Omit<Row, "type"> => ({ key: t.key, id: t.id, title: t.title, state: "done" })),
      ...skipped.map((t): Omit<Row, "type"> => ({ key: t.id, id: t.id, title: t.title, state: "off" })),
    ]
      .filter((r) => habitGroupOf(r.id, r.title) === gid)
      .map((r) => ({ ...r, type: habitTypeOf(r.id, r.title, typeMeta) }))
      .sort((a, b) => habitTypeRank(a.type) - habitTypeRank(b.type) || a.title.localeCompare(b.title));
  // Right-click / long-press → Type… → a chunk → the type (never one long list).
  const typeItem = (r: Row): RowMenuItem => {
    const picked = Boolean(typeMeta[`habit-type:${baseHabitId(r.id)}`] && !typeMeta[`habit-type:${baseHabitId(r.id)}`].gone);
    return {
      label: `Type: ${habitTypeLabel(r.type)}…`,
      items: [
        ...HABIT_TYPE_CHUNKS.map((c): RowMenuItem => ({
          label: `${c.label}…`,
          items: HABIT_TYPES.filter((ty) => ty.chunk === c.id).map((ty): RowMenuItem => ({
            label: ty.label,
            on: r.type === ty.id,
            onSelect: () => setHabitType(r.id, ty.id),
          })),
        })),
        { label: "Back to its starting type", hidden: !picked, onSelect: () => setHabitType(r.id, null) },
      ],
    };
  };
  // Each type shows as a thin color on the row's left edge (Randy: no extra header lines); hover names it.
  const tyClass = (r: Row) => `sk-ht sk-ht-${r.type}`;
  const rowMenu = (r: Row) => () => [...(menu ? menu({ id: r.id, title: r.title, habit: true }) : []), typeItem(r)];
  return (
    <div className={`sk-habits${band ? " is-band" : ""}`} style={bandStyle} aria-label="TickTick habits today">
      {msg ? <p className="sk-cap" role="status">{msg}</p> : null}
      {groups.map((g) => {
        const rows = rowsOf(g.id);
        const left = rows.filter((r) => r.state === "open").length;
        const finCount = rows.filter((r) => r.state === "done").length;
        const total = rows.length;
        if (!total && !band) return null;
        const shut = shutGroups[g.id] ?? false;
        return (
          <div key={g.id} className={`sk-habit-group is-${g.id}${shut ? " is-shut" : ""}`} style={band ? ({ "--sub": Math.max(1, subCols(g.id)) } as CSSProperties) : undefined}>
            <button
              type="button"
              className="sk-habit-head"
              aria-expanded={!shut}
              onClick={() => setShutGroups({ ...shutGroups, [g.id]: !shut })}
            >
              <Icon name={shut ? "chevron" : "chevronDown"} size={12} />
              <strong>{g.label}</strong>
              <em>{!total ? "none today" : band ? `${finCount} of ${total}` : left ? `${left} left` : "all logged"}</em>
            </button>
            {band && total ? (
              <span className="sk-habit-bar" aria-hidden="true">
                <i style={{ width: `${Math.round((finCount / total) * 100)}%` }} />
              </span>
            ) : null}
            {shut || !total ? null : (
              <ul className="sk-daytasks">
                {rows.map((r) => (
                  <Fragment key={r.key}>
                    {r.state === "open" && r.task ? (
                      <MenuLi className={tyClass(r)} title={habitTypeLabel(r.type)} label={r.title} items={rowMenu(r)}>
                        {complete ? (
                          <Circle
                            onDone={() => {
                              keep(r);
                              complete(r.task!);
                            }}
                            label={`Check in: ${r.title}`}
                          />
                        ) : (
                          <Icon name="minus" size={12} />
                        )}
                        <span>{r.title}</span>
                        <ReviewDot id={r.id} title={r.title} />
                        <LogChip id={r.id} title={r.title} detail={r.task?.detail} />
                        <button type="button" className="sk-habit-act" onClick={() => { keep(r); void skip(r.task!); }} title="Skip today: you're choosing not to do it (TickTick Skip)">
                          Skip
                        </button>
                        <button type="button" className="sk-habit-act" onClick={() => { keep(r); void notDone(r.task!); }} title="Uncompleted: you didn't get it done (TickTick Uncompleted)">
                          Uncompleted
                        </button>
                      </MenuLi>
                    ) : r.state === "done" ? (
                      <MenuLi className={`is-done ${tyClass(r)}`} title={habitTypeLabel(r.type)} label={r.title} items={rowMenu(r)}>
                        <button
                          type="button"
                          className="sk-circle is-done"
                          onClick={() => reopen?.("ticktick", r.id)}
                          aria-label={`Uncheck ${r.title}`}
                          title="Uncheck (undo today’s check-in)"
                        >
                          <Icon name="check" size={12} />
                        </button>
                        <span>{r.title}</span>
                        <ReviewDot id={r.id} title={r.title} />
                        <em className="sk-habit-tag">done</em>
                      </MenuLi>
                    ) : (
                      <MenuLi className={`is-skipped ${tyClass(r)}`} title={habitTypeLabel(r.type)} label={r.title} items={rowMenu(r)}>
                        <Icon name="minus" size={12} />
                        <span>{r.title}</span>
                        <ReviewDot id={r.id} title={r.title} />
                        <em className="sk-habit-tag">{offLabel(r.id)}</em>
                        <button type="button" className="sk-habit-act" onClick={() => void unskip(r.id)} title="Take back the skip / uncompleted mark">
                          Undo
                        </button>
                      </MenuLi>
                    )}
                  </Fragment>
                ))}
              </ul>
            )}
          </div>
        );
      })}
    </div>
  );
}

/** Today's Marvel tasks and habits from TickTick, above the menu, each marked done or not. */
function MarvelToday({ tasks, ...rest }: { tasks: DayTask[]; complete?: (id: string) => void; reopen?: (id: string) => void; menu?: TickMenu }) {
  const [shut, toggle] = useShut("focus-marvel-today");
  if (!tasks.length) return null;
  const done = tasks.filter((t) => t.done).length;
  const off = tasks.filter((t) => !t.done && t.off).length;
  return (
    <div className="sk-mv-today sk-day-panel">
      <ListHead title="Marvel today" meta={`${done} of ${tasks.length} done${off ? ` · ${off} skipped` : ""}`} shut={shut} onToggle={toggle} />
      {shut ? null : <DayTasks tasks={tasks} {...rest} here="marvel" />}
    </div>
  );
}

function MarvelMenu({
  st,
  setSt,
}: {
  st: MarvelPicks;
  setSt: (v: MarvelPicks) => void;
}) {
  return (
    <>
      {MARVEL_MENU.map((g) => {
        const cur = st[g.id] || {};
        return (
          <div key={g.id} className={`sk-mv${cur.done ? " is-done" : ""}`}>
            <div className="sk-mv-head">
              <span className="sk-hl">{g.label}</span>
              <span className="sk-sec">
                {cur.done ? "Done" : cur.pick ? "Picked" : "Pick one"}
              </span>
            </div>
            <div className={`sk-either${cur.pick ? " has-pick" : ""}`}>
              {g.options.map((o, idx) => (
                <span key={o.id} className="sk-either-cell">
                  {idx === 1 ? <span className="sk-sec sk-or">or</span> : null}
                  <button
                    type="button"
                    title={o.d}
                    className={`sk-opt${cur.pick === o.id ? " is-on" : ""}`}
                    aria-pressed={cur.pick === o.id}
                    onClick={() =>
                      setSt({
                        ...st,
                        [g.id]: { pick: cur.pick === o.id ? undefined : o.id },
                      })
                    }
                  >
                    <span className="sk-opt-t">{o.t}</span>
                    <span className="sk-opt-d">{o.d}</span>
                  </button>
                </span>
              ))}
            </div>
            {cur.pick ? (
              <button
                type="button"
                className="sk-link sk-mv-done"
                aria-pressed={!!cur.done}
                onClick={() =>
                  setSt({ ...st, [g.id]: { ...cur, done: !cur.done } })
                }
              >
                {cur.done ? (
                  <>
                    <Icon name="check" size={14} />
                    Done today
                  </>
                ) : (
                  "Mark done"
                )}
              </button>
            ) : null}
          </div>
        );
      })}
    </>
  );
}

const count = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

/** The short-term lists (kept in Today's Short-term focus tab); one instance owns the state. */
export function useShortTermFocus() {
  const now = useFocusList("lifehub-focus-now2");
  const weeks = useFocusList("lifehub-focus-weeks2");
  const ongoing = useFocusList(ONGOING_KEY);
  const nutrition = useFocusList("lifehub-focus-nut2");
  const marvel = useFocusList("lifehub-focus-marvel-goals");
  const fitness = useFitnessFocus();
  // Short-term = what needs catching up; ongoing goals (and the fitness / nutrition / Marvel directions) aren't counted.
  const open = [...now[0], ...weeks[0], ...ongoing[0].filter((i) => i.inFocus)].filter((i) => !i.done && !isProject(i)).length;
  return { now, weeks, ongoing, nutrition, marvel, fitness, open };
}

/** Site tasks linked into a focus card's or project's lists (pin keys). Linking moves a task: its site's pool hides it. */
/** Tasks moved into a project / focus card list: pin key → the card's title. They leave their site's list and count. */
export function useFocusListPins(): Map<string, string> {
  const f = useShortTermFocus();
  const lists = [f.now[0], f.weeks[0], f.ongoing[0], f.nutrition[0], f.marvel[0]];
  const map = useMemo(() => {
    const out = new Map<string, string>();
    for (const e of lists.flat()) if (!e.done) for (const l of e.lists || []) for (const t of l.tasks) if (t.pin && !out.has(t.pin)) out.set(t.pin, e.title);
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [f.now[0], f.weeks[0], f.ongoing[0], f.nutrition[0], f.marvel[0]]);
  // Same content → same Map, so counts that depend on it don't recompute every render.
  const sig = [...map].map((x) => x.join('=')).join('|');
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => map, [sig]);
}

export function useLinkedPins(): Set<string> {
  const f = useShortTermFocus();
  const { lanes } = usePriorityPins();
  const all = [f.now[0], f.weeks[0], f.ongoing[0], f.nutrition[0], f.marvel[0]].flat();
  const pins = all.filter((e) => !e.done).flatMap((e) => (e.lists || []).flatMap((l) => l.tasks.map((t) => t.pin).filter(Boolean) as string[]));
  // …and tasks linked into another task as subtasks: only the parent counts.
  return new Set([...pins, ...linkedChildren(lanes).keys()]);
}

export const shortTermSummary = (open: number) =>
  open ? `${count(open, "thing")} to focus on` : "Nothing typed in yet";

/** Today tab: what needs real attention right now and in the next few weeks (MD tickets paid, Marvel's DNA test…). */
export function ShortTermFocus({
  focus,
  events = [],
  bills = [],
  openFinance,
  snapshots,
}: {
  focus: ReturnType<typeof useShortTermFocus>;
  events?: LinkItem[];
  bills?: BillDue[];
  openFinance?: OpenFinance;
  snapshots?: Partial<Record<SourceId, SourceSnapshot>>;
  ledger?: CompletionLedger;
}) {
  const [pursuitsShut, togglePursuits] = useShut("focus-pursuits");
  const pursuits = activePursuits(snapshots?.income);
  // Each pursuit is a full project card (same record as every project); one that's no longer active just hides.
  const activeIdeas = new Set(pursuits.map((p) => p.id.replace(/^pursuit:/, "")));
  const pursuitCards = focusListView(focus.now, (i) => Boolean(i.venture && activeIdeas.has(i.venture)));
  // A goal promoted to Short-term focus is the SAME record (so edits show in both places): it appears in the
  // top grid and on its site, and is left out of the "Ongoing goals" row below so it isn't shown twice here.
  const promoted = focusListView(focus.ongoing, (i) => Boolean(i.inFocus) && !isProject(i));
  // Projects share the record but live on their site / in Self, never in Short-term focus.
  const nowFocus = focusListView(focus.now, (i) => !isProject(i));
  const weeksFocus = focusListView(focus.weeks, (i) => !isProject(i));
  return (
    <Group
      tone="focus"
      icon="target"
      title="Short-Term Focus"
      meta={focus.open || undefined}
    >
      <FocusCards
        list={nowFocus}
        extra={[weeksFocus, promoted, focus.nutrition, focus.fitness, focus.marvel]}
        events={events}
        bills={bills}
        openFinance={openFinance}
        label="Add to short-term focus"
        empty="Nothing here yet. Press + to add what needs real attention."
      />
      <p className="sk-fd-hint">Ongoing goals now live on the Goals page, grouped by type.</p>
      <ListHead
        title="Active Pursuits"
        meta={`${pursuits.length} · Venture Lab ideas marked active or building`}
        shut={pursuitsShut}
        onToggle={togglePursuits}
      />
      {pursuitsShut ? null : pursuitCards[0].length ? (
        <FocusCards
          list={pursuitCards}
          events={events}
          bills={bills}
          openFinance={openFinance}
          label="Active pursuit"
          noAdd
        />
      ) : pursuits.length ? (
        <p className="sk-fd-hint">Setting up {pursuits.length === 1 ? "this pursuit's project" : `projects for ${pursuits.length} pursuits`}…</p>
      ) : (
        <p className="sk-fd-hint">Nothing from the Venture Lab yet. Open the Venture Lab once and its active and building ideas show up here.</p>
      )}
    </Group>
  );
}

/** Fine Shyte v3 split (Body site, 2026-10-27, with the PF swaps and R22 adds): which gym day it is. Index = Date.getDay(). */
const GYM_SPLIT: Array<{ day: string; focus: string; note: string; rest?: boolean }> = [
  { day: "Sun", focus: "Off", note: "Rest day", rest: true },
  { day: "Mon", focus: "Lats + chest", note: "Incline DB press first, then pulldowns and rows" },
  { day: "Tue", focus: "Arms + side delts", note: "Biceps, triceps, laterals · dead-bug finisher" },
  { day: "Wed", focus: "Legs A", note: "Squat pattern, single-leg, side glutes, right knee" },
  { day: "Thu", focus: "Nothing", note: "Totally off: no gym today", rest: true },
  { day: "Fri", focus: "Upper back + shoulders", note: "Posture, rear delts, arms · cable fly" },
  { day: "Sat", focus: "Legs B", note: "Single-leg RDL, pull-through, ham curl · reverse-crunch finisher" },
];
const BODY_GYM_URL = "https://randymcfarland1227-wq.github.io/";
/** Fitness's tool row: today's gym day from the split, and the next gym day. */
function GymDay({ day }: { day: string }) {
  const d = new Date(`${day}T12:00:00`);
  const i = Number.isNaN(d.getTime()) ? new Date().getDay() : d.getDay();
  const today = GYM_SPLIT[i];
  const next = [1, 2, 3, 4, 5, 6].map((n) => GYM_SPLIT[(i + n) % 7]).find((x) => !x.rest);
  return (
    <div className={`sk-gymday${today.rest ? " is-rest" : ""}`} aria-label="Today's gym day">
      <div className="sk-gymday-top">
        <span className="sk-gymday-dow">{today.day}</span>
        <b>{today.rest ? (today.focus === "Off" ? "Rest day" : "No gym") : today.focus}</b>
      </div>
      <small>{today.note}</small>
      <div className="sk-gymday-row">
        {next ? <span>Next: <b>{next.day} · {next.focus}</b></span> : null}
        <a href={BODY_GYM_URL} target="_blank" rel="noopener noreferrer" title="Today's workout on the Body site">Workout ↗</a>
      </div>
    </div>
  );
}

/** Daily Rhythm's data for today (water, Marvel picks, each area's TickTick rows, the row menu): shared by the Daily Rhythm tab and the Dashboard. */
function useRhythm({ snapshots, ledger, completeHabit, focus }: { snapshots?: Snaps; ledger?: CompletionLedger; completeHabit?: (t: TaskItem) => void; focus: ReturnType<typeof useShortTermFocus> }) {
  const day = useDayKey();
  const [water, setWater] = useDayState<number>("lifehub-focus-water", 0);
  const [picks, setPicks] = useDayState<MarvelPicks>(
    "lifehub-focus-marvel-pick",
    {},
  );
  // Skipped / uncompleted today (here or in the TickTick app) shows struck through in every group, not just Habits.
  const off = useTickTickOff();
  const habitName = habitTitle;
  const rl = useRhythmLists();
  const habitReview = useHabitReview();
  const { reopen } = useSiteLists();
  const BASE: Record<FocusSectionId, (title: string) => boolean> = {
    nutrition: (t) => NUTRITION_RE.test(t) && !/marvel|plant/i.test(t),
    fitness: (t) => FITNESS_RE.test(t) && !/marvel/i.test(t),
    marvel: (t) => /marvel/i.test(t),
  };
  const inList = (sec: FocusSectionId) => (id: string, title: string) =>
    Boolean(rl.lists.add[id]?.includes(sec)) ||
    (!rl.lists.hide[id]?.includes(sec) && (BASE[sec](title) || (sec === "nutrition" && NUTRITION_HABIT_IDS.has(baseHabitId(id)))));
  const fitToday = tickTickToday(inList("fitness"), snapshots?.ticktick, ledger, day, off, habitName);
  const nutToday = tickTickToday(inList("nutrition"), snapshots?.ticktick, ledger, day, off, habitName);
  const marvelToday = tickTickToday(inList("marvel"), snapshots?.ticktick, ledger, day, off, habitName);
  const tickTask = (id: string) => (snapshots?.ticktick?.tasks || []).find((t) => t.id === id);
  const completeId = (id: string) => {
    const t = tickTask(id);
    if (t) completeHabit?.(t);
  };
  const reopenId = (id: string) => reopen?.("ticktick", id);
  // Drink tracker: reaching every bottle checks off the matching TickTick water habit too.
  const setWaterAndLog = (n: number) => {
    setWater(n);
    if (n < BOTTLES) return;
    const hit = nutToday.find((t) => !t.done && !t.off && t.id && /water|bottle/i.test(t.title));
    if (hit?.id) completeId(hit.id);
  };
  // Right-click any TickTick row: add it to / take it off a Daily Rhythm list, a Short-term focus card or a goal.
  const focusLists = [focus.now, focus.weeks, focus.nutrition, focus.fitness, focus.marvel];
  const cardMenu = (lists: Array<readonly [Entry[], (next: Entry[]) => void]>, kind: string, t: { id: string; title: string; habit?: boolean }) =>
    lists.flatMap(([items, save]) =>
      items.filter((e) => !e.done).map((e): RowMenuItem => {
        const on = Boolean(e.links?.some((l) => l.id === t.id));
        return {
          label: `${on ? "Remove from" : "Add to"} ${kind} · ${e.title}`,
          on,
          onSelect: () =>
            save(items.map((x) => (x.id !== e.id ? x : {
              ...x,
              links: on ? (x.links || []).filter((l) => l.id !== t.id) : [...(x.links || []), { id: t.id, title: t.title, kind: t.habit ? "habit" : "task" }],
              at: new Date().toISOString(),
            }))),
        };
      }),
    );
  const tickMenu: TickMenu = (t) => [
    // Habits: mark for the weekly review with a note (a yellow dot shows on the title until it's reviewed).
    ...(t.habit ? habitReview.menuItems(t.id, t.title) : []),
    ...(["nutrition", "fitness", "marvel"] as FocusSectionId[]).map((sec): RowMenuItem => {
      const on = inList(sec)(t.id, t.title);
      return { label: `${on ? "Remove from" : "Add to"} ${SECTION_NAME[sec]} today`, on, onSelect: () => (on ? rl.remove(t.id, sec) : rl.add(t.id, sec)) };
    }),
    ...cardMenu(focusLists, "focus", t),
    ...cardMenu([focus.ongoing], "goal", t),
  ];
  // Goals typed for this area (Goals page group "Nutrition", "Fitness", "Marvel") that aren't already in its focus list.
  const areaGoals = (sec: FocusSectionId) =>
    focusListView(focus.ongoing, (i) => !i.done && !isProject(i) && i.section !== sec && goalGroupOf(i).toLowerCase().includes(sec === "fitness" ? "fit" : sec));
  return { day, water, setWaterAndLog, picks, setPicks, off, inList, nutToday, fitToday, marvelToday, completeId, reopenId, tickMenu, areaGoals };
}

export function FocusSection({
  snapshots,
  ledger,
  enter,
  focus,
  events = [],
  bills = [],
  openFinance,
  completeHabit,
  bare,
}: {
  /** Inside a Today tab: no Section box or title row of its own */
  bare?: boolean;
  /** Check in a TickTick habit (same path as the TickTick tab used) */
  completeHabit?: (t: TaskItem) => void;
  focus: ReturnType<typeof useShortTermFocus>;
  events?: LinkItem[];
  bills?: BillDue[];
  openFinance?: OpenFinance;
  snapshots?: Snaps;
  ledger?: CompletionLedger;
  enter: (id: SpaceId) => void;
}) {
  const day = useDayKey();
  const nutritionLists = assignedFocusLists(focus, "nutrition");
  const fitnessLists = assignedFocusLists(focus, "fitness");
  const marvelLists = assignedFocusLists(focus, "marvel");
  const [daysShut, toggleDays] = useShut("focus-fit-today");
  const { water, setWaterAndLog, picks, setPicks, nutToday, fitToday, marvelToday, completeId, reopenId, tickMenu, areaGoals } = useRhythm({ snapshots, ledger, completeHabit, focus });
  const goalsBlock = (sec: FocusSectionId) => {
    const g = areaGoals(sec);
    return g[0].length ? (
      <>
        <ListHead title={`${SECTION_NAME[sec]} goals`} />
        <FocusCards list={g} events={events} bills={bills} openFinance={openFinance} defaults={{ ongoing: true, goalType: SECTION_NAME[sec] }} label={`Add a ${SECTION_NAME[sec].toLowerCase()} goal`} empty="" />
      </>
    ) : null;
  };
  const [nfShut, toggleNf] = useFold("rhythm-nutrition");
  const [ftShut, toggleFt] = useFold("rhythm-fitness");
  const [mvShut, toggleMv] = useFold("rhythm-marvel");
  const [hbShut, toggleHb] = useFold("rhythm-habits");
  const marvelDone = MARVEL_MENU.filter((g) => picks[g.id]?.done).length;
  const habitsOpen = (snapshots?.ticktick?.tasks || []).filter((t) => isHabit(t) && t.status !== "done").length;
  const summary = `${water} of ${BOTTLES} bottles · Marvel ${marvelDone} of ${MARVEL_MENU.length}`;
  // Layout (2026-11-29, Randy): habits on top, split by time of day (TickTick's own sections), then a dividing line,
  // then Nutrition | Fitness | Marvel side by side. Inside each area: today's inputs first, its goals at the bottom.
  // Each group folds to its header (remembered). Folded areas stack in one narrow column; open ones take a column each.
  // Shared rows (2026-11-30, Randy's mock-up): every area has the same three rows (its habits, its tool, its goals)
  // and each row lines up across Nutrition | Fitness | Marvel (CSS subgrid on .sk-rhythm-areas).
  const zone = (kind: "habits" | "tool" | "goals", label: string, kids: ReactNode) => (
    <div className={`sk-rz is-${kind}`}>
      <span className="sk-rz-tag">{label}</span>
      {kids}
    </div>
  );
  const groups: Array<{ id: string; shut: boolean; weight: number; el: ReactNode }> = [
    { id: "nutrition", shut: nfShut, weight: 1, el: (
    <Group
      shut={nfShut}
      onToggle={toggleNf}
      tone="habit"
      className="is-nutrition"
      icon="apple"
      title="Nutrition"
      meta={`${water} of ${BOTTLES} bottles`}
    >
      {zone("habits", "Habits", (
        <div className="sk-mv-today sk-day-panel">
          <ListHead
            title="Nutrition today"
            meta={`${nutToday.filter((t) => t.done).length} of ${nutToday.length} done`}
            shut={daysShut}
            onToggle={toggleDays}
          />
          {daysShut ? null : <DayTasks tasks={nutToday} complete={completeId} reopen={reopenId} menu={tickMenu} here="nutrition" />}
        </div>
      ))}
      {zone("tool", "Water & macros", (
        <>
          <Water water={water} setWater={setWaterAndLog} />
          <div className="sk-macros" aria-label="Daily macro target">
            <div className="sk-macros-top">
              <b>{CUT_MACROS.kcal} kcal</b>
              <small>daily target · cut toward 209–214 lb</small>
            </div>
            <div className="sk-macros-row">
              <span className="is-p"><b>P{CUT_MACROS.p}</b>g</span>
              <span className="is-c"><b>C{CUT_MACROS.c}</b>g</span>
              <span className="is-f"><b>F{CUT_MACROS.f}</b>g</span>
              <a href={BODY_FOOD_URL} target="_blank" rel="noopener noreferrer" title="An example day of eating on the Body site: an example, not a prescription">
                Example day ↗
              </a>
            </div>
          </div>
          {(() => {
            const m = nutToday.find((t) => t.id && baseHabitId(t.id) === MACROS_BASE_ID);
            return <EatingCheck compact checkIn={m?.id && !m.done ? () => completeId(m.id!) : undefined} checkedIn={Boolean(m?.done)} />;
          })()}
          <button
            type="button"
            className="sk-link sk-fc-log"
            onClick={() => enter("body")}
          >
            Log in the tracker
            <Icon name="chevron" size={14} />
          </button>
        </>
      ))}
      {zone("goals", "Goals", (
        <>
          {goalsBlock("nutrition")}
          <ListHead title="Nutrition focus" />
          <FocusCards list={nutritionLists[3]} extra={nutritionLists.filter((_, i) => i !== 3)} events={events} bills={bills} openFinance={openFinance} defaults={{ section: 'nutrition', ongoing: true }} label="Add a nutrition focus" empty="Add what you’re working on with nutrition." />
        </>
      ))}
    </Group>
    ) },
    { id: "fitness", shut: ftShut, weight: 1, el: (
    <Group
      shut={ftShut}
      onToggle={toggleFt}
      tone="habit"
      className="is-fitness"
      icon="steps"
      title="Fitness"
      meta={`${fitToday.filter((t) => t.done).length} of ${fitToday.length} done`}
    >
      {zone("habits", "Habits", (
        <div className="sk-mv-today sk-day-panel">
          <ListHead
            title="Fitness today"
            meta={fitToday.some((t) => !t.done && t.off) ? `${fitToday.filter((t) => !t.done && t.off).length} skipped` : `${fitToday.filter((t) => t.done).length} of ${fitToday.length} done`}
            shut={daysShut}
            onToggle={toggleDays}
          />
          {daysShut ? null : <DayTasks tasks={fitToday} complete={completeId} reopen={reopenId} menu={tickMenu} here="fitness" />}
        </div>
      ))}
      {zone("tool", "Gym day", <GymDay day={day} />)}
      {zone("goals", "Goals", (
        <>
          {goalsBlock("fitness")}
          <ListHead title="Fitness focus" />
          <FocusCards list={fitnessLists[4]} extra={fitnessLists.filter((_, i) => i !== 4)} events={events} bills={bills} openFinance={openFinance} defaults={{ section: 'fitness', ongoing: true, push: 2, since: localDayKey() }} label="Add a fitness focus" empty="Add what you’re working on with fitness." />
        </>
      ))}
    </Group>
    ) },
    { id: "marvel", shut: mvShut, weight: 1, el: (
    <Group
      shut={mvShut}
      onToggle={toggleMv}
      tone="marvel"
      className="is-marvel"
      icon="paw"
      title="Marvel"
      meta={`${marvelDone} of ${MARVEL_MENU.length} picks`}
    >
      {zone("habits", "Habits", <MarvelToday tasks={marvelToday} complete={completeId} reopen={reopenId} menu={tickMenu} />)}
      {zone("tool", "This or that", <MarvelMenu st={picks} setSt={setPicks} />)}
      {zone("goals", "Goals", (
        <>
          {goalsBlock("marvel")}
          <ListHead title="Short-term goals" />
          <FocusCards list={marvelLists[5]} extra={marvelLists.filter((_, i) => i !== 5)} events={events} bills={bills} openFinance={openFinance} defaults={{ section: 'marvel', ongoing: true }} label="Add a Marvel focus" empty="Add what you’re working on with Marvel right now." />
        </>
      ))}
    </Group>
    ) },
  ];
  const habitsBand = (
    <Group
      shut={hbShut}
      onToggle={toggleHb}
      tone="habit"
      className="is-habits"
      icon="repeat"
      title="Habits"
      meta={`${habitsOpen} left today`}
    >
      <TickTickHabits band ticktick={snapshots?.ticktick} ledger={ledger} day={day} complete={completeHabit} menu={tickMenu} />
    </Group>
  );
  const cols: Array<{ key: string; weight: number; shut: boolean; els: ReactNode[] }> = [];
  let stack: (typeof cols)[number] | null = null;
  for (const grp of groups) {
    const el = <Fragment key={grp.id}>{grp.el}</Fragment>;
    if (!grp.shut) cols.push({ key: grp.id, weight: grp.weight, shut: false, els: [el] });
    else if (stack) stack.els.push(el);
    else {
      stack = { key: "shut", weight: 0.7, shut: true, els: [el] };
      cols.push(stack);
    }
  }
  // All three folded (Randy, Dec 31): no open column to sit beside, so the folded cards share one row across the
  // full width (wrapping when narrow) instead of squeezing into the narrow folded column.
  const allShut = cols.length === 1 && cols[0].shut;
  const template = cols.map((c) => (c.shut ? "minmax(200px, .55fr)" : `minmax(0, ${c.weight}fr)`)).join(" ");
  const body = (
      <div id={bare ? "sk-rhythm" : undefined} className="sk-rhythm-v2" data-day={day}>
        {habitsBand}
        <div className="sk-rhythm-rule" role="separator">
          <span>Nutrition · Fitness · Marvel</span>
        </div>
        <div className={`sk-trio sk-rhythm sk-rhythm-areas${allShut ? " is-all-shut" : ""}`} style={allShut ? undefined : ({ "--rhythm-cols": template } as CSSProperties)}>
          {allShut ? cols[0].els : cols.map((c) =>
            c.shut ? (
              <div key={c.key} className="sk-rhythm-stack">
                {c.els}
              </div>
            ) : (
              c.els
            ),
          )}
        </div>
      </div>
  );
  // In a Today pane the columns keep their own titles (fold buttons), like the Daily Brief buckets.
  return bare ? <PaneHeadContext.Provider value={undefined}>{body}</PaneHeadContext.Provider> : (
    <Section id="focus" title="Daily Rhythm & Routine" summary={summary}>
      {body}
    </Section>
  );
}

/** Send-to-Doing-Now toggle for a focus list or task (pinned under Self, see lib/focusPins.ts). */
/** Doing Now from a focus row: On Deck or straight to the Action List (pinKey or a self id). */
export function SendToDoing({ id, pin, label, lanes, compact }: { id?: string; pin?: string; label: string; lanes: LaneMap; /** Icon-only, for a project row's tool cluster (one-line rows, Randy 12-25) */ compact?: boolean }) {
  const key = pin || pinKey("self", id!);
  const lane = lanes[key]?.lane;
  const on = Boolean(lane);
  const where = lane === DECK ? "On Deck" : "Action List";
  if (compact) {
    return (
      <span className="sk-ftg-pins is-compact">
        <button
          type="button"
          className={`sk-ftg-pin${on ? " is-on" : ""}`}
          aria-pressed={on}
          title={on ? `In ${where} — click to take “${label}” out` : `Add “${label}” to On Deck`}
          aria-label={on ? `Take ${label} out of Doing Now` : `Add ${label} to On Deck`}
          onClick={(e) => {
            e.stopPropagation();
            if (on) unpin(key);
            else placePin(key, DECK);
          }}
        >
          <Icon name="pin" size={12} />
        </button>
        {lane === PLAN ? null : (
          <button
            type="button"
            className="sk-ftg-pin"
            title={`Put “${label}” on the Action List`}
            aria-label={`Add ${label} to the Action List`}
            onClick={(e) => {
              e.stopPropagation();
              placePin(key, PLAN);
            }}
          >
            <Icon name="todo" size={12} />
          </button>
        )}
      </span>
    );
  }
  return (
    <span className="sk-ftg-pins">
      <button
        type="button"
        className={`sk-ftg-pin${on ? " is-on" : ""}`}
        aria-pressed={on}
        title={on ? `In ${where} — click to take “${label}” out` : `Add “${label}” to On Deck`}
        aria-label={on ? `Take ${label} out of Doing Now` : `Add ${label} to On Deck`}
        onClick={(e) => {
          e.stopPropagation();
          if (on) unpin(key);
          else placePin(key, DECK);
        }}
      >
        <Icon name="pin" size={12} />
        <span>{on ? where : "Add to On Deck"}</span>
      </button>
      {lane === PLAN ? null : (
        <button
          type="button"
          className="sk-ftg-pin"
          title={`Put “${label}” on the Action List`}
          aria-label={`Add ${label} to the Action List`}
          onClick={(e) => {
            e.stopPropagation();
            placePin(key, PLAN);
          }}
        >
          <span>{on ? "→ Action List" : "Action List"}</span>
        </button>
      )}
    </span>
  );
}

/** One short-term focus card's sub-list tasks, folded or open (fold state remembered per card). */
function FocusTaskGroup({ card, code, tag, lanes, fin, onToggle, folded }: { card: Entry; code: string; tag: string; lanes: LaneMap; fin: ReturnType<typeof useFinSummary>; folded?: boolean; onToggle: (listId: string, taskId: string) => void }) {
  const [collapsed, toggle] = useFold(`self-focus-${card.id}`, folded);
  // Finance links ride along as context rows (amount / plan), never counted as tasks.
  const lists = (card.lists || [])
    .filter(isTaskList)
    .map((l) => ({ l, tasks: l.tasks.filter((t) => !t.fin), fins: l.tasks.filter((t) => t.fin) }))
    .filter((x) => x.tasks.length || x.fins.length);
  const open = lists.reduce((n, x) => n + x.tasks.filter((t) => !t.done).length, 0);
  const done = lists.reduce((n, x) => n + x.tasks.filter((t) => t.done).length, 0);
  const finance = lists.reduce((n, x) => n + x.fins.length, 0) + (card.fin?.length || 0);
  return (
    <div className={`sk-ftg${collapsed ? " is-folded" : ""}`}>
      <div className="sk-ftg-headrow">
      <button type="button" className="sk-ftg-head" onClick={toggle} aria-expanded={!collapsed}>
        <span className="sk-ftg-caret" aria-hidden="true">{collapsed ? "▸" : "▾"}</span>
        <span className="sk-ftg-title">{card.title}</span>
        <span className="sk-ftg-meta">{tag} · {open ? `${open} open` : isProject(card) ? (finance ? `${finance} finance links` : "Open project") : done ? "all done" : "no steps yet"}{done ? ` · ${done} done` : ""}</span>
      </button>
      <button type="button" className="sk-link" aria-label={`Open ${card.title} details`} onClick={() => openProject(card.id)}>Details</button>
      {open || isProject(card) ? <SendToDoing id={focusCardId(code, card.id)} label={card.title} lanes={lanes} /> : null}
      </div>
      {collapsed ? null : lists.map(({ l, tasks, fins }) => {
        const left = tasks.filter((t) => !t.done);
        const ordered = [...left, ...tasks.filter((t) => t.done)];
        return (
          <div key={l.id} className="sk-ftg-sub">
            <div className="sk-ftg-subhead">
              <span className="sk-ftg-subname">{l.name}</span>
              <span className="sk-ftg-subcount">{tasks.length ? (left.length ? `${left.length} open` : "done") : `${fins.length} finance`}</span>
              {left.length ? <SendToDoing id={focusListId(code, card.id, l.id)} label={`${card.title} · ${l.name}`} lanes={lanes} /> : null}
            </div>
            <ul className="sk-ftg-list">
              {ordered.map((t) => (
                <li key={t.id} className={t.done ? "is-done" : ""}>
                  <button
                    type="button"
                    className={`sk-circle${t.done ? " is-on" : ""}`}
                    aria-pressed={t.done}
                    aria-label={t.pin ? `Open ${card.title} to check off ${t.text}` : `Mark ${t.text} ${t.done ? "not done" : "done"}`}
                    onClick={() => (t.pin ? openProject(card.id) : onToggle(l.id, t.id))}
                  >
                    <Icon name="check" size={12} />
                  </button>
                  <span className="sk-ftg-text">{t.text}</span>
                  {t.due ? <span className="sk-ftg-due">{new Date(`${t.due}T12:00`).toLocaleDateString(undefined, { month: "short", day: "numeric" })}</span> : null}
                  {t.done ? null : <SendToDoing id={focusTaskId(code, card.id, l.id, t.id)} label={t.text} lanes={lanes} />}
                </li>
              ))}
              {fins.map((t) => {
                const f = fin(t.fin!);
                return (
                  <li key={t.id} className={`sk-ftg-fin${f.cleared ? " is-done" : ""}`} title="Finance item — shown for context, not counted as a task">
                    <span className={`sk-fin-dot${f.cleared ? " is-on" : ""}`} aria-label={f.cleared ? "Cleared in Finance" : "Linked to Finance"} />
                    <span className="sk-ftg-text">{t.text}</span>
                    {f.text ? <small className="sk-ftg-finamt">{f.text}</small> : null}
                    {f.plan ? <small className={`sk-fd-plan is-${f.planState}`}>{f.plan}</small> : null}
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}
    </div>
  );
}

/** Self tab / Self site card: the tasks inside each Short-term focus card, grouped by card. Same records as the cards, so checking one here checks it there. */
export function FocusTaskBoard({ compact, bills }: { compact?: boolean; bills?: BillDue[] } = {}) {
  const [now, saveNow] = useFocusList("lifehub-focus-now2");
  const [weeks, saveWeeks] = useFocusList("lifehub-focus-weeks2");
  const [ongoing, saveOngoing] = useFocusList(ONGOING_KEY);
  const { lanes } = usePriorityPins();
  const fin = useFinSummary(bills);
  const groups: Array<{ card: Entry; code: string; tag: string; items: Entry[]; save: (e: Entry[]) => void }> = [
    ...now.map((card) => ({ card, code: "n", tag: "Right now", items: now, save: saveNow })),
    ...weeks.map((card) => ({ card, code: "w", tag: "Next few weeks", items: weeks, save: saveWeeks })),
    ...ongoing.filter((c) => c.inFocus || isProject(c)).map((card) => ({ card, code: "o", tag: "Ongoing", items: ongoing, save: saveOngoing })),
  ].filter((g) => !g.card.done && !isProject(g.card)).sort((a, b) =>
    Number(Boolean(lanes[pinKey("self", focusCardId(a.code, a.card.id))]?.lane)) -
    Number(Boolean(lanes[pinKey("self", focusCardId(b.code, b.card.id))]?.lane)));
  // Projects (made in Self) are their own thing: listed apart, folded, not mixed into the focus tasks.
  const projects = [...now, ...weeks, ...ongoing].filter((c) => isProject(c) && !c.done && !c.venture);
  const saveOf = (c: Entry) => (now.some((x) => x.id === c.id) ? [now, saveNow] as const : weeks.some((x) => x.id === c.id) ? [weeks, saveWeeks] as const : [ongoing, saveOngoing] as const);
  const openCount = groups.reduce((n, g) => n + (g.card.lists || []).filter(isTaskList).reduce((m, l) => m + l.tasks.filter((t) => !t.fin && !t.done).length, 0), 0);
  return (
    <section className={`self-focus-tasks${compact ? " is-compact" : ""}`}>
      {projects.length ? (
        <div className="self-projects">
          <p className="task-split-label">Projects · {projects.length}</p>
          {projects.map((p) => {
            const tasks = (p.lists || []).filter(isTaskList).flatMap((l) => l.tasks);
            const [items, save] = saveOf(p);
            return (
              <FocusTaskGroup
                key={p.id}
                card={p}
                code={now.some(c => c.id === p.id) ? "n" : weeks.some(c => c.id === p.id) ? "w" : "o"}
                tag={`Project · ${tasks.length} items`}
                lanes={lanes}
                fin={fin}
                folded
                onToggle={(listId, taskId) =>
                  save(items.map((c) => (c.id !== p.id ? c : {
                    ...c,
                    lists: (c.lists || []).map((l) => (l.id !== listId ? l : { ...l, tasks: l.tasks.map((t) => (t.id === taskId ? { ...t, done: !t.done } : t)) })),
                  })))
                }
              />
            );
          })}
        </div>
      ) : null}
      {compact ? (
        <p className="task-split-label">Focus tasks · {openCount}</p>
      ) : (
        <div className="ledger-heading">
          <div>
            <p className="section-label">Short-term focus</p>
            <h2>Focus tasks · {openCount}</h2>
          </div>
        </div>
      )}
      {groups.length ? (
        groups.map((g) => (
          <FocusTaskGroup
            key={g.card.id}
            card={g.card}
            code={g.code}
            tag={g.tag}
            lanes={lanes}
            fin={fin}
            onToggle={(listId, taskId) =>
              g.save(g.items.map((c) => (c.id !== g.card.id ? c : {
                ...c,
                lists: (c.lists || []).map((l) => (l.id !== listId ? l : { ...l, tasks: l.tasks.map((t) => (t.id === taskId ? { ...t, done: !t.done } : t)) })),
              })))
            }
          />
        ))
      ) : (
        <p className="local-note">No tasks inside your Short-term focus cards yet. Add them on a card in Today → Short-term focus.</p>
      )}
    </section>
  );
}

/** One editor for a project opened from Self or Doing now. */
export function SelfProjectHost({ bills, events, openFinance }: { bills: BillDue[]; events: LinkItem[]; openFinance?: OpenFinance }) {
  const focus = useShortTermFocus();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  useEffect(() => {
    const open = (event: Event) => setSelectedId(String((event as CustomEvent).detail));
    window.addEventListener(OPEN_PROJECT_EVENT, open);
    return () => window.removeEventListener(OPEN_PROJECT_EVENT, open);
  }, []);
  const collection = [focus.now, focus.weeks, focus.ongoing, focus.nutrition, focus.fitness, focus.marvel].find(([items]) => items.some(item => item.id === selectedId));
  const item = collection?.[0].find(item => item.id === selectedId);
  if (!collection || !item) return null;
  return <FocusEntryDialog item={item} bills={bills} events={events} openFinance={openFinance}
    update={patch => collection[1](collection[0].map(current => current.id === item.id ? { ...current, ...patch } : current))}
    remove={() => { collection[1](collection[0].filter(current => current.id !== item.id)); setSelectedId(null); }}
    close={() => setSelectedId(null)} />;
}

/* ---------- Today › Dashboard: Daily Rhythm as area lists ---------- */

type Meal = { id: string; name: string; p: number; c: number; f: number; kcal: number; at: string; day: string; gone?: boolean };
const MEAL_KEY = "lifehub-meal-log";
const MEAL_EVENT = "lifehub:meal-log";
/** Today's meals: one record per meal in a cloud-synced map (newest wins per id; removing marks it gone). */
function useMeals(day: string): [Meal[], (next: Meal[]) => void] {
  const [all, setAll] = useState<Record<string, Meal>>(() => readSaved<Record<string, Meal>>(MEAL_KEY, {}));
  useEffect(() => {
    const on = () => setAll(readSaved<Record<string, Meal>>(MEAL_KEY, {}));
    window.addEventListener(MEAL_EVENT, on);
    window.addEventListener("lifehub:synced", on);
    return () => {
      window.removeEventListener(MEAL_EVENT, on);
      window.removeEventListener("lifehub:synced", on);
    };
  }, []);
  const today = Object.values(all).filter((m) => m.day === day && !m.gone).sort((a, b) => a.id.localeCompare(b.id));
  const save = (next: Meal[]) => {
    const at = new Date().toISOString();
    const out = { ...all };
    const keep = new Set(next.map((m) => m.id));
    for (const m of today) if (!keep.has(m.id)) out[m.id] = { ...m, gone: true, at };
    for (const m of next) if (!all[m.id]) out[m.id] = m;
    writeSaved(MEAL_KEY, out);
    setAll(out);
    window.dispatchEvent(new Event(MEAL_EVENT));
  };
  return [today, save];
}
const MACRO_ROWS = [
  { id: "kcal", label: "Calories", unit: "", target: 2450 },
  { id: "p", label: "Protein", unit: "g", target: CUT_MACROS.p },
  { id: "c", label: "Carbs", unit: "g", target: CUT_MACROS.c },
  { id: "f", label: "Fat", unit: "g", target: CUT_MACROS.f },
] as const;
const num = (v: string) => Math.max(0, Number(v.replace(/[^\d.]/g, "")) || 0);

/** Log a meal (name + P / C / F, calories worked out if left blank); today's meals add up into "so far". */
function MealLog({ meals, setMeals, day }: { meals: Meal[]; setMeals: (m: Meal[]) => void; day: string }) {
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ name: "", p: "", c: "", fat: "", kcal: "" });
  const add = () => {
    const p = num(f.p), c = num(f.c), fat = num(f.fat);
    const kcal = num(f.kcal) || Math.round(p * 4 + c * 4 + fat * 9);
    if (!f.name.trim() && !kcal) return;
    setMeals([...meals, { id: `m${Date.now().toString(36)}`, name: f.name.trim() || "Meal", p, c, f: fat, kcal, at: new Date().toISOString(), day }]);
    setF({ name: "", p: "", c: "", fat: "", kcal: "" });
    setOpen(false);
  };
  return (
    <div className="hb-meals">
      {meals.length ? (
        <ul className="hb-rows">
          {meals.map((m) => (
            <li key={m.id}>
              <span className="hb-row-t">{m.name}</span>
              <small>{m.kcal} kcal · P{m.p} C{m.c} F{m.f}</small>
              <button type="button" className="hb-x" onClick={() => setMeals(meals.filter((x) => x.id !== m.id))} aria-label={`Remove ${m.name}`} title="Remove this meal">
                ×
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {open ? (
        <form className="hb-mealform" onSubmit={(e) => { e.preventDefault(); add(); }}>
          <input autoFocus placeholder="What did you eat?" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} aria-label="Meal" />
          <input inputMode="decimal" placeholder="P g" value={f.p} onChange={(e) => setF({ ...f, p: e.target.value })} aria-label="Protein grams" />
          <input inputMode="decimal" placeholder="C g" value={f.c} onChange={(e) => setF({ ...f, c: e.target.value })} aria-label="Carb grams" />
          <input inputMode="decimal" placeholder="F g" value={f.fat} onChange={(e) => setF({ ...f, fat: e.target.value })} aria-label="Fat grams" />
          <input inputMode="decimal" placeholder="kcal" value={f.kcal} onChange={(e) => setF({ ...f, kcal: e.target.value })} aria-label="Calories (blank = worked out)" title="Leave blank to work it out from P / C / F" />
          <button type="submit" className="sk-btn is-small is-prominent">Log</button>
          <button type="button" className="sk-link" onClick={() => setOpen(false)}>Cancel</button>
        </form>
      ) : (
        <button type="button" className="hb-addrow" onClick={() => setOpen(true)}>
          + Log a meal
        </button>
      )}
    </div>
  );
}

type DashProg = { pct: number | null; done: number; total: number };
type DashPanel = (p: { title: string; icon: string; accent: string; meta?: ReactNode; onOpen?: () => void; className?: string; children: ReactNode }) => ReactNode;

/** An area's goals as small tiles: title, % bar, the next open step. Tells "what am I working on" at a glance. */
function GoalTiles({ items, progress, empty }: { items: Entry[]; progress: (e: Entry) => DashProg; empty: string }) {
  if (!items.length) return <p className="hb-empty">{empty}</p>;
  return (
    <div className="hb-gtiles">
      {items.map((e) => {
        const p = progress(e);
        const next = (e.lists || []).flatMap((l) => (l.kind === "notes" ? [] : l.tasks)).find((t) => !t.done)?.text;
        return (
          <div key={e.id} className="hb-gtile" title={p.total ? `${p.done} of ${p.total} steps` : "No steps yet"}>
            <div className="hb-gtile-top">
              <b>{e.title}</b>
              {e.venture && e.noRing ? <span>Running</span> : p.total ? <span>{p.pct ?? 0}%</span> : null}
            </div>
            {p.total && !(e.venture && e.noRing) ? <i className="hb-minibar"><b style={{ width: `${p.pct ?? 0}%` }} /></i> : null}
            {next ? <small>Next: {next}</small> : e.why ? <small>{e.why}</small> : null}
          </div>
        );
      })}
    </div>
  );
}

/** A macro, compact: label, so far / target, a thin bar. */
function MacroRing({ label, got, target, unit, color }: { label: string; got: number; target: number; unit: string; color: string }) {
  const pct = Math.min(100, Math.round((got / target) * 100));
  return (
    <div className={`hb-mstat${got >= target ? " is-hit" : ""}`} style={{ "--c": color } as CSSProperties}>
      <span>{label}</span>
      <b>
        {got.toLocaleString()}
        <small> / {target.toLocaleString()}{unit}</small>
      </b>
      <i className="hb-minibar"><b style={{ width: `${pct}%` }} /></i>
    </div>
  );
}

const MACRO_COLOR: Record<string, string> = { kcal: "#f5b942", p: "#ff8fb1", c: "#7aa7ff", f: "#b48cff" };

/**
 * The Dashboard's area boxes, from the same data as Daily Rhythm (useRhythm), each laid out around what the area
 * is about: Nutrition = water + macro rings, goals, meals; Fitness = goals I'm working on, then today's tasks /
 * habits; Marvel = This or That first; Habits & tasks = a T-chart (tasks left, habits right).
 * Rendered through the board's own Panel (zoom / collapse per box).
 */
/** Marvel's This or That for the dashboard: one tile per need (Sniff / Move / Think), two choices with an "or" between,
 * the pick lit up, and a check once it's done. Same picks record as Daily Rhythm. */
const TOT_ICON: Record<string, string> = { sniff: "👃", move: "🏃", think: "🧠" };
function TotGrid({ st, setSt }: { st: MarvelPicks; setSt: (v: MarvelPicks) => void }) {
  return (
    <div className="hb-tot-grid">
      {MARVEL_MENU.map((g) => {
        const cur = st[g.id] || {};
        return (
          <div key={g.id} className={`hb-tot-card${cur.done ? " is-done" : cur.pick ? " is-picked" : ""}`}>
            <div className="hb-tot-head">
              <span aria-hidden="true">{TOT_ICON[g.id] || "🐾"}</span>
              <b>{g.label}</b>
              <button
                type="button"
                className={`hb-tot-check${cur.done ? " is-on" : ""}`}
                disabled={!cur.pick}
                aria-pressed={!!cur.done}
                onClick={() => setSt({ ...st, [g.id]: { ...cur, done: !cur.done } })}
                title={cur.pick ? (cur.done ? "Done today (tap to undo)" : "Mark done") : "Pick one first"}
              >
                {cur.done ? "✓ Done" : "Done?"}
              </button>
            </div>
            {g.options.map((o, i) => (
              <Fragment key={o.id}>
                {i === 1 ? <span className="hb-tot-or">or</span> : null}
                <button
                  type="button"
                  className={`hb-tot-opt${cur.pick === o.id ? " is-on" : cur.pick ? " is-other" : ""}`}
                  title={o.d}
                  aria-pressed={cur.pick === o.id}
                  onClick={() => setSt({ ...st, [g.id]: { pick: cur.pick === o.id ? undefined : o.id } })}
                >
                  <b>{o.t}</b>
                  <small>{o.d}</small>
                </button>
              </Fragment>
            ))}
          </div>
        );
      })}
    </div>
  );
}

export function DashRhythm({
  Panel,
  snapshots,
  ledger,
  completeHabit,
  focus,
  progress,
  openRhythm,
  children,
}: {
  Panel: DashPanel;
  snapshots: Snaps;
  ledger: CompletionLedger;
  completeHabit: (t: TaskItem) => void;
  focus: ReturnType<typeof useShortTermFocus>;
  progress: (e: Entry) => DashProg;
  openRhythm: () => void;
  /** Places each box: the board decides the layout */
  children: (parts: { sum: ReactNode; nut: ReactNode; fit: ReactNode; mvl: ReactNode; rest: ReactNode }) => ReactNode;
}) {
  const r = useRhythm({ snapshots, ledger, completeHabit, focus });
  const [meals, setMeals] = useMeals(r.day);
  const eaten = { kcal: 0, p: 0, c: 0, f: 0 };
  for (const m of meals) {
    eaten.kcal += m.kcal;
    eaten.p += m.p;
    eaten.c += m.c;
    eaten.f += m.f;
  }
  const areaItems = (sec: FocusSectionId) => {
    const seen = new Set<string>();
    return [...r.areaGoals(sec)[0], ...assignedFocusLists(focus, sec).flatMap((l) => l[0])].filter((e) => !e.done && !isProject(e) && !seen.has(e.id) && Boolean(seen.add(e.id)));
  };
  const inAny = (id: string, title: string) => (["nutrition", "fitness", "marvel"] as FocusSectionId[]).some((sec) => r.inList(sec)(id, title));
  const restTasks = tickTickToday((id, t) => !inAny(id, t), snapshots.ticktick, ledger, r.day, r.off, habitTitle).filter((t) => !t.habit && !(t.id || "").startsWith("habit-"));
  const restHabits = (snapshots.ticktick?.tasks || []).filter((t) => isHabit(t) && t.status !== "done" && !inAny(t.id, t.title)).length;
  const marvelDone = MARVEL_MENU.filter((g) => r.picks[g.id]?.done).length;
  const doneOf = (l: DayTask[]) => `${l.filter((t) => t.done).length} of ${l.length}`;
  const split = (l: DayTask[]) => [l.filter((t) => !t.habit), l.filter((t) => t.habit)] as const;
  const [fitTasks, fitHabits] = split(r.fitToday);
  const [nutTasks, nutHabits] = split(r.nutToday);
  const day = (title: string, l: DayTask[], here?: FocusSectionId) =>
    l.length ? (
      <div className="hb-col">
        <h4 className="hb-sub">{title} · {doneOf(l)}</h4>
        <DayTasks tasks={l} complete={r.completeId} reopen={r.reopenId} menu={r.tickMenu} here={here} />
      </div>
    ) : null;
  /** One labelled part of an area box: Habits sit on the left, the tool and Goals on the right (see twoSides). */
  const zone = (row: "habits" | "tool" | "goals", label: string, body: ReactNode) => (
    <div className="hb-zone" data-row={row}>
      <div className="hb-zone-in">
        <span className="hb-zone-tag">{label}</span>
        {body}
      </div>
    </div>
  );
  /** Area box: habits | divider | tool and goals. Stacks when the box is narrow. */
  const twoSides = (left: ReactNode, right: ReactNode) => (
    <div className="hb-split">
      <div className="hb-side hb-side-l">{left}</div>
      <div className="hb-side hb-side-r">{right}</div>
    </div>
  );
  return children({
    sum: (
      <div className="hb-sum" role="group" aria-label="Today at a glance">
        {([
          ["💧", "Water", `${r.water} of ${BOTTLES}`],
          ["🍗", "Protein", `${eaten.p} of ${CUT_MACROS.p}g`],
          ["🔥", "Calories", `${eaten.kcal.toLocaleString()} of ${CUT_MACROS.kcal}`],
          ["🏋️", "Fitness", `${doneOf(r.fitToday)} done`],
          ["🐾", "Marvel", `${marvelDone} of ${MARVEL_MENU.length}`],
          ["✅", "Tasks", `${restTasks.filter((t) => !t.done).length} left`],
          ["🔁", "Habits", `${restHabits} left`],
        ] as const).map(([icon, label, v]) => (
          <span key={label} className="hb-chip">
            <i aria-hidden="true">{icon}</i>
            {label} <b>{v}</b>
          </span>
        ))}
      </div>
    ),
    nut: (
      <Panel title="Nutrition" icon="🍎" accent="#12936b" meta={`${eaten.p} of ${CUT_MACROS.p}g protein · ${r.water} of ${BOTTLES} bottles`} onOpen={openRhythm} className="hb-area hb-nut">
        {twoSides(zone("habits", "Habits", <>
          {day("Nutrition today", nutHabits, "nutrition")}
          {day("Tasks", nutTasks, "nutrition")}
          {!r.nutToday.length ? <p className="hb-empty">Nothing on for nutrition today.</p> : null}
        </>), <>
        {zone("tool", "Water & macros", <>
          <div className="hb-fuel">
            {MACRO_ROWS.map((m) => (
              <MacroRing key={m.id} label={m.label} got={eaten[m.id]} target={m.target} unit={m.unit} color={tint(MACRO_COLOR[m.id])} />
            ))}
            <div className="hb-water">
              <Water water={r.water} setWater={r.setWaterAndLog} />
            </div>
          </div>
          <h4 className="hb-sub">Meals · {meals.length}</h4>
          <MealLog meals={meals} setMeals={setMeals} day={r.day} />
        </>)}
        {zone("goals", "Goals", <GoalTiles items={areaItems("nutrition")} progress={progress} empty="No nutrition goals yet." />)}
        </>)}
      </Panel>
    ),
    fit: (
      <Panel title="Fitness" icon="🏋️" accent="#2f5fd0" meta={`${doneOf(r.fitToday)} done today`} onOpen={openRhythm} className="hb-area hb-fit">
        {twoSides(zone("habits", "Habits", <>
          {day("Fitness today", fitHabits, "fitness")}
          {day("Tasks", fitTasks, "fitness")}
          {!r.fitToday.length ? <p className="hb-empty">Nothing on for fitness today.</p> : null}
        </>), <>
        {zone("tool", "Gym day", <GymDay day={r.day} />)}
        {zone("goals", "Goals", <GoalTiles items={areaItems("fitness")} progress={progress} empty="No fitness goals yet." />)}
        </>)}
      </Panel>
    ),
    mvl: (
      <Panel title="Marvel · This or That" icon="🐾" accent="#b23a3a" meta={`${marvelDone} of ${MARVEL_MENU.length} done`} onOpen={openRhythm} className="hb-area hb-mvl">
        {twoSides(zone("habits", "Habits", <>
          {day("Marvel today", r.marvelToday, "marvel")}
          {!r.marvelToday.length ? <p className="hb-empty">Nothing on for Marvel today.</p> : null}
        </>), <>
        {zone("tool", "This or That", <TotGrid st={r.picks} setSt={r.setPicks} />)}
        {zone("goals", "Goals", <GoalTiles items={areaItems("marvel")} progress={progress} empty="No Marvel goals yet." />)}
        </>)}
      </Panel>
    ),
    rest: (
      <Panel title="Tasks & habits" icon="🔁" accent="#0f7f86" meta={`${restTasks.filter((t) => !t.done).length} tasks · ${restHabits} habits left`} onOpen={openRhythm} className="hb-area hb-rest">
        <div className="hb-tchart">
          <div className="hb-col">
            <h4 className="hb-sub">Tasks · {doneOf(restTasks)}</h4>
            <DayTasks tasks={restTasks} complete={r.completeId} reopen={r.reopenId} menu={r.tickMenu} />
          </div>
          <div className="hb-col">
            <h4 className="hb-sub">Habits · {restHabits} left</h4>
            <TickTickHabits ticktick={snapshots.ticktick} ledger={ledger} day={r.day} complete={completeHabit} menu={r.tickMenu} exclude={inAny} />
          </div>
        </div>
      </Panel>
    ),
  });
}
