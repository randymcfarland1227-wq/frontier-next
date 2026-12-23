import type { BillDue } from './schedule';

/**
 * The short label that starts every row in Money › Due (2026-12-15 redesign, round 2):
 * it says what kind of payment the row is, so a bill never looks like a card payment or a ticket.
 */
export type PayTag = { label: string; tone: 'bill' | 'card' | 'loan' | 'paylater' | 'cash' | 'sub' | 'owed' | 'plan' };

export function payTag(d: BillDue): PayTag {
  if (d.key.startsWith('money:debt:')) return { label: 'Owed', tone: 'owed' };
  switch (d.bill.kind) {
    case 'card':
      return { label: 'Card', tone: 'card' };
    case 'paylater':
      return { label: 'Pay later', tone: 'paylater' };
    case 'cash':
      return { label: 'Cash advance', tone: 'cash' };
    case 'sub':
      return { label: 'Subscription', tone: 'sub' };
    case 'plan':
      return { label: 'Planned', tone: 'plan' };
    default:
      return /\bloan\b/i.test(d.bill.nameBeforeLabel ?? d.bill.name) ? { label: 'Loan', tone: 'loan' } : { label: 'Bill', tone: 'bill' };
  }
}
