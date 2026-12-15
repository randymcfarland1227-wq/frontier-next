import type { BillDue } from './schedule';
import type { IncomingDue } from './incoming';

/**
 * Will this week's cash cover it? (Money › Plan, 2026-12-15, step 3 of the redesign)
 * Cash on hand now, minus what's late and what's still due through Sunday, plus money you logged as
 * coming in before Sunday. Paid and skipped items don't count; an amount that's unknown is counted as
 * missing so the answer never looks better than it is.
 */
export type Cover = {
  onHand?: number;
  /** Late + due through Sunday, unpaid */
  out: number;
  /** Logged incoming, today through Sunday */
  inn: number;
  /** onHand - out + inn (undefined when on hand isn't known) */
  left?: number;
  /** Items in `out` with no amount yet */
  unknown: number;
  /** First day money comes in this week, if any */
  nextIn?: string;
};

export function coverCheck(onHand: number | undefined, late: BillDue[], week: BillDue[], incoming: IncomingDue[], paidAt: Record<string, string>, sunday: string): Cover {
  const seen = new Set<string>();
  let out = 0;
  let unknown = 0;
  for (const d of [...late, ...week]) {
    if (seen.has(d.key) || paidAt[d.key] || d.skipped) continue;
    seen.add(d.key);
    if (d.bill.amount === undefined || !Number.isFinite(d.bill.amount)) unknown++;
    else out += d.bill.amount;
  }
  const comingIn = incoming.filter(i => i.days >= 0 && i.due <= sunday && typeof i.item.amount === 'number').sort((a, b) => a.due.localeCompare(b.due));
  const inn = comingIn.reduce((t, i) => t + (i.item.amount || 0), 0);
  const left = onHand === undefined ? undefined : Math.round((onHand - out + inn) * 100) / 100;
  return { onHand, out: Math.round(out * 100) / 100, inn: Math.round(inn * 100) / 100, left, unknown, nextIn: comingIn[0]?.due };
}
