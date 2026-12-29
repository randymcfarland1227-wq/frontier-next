/**
 * "Deciding" (Randy, 2026-12-16): a mark on a subscription he isn't sure he'll keep. Five days before
 * it renews, Life Hub reminds him to decide (a pop-up on Home once a day, and a card at the top of
 * Subscriptions). Two answers:
 *   Keep it   → the mark comes off; the subscription carries on as it was.
 *   Cancel it → it stops counting from that renewal on and moves to Archived (Bring back undoes it).
 * Life Hub only keeps track. It never contacts the company and cancels nothing for real.
 *
 * Saved in money meta as `decide:<name>` (cloud-synced, newest change wins), so it works the same for
 * the sheet's subscriptions and ones added on Life Hub, on every device.
 */

import { addDays, dayKey, fromDayKey, startOfDay, type BillDue } from './schedule';
import { metaName, setMeta, type MetaEntry, type MoneyMeta } from './moneyMeta';
import { billRuleKey, setBillEnd } from './billEdits';
import { loadLifeSubs, updateLifeSub, type SubStatus } from './lifeSubs';
import { isNotMine } from './notMine';
import { readSaved, writeSaved } from './storage';

/** Days before a renewal that the reminder starts. */
export const REMIND_DAYS = 5;

export type DecideState = 'open' | 'kept' | 'cancelled';

/** Same loose name the Subscriptions list matches on ("Netflix sub" = "Netflix"). */
export const subNormKey = (n: string) => metaName(n.replace(/\(.*?\)/g, '').replace(/\s*sub(scription)?$/i, ''));
export const decideKey = (name: string) => `decide:${subNormKey(name)}`;

export type Decision = { key: string; entry: MetaEntry };

/** Every subscription with a Deciding mark or an answer, by its key. */
export function decisions(meta: MoneyMeta): Decision[] {
  return Object.entries(meta)
    .filter(([k, e]) => k.startsWith('decide:') && !e.gone && e.decide && !isNotMine(e.name, k.slice(7)))
    .map(([key, entry]) => ({ key, entry }));
}

export function decisionOf(meta: MoneyMeta, name: string): MetaEntry | undefined {
  const e = meta[decideKey(name)];
  return e && !e.gone && e.decide ? e : undefined;
}

const namesOf = (d: BillDue) => [d.bill.origName, d.bill.nameBeforeLabel, d.bill.name].filter((n): n is string => Boolean(n));

/** The next charge still to come (today counts) for this subscription. */
export function nextRenewal(name: string, dues: BillDue[], today = new Date()): BillDue | undefined {
  const k = subNormKey(name);
  const t = dayKey(startOfDay(today));
  return dues
    .filter(d => d.bill.kind === 'sub' && !d.skipped && d.due >= t && namesOf(d).some(n => subNormKey(n) === k))
    .sort((a, b) => a.due.localeCompare(b.due))[0];
}

/** The day the reminder starts for a renewal. */
export const remindOn = (renewal: string) => dayKey(addDays(fromDayKey(renewal), -REMIND_DAYS));

export type DueDecision = { key: string; name: string; entry: MetaEntry; renewal: BillDue; days: number };

/** Marked subscriptions that renew within the next five days: the ones to decide on now. */
export function decisionsDue(meta: MoneyMeta, dues: BillDue[], today = new Date()): DueDecision[] {
  const t = startOfDay(today);
  const out: DueDecision[] = [];
  for (const { key, entry } of decisions(meta)) {
    if (entry.decide !== 'open') continue;
    const renewal = nextRenewal(entry.name || key.slice(7), dues, today);
    if (!renewal) continue;
    const days = Math.round((fromDayKey(renewal.due).getTime() - t.getTime()) / 86_400_000);
    if (days >= 0 && days <= REMIND_DAYS) out.push({ key, name: entry.name || renewal.bill.name, entry, renewal, days });
  }
  return out.sort((a, b) => a.days - b.days || a.name.localeCompare(b.name));
}

const today_ = () => dayKey(new Date());

/** Put the Deciding mark on. `hubId` when the subscription was added on Life Hub (not in the sheet). */
export function markDeciding(name: string, hubId?: string) {
  setMeta(decideKey(name), { decide: 'open', name: name.trim(), hubId, markedOn: today_(), decidedOn: undefined, stopFrom: undefined, was: undefined, gone: undefined });
}

/** Keep it (or take the mark off): nothing else changes. */
export function keepSub(name: string) {
  setMeta(decideKey(name), { decide: 'kept', decidedOn: today_() });
}

/** Put the mark back on after a Keep (Undo). */
export function reopenSub(name: string) {
  setMeta(decideKey(name), { decide: 'open', decidedOn: undefined });
}

/**
 * Cancel it on Life Hub: from the renewal's month on it stops showing as a charge, and it moves to
 * Archived. A Life Hub subscription is set to Cancelled; a sheet one is ended from that month (the
 * sheet itself isn't changed).
 */
export function cancelSub(name: string, renewal?: BillDue, entry?: MetaEntry) {
  const stopFrom = (renewal?.due || today_()).slice(0, 7);
  const hub = loadLifeSubs().find(s => !s.removed && (s.id === entry?.hubId || (!entry?.hubId && (!s.kind || s.kind === 'sub') && subNormKey(s.name) === subNormKey(name))));
  let was: SubStatus | undefined;
  if (hub) {
    was = hub.status;
    updateLifeSub(hub.id, { status: 'cancelled' });
  } else {
    setBillEnd(billRuleKey({ name: name.trim(), kind: 'sub' }), stopFrom, name.trim());
  }
  setMeta(decideKey(name), { decide: 'cancelled', name: entry?.name || name.trim(), hubId: hub?.id, decidedOn: today_(), stopFrom, was });
}

/** Undo a cancel: it counts again and keeps its Deciding mark. */
export function bringBack(name: string, entry: MetaEntry) {
  if (entry.hubId) updateLifeSub(entry.hubId, { status: entry.was && entry.was !== 'cancelled' ? entry.was : 'active' });
  else setBillEnd(billRuleKey({ name: name.trim(), kind: 'sub' }), null);
  setMeta(decideKey(name), { decide: 'open', decidedOn: undefined, stopFrom: undefined, was: undefined });
}

/** The Home pop-up shows once a day while a decision is due (this device). */
const POPPED_KEY = 'lifehub-deciding-popped';
export const loadDecidePopped = () => readSaved<string>(POPPED_KEY, '');
export const saveDecidePopped = (day: string) => writeSaved(POPPED_KEY, day);

/** A calendar file for the phone: an alert at 9 AM five days before the renewal. */
export function decideIcs(name: string, renewal: BillDue, now = new Date()): string | null {
  const on = remindOn(renewal.due);
  if (on <= dayKey(now)) return null;
  const ymd = on.replace(/-/g, '');
  const stamp = now.toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
  const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/[,;]/g, m => `\\${m}`).replace(/\n/g, '\\n');
  const renews = fromDayKey(renewal.due).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
  const amount = renewal.bill.amount ? ` for $${renewal.bill.amount.toFixed(2)}` : '';
  return [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Life Hub//Deciding//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:decide-${subNormKey(name)}-${renewal.due}@lifehub`,
    `DTSTAMP:${stamp}`,
    `DTSTART:${ymd}T090000`,
    `DTEND:${ymd}T091500`,
    `SUMMARY:${esc(`Keep or cancel ${name}?`)}`,
    `DESCRIPTION:${esc(`${name} renews ${renews}${amount}. Decide on Life Hub › Money › Subscriptions.`)}`,
    'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${esc(`Keep or cancel ${name}?`)}`, 'TRIGGER:PT0M', 'END:VALARM',
    'END:VEVENT', 'END:VCALENDAR', '',
  ].join('\r\n');
}
