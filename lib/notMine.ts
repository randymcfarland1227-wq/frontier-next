/**
 * Bills in Randy's name that someone else pays. Life Hub leaves them out of every view: Money (Due, Plan,
 * Subscriptions, totals), Daily Brief, Center, Done Today, Needs you and the Daily Updates log.
 *
 * Randy, 2026-12-29: "the Xfinity Mobile bill is in my name but is my mom's and sister's responsibility, so I
 * don't want it in my Life Hub." The records stay in the cloud backup (the daily update routine may still write
 * them); only the view skips them, so taking a name off this list brings everything back.
 *
 * Debts and collections are NOT hidden: an old account sent to a collector (e.g. TSI / Credence for Xfinity
 * Mobile) sits on Randy's credit report, so Finance › Credit keeps it.
 */
import type { BillDue } from './schedule';
import type { InboxItem } from './routineInbox';
import type { LifeSub } from './lifeSubs';

export type NotMine = { name: string; match: RegExp; whose: string; since: string };

export const NOT_MINE: NotMine[] = [
  // Every Xfinity email Randy gets is this one mobile account (checked 2026-12-29).
  { name: 'Xfinity Mobile', match: /\bxfinity\b/i, whose: "Mom and sister's", since: '2026-12-29' },
];

/** Words that mark a debt or collection rather than the monthly bill: those stay on Life Hub. */
const DEBT_WORDS = /\b(tsi|transworld|credence|collections?|collector|charge[- ]?off|settle(ment)?|credit report)\b/i;

/** True when the text names a not-mine bill and doesn't read as a debt or collection. */
export function isNotMine(...texts: (string | undefined | null)[]): boolean {
  const t = texts.filter(Boolean).join(' · ');
  if (!t || DEBT_WORDS.test(t)) return false;
  return NOT_MINE.some(n => n.match.test(t));
}

/** A payment row (sheet, hub subscription, update, finding…). Letters and debts (money:debt:…) always stay. */
export const isNotMineDue = (d: BillDue) => !d.key.startsWith('money:debt:') && isNotMine(d.bill.name, d.bill.origName);

export const withoutNotMine = <T extends BillDue>(list: T[]): T[] => list.filter(d => !isNotMineDue(d));

export const isNotMineSub = (s: LifeSub) => isNotMine(s.name);

/** A daily-update finding or update. Debt findings (group "debts") always stay. */
export const isNotMineInbox = (i: InboxItem) => i.group !== 'debts' && isNotMine((i.id || '').replace(/-/g, ' '), i.title, i.detail, i.bill?.name);

/** A "Paid …" completion for a not-mine bill (Done Today, area credit). */
export const isNotMinePaid = (source: string, taskId: string, title?: string) =>
  source === 'radall' && (taskId.startsWith('money:') || taskId.startsWith('bill:')) && !taskId.startsWith('money:debt:') && isNotMine(title, taskId);
