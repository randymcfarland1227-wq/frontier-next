/**
 * Worksheet › Sheet: drop every overdue bill in as a list (Randy, Dec 31): item | amount | the date it was due,
 * oldest first, with a total under it. The item is a link to that bill (`@[label](money:bill:<due key>)`), so a
 * double-click opens its pop-out. Same bills as Home's Overdue list; ones set aside in Do today are still in here.
 * Never writes over a filled cell: when the spot is taken, the list goes in the first free rows below it.
 */
import type { BillDue } from './schedule';
import { COL_W, MAX_COLS, MAX_ROWS, cellId, mergeBoxes, type SheetData } from './sheetFormula';

/** What the sheet needs to know about bills. `overdue` is undefined until the bills have loaded. */
export type SheetBills = { overdue: BillDue[] | undefined; paid: ReadonlySet<string> };

const BILL_LINK = 'money:bill:';
const ONLY_BILL_RE = /^\s*@\[[^\]\n]{1,120}\]\((money:bill:[^)\s]{1,229})\)\s*$/;

/** A cell holding just one bill link → that link's key (a click selects it, a double-click opens it). */
export const billLinkKey = (raw: string): string | null => ONLY_BILL_RE.exec(raw)?.[1] ?? null;

/** Is this link a bill that's been marked paid (and not reopened since)? */
export const isPaidLink = (key: string, bills?: SheetBills) => {
  if (!bills || !key.startsWith(BILL_LINK)) return false;
  const due = key.slice(BILL_LINK.length);
  return bills.paid.has(due) && !bills.overdue?.some((d) => d.key === due);
};

/** "@overdue" typed on its own in a cell. */
export const isOverdueCommand = (v: string) => /^\s*[@＠]overdue\s*$/i.test(v);

const wasDue = (d: BillDue) => d.orig || d.due;
/** 2026-11-26 → 11/26/26 */
const shortDay = (k: string) => `${Number(k.slice(5, 7))}/${Number(k.slice(8, 10))}/${k.slice(2, 4)}`;

export type OverdueRow = { label: string; key: string; amount?: number; due: string };
export function overdueRows(bills: BillDue[]): OverdueRow[] {
  return [...bills]
    .sort((a, b) => wasDue(a).localeCompare(wasDue(b)) || a.bill.name.localeCompare(b.bill.name))
    .map((d) => ({
      label: d.bill.name.replace(/[[\]\n]/g, ' ').trim().slice(0, 120) || 'Bill',
      key: BILL_LINK + d.key,
      amount: d.bill.amount || undefined,
      due: shortDay(wasDue(d)),
    }));
}

export type OverdueFill = { sheet: SheetData; at: { r: number; c: number }; end: { r: number; c: number }; moved: boolean };

/** The sheet with the list filled in from `at` (or the first free rows below it); null when it can't fit. */
export function fillOverdue(sheet: SheetData, at: { r: number; c: number }, rows: OverdueRow[]): OverdueFill | null {
  if (!rows.length || at.c + 3 > MAX_COLS) return null;
  const height = rows.length + 1; // + the total
  const { c } = at;
  const merges = mergeBoxes(sheet.merges);
  const taken = (r: number) =>
    [c, c + 1, c + 2].some((x) => (sheet.cells[cellId(r, x)] ?? '') !== '' || merges.some((m) => r >= m.r0 && r <= m.r1 && x >= m.c0 && x <= m.c1));
  let start = at.r;
  for (let r = start; r < start + height; r++) {
    if (start + height > MAX_ROWS) return null;
    if (taken(r)) start = r + 1;
  }
  if (start + height > MAX_ROWS) return null;
  const cells = { ...sheet.cells };
  rows.forEach((row, i) => {
    cells[cellId(start + i, c)] = `@[${row.label}](${row.key})`;
    if (row.amount !== undefined) cells[cellId(start + i, c + 1)] = row.amount.toFixed(2);
    cells[cellId(start + i, c + 2)] = row.due;
  });
  const last = start + rows.length;
  cells[cellId(last, c)] = 'Total';
  cells[cellId(last, c + 1)] = `=SUM(${cellId(start, c + 1)}:${cellId(last - 1, c + 1)})`;
  const next: SheetData = { ...sheet, cells, rows: Math.max(sheet.rows, last + 1), cols: Math.max(sheet.cols, c + 3) };
  // Names need more room than a plain column; a width Randy set himself stays.
  const want = Math.min(280, Math.max(...rows.map((r) => r.label.length)) * 8 + 40);
  if (sheet.widths?.[c] === undefined && want > COL_W) next.widths = { ...(sheet.widths || {}), [c]: want };
  return { sheet: next, at: { r: start, c }, end: { r: last, c: c + 2 }, moved: start !== at.r };
}
