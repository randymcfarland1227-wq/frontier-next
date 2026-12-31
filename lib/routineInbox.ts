/**
 * "Needs you" findings from the daily Life Hub check (scheduled routine life-hub-daily-updates).
 * The routine writes one entry per thing it couldn't settle on its own (unmatched payment, two packages that
 * could match, sheet vs Life Hub differences…) into the synced `inbox` section. Daily Brief › Do today shows
 * them as ONE row that opens a pop-out with a list per kind.
 *
 * Reply: Randy writes an answer (status 'replied'); the next run reads it, does what it asks and writes back
 * `answer` with status 'answered' so he can see what changed and clear it.
 *
 * Updates (`kind: 'update'`, Randy 2026-12-23): things the check already added or changed from an email. Nothing to
 * confirm; they show in their own Updates list until he marks them read, makes one a task, or asks for a change.
 *
 * Payments (Randy 2026-12-26): an item about one payment can carry `bill` = { name, due: YYYY-MM-DD, amount?, status:
 * 'due' | 'paid' | 'failed', kind?, note? }. Money then shows that payment in that state (lib/billUpdates.ts): a
 * second payment the same month gets its own row, "failed" reopens one marked paid. Kept unless dismissed.
 *
 * Ids are stable (the routine builds them from the email / item), and the routine never re-adds an id that
 * already exists, so anything Randy marks Done or Dismissed stays gone on later days.
 */
import { useEffect, useState } from 'react';
import { readSaved, writeSaved } from './storage';
import { isNotMineInbox } from './notMine';
import { FEED_VERBS, MONEY_FEED_EVENT, feedInboxItem, loadFeedRows, withFeed } from './moneyWatch';

export const INBOX_KEY = 'lifehub-routine-inbox';
const EVENT = 'lifehub:routine-inbox';

export type InboxGroup = 'payments' | 'debts' | 'packages' | 'sales' | 'sheet' | 'other';
export type InboxItem = {
  id: string;
  group: InboxGroup;
  /** 'update' = already added or changed by the check: shown so Randy knows, nothing to confirm */
  kind?: 'update';
  title: string;
  detail?: string;
  /** Updates: what else came with it, e.g. "Keep-or-cancel reminder starts Jan 15" */
  notes?: string[];
  /** The run that found it (YYYY-MM-DD) */
  run?: string;
  /** Email or page to open */
  link?: string;
  /** done = Randy handled it, dismissed = don't show it again, replied = waiting for the next run, answered = the run acted on the reply */
  status?: 'done' | 'dismissed' | 'replied' | 'answered';
  /** Randy's answer for the next run */
  reply?: string;
  repliedAt?: string;
  /** What the run did with the reply */
  answer?: string;
  answeredAt?: string;
  /** Made into a task from its right-click menu: where it went ("Finances", "Finance › Confirmations"). Cleared from the list as handled. */
  task?: { where: string; at: string };
  /** One payment's news for Money (lib/billUpdates.ts InboxBill) */
  bill?: import('./billUpdates').InboxBill;
  at: string;
};
export type InboxStore = Record<string, InboxItem>;

export const INBOX_GROUPS: { id: InboxGroup; title: string }[] = [
  { id: 'payments', title: 'Payments to confirm' },
  { id: 'debts', title: 'Debts & credit' },
  { id: 'packages', title: 'Packages' },
  { id: 'sales', title: 'Sales' },
  { id: 'sheet', title: 'Sheet vs Life Hub' },
  { id: 'other', title: 'Other' },
];

export const loadInbox = (): InboxStore => readSaved<InboxStore>(INBOX_KEY, {});
/** What Life Hub shows: the saved store plus the hourly Money Watch feed's updates (lib/moneyWatch.ts). */
export const loadInboxWithFeed = (): InboxStore => withFeed(loadInbox(), loadFeedRows());
/** The saved store, with a Money Watch update copied in when Randy acts on one that isn't saved yet. */
function loadFor(ids: string[]): InboxStore {
  const s = loadInbox();
  const missing = ids.filter((id) => !s[id]);
  if (!missing.length) return s;
  const feed = new Map(loadFeedRows().map((r) => { const i = feedInboxItem(r); return [i.id, i] as const; }));
  const next = { ...s };
  for (const id of missing) { const i = feed.get(id); if (i) next[id] = i; }
  return next;
}
/** Everything still showing: open, waiting on the next run, or answered and not yet cleared. */
export const openInbox = (s: InboxStore = loadInbox()) => Object.values(s).filter((i) => i && i.title && i.status !== 'done' && i.status !== 'dismissed');
export const isUpdate = (i: InboxItem) => i.kind === 'update';
/** Needs Randy now (open or answered); replied ones wait on the daily check, updates need nothing. */
export const needsYou = (items: InboxItem[]) => items.filter((i) => !isUpdate(i) && i.status !== 'replied');
/** Updates not read yet (ones he asked to change wait on the daily check). */
export const newUpdates = (items: InboxItem[]) => items.filter((i) => isUpdate(i) && i.status !== 'replied');

/** "Needs you · 2 to confirm · 7 updates"; only the parts that apply. */
export function inboxHeadline(items: InboxItem[]): string {
  const need = needsYou(items).length;
  const upd = newUpdates(items).length;
  const updates = `${upd} ${upd === 1 ? 'update' : 'updates'}`;
  if (need) return `Needs you · ${need} to confirm${upd ? ` · ${updates}` : ''}`;
  if (upd) return `Updates · ${upd} new`;
  return `Needs you · ${items.length} waiting on the daily check`;
}

function put(next: InboxStore) {
  writeSaved(INBOX_KEY, next);
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(EVENT));
}

/** Save Randy's answer; the next daily check reads it and acts on it. Empty text takes the reply back. */
export function replyToInbox(id: string, text: string) {
  const s = loadFor([id]);
  if (!s[id]) return;
  const at = new Date().toISOString();
  const reply = text.trim();
  put({ ...s, [id]: reply ? { ...s[id], reply, repliedAt: at, status: 'replied', at } : { ...s[id], reply: undefined, repliedAt: undefined, status: undefined, at } });
}

export function setInboxStatus(ids: string[], status: InboxItem['status']) {
  const s = loadFor(ids);
  const at = new Date().toISOString();
  const next = { ...s };
  for (const id of ids) if (next[id]) next[id] = { ...next[id], status, at };
  put(next);
}

/** A finding made into a task: it leaves the list as handled (status done) and remembers where the task went. */
export function markInboxTasked(id: string, where: string) {
  const s = loadFor([id]);
  if (!s[id]) return;
  const at = new Date().toISOString();
  put({ ...s, [id]: { ...s[id], status: 'done', task: { where, at }, at } });
}

/** Every update by the day it was made, newest day first; read ones and ones made into tasks stay (Daily Updates log). */
export function updateDays(s: InboxStore): { day: string; items: InboxItem[] }[] {
  const days = new Map<string, InboxItem[]>();
  for (const i of Object.values(s)) {
    if (!i?.title || !isUpdate(i)) continue;
    const day = i.run || '';
    days.set(day, [...(days.get(day) || []), i]);
  }
  return [...days].sort(([a], [b]) => b.localeCompare(a)).map(([day, items]) => ({ day, items }));
}

/** Verbs an update title can start with: the daily check's, plus the Money Watch feed's ("Failed: Acme Insurance"). */
const UPDATE_VERBS = [...new Set(['Added', 'Changed', 'Paid', ...FEED_VERBS])];
export const UPDATE_VERB_RE = new RegExp(`^(${UPDATE_VERBS.join('|')}): `); // plain words only, nothing to escape

/** "Added: Four+ subscription" → { verb: 'Added', name: 'Four+ subscription' } */
export function splitUpdateTitle(title: string): { verb?: string; name: string } {
  const m = new RegExp(`${UPDATE_VERB_RE.source}(.+)$`).exec(title);
  return m ? { verb: m[1], name: m[2] } : { name: title };
}

/** The store without bills someone else pays (lib/notMine.ts): kept in the cloud, never shown or counted. */
export const shownInbox = (s: InboxStore): InboxStore => Object.fromEntries(Object.entries(s).filter(([, i]) => !(i && isNotMineInbox(i))));

export function useInboxStore(): InboxStore {
  const [s, setS] = useState<InboxStore>(() => shownInbox(loadInboxWithFeed()));
  useEffect(() => {
    const on = () => setS(shownInbox(loadInboxWithFeed()));
    window.addEventListener(EVENT, on);
    window.addEventListener(MONEY_FEED_EVENT, on);
    window.addEventListener('lifehub:synced', on);
    const t = window.setTimeout(on, 0);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener(EVENT, on);
      window.removeEventListener(MONEY_FEED_EVENT, on);
      window.removeEventListener('lifehub:synced', on);
    };
  }, []);
  return s;
}

export const useInbox = (): InboxItem[] => openInbox(useInboxStore());
