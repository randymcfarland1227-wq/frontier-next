/**
 * Remove and move for site rows.
 *
 * Remove: takes an item off Life Hub without counting it as done (a duplicate, something that no
 * longer applies). Cloud-synced as `hidden` ("source::id" → 'hide'); nothing is changed at the
 * origin site. A Self task that was moved to a site is keyed "self::<self id>".
 *
 * Move: puts an item in another site's list with the same name, details and link. Self tasks just
 * change home; anything else (a Gmail or Outlook item…) becomes a Self task homed on the new site
 * that remembers where it came from, and the original row is removed.
 */

import { useEffect, useState } from 'react';
import { readSaved, writeSaved, STORAGE_KEYS } from './storage';
import { addSelfItem, setSelfHome, SELF_ITEMS_EVENT } from './adapters/self';
import type { SourceId } from './types';
import { addMusicTasks } from './musicHub';
import { loadLanes, saveLanes, type BeforeStep } from './priorityPins';
import { loadLevels, levelKey, LEVELS_EVENT } from './featuredLevels';

export const HIDDEN_EVENT = 'lifehub:hidden-items';
export type HiddenItems = Record<string, { mark: string | null; at: string }>;

/** Where an item can be moved. */
export const MOVE_TARGETS: Array<[string, string]> = [
  ['self', 'Self'],
  ['radall', 'Finances'],
  ['repair', 'Repair Log'],
  ['role', 'Role Hub'],
  ['move', 'Move OS'],
  ['income', 'Venture Lab'],
  ['resale', 'Resale Hub'],
  ['candle', 'Peculiar Candle'],
  ['music', 'Music Hub'],
];

/** Sites a Self task can live on (Music Hub keeps its own tasks, so it's a copy-and-leave move, not one of these). */
export const SELF_HOMES: Array<[string, string]> = MOVE_TARGETS.filter(([id]) => id !== 'music');

/** A Self task's id on a site: its own id on Self, `self:<id>` anywhere else. */
const selfIdOn = (site: string, selfId: string) => (site === 'self' ? selfId : `self:${selfId}`);

/**
 * Move a Self task to another site (or back to Self), keeping everything Life Hub holds on it.
 * Its pin key changes with its site (`self:<id>` ↔ `<site>:self:<id>`), so its Doing Now place, plan note,
 * subtasks, steps, lock, day, worksheets, priority color, Critical and in-progress marks are carried to the
 * new key, and any task that links it as a subtask or waits on it points at the new key. Its Self record
 * (title, details, day, star) and research notes don't depend on the site. Returns the new key.
 */
export function moveSelfTask(selfId: string, from: string, to: string): string {
  const oldKey = `${from}:${selfIdOn(from, selfId)}`;
  const newKey = `${to}:${selfIdOn(to, selfId)}`;
  if (from === to) return oldKey;
  const at = new Date().toISOString();

  const lanes = loadLanes();
  let lanesChanged = false;
  if (lanes[oldKey]) {
    lanes[newKey] = { ...lanes[oldKey], at };
    lanes[oldKey] = { lane: null, order: 0, at };
    lanesChanged = true;
  }
  const repoint = (steps?: BeforeStep[]) => steps?.map(s => (s.pin === oldKey ? { ...s, pin: newKey } : s));
  for (const [k, e] of Object.entries(lanes)) {
    if (!e) continue;
    const hits = [...(e.subs || []), ...(e.before || [])].some(s => s.pin === oldKey) || (e.lock?.kind === 'task' && e.lock.key === oldKey);
    if (!hits) continue;
    lanes[k] = {
      ...e,
      ...(e.subs ? { subs: repoint(e.subs) } : {}),
      ...(e.before ? { before: repoint(e.before) } : {}),
      ...(e.lock?.kind === 'task' && e.lock.key === oldKey ? { lock: { ...e.lock, key: newKey } } : {}),
      at,
    };
    lanesChanged = true;
  }

  // Color, Critical and in-progress marks (its own and its subtasks') live in the levels map.
  const levels = loadLevels();
  const oldLevel = levelKey(from as SourceId, selfIdOn(from, selfId));
  const newLevel = levelKey(to as SourceId, selfIdOn(to, selfId));
  const renames: Array<[string, string]> = [[oldLevel, newLevel], [`${oldLevel}::critical`, `${newLevel}::critical`]];
  for (const k of Object.keys(levels)) {
    if (k === `progress::${oldKey}` || k.startsWith(`progress::${oldKey}#`)) renames.push([k, `progress::${newKey}${k.slice(`progress::${oldKey}`.length)}`]);
  }
  let levelsChanged = false;
  for (const [a, b] of renames) {
    if (!levels[a]?.level) continue;
    levels[b] = { ...levels[a], at };
    levels[a] = { level: null, at };
    levelsChanged = true;
  }

  setSelfHome(selfId, to === 'self' ? undefined : to);
  if (lanesChanged) saveLanes(lanes);
  if (levelsChanged) {
    writeSaved(STORAGE_KEYS.featuredLevels, levels);
    if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(LEVELS_EVENT));
  }
  return newKey;
}

/** Key for the hidden list: a moved Self task is keyed by its Self id wherever it lives. */
export function hiddenKey(source: string, id: string): string {
  return id.startsWith('self:') ? `self::${id.slice(5)}` : `${source}::${id}`;
}

export function loadHidden(): HiddenItems {
  return readSaved<HiddenItems>(STORAGE_KEYS.hiddenItems, {});
}

export function isHidden(hidden: HiddenItems, source: string, id: string): boolean {
  return hidden[hiddenKey(source, id)]?.mark === 'hide';
}

function setHidden(key: string, on: boolean) {
  const all = loadHidden();
  all[key] = { mark: on ? 'hide' : null, at: new Date().toISOString() };
  writeSaved(STORAGE_KEYS.hiddenItems, all);
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(HIDDEN_EVENT));
}

/** Bring a removed row back (clears the hidden mark). */
export function restoreItem(source: string, id: string) {
  setHidden(hiddenKey(source, id), false);
}

export function removeItem(source: string, id: string) {
  setHidden(hiddenKey(source, id), true);
}

export function useHiddenItems(): HiddenItems {
  const [hidden, setState] = useState<HiddenItems>(() => loadHidden());
  useEffect(() => {
    const reload = () => setState(loadHidden());
    window.addEventListener(HIDDEN_EVENT, reload);
    window.addEventListener('lifehub:synced', reload);
    return () => {
      window.removeEventListener(HIDDEN_EVENT, reload);
      window.removeEventListener('lifehub:synced', reload);
    };
  }, []);
  return hidden;
}

/** Move a row to another site's list, keeping its name, details and link. */
export function moveItem(
  source: SourceId,
  item: { id: string; title: string; detail?: string; originUrl?: string },
  to: string,
) {
  if (to === source) return;
  // Music Hub keeps its own tasks: create it there, and only take it off Life Hub once the hub saved it.
  if (to === 'music') {
    void addMusicTasks([{ title: item.title, detail: [item.detail, item.originUrl].filter(Boolean).join('\n') }])
      .then(() => removeItem(source, item.id))
      .catch(() => window.alert(`Couldn't reach the Music Hub, so “${item.title}” stayed here. Try again in a moment.`));
    return;
  }
  const home = to === 'self' ? undefined : to;
  if (item.id.startsWith('self:')) {
    moveSelfTask(item.id.slice(5), source, home || 'self');
    return;
  }
  const [created] = addSelfItem(item.title, item.detail || '', {
    from: { source, id: item.id, url: item.originUrl },
  });
  if (home) setSelfHome(created.id, home);
  else if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(SELF_ITEMS_EVENT));
  removeItem(source, item.id);
}
