/**
 * When pay later payments start again after a pause or a new payment plan, and how often (Randy, Dec 31: he wants it
 * in Upcoming so he doesn't have to look it up). Shown as one block in Schedule › Upcoming
 * (app/components/PayLaterRestarts.tsx) whose pop-out tells each plan's story.
 *
 * The plans are private money details, and this code is public, so none are written here. Each plan lives in synced
 * moneyMeta as `restart:<id>` → { payRestart } (Randy, Dec 31: "Keep them private"). They arrive by a one-tap link,
 * `#plr=<base64url JSON>`, that Claude hands him in chat: the part after # never leaves his browser, and the page asks
 * before it saves anything (PayLaterRestartsImport). Nothing is sent to the pay later company, the sheet or TickTick.
 */
import { removeMeta, setMeta, type MoneyMeta } from './moneyMeta';

export type RestartPayment = { date: string; amount: number };

export type PlanRestart = {
  /** Short id, also the moneyMeta key part: `restart:<id>` */
  id: string;
  name: string;
  /** What the company agreed to, in one plain line. */
  deal: string;
  /** First day automatic payments can come out again (YYYY-MM-DD). */
  restart: string;
  /** True when the company wrote this date; false when it's counted from what they wrote. */
  restartExact: boolean;
  restartNote?: string;
  every: string;
  everyNote?: string;
  amount: string;
  amountNote?: string;
  /** The payments one by one, when the terms let us count them. */
  schedule?: RestartPayment[];
  scheduleNote?: string;
  /** Things that stay true while the plan runs. */
  rules?: string[];
  /** Where the facts came from (which email, when). */
  source?: string;
  /** Kept so the pop-out can say how fresh the facts are (YYYY-MM-DD). */
  readOn?: string;
};

export const RESTART_PREFIX = 'restart:';
export const RESTART_HASH = /^#plr=([A-Za-z0-9_-]+)$/;

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const ID = /^[a-z0-9-]{1,32}$/;
const text = (v: unknown, max = 400) => (typeof v === 'string' && v.trim() && v.length <= max ? v.trim() : undefined);

/** Check one plan from a link or from storage; anything malformed is dropped, never half-saved. */
export function cleanPlan(raw: unknown): PlanRestart | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const r = raw as Record<string, unknown>;
  const id = typeof r.id === 'string' && ID.test(r.id) ? r.id : undefined;
  const name = text(r.name, 40);
  const deal = text(r.deal);
  const restart = typeof r.restart === 'string' && DAY.test(r.restart) ? r.restart : undefined;
  const every = text(r.every, 60);
  const amount = text(r.amount, 40);
  if (!id || !name || !deal || !restart || !every || !amount) return undefined;
  const schedule = Array.isArray(r.schedule)
    ? r.schedule
        .filter((p): p is RestartPayment => !!p && typeof p === 'object' && DAY.test(String((p as RestartPayment).date)) && Number.isFinite((p as RestartPayment).amount))
        .slice(0, 40)
        .map((p) => ({ date: p.date, amount: Math.round(p.amount * 100) / 100 }))
    : undefined;
  const rules = Array.isArray(r.rules) ? r.rules.map((x) => text(x)).filter((x): x is string => !!x).slice(0, 8) : undefined;
  return {
    id, name, deal, restart, every, amount,
    restartExact: r.restartExact === true,
    restartNote: text(r.restartNote),
    everyNote: text(r.everyNote),
    amountNote: text(r.amountNote),
    schedule: schedule?.length ? schedule : undefined,
    scheduleNote: text(r.scheduleNote),
    rules: rules?.length ? rules : undefined,
    source: text(r.source),
    readOn: typeof r.readOn === 'string' && DAY.test(r.readOn) ? r.readOn : undefined,
  };
}

/** The saved plans, soonest restart first. */
export function restartsFrom(meta: MoneyMeta): PlanRestart[] {
  return Object.entries(meta)
    .filter(([k, e]) => k.startsWith(RESTART_PREFIX) && !e.gone && e.payRestart)
    .map(([, e]) => cleanPlan(e.payRestart))
    .filter((p): p is PlanRestart => !!p)
    .sort((a, b) => a.restart.localeCompare(b.restart) || a.name.localeCompare(b.name));
}

export function saveRestarts(plans: PlanRestart[]) {
  for (const p of plans) setMeta(`${RESTART_PREFIX}${p.id}`, { payRestart: p });
}

export function removeRestart(id: string) {
  removeMeta(`${RESTART_PREFIX}${id}`);
}

/** Read the plans out of a `#plr=` link. Returns [] for anything that isn't a clean list of plans. */
export function decodeRestarts(hash: string): PlanRestart[] {
  const m = hash.match(RESTART_HASH);
  if (!m) return [];
  try {
    const b64 = m[1].replace(/-/g, '+').replace(/_/g, '/');
    const bytes = Uint8Array.from(atob(b64 + '==='.slice((b64.length + 3) % 4)), (c) => c.charCodeAt(0));
    const list: unknown = JSON.parse(new TextDecoder().decode(bytes));
    return Array.isArray(list) ? list.slice(0, 8).map(cleanPlan).filter((p): p is PlanRestart => !!p) : [];
  } catch {
    return [];
  }
}

/** The other half of decodeRestarts, for tests and for writing the link. */
export function encodeRestarts(plans: PlanRestart[]): string {
  const bytes = new TextEncoder().encode(JSON.stringify(plans));
  let bin = '';
  bytes.forEach((b) => (bin += String.fromCharCode(b)));
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** Midnight of a YYYY-MM-DD day, in local time. */
export const dayDate = (key: string) => {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d);
};

/** Whole days from today to `key` (0 = today, negative = past). */
export function daysUntil(key: string, now = new Date()) {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((dayDate(key).getTime() - today.getTime()) / 86_400_000);
}

/** The block shows until a week after the last restart; after that the payments carry on in Money. */
export const SHOW_DAYS_AFTER = 7;

export function restartsShowing(plans: PlanRestart[], now = new Date()) {
  return plans.some((p) => daysUntil(p.restart, now) >= -SHOW_DAYS_AFTER);
}

/** The next restart still to come, if any. */
export function nextRestart(plans: PlanRestart[], now = new Date()) {
  return plans.filter((p) => daysUntil(p.restart, now) >= 0).sort((a, b) => a.restart.localeCompare(b.restart))[0];
}

/** "in 11 days", "tomorrow", "today", "started 3 days ago". */
export function whenText(days: number) {
  if (days === 0) return 'today';
  if (days === 1) return 'tomorrow';
  if (days > 1) return `in ${days} days`;
  return days === -1 ? 'started yesterday' : `started ${-days} days ago`;
}
