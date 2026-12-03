'use client';

/**
 * Venture Lab pursuits as Life Hub projects, with their lists shared two ways.
 *
 *  - Every Venture Lab idea marked active or Building gets one project card in the shared focus record
 *    (`lifehub-focus-now2`, id `vp-<ideaId>`, `kind: 'project'`, `venture: ideaId`). Short-term focus shows
 *    them under Active Pursuits; a pursuit that stops being active just hides (its card is kept).
 *  - The lists and tasks of those cards also live in the Worker's `/api/venture-lists` row map, which the
 *    Venture Lab pop-out reads and writes. One row per list (`<idea>/l/<id>`) and per task (`<idea>/t/<id>`);
 *    each carries `at`, the newest change per row wins, deletes stay as `gone` rows.
 *  - Each save of the focus list queues the rows it really changed (queueVentureChanges); a sync sends that
 *    outbox, and the card is then rebuilt from the shared rows, so other sites' edits land on it too.
 *  - One `<idea>/m/card` row carries the card's Notes and its % ring switch (noRing), newest wins like the rest.
 *  Life Hub-only fields (pins, finance rows, calendar links, unlocks…) ride along in `x` and come back intact.
 */

import { useEffect, useMemo } from 'react';
import type { Entry, SubList, SubTask } from '../app/components/FocusSection';
import type { SourceSnapshot } from './types';
import { WORKER_BASE, syncKeyHeader } from './cloudSync';
import { readSaved, writeSaved } from './storage';
import { FOCUS_LIST_EVENT } from './ongoingGoals';
import { stampChanges } from './focusSync';
import { localDayKey } from './dayKey';
import { activePursuits, type Pursuit } from './goalLinks';

const FOCUS_KEY = 'lifehub-focus-now2';
const OUTBOX_KEY = 'lifehub-venture-outbox';
const URL_ = `${WORKER_BASE.replace(/\/$/, '')}/api/venture-lists`;

export const ventureCardId = (ideaId: string) => `vp-${ideaId}`;
const metaKey = (ideaId: string) => `${ideaId}/m/card`;

type ListRow = { t: 'list'; p: string; id: string; name: string; order: number; x?: Record<string, unknown> };
type TaskRow = { t: 'task'; p: string; id: string; list: string; order: number; text: string; done: boolean; doneAt?: string; note?: string; due?: string; x?: Record<string, unknown> };
/** One per pursuit (`<idea>/m/card`): the card's Notes (Venture Lab "Notes / Path to achieve") and the % ring switch. */
type MetaRow = { t: 'meta'; p: string; id: 'card'; notes?: string; noRing?: boolean };
export type VentureRow = (ListRow | TaskRow | MetaRow) & { at: string; gone?: boolean };
type Body = ListRow | TaskRow;
type Rows = Record<string, VentureRow>;

const sig = (r: Partial<VentureRow> | undefined) => {
  if (!r) return '';
  const { at: _at, gone: _gone, doneAt: _d, ...rest } = r as Record<string, unknown>;
  void _at; void _gone; void _d;
  return JSON.stringify(rest, Object.keys(rest).sort());
};
const clean = (o: Record<string, unknown>) => {
  for (const k of Object.keys(o)) if (o[k] === undefined) delete o[k];
  return Object.keys(o).length ? o : undefined;
};

/** One card's lists → rows (no `at` yet). */
function rowsOf(e: Entry): Record<string, Body> {
  const p = e.venture!;
  const out: Record<string, Body> = {};
  (e.lists || []).forEach((l, li) => {
    const { id, name, tasks, ...lx } = l;
    out[`${p}/l/${id}`] = { t: 'list', p, id, name, order: li, ...(clean({ ...lx }) ? { x: clean({ ...lx }) } : {}) };
    (tasks || []).forEach((t, ti) => {
      const { id: tid, text, done, note, due, ...tx } = t;
      const x = clean({ ...tx });
      out[`${p}/t/${tid}`] = { t: 'task', p, id: tid, list: id, order: ti, text, done: Boolean(done), ...(note ? { note } : {}), ...(due ? { due } : {}), ...(x ? { x } : {}) };
    });
  });
  return out;
}

/** Rows of one pursuit → the card's lists (lists and tasks in their saved order). */
function listsOf(p: string, rows: Rows): SubList[] {
  const live = Object.values(rows).filter((r) => r.p === p && !r.gone);
  const lists = (live.filter((r) => r.t === 'list') as Array<ListRow & { at: string }>).sort((a, b) => a.order - b.order);
  const tasks = (live.filter((r) => r.t === 'task') as Array<TaskRow & { at: string }>).sort((a, b) => a.order - b.order);
  const out: SubList[] = lists.map((l) => ({ ...(l.x || {}), id: l.id, name: l.name, tasks: [] }) as SubList);
  const byId = new Map(out.map((l) => [l.id, l]));
  for (const t of tasks) {
    let l = byId.get(t.list);
    if (!l) {
      // Its list was deleted elsewhere while this task changed here: keep the task in a "Tasks" list.
      l = { id: t.list, name: 'Tasks', tasks: [] };
      byId.set(l.id, l);
      out.push(l);
    }
    l.tasks.push({ ...(t.x || {}), id: t.id, text: t.text, done: t.done, ...(t.note ? { note: t.note } : {}), ...(t.due ? { due: t.due } : {}) } as SubTask);
  }
  return out;
}

const readCards = () => readSaved<{ scope: string; items: Entry[] }>(FOCUS_KEY, { scope: '', items: [] });
function writeCards(prev: Entry[], next: Entry[]) {
  const saved = readCards();
  writeSaved(FOCUS_KEY, { ...saved, items: stampChanges(FOCUS_KEY, prev, next) });
  window.dispatchEvent(new CustomEvent(FOCUS_LIST_EVENT, { detail: FOCUS_KEY }));
}

/** Give every active pursuit its project card (and keep the title in step with the Venture Lab). */
export function ensureVentureCards(pursuits: Pursuit[]) {
  const ideas = pursuits.filter((p) => !p.id.startsWith('name:')).map((p) => ({ ...p, idea: p.id.replace(/^pursuit:/, '') }));
  if (!ideas.length) return;
  const { items } = readCards();
  const byVenture = new Map(items.filter((e) => e.venture).map((e) => [e.venture!, e]));
  const at = new Date().toISOString();
  let next = items;
  for (const p of ideas) {
    const have = byVenture.get(p.idea);
    if (!have) {
      const url = p.url || 'https://randymcfarland1227-wq.github.io/income-venture-lab/';
      next = [...next, { id: ventureCardId(p.idea), title: p.title, site: 'income', kind: 'project', venture: p.idea, added: localDayKey(), at, lists: [],
        refs: [{ id: `vl-${p.idea}`, kind: 'link', title: 'Open in the Venture Lab', url, at }] }];
    } else if (have.title !== p.title) {
      next = next.map((e) => (e === have ? { ...e, title: p.title } : e));
    }
  }
  if (next !== items) writeCards(items, next);
}

let running: Promise<void> | null = null;
let again = false;

/** Send this device's list changes and take the Venture Lab's; safe to call often. */
export function syncVentureLists(): Promise<void> {
  if (running) {
    again = true;
    return running;
  }
  running = (async () => {
    try {
      do {
        again = false;
        await syncOnce();
      } while (again);
    } finally {
      running = null;
    }
  })();
  return running;
}

/**
 * Record what one save changed in pursuit cards (before → after), as rows to send. Only real edits get here:
 * a stale copy of the list saved elsewhere has the same old rows before and after, so it queues nothing, and
 * the next sync puts the shared rows back on the card. A whole card going away deletes nothing in the Venture Lab.
 */
export function queueVentureChanges(prev: Entry[], next: Entry[]) {
  const before = new Map(prev.filter((e) => e.venture).map((e) => [e.id, e]));
  const after = next.filter((e) => e.venture);
  if (!before.size && !after.length) return;
  const at = new Date().toISOString();
  const outbox = readSaved<Rows>(OUTBOX_KEY, {});
  let changed = false;
  for (const e of after) {
    const old = before.get(e.id);
    const a = rowsOf(e);
    const b = old ? rowsOf(old) : {};
    for (const [k, r] of Object.entries(a)) {
      const was = b[k];
      if (was && sig(was) === sig(r)) continue;
      const doneAt = r.t === 'task' && r.done ? (was && was.t === 'task' && was.done ? undefined : at) : undefined;
      outbox[k] = { ...r, ...(doneAt ? { doneAt } : {}), at } as VentureRow;
      changed = true;
    }
    if (old) for (const [k, r] of Object.entries(b)) if (!a[k]) { outbox[k] = { ...r, gone: true, at } as VentureRow; changed = true; }
    if (old && ((old.notes || '') !== (e.notes || '') || Boolean(old.noRing) !== Boolean(e.noRing))) {
      outbox[metaKey(e.venture!)] = { t: 'meta', p: e.venture!, id: 'card', ...(e.notes ? { notes: e.notes } : {}), ...(e.noRing ? { noRing: true } : {}), at };
      changed = true;
    }
  }
  if (changed) writeSaved(OUTBOX_KEY, outbox);
}

/**
 * The Venture Lab also leaves its latest snapshot in the rows (`_income/m/snapshot`), so merged or deleted
 * pursuits leave Life Hub without opening the lab from here. Re-post it to this window: same github.io
 * origin, so the normal snapshot handler in life-hub.tsx takes it.
 */
const SNAP_SEEN_KEY = 'lifehub-venture-snapshot-at';
function applyIncomeSnapshot(rows: Record<string, { snapshot?: SourceSnapshot; at?: string }>) {
  const row = rows['_income/m/snapshot'];
  if (!row?.snapshot || !row.at) return;
  try {
    if ((localStorage.getItem(SNAP_SEEN_KEY) || '') >= row.at) return;
    localStorage.setItem(SNAP_SEEN_KEY, row.at);
  } catch { /* storage off: post anyway */ }
  window.postMessage({ type: 'randys-workroom:snapshot', payload: row.snapshot }, window.location.origin);
}

async function syncOnce() {
  const headers = syncKeyHeader();
  if (!headers['X-Sync-Key']) return;
  const push = readSaved<Rows>(OUTBOX_KEY, {});
  const sending = Object.keys(push).length > 0;
  const res = await fetch(URL_, {
    method: sending ? 'POST' : 'GET',
    headers: { ...headers, ...(sending ? { 'Content-Type': 'application/json' } : {}) },
    ...(sending ? { body: JSON.stringify({ rows: push }) } : {}),
    cache: 'no-store',
  });
  if (!res.ok) return;
  const data = (await res.json()) as { ok?: boolean; rows?: Rows };
  if (!data.ok || !data.rows) return;
  // Sent rows leave the outbox; anything edited while the request was out stays and goes next.
  const outbox = readSaved<Rows>(OUTBOX_KEY, {});
  for (const [k, r] of Object.entries(push)) if (outbox[k]?.at === r.at) delete outbox[k];
  writeSaved(OUTBOX_KEY, outbox);
  if (Object.keys(outbox).length) again = true;
  applyIncomeSnapshot(data.rows as unknown as Record<string, { snapshot?: SourceSnapshot; at?: string }>);
  // The card always shows the shared rows (plus edits not sent yet).
  const rows = { ...data.rows, ...outbox };
  const items = readCards().items;
  const next = items.map((e) => {
    if (!e.venture) return e;
    const lists = listsOf(e.venture, rows);
    const meta = rows[metaKey(e.venture)];
    let out = JSON.stringify(lists) === JSON.stringify(e.lists || []) ? e : { ...e, lists };
    if (meta?.t === 'meta' && !meta.gone && ((meta.notes || '') !== (e.notes || '') || Boolean(meta.noRing) !== Boolean(e.noRing))) {
      out = { ...out, notes: meta.notes || undefined, noRing: meta.noRing || undefined };
    }
    return out;
  });
  if (next.some((e, i) => e !== items[i])) writeCards(items, next);
}

/** App root: keep pursuit cards made and their lists synced (on load, after edits, when the tab comes back, every minute). */
export function useVentureProjects(income: SourceSnapshot | undefined) {
  const pursuits = useMemo(() => activePursuits(income), [income]);
  const sigP = pursuits.map((p) => `${p.id}=${p.title}`).join('|');
  useEffect(() => {
    if (pursuits.length) ensureVentureCards(pursuits);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sigP]);
  useEffect(() => {
    let timer = 0;
    const soon = (ms = 1500) => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => void syncVentureLists().catch(() => undefined), ms);
    };
    const onList = (e: Event) => {
      if ((e as CustomEvent).detail === FOCUS_KEY) soon();
    };
    const onShow = () => {
      if (document.visibilityState === 'visible') soon(300);
    };
    soon(800);
    const every = window.setInterval(() => {
      if (document.visibilityState === 'visible') soon(0);
    }, 60_000);
    window.addEventListener(FOCUS_LIST_EVENT, onList);
    document.addEventListener('visibilitychange', onShow);
    return () => {
      window.clearTimeout(timer);
      window.clearInterval(every);
      window.removeEventListener(FOCUS_LIST_EVENT, onList);
      document.removeEventListener('visibilitychange', onShow);
    };
  }, []);
}
