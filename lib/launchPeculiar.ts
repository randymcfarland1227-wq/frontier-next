'use client';

import { readSaved, writeSaved } from './storage';
import { FOCUS_LIST_EVENT } from './ongoingGoals';
import { stampChanges } from './focusSync';
import { localDayKey } from './dayKey';
import { loadLanes, saveLanes } from './priorityPins';
import type { SiteListStore } from './siteLists';
import type { Entry } from '../app/components/FocusSection';

/**
 * 2026-12-04, Randy: the Candle site's lists (Business setup, QC / testing, Storefront, Vessels / supplies)
 * belong to one real project, "Launch Peculiar" (pop-out, scope, lists, sheets, references). One fixed id,
 * so two devices making it at once still merge into one card. Runs once per device; later Candle lists
 * aren't pulled in automatically (add them from the project).
 */
export const LAUNCH_PECULIAR_ID = 'launch-peculiar';
const KEY = 'lifehub-focus-now2';
const DONE_FLAG = 'lifehub-seed-launch-peculiar-v1';

export function seedLaunchPeculiar(store: SiteListStore) {
  if (typeof window === 'undefined') return;
  try {
    if (localStorage.getItem(DONE_FLAG)) return;
    const lists = Object.values(store).filter((l) => l.site === 'candle' && !l.gone && !l.auto);
    if (!lists.length) return; // Candle lists not loaded yet: try again next time
    const saved = readSaved<{ scope: string; items: Entry[] }>(KEY, { scope: '', items: [] });
    const items = saved.items || [];
    const has = items.some((c) => c?.id === LAUNCH_PECULIAR_ID);
    if (!has) {
      const at = new Date().toISOString();
      const card: Entry = {
        id: LAUNCH_PECULIAR_ID,
        title: 'Launch Peculiar',
        note: 'Everything that has to happen before Peculiar Candle launches.',
        why: '',
        site: 'candle',
        kind: 'project',
        added: localDayKey(),
        at,
        lists: [],
        siteLists: lists.map((l) => l.id),
      } as Entry;
      const next = [...items, card];
      writeSaved(KEY, { ...saved, items: stampChanges(KEY, items, next) });
      window.dispatchEvent(new CustomEvent(FOCUS_LIST_EVENT, { detail: KEY }));
    }
    localStorage.setItem(DONE_FLAG, '1');
  } catch {
    /* storage unavailable: skip */
  }
}

/**
 * 2026-12-04, Randy: Resale WI-125 (list:MISC-051) can't be finished until Malik gets the back plate,
 * so that subtask locks it. One-time; the switch lives in the task pop-out's subtask menu after this.
 */
export function seedMalikLock() {
  if (typeof window === 'undefined') return;
  const flag = 'lifehub-seed-malik-lock-v1';
  try {
    if (localStorage.getItem(flag)) return;
    const lanes = loadLanes();
    const key = 'resale:list:MISC-051';
    const e = lanes[key];
    const sub = e?.subs?.find((b) => /malik/i.test(b.text));
    if (!e || !sub) return; // not synced here yet: try again next load
    if (!sub.locks) {
      lanes[key] = { ...e, subs: e.subs!.map((b) => (b.id === sub.id ? { ...b, locks: true } : b)), at: new Date().toISOString() };
      saveLanes(lanes);
    }
    localStorage.setItem(flag, '1');
  } catch {
    /* skip */
  }
}
