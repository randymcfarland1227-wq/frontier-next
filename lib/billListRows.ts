/**
 * Rows for a bill list pop-out (Do today's Overdue / Due today lines, Pay laters and the other bill groups,
 * focus-card pay later lists; app/components/PayLaterGroup.tsx).
 *
 * The pop-out holds the bill keys it was opened with. A bill marked paid leaves Money's open dues (or gets a
 * paid date), so it leaves the list right away instead of staying as a struck-out "Paid" row (Randy 12-31:
 * "instead of it removing itself and hiding itself from the list, a random bullet just appears as a slashed out
 * paid"). The payment itself is kept where it always is (ledger, sheet cross-off, Money's Paid this month);
 * this only decides what the list shows. Only the count of paid ones is kept for the "N of M paid" line.
 */

import type { BillDue } from './schedule';

export type BillListRow = { k: string; due: BillDue };

export function billListRows(
  keys: string[],
  bills: BillDue[],
  paidAt: Record<string, string>,
  isAside: (billKey: string) => boolean = () => false,
): { rows: BillListRow[]; aside: BillListRow[]; paid: number } {
  const byKey = new Map(bills.map((b) => [b.key, b]));
  const rows: BillListRow[] = [];
  const aside: BillListRow[] = [];
  let paid = 0;
  for (const k of new Set(keys)) {
    const due = byKey.get(k);
    if (!due || paidAt[k]) { paid++; continue; }
    (isAside(k) ? aside : rows).push({ k, due });
  }
  // Oldest first, so the furthest-overdue one leads (Randy 12-10).
  const byDate = (a: BillListRow, b: BillListRow) => a.due.due.localeCompare(b.due.due);
  return { rows: rows.sort(byDate), aside: aside.sort(byDate), paid };
}
