/**
 * "In progress" marks (Randy 2026-12-17): any task, subtask, list or project can be marked in progress from its
 * right-click / long-press menu or its pop-out's ••• menu. Randy 2026-12-22: the sign is a soft yellow highlight on
 * the item's completion button (circle, checkbox or Done). Lists, projects and anything else with no completion
 * button keep the thin yellow line under their text. Neither takes extra room.
 *
 * Stored in the cloud-synced featured-levels map (same as Critical), under `progress::<item key>`, so it
 * syncs across devices with no Worker change; newest change wins. Item keys are the usual pin keys
 * (`source:id`); focus-card pins are normalized so the same step reads the same on its card and in Doing Now:
 *   self:fcard:<code>:<card>              → focus:card:<card>
 *   self:flist:<code>:<card>:<list>       → focus:list:<card>:<list>
 *   self:ftask:<code>:<card>:<list>:<task> → focus:task:<card>:<task>
 * Subtasks inside a task pop-out use `<task key>#sub:<step id>` / `#before:<step id>`; Action List lists `mix:<id>`.
 */

import { useCallback, useSyncExternalStore } from 'react';
import { readSaved, writeSaved, STORAGE_KEYS } from './storage';
import { LEVELS_EVENT, type LevelMap } from './featuredLevels';

const PREFIX = 'progress::';
/** The class that draws the yellow line (app/globals.css), for items with no completion button. */
export const IN_PROGRESS_CLASS = 'lh-inprog';
/** The class that tints an item's completion button yellow (app/globals.css). */
export const IN_PROGRESS_CHECK_CLASS = 'lh-inprog-check';

/** One stable id per item, wherever it shows. */
export function progressId(itemKey: string): string {
  const m = /^self:(fcard|flist|ftask):[^:]+:(.+)$/.exec(itemKey);
  if (!m) return itemKey;
  const [card, list, task] = m[2].split(':');
  if (m[1] === 'fcard') return focusCardProgressKey(card);
  if (m[1] === 'flist' && list) return focusListProgressKey(card, list);
  if (m[1] === 'ftask' && task) return focusTaskProgressKey(card, task);
  return itemKey;
}

export const focusCardProgressKey = (cardId: string) => `focus:card:${cardId}`;
export const focusListProgressKey = (cardId: string, listId: string) => `focus:list:${cardId}:${listId}`;
/** A step keeps its mark when it moves to another list on the same card. */
export const focusTaskProgressKey = (cardId: string, taskId: string) => `focus:task:${cardId}:${taskId}`;

export function isInProgress(levels: LevelMap, itemKey: string | undefined): boolean {
  return Boolean(itemKey && levels[PREFIX + progressId(itemKey)]?.level);
}

export function setInProgress(itemKey: string, on: boolean) {
  const all = readSaved<LevelMap>(STORAGE_KEYS.featuredLevels, {});
  all[PREFIX + progressId(itemKey)] = { level: on ? ('progress' as LevelMap[string]['level']) : null, at: new Date().toISOString() };
  writeSaved(STORAGE_KEYS.featuredLevels, all);
  window.dispatchEvent(new CustomEvent(LEVELS_EVENT));
}

// One shared copy of the map for every row on the page (re-read only when levels change or sync lands).
let cache: LevelMap | null = null;
const read = () => (cache ??= readSaved<LevelMap>(STORAGE_KEYS.featuredLevels, {}));
const EMPTY: LevelMap = {};
function subscribe(cb: () => void) {
  const fire = () => {
    cache = null;
    cb();
  };
  window.addEventListener(LEVELS_EVENT, fire);
  window.addEventListener('lifehub:synced', fire);
  return () => {
    window.removeEventListener(LEVELS_EVENT, fire);
    window.removeEventListener('lifehub:synced', fire);
  };
}

export type InProgressMenuItem = { label: string; onSelect: () => void; hidden?: boolean };

export function useInProgress() {
  const levels = useSyncExternalStore(subscribe, read, () => EMPTY);
  const isOn = useCallback((itemKey: string | undefined) => isInProgress(levels, itemKey), [levels]);
  /** Class to add to an item's text: the yellow line when it's marked (and not done). */
  const lineClass = useCallback(
    (itemKey: string | undefined, done = false) => (!done && isInProgress(levels, itemKey) ? IN_PROGRESS_CLASS : undefined),
    [levels],
  );
  /** Class to add to an item's completion button (circle, checkbox or Done): the yellow highlight when it's marked. */
  const checkClass = useCallback(
    (itemKey: string | undefined, done = false) => (!done && isInProgress(levels, itemKey) ? IN_PROGRESS_CHECK_CLASS : undefined),
    [levels],
  );
  /** The right-click menu line: "Mark as in progress", or "Clear in progress" once it's marked. */
  const menuItem = useCallback(
    (itemKey: string | undefined, done = false): InProgressMenuItem => {
      const on = isInProgress(levels, itemKey);
      return {
        label: on ? 'Clear in progress' : 'Mark as in progress',
        hidden: !itemKey || (done && !on),
        onSelect: () => itemKey && setInProgress(itemKey, !on),
      };
    },
    [levels],
  );
  return { isOn, lineClass, checkClass, menuItem };
}
