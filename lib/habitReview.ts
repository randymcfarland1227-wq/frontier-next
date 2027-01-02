/**
 * "Mark for review" on habits (Randy, 2026-12-23): right-click / long-press a habit, mark it for review with a
 * note ("needs to change interval or title"), and it waits in the next round of the right Why › Logs log (Randy,
 * Jan 2 2027: "that should automatically go to the correct log"). The log goes by the habit's type: Marvel habits
 * → Marvel Review, creative habits → Music Month Review, every other habit → Personal Check In (its "Routines
 * check in" part). He can move a mark to another log in the note pop-out. The Logs page lists them all. The only sign on the habit itself is a small yellow dot on
 * its title line. "Reviewed" takes the mark off.
 *
 * Saved in money meta as `review:habit:<habit id>` (cloud-synced, newest change wins), like Deciding's
 * `decide:` marks, so it works on every device with no Worker change. The habit id is TickTick's own id
 * without the feed's `habit-` prefix or `::date` suffix, so the mark stays put day to day.
 * Nothing here changes the habit in TickTick.
 */

import { useCallback } from 'react';
import { setMeta, useMoneyMeta, type MetaEntry, type MoneyMeta } from './moneyMeta';
import { habitTypeOf } from './habitTypes';

const PREFIX = 'review:habit:';
export const OPEN_HABIT_REVIEW_EVENT = 'lifehub:open-habit-review';
/** The yellow dot after a marked habit's title (app/globals.css). */
export const REVIEW_DOT_CLASS = 'lh-review-dot';

/** TickTick habit id as it shows in the feed (`habit-<id>`, `habit-<id>::2026-12-23`) → its bare id. */
export const habitBaseId = (id: string) => id.replace(/^ticktick:/, '').replace(/^habit-/, '').split('::')[0];
export const habitReviewKey = (id: string) => PREFIX + habitBaseId(id);

/** `log` = the LOG_DEFS id of the log it's reviewed in; `logPicked` = he chose it (not the type's default). */
export type HabitReview = { key: string; habitId: string; title: string; note: string; markedOn: string; log: string; logPicked: boolean };

/** Where a habit's review mark goes when he hasn't picked a log: by its habit type. */
export function reviewLogOf(habitId: string, title: string, meta: MoneyMeta): string {
  const type = habitTypeOf(`habit-${habitBaseId(habitId)}`, title, meta);
  return type === 'marvel' ? 'marvel-review' : type === 'creative' ? 'music-month' : 'personal-check-in';
}

const todayKey = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

function reviewOf(meta: MoneyMeta, id: string): HabitReview | undefined {
  const key = habitReviewKey(id);
  const e: MetaEntry | undefined = meta[key];
  if (!e || e.gone || !e.habitReview) return undefined;
  const habitId = key.slice(PREFIX.length);
  const title = e.name || 'Habit';
  const picked = typeof e.reviewLog === 'string' && e.reviewLog ? e.reviewLog : '';
  return { key, habitId, title, note: e.note || '', markedOn: e.markedOn || '', log: picked || reviewLogOf(habitId, title, meta), logPicked: Boolean(picked) };
}

/** Every habit waiting for the weekly review, oldest mark first. */
export function habitReviews(meta: MoneyMeta): HabitReview[] {
  return Object.keys(meta)
    .filter(k => k.startsWith(PREFIX))
    .map(k => reviewOf(meta, k.slice(PREFIX.length)))
    .filter((r): r is HabitReview => Boolean(r))
    .sort((a, b) => a.markedOn.localeCompare(b.markedOn) || a.title.localeCompare(b.title));
}

/** Mark it (or change the note on an existing mark). `log` = the log he picked ('' = the habit type's log). */
export function markHabitForReview(id: string, title: string, note: string, markedOn?: string, log?: string) {
  setMeta(habitReviewKey(id), { habitReview: true, name: title.trim(), note: note.trim(), markedOn: markedOn || todayKey(), reviewLog: log || undefined, gone: undefined });
}

/** The marks waiting in one log's round. */
export const reviewsForLog = (all: HabitReview[], logId: string | undefined) => (logId ? all.filter((r) => r.log === logId) : []);

/** Reviewed, or changed your mind: the mark comes off (the removal syncs). */
export function clearHabitReview(id: string) {
  setMeta(habitReviewKey(id), { gone: true });
}

/** Opens the note pop-out (HabitReviewHost) for one habit. */
export function openHabitReview(id: string, title: string) {
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(OPEN_HABIT_REVIEW_EVENT, { detail: { id: habitBaseId(id), title } }));
}

export type HabitReviewMenuItem = { label: string; onSelect: () => void };

export function useHabitReview() {
  const { meta } = useMoneyMeta();
  const get = useCallback((id: string | undefined) => (id ? reviewOf(meta, id) : undefined), [meta]);
  /** Right-click menu lines: "Mark for review…", or "Edit review note…" + "Clear review mark" once it's marked. */
  const menuItems = useCallback(
    (id: string, title: string): HabitReviewMenuItem[] =>
      reviewOf(meta, id)
        ? [
            { label: 'Edit review note…', onSelect: () => openHabitReview(id, title) },
            { label: 'Clear review mark', onSelect: () => clearHabitReview(id) },
          ]
        : [{ label: 'Mark for review…', onSelect: () => openHabitReview(id, title) }],
    [meta],
  );
  const logFor = useCallback((id: string, title: string) => reviewLogOf(habitBaseId(id), title, meta), [meta]);
  return { get, menuItems, logFor, all: habitReviews(meta) };
}
