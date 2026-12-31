/**
 * Money Watch (Randy, Dec 31): bill and payment news from his Gmail, found by an hourly cloud check, shown only in
 * Life Hub (no chat messages).
 *
 * How it gets here:
 *  1. The hourly Money Watch check (a Claude routine with his Gmail) adds one row per new money email to the private
 *     Google Sheet "Life Hub · Money Watch" (tab Feed, columns FEED_HEADERS below). It never edits or deletes rows.
 *  2. Life Hub Mail Sync's 10-minute schedule push (apps-script/LifeHubSchedule.gs `lhReadMoneyWatch_`) reads that tab
 *     and sends it inside the schedule snapshot as `moneyWatch`. The Worker stores the snapshot as is (no Worker change).
 *  3. Life Hub (lib/schedule.ts) keeps it in the schedule cache; here each row becomes:
 *     - an Update in the existing "Needs you" pop-out and Money › Daily Updates log (`feedInboxItems`, merged in
 *       lib/routineInbox.ts `useInboxStore`), so marking read / making a task work as for the daily check's updates;
 *     - an alert (`moneyAlerts`) when it's one of the three urgent kinds: a payment that failed, a cancellation or
 *       shutoff within 5 days, or something due today with no newer "paid" email.
 * Nothing here writes Money, the Radall sheet or the bill states: the Mac daily check still settles bills.
 */
import type { InboxItem, InboxStore } from './routineInbox';
import { readSaved } from './storage';
import { isStatusRowId, parseStatusRow, type StatusRow } from './statusRows';

/** lib/schedule.ts keeps its last snapshot here (named here so this file needs nothing from schedule.ts). */
export const SCHEDULE_CACHE_KEY = 'lifehub-schedule-cache';
/** Fired after a newer schedule snapshot (and so a newer feed) is saved. */
export const MONEY_FEED_EVENT = 'lifehub:money-feed';
/** The feed rows from the last schedule snapshot this browser saved. */
export const loadFeedRows = (): MoneyFeedRow[] => parseMoneyWatch(readSaved<{ moneyWatch?: unknown } | null>(SCHEDULE_CACHE_KEY, null)?.moneyWatch)?.rows || [];

/** Column order of the Feed tab. The script finds columns by name, so the order can change. */
export const FEED_HEADERS = ['ID', 'Found', 'Email time', 'Company', 'Event', 'What happened', 'Amount', 'Date', 'Date is', 'Subject', 'Email link', 'Sure', 'Note'] as const;

export type MoneyEventKind =
  | 'failed' | 'shutoff' | 'past_due' | 'due' | 'autopay' | 'paid' | 'receipt' | 'statement'
  | 'renewal' | 'plan' | 'paylater' | 'advance' | 'collections' | 'other';

export type DateIs = 'due' | 'pay_by' | 'shutoff' | 'charged' | 'autopay';

/** One row of the feed, as the schedule snapshot carries it. */
export type MoneyFeedRow = {
  id: string;
  /** When the check found it (ISO) */
  found?: string;
  /** When the email was sent (ISO) */
  emailAt: string;
  /** "Acme Insurance", "PayLaterCo · Grocer": the same bill is always written the same way */
  company: string;
  event: MoneyEventKind;
  /** One short plain sentence */
  what: string;
  amount?: number;
  /** YYYY-MM-DD */
  date?: string;
  dateIs?: DateIs;
  subject?: string;
  link?: string;
  /** false = the check isn't sure which bill this email is about */
  sure: boolean;
  note?: string;
};

/** `status` = the Status updates rows (ids starting `status:`), kept apart from the money feed (lib/statusRows.ts). */
export type MoneyWatchSnapshot = { rows: MoneyFeedRow[]; status?: StatusRow[]; readAt?: string };

/** What each kind is called, its plain-words explanation, and its colour (a money / meaning token). */
export const EVENT_INFO: Record<MoneyEventKind, { label: string; explain: string; color: string; verb: string }> = {
  failed: { label: "Didn't go through", explain: 'The company tried to take the payment and it failed, so it is still owed.', color: 'var(--sk-needs)', verb: 'Failed' },
  shutoff: { label: 'Cancel or shutoff notice', explain: 'The company says the service or policy stops unless it is paid by the date.', color: 'var(--sk-needs)', verb: 'Shutoff' },
  past_due: { label: 'Past due', explain: 'The due date has passed and no payment has reached them yet.', color: 'var(--sk-owed)', verb: 'Overdue' },
  due: { label: 'Due', explain: 'A payment is coming up on the date shown.', color: 'var(--sk-due)', verb: 'Due' },
  autopay: { label: 'Autopay set', explain: 'Autopay means the company takes the payment by itself on the date shown.', color: 'var(--sk-plan)', verb: 'Autopay' },
  paid: { label: 'Paid', explain: 'The company says the payment arrived.', color: 'var(--sk-done)', verb: 'Paid' },
  receipt: { label: 'Receipt', explain: 'A receipt for something you bought.', color: 'var(--sk-shop)', verb: 'Receipt' },
  statement: { label: 'Statement ready', explain: 'A new statement (the monthly summary of what you owe) is ready to view.', color: 'var(--sk-credit)', verb: 'Statement' },
  renewal: { label: 'Renewal or price change', explain: 'Something you pay for is renewing or changing its price.', color: 'var(--sk-sub)', verb: 'Renewal' },
  plan: { label: 'Payment plan', explain: 'A payment plan means paying what is owed in set parts over time.', color: 'var(--sk-plan)', verb: 'Plan' },
  paylater: { label: 'New pay later', explain: 'Pay later means a purchase split into payments (like Affirm, Klarna or Zip).', color: 'var(--sk-credit)', verb: 'Pay later' },
  advance: { label: 'Cash advance', explain: 'A cash advance is money lent ahead of payday that is paid back on a set day.', color: 'var(--sk-cash)', verb: 'Advance' },
  collections: { label: 'Collections', explain: 'Collections means an old debt was handed to a company that collects it.', color: 'var(--sk-owed)', verb: 'Collections' },
  other: { label: 'Other money news', explain: 'Money news that fits none of the other kinds.', color: 'var(--sk-ops)', verb: 'News' },
};

const KINDS = Object.keys(EVENT_INFO) as MoneyEventKind[];
const DATE_IS: DateIs[] = ['due', 'pay_by', 'shutoff', 'charged', 'autopay'];
export const DATE_IS_TEXT: Record<DateIs, string> = { due: 'Due', pay_by: 'Pay by', shutoff: 'Stops on', charged: 'Charged', autopay: 'Autopay on' };

const str = (v: unknown) => (typeof v === 'string' ? v.trim() : typeof v === 'number' ? String(v) : '');
/** A sheet cell may hold 22.48, "$22.48" or "1,203.00". */
function num(v: unknown): number | undefined {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  const s = str(v).replace(/[$,\s]/g, '');
  if (!s) return undefined;
  const n = Number(s);
  return Number.isFinite(n) ? n : undefined;
}
const day = (v: unknown) => { const s = str(v).slice(0, 10); return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : undefined; };

/** Clean one raw row; bad rows (no id, company or email time) are dropped. */
export function parseFeedRow(raw: unknown): MoneyFeedRow | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const id = str(r.id);
  const company = str(r.company);
  const emailAt = str(r.emailAt);
  if (!id || !company || !emailAt || Number.isNaN(Date.parse(emailAt))) return null;
  const ev = str(r.event).toLowerCase().replace(/[\s-]+/g, '_') as MoneyEventKind;
  const dateIs = str(r.dateIs).toLowerCase().replace(/[\s-]+/g, '_') as DateIs;
  const link = str(r.link);
  return {
    id,
    found: str(r.found) || undefined,
    emailAt,
    company,
    event: KINDS.includes(ev) ? ev : 'other',
    what: str(r.what) || company,
    amount: num(r.amount),
    date: day(r.date),
    dateIs: DATE_IS.includes(dateIs) ? dateIs : undefined,
    subject: str(r.subject) || undefined,
    // Only a Gmail address opens from Life Hub; anything else in the cell is ignored.
    link: /^https:\/\/mail\.google\.com\//.test(link) ? link : undefined,
    sure: !/^(no|false|not sure|unsure)$/i.test(str(r.sure)),
    note: str(r.note) || undefined,
  };
}

export function parseMoneyWatch(raw: unknown): MoneyWatchSnapshot | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const r = raw as { rows?: unknown; status?: unknown; readAt?: unknown };
  if (!Array.isArray(r.rows)) return undefined;
  // Status updates share the Feed tab (ids `status:<item>:<day>`); they never become money updates or alerts.
  const isStatus = (x: unknown) => Boolean(x && typeof x === 'object' && isStatusRowId(str((x as { id?: unknown }).id)));
  const seen = new Set<string>();
  const rows = r.rows.filter((x) => !isStatus(x)).map(parseFeedRow).filter((x): x is MoneyFeedRow => {
    if (!x || seen.has(x.id)) return false;
    seen.add(x.id);
    return true;
  });
  // A snapshot read straight from the Worker has them inside `rows`; the saved copy keeps them in `status`.
  const seenS = new Set<string>();
  const status = [...r.rows.filter(isStatus), ...(Array.isArray(r.status) ? r.status : [])].map(parseStatusRow).filter((x): x is StatusRow => {
    if (!x || seenS.has(x.id)) return false;
    seenS.add(x.id);
    return true;
  });
  return { rows, ...(status.length ? { status } : {}), readAt: str(r.readAt) || undefined };
}

// ---------------------------------------------------------------------------
// Feed rows → Updates (the existing Needs you › Updates list and Daily Updates log)
// ---------------------------------------------------------------------------

export const FEED_ID_PREFIX = 'mw:';
export const isFeedItem = (i: Pick<InboxItem, 'id'>) => i.id.startsWith(FEED_ID_PREFIX);
/** Update titles start with a verb, so the log can show it as its own column (routineInbox `splitUpdateTitle`). */
export const FEED_VERBS = [...new Set(Object.values(EVENT_INFO).map((e) => e.verb))];

const localDay = (iso: string) => {
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
export const money = (n?: number) => (n === undefined ? '' : `$${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);
const shortDay = (k: string) => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }); };

export function feedInboxItem(r: MoneyFeedRow): InboxItem {
  const info = EVENT_INFO[r.event];
  const facts = [money(r.amount), r.date ? `${DATE_IS_TEXT[r.dateIs || 'due']} ${shortDay(r.date)}` : ''].filter(Boolean).join(' · ');
  return {
    id: `${FEED_ID_PREFIX}${r.id}`,
    group: r.event === 'collections' ? 'debts' : 'payments',
    kind: 'update',
    title: `${info.verb}: ${r.company}`,
    detail: [r.what, facts].filter(Boolean).join(' · '),
    notes: [
      r.subject ? `Email: “${r.subject}”, ${new Date(r.emailAt).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}` : '',
      r.sure ? '' : 'Not sure which bill this email is about.',
      r.note || '',
      'From the hourly Money Watch check.',
    ].filter(Boolean),
    run: localDay(r.emailAt),
    link: r.link,
    at: r.found || r.emailAt,
  };
}

/** Feed rows as Updates, under what's saved: a row Randy marked read keeps his saved status. */
export function withFeed(store: InboxStore, feed: MoneyFeedRow[] | undefined): InboxStore {
  if (!feed?.length) return store;
  const out: InboxStore = { ...store };
  for (const r of feed) {
    const item = feedInboxItem(r);
    const saved = out[item.id];
    out[item.id] = saved ? { ...item, status: saved.status, reply: saved.reply, repliedAt: saved.repliedAt, task: saved.task, answer: saved.answer, answeredAt: saved.answeredAt, at: saved.at } : item;
  }
  return out;
}

// ---------------------------------------------------------------------------
// Alerts: the three urgent kinds
// ---------------------------------------------------------------------------

export type AlertKind = 'failed' | 'shutoff' | 'today';
export type MoneyAlert = {
  key: string;
  kind: AlertKind;
  row: MoneyFeedRow;
  /** Short action, the alert's title ("Pay Acme Insurance") */
  title: string;
  /** Small mark beside it */
  mark: string;
  /** Days until the date (0 = today); undefined when the row has no date */
  daysLeft?: number;
};

export const ALERT_KIND_TEXT: Record<AlertKind, string> = { failed: 'Payment failed', shutoff: 'Stops soon', today: 'Due today' };
const ALERT_ORDER: Record<AlertKind, number> = { shutoff: 0, failed: 1, today: 2 };
/** A failed payment older than this, with nothing newer, has left the urgent list (it still shows in Money and the log). */
const FAILED_FRESH_DAYS = 14;

const sameBill = (a: string, b: string) => a.toLowerCase().replace(/[^a-z0-9]+/g, '') === b.toLowerCase().replace(/[^a-z0-9]+/g, '');
const dayDiff = (from: Date, key: string) => {
  const [y, m, d] = key.split('-').map(Number);
  const a = new Date(from.getFullYear(), from.getMonth(), from.getDate()).getTime();
  return Math.round((new Date(y, m - 1, d).getTime() - a) / 86_400_000);
};

/**
 * The urgent ones, newest email first within a kind. Newest email decides: a later "paid" email for the same bill
 * clears it, and a later email of the same kind replaces an earlier one. `handled` = ids Randy marked read or made a task.
 */
export function moneyAlerts(rows: MoneyFeedRow[], now: Date, handled: (id: string) => boolean = () => false): MoneyAlert[] {
  const t = (r: MoneyFeedRow) => Date.parse(r.emailAt);
  const paidAfter = (r: MoneyFeedRow) => rows.some((p) => p.event === 'paid' && sameBill(p.company, r.company) && t(p) > t(r));
  const newerSame = (r: MoneyFeedRow, kinds: MoneyEventKind[]) => rows.some((p) => p !== r && kinds.includes(p.event) && sameBill(p.company, r.company) && t(p) > t(r));
  const out: MoneyAlert[] = [];
  for (const r of rows) {
    if (handled(`${FEED_ID_PREFIX}${r.id}`) || paidAfter(r)) continue;
    const daysLeft = r.date ? dayDiff(now, r.date) : undefined;
    let kind: AlertKind | null = null;
    if (r.event === 'failed') {
      if ((now.getTime() - t(r)) / 86_400_000 <= FAILED_FRESH_DAYS && !newerSame(r, ['failed'])) kind = 'failed';
    } else if (r.event === 'shutoff' || r.dateIs === 'shutoff') {
      if (daysLeft !== undefined && daysLeft >= 0 && daysLeft <= 5 && !newerSame(r, ['shutoff'])) kind = 'shutoff';
    } else if ((r.event === 'due' || r.event === 'past_due' || r.event === 'autopay') && daysLeft === 0) {
      if (!newerSame(r, ['due', 'past_due', 'autopay'])) kind = 'today';
    }
    if (!kind) continue;
    const verb = kind === 'failed' ? 'Fix' : 'Pay';
    out.push({
      key: `${kind}:${r.id}`,
      kind,
      row: r,
      title: `${verb} ${r.company}${kind === 'failed' ? ' payment' : ''}`,
      mark: kind === 'shutoff' && daysLeft !== undefined ? (daysLeft === 0 ? 'Stops today' : `Stops in ${daysLeft} ${daysLeft === 1 ? 'day' : 'days'}`) : ALERT_KIND_TEXT[kind],
      daysLeft,
    });
  }
  return out.sort((a, b) => ALERT_ORDER[a.kind] - ALERT_ORDER[b.kind] || (a.daysLeft ?? 99) - (b.daysLeft ?? 99) || t(b.row) - t(a.row));
}
