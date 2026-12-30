/**
 * Repeating Self tasks (2026-11-25). Each rule makes one Self task on its day (weekly on a weekday, monthly
 * on a day of the month, or every N days from an anchor day), due that day. Only the current occurrence is made, never a backlog.
 *
 * The task id is fixed per occurrence (`self-rep-<rule>-<YYYY-MM-DD>`), so two devices making it merge into one
 * in the cloud backup, and its `updatedAt` is that day's midnight, so any real edit (done, moved) always wins
 * the merge. A device remembers what it already made, so deleting one doesn't bring it back.
 */
import { localDayKey } from './dayKey';
import { readSaved, writeSaved } from './storage';
import { loadSelfItems, saveSelfItems, SELF_ITEMS_EVENT, type SelfItem } from './adapters/self';
import { loadLanes, pinKey, saveLanes, updatePinDetails } from './priorityPins';
import { loadLedger } from './completions';
import { rollRounds } from './subRounds';

/** `start` (YYYY-MM-DD): no task for an occurrence before this day. */
/** `subs`: subtask names, made as that occurrence's subtasks (one per card, say). */
type RepeatRule = { id: string; title: string; detail: string; start: string; home?: string; subs?: string[] } & (
  | { weekday: number } // 0 = Sunday … 5 = Friday
  | { monthDay: number }
  | { everyDays: number; anchor: string } // every N days, counted from `anchor` (YYYY-MM-DD)
);

/** What each money check writes down (Randy, 2026-12-17). */
const CARD_FIELDS = 'current balance, credit limit, payment amount, due date, and status (paid, due, overdue or late fee)';
const CARD_SCHEDULE = { everyDays: 14, anchor: '2026-12-22', start: '2026-12-22' } as const;

export const SELF_REPEATS: RepeatRule[] = [
  {
    id: 'paylater-verify',
    title: 'Paylater Date/Amount Verification',
    detail: 'Every Friday, for each pay-later app (Zip, Afterpay, Klarna, Affirm…) check each plan\'s current balance, next payment amount, due date, and status (paid, due, overdue or late fee), then make Money › Pay later match.',
    weekday: 5,
    start: '2026-11-25',
  },
  {
    id: 'card-verify',
    title: 'Credit Card Update / Next Payment Amount Verification',
    detail: `Every two weeks: for each Capital One and Concora card check the ${CARD_FIELDS}, then update Money so the next bill is right. Tick each card off as you go.`,
    // Was monthly on the 22nd; every two weeks from 12-22 on (Randy, 2026-12-17).
    ...CARD_SCHEDULE,
    subs: ['Cap 1 Savor', 'Cap 1 Sec •5709', 'Cap 1 Q •1113', 'Cap 1 V •0020', 'Destiny •2335', 'Indigo', 'Milestone', 'Concora MC •3821'],
  },
  {
    id: 'card-verify-manual',
    title: 'First Premier + Atlas Manual Card Check',
    detail: `Same days as the card check, done by hand: log in to First Premier and Atlas and check the ${CARD_FIELDS}, then update Money.`,
    ...CARD_SCHEDULE,
    subs: ['First Premier', 'Atlas'],
  },
  {
    // Randy, Dec 25: his own monthly credit tracker. Checking it off opens the score log
    // (lib/completionLogs.ts → CreditScoreForm); the graph is Money › Credit.
    id: 'credit-check',
    title: 'Monthly credit report check',
    detail:
      'Once a month: get your Experian, Equifax and TransUnion scores, ideally from the same app as last time so the lines compare fairly. Checking this off opens the score log, and Money › Credit graphs every bureau over time. Then look over what moved and pick one thing to fix this month (a dispute, a goodwill letter, a balance to bring down).',
    monthDay: 1,
    start: '2027-01-01',
    subs: ['Experian score', 'Equifax score', 'TransUnion score', 'Pick one thing to fix'],
  },
];

const MADE_KEY = 'lifehub-self-repeats-made';

/** The most recent day (today or earlier) this rule falls on. */
function lastOccurrence(rule: RepeatRule, today: Date): Date {
  const d = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  if ('everyDays' in rule) {
    const [y, m, dd] = rule.anchor.split('-').map(Number);
    const days = Math.round((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - Date.UTC(y, m - 1, dd)) / 86_400_000);
    return new Date(y, m - 1, dd + Math.floor(days / rule.everyDays) * rule.everyDays);
  }
  if ('weekday' in rule) {
    d.setDate(d.getDate() - ((d.getDay() - rule.weekday + 7) % 7));
    return d;
  }
  const clamp = (y: number, m: number) => Math.min(rule.monthDay, new Date(y, m + 1, 0).getDate());
  if (d.getDate() >= clamp(d.getFullYear(), d.getMonth())) return new Date(d.getFullYear(), d.getMonth(), clamp(d.getFullYear(), d.getMonth()));
  const y = d.getMonth() === 0 ? d.getFullYear() - 1 : d.getFullYear();
  const m = (d.getMonth() + 11) % 12;
  return new Date(y, m, clamp(y, m));
}

/** The next day a repeating Self rule falls on after `day` (YYYY-MM-DD), for "next round · Jan 5". */
export function nextRepeatDay(ruleId: string, day: string): string | undefined {
  const rule = SELF_REPEATS.find(r => r.id === ruleId);
  if (!rule) return undefined;
  const [y, m, d] = day.split('-').map(Number);
  for (let i = 1; i <= 62; i++) {
    const t = new Date(y, m - 1, d + i);
    if (localDayKey(lastOccurrence(rule, t)) === localDayKey(t)) return localDayKey(t);
  }
  return undefined;
}

/** Newest occurrence made so far of a rule, among these Self items. */
export function newestRepeat(items: SelfItem[], ruleId: string): { key: string; day: string; done: boolean } | undefined {
  let best: SelfItem | undefined;
  let bestDay = '';
  const head = `self-rep-${ruleId}-`;
  for (const it of items) {
    const day = it.id.startsWith(head) ? it.id.slice(head.length) : '';
    if (/^\d{4}-\d{2}-\d{2}$/.test(day) && day > bestDay) [best, bestDay] = [it, day];
  }
  return best ? { key: pinKey('self', best.id), day: bestDay, done: best.done } : undefined;
}

/** A task's subtask linked to a finished occurrence moves on to the newest one (lib/subRounds.ts). */
function followRepeatLinks(items: SelfItem[]) {
  const open = new Set(items.filter(i => !i.done).map(i => pinKey('self', i.id)));
  const map = rollRounds(loadLanes(), {
    ledger: loadLedger(),
    isOpen: key => open.has(key),
    dueOf: () => undefined,
    stepDone: s => s.done,
    newest: rule => newestRepeat(items, rule),
  });
  if (map) saveLanes(map);
}

/** Make any repeating Self task that's due and missing. Returns true when something was added. */
export function makeDueSelfRepeats(today = new Date()): boolean {
  const made = new Set(readSaved<string[]>(MADE_KEY, []));
  const items = loadSelfItems();
  const have = new Set(items.map(i => i.id));
  const add: SelfItem[] = [];
  const withSubs: Array<{ id: string; subs: string[] }> = [];
  for (const rule of SELF_REPEATS) {
    const day = lastOccurrence(rule, today);
    const key = localDayKey(day);
    if (key < rule.start) continue;
    const id = `self-rep-${rule.id}-${key}`;
    if (made.has(id)) continue;
    made.add(id);
    if (have.has(id)) continue;
    const at = day.toISOString();
    add.push({ id, title: rule.title, detail: rule.detail, done: false, starred: false, createdAt: at, updatedAt: at, due: key, ...(rule.home ? { home: rule.home } : {}) });
    if (rule.subs?.length) withSubs.push({ id, subs: rule.subs });
  }
  writeSaved(MADE_KEY, [...made].slice(-60));
  if (!add.length) return false;
  saveSelfItems([...add, ...items]);
  followRepeatLinks([...add, ...items]);
  // Subtasks live with the task's Action List details (ids fixed per occurrence, so devices agree).
  for (const { id, subs } of withSubs) {
    updatePinDetails(pinKey('self', id), { subs: subs.map((text, i) => ({ id: `${id}-s${i}`, text, done: false })) });
  }
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(SELF_ITEMS_EVENT));
  return true;
}
