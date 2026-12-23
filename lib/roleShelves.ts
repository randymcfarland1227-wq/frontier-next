/**
 * Role Hub's certs and portfolio ideas wait on their own shelves ("Certs to get", "Portfolio to
 * add") instead of counting as open tasks — they take a while and get done one at a time. Mark one
 * Active and it moves into the card's open tasks; ↩ puts it back on its shelf. Cloud-synced as
 * `roleActive` (Role Hub item id → 'active' / null, newest change wins). Role Hub itself isn't changed.
 */

import { useEffect, useState } from 'react';
import { readSaved, writeSaved, STORAGE_KEYS } from './storage';
import type { SourceId, SourceSnapshot, TaskItem } from './types';
import { metricsAfterLocalComplete } from './actionable';

export const ROLE_ACTIVE_EVENT = 'lifehub:role-active';
export type RoleActive = Record<string, { mark: string | null; at: string }>;

export const SHELVES = [
  { id: 'cert', label: 'Certs to get', one: 'Certs', metric: 'certsToGet' },
  { id: 'portfolio', label: 'Portfolio to add', one: 'Portfolio', metric: 'portfolioToAdd' },
] as const;

export function shelfOf(id: string) {
  return SHELVES.find(s => id.startsWith(`${s.id}:`));
}

export function loadRoleActive(): RoleActive {
  return readSaved<RoleActive>(STORAGE_KEYS.roleActive, {});
}

export function setRoleActive(id: string, on: boolean) {
  const all = loadRoleActive();
  all[id] = { mark: on ? 'active' : null, at: new Date().toISOString() };
  writeSaved(STORAGE_KEYS.roleActive, all);
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(ROLE_ACTIVE_EVENT));
}

export function useRoleActive(): RoleActive {
  const [state, setState] = useState<RoleActive>(() => loadRoleActive());
  useEffect(() => {
    const reload = () => setState(loadRoleActive());
    window.addEventListener(ROLE_ACTIVE_EVENT, reload);
    window.addEventListener('lifehub:synced', reload);
    return () => {
      window.removeEventListener(ROLE_ACTIVE_EVENT, reload);
      window.removeEventListener('lifehub:synced', reload);
    };
  }, []);
  return state;
}

/** The Role snapshot with inactive certs / portfolio ideas moved off the open list onto shelves. */
export function withRoleShelves(snap: SourceSnapshot, active: RoleActive): SourceSnapshot {
  const isActive = (id: string) => active[id]?.mark === 'active';
  const shelved = (id: string) => Boolean(shelfOf(id)) && !isActive(id);
  const items = new Map<string, TaskItem>();
  for (const t of snap.tasks) if (shelved(t.id) && t.status !== 'done') items.set(t.id, t);
  for (const f of snap.featured) {
    if (!shelved(f.id) || items.has(f.id)) continue;
    items.set(f.id, { id: f.id, title: f.title, detail: f.detail, originUrl: f.originUrl, status: 'open', starred: true });
  }
  const shelves = SHELVES.map(s => ({ id: s.id, label: s.label, items: [...items.values()].filter(t => t.id.startsWith(`${s.id}:`)) }));
  const metrics = { ...snap.metrics };
  for (const s of SHELVES) metrics[s.metric] = shelves.find(x => x.id === s.id)!.items.length;
  return {
    ...snap,
    tasks: snap.tasks.filter(t => !(shelved(t.id) && t.status !== 'done')),
    featured: snap.featured.filter(f => !shelved(f.id)),
    metrics,
    shelves,
  };
}

/**
 * Shelves a site asks for itself: a task sent with `shelf` stays off the open count.
 * Resale Hub: 'prep' = Item prep (a decision to make, maybe not worth fixing), 'waiting' = a planned
 * price cut on an item with an offer out (it can't happen until the offer ends).
 */
export const TAGGED_SHELVES: Record<string, { label: string; metric: string }> = {
  prep: { label: 'Decisions to make', metric: 'decisions' },
  waiting: { label: 'Waiting on offers', metric: 'waitingOnOffers' },
  // Venture Lab: an Overview to-do marked Reminder (not a task).
  reminder: { label: 'Reminders', metric: 'reminders' },
};

export function withTaggedShelves(snap: SourceSnapshot): SourceSnapshot {
  const tagged = snap.tasks.filter(t => t.shelf && TAGGED_SHELVES[t.shelf] && t.status !== 'done');
  if (!tagged.length) return snap;
  const ids = new Set(tagged.map(t => t.id));
  const metrics = { ...snap.metrics };
  const shelves = Object.entries(TAGGED_SHELVES).map(([id, s]) => {
    const items = tagged.filter(t => t.shelf === id);
    metrics[s.metric] = items.length;
    return { id, label: s.label, items };
  }).filter(s => s.items.length);
  return {
    ...snap,
    tasks: snap.tasks.filter(t => !ids.has(t.id)),
    featured: snap.featured.filter(f => !ids.has(f.id)),
    metrics,
    shelves: [...(snap.shelves || []), ...shelves],
  };
}

/**
 * B-list for site items (2026-12-04 Venture Lab, 2026-12-23 every site): not a priority, kept on the
 * site's "B-list" shelf and off its open count (and off All, where it shows as that site's folded B-list).
 * Rides the same cloud-synced map as roleActive, under `bl:<site>:<id>`. Self keeps its own B-list
 * (`blist` on the Self item); a Self task filed under a site joins that site's B-list shelf (addToBListShelf).
 */
export const isBListSite = (source: string) => Boolean(source) && source !== 'self';
const blKey = (source: string, id: string) => `bl:${source}:${id}`;

export function setSiteBList(source: string, id: string, on: boolean) {
  const all = loadRoleActive();
  all[blKey(source, id)] = { mark: on ? 'blist' : null, at: new Date().toISOString() };
  writeSaved(STORAGE_KEYS.roleActive, all);
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(ROLE_ACTIVE_EVENT));
}

const BLIST_SHELF = { id: 'blist', label: 'B-list' } as const;

/** Add rows to the site's B-list shelf (made if missing). Rows passed here never counted, so counts stay. */
export function addToBListShelf(snap: SourceSnapshot, items: TaskItem[]): SourceSnapshot {
  if (!items.length) return snap;
  const shelves = [...(snap.shelves || [])];
  const at = shelves.findIndex(s => s.id === BLIST_SHELF.id);
  const have = at >= 0 ? shelves[at].items : [];
  const merged = [...have, ...items.filter(t => !have.some(h => h.id === t.id))];
  if (at >= 0) shelves[at] = { ...shelves[at], items: merged };
  else shelves.push({ ...BLIST_SHELF, items: merged });
  return { ...snap, shelves, metrics: { ...snap.metrics, bList: merged.length } };
}

export function withSiteBList(snap: SourceSnapshot, source: string, marks: RoleActive): SourceSnapshot {
  if (!isBListSite(source)) return snap;
  const on = (id: string) => marks[blKey(source, id)]?.mark === 'blist';
  const items = snap.tasks.filter(t => on(t.id) && t.status !== 'done' && t.kind !== 'habit' && !t.id.startsWith('habit-'));
  if (!items.length) return snap;
  const ids = new Set(items.map(t => t.id));
  // Counts drop the way they do when the item is finished on Life Hub (sites that send their own count,
  // like Radall's or Outlook's), but the done counters stay: a B-listed item isn't done.
  let metrics = snap.metrics;
  for (const t of items) metrics = metricsAfterLocalComplete(source as SourceId, { ...snap, metrics }, t.id);
  metrics = { ...metrics };
  for (const k of ['done', 'completedTasks']) {
    if (k in (snap.metrics || {})) metrics[k] = snap.metrics[k];
    else delete metrics[k];
  }
  return addToBListShelf({
    ...snap,
    tasks: snap.tasks.filter(t => !ids.has(t.id)),
    featured: snap.featured.filter(f => !ids.has(f.id)),
    metrics,
  }, items);
}
