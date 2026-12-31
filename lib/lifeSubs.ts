/**
 * Subscriptions added on Life Hub (new ones that aren't in the Radall sheet yet). Cloud-synced as
 * `subs` (union by id, newest edit wins — never deleted, only marked `removed`). Each active one
 * charges on its day every month (or once a year), and those charges show with the sheet's money:
 * on the calendar, in This week / This month, and in Subscriptions.
 */

import { useEffect, useState } from 'react';
import { readSaved, writeSaved, STORAGE_KEYS } from './storage';
import { addDays, dayKey, daysBetween, fromDayKey, startOfDay, type BillDue } from './schedule';
import { isNotMineSub } from './notMine';
import { amountsClose, billNameMatch } from './billNames';

export type SubStatus = 'active' | 'trial' | 'paused' | 'cancelled';

export type LifeSub = {
  id: string;
  name: string;
  amount?: number;
  /** Day of the month it charges (1–31) */
  day: number;
  cycle: 'monthly' | 'yearly';
  /** For yearly ones: the month it charges (0–11) */
  month?: number;
  status: SubStatus;
  /** What it is: a subscription (default), a recurring bill, or a loan payment added on Life Hub */
  kind?: 'sub' | 'bill' | 'loan';
  /** First charge day (YYYY-MM-DD); nothing is due before it */
  start?: string;
  /** Non-routine: only this many payments from `start` (1 = one-time bill), then it stops on its own */
  times?: number;
  note?: string;
  removed?: boolean;
  createdAt: string;
  updatedAt: string;
};

export const LIFE_SUBS_EVENT = 'lifehub:subs';

/** Added from Randy's emails (2026-10-22). Fixed ids, so an edit on any device replaces the built-in copy. */
const SEEDED_SUBS: LifeSub[] = [
  {
    id: 'sub-seed-google-one',
    name: 'Google One (200 GB)',
    amount: 2.99,
    day: 27,
    cycle: 'monthly',
    status: 'active',
    start: '2026-11-27',
    note: 'Storage · Google Play · intro price ends Oct 27, then $2.99/mo + tax',
    createdAt: '2026-10-22T12:00:00.000Z',
    updatedAt: '2026-10-29T12:00:00.000Z',
  },
  {
    id: 'sub-seed-google-workspace',
    name: 'Google Workspace (peculiarcandle.com)',
    day: 1,
    cycle: 'monthly',
    status: 'active',
    start: '2026-11-01',
    note: 'Peculiar Candle · info@peculiarcandle.com · paid from Nov 1 · price not in the email (Admin Console → Billing)',
    createdAt: '2026-10-22T12:00:00.000Z',
    updatedAt: '2026-10-22T12:00:00.000Z',
  },
  {
    id: 'sub-seed-canva-business',
    name: 'Canva Business',
    amount: 250,
    day: 3,
    cycle: 'yearly',
    month: 10,
    status: 'trial',
    start: '2026-11-03',
    note: 'Free 14-day trial · cancel before Nov 3 or $250/yr + tax charges · 1 seat',
    createdAt: '2026-10-22T12:00:00.000Z',
    updatedAt: '2026-10-22T12:00:00.000Z',
  },
  {
    id: 'sub-seed-instacart-plus',
    name: 'Instacart+',
    day: 22,
    cycle: 'yearly',
    month: 11,
    status: 'cancelled',
    note: 'Auto-canceled · membership runs until ~Dec 22, 2026 (2 months left as of Oct 22) · member since Aug 2024 · saved $24 so far · will not renew',
    createdAt: '2026-10-22T18:00:00.000Z',
    updatedAt: '2026-10-22T18:00:00.000Z',
  },
];

export function loadLifeSubs(): LifeSub[] {
  const saved = readSaved<LifeSub[]>(STORAGE_KEYS.lifeSubs, []);
  const ids = new Set(saved.map(s => s.id));
  return [...saved, ...SEEDED_SUBS.filter(s => !ids.has(s.id))];
}

function save(list: LifeSub[]) {
  writeSaved(STORAGE_KEYS.lifeSubs, list);
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(LIFE_SUBS_EVENT));
}

/** Returns the new one's id (the Deciding mark keeps it, for a subscription added here). */
export function addLifeSub(input: Omit<LifeSub, 'id' | 'createdAt' | 'updatedAt'>): string {
  const at = new Date().toISOString();
  const id = `sub-${Date.now()}`;
  save([{ ...input, name: input.name.trim(), id, createdAt: at, updatedAt: at }, ...loadLifeSubs()]);
  return id;
}

export function updateLifeSub(id: string, patch: Partial<Omit<LifeSub, 'id' | 'createdAt'>>) {
  const at = new Date().toISOString();
  save(loadLifeSubs().map(s => (s.id === id ? { ...s, ...patch, updatedAt: at } : s)));
}

export function useLifeSubs(): LifeSub[] {
  const [subs, setSubs] = useState<LifeSub[]>(() => loadLifeSubs());
  useEffect(() => {
    const reload = () => setSubs(loadLifeSubs());
    window.addEventListener(LIFE_SUBS_EVENT, reload);
    window.addEventListener('lifehub:synced', reload);
    return () => {
      window.removeEventListener(LIFE_SUBS_EVENT, reload);
      window.removeEventListener('lifehub:synced', reload);
    };
  }, []);
  // Bills someone else pays (lib/notMine.ts) stay saved but never show.
  return subs.filter(s => !s.removed && !isNotMineSub(s));
}

const charges = (s: LifeSub) => !s.removed && (s.status === 'active' || s.status === 'trial');

/** The charge date in a given month (the 31st becomes the month's last day). */
function chargeIn(year: number, month: number, day: number): Date {
  const last = new Date(year, month + 1, 0).getDate();
  return new Date(year, month, Math.min(day, last));
}

/** Charges from `back` days ago to `ahead` days out, in the calendar's bill shape. Paid keys are left out unless `keepPaid`. */
/** Which payment (0-based) a due date is, counted from the first one: months apart (or years, for yearly). */
export function paymentIndex(start: string, due: string, cycle: 'monthly' | 'yearly' = 'monthly'): number {
  const [sy, sm] = start.split('-').map(Number);
  const [dy, dm] = due.split('-').map(Number);
  return cycle === 'yearly' ? dy - sy : (dy - sy) * 12 + (dm - sm);
}

export function lifeSubDues(subs: LifeSub[], paid: Set<string>, today = new Date(), back = 45, ahead = 120, keepPaid = false): BillDue[] {
  const t = startOfDay(today);
  const from = addDays(t, -back);
  const to = addDays(t, ahead);
  const out: BillDue[] = [];
  for (const s of subs) {
    if (!charges(s)) continue;
    const created = startOfDay(new Date(s.createdAt));
    // A subscription charges itself: once a later charge is marked paid, the earlier ones are settled too
    // (Atlas Smart Pay: Nov 24 marked paid left Oct 24 "overdue").
    const prefix = `money:lhsub:${s.id}:`;
    const paidThrough = !s.kind || s.kind === 'sub'
      ? [...paid].filter(k => k.startsWith(prefix)).map(k => k.slice(prefix.length)).sort().pop()
      : undefined;
    for (let i = -2; i <= 5; i++) {
      const y = t.getFullYear();
      const m = t.getMonth() + i;
      if (s.cycle === 'yearly' && ((m % 12) + 12) % 12 !== (s.month ?? t.getMonth())) continue;
      const d = chargeIn(y, m, s.day);
      if (d < from || d > to || d < addDays(created, -31)) continue;
      const due = dayKey(d);
      if (s.start && due < s.start) continue;
      // A subscription charges itself: a charge dated before it was added on Life Hub is history, not overdue.
      if ((!s.kind || s.kind === 'sub') && !s.start && due < dayKey(created) && due < dayKey(t)) continue;
      const nth = s.times && s.start ? paymentIndex(s.start, due, s.cycle) : 0;
      if (s.times && nth >= s.times) continue;
      const key = `money:lhsub:${s.id}:${due}`;
      if (!keepPaid && (paid.has(key) || (paidThrough && due < paidThrough))) continue;
      out.push({
        bill: { id: key, name: s.name, amount: s.amount, kind: s.kind && s.kind !== 'sub' ? 'bill' : 'sub', notes: [s.kind === 'loan' ? 'Loan' : s.kind === 'bill' ? 'Bill' : 'Subscription', s.status === 'trial' ? 'Trial' : '', s.times === 1 ? 'One-time' : s.times ? `Payment ${nth + 1} of ${s.times}` : '', 'added on Life Hub'].filter(Boolean).join(' · ') },
        due,
        days: daysBetween(t, fromDayKey(due)),
        key,
      });
    }
  }
  return out;
}

const subName = (n: string) => n.toLowerCase().replace(/\(.*?\)/g, '').replace(/[^a-z0-9]+/g, '');

/** Name without notes in brackets: "Google One (200 GB)" → "Google One". */
const bare = (n: string) => n.replace(/\(.*?\)/g, ' ');

/**
 * The sheet's charge for this Life Hub subscription, the same month: the same name, or a longer/shorter name
 * ("Claude" / "Claude Pro") within 3 days and about the same amount. A name that only starts the same
 * (Apple $7 on the 13th / AppleCare $10.99 on the 1st) is a different subscription.
 */
export function isSheetTwin(hub: BillDue, sheet: BillDue): boolean {
  if (hub.due.slice(0, 7) !== sheet.due.slice(0, 7)) return false;
  const match = billNameMatch(bare(hub.bill.name), bare(sheet.bill.name));
  if (match === 'same') return true;
  return match === 'loose'
    && Math.abs(daysBetween(fromDayKey(hub.due), fromDayKey(sheet.due))) <= 3
    && amountsClose(hub.bill.amount, sheet.bill.amount);
}

/** Life Hub subscription charges minus the ones the sheet already lists that month (see isSheetTwin). */
export function withoutSheetTwins(subDues: BillDue[], sheetDues: BillDue[]): BillDue[] {
  const sheet = sheetDues.filter(d => d.bill.kind === 'sub');
  const seen = new Set<string>();
  return subDues.filter(d => {
    const n = subName(d.bill.name);
    const m = d.due.slice(0, 7);
    if (sheet.some(s => isSheetTwin(d, s))) return false;
    // Two Life Hub subscriptions with the same name in one month are one charge.
    const k = `${n}:${m}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}
