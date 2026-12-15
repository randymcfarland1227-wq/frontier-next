import type { BillDue } from './schedule';
import type { FindingStore } from './finFindings';

/**
 * "Pay by these dates to skip a fee" rows (Money, 2026-12-15): every last day to pay before a late fee, a suspension or a
 * higher amount, as its own row. Before this a Pay by date only showed as a small chip on a bill, and a
 * past-due bill held to its Pay by date (lib/billEdits.ts holdForPayBy, Randy's Nov 30 rule) left
 * Overdue without landing anywhere loud, so the date could be missed.
 *
 * Two kinds:
 *  - grace: a bill with a Pay by date still ahead (from the sheet's Item Flags, a Life Hub edit or a Gmail
 *    notice). `wasDue` is set when the bill is already past its own due day and is being held.
 *  - step: a hand-typed item whose amount steps up on set dates (a county tax ticket that adds interest
 *    each month). The row shows today's amount, its last day, and what it becomes after.
 */
export type FeeStep = { by: string; amount: number };
export type FeeDeadline = {
  d: BillDue;
  /** Last day to pay at this amount / without the fee — YYYY-MM-DD */
  by: string;
  /** Whole days from today to `by` (0 = today) */
  daysLeft: number;
  kind: 'grace' | 'step';
  /** The bill's own due day when it has already passed and the Pay by date is holding it */
  wasDue?: string;
  /** step: every step, oldest first */
  steps?: FeeStep[];
  /** step: what it becomes after `by` */
  next?: FeeStep;
};

/** How far ahead an upcoming Pay by date shows (a held, already past-due bill always shows). */
export const FEE_WINDOW_DAYS = 31;
/** At or under this many days left the row turns loud. */
export const FEE_HOT_DAYS = 7;

const DAY = 86_400_000;
const dayNum = (key: string) => Date.UTC(+key.slice(0, 4), +key.slice(5, 7) - 1, +key.slice(8, 10)) / DAY;
const daysFrom = (today: string, key: string) => Math.round(dayNum(key) - dayNum(today));

/** The findings key (own:...) behind a letter / hand-typed item's due key (lib/debtFile.ts debtDueKey). */
export function findingKeyOfDue(key: string): string | undefined {
  return key.match(/^money:debt:(own:.+):\d{4}-\d{2}-\d{2}$/)?.[1];
}

export function feeDeadlines(dues: BillDue[], paidAt: Record<string, string>, findings: FindingStore, today: string): FeeDeadline[] {
  const out: FeeDeadline[] = [];
  const seen = new Set<string>();
  for (const d of dues) {
    if (paidAt[d.key] || d.skipped || seen.has(d.key)) continue;
    const fk = findingKeyOfDue(d.key);
    const f = fk ? findings[fk] : undefined;
    const steps = f && !f.gone && !f.paid && f.schedule && f.schedule.length > 1 ? [...f.schedule].sort((a, b) => a.by.localeCompare(b.by)) : undefined;
    if (steps) {
      const i = steps.findIndex(s => s.by >= today);
      if (i < 0) continue; // every step has passed: it's plain overdue now
      const now = steps[i];
      const daysLeft = daysFrom(today, now.by);
      if (daysLeft > FEE_WINDOW_DAYS) continue;
      out.push({ d, by: now.by, daysLeft, kind: 'step', steps, next: steps[i + 1] });
      seen.add(d.key);
      continue;
    }
    const by = d.bill.payBy;
    if (!by || !/^\d{4}-\d{2}-\d{2}$/.test(by) || by < today) continue;
    const own = d.orig || d.due;
    const wasDue = own < today ? own : undefined;
    const daysLeft = daysFrom(today, by);
    if (!wasDue && daysLeft > FEE_WINDOW_DAYS) continue;
    out.push({ d, by, daysLeft, kind: 'grace', ...(wasDue ? { wasDue } : {}) });
    seen.add(d.key);
  }
  return out.sort((a, b) => a.by.localeCompare(b.by) || (b.d.bill.amount || 0) - (a.d.bill.amount || 0));
}
