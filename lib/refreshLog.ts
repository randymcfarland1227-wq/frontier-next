/**
 * Fetching Refresh log (Money › Summary). Every time card or pay-later balances are checked against
 * the real accounts, one entry is added: what was found and what changed on Life Hub. Entries are
 * append-only: each lives under its own moneyMeta key `refresh:<id>`, so a new check never replaces an
 * older one and the cloud merge (newest `at` per key) keeps every entry.
 *
 * Writers outside the page (a Claude check) PUT /api/state with
 *   { state: { moneyMeta: { 'refresh:<id>': { at, refresh: RefreshEntry } } } }
 */
import { useMemo } from 'react';
import { setMeta, useMoneyMeta } from './moneyMeta';

/** settled = cleared and reflected in available credit; held = posted but available credit not up yet. */
export type RefreshStatus = 'settled' | 'held' | 'returned' | 'missing' | 'pastdue' | 'info';

export type RefreshRow = {
  /** Card or provider, e.g. "Cap 1 V · VentureOne 0020" */
  name: string;
  bal?: string;
  avail?: string;
  /** Next minimum and date, e.g. "$61 by 1/6" */
  due?: string;
  /** What happened to the latest payment(s) */
  payment?: string;
  status?: RefreshStatus;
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

export function newRefreshId(date: string): string {
  return `${date}-${Math.random().toString(36).slice(2, 8)}`;
}

/** Add one entry. Never overwrites: a fresh id every time. */
export function addRefreshEntry(entry: Omit<RefreshEntry, 'id'> & { id?: string }): string {
  const id = entry.id || newRefreshId(entry.date);
  setMeta(`${REFRESH_PREFIX}${id}`, { refresh: { ...entry, id } });
  return id;
}

/** Every entry with when it was written (ISO), newest first (by check date, then by when it was written). */
export function useRefreshLogTimed(): Array<{ entry: RefreshEntry; at: string }> {
  const { meta } = useMoneyMeta();
  return useMemo(
    () =>
      Object.entries(meta)
        .filter(([k, v]) => k.startsWith(REFRESH_PREFIX) && !v.gone && v.refresh && typeof v.refresh.title === 'string')
        .map(([, v]) => ({ entry: v.refresh as RefreshEntry, at: v.at }))
        .sort((a, b) => b.entry.date.localeCompare(a.entry.date) || b.at.localeCompare(a.at)),
    [meta],
  );
}

/** Every entry, newest first (by check date, then by when it was written). */
export function useRefreshLog(): RefreshEntry[] {
  const timed = useRefreshLogTimed();
  return useMemo(() => timed.map(x => x.entry), [timed]);
}
