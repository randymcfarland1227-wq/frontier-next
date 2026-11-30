'use client';

/**
 * Money › Ledger › Forecaster: plan a range of weeks as T charts (credits | debits), a Pool of items taken
 * off a week or overdue, and optional "solve" charts per week with planned cash advances.
 *
 * Synced as `forecast` (lib/syncState.ts): one record per key, newest `at` wins, so two devices merge cleanly.
 *   cfg            → base income per week, range, week start day, carry leftover
 *   week:<YYYY-MM-DD> → that week's own income (overrides the base)
 *   place:<dueKey> → where a payment sits: a week key, 'pool', or null (its own week)
 *   solve:<YYYY-MM-DD> → the week's solve chart rows (gone = removed)
 *
 * A planned advance in a solve row is only a plan: nothing reaches the bill list until "Confirm advance
 * taken" calls logCashAdvance (lib/cashAdvances.ts) and stores the new finding key on the row.
 */

import { useEffect, useState } from 'react';
import { readSaved, writeSaved } from './storage';
import { addDays, dayKey, fromDayKey, startOfDay, type BillDue } from './schedule';
import { isOverdue } from './billEdits';

export const FORECAST_KEY = 'lifehub-forecaster';
export const FORECAST_EVENT = 'lifehub:forecaster';

export type PlannedAdvance = {
  provider: string;
  received: number;
  repay: number;
  /** Repay date, YYYY-MM-DD */
  due: string;
  /** Day the advance would be taken, YYYY-MM-DD */
  takenOn: string;
  /** Finding key once "Confirm advance taken" logged it for real */
  confirmed?: string;
};
export type SolveRow = {
  id: string;
  /** Free text with @[label](key) links */
  text: string;
  /** Money in (Deb column in Randy's sheet) */
  inAmt?: number;
  /** Money out (Cre column) */
  outAmt?: number;
  adv?: PlannedAdvance;
};
export type ForecastCfg = { base: number; from: string; to: string; weekStart: number; carry: boolean };
export type ForecastEntry = { at: string; gone?: boolean } & Record<string, unknown>;
export type ForecastStore = Record<string, ForecastEntry>;

export const DEFAULT_BASE = 400;
/** Randy's sheet weeks run Wednesday to Tuesday (Sep 23, Sep 30, Oct 28 2026 are Wednesdays). */
export const DEFAULT_WEEK_START = 3;

export function loadForecast(): ForecastStore {
  const s = readSaved<ForecastStore>(FORECAST_KEY, {});
  return s && typeof s === 'object' ? s : {};
}

function put(key: string, value: Record<string, unknown>) {
  const s = loadForecast();
  s[key] = { ...value, at: new Date().toISOString() };
  writeSaved(FORECAST_KEY, s);
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(FORECAST_EVENT));
}

export function useForecast(): ForecastStore {
  const [s, set] = useState<ForecastStore>(() => loadForecast());
  useEffect(() => {
    const reload = () => set(loadForecast());
    window.addEventListener(FORECAST_EVENT, reload);
    window.addEventListener('lifehub:synced', reload);
    return () => {
      window.removeEventListener(FORECAST_EVENT, reload);
      window.removeEventListener('lifehub:synced', reload);
    };
  }, []);
  return s;
}

/** First day of the week holding `d` (weeks start on `weekStart`, 0 = Sunday). */
export function weekOf(d: Date, weekStart = DEFAULT_WEEK_START): Date {
  const t = startOfDay(d);
  return addDays(t, -((t.getDay() - weekStart + 7) % 7));
}

export function forecastCfg(s: ForecastStore, today = new Date()): ForecastCfg {
  const c = (s.cfg || {}) as Partial<ForecastCfg>;
  const weekStart = typeof c.weekStart === 'number' && c.weekStart >= 0 && c.weekStart <= 6 ? c.weekStart : DEFAULT_WEEK_START;
  const from = typeof c.from === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(c.from) ? c.from : dayKey(weekOf(today, weekStart));
  const to = typeof c.to === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(c.to) && c.to >= from ? c.to : dayKey(addDays(fromDayKey(from), 27));
  return { base: typeof c.base === 'number' && Number.isFinite(c.base) ? c.base : DEFAULT_BASE, from, to, weekStart, carry: Boolean(c.carry) };
}
export const setForecastCfg = (s: ForecastStore, patch: Partial<ForecastCfg>) => put('cfg', { ...forecastCfg(s), ...patch });
export const setWeekBase = (week: string, base: number | null) => put(`week:${week}`, base == null ? { gone: true } : { base });
export const placeDue = (key: string, to: string | null) => put(`place:${key}`, { to });
export const solveRows = (s: ForecastStore, week: string): SolveRow[] | null => {
  const e = s[`solve:${week}`];
  return e && !e.gone && Array.isArray(e.rows) ? (e.rows as SolveRow[]) : null;
};
export const setSolve = (week: string, rows: SolveRow[] | null) => put(`solve:${week}`, rows ? { rows } : { gone: true });

export type ForecastItem = { d: BillDue; paid: boolean; moved: boolean };
export type PoolItem = { d: BillDue; why: 'overdue' | 'off'; from?: string };
export type ForecastWeek = {
  key: string;
  end: string;
  base: number;
  baseSet: boolean;
  carryIn: number;
  items: ForecastItem[];
  /** Planned advance repays landing this week (not yet confirmed) */
  planned: { label: string; amount: number; week: string }[];
  /** Already paid this week: comes off the cash side, not counted again as a debit */
  paidOut: number;
  /** Cash still on hand: carry + income − paid */
  cash: number;
  /** Still to pay: unpaid items + planned repays */
  out: number;
  left: number;
};

const amt = (d: BillDue) => (typeof d.bill.amount === 'number' && Number.isFinite(d.bill.amount) ? d.bill.amount : 0);
const cents = (n: number) => Math.round(n * 100) / 100;

/**
 * Lay every payment into its week. Unpaid ones whose week is already over (or that were taken off a week)
 * go to the Pool instead; a payment placed into a week shows there whatever its date.
 */
export function buildForecast(dues: BillDue[], s: ForecastStore, paidAt: Record<string, string>, today = new Date()) {
  const cfg = forecastCfg(s, today);
  const thisWeek = dayKey(weekOf(today, cfg.weekStart));
  const weekKeys: string[] = [];
  for (let w = weekOf(fromDayKey(cfg.from), cfg.weekStart); dayKey(w) <= cfg.to && weekKeys.length < 26; w = addDays(w, 7)) weekKeys.push(dayKey(w));
  const inRange = new Set(weekKeys);
  const byWeek = new Map<string, ForecastItem[]>(weekKeys.map(k => [k, []]));
  const pool: PoolItem[] = [];
  const seen = new Set<string>();
  for (const d of dues) {
    if (seen.has(d.key) || d.skipped) continue;
    seen.add(d.key);
    const paid = Boolean(paidAt[d.key]);
    const place = s[`place:${d.key}`];
    const to = place && !place.gone && typeof place.to === 'string' ? place.to : null;
    if (to === 'pool') {
      if (!paid) pool.push({ d, why: 'off', from: dayKey(weekOf(fromDayKey(d.due), cfg.weekStart)) });
      continue;
    }
    const week = to || dayKey(weekOf(fromDayKey(d.due), cfg.weekStart));
    if (!paid && week < thisWeek && (to || isOverdue(d) || d.days < 0)) {
      pool.push({ d, why: 'overdue' });
      continue;
    }
    if (inRange.has(week)) byWeek.get(week)!.push({ d, paid, moved: Boolean(to) });
  }
  // Planned (not yet confirmed) advances: their repay lands in the week of its date as a dashed line.
  const planned = new Map<string, ForecastWeek['planned']>();
  for (const k of weekKeys) {
    for (const r of solveRows(s, k) || []) {
      if (!r.adv || r.adv.confirmed) continue;
      const w = dayKey(weekOf(fromDayKey(r.adv.due), cfg.weekStart));
      if (!inRange.has(w)) continue;
      planned.set(w, [...(planned.get(w) || []), { label: `${r.adv.provider} repay (planned)`, amount: r.adv.repay, week: k }]);
    }
  }
  let carry = 0;
  const weeks: ForecastWeek[] = weekKeys.map(k => {
    const own = s[`week:${k}`];
    const baseSet = Boolean(own && !own.gone && typeof own.base === 'number');
    const base = baseSet ? (own!.base as number) : cfg.base;
    const items = byWeek.get(k)!.sort((a, b) => a.d.due.localeCompare(b.d.due) || a.d.bill.name.localeCompare(b.d.bill.name));
    const pl = planned.get(k) || [];
    const paidOut = cents(items.filter(i => i.paid).reduce((t, i) => t + amt(i.d), 0));
    const out = cents(items.filter(i => !i.paid).reduce((t, i) => t + amt(i.d), 0) + pl.reduce((t, p) => t + p.amount, 0));
    const carryIn = cfg.carry ? carry : 0;
    const cash = cents(carryIn + base - paidOut);
    const left = cents(cash - out);
    carry = left;
    return { key: k, end: dayKey(addDays(fromDayKey(k), 6)), base, baseSet, carryIn, items, planned: pl, paidOut, cash, out, left };
  });
  pool.sort((a, b) => a.d.due.localeCompare(b.d.due));
  return { cfg, weeks, pool, thisWeek, poolTotal: cents(pool.reduce((t, p) => t + amt(p.d), 0)) };
}

/** Running total of a solve chart: the week's leftover (if used) plus money in minus money out. */
export function solveTotals(rows: SolveRow[], start: number): number[] {
  let run = start;
  return rows.map(r => (run = cents(run + (r.inAmt || 0) - (r.outAmt || 0))));
}

export const dueAmount = amt;
