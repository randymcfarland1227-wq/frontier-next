'use client';

/**
 * Sheet saves that show on the page at once (Randy, 2026-12-10: a save "almost bricked the site").
 *
 * Every change used to wait on Google — Worker → Apps Script → the whole sheet read again — with the row or
 * pop-out stuck on "Saving…". Now:
 *  - a typed cell, a cross-out, a delete or a move's old spot shows at once: the confirmed snapshot is copied
 *    and the change is drawn onto the copy (previewEdits);
 *  - writes leave one at a time, oldest first, each with `expect` read from the latest confirmed snapshot,
 *    exactly as the sheet shows it (the old trimmed text could miss on a cell with a stray space);
 *  - a change that moves rows (an added or moved row) shows as a provisional row, and rows from `shift.row` down
 *    in that tab can't be edited until the sheet confirms where everything sits (isLocked): a write sent with
 *    a stale row number could land on the next item;
 *  - when the sheet answers, that snapshot becomes the confirmed one and whatever is still waiting is drawn
 *    back on top of it. A change the sheet refuses just drops off (the page shows the sheet again) and is
 *    reported on lifehub:sheet-save-failed.
 * The cache only ever holds confirmed snapshots, so a reload mid-save shows the sheet.
 */

import { useEffect, useState } from 'react';
import { saveMoneyEdits, type CellEdit, type EditResult, type MoneySnapshot, type MoneyTab } from './money';

/** A row added or moved that the sheet hasn't confirmed yet. `vals` are its cells in the list's own column order. */
export type PendingRow = { list: 'restock' | 'needed' | 'wants'; vals: string[] };
/** A pending row plus the number of the change that will confirm it */
export type QueuedRow = PendingRow & { op: number };

export type SaveOpts = {
  /** Rows from `row` down in this tab move once the sheet takes the change (an added or moved row). */
  shift?: { tab: string; row: number };
  /** Show this new row in its list before the sheet confirms it. */
  pending?: PendingRow;
  /** What the change is, for the error line ("the item", "the delete"). */
  what?: string;
  /** The item's name, for the error line. */
  item?: string;
  /** Show it at once, but still answer with the sheet's real result (for callers that log the outcome). */
  wait?: boolean;
};

export type SaveResult = { ok: boolean; results: EditResult[]; error?: string; snapshot?: MoneySnapshot; optimistic?: boolean };
export type Save = (edits: CellEdit[], opts?: SaveOpts) => Promise<SaveResult>;

/** Fired when a change shown on the page didn't make it to the sheet; it has been taken back off the page. */
export const SHEET_SAVE_FAILED = 'lifehub:sheet-save-failed';
export type SheetSaveFailure = { what?: string; error?: string; item?: string };

/** Can the page show this edit before the sheet confirms it? (a typed cell, a cross-out, a move's old spot) */
const drawn = (e: CellEdit) => 'value' in e || 'strike' in e || 'moveAfter' in e;

const MONEY = /^-?\$[\d,]+(\.\d+)?$/;

/**
 * What the sheet will show for a typed value: text as typed; a bare number with a $ amount right above or
 * below it in the same column gets the $ too (the sheet keeps a column's money format). A guess only: the
 * sheet's own answer replaces it a moment later.
 */
function shownValue(value: string, column: string[], r: number): string {
  const v = value.trim();
  if (/^-?\d+(\.\d+)?$/.test(v)) {
    const near = [column.slice(0, r).reverse(), column.slice(r + 1)].map(side => (side.find(t => t && t.trim()) || '').trim());
    if (near.some(t => MONEY.test(t))) {
      const n = Number(v);
      return `${n < 0 ? '-' : ''}$${Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    }
  }
  return value;
}

/** A copy of the snapshot with these changes drawn onto it. The snapshot handed in is never touched. */
export function previewEdits(snap: MoneySnapshot, edits: CellEdit[]): MoneySnapshot {
  const tabs = JSON.parse(JSON.stringify(snap.tabs)) as MoneySnapshot['tabs'];
  let changed = false;
  const rowOf = (tab: MoneyTab, r: number) => {
    while (tab.v.length <= r) tab.v.push([]);
    return tab.v[r];
  };
  for (const e of edits) {
    const tab = tabs[e.tab];
    if (!tab) continue;
    if ('value' in e) {
      const row = rowOf(tab, e.r);
      while (row.length < e.c) row.push('');
      const next = shownValue(e.value, tab.v.map(r => r[e.c] || ''), e.r);
      if ((row[e.c] || '') !== next) {
        row[e.c] = next;
        tab.f = tab.f?.filter(([fr, fc]) => fr !== e.r || fc !== e.c);
        changed = true;
      }
    } else if ('strike' in e) {
      // The sheet only records a cross-out on a cell that has something in it.
      const before = (tab.s || []).length;
      tab.s = (tab.s || []).filter(([sr, sc]) => sr !== e.r || sc < e.c1 || sc > e.c2);
      if (e.strike) for (let c = e.c1; c <= e.c2; c++) if ((tab.v[e.r]?.[c] || '').trim()) tab.s.push([e.r, c]);
      if (tab.s.length !== before) changed = true;
    } else if ('moveAfter' in e) {
      // The row leaves its old list; it shows in the new one as a provisional row.
      const row = tab.v[e.r];
      const before = (tab.s || []).length;
      if (row) for (let c = e.c1; c <= e.c2; c++) if (row[c]) {
        row[c] = '';
        changed = true;
      }
      tab.s = (tab.s || []).filter(([sr, sc]) => sr !== e.r || sc < e.c1 || sc > e.c2);
      if (tab.s.length !== before) changed = true;
    }
  }
  return changed ? { ...snap, tabs } : snap;
}

/** The same edits with `expect` set to what the sheet last said that cell shows (untrimmed, as the script compares it). */
export function withConfirmedExpect(snap: MoneySnapshot | null, edits: CellEdit[]): CellEdit[] {
  if (!snap) return edits;
  return edits.map(e => {
    if (!('expect' in e)) return e;
    const now = snap.tabs[e.tab]?.v?.[e.r]?.['c1' in e ? e.c1 : e.c] ?? '';
    return now === e.expect ? e : { ...e, expect: now };
  });
}

type Op = { id: number; edits: CellEdit[]; what?: string; item?: string; resolve?: (r: SaveResult) => void };
type Lock = { op: number; tab: string; row: number };
type Sender = (edits: CellEdit[]) => Promise<SaveResult>;

export class SheetQueue {
  /** What the page shows: the confirmed snapshot plus everything still waiting for the sheet */
  snap: MoneySnapshot | null = null;
  /** The last snapshot the sheet itself sent back (a save's answer or a refresh) */
  confirmed: MoneySnapshot | null = null;
  private shownTabs = '';
  private queue: Op[] = [];
  private busy: Op | null = null;
  private rows: QueuedRow[] = [];
  private locks: Lock[] = [];
  private seq = 0;
  private listeners = new Set<() => void>();
  private send: Sender;

  constructor(initial: MoneySnapshot | null, send: Sender = saveMoneyEdits) {
    this.snap = initial;
    this.confirmed = initial;
    this.shownTabs = initial ? JSON.stringify(initial.tabs) : '';
    this.send = send;
  }

  /** Rows added or moved that the sheet hasn't confirmed yet */
  get pendingRows() {
    return this.rows;
  }

  /** Changes shown on the page that the sheet hasn't answered yet (the one on its way included) */
  get saving() {
    return this.queue.length;
  }

  /** True while a change that moves rows is waiting: edits to rows from its row down could hit the wrong item. */
  isLocked = (tab: string, r: number) => this.locks.some(l => l.tab === tab && r >= l.row);

  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  };

  private emit() {
    this.listeners.forEach(fn => fn());
  }

  /** The sheet's own latest read. An older read never replaces a newer one. */
  adopt = (fresh: MoneySnapshot) => {
    const cur = this.confirmed;
    if (cur && cur.refreshedAt >= fresh.refreshedAt) return;
    this.confirmed = fresh;
    this.redraw();
  };

  /** Show the confirmed snapshot with every change still waiting drawn back on top of it. */
  private redraw() {
    const base = this.confirmed;
    if (!base) return;
    const waiting = this.busy ? [this.busy, ...this.queue] : this.queue;
    const next = waiting.length ? previewEdits(base, waiting.flatMap(o => o.edits)) : base;
    // The sheet agreeing with what's already on screen is not a change worth drawing again.
    const key = JSON.stringify(next.tabs);
    if (key === this.shownTabs) return;
    this.shownTabs = key;
    this.snap = next;
    this.emit();
  }

  /**
   * Save to the sheet. A change the page can show at once (a typed cell, a cross-out, a delete, a move's old
   * spot, or an added row that has a provisional row standing in for it) answers `{ optimistic: true }` right
   * away; anything else answers when the sheet does, as before.
   */
  save: Save = async (edits, opts) => {
    if (!edits.length) return { ok: true, results: [] };
    if (edits.some(e => 'r' in e && this.isLocked(e.tab, e.r))) {
      return { ok: false, error: 'locked', results: edits.map(() => ({ ok: false, error: 'locked' })) };
    }
    const hadRows = this.rows.length;
    const hadLocks = this.locks.length;
    const op: Op = { id: ++this.seq, edits, what: opts?.what, item: opts?.item };
    if (opts?.shift) this.locks.push({ op: op.id, tab: opts.shift.tab, row: opts.shift.row });
    // A change the page can't draw (a Balancing line added or removed, rows added elsewhere) moves rows too.
    else if (!edits.every(e => drawn(e) || 'appendTask' in e)) this.locks.push({ op: op.id, tab: edits[0].tab, row: 0 });
    if (opts?.pending) this.rows.push({ ...opts.pending, op: op.id });
    this.queue.push(op);
    // The page is told once: for the change itself, or for the provisional row / the rows now waiting.
    this.redraw();
    if (this.rows.length !== hadRows || this.locks.length !== hadLocks) this.emit();
    this.pump();
    if (edits.every(e => drawn(e) || 'appendTask' in e || Boolean(opts?.pending)) && !opts?.wait) return { ok: true, results: edits.map(() => ({ ok: true })), optimistic: true };
    return new Promise(resolve => {
      op.resolve = resolve;
    });
  };

  private pump() {
    if (this.busy || !this.queue.length) return;
    const op = (this.busy = this.queue[0]);
    this.send(withConfirmedExpect(this.confirmed, op.edits)).then(res => this.finish(op, res));
  }

  private finish(op: Op, res: SaveResult) {
    const fresh = res.snapshot;
    if (fresh && (!this.confirmed || fresh.refreshedAt >= this.confirmed.refreshedAt)) this.confirmed = fresh;
    const hadRows = this.rows.length;
    const hadLocks = this.locks.length;
    this.queue = this.queue.filter(o => o !== op);
    this.busy = null;
    this.rows = this.rows.filter(r => r.op !== op.id);
    this.locks = this.locks.filter(l => l.op !== op.id);
    this.redraw();
    const failed = res.results.find(r => !r.ok);
    if ((!res.ok || failed) && !op.resolve && typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(SHEET_SAVE_FAILED, { detail: { what: op.what, error: failed?.error || res.error, item: op.item } satisfies SheetSaveFailure }));
    }
    // Nothing to draw again when the sheet agreed and no provisional row or waiting rows changed.
    if (this.rows.length !== hadRows || this.locks.length !== hadLocks) this.emit();
    op.resolve?.(res);
    this.pump();
  }
}

/** One save queue per page, holding the snapshot the Money page shows. */
export function useSheetSaves(initial: MoneySnapshot | null) {
  const [queue] = useState(() => new SheetQueue(initial));
  const [, setVersion] = useState(0);
  useEffect(() => queue.subscribe(() => setVersion(v => v + 1)), [queue]);
  return queue;
}
