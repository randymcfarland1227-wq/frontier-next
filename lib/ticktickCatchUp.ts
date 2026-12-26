/**
 * One tick on an overdue repeating TickTick task lands it on its current turn.
 *
 * Randy, Dec 26: TickTick moves a repeating task only to its next date, so a daily task 5 days behind
 * took 5 ticks. Now, after the tick (which files the oldest missed turn as done, dated that day), the
 * turns missed in between are closed as Won't do, one by one, until the series sits on its latest turn
 * on or before today. A weekday task ticked on a Saturday lands on Friday's turn; a weekly task lands on
 * this week's turn. Won't do never counts as done anywhere in Life Hub.
 *
 * Pages-only on purpose: it uses the Worker routes already live (/api/flow/ticktick/catalog for the
 * repeat rule, /api/ticktick/complete, /api/ticktick/open, /api/ticktick/wontdo), so it needs no Worker
 * deploy. Anything it can't read safely (an unknown rule, a "repeat from completion" task that already
 * moved past its missed turns, a failed call) stops it and leaves the plain one-step tick.
 */

import { syncKeyHeader } from './cloudSync';
import { completeTickTickTask } from './ticktickComplete';

const WORKER_BASE =
  (import.meta as ImportMeta & { env?: { VITE_WORKER_URL?: string } }).env?.VITE_WORKER_URL ||
  'https://frontier-work-room.randymcfarland1227.workers.dev';

/** Most missed turns closed in one tick (a daily task two months behind). */
export const MAX_SKIPS = 62;
const DAY = 86400000;
const WEEKDAY: Record<string, number> = { SU: 0, MO: 1, TU: 2, WE: 3, TH: 4, FR: 5, SA: 6 };

const toUtc = (key: string) => Date.UTC(Number(key.slice(0, 4)), Number(key.slice(5, 7)) - 1, Number(key.slice(8, 10)));
const keyOf = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const stampKey = (s: string) => `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`;
const lastOfMonth = (y: number, m: number) => new Date(Date.UTC(y, m + 1, 0)).getUTCDate();

/** The calendar day of a TickTick time in a time zone (the task's own, else the browser's). */
export function dayIn(iso: string, timeZone?: string): string | null {
  const ms = Date.parse(String(iso).replace(/([+-]\d{2})(\d{2})$/, '$1:$2'));
  if (!Number.isFinite(ms)) return null;
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone: timeZone || undefined, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(ms));
  } catch {
    return new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(ms));
  }
}

/**
 * The repeat's turns after `due` up to and including `today` (YYYY-MM-DD days), counted from `due`
 * (TickTick repeats from the due date). null = a rule this doesn't understand, so nothing is skipped.
 */
export function turnsAfter(repeatFlag: string, due: string, today: string): string[] | null {
  const flag = String(repeatFlag || '').trim();
  if (!flag || today <= due) return flag ? [] : null;
  if (/^ERULE:/i.test(flag)) {
    const m = flag.match(/BYDATE=([\d,]+)/i);
    if (!m) return null;
    return m[1].split(',').filter(Boolean).map(stampKey).filter(d => d > due && d <= today).sort();
  }
  const rule: Record<string, string> = {};
  for (const part of flag.replace(/^RRULE:/i, '').split(';')) {
    const [k, v] = part.split('=');
    if (k) rule[k.toUpperCase()] = (v || '').toUpperCase();
  }
  const known = new Set(['FREQ', 'INTERVAL', 'BYDAY', 'BYMONTHDAY', 'BYMONTH', 'UNTIL', 'COUNT', 'WKST', 'TT_SKIP']);
  if (Object.keys(rule).some(k => !known.has(k))) return null;
  if (rule.TT_SKIP && rule.TT_SKIP.split(',').some(s => s !== 'WEEKEND')) return null;
  const skipWeekend = rule.TT_SKIP === 'WEEKEND';
  const interval = Math.max(1, Number(rule.INTERVAL) || 1);
  const anchor = toUtc(due);
  const a = new Date(anchor);
  const until = rule.UNTIL ? stampKey(rule.UNTIL.slice(0, 8)) : null;
  const wkst = WEEKDAY[rule.WKST || 'MO'] ?? 1;
  const weekOf = (ms: number) => ms - ((new Date(ms).getUTCDay() - wkst + 7) % 7) * DAY;
  const days = rule.BYDAY ? rule.BYDAY.split(',').filter(Boolean) : [];

  let matches: (ms: number) => boolean;
  switch (rule.FREQ) {
    case 'DAILY':
      if (days.length || rule.BYMONTHDAY || rule.BYMONTH) return null;
      matches = ms => Math.round((ms - anchor) / DAY) % interval === 0;
      break;
    case 'WEEKLY': {
      if (rule.BYMONTHDAY || rule.BYMONTH || days.some(d => !(d in WEEKDAY))) return null;
      const set = new Set(days.length ? days.map(d => WEEKDAY[d]) : [a.getUTCDay()]);
      matches = ms => set.has(new Date(ms).getUTCDay()) && Math.round((weekOf(ms) - weekOf(anchor)) / (7 * DAY)) % interval === 0;
      break;
    }
    case 'MONTHLY': {
      if (rule.BYMONTH) return null;
      const monthOk = (d: Date) => ((d.getUTCFullYear() - a.getUTCFullYear()) * 12 + d.getUTCMonth() - a.getUTCMonth()) % interval === 0;
      if (days.length) {
        // e.g. 1MO (first Monday), -1FR (last Friday)
        const parsed = days.map(d => d.match(/^(-?\d)(SU|MO|TU|WE|TH|FR|SA)$/));
        if (parsed.some(p => !p) || rule.BYMONTHDAY) return null;
        matches = ms => {
          const d = new Date(ms);
          if (!monthOk(d)) return false;
          const date = d.getUTCDate();
          const last = lastOfMonth(d.getUTCFullYear(), d.getUTCMonth());
          return parsed.some(p => {
            const n = Number(p![1]);
            if (WEEKDAY[p![2]] !== d.getUTCDay()) return false;
            return n > 0 ? Math.ceil(date / 7) === n : Math.ceil((last - date + 1) / 7) === -n;
          });
        };
      } else {
        const list = rule.BYMONTHDAY ? rule.BYMONTHDAY.split(',').map(Number) : [a.getUTCDate()];
        if (list.some(n => !Number.isInteger(n) || n === 0)) return null;
        matches = ms => {
          const d = new Date(ms);
          if (!monthOk(d)) return false;
          const last = lastOfMonth(d.getUTCFullYear(), d.getUTCMonth());
          return list.some(n => (n > 0 ? n : last + n + 1) === d.getUTCDate());
        };
      }
      break;
    }
    case 'YEARLY': {
      if (days.length) return null;
      const month = rule.BYMONTH ? Number(rule.BYMONTH) - 1 : a.getUTCMonth();
      const date = rule.BYMONTHDAY ? Number(rule.BYMONTHDAY) : a.getUTCDate();
      if (!Number.isInteger(month) || !Number.isInteger(date) || date < 1) return null;
      matches = ms => {
        const d = new Date(ms);
        return d.getUTCMonth() === month && d.getUTCDate() === date && (d.getUTCFullYear() - a.getUTCFullYear()) % interval === 0;
      };
      break;
    }
    default:
      return null;
  }

  const out: string[] = [];
  const end = toUtc(today);
  for (let ms = anchor + DAY; ms <= end; ms += DAY) {
    const key = keyOf(ms);
    if (until && key > until) break;
    const wd = new Date(ms).getUTCDay();
    if (skipWeekend && (wd === 0 || wd === 6)) continue;
    if (matches(ms)) out.push(key);
  }
  return out;
}

export type CatchUpPlan = {
  /** The turn the series moves to after the tick itself (TickTick's own next date). */
  next: string;
  /** The turn it should end on: the latest one on or before today. */
  target: string;
  /** Missed turns to close as Won't do between the two. */
  skips: number;
};

/** What one tick on an overdue repeat should do. null = nothing past the plain tick. */
export function catchUpPlan(repeatFlag: string, due: string, today: string): CatchUpPlan | null {
  const turns = turnsAfter(repeatFlag, due, today);
  if (!turns || turns.length < 2) return null;
  return { next: turns[0], target: turns[turns.length - 1], skips: Math.min(turns.length - 1, MAX_SKIPS) };
}

type CatalogRecord = { id?: string; executionType?: string; repeatRule?: string; dueDate?: string; startDate?: string; timeZone?: string };

async function readJson(res: Response): Promise<Record<string, unknown>> {
  return ((await res.json().catch(() => ({}))) || {}) as Record<string, unknown>;
}

const wait = (ms: number) => new Promise(r => setTimeout(r, ms));

export type CatchUpResult = { completed: boolean; skipped: number; landedOn?: string; stopped?: string };

/**
 * Complete an overdue TickTick task and, when it repeats, close its missed turns so it sits on its
 * current one. The plain complete always runs; catching up only runs when every check passes.
 */
export async function completeOverdueTickTick(opts: { taskId: string; projectId: string }, deps: { fetch?: typeof fetch; pause?: number } = {}): Promise<CatchUpResult> {
  const f = deps.fetch || fetch;
  const pause = deps.pause ?? 1200;
  const headers = { 'Content-Type': 'application/json', ...syncKeyHeader() };

  // 1. The repeat rule and due date (read before the tick, while the series still has the old date).
  let plan: CatchUpPlan | null = null;
  let tz: string | undefined;
  try {
    const res = await f(`${WORKER_BASE}/api/flow/ticktick/catalog`, { headers: syncKeyHeader(), cache: 'no-store' });
    const body = await readJson(res);
    const rec = res.ok && body.ok && Array.isArray(body.records)
      ? (body.records as CatalogRecord[]).find(r => r.executionType === 'Task' && r.id === opts.taskId)
      : undefined;
    tz = rec?.timeZone;
    const due = rec && (rec.dueDate || rec.startDate) ? dayIn(String(rec.dueDate || rec.startDate), tz) : null;
    const today = dayIn(new Date().toISOString(), tz);
    if (rec?.repeatRule && due && today) plan = catchUpPlan(rec.repeatRule, due, today);
  } catch {
    plan = null;
  }

  // 2. The tick itself (as before, with one retry).
  let done = await completeTickTickTask(opts);
  if (!done.ok && done.reason !== 'habit') done = await completeTickTickTask(opts);
  if (!done.ok) return { completed: false, skipped: 0, stopped: 'complete_failed' };
  if (!plan) return { completed: true, skipped: 0 };

  // 3. Check TickTick moved it where the rule says (a "repeat from completion" task won't be there).
  try {
    await wait(pause);
    const res = await f(`${WORKER_BASE}/api/ticktick/open`, { headers: syncKeyHeader(), cache: 'no-store' });
    const body = await readJson(res);
    const row = Array.isArray(body.tasks) ? (body.tasks as Array<{ id?: string; dueAt?: string }>).find(t => t.id === opts.taskId) : undefined;
    if (!row?.dueAt || dayIn(row.dueAt, tz) !== plan.next) return { completed: true, skipped: 0, stopped: 'not_where_expected' };
  } catch {
    return { completed: true, skipped: 0, stopped: 'open_read_failed' };
  }

  // 4. Close each missed turn as Won't do until it sits on the current one.
  let skipped = 0;
  for (let i = 0; i < plan.skips; i++) {
    try {
      const res = await f(`${WORKER_BASE}/api/ticktick/wontdo`, { method: 'POST', headers, body: JSON.stringify(opts) });
      const body = await readJson(res);
      if (!res.ok || !body.ok || !body.repeat || !body.marked) return { completed: true, skipped, stopped: 'wontdo_failed' };
      skipped++;
    } catch {
      return { completed: true, skipped, stopped: 'wontdo_failed' };
    }
    if (i < plan.skips - 1) await wait(pause);
  }
  return { completed: true, skipped, landedOn: plan.target };
}
