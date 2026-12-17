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
  /** What led to this check or these steps (the events, letters or rules behind it) */
  background?: string;
  /** One or two sentences: the headline of what was found */
  summary?: string;
  rows?: RefreshRow[];
  /** Each change made on Life Hub because of this check */
  changes?: string[];
};

export const REFRESH_PREFIX = 'refresh:';
/** Background added to an entry after it was saved: `refresh-note:<entry id>-<rand>`, append-only too. */
export const REFRESH_NOTE_PREFIX = 'refresh-note:';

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

/** Add background to a saved entry without touching it: its own key, shown with the entry. */
export function addRefreshBackground(entryId: string, background: string): void {
  const text = background.trim();
  if (!text) return;
  setMeta(`${REFRESH_NOTE_PREFIX}${entryId}-${Math.random().toString(36).slice(2, 8)}`, { refreshNote: { entry: entryId, background: text } });
}

/** Background notes added after saving, by entry id, oldest first. */
export function useRefreshNotes(): Map<string, string[]> {
  const { meta } = useMoneyMeta();
  return useMemo(() => {
    const out = new Map<string, Array<{ at: string; text: string }>>();
    for (const [k, v] of Object.entries(meta)) {
      const n = v.refreshNote;
      if (!k.startsWith(REFRESH_NOTE_PREFIX) || v.gone || !n || typeof n.background !== 'string') continue;
      out.set(n.entry, [...(out.get(n.entry) || []), { at: v.at, text: n.background }]);
    }
    return new Map([...out].map(([id, list]) => [id, list.sort((a, b) => a.at.localeCompare(b.at)).map(x => x.text)]));
  }, [meta]);
}

/** A payment a log line can point at: one scheduled payment on Life Hub. */
export type RefreshTarget = { label: string; amount?: number; due?: string; provider?: string; open: () => void };

const PROVIDER_WORDS = /\b(klarna|affirm|afterpay|zip|sezzle|paypal|pay ?in ?4|pay later|plan|payment|payments|installment)\b/gi;
/** The name a person would write for a payment: "ALDI ($79 plan)" → "aldi". */
export function coreName(name: string): string {
  return name
    .toLowerCase()
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\$\s?\d[\d,]*(\.\d+)?/g, ' ')
    .replace(/\b\d+\s*(of|\/)\s*\d+\b/g, ' ')
    .replace(PROVIDER_WORDS, ' ')
    .replace(/[^a-z0-9&' ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}
const amountsIn = (s: string) => [...s.matchAll(/\$\s?(\d[\d,]*(?:\.\d+)?)/g)].map(m => Number(m[1].replace(/,/g, '')));

export type RefreshPiece = string | { text: string; target: RefreshTarget };

/**
 * Split a log line into text and links: each payment it names ("ALDI $79 → 12/26", "Instacart") points
 * at that payment. Same-name payments are told apart by the amount written after the name, then the date
 * after an arrow (so a moved date opens the moved payment), then the provider of the row, then the next
 * one still to come.
 */
export function linkPayments(text: string, targets: RefreshTarget[], opts: { provider?: string; today?: string } = {}): RefreshPiece[] {
  const groups = new Map<string, RefreshTarget[]>();
  for (const t of targets) {
    const c = coreName(t.label);
    if (c.length < 3) continue;
    groups.set(c, [...(groups.get(c) || []), t]);
  }
  if (!groups.size) return [text];
  const esc = (x: string) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const cores = [...groups.keys()].sort((a, b) => b.length - a.length);
  // No lookbehind (older iPhone Safari can't parse it): the character before is captured instead.
  const re = new RegExp(`(^|[^a-z0-9])(${cores.map(esc).join('|')})(?![a-z0-9])(\\s*\\(?\\$\\s?\\d[\\d,]*(?:\\.\\d+)?\\)?)?`, 'gi');
  const today = opts.today || new Date().toISOString().slice(0, 10);
  const out: RefreshPiece[] = [];
  let last = 0;
  for (const m of text.matchAll(re)) {
    const at = (m.index ?? 0) + m[1].length;
    const hit = m[2] + (m[3] || '');
    let list = groups.get(m[2].toLowerCase()) || [];
    if (!list.length) continue;
    const amt = m[3] ? amountsIn(m[3])[0] : undefined;
    if (amt !== undefined) {
      const byAmt = list.filter(t => [t.amount, ...amountsIn(t.label)].some(a => a !== undefined && Math.abs(a - amt) < 0.5));
      if (byAmt.length) list = byAmt;
    }
    if (opts.provider) {
      const p = opts.provider.toLowerCase();
      const mine = list.filter(t => t.provider?.toLowerCase() === p);
      if (mine.length) list = mine;
    }
    const after = text.slice(at + hit.length, at + hit.length + 16);
    const date = /^\s*(?:→|->|to|moved to)\s*(\d{1,2})\/(\d{1,2})/i.exec(after);
    const sorted = [...list].sort((a, b) => (a.due || '').localeCompare(b.due || ''));
    let pick: RefreshTarget | undefined;
    if (date) {
      const md = `-${date[1].padStart(2, '0')}-${date[2].padStart(2, '0')}`;
      pick = sorted.find(t => t.due?.endsWith(md));
    }
    pick = pick || sorted.find(t => (t.due || '') >= today) || sorted[sorted.length - 1];
    if (at > last) out.push(text.slice(last, at));
    out.push({ text: hit, target: pick });
    last = at + hit.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

/** Which of an entry's columns hold anything, so an all-empty column can be left out. */
export function filledColumns(rows: RefreshRow[]): Record<'bal' | 'avail' | 'limit' | 'due' | 'payment' | 'status', boolean> {
  const has = (k: keyof RefreshRow) => rows.some(r => typeof r[k] === 'string' && (r[k] as string).trim() !== '' && (r[k] as string).trim() !== '—');
  return { bal: has('bal'), avail: has('avail'), limit: has('limit'), due: has('due'), payment: has('payment'), status: has('status') };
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
