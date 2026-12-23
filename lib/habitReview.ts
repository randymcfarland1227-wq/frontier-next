/**
 * "Mark for review" on habits (Randy, 2026-12-23): right-click / long-press a habit, mark it for review with a
 * note ("needs to change interval or title"), and it waits on a list in the next weekly review (Why › Logs, on
 * the Logs page and inside any weekly guided log). The only sign on the habit itself is a small yellow dot on
 * its title line. "Reviewed" takes the mark off.
 *
 * Saved in money meta as `review:habit:<habit id>` (cloud-synced, newest change wins), like Deciding's
 * `decide:` marks, so it works on every device with no Worker change. The habit id is TickTick's own id
 * without the feed's `habit-` prefix or `::date` suffix, so the mark stays put day to day.
 * Nothing here changes the habit in TickTick.
 */

import { useCallback } from 'react';
import { setMeta, useMoneyMeta, type MetaEntry, type MoneyMeta } from './moneyMeta';

const PREFIX = 'review:habit:';
export const OPEN_HABIT_REVIEW_EVENT = 'lifehub:open-habit-review';
/** The yellow dot after a marked habit's title (app/globals.css). */
export const REVIEW_DOT_CLASS = 'lh-review-dot';

/** TickTick habit id as it shows in the feed (`habit-<id>`, `habit-<id>::2026-12-23`) → its bare id. */
export const habitBaseId = (id: string) => id.replace(/^ticktick:/, '').replace(/^habit-/, '').split('::')[0];
export const habitReviewKey = (id: string) => PREFIX + habitBaseId(id);

export type HabitReview = { key: string; habitId: string; title: string; note: string; markedOn: string };

const todayKey = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

function reviewOf(meta: MoneyMeta, id: string): HabitReview | undefined {
  const key = habitReviewKey(id);
  const e: MetaEntry | undefined = meta[key];
  if (!e || e.gone || !e.habitReview) return undefined;
  return { key, habitId: key.slice(PREFIX.length), title: e.name || 'Habit', note: e.note || '', markedOn: e.markedOn || '' };
}

/** Every habit waiting for the weekly review, oldest mark first. */
export function habitReviews(meta: MoneyMeta): HabitReview[] {
  return Object.keys(meta)
    .filter(k => k.startsWith(PREFIX))
    .map(k => reviewOf(meta, k.slice(PREFIX.length)))
    .filter((r): r is HabitReview => Boolean(r))
    .sort((a, b) => a.markedOn.localeCompare(b.markedOn) || a.title.localeCompare(b.title));
}

/** Mark it (or change the note on an existing mark). */
export function markHabitForReview(id: string, title: string, note: string, markedOn?: string) {
  setMeta(habitReviewKey(id), { habitReview: true, name: title.trim(), note: note.trim(), markedOn: markedOn || todayKey(), gone: undefined });
}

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
  return { get, menuItems, all: habitReviews(meta) };
}
