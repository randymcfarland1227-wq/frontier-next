/**
 * Money quick add (Randy, Dec 23): one place, under Doing Now › Finances, that files a money item where the
 * Money page would have put it. The forms live in app/components/MoneyQuickAdd.tsx; this file holds the parts
 * that decide where things land, so they can be tested without a page.
 *
 *  - Bills, subscriptions, loans  → Life Hub subscriptions store (lib/lifeSubs), same as Money's "+ Add bill / subscription".
 *  - Cash advances                → finance findings (lib/cashAdvances logCashAdvance), same as Money › Cash advances.
 *  - Split a bill into payments   → this payment's own change (lib/billEdits) + the other payments as a finding
 *                                   `split:<due key>` (lib/finFindings), so each one shows in To Pay. The sheet isn't written.
 *  - Restock / To buy / Wants     → the Radall sheet, with the same edits Money › Shopping sends.
 */
import { setBillEdit, loadBillEdits } from './billEdits';
import { findingOf, loadFindings, removeFinding, setFinding, type FindingPayment } from './finFindings';
import type { CellEdit, Table } from './money';
import type { SaveOpts } from './sheetQueue';
import { fromDayKey, dayKey, type BillDue } from './schedule';

export const QUICK_ADD_EVENT = 'lifehub:money-quick-add';

export type QuickKind = 'bill' | 'split' | 'sub' | 'cash' | 'paylater' | 'out' | 'want' | 'buy' | 'need' | 'income' | 'task';

/** What a quick add can start with: a type, a name and a note (e.g. from a "Needs you" finding). */
export type QuickPrefill = { kind?: QuickKind; title?: string; note?: string; inboxId?: string; /** Split: the payment to split */ due?: BillDue };

export function openMoneyQuickAdd(prefill: QuickPrefill = {}) {
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent<QuickPrefill>(QUICK_ADD_EVENT, { detail: prefill }));
}

/** A best guess at the type from a finding's words, so its tile can be marked "suggested". */
export function guessKind(text: string): QuickKind | undefined {
  const t = text.toLowerCase();
  if (/\b(klarna|affirm|afterpay|zip pay|sezzle)\b/.test(t)) return 'paylater';
  if (/\badvance\b|\b(dave|cleo|earnin|moneylion|brigit|tilt)\b/.test(t)) return 'cash';
  if (/\b(subscription|free trial|trial ends|renews|membership)\b/.test(t)) return 'sub';
  if (/\b(payment plan|payment arrangement|split)\b/.test(t)) return 'split';
  if (/\b(bill|invoice|statement|due)\b/.test(t)) return 'bill';
  if (/\b(deposit|refund|payout|paid you|income)\b/.test(t)) return 'income';
  return undefined;
}

// ── Splitting one payment into a plan ───────────────────────────────────────────────────────────

export type SplitPart = { amount: number; due: string };
export const SPLIT_PREFIX = 'split:';
export const splitKey = (dueKey: string) => `${SPLIT_PREFIX}${dueKey}`;

const round = (n: number) => Math.round(n * 100) / 100;

function stepDay(first: string, i: number, every: 'week2' | 'month'): string {
  const d = fromDayKey(first);
  if (every === 'week2') return dayKey(new Date(d.getFullYear(), d.getMonth(), d.getDate() + 14 * i));
  const at = new Date(d.getFullYear(), d.getMonth() + i, 1);
  at.setDate(Math.min(d.getDate(), new Date(at.getFullYear(), at.getMonth() + 1, 0).getDate()));
  return dayKey(at);
}

/** Even parts (the last one takes the leftover cents), every 2 weeks or every month from `first`. */
export function splitPlan(total: number, count: number, first: string, every: 'week2' | 'month'): SplitPart[] {
  const n = Math.max(2, Math.min(12, Math.round(count)));
  const each = Math.floor((total / n) * 100) / 100;
  return Array.from({ length: n }, (_, i) => ({ amount: i === n - 1 ? round(total - each * (n - 1)) : each, due: stepDay(first, i, every) }));
}

/**
 * Split one payment (Verizon on a 2-payment plan): this payment becomes part 1 (its amount, and its day if
 * that changed), and parts 2… are added as their own payments under the same name. Paid marks keep working:
 * part 1 keeps the bill's key; the others get their own keys. Nothing is written to the sheet.
 */
export function splitBill(due: BillDue, parts: SplitPart[]) {
  if (parts.length < 2 || parts.some(p => !(p.amount > 0) || !/^\d{4}-\d{2}-\d{2}$/.test(p.due))) throw new Error('Each payment needs an amount and a day.');
  const original = due.orig || due.due;
  const n = parts.length;
  const prev = loadBillEdits()[due.key];
  const oldNote = prev?.note && !/^Payment plan · 1 of \d+/.test(prev.note) ? prev.note : '';
  setBillEdit(due.key, {
    moveTo: parts[0].due !== original ? parts[0].due : undefined,
    amount: round(parts[0].amount),
    note: [`Payment plan · 1 of ${n}`, oldNote].filter(Boolean).join(' · '),
  });
  const stamp = Date.now().toString(36);
  const payments: FindingPayment[] = parts.slice(1).map((p, i) => ({ id: `split-${stamp}-${i + 2}`, amount: round(p.amount), due: p.due, note: `Payment plan · ${i + 2} of ${n}` }));
  setFinding(splitKey(due.key), {
    label: due.bill.name,
    note: `Split from the ${original} payment${due.bill.amount !== undefined ? ` of $${due.bill.amount.toFixed(2)}` : ''} on Life Hub`,
    payments,
  });
}

/** The extra payments of a split, if this payment was split. */
export const splitOf = (dueKey: string) => findingOf(loadFindings(), splitKey(dueKey));

/** Put it back: this payment returns to its usual amount and day, and the added payments go away. */
export function unsplitBill(dueKey: string) {
  removeFinding(splitKey(dueKey));
  setBillEdit(dueKey, null);
}

// ── Sheet edits (the same ones Money › Shopping sends) ─────────────────────────────────────────

export const RESTOCK_TITLE = 'Needed Re-Occurring/Restock';
export const NEED_OUT = 'Yes';
export const NEED_LOW = 'Y Low';

/** Mark a restock row Needed (out of it) or Y Low (running low): its first cell. */
export function restockNeedEdit(row: { tab: string; r: number; c: number; text: string }, value: string): CellEdit {
  return { tab: row.tab, r: row.r, c: row.c, expect: row.text, value };
}

/** A new restock row: [Needed, item, use, routine, price, store, category]. */
export function restockAdd(table: Table, v: { item: string; need: string; price?: string; category?: string }): { edit: CellEdit; opts: SaveOpts } {
  const vals = [v.need, v.item.trim(), '', '', v.price || '', '', (v.category || '').trim()];
  const real = table.rows.filter(r => !r[0]?.pending);
  return {
    edit: { tab: table.tab, addRows: true, title: RESTOCK_TITLE, width: 7, moveWidth: 8, rows: [vals] },
    opts: { shift: { tab: table.tab, row: (real.length ? real[real.length - 1][0].r : -1) + 1 }, pending: { list: 'restock', vals }, what: 'the item', item: vals[1], wait: true },
  };
}

/** A new To buy (Needed Purchases) or Wants row: [date m/d, item, note, why, cost, '', priority]. */
export function wishAdd(table: Table, kind: 'buy' | 'want', v: { item: string; note?: string; cost?: string }, today = new Date()): { edit: CellEdit; opts: SaveOpts } {
  const md = `${String(today.getMonth() + 1).padStart(2, '0')}/${String(today.getDate()).padStart(2, '0')}`;
  const vals = [md, v.item.trim(), v.note || '', '', v.cost || '', '', ''];
  const real = table.rows.filter(r => !r[0]?.pending);
  return {
    edit: { tab: table.tab, addRows: true, title: kind === 'buy' ? 'Needed Purchases' : 'Wants', under: 'Date', width: 7, wholeRows: true, rows: [vals] },
    opts: { shift: { tab: table.tab, row: (real.length ? real[real.length - 1][0].r : -1) + 1 }, pending: { list: kind === 'buy' ? 'needed' : 'wants', vals }, what: 'the item', item: vals[1], wait: true },
  };
}

/** Restock rows by category (the sheet's category column, else its side label), each A → Z. */
export function restockByCategory(table: Table | null): Array<{ name: string; rows: Table['rows'] }> {
  const out = new Map<string, Table['rows']>();
  (table?.rows || []).forEach((r, i) => {
    if (!r[1]?.text.trim() || r[0]?.pending) return;
    const cat = (r[6]?.text || table?.groups?.[i] || '').trim() || 'Everything else';
    out.set(cat, [...(out.get(cat) || []), r]);
  });
  return [...out.entries()]
    .map(([name, rows]) => ({ name, rows: rows.sort((a, b) => a[1].text.localeCompare(b[1].text)) }))
    .sort((a, b) => (a.name === 'Everything else' ? 1 : b.name === 'Everything else' ? -1 : a.name.localeCompare(b.name)));
}

/** Cents from what was typed ("$12.50" → 12.5); undefined when it isn't a positive amount. */
export function amountIn(v: string): number | undefined {
  const n = Number(v.replace(/[$,\s]/g, ''));
  return v.trim() && Number.isFinite(n) && n > 0 ? round(n) : undefined;
}
