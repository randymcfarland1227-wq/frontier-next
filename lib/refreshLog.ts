/**
 * Fetching Refresh log (Money › Summary). Every time card or pay-later balances are checked against
 * the real accounts, one entry is added: what was found and what changed on Life Hub. Entries are
 * append-only: each lives under its own moneyMeta key `refresh:<id>`, so a new check never replaces an
 * older one and the cloud merge (newest `at` per key) keeps every entry.
 *
 * Writers outside the page (a Claude check) PUT /api/state with
 *   { state: { moneyMeta: { 'refresh:<id>': { at, refresh: RefreshEntry } } } }
 * Card checks and pay-later checks both go here. A card check confirms, per card: payments (posted /
 * settled), next due date and minimum, balance, available credit and limit. Give every row a `step` and
 * a plain `next` so the log says what is done, what is Randy's move and what is waiting on the company.
 * Hardship steps (letters, where and how to send them) get their own separate entry, not rows in a status check.
 */
import { useMemo } from 'react';
import { setMeta, useMoneyMeta } from './moneyMeta';

/** settled = cleared and reflected in available credit; held = posted but available credit not up yet. */
export type RefreshStatus = 'settled' | 'held' | 'returned' | 'missing' | 'pastdue' | 'info';

/** done = nothing left to do; you = Randy has a step to take; waiting = waiting on the company. */
export type RefreshStep = 'done' | 'you' | 'waiting';

export type RefreshRow = {
  /** Card or provider, e.g. "Cap 1 V · VentureOne 0020" */
  name: string;
  bal?: string;
  avail?: string;
  /** Credit limit (card checks) */
  limit?: string;
  /** Next minimum and date, e.g. "$61 by 1/6" */
  due?: string;
  /** What happened to the latest payment(s) */
  payment?: string;
  status?: RefreshStatus;
  /** Where it stands now: done (nothing to do), you (Randy's move), waiting (on the company). */
  step?: RefreshStep;
  /** The next step in plain words, e.g. "Retry the chat or call in the morning" */
  next?: string;
};

export type RefreshEntry = {
  id: string;
  /** "Dec 17 · Concora and Capital One status" */
  title: string;
  /** YYYY-MM-DD the check ran */
  date: string;
  /** Who ran it: "Claude · card payment check", "Randy" */
  by?: string;
  /** One or two sentences: the headline of what was found */
  summary?: string;
  rows?: RefreshRow[];
  /** Each change made on Life Hub because of this check */
  changes?: string[];
};

export const REFRESH_PREFIX = 'refresh:';

export const STATUS_LABEL: Record<RefreshStatus, string> = {
  settled: 'Settled',
  held: 'Credit held',
  returned: 'Returned',
  missing: 'No payment',
  pastdue: 'Past due',
  info: 'Checked',
};

export const STEP_LABEL: Record<RefreshStep, string> = {
  done: 'Done',
  you: 'Your move',
  waiting: 'Waiting on them',
};

/** A row's step: the one it was given, else read from its status (older entries have none). */
export function stepOf(r: RefreshRow): RefreshStep | undefined {
  if (r.step) return r.step;
  if (!r.status) return undefined;
  if (r.status === 'settled' || r.status === 'info') return 'done';
  if (r.status === 'held') return 'waiting';
  return 'you';
}

export function newRefreshId(date: string): string {
  return `${date}-${Math.random().toString(36).slice(2, 8)}`;
}

/** Add one entry. Never overwrites: a fresh id every time. */
/**
 * Account rows typed in the Add entry form, one per line: "Account | next step | done, you or waiting".
 * The step word is optional; lines with no account name are skipped.
 */
export function parseAccountLines(text: string): RefreshRow[] {
  return text
    .split('\n')
    .map(line => line.split('|').map(p => p.trim()))
    .filter(parts => parts[0])
    .map(([name, next, stepWord = '']) => {
      const w = stepWord.toLowerCase();
      const step: RefreshStep | undefined = /done/.test(w) ? 'done' : /wait/.test(w) ? 'waiting' : /you|move/.test(w) ? 'you' : undefined;
      const row: RefreshRow = { name };
      if (next) row.next = next;
      if (step) row.step = step;
      return row;
    });
}

export function addRefreshEntry(entry: Omit<RefreshEntry, 'id'> & { id?: string }): string {
  const id = entry.id || newRefreshId(entry.date);
  setMeta(`${REFRESH_PREFIX}${id}`, { refresh: { ...entry, id } });
  return id;
}

/** Every entry, newest first (by check date, then by when it was written). */
export function useRefreshLog(): RefreshEntry[] {
  const { meta } = useMoneyMeta();
  return useMemo(
    () =>
      Object.entries(meta)
        .filter(([k, v]) => k.startsWith(REFRESH_PREFIX) && !v.gone && v.refresh && typeof v.refresh.title === 'string')
        .map(([, v]) => ({ entry: v.refresh as RefreshEntry, at: v.at }))
        .sort((a, b) => b.entry.date.localeCompare(a.entry.date) || b.at.localeCompare(a.at))
        .map(x => x.entry),
    [meta],
  );
}
