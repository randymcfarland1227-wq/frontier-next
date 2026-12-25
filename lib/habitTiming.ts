/**
 * Heads-up for timed habits (Randy, 2026-12-15): some habits only work at a certain time, like the
 * weigh-in first thing before food. TickTick holds the schedule (which days) but mostly not the time,
 * so Life Hub keeps a small "when" for those habits here and shows them the night before and that
 * morning, before the moment has passed.
 *
 * Times come from, in order: Randy's own edit on this device, a TickTick reminder on the habit (once
 * the Worker passes reminders through), then the starting times below. Pure functions apart from the
 * saved edits, so tests can call headsUp() with a fixed clock.
 */

import { dayKey, habitDueOn, type HabitSchedule } from './energy';
import type { CompletionLedger } from './completions';
import { readSaved, writeSaved } from './storage';

export type HabitTiming = {
  /** Do it by this time, "HH:MM" 24-hour. */
  by?: string;
  /** A short "how", e.g. "before food" or "in daylight". */
  cue?: string;
  /** Off: don't show this habit in the heads-up. */
  off?: boolean;
};

export const HABIT_TIMING_KEY = 'lifehub-habit-timing';
export const HABIT_TIMING_EVENT = 'lifehub:habit-timing';

/** Starting times. Weigh-in and waist are first thing before food, by 9 AM (Randy, Dec 15). */
export const DEFAULT_TIMING: Record<string, HabitTiming> = {
  '6afc0f8e8f087a59c826d494': { by: '09:00', cue: 'First thing, after the bathroom, before food' }, // Weigh-in — Morning, Before Food
  '6afc0f928f08cf67d963cb7a': { by: '09:00', cue: 'Waist at the navel, before food' }, // Measure Belly (Waist at Navel)
  '6afc0f938f08eed2a016c3d9': { by: '16:00', cue: 'In daylight, same spot and poses' }, // Progress Photos — Every 2 Weeks
};

/**
 * Habits Randy keeps out of the heads-up though they're under 4 days a week (Dec 15): they're steady
 * enough already. Healthy Minds sessions, vocal warm-ups, train/play with Marvel. Set times can show
 * one again.
 */
export const DEFAULT_HIDDEN = new Set([
  '69ceeea92fe4d102bc895b75', // Healthy Minds Session-Awareness
  '69cfffa0cac5d1026a8d8ebe', // Healthy Minds Session- Connection
  '69d0000b178891026a8d8efa', // Healthy Minds Session- Insight
  '69d00098154891026a8d8f64', // Healthy Minds Session — Purpose
  '69d0010c05f211026a8d9016', // Healthy Mind Sessions- Foundations
  '6a7e8b2d9a80983d7dae9e59', // Vocal Training / Warm-Ups
  '69d0150bb3b091026a8d97ce', // Train/Play with Marvel
]);

export const baseHabitId = (id: string) => id.replace(/^habit-/, '').split('::')[0];

/** Kept out of the heads-up: Randy's Hide in Set times, or one of the defaults above unless he showed it. */
export function isHidden(habitId: string, edits: Record<string, HabitTiming> = {}): boolean {
  const id = baseHabitId(habitId);
  const mine = edits[id];
  return mine && typeof mine.off === 'boolean' ? mine.off : DEFAULT_HIDDEN.has(id);
}

export function loadTimingEdits(): Record<string, HabitTiming> {
  return readSaved<Record<string, HabitTiming>>(HABIT_TIMING_KEY, {});
}

export function saveTimingEdit(habitId: string, timing: HabitTiming | null) {
  const all = { ...loadTimingEdits() };
  const id = baseHabitId(habitId);
  if (timing) all[id] = timing;
  else delete all[id];
  writeSaved(HABIT_TIMING_KEY, all);
  window.dispatchEvent(new Event(HABIT_TIMING_EVENT));
}

type ScheduleWithReminders = HabitSchedule & { reminders?: unknown };

/** The "when" for one habit, or null if it has no set time. */
export function timingFor(h: ScheduleWithReminders, edits: Record<string, HabitTiming> = {}): HabitTiming | null {
  const id = baseHabitId(h.id);
  const mine = edits[id];
  if (mine) return mine.off ? null : mine;
  const reminder = Array.isArray(h.reminders) ? h.reminders.map(String).find(r => /^\d{1,2}:\d{2}$/.test(r)) : undefined;
  const base = DEFAULT_TIMING[id];
  if (base) return reminder && !base.by ? { ...base, by: reminder } : base;
  return reminder ? { by: reminder } : null;
}

/** "9:00 AM" from "09:00". */
export function clockLabel(hhmm: string): string {
  const [h, m] = hhmm.split(':').map(Number);
  const d = new Date(2000, 0, 1, h, m || 0);
  return d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

export type HeadsUpItem = {
  id: string;
  title: string;
  /** A habit (checks in on TickTick) or a one-off task from one of the sites. */
  kind: 'habit' | 'task';
  /** Where a task comes from (site id), for completing it and its label. */
  source?: string;
  by?: string;
  cue?: string;
  /** Checked in already on the target day. */
  done: boolean;
  /** Its time has gone by today and it isn't done. */
  late: boolean;
};

/** A task as Life Hub has it, with the site it came from. */
export type HeadsUpTask = { source: string; task: { id: string; title: string; status?: string; due?: string; scheduled?: string; kind?: string } };

/**
 * Routine habits don't need a heads-up: Randy wants only what doesn't come round every day (Dec 15),
 * like the weigh-in. Every day, or four or more days a week (gym, Marvel care), counts as routine;
 * three days a week or less often (weigh-in, every 3 days, every 2 weeks) gets a heads-up.
 */
export function isNearlyDaily(h: HabitSchedule): boolean {
  const rule = Object.fromEntries(String(h.repeatRule || '').replace(/^RRULE:/, '').split(';').filter(Boolean).map(p => p.split('=')));
  const every = !rule.INTERVAL || rule.INTERVAL === '1';
  if (rule.FREQ === 'DAILY') return every;
  if (rule.FREQ === 'WEEKLY') return every && String(rule.BYDAY || '').split(',').filter(Boolean).length >= 4;
  return false;
}

export type HeadsUpEvent = { id: string; title: string; start: Date; allDay?: boolean };

export type HeadsUp = {
  /** 'tomorrow' once it's showing (habits all handled, or 11 PM), 'today' the rest of the time. */
  when: 'tomorrow' | 'today';
  /** Show it in Daily Rhythm: every habit today is handled, or it's 11 PM or later (until 6 AM). */
  show: boolean;
  day: Date;
  items: HeadsUpItem[];
  /** Early calendar events on that day (before noon), so the morning plan fits around them. */
  early: HeadsUpEvent[];
};

/** Randy, Dec 17: it comes on at 11 PM the night before (or sooner, once every habit today is handled). */
export const LATE_NIGHT = '23:00';
/** Randy, Dec 17: it goes away at 6 AM. Until then it's still the night before, for the day that has just started. */
export const SMALL_HOURS_END = 6;

/** 11 PM to 6 AM: the Bedtime button's hours in the heads-up. */
export function isBedtime(now: Date): boolean {
  const m = now.getHours() * 60 + now.getMinutes();
  return now.getHours() < SMALL_HOURS_END || m >= minutes(LATE_NIGHT);
}

const minutes = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + (m || 0);
};

function doneOn(ledger: CompletionLedger | undefined, habitId: string, day: string): boolean {
  if (!ledger) return false;
  const id = `habit-${baseHabitId(habitId)}`;
  return Object.values(ledger.entries).some(e =>
    e.source === 'ticktick' && e.taskId === id && dayKey(new Date(e.completedAt)) === day && (!e.reopenedAt || e.reopenedAt < e.completedAt),
  );
}

/**
 * Every habit due today is checked in or marked (skipped / not done) in TickTick. Randy's sign the
 * day is wrapped up (Dec 15): the heads-up for tomorrow pops up then, even before 5 PM.
 */
export function habitsAllHandled(
  schedule: HabitSchedule[] | null,
  ledger: CompletionLedger | undefined,
  now: Date,
  off: Record<string, unknown> = {},
): boolean {
  const due = (schedule || []).filter(h => h.title && habitDueOn(h, now));
  if (!due.length) return false;
  const key = dayKey(now);
  return due.every(h => Boolean(off[h.id]) || doneOn(ledger, h.id, key));
}

/** The day the heads-up last popped up on its own (once a day). */
export const HEADS_UP_POPPED_KEY = 'lifehub-heads-up-popped';
export const loadPopped = () => readSaved<string>(HEADS_UP_POPPED_KEY, '');
export const savePopped = (day: string) => writeSaved(HEADS_UP_POPPED_KEY, day);

/**
 * Randy, Dec 25: once he's read the heads-up in Daily Rhythm he can dismiss it. Saved as the day the
 * heads-up is for, so it stays gone for the rest of that night (until 6 AM) and the next night's comes back.
 */
export const HEADS_UP_DISMISSED_KEY = 'lifehub-heads-up-dismissed';
export const loadDismissed = () => readSaved<string>(HEADS_UP_DISMISSED_KEY, '');
export const saveDismissed = (day: string) => writeSaved(HEADS_UP_DISMISSED_KEY, day);

export function headsUp(
  schedule: ScheduleWithReminders[] | null,
  ledger: CompletionLedger | undefined,
  now: Date,
  opts: { edits?: Record<string, HabitTiming>; events?: HeadsUpEvent[]; off?: Record<string, unknown>; tasks?: HeadsUpTask[]; allHandled?: boolean } = {},
): HeadsUp {
  // Tomorrow once today's habits are all handled or from 11 PM; in the small hours it's still last night's.
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const small = now.getHours() < SMALL_HOURS_END;
  const evening = small || nowMin >= minutes(LATE_NIGHT) || Boolean(opts.allHandled);
  const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() + (evening && !small ? 1 : 0), 12);
  const key = dayKey(day);
  const items: HeadsUpItem[] = [];
  for (const h of schedule || []) {
    if (!h.title || isNearlyDaily(h) || !habitDueOn(h, day)) continue;
    if (isHidden(h.id, opts.edits)) continue;
    const t = timingFor(h, opts.edits || {}) || {};
    // Skipped / marked not done today (here or in TickTick): it's handled, leave it out.
    if (!evening && opts.off?.[h.id]) continue;
    const done = doneOn(ledger, h.id, key);
    const late = !evening && !done && Boolean(t.by) && nowMin > minutes(t.by!);
    items.push({ id: h.id, title: h.title, kind: 'habit', by: t.by, cue: t.cue, done, late });
  }
  // Tasks only for tomorrow: today's are already in Do today.
  if (evening) {
    for (const { source, task } of opts.tasks || []) {
      if (task.status === 'done' || task.kind === 'habit' || task.id.startsWith('habit-') || !task.title) continue;
      const when = task.scheduled || task.due;
      if (!when || when.slice(0, 10) !== key) continue;
      const clock = /T(\d{2}:\d{2})/.exec(when)?.[1];
      items.push({ id: task.id, title: task.title.trim(), kind: 'task', source, by: clock && clock !== '00:00' ? clock : undefined, done: false, late: false });
    }
  }
  // Timed first, then habits, then tasks.
  items.sort((a, b) => (a.by ? minutes(a.by) : 9999) - (b.by ? minutes(b.by) : 9999) || Number(a.kind === 'task') - Number(b.kind === 'task') || a.title.localeCompare(b.title));
  const early = (opts.events || [])
    .filter(e => !e.allDay && dayKey(e.start) === key && e.start.getHours() < 12 && (evening || e.start.getTime() > now.getTime()))
    .sort((a, b) => a.start.getTime() - b.start.getTime());
  return { when: evening ? 'tomorrow' : 'today', show: evening, day, items, early };
}

// ---------------------------------------------------------------------------
// Eating check: a looser way to answer the macros habit (Randy doesn't count calories strictly).

/** Hit Macros — 2,450 kcal · 205g Protein. */
export const MACROS_HABIT_ID = 'habit-6afc0f948f088035a8cda5f6';
export const EATING_KEY = 'lifehub-eating-check';
export const EATING_EVENT = 'lifehub:eating-check';

export type EatingAnswer = 'close' | 'over' | 'under' | 'unsure';
export const EATING_LABEL: Record<EatingAnswer, string> = {
  close: 'Close enough',
  over: 'A bit over',
  under: 'Under',
  unsure: 'Not sure',
};
/** Only "Close enough" checks the habit in on TickTick; the others are a note for Life Hub. */
export const EATING_COUNTS: Record<EatingAnswer, boolean> = { close: true, over: false, under: false, unsure: false };

type EatingLog = Record<string, EatingAnswer>;

export function loadEating(): EatingLog {
  return readSaved<EatingLog>(EATING_KEY, {});
}

export function saveEating(day: string, answer: EatingAnswer | null) {
  const all = { ...loadEating() };
  if (answer) all[day] = answer;
  else delete all[day];
  // Keep about two months.
  const keys = Object.keys(all).sort();
  for (const k of keys.slice(0, Math.max(0, keys.length - 60))) delete all[k];
  writeSaved(EATING_KEY, all);
  window.dispatchEvent(new Event(EATING_EVENT));
}
