'use client';

/**
 * Site lists: the middle rung of task → list → goal.
 *  - A list groups tasks from ONE site. Its tasks leave the pool (they live only inside the list) and the
 *    list shows up in that site as a single task ("Storefront · 3 left").
 *  - A goal can link a list; the list then stays in the pool too (lib/siteLists never touches goals).
 * Stored as a map id → list; deleting leaves `gone: true` so the delete syncs. Newest change wins in the cloud.
 */

import { createContext, useContext, useEffect, useState } from 'react';
import type { SourceId, SourceSnapshot, TaskItem } from './types';
import { readSaved, writeSaved } from './storage';
import { metricsAfterLocalComplete, metricsAfterLocalReopen } from './actionable';
import { sourceById } from './sources';
import { addToBListShelf } from './roleShelves';

export const SITE_LISTS_KEY = 'lifehub-site-lists';
export const SITE_LISTS_EVENT = 'lifehub:site-lists';
export const OPEN_SITE_LIST_EVENT = 'lifehub:open-site-list';

export type SiteList = { id: string; site: SourceId; name: string; tasks: string[]; at: string; gone?: boolean; alsoIn?: SourceId[]; auto?: 'shipping'; /** Auto Ship Items only: members that live on another site (task id → its site), e.g. Self "Ship …" tasks in Resale's list */ from?: Record<string, SourceId>; /** B-list: not a priority, not counted; shown in the Self page's B-list (Self lists) or the site's B-list shelf */ blist?: boolean };
export type SiteListStore = Record<string, SiteList>;

const now = () => new Date().toISOString();
export const loadSiteLists = (): SiteListStore => readSaved<SiteListStore>(SITE_LISTS_KEY, {});
function put(next: SiteListStore) {
  writeSaved(SITE_LISTS_KEY, next);
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(SITE_LISTS_EVENT));
}
const live = (s: SiteListStore) => Object.values(s).filter(l => l && !l.gone);

/** Which list (if any) a task already belongs to — a task is in at most one list. */
export function listOfTask(store: SiteListStore, site: SourceId, taskId: string): SiteList | undefined {
  return live(store).find(l => l.site === site && l.tasks.includes(taskId));
}

/** Source IDs like Resale's `list:<inventory id>` are real tasks, not Hub lists. */
export function siteListForTask(store: SiteListStore, site: SourceId, taskId: string): SiteList | undefined {
  if (!taskId.startsWith('list:')) return;
  const list = store[taskId.slice(5)];
  return list && !list.gone && (list.site === site || list.alsoIn?.includes(site)) ? list : undefined;
}

export const isShippingTask = (task: TaskItem) => task.kind === 'ship' || task.briefKind === 'shipping' || /^ship(?:ping)?(?:\b|$)/i.test(task.tag || '') || /^ship\b/i.test(task.title);

const SHIPPED_KEEP_MS = 3 * 864e5;

/** The site a list member lives on: its own site for a Resale Ship Items member from elsewhere, else the list's. */
export const memberSite = (list: SiteList, taskId: string): SourceId => list.from?.[taskId] || list.site;

/** Where every auto Ship Items list lives: shipping is resale work, so it never shows under Self (Randy 2026-12-26). */
export const SHIP_LIST_SITE: SourceId = 'resale';

/**
 * Read-only view: shipment rows stay source tasks; their container counts as one. There is one Ship
 * Items list, in Resale: ship tasks from other sites (a Self "Ship …" task) join it and keep their own
 * site, ids and completions. Without a Resale feed, a site's ship tasks keep their own list as before.
 */
export function withShippingLists(snapshots: Partial<Record<SourceId, SourceSnapshot>>, saved: SiteListStore): SiteListStore {
  const store = { ...saved };
  const home = snapshots[SHIP_LIST_SITE] ? SHIP_LIST_SITE : undefined;
  // Shipped rows stay a few days (so the list shows progress), then drop off; rows with no done time drop at once.
  const recent = (t: TaskItem) => t.status !== 'done' || (Boolean(t.completedAt) && Date.now() - Date.parse(t.completedAt!) < SHIPPED_KEEP_MS);
  const joined: Array<{ site: SourceId; task: TaskItem }> = [];
  for (const [site, snap] of Object.entries(snapshots) as Array<[SourceId,SourceSnapshot]>) {
    if (!snap) continue;
    const tasks = snap.tasks.filter(t => isShippingTask(t) && recent(t) && !t.siteListId && !listOfTask(saved,site,t.id));
    if (home) { joined.push(...tasks.map(task => ({ site, task }))); continue; }
    if (!tasks.some(t => t.status !== 'done')) continue;
    const id = `shipping:${site}`;
    store[id] = { id, site, name:'Ship Items', tasks:tasks.map(t=>t.id), at:'', auto:'shipping' };
  }
  if (home && joined.some(j => j.task.status !== 'done')) {
    // Resale's own first, then the rest in site order; an id seen twice (two sites) keeps the first.
    const seen = new Set<string>();
    const members = [...joined.filter(j => j.site === home), ...joined.filter(j => j.site !== home)].filter(j => !seen.has(j.task.id) && Boolean(seen.add(j.task.id)));
    const from = Object.fromEntries(members.filter(j => j.site !== home).map(j => [j.task.id, j.site]));
    const id = `shipping:${home}`;
    store[id] = { id, site: home, name:'Ship Items', tasks: members.map(j => j.task.id), at:'', auto:'shipping', ...(Object.keys(from).length ? { from } : {}) };
  }
  return store;
}

export function createSiteList(site: SourceId, name: string, taskIds: string[]): string {
  const store = loadSiteLists();
  const id = `sl-${Date.now()}${Math.random().toString(36).slice(2, 5)}`;
  // A task moves out of any list it was in.
  for (const l of live(store)) if (l.site === site && l.tasks.some(t => taskIds.includes(t))) store[l.id] = { ...l, tasks: l.tasks.filter(t => !taskIds.includes(t)), at: now() };
  store[id] = { id, site, name: name.trim() || 'New list', tasks: [...new Set(taskIds)], at: now() };
  put(store);
  return id;
}

export function addToSiteList(id: string, taskIds: string[]) {
  const store = loadSiteLists();
  const list = store[id];
  if (!list || list.gone) return;
  for (const l of live(store)) if (l.id !== id && l.site === list.site && l.tasks.some(t => taskIds.includes(t))) store[l.id] = { ...l, tasks: l.tasks.filter(t => !taskIds.includes(t)), at: now() };
  store[id] = { ...list, tasks: [...new Set([...list.tasks, ...taskIds])], at: now() };
  put(store);
}

/** Taking a task out of a list puts it back in the pool. */
export function removeFromSiteList(id: string, taskId: string) {
  const store = loadSiteLists();
  const list = store[id];
  if (!list) return;
  store[id] = { ...list, tasks: list.tasks.filter(t => t !== taskId), at: now() };
  put(store);
}

export function renameSiteList(id: string, name: string) {
  const store = loadSiteLists();
  if (store[id]) put({ ...store, [id]: { ...store[id], name: name.trim() ? name.trimStart() : store[id].name, at: now() } });
}

/** Deleting a list puts all its tasks back in the pool. */
export function deleteSiteList(id: string) {
  const store = loadSiteLists();
  if (store[id]) put({ ...store, [id]: { ...store[id], gone: true, at: now() } });
}

/** Put a list on the B-list (or back with the main tasks). */
export function setListBList(id: string, on: boolean) {
  const store = loadSiteLists();
  if (store[id]) put({ ...store, [id]: { ...store[id], blist: on || undefined, at: now() } });
}

/** Show this list as a benchmark in other sites (it keeps living, and finishing, in its own site). */
export function setListAlsoIn(id: string, sites: SourceId[]) {
  const store = loadSiteLists();
  if (store[id]) put({ ...store, [id]: { ...store[id], alsoIn: sites, at: now() } });
}

export function useSiteListStore(): SiteListStore {
  const [store, setStore] = useState<SiteListStore>(() => loadSiteLists());
  useEffect(() => {
    const reload = () => setStore(loadSiteLists());
    window.addEventListener(SITE_LISTS_EVENT, reload);
    window.addEventListener('lifehub:synced', reload);
    return () => {
      window.removeEventListener(SITE_LISTS_EVENT, reload);
      window.removeEventListener('lifehub:synced', reload);
    };
  }, []);
  return store;
}

/** The list as it stands in the live data: its still-open tasks and how many it started with. */
export function viewOfList(list: SiteList, snapshots: Partial<Record<SourceId, SourceSnapshot>>, doneOf?: DoneOf) {
  const taskOf = (id: string) => (snapshots[memberSite(list, id)]?.tasks || []).find(t => t.id === id);
  // A member from another site carries its own site (homeSite), so pins and completions go to the right place.
  const open = list.tasks.flatMap(id => {
    const t = taskOf(id);
    if (!t || t.status === 'done') return [];
    const site = memberSite(list, id);
    return [site === list.site ? t : { ...t, homeSite: site }];
  });
  const total = list.tasks.length;
  // Every member in list order; finished ones stay (struck through) with the title they had.
  const openIds = new Set(open.map(t => t.id));
  const items = list.tasks.flatMap(id => {
    const site = memberSite(list, id);
    if (openIds.has(id)) return [{ id, title: open.find(t => t.id === id)!.title, done: false }];
    const title = taskOf(id)?.title || doneOf?.(site, id)?.title;
    return title ? [{ id, title, done: true }] : [];
  });
  return { open, total, done: Math.max(0, total - open.length), items };
}

/** A finished task's title, from the completion log (finished tasks drop out of their site's feed). */
export type DoneOf = (site: SourceId, taskId: string) => { title: string; at: string } | undefined;

/**
 * The pool, with lists applied: every open task inside a list leaves its site's task list and counts,
 * and the list stands in as ONE task. A list with nothing left open disappears (it's done).
 */
export function applySiteLists<T extends Partial<Record<SourceId, SourceSnapshot>>>(snaps: T, store: SiteListStore): T {
  const out = { ...snaps } as Record<SourceId, SourceSnapshot>;
  for (const list of live(store)) {
    const snap = out[list.site];
    if (!snap) continue;
    const { open, total } = viewOfList(list, out);
    const ids = new Set(list.tasks.filter(id => memberSite(list, id) === list.site));
    // Members from another site leave that site's tasks and count (they're counted in this list now).
    for (const other of new Set(Object.values(list.from || {}))) {
      const osnap = out[other];
      if (!osnap || other === list.site) continue;
      const theirs = new Set(list.tasks.filter(id => memberSite(list, id) === other));
      let om = { ...osnap.metrics };
      for (const t of open) if (theirs.has(t.id)) om = metricsAfterLocalComplete(other, { ...osnap, metrics: om }, t.id);
      for (const k of ['done', 'completedTasks']) {
        if (k in (osnap.metrics || {})) om[k] = osnap.metrics[k];
        else delete om[k];
      }
      out[other] = { ...osnap, tasks: osnap.tasks.filter(t => !(theirs.has(t.id) && t.status !== 'done')), featured: osnap.featured.filter(f => !theirs.has(f.id)), metrics: om };
    }
    let metrics = { ...snap.metrics };
    for (const t of open) if (ids.has(t.id)) metrics = metricsAfterLocalComplete(list.site, { ...snap, metrics }, t.id);
    for (const k of ['done', 'completedTasks']) {
      if (k in (snap.metrics || {})) metrics[k] = snap.metrics[k];
      else delete metrics[k];
    }
    const tasks = snap.tasks.filter(t => !(ids.has(t.id) && t.status !== 'done'));
    const featured = snap.featured.filter(f => !ids.has(f.id));
    // A B-list list keeps its tasks out of the pool but doesn't count or show as a site task.
    if (open.length && !list.blist) {
      const due = open.map(t => t.due).filter(Boolean).sort()[0];
      const row: TaskItem = {
        id: `list:${list.id}`,
        title: list.name,
        detail: `${open.length} of ${total} left`,
        status: 'open',
        kind: 'list',
        siteListId: list.id,
        tag: 'List',
        ...(list.auto === 'shipping' ? {shippingTasks:open} : {}),
        ...(due ? { due } : {}),
      };
      tasks.push(row);
      // The list counts once: add back what one task counted for on this site (each site keeps its own count key).
      // Only members from other sites open: this site never counted them, so the list adds one the way a reopened task would.
      const own = open.find(t => ids.has(t.id));
      if (!own) metrics = metricsAfterLocalReopen(list.site, { ...snap, metrics });
      const probe = own ? metricsAfterLocalComplete(list.site, snap, own.id) : snap.metrics;
      for (const k of Object.keys(probe))
        if (!['done', 'completedTasks'].includes(k) && Number.isFinite(snap.metrics[k]) && probe[k] < snap.metrics[k] && Number.isFinite(metrics[k]))
          metrics[k] = Number(metrics[k]) + (snap.metrics[k] - probe[k]);
    }
    out[list.site] = { ...snap, tasks, featured, metrics };
    // Outside Self (whose page has its own B-list), a B-list list rides the site's B-list shelf.
    if (open.length && list.blist && list.site !== 'self' && !list.auto)
      out[list.site] = addToBListShelf(out[list.site], [{ id: `list:${list.id}`, title: list.name, detail: `${open.length} of ${total} left`, status: 'open', kind: 'list', siteListId: list.id }]);
  }
  // Benchmarks: a list from another site, mirrored as a row (not counted again) that finishes when the list does.
  for (const list of live(store)) {
    if (!list.alsoIn?.length) continue;
    const { open, total } = viewOfList(list, snaps as Partial<Record<SourceId, SourceSnapshot>>);
    if (!total) continue;
    const home = sourceById[list.site]?.shortName || list.site;
    for (const s of list.alsoIn) {
      const snap = out[s];
      if (!snap || s === list.site) continue;
      const due = open.map(t => t.due).filter(Boolean).sort()[0];
      const row: TaskItem = open.length
        ? { id: `list:${list.id}`, title: list.name, detail: `Benchmark · ${open.length} of ${total} left in ${home}`, status: 'open', kind: 'list', tag: 'Benchmark', ...(due ? { due } : {}) }
        : { id: `list:${list.id}`, title: list.name, detail: `Benchmark done · finished in ${home}`, status: 'done', kind: 'list', tag: 'Benchmark' };
      out[s] = { ...snap, tasks: [...snap.tasks, row] };
    }
  }
  return out as T;
}

/** What the goal pop-out and the list pop-out need from the live app. */
export type SiteListsContextValue = {
  store: SiteListStore;
  snapshots: Partial<Record<SourceId, SourceSnapshot>>;
  complete: (site: SourceId, taskId: string) => void;
  doneOf?: DoneOf;
  /** Uncheck a finished task (not TickTick: reopen those in TickTick) */
  reopen?: (site: SourceId, taskId: string) => void;
};
export const SiteListsContext = createContext<SiteListsContextValue>({ store: {}, snapshots: {}, complete: () => {} });
export const useSiteLists = () => useContext(SiteListsContext);
export const openSiteList = (id: string) => {
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(OPEN_SITE_LIST_EVENT, { detail: id }));
};
