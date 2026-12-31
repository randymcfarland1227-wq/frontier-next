/**
 * Payment updates (Randy, Dec 26): one record per payment, so news about a bill lands on the payment it's about.
 *
 * Why: Money only knew one row per bill per month (the sheet's row, or a month carried forward from it), and a
 * row crossed out once stayed "paid" even after the daily update said the next one was due (Atlas's single
 * More Cards row) or a second payment came up the same month (Root: the reinstatement on the 10th, then the
 * regular payment on the 26th that didn't go through).
 *
 * An update says: this bill, this due day, this amount, and where it stands now (still due, paid, or didn't
 * go through). Two places write them:
 *  - Life Hub itself: a payment's pop-out ("Didn't go through", "+ Another payment") → money meta `upd:<id>`.
 *  - The daily update routine: an inbox item (lib/routineInbox.ts) with a `bill` field. Nothing else to set up.
 *
 * What an update does (resolveBillUpdates):
 *  - Same bill within 3 days of a payment Money already has → that payment takes the update's state and amount.
 *    "Didn't go through" or "still due" reopens it even if it was marked Paid or crossed out in the sheet, as long
 *    as the update is newer than the Paid mark. A Paid tap after it wins again.
 *  - A logged card row (More Cards, e.g. Atlas: one row reused every statement) that's crossed out, with an
 *    update for a later due day → the row's next statement: it shows open on the new day (applyCycleUpdates).
 *  - No payment that close → a new payment of its own for that day (its own key, so Paid works on it alone).
 * Nothing here writes the sheet.
 */
import type { BillDue } from './schedule';
import type { MoneyItem, MoneyKind, MoneyModel } from './money';
import type { MetaEntry, MoneyMeta } from './moneyMeta';
import type { InboxItem, InboxStore } from './routineInbox';
import { billNameMatch } from './billNames';

export type BillUpdateStatus = 'due' | 'paid' | 'failed';
export const BILL_UPDATE_TEXT: Record<BillUpdateStatus, string> = { due: 'Still due', paid: 'Paid', failed: "Didn't go through" };

export type BillUpdate = {
  id: string;
  /** Bill name as the update gives it ("Root Insurance", "Atlas"); matched loosely to Money's names */
  name: string;
  /** YYYY-MM-DD */
  due: string;
  amount?: number;
  status: BillUpdateStatus;
  /** bill / card / sub / paylater…; a pay later plan only matches when this says paylater */
  kind?: MoneyKind;
  note?: string;
  /** Exact payment it was set on (from a payment's pop-out) */
  onKey?: string;
  source: 'hub' | 'routine';
  link?: string;
  /** When it was written (ISO); a newer Paid tap beats it */
  at: string;
};

/** What a routine inbox item carries to land on Money (lib/routineInbox.ts `bill`). */
export type InboxBill = { name: string; due: string; amount?: number; status: BillUpdateStatus; kind?: MoneyKind; note?: string };

export const UPDATE_META_PREFIX = 'upd:';
// Kept here (same as money.ts MONEY_KINDS / schedule.ts day helpers) so this file needs nothing but types and lib/billNames.ts (which imports nothing).
const KIND_LABEL: Record<MoneyKind, string> = { bill: 'Bill', card: 'Card min', sub: 'Subscription', paylater: 'Pay later', cash: 'Cash advance', plan: 'Planned' };
const KINDS = Object.keys(KIND_LABEL) as MoneyKind[];
const fromDayKey = (key: string) => { const [y, m, d] = key.slice(0, 10).split('-').map(Number); return new Date(y, m - 1, d); };
const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const addDays = (d: Date, n: number) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const daysBetween = (a: Date, b: Date) => Math.round((startOfDay(b).getTime() - startOfDay(a).getTime()) / 86_400_000);
const isDay = (s: unknown): s is string => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);
const isStatus = (s: unknown): s is BillUpdateStatus => s === 'due' || s === 'paid' || s === 'failed';
const loose = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'x';

/** Every update: Life Hub's (money meta `upd:*`) and the routine's (inbox items with `bill`, not dismissed). */
export function collectBillUpdates(meta: MoneyMeta, inbox: InboxStore): BillUpdate[] {
  const out: BillUpdate[] = [];
  for (const [key, e] of Object.entries(meta)) {
    const u = key.startsWith(UPDATE_META_PREFIX) && !e.gone ? e.billUpdate : undefined;
    if (u && u.name && isDay(u.due) && isStatus(u.status)) out.push({ ...u, id: key, source: 'hub', at: u.at || e.at });
  }
  for (const item of Object.values(inbox) as InboxItem[]) {
    const b = item?.bill;
    if (!b || item.status === 'dismissed' || !b.name || !isDay(b.due) || !isStatus(b.status)) continue;
    out.push({
      id: `inbox:${item.id}`, name: b.name, due: b.due, status: b.status, source: 'routine', at: item.at,
      ...(typeof b.amount === 'number' && Number.isFinite(b.amount) ? { amount: b.amount } : {}),
      ...(b.kind && KINDS.includes(b.kind) ? { kind: b.kind } : {}),
      ...(b.note ? { note: b.note } : {}),
      ...(item.link ? { link: item.link } : {}),
    });
  }
  return out.sort((a, b) => a.at.localeCompare(b.at));
}

/**
 * Same bill? Exact loose name (2), or one name with more whole words than the other ("Root" / "Root Insurance") (1).
 * A word that only starts the same is another bill ("Apple" / "AppleCare", Dec 31): see lib/billNames.ts.
 */
function nameScore(update: string, names: Array<string | undefined>): number {
  const u = loose(update);
  let best = 0;
  for (const n of names) {
    const v = n ? loose(n) : '';
    if (!v || !u) continue;
    const match = billNameMatch(update, n!);
    if (match === 'same') return 2;
    if (match === 'loose' && Math.min(u.length, v.length) >= 4) best = 1;
  }
  return best;
}
const namesOf = (d: BillDue) => [d.bill.name, d.bill.origName, d.bill.nameBeforeLabel];
const kindOk = (u: BillUpdate, kind?: string) => (u.kind ? (kind || 'bill') === u.kind : kind !== 'paylater');

/** The payment an update is about: its exact key, else the same bill within 3 days (best name, then nearest). */
export function matchUpdate(u: BillUpdate, dues: BillDue[]): BillDue | undefined {
  if (u.onKey) return dues.find(d => d.key === u.onKey);
  let best: { d: BillDue; score: number; gap: number } | undefined;
  for (const d of dues) {
    if (d.skipped || !kindOk(u, d.bill.kind)) continue;
    const score = nameScore(u.name, namesOf(d));
    if (!score) continue;
    const gap = Math.abs(daysBetween(fromDayKey(d.due), fromDayKey(u.due)));
    if (gap > 3) continue;
    if (!best || score > best.score || (score === best.score && gap < best.gap)) best = { d, score, gap };
  }
  return best?.d;
}

/**
 * Logged card rows (More Cards: one row per card, re-dated each statement) that are crossed out but have an
 * update for a later due day within 45 days: the model shows that row as the next statement, open, on the
 * update's day and amount. Keys follow the row's new date, so last statement's Paid mark doesn't carry over.
 */
export function applyCycleUpdates(model: MoneyModel | null, updates: BillUpdate[]): MoneyModel | null {
  if (!model || !updates.length) return model;
  let changed = false;
  const items = model.items.map((i): MoneyItem => {
    if (!i.logged || !i.skipped || !i.date) return i;
    const next = updates
      .filter(u => u.status !== 'paid' && !u.onKey && kindOk(u, i.kind) && nameScore(u.name, [i.name]) && u.due > i.date!)
      .filter(u => daysBetween(fromDayKey(i.date!), fromDayKey(u.due)) <= 45)
      .sort((a, b) => b.due.localeCompare(a.due) || b.at.localeCompare(a.at))[0];
    if (!next) return i;
    changed = true;
    const [, m, d] = next.due.split('-').map(Number);
    return { ...i, id: `money:${i.kind}:${slug(i.name)}:${next.due}`, date: next.due, dateText: `${m}/${d}`, skipped: false, amount: next.amount ?? i.amount };
  });
  return changed ? { ...model, items } : model;
}

/** Sheet rows crossed out (already "paid") that an update could reopen. */
export function crossedDues(model: MoneyModel | null, today = new Date(), back = 45, ahead = 120): BillDue[] {
  if (!model) return [];
  const t = startOfDay(today);
  const from = addDays(t, -back);
  const to = addDays(t, ahead);
  return model.items
    .filter(i => i.date && i.skipped && !i.status && fromDayKey(i.date) >= from && fromDayKey(i.date) <= to)
    .map(i => ({
      bill: { id: i.id, name: i.name, amount: i.amount, kind: i.kind, notes: [KIND_LABEL[i.kind], i.provider, i.installment].filter(Boolean).join(' · ') },
      due: i.date!, days: daysBetween(t, fromDayKey(i.date!)), key: i.id,
    }));
}

export type ResolvedUpdates = {
  /** Paid marks after the updates (key → when paid) */
  paidAt: Record<string, string>;
  /** Payments the updates added or reopened, with their state applied */
  added: BillDue[];
  /** key → the update that set its state (shown in the pop-out) */
  byKey: Record<string, BillUpdate>;
  /** key → amount from an update */
  amounts: Record<string, number>;
};

/**
 * Apply updates (oldest first) to the payments Money knows (`known`, paid ones included) and the Paid marks.
 * `crossed` are sheet rows already crossed out, which a "didn't go through" / "still due" update can reopen.
 */
export function resolveBillUpdates(known: BillDue[], crossed: BillDue[], updates: BillUpdate[], paidAt: Record<string, string>, today = new Date()): ResolvedUpdates {
  const paid = { ...paidAt };
  const byKey: Record<string, BillUpdate> = {};
  const amounts: Record<string, number> = {};
  const added = new Map<string, BillDue>();
  const t = startOfDay(today);
  const knownKeys = new Set(known.map(d => d.key));
  for (const u of updates) {
    const pool = [...known.filter(d => !added.has(d.key)), ...added.values()];
    let target = matchUpdate(u, pool);
    if (!target && u.status !== 'paid') {
      const c = matchUpdate(u, crossed.filter(d => !knownKeys.has(d.key)));
      // A crossed-out row reopened: it's in no list yet, so it rides in `added` under its own key.
      if (c) {
        target = { ...c, bill: { ...c.bill } };
        added.set(target.key, target);
      }
    }
    if (!target) {
      const like = [...known, ...crossed]
        .filter(d => kindOk(u, d.bill.kind) && nameScore(u.name, namesOf(d)))
        .sort((a, b) => nameScore(u.name, namesOf(b)) - nameScore(u.name, namesOf(a)) || b.due.localeCompare(a.due))[0];
      // Take the known bill's name only when the update names it less fully ("Root" → "Root Insurance"). A fuller
      // name is a bill of its own ("Apple Card" next to "Apple"), so it keeps its own name, amount and kind.
      const likeName = like ? like.bill.origName ?? like.bill.name : '';
      const same = like && (nameScore(u.name, namesOf(like)) === 2 || loose(u.name).length < loose(likeName).length) ? like : undefined;
      const kind = (u.kind || same?.bill.kind || 'bill') as MoneyKind;
      const name = same ? likeName : u.name;
      const key = `money:upd:${kind}:${slug(name)}:${u.due}`;
      target = {
        bill: { id: key, name, amount: u.amount ?? same?.bill.amount, kind, notes: [KIND_LABEL[kind] || 'Bill', 'From an update'].join(' · ') },
        due: u.due, days: daysBetween(t, fromDayKey(u.due)), key,
      };
      added.set(key, target);
    }
    byKey[target.key] = u;
    if (u.amount !== undefined) {
      amounts[target.key] = u.amount;
      if (added.has(target.key)) added.set(target.key, { ...added.get(target.key)!, bill: { ...added.get(target.key)!.bill, amount: u.amount } });
    }
    if (u.status === 'paid') {
      if (!paid[target.key]) paid[target.key] = u.at;
    } else if (paid[target.key] && paid[target.key] < u.at) {
      // Didn't go through / still due, written after the Paid mark: open again.
      delete paid[target.key];
    }
  }
  return { paidAt: paid, added: [...added.values()], byKey, amounts };
}

/** Life Hub's own update on one payment (its pop-out). */
export function billUpdateEntry(d: BillDue, status: BillUpdateStatus, extra: { due?: string; amount?: number; note?: string } = {}): { key: string; patch: Partial<MetaEntry> } {
  const due = extra.due || d.due;
  const sameOne = !extra.due || extra.due === d.due;
  const name = d.bill.origName ?? d.bill.name;
  const at = new Date().toISOString();
  const key = `${UPDATE_META_PREFIX}${sameOne ? d.key : `${d.bill.kind || 'bill'}:${slug(name)}:${due}`}`;
  return {
    key,
    patch: {
      billUpdate: {
        id: key, name, due, status, source: 'hub', at,
        kind: (d.bill.kind || 'bill') as MoneyKind,
        ...(sameOne ? { onKey: d.key } : {}),
        ...(extra.amount !== undefined && Number.isFinite(extra.amount) ? { amount: extra.amount } : {}),
        ...(extra.note ? { note: extra.note } : {}),
      },
    },
  };
}

// ── Prefill for "Put on Money" from an update's words (Daily Updates log) ────────────────────────────────
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
/** Best guess at the day, amount and state an update's words give; Randy checks them before saving. */
export function guessFromText(text: string, today = new Date()): { due?: string; amount?: number; status: BillUpdateStatus } {
  const t = text.toLowerCase();
  const status: BillUpdateStatus = /didn.?t go through|declined|failed|unable to process|issue with your payment|returned|not processed/.test(t)
    ? 'failed'
    : /\b(paid|payment (received|posted|completed)|was successful|smart pay is complete)\b/.test(t) ? 'paid' : 'due';
  const amt = /\$\s?([\d,]+(?:\.\d{1,2})?)/.exec(text);
  const amount = amt ? Number(amt[1].replace(/,/g, '')) : undefined;
  let m = 0, d = 0, y = 0;
  const num = /\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/.exec(text);
  const word = /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+(\d{1,2})(?:,?\s+(\d{4}))?/i.exec(text);
  if (word) { m = MONTHS.indexOf(word[1].toLowerCase()) + 1; d = Number(word[2]); y = word[3] ? Number(word[3]) : 0; }
  else if (num) { m = Number(num[1]); d = Number(num[2]); y = num[3] ? Number(num[3].length === 2 ? `20${num[3]}` : num[3]) : 0; }
  let due: string | undefined;
  if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
    if (!y) {
      // No year: the nearest one (a December day read in January is last month, not next December).
      y = today.getFullYear();
      const gap = (yy: number) => Math.abs(new Date(yy, m - 1, d).getTime() - today.getTime());
      if (gap(y - 1) < gap(y)) y -= 1; else if (gap(y + 1) < gap(y)) y += 1;
    }
    due = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  }
  return { ...(due ? { due } : {}), ...(amount !== undefined && Number.isFinite(amount) ? { amount } : {}), status };
}

/** "Put on Money" from a Daily Updates row: Life Hub's own update, keyed to that row so it's made once. */
export function inboxUpdateEntry(inboxId: string, v: { name: string; due: string; amount?: number; status: BillUpdateStatus; link?: string }): { key: string; patch: Partial<MetaEntry> } {
  const key = `${UPDATE_META_PREFIX}inbox-${inboxId}`;
  return {
    key,
    patch: {
      billUpdate: {
        id: key, name: v.name.trim(), due: v.due, status: v.status, source: 'hub', at: new Date().toISOString(),
        ...(v.amount !== undefined && Number.isFinite(v.amount) ? { amount: v.amount } : {}),
        ...(v.link ? { link: v.link } : {}),
      },
    },
  };
}
