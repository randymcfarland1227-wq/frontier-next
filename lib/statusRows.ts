/**
 * Status updates (Randy, Dec 31): things he asked to have checked and reported on every day, even when nothing
 * changed (a Toyota payment extension being processed, a reply to a letter). One line each in Daily Brief › Do today,
 * under Needs you. This file only reads the rows; lib/statusUpdates.ts shows and dismisses them.
 *
 * How the rows get here (no Worker or Apps Script change):
 *  1. The daily status check (a Claude routine with his Gmail) appends ONE row per watched item per day to the Feed
 *     tab of his private Google Sheet "Life Hub · Money Watch", the same tab the hourly Money Watch check writes.
 *     Columns (found by name): ID = `status:<item>:<YYYY-MM-DD>`, Found + Email time = when it checked (ISO),
 *     Company = the item's short name, Event = `status-new` | `status-none` | `status-done`, What happened = the
 *     finding in one sentence, Date / Subject / Email link = the newest related email (if any), Note = details.
 *  2. Life Hub Mail Sync's 10-minute push sends the Feed tab inside the schedule snapshot (`moneyWatch.rows`).
 *  3. lib/moneyWatch.ts parseMoneyWatch() lifts rows whose id starts `status:` out of the money feed into
 *     `moneyWatch.status`, so they never show as money updates or alerts.
 *
 * Money details stay in that private sheet; nothing about them is in this public repo.
 */

export type StatusState = 'new' | 'none' | 'done';

export type StatusRow = {
  /** `status:<item>:<YYYY-MM-DD>`: one per item per day, so a dismissed line comes back with the next check */
  id: string;
  /** The item's stable key, e.g. `toyota-extension` */
  item: string;
  /** Short name shown on the line, e.g. "Toyota extension" */
  name: string;
  /** When the check ran (ISO) */
  checkedAt: string;
  /** new = something changed, none = checked and nothing new, done = settled, the check stops watching it */
  state: StatusState;
  /** One plain sentence: what the check found */
  finding: string;
  /** Details for the pop-out: what was searched, what's next, any deadline */
  detail?: string;
  /** Newest related email, if any */
  newsDay?: string;
  subject?: string;
  link?: string;
};

export const STATUS_ID_PREFIX = 'status:';
export const isStatusRowId = (id: string) => id.startsWith(STATUS_ID_PREFIX);

const str = (v: unknown) => (typeof v === 'string' ? v.trim() : typeof v === 'number' ? String(v) : '');

/** One raw Feed row (or a row already cleaned and saved) → a status row; anything unusable is dropped. */
export function parseStatusRow(raw: unknown): StatusRow | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const id = str(r.id);
  if (!isStatusRowId(id)) return null;
  const item = str(r.item) || id.slice(STATUS_ID_PREFIX.length).split(':')[0];
  const checkedAt = str(r.checkedAt) || str(r.found) || str(r.emailAt);
  if (!item || !checkedAt || Number.isNaN(Date.parse(checkedAt))) return null;
  const st = (str(r.state) || str(r.event)).toLowerCase();
  const state: StatusState = /done|closed|settled|resolved/.test(st) ? 'done' : /new|news|change/.test(st) ? 'new' : 'none';
  const link = str(r.link);
  const newsDay = (str(r.newsDay) || str(r.date)).slice(0, 10);
  return {
    id,
    item,
    name: str(r.name) || str(r.company) || item,
    checkedAt,
    state,
    finding: str(r.finding) || str(r.what) || (state === 'none' ? 'Nothing new' : ''),
    detail: str(r.detail) || str(r.note) || undefined,
    newsDay: /^\d{4}-\d{2}-\d{2}$/.test(newsDay) ? newsDay : undefined,
    subject: str(r.subject) || undefined,
    // Only a Gmail address opens from Life Hub; anything else in the cell is ignored.
    link: /^https:\/\/mail\.google\.com\//.test(link) ? link : undefined,
  };
}

/** How long a line stays when its item stops being checked (a check that stopped shows its old date first). */
export const STATUS_KEEP_DAYS = 10;

/** Each item's newest check, with its earlier checks (newest first); items not checked lately drop off. */
export function latestStatus(rows: StatusRow[], now = new Date()): { row: StatusRow; earlier: StatusRow[] }[] {
  const by = new Map<string, StatusRow[]>();
  for (const r of rows) by.set(r.item, [...(by.get(r.item) || []), r]);
  const since = now.getTime() - STATUS_KEEP_DAYS * 86400000;
  return [...by.values()]
    .map((list) => list.sort((a, b) => Date.parse(b.checkedAt) - Date.parse(a.checkedAt)))
    .filter((list) => Date.parse(list[0].checkedAt) >= since)
    .map(([row, ...earlier]) => ({ row, earlier }))
    // Something new first, then by name, so the lines keep their places from day to day.
    .sort((a, b) => Number(b.row.state === 'new') - Number(a.row.state === 'new') || a.row.name.localeCompare(b.row.name));
}

const dayKey = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
/** "today 8:40 AM", "yesterday 9:05 AM", "Dec 29" */
export function checkedWhen(iso: string, now = new Date()): string {
  const d = new Date(iso);
  const time = d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  if (dayKey(d) === dayKey(now)) return `today ${time}`;
  const y = new Date(now); y.setDate(y.getDate() - 1);
  if (dayKey(d) === dayKey(y)) return `yesterday ${time}`;
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}
export const checkedToday = (iso: string, now = new Date()) => dayKey(new Date(iso)) === dayKey(now);
