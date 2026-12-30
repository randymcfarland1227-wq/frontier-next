'use client';

/**
 * Priority workstation. Stored as one map — `source:id` → { lane, order, at, note?, before? } — so
 * it cloud-syncs like levels (newest change per task wins). `lane: null` = unpinned.
 *
 * Two stages (2026-10-06): everything pinned lands **On deck** (grouped by site), then Randy moves
 * what he's decided to do into the ordered **Action list**. The lane values are the older
 * Now/Next/Later ones so nothing synced needs migrating: 'now' = On deck, 'next' = Action list.
 * Each item can carry a plan note and a "Before this" list (blockers / things that come first).
 * The old flat pin list (`lifehub-priority-pins`) is folded into On deck once.
 */

import type { Lock } from './locks';
import { useCallback, useEffect, useState, type DragEvent } from 'react';
import type { SourceId } from './types';
import { readSaved, writeSaved, STORAGE_KEYS } from './storage';

export const PRIORITY_PINS_EVENT = 'lifehub:priority-pins';
/** Any task title on any card fires this with a pin key; Doing now opens that item's panel. */
export const OPEN_TASK_EVENT = 'lifehub:open-task';
/**
 * Doing Now owns these pop-outs, and its section unmounts while folded. So if it's folded,
 * unfold it first and fire the event once it has mounted its listeners.
 */
function fireOnBoard(name: string, detail: string) {
  if (typeof window === 'undefined') return;
  const send = () => window.dispatchEvent(new CustomEvent(name, { detail }));
  if (document.getElementById('sk-priority')?.classList.contains('is-open')) return send();
  window.dispatchEvent(new CustomEvent('sk:reveal', { detail: 'priority' }));
  window.setTimeout(send, 150);
}
export const openTaskPanel = (key: string) => fireOnBoard(OPEN_TASK_EVENT, key);
/** "Make subtask of…" on any row: Doing Now opens a picker for the parent task. */
export const LINK_PARENT_EVENT = 'lifehub:link-parent';
export const openParentPicker = (key: string) => fireOnBoard(LINK_PARENT_EVENT, key);

/** Drag payload: a row on any site carries its pin key; Doing Now takes it. */
export const PIN_DRAG_TYPE = 'text/lifehub-pin';

/** Spread onto any row to make it draggable into Doing Now. */
export const pinDragProps = (key: string) => ({
  draggable: true as const,
  onDragStart: (e: DragEvent) => {
    e.dataTransfer.setData(PIN_DRAG_TYPE, key);
    e.dataTransfer.effectAllowed = 'copyMove';
  },
});

export type Lane = 'now' | 'next' | 'later';
export const LANES: Array<{ id: Lane; name: string; hint: string }> = [
  { id: 'now', name: 'Now', hint: 'Doing today' },
  { id: 'next', name: 'Next', hint: 'This week' },
  { id: 'later', name: 'Later', hint: 'Parked, not forgotten' },
];

/** Pinned items land here, grouped by site. */
export const DECK: Lane = 'now';
/** The decided, ordered action list. */
export const PLAN: Lane = 'next';

/** Something that's in the way, or has to happen first. */
/** A step; `fin` links it to a Finance item (bill, liability, money item or task purchase) whose paid state is its done state. */
export type BeforeStep = {
  id: string;
  text: string;
  done: boolean;
  fin?: { key: string; label: string };
  /** A task from any site linked in as this subtask (its pin key). It stays on its own site, marked
   *  "Linked to …", and leaves every count there: only the parent counts. Its done state is its site's. */
  pin?: string;
  /** Locks its task: until this step is done, the task stays out of the All tab (it still shows on its site) */
  locks?: boolean;
  /** A linked repeating task: its finish that belonged to the parent's last round (lib/subRounds.ts). It reads
   *  open, or waiting for its next round, until it's finished again after this. */
  prevDone?: string;
};

export type LaneEntry = {
  lane: Lane | null;
  order: number;
  at: string;
  /** How Randy plans to go about it */
  note?: string;
  /** Blockers / things that need to happen first */
  before?: BeforeStep[];
  /** Subtasks: the pieces an umbrella task is made of. Never counted in any task total. */
  subs?: BeforeStep[];
  /** A repeating task: the finish that ended its last round, once its subtasks moved on to the next (lib/subRounds.ts) */
  round?: string;
  /** Locked until a list / task is done or a habit is checked in N times (lib/locks.ts) */
  lock?: Lock;
  /** A day for it (YYYY-MM-DD) — Priority + calendar only, never sent back to its site */
  due?: string;
  /** Action List mix it belongs to (id of a `mix:<id>` entry) */
  mix?: string;
  /** When it joined its mix: a finished batch (all done before the next one joined) drops out of the list */
  joined?: string;
  /** On a `mix:<id>` entry: the list's name */
  name?: string;
  /** On a `mix:<id>` entry: deleted / finished */
  gone?: boolean;
  /** Renamed on the hub (its pop-out): shown everywhere in place of the site's own title */
  title?: string;
  /** A mix member already checked off: shown struck through until the whole mix is done */
  doneTitle?: string;
  /** Taken out of its list on purpose: never auto-grouped again (e.g. one ship item kept as its own row) */
  ownRow?: boolean;
  /** On a `mix:<id>` entry: made by Life Hub (Items to ship), so new matching rows join it */
  auto?: string;
  /** A worksheet (lib/worksheets.ts id) kept inside this task */
  worksheet?: string;
  /** All worksheets kept inside this task, in order (the first is also in `worksheet`) */
  worksheets?: string[];
  /** On a `mix:<id>` entry: held inside a project (its focus card id) until that project is done; its rows stay off the Action List */
  heldBy?: string;
};
export type LaneMap = Record<string, LaneEntry>;

export function pinKey(source: SourceId, id: string): string {
  return `${source}:${id}`;
}

export function loadLanes(): LaneMap {
  const map = readSaved<LaneMap>(STORAGE_KEYS.priorityLanes, {});
  // One-time: bring the old flat pin list into the Now lane.
  const legacy = readSaved<string[]>(STORAGE_KEYS.priorityPins, []);
  if (legacy.length && !Object.keys(map).length) {
    const at = new Date().toISOString();
    legacy.forEach((key, i) => {
      map[key] = { lane: 'now', order: i, at };
    });
    writeSaved(STORAGE_KEYS.priorityLanes, map);
    writeSaved(STORAGE_KEYS.priorityPins, []);
  }
  // One-time (2026-10-09): bills pinned as "radall:bill:<due key>" (due keys start "bill:") now use "radall:<due key>".
  const old = Object.keys(map).filter(k => k.startsWith('radall:bill:bill:') && map[k]?.lane);
  if (old.length) {
    const at = new Date().toISOString();
    for (const k of old) {
      const next = `radall:${k.slice('radall:bill:'.length)}`;
      if (!map[next]?.lane) map[next] = { ...map[k], at };
      map[k] = { lane: null, order: 0, at };
    }
    writeSaved(STORAGE_KEYS.priorityLanes, map);
  }
  return map;
}

export function saveLanes(map: LaneMap) {
  writeSaved(STORAGE_KEYS.priorityLanes, map);
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(PRIORITY_PINS_EVENT));
}

/** Pinned keys in plan order: Now, Next, Later, then by position. */
export function pinsInOrder(map: LaneMap): string[] {
  const rank: Record<Lane, number> = { now: 0, next: 1, later: 2 };
  return Object.entries(map)
    .filter(([, e]) => e?.lane)
    .sort(([, a], [, b]) => rank[a.lane as Lane] - rank[b.lane as Lane] || a.order - b.order)
    .map(([k]) => k);
}

export function loadPriorityPins(): string[] {
  return pinsInOrder(loadLanes());
}

/** Replace the whole pinned set (kept for callers that think in lists): new keys go to Now. */
export function savePriorityPins(pins: string[]) {
  const map = loadLanes();
  const at = new Date().toISOString();
  const keep = new Set(pins);
  for (const [k, e] of Object.entries(map)) if (e.lane && !keep.has(k)) map[k] = { ...e, lane: null, at };
  pins.forEach((k, i) => {
    if (!map[k]?.lane) map[k] = { lane: 'now', order: -1000 + i, at };
  });
  saveLanes(map);
}

/**
 * A repeating task (TickTick series, routine) keeps one id, so every occurrence shares one entry here.
 * When it was checked off inside an Action List list (struck through there, off the plan), adding it
 * again is a new occurrence: it starts as its own row instead of pulling that finished list back up
 * (Randy, Dec 22: Daily Work & Income Flow re-added on Monday brought back Friday's "Friyay" list).
 * The old list itself is left as it was. Reopening a crossed-off row in its list doesn't come through here.
 */
function freshCopy(prev: LaneEntry): LaneEntry {
  if (prev.lane || !prev.doneTitle) return prev;
  return { ...prev, mix: undefined, doneTitle: undefined, joined: undefined };
}

/** Put a task in a lane; `before` = key to land in front of (end of lane if omitted). */
export function placePin(key: string, lane: Lane, before?: string) {
  const map = loadLanes();
  const at = new Date().toISOString();
  if (map[key]) map[key] = freshCopy(map[key]);
  const inLane = Object.entries(map)
    .filter(([k, e]) => e.lane === lane && k !== key)
    .sort(([, a], [, b]) => a.order - b.order)
    .map(([k]) => k);
  const idx = before ? inLane.indexOf(before) : -1;
  inLane.splice(idx >= 0 ? idx : inLane.length, 0, key);
  inLane.forEach((k, i) => {
    const prev = map[k];
    // Bump the stamp on everything that moved, so the new order wins when devices sync.
    if (k === key || !prev || prev.order !== i || prev.lane !== lane) map[k] = { ...prev, lane, order: i, at };
  });
  saveLanes(map);
}

export function unpin(key: string) {
  const map = loadLanes();
  if (!map[key]?.lane) return;
  map[key] = { ...map[key], lane: null, at: new Date().toISOString() };
  saveLanes(map);
}

/** Linked subtasks: child pin key → parent pin key (one parent per child; the first link wins). */
export function linkedChildren(map: LaneMap): Map<string, string> {
  const out = new Map<string, string>();
  for (const [parent, e] of Object.entries(map)) {
    if (!e || e.gone) continue;
    for (const s of e.subs || []) if (s.pin && s.pin !== parent && !out.has(s.pin)) out.set(s.pin, parent);
  }
  return out;
}

/** Link a task (any site) into another task as a subtask. A task has one parent: an older link is dropped. */
export function linkSubtask(parent: string, child: string, text: string) {
  if (parent === child) return;
  const map = loadLanes();
  const at = new Date().toISOString();
  for (const [k, e] of Object.entries(map)) {
    if (k === parent || !e?.subs?.some(s => s.pin === child)) continue;
    const subs = e.subs.filter(s => s.pin !== child);
    map[k] = { ...e, subs: subs.length ? subs : undefined, at };
  }
  const prev = map[parent] || { lane: null, order: 0, at };
  if (!(prev.subs || []).some(s => s.pin === child))
    map[parent] = { ...prev, subs: [...(prev.subs || []), { id: `s-${Date.now()}`, text, done: false, pin: child }], at };
  saveLanes(map);
}

export function unlinkSubtask(child: string) {
  const map = loadLanes();
  const at = new Date().toISOString();
  for (const [k, e] of Object.entries(map)) {
    if (!e?.subs?.some(s => s.pin === child)) continue;
    const subs = e.subs.filter(s => s.pin !== child);
    map[k] = { ...e, subs: subs.length ? subs : undefined, at };
  }
  saveLanes(map);
}

/** Change an item's note / "Before this" list (kept even if it's taken off the plan). */
export function updatePinDetails(key: string, patch: Partial<Pick<LaneEntry, 'note' | 'before' | 'subs' | 'lock' | 'due' | 'title' | 'doneTitle' | 'lane' | 'worksheet' | 'worksheets'>>) {
  const map = loadLanes();
  const prev = map[key] || { lane: null, order: 0, at: '' };
  map[key] = { ...prev, ...patch, at: new Date().toISOString() };
  saveLanes(map);
}

/** Open "Before this" steps — anything left means the item is waiting on something. */
export function openBefore(entry?: LaneEntry): number {
  return (entry?.before || []).filter(b => !b.done).length;
}

export function usePriorityPins() {
  const [lanes, setLanes] = useState<LaneMap>(() => loadLanes());

  useEffect(() => {
    const reload = () => setLanes(loadLanes());
    window.addEventListener(PRIORITY_PINS_EVENT, reload);
    window.addEventListener('lifehub:synced', reload);
    return () => {
      window.removeEventListener(PRIORITY_PINS_EVENT, reload);
      window.removeEventListener('lifehub:synced', reload);
    };
  }, []);

  const pins = pinsInOrder(lanes);
  const addPin = useCallback((source: SourceId, id: string, lane: Lane = DECK) => placePin(pinKey(source, id), lane), []);
  const removePin = useCallback((source: SourceId, id: string) => unpin(pinKey(source, id)), []);
  const isPinned = useCallback((source: SourceId, id: string) => Boolean(lanes[pinKey(source, id)]?.lane), [lanes]);
  const laneOf = useCallback((key: string): Lane | null => lanes[key]?.lane ?? null, [lanes]);

  return { pins, lanes, addPin, removePin, isPinned, laneOf };
}

/**
 * On deck site boxes: a site locked to a position. Stored in the same synced map as pins, under
 * `deckslot:<source>` with lane null (so nothing treats it as a pin); order = position (1-based),
 * 0 = unlocked. Newest change wins across devices, like everything else here.
 */
export const deckSlotKey = (source: string) => `deckslot:${source}`;

export function setDeckSlot(source: string, position: number | null) {
  const map = loadLanes();
  map[deckSlotKey(source)] = { lane: null, order: position && position > 0 ? Math.round(position) : 0, at: new Date().toISOString() };
  saveLanes(map);
}

/** Final order: locked first (by position, older lock wins a tie), then moved-but-unlocked, then auto order. */
export function arrangeDeck<T extends string>(auto: T[], locked: Record<string, { pos: number; at: string }>, moved: Record<string, number>): T[] {
  const n = auto.length;
  const slots: Array<T | null> = Array(n).fill(null);
  const place = (id: T, want: number) => {
    const p = Math.min(Math.max(1, want), n) - 1;
    for (let d = 0; d < n; d++) {
      for (const i of [p + d, p - d]) {
        if (i >= 0 && i < n && slots[i] === null) {
          slots[i] = id;
          return;
        }
      }
    }
  };
  const lockedIds = auto.filter(id => locked[id]).sort((a, b) => locked[a].pos - locked[b].pos || locked[a].at.localeCompare(locked[b].at));
  lockedIds.forEach(id => place(id, locked[id].pos));
  const movedIds = auto.filter(id => !locked[id] && moved[id]);
  movedIds.forEach(id => place(id, moved[id]));
  const rest = auto.filter(id => !slots.includes(id));
  return slots.map(s => s ?? rest.shift()!) as T[];
}

/**
 * Action List mixes (2026-11-04): Randy groups items from different sites into one list
 * ("Digital declutter" = a TickTick task + an iCloud email). Checking the list off finishes every
 * item in it. Stored in the same synced lane map: `mix:<id>` holds the name (lane null, so nothing
 * treats it as a pin); each member's own entry carries `mix: <id>`. Site lists and focus lists are
 * separate and untouched.
 */
export const mixKey = (id: string) => `mix:${id}`;
export type Mix = { id: string; name: string };

export function liveMixes(map: LaneMap): Mix[] {
  return Object.entries(map)
    .filter(([k, e]) => k.startsWith('mix:') && e && !e.gone && e.name)
    .map(([k, e]) => ({ id: k.slice(4), name: e.name! }));
}

export type PlanStep<T extends { key: string }> =
  | { kind: 'one'; item: T }
  | { kind: 'mix'; id: string; name: string; items: T[]; done: Array<{ key: string; title: string }> };

/** Action List rows as steps: a mix takes the place of its first member; the rest fold into it. Shared by Doing Now and the Daily Brief. */
export function groupSteps<T extends { key: string }>(plan: T[], lanes: LaneMap): PlanStep<T>[] {
  const names = new Map(liveMixes(lanes).map((m) => [m.id, m.name]));
  const out: PlanStep<T>[] = [];
  const seen = new Map<string, Extract<PlanStep<T>, { kind: 'mix' }>>();
  for (const item of plan) {
    const id = lanes[item.key]?.mix;
    if (id && lanes[mixKey(id)]?.heldBy) continue; // Lives inside a project for now
    const name = id ? names.get(id) : undefined;
    if (!id || !name) {
      out.push({ kind: 'one', item });
      continue;
    }
    const got = seen.get(id);
    if (got) got.items.push(item);
    else {
      const done = Object.entries(lanes)
        .filter(([, e]) => e?.mix === id && e.doneTitle && !e.lane)
        .map(([key, e]) => ({ key, title: e.doneTitle! }));
      const step = { kind: 'mix' as const, id, name, items: [item], done };
      seen.set(id, step);
      out.push(step);
    }
  }
  return out;
}

/** Ask Doing Now to expand a mix and scroll to it (the Daily Brief uses this). */
export const OPEN_MIX_EVENT = 'lifehub:open-mix';
export const requestOpenMix = (id: string) => fireOnBoard(OPEN_MIX_EVENT, id);

/** New mix holding `keys`, which go on the Action List if they aren't already. */
export function createMix(name: string, keys: string[]): string {
  const id = Date.now().toString(36);
  const at = new Date().toISOString();
  const map = loadLanes();
  map[mixKey(id)] = { lane: null, order: 0, at, name };
  for (const k of keys) map[k] = { ...(map[k] || { lane: PLAN, order: 9999, at }), mix: id, at, joined: at, doneTitle: undefined };
  saveLanes(map);
  for (const k of keys) if (map[k].lane !== PLAN) placePin(k, PLAN);
  return id;
}

/** Take rows out of their mix (a finished batch), so they never show in it again. */
export function retireFromMix(keys: string[]) {
  if (!keys.length) return;
  const map = loadLanes();
  const at = new Date().toISOString();
  for (const k of keys) if (map[k]) map[k] = { ...map[k], mix: undefined, doneTitle: undefined, joined: undefined, at };
  saveLanes(map);
}

/** A member checked off on its own: off the plan, but it stays in its mix (struck through). */
export function doneInMix(key: string, title: string) {
  const map = loadLanes();
  if (!map[key]?.mix) return;
  map[key] = { ...map[key], lane: null, doneTitle: title, at: new Date().toISOString() };
  saveLanes(map);
}

export function addToMix(id: string, key: string) {
  const map = loadLanes();
  const at = new Date().toISOString();
  // A crossed-off copy from an earlier list joins as a new, open row (not struck through).
  const fresh = Boolean(map[key]?.doneTitle && !map[key]?.lane);
  map[key] = { ...(map[key] || { lane: PLAN, order: 9999, at }), mix: id, at, ...(fresh ? { doneTitle: undefined, joined: at } : {}) };
  saveLanes(map);
}

/**
 * Reorder the items inside a mix (Randy, Dec 16: "Wednesday" list, Daily Work & Income Flow first).
 * `keys` is the order you want; they swap among the Action List spots the mix already holds, so the
 * list itself keeps its place and nothing else moves. Members left out of `keys` keep their spots.
 */
export function orderMix(id: string, keys: string[]) {
  const map = loadLanes();
  const all = Object.entries(map)
    .filter(([, e]) => e?.lane === PLAN)
    .sort(([, a], [, b]) => a.order - b.order)
    .map(([k]) => k);
  const wanted = [...new Set(keys)].filter((k) => map[k]?.mix === id && map[k]?.lane === PLAN);
  const set = new Set(wanted);
  const slots = all.flatMap((k, i) => (set.has(k) ? [i] : []));
  if (slots.length < 2) return;
  slots.forEach((s, j) => (all[s] = wanted[j]));
  const at = new Date().toISOString();
  let changed = false;
  all.forEach((k, i) => {
    const prev = map[k];
    if (prev.order === i) return;
    // Bump the stamp on everything that moved, so the new order wins when devices sync.
    map[k] = { ...prev, order: i, at };
    changed = true;
  });
  if (changed) saveLanes(map);
}

/** Move `key` within a mix's shown order to index `to` (clamped). Returns the new order. */
export function moveWithin(keys: string[], key: string, to: number): string[] {
  const from = keys.indexOf(key);
  if (from < 0) return keys;
  const out = keys.filter((k) => k !== key);
  out.splice(Math.max(0, Math.min(to, out.length)), 0, key);
  return out;
}

/** Take one item out of its mix; it stays where it is on the Action List. */
export function leaveMix(key: string) {
  const map = loadLanes();
  if (!map[key]?.mix) return;
  map[key] = { ...map[key], mix: undefined, ownRow: true, at: new Date().toISOString() };
  saveLanes(map);
}

/** Action List rows that start with "Ship …" fold into one "Items to ship" list (2 or more). */
export const SHIP_MIX = { auto: 'ship', name: 'Ship Items', test: /^\s*ship\b/i };

/**
 * Keep the Action List's ship rows in one "Items to ship" list so they don't flood it. Rows
 * taken out on purpose (Remove from this list → ownRow) stay single. Does nothing when already tidy.
 */
export function autoShipMix(items: Array<{ key: string; title: string; tag?: string }>, _shown?: LaneMap) {
  void _shown; // Callers may pass their view; the saved map remains authoritative.
  // Read the saved map, not the caller's copy: two lists on screen run this in the same render.
  const lanes = loadLanes();
  // A site list (e.g. Self › Ship Items) is already one row holding its tasks: it never folds into the ship mix.
  const isList = (key: string) => /^[^:]+:list:/.test(key);
  // The auto Ship Items list is the same work as the Items to ship mix: while that mix exists, the mix
  // stands for it (on the Action List, or in the project holding it), so the list's own pin steps aside.
  // An older build folded it into the mix instead, hiding it while its row said "In Doing now".
  const shipMix = Object.entries(lanes).some(([k, e]) => k.startsWith('mix:') && e && !e.gone && e.auto === SHIP_MIX.auto);
  const strays = Object.entries(lanes).filter(([k, e]) => /^[^:]+:list:shipping:/.test(k) && (e?.mix || (shipMix && e?.lane)));
  if (strays.length) {
    const at = new Date().toISOString();
    for (const [k, e] of strays) lanes[k] = { ...e, mix: undefined, joined: undefined, doneTitle: undefined, ...(shipMix ? { lane: null } : {}), at };
    saveLanes(lanes);
  }
  const loose = items.filter((i) => !isList(i.key) && (SHIP_MIX.test.test(lanes[i.key]?.title || i.title) || /^ship(?:ping)?\b/i.test(i.tag || '')) && !lanes[i.key]?.mix && !lanes[i.key]?.ownRow);
  if (!loose.length) return;
  const existing = Object.entries(lanes).find(([k, e]) => k.startsWith('mix:') && e && !e.gone && e.auto === SHIP_MIX.auto);
  if (existing) {
    const map = lanes;
    const id = existing[0].slice(4);
    const at = new Date().toISOString();
    // Held inside a project (Combine): new rows join it there and leave the Action List.
    const held = Boolean(existing[1].heldBy);
    // The last batch is all shipped: start fresh instead of showing it again under the new items.
    // (Held in a project, the project list does this, since it knows what's checked off on the sites.)
    const members = Object.entries(map).filter(([, e]) => e?.mix === id);
    if (!held && members.length && members.every(([, e]) => e.doneTitle || !e.lane)) {
      for (const [k, e] of members) map[k] = { ...e, mix: undefined, doneTitle: undefined, joined: undefined, at };
    }
    for (const i of loose) map[i.key] = { ...(map[i.key] || { lane: PLAN, order: 9999, at }), mix: id, at, joined: at, ...(held ? { lane: null } : {}) };
    saveLanes(map);
    return;
  }
  if (loose.length < 2) return;
  const id = createMix(SHIP_MIX.name, loose.map((i) => i.key));
  const map = loadLanes();
  map[mixKey(id)] = { ...map[mixKey(id)], auto: SHIP_MIX.auto };
  saveLanes(map);
}

export function renameMix(id: string, name: string) {
  const map = loadLanes();
  const prev = map[mixKey(id)];
  if (!prev) return;
  map[mixKey(id)] = { ...prev, name, at: new Date().toISOString() };
  saveLanes(map);
}

/** Retire a mix; its items go back to being single rows (or `lane` for all of them, e.g. null = off). */
export function endMix(id: string, lane?: Lane | null) {
  const map = loadLanes();
  const at = new Date().toISOString();
  if (map[mixKey(id)]) map[mixKey(id)] = { ...map[mixKey(id)], gone: true, at };
  for (const [k, e] of Object.entries(map)) {
    if (e?.mix !== id) continue;
    map[k] = { ...e, mix: undefined, doneTitle: undefined, ...(lane !== undefined && !e.doneTitle ? { lane } : {}), at };
  }
  saveLanes(map);
}
