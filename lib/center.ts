/**
 * Center (Home › Today view): where Randy stands in each part of life, one reading per chakra, on a
 * figure drawn in light. Pure data only; app/components/CenterView.tsx draws it. Never writes.
 *
 * Each part of life is read from the place it lives in Life Hub, not from Balance or the Review
 * backlog (completions still waiting to be sorted would make those readings wrong):
 *   - TickTick habits: check-ins in the completion log, matched by habit, grouped by what they're for
 *   - Goals hub goals and their latest bi-weekly review (Why page)
 *   - Short-term focus cards (Right now / Next few weeks)
 *   - Bills (overdue and due soon)
 *   - Why › Being reflections (which are due)
 *
 * One scale for everything: each signal is Blocked, Low, Steady or Open (0–3). A chakra's reading is
 * the average of its signals, held at Low or below while any one of them is Blocked.
 */
import type { CompletionLedger } from './completions';
import { dayKey, habitDueOn, type HabitSchedule } from './energy';
import type { Goal } from './goals';
import type { BillDue } from './schedule';
import { isRealCompletion } from './syncState';

export type ChakraId = 'crown' | 'eye' | 'throat' | 'heart' | 'solar' | 'sacral' | 'root';

export type Chakra = {
  name: string;
  /** What it stands for, in a few words */
  theme: string;
  /** The part of life it reads */
  area: string;
  color: string;
  /** Height on the figure, as a share of its height from the top of the head */
  y: number;
  petals: number;
  /** Which column its reading sits in (they alternate, so the light threads never cross) */
  side: 'l' | 'r';
};

export const CHAKRAS: Record<ChakraId, Chakra> = {
  crown: { name: 'Crown', theme: 'Purpose & spirit', area: 'Goals & direction', color: '#b47aff', y: 0.006, petals: 12, side: 'l' },
  eye: { name: 'Third eye', theme: 'Insight & clarity', area: 'Mind', color: '#6f6bff', y: 0.05, petals: 2, side: 'r' },
  throat: { name: 'Throat', theme: 'Voice & expression', area: 'Music & creative work', color: '#35a9ff', y: 0.135, petals: 16, side: 'l' },
  heart: { name: 'Heart', theme: 'Love & connection', area: 'People & Marvel', color: '#33d17f', y: 0.235, petals: 12, side: 'r' },
  solar: { name: 'Solar plexus', theme: 'Will & drive', area: 'Focus & ambition', color: '#ffd23a', y: 0.32, petals: 10, side: 'l' },
  sacral: { name: 'Sacral', theme: 'Feeling & nourishment', area: 'Body & self-care', color: '#ff8a2a', y: 0.41, petals: 6, side: 'r' },
  root: { name: 'Root', theme: 'Safety & foundation', area: 'Money & home', color: '#ff4a3d', y: 0.485, petals: 4, side: 'l' },
};
/** Top of the head to the base of the spine */
export const CHAKRA_ORDER: ChakraId[] = ['crown', 'eye', 'throat', 'heart', 'solar', 'sacral', 'root'];

export type Level = 0 | 1 | 2 | 3;
export const LEVEL_NAME: Record<Level, string> = { 0: 'Blocked', 1: 'Low', 2: 'Steady', 3: 'Open' };

export type Signal = {
  /** What's read, e.g. "Bills", "Home upkeep" */
  label: string;
  /** Where it stands, e.g. "3 overdue · $412" */
  text: string;
  /** null = nothing to read yet: shown, not counted */
  level: Level | null;
  /** The one step that would lift this signal */
  todo?: string;
};

export type Reading = {
  id: ChakraId;
  chakra: ChakraId;
  side: 'l' | 'r';
  dx: number;
  dy: number;
  /** null = none of its signals has anything to read yet */
  state: Level | null;
  signals: Signal[];
  /** One next step, from its weakest signal */
  todo: string;
  /** Brightness for the drawing (about 20–110) */
  level: number;
};

/** Habit groups: which chakra each kind of habit feeds. First match wins, so Marvel's walk is Marvel care. */
export const HABIT_GROUPS: Array<{ id: string; chakra: ChakraId; label: string; words: string[] }> = [
  { id: 'marvel', chakra: 'heart', label: 'Marvel care', words: ['marvel'] },
  { id: 'practice', chakra: 'throat', label: 'Practice', words: ['vocal', 'creative', 'tinker', 'guitar', 'production', 'song', 'music'] },
  { id: 'mind', chakra: 'eye', label: 'Mind practice', words: ['healthy mind', 'journal', 'read', 'meditat', 'self discovery', 'smile'] },
  { id: 'home', chakra: 'root', label: 'Home upkeep', words: ['vacuum', 'wipe', 'clean', 'kitchen', 'laundry', 'dishes', 'trash'] },
  { id: 'care', chakra: 'sacral', label: 'Grooming', words: ['face', 'moistur', 'shower', 'bath', 'teeth', 'shav', 'skin'] },
  { id: 'fuel', chakra: 'sacral', label: 'Fuel & rest', words: ['water', 'fruit', 'vegetable', 'medicine', 'vitamin', 'creatine', 'supplement', 'protein', 'meal', 'macro', 'recovery', 'rest', 'sleep'] },
  { id: 'move', chakra: 'sacral', label: 'Movement', words: ['gym', 'cardio', 'abdominal', 'active pt', 'movement', 'stretch', 'walk', 'run', 'workout'] },
];

export function habitGroupOf(title: string): string | undefined {
  const t = title.toLowerCase();
  return HABIT_GROUPS.find((g) => g.words.some((w) => t.includes(w)))?.id;
}

/** Goals hub category (or area) → chakra. Work and ventures have no Goals hub category yet. */
const GOAL_CHAKRA: Record<string, ChakraId> = {
  financial: 'root', upkeep: 'root', physical: 'sacral', connection: 'heart', spiritual: 'throat', mental: 'eye',
  money: 'root', home: 'root', body: 'sacral', marvel: 'heart', creative: 'throat', self: 'eye', work: 'solar', venture: 'solar',
};
export const goalChakra = (g: Goal): ChakraId | undefined => GOAL_CHAKRA[g.categoryId] || (g.focusAreaId ? GOAL_CHAKRA[g.focusAreaId] : undefined);

/** A short-term focus card, as Center needs it. `now` = on the Right now list. */
export type FocusCard = { title: string; date?: string; at?: string; added?: string; since?: string; now: boolean };

export type CenterInput = {
  ledger: CompletionLedger;
  habits: HabitSchedule[] | null;
  goals: Goal[];
  /** Overdue bills, the most important first */
  overdue: BillDue[];
  bills: BillDue[];
  /** Open short-term focus cards (projects left out) */
  focus: FocusCard[];
  /** Why › Being reflections that keep a rhythm: how many, and the titles of the ones due now */
  reflections: { total: number; due: string[] };
  now?: Date;
};

const DAY = 86400000;
const money = (n: number) => `$${Math.round(n).toLocaleString('en-US')}`;
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const fromShare = (s: number): Level => (s >= 0.75 ? 3 : s >= 0.5 ? 2 : s >= 0.25 ? 1 : 0);
const parseDay = (iso: string) => new Date(`${iso.slice(0, 10)}T12:00:00`);
const shortDate = (iso: string) => parseDay(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
const weekday = (iso: string) => parseDay(iso).toLocaleDateString('en-US', { weekday: 'long' });
const quote = (s: string) => `“${s.trim()}”`;
const bareHabitId = (id: string) => id.replace(/^habit-/, '').split('::')[0];

export type HabitWeek = { id: string; title: string; due: number; done: number };

/**
 * Each habit's last 7 days: the 6 days before today plus today (today only counts once it's done,
 * so an evening habit isn't a miss at noon). A check-in on a day it wasn't due still counts.
 */
export function habitWeeks(habits: HabitSchedule[], ledger: CompletionLedger, now = new Date()): HabitWeek[] {
  const today = dayKey(now);
  const days = Array.from({ length: 7 }, (_, i) => new Date(now.getFullYear(), now.getMonth(), now.getDate() - (6 - i), 12));
  const doneOn = new Map<string, Set<string>>();
  for (const e of Object.values(ledger.entries)) {
    if (e.source !== 'ticktick' || !isRealCompletion(e) || !e.taskId?.startsWith('habit-')) continue;
    if (e.reopenedAt && e.reopenedAt >= e.completedAt) continue;
    const id = bareHabitId(e.taskId);
    if (!doneOn.has(id)) doneOn.set(id, new Set());
    doneOn.get(id)!.add(dayKey(new Date(e.completedAt)));
  }
  return habits
    .filter((h) => h.title)
    .map((h) => {
      const id = bareHabitId(h.id);
      const hits = doneOn.get(id) || new Set<string>();
      let due = 0;
      let done = 0;
      for (const d of days) {
        const k = dayKey(d);
        const hit = hits.has(k);
        if (hit) done++;
        if (hit || (k !== today && habitDueOn(h, d))) due++;
      }
      return { id, title: h.title!, due, done };
    });
}

function habitSignal(label: string, weeks: HabitWeek[]): Signal {
  const due = weeks.reduce((s, w) => s + w.due, 0);
  const done = weeks.reduce((s, w) => s + w.done, 0);
  if (!due) return { label, text: weeks.length ? 'None due this week' : 'No habits here yet', level: null };
  const miss = weeks.filter((w) => w.due > w.done).sort((a, b) => b.due - b.done - (a.due - a.done))[0];
  return {
    label,
    text: `${done} of ${due} check-ins this week`,
    level: fromShare(done / due),
    todo: miss ? `Make room for ${quote(miss.title)} (done ${miss.done} of ${miss.due} days this week)` : undefined,
  };
}

const MOMENTUM: Record<string, Level> = { 'on track': 3, slipping: 1, stalled: 0 };
const momentumOf = (g: Goal): Level | undefined => MOMENTUM[String(g.review?.momentum || '').toLowerCase()];

function goalSignal(goals: Goal[], label = 'Goals'): Signal | null {
  if (!goals.length) return null;
  const rated = goals.filter((g) => momentumOf(g) !== undefined);
  if (!rated.length) return { label, text: `${plural(goals.length, 'goal')}, not reviewed yet`, level: null, todo: 'Rate these goals in your next Goals hub review' };
  const on = rated.filter((g) => momentumOf(g) === 3);
  const worst = [...rated].sort((a, b) => momentumOf(a)! - momentumOf(b)!)[0];
  const mean = rated.reduce((s, g) => s + momentumOf(g)!, 0) / rated.length;
  return {
    label,
    text: `${on.length} of ${rated.length} on track`,
    level: Math.round(mean) as Level,
    todo: momentumOf(worst)! < 3 ? `Give ${quote(worst.title)} one step this week (it's ${String(worst.review!.momentum).toLowerCase()})` : undefined,
  };
}

function billSignal(overdue: BillDue[], bills: BillDue[]): Signal {
  if (overdue.length) {
    const sum = overdue.reduce((s, d) => s + (d.bill.amount || 0), 0);
    const first = overdue[0];
    return {
      label: 'Bills',
      text: `${overdue.length} overdue${sum ? ` · ${money(sum)}` : ''}`,
      level: overdue.length >= 2 ? 0 : 1,
      todo: `Pay or plan ${quote(first.bill.name)} (it was due ${shortDate(first.orig || first.due)})`,
    };
  }
  const soon = bills.filter((d) => d.days >= 0 && d.days <= 7 && !d.skipped && !d.bill.autopay).sort((a, b) => a.days - b.days);
  if (!soon.length) return { label: 'Bills', text: 'None overdue or due this week', level: 3 };
  const sum = soon.reduce((s, d) => s + (d.bill.amount || 0), 0);
  const when = soon[0].days === 0 ? 'today' : soon[0].days === 1 ? 'tomorrow' : weekday(soon[0].due);
  return {
    label: 'Bills',
    text: `None overdue · ${soon.length} due this week${sum ? ` (${money(sum)})` : ''}`,
    level: soon[0].days <= 3 ? 2 : 3,
    todo: `${quote(soon[0].bill.name)} is due ${when}`,
  };
}

function focusSignals(cards: FocusCard[], now: Date): Signal[] {
  if (!cards.length) return [{ label: 'Focus cards', text: 'Nothing in focus right now', level: null, todo: 'Pick one thing to focus on in Short-term focus' }];
  const today = dayKey(now);
  const dated = cards.filter((c) => c.date).sort((a, b) => a.date!.localeCompare(b.date!));
  const past = dated.filter((c) => c.date! < today);
  const soonDay = dayKey(new Date(now.getTime() + 3 * DAY));
  const soon = dated.filter((c) => c.date! >= today && c.date! <= soonDay);
  const its = (n: number) => (n === 1 ? 'its' : 'their');
  const onTime: Signal = past.length
    ? {
        label: 'On time',
        text: `${past.length} of ${plural(cards.length, 'card')} past ${its(past.length)} date`,
        level: past.length >= 2 ? 0 : 1,
        todo: `Finish or re-date ${quote(past[0].title)} (it was set for ${shortDate(past[0].date!)})`,
      }
    : {
        label: 'On time',
        text: `${plural(cards.length, 'card')}, none past ${its(cards.length)} date`,
        level: soon.length ? 2 : 3,
        todo: soon.length ? `${quote(soon[0].title)} is set for ${shortDate(soon[0].date!)}` : undefined,
      };
  // Moving: Right now cards changed in the last 7 days.
  const touched = (c: FocusCard) => c.at || c.added || c.since;
  const known = cards.filter((c) => c.now && touched(c) && !Number.isNaN(Date.parse(touched(c)!)));
  if (!known.length) return [onTime];
  const since = now.getTime() - 7 * DAY;
  const moved = known.filter((c) => Date.parse(touched(c)!) >= since);
  const stale = known.filter((c) => Date.parse(touched(c)!) < since).sort((a, b) => Date.parse(touched(a)!) - Date.parse(touched(b)!))[0];
  const idle = stale ? Math.floor((now.getTime() - Date.parse(touched(stale)!)) / DAY) : 0;
  return [
    onTime,
    {
      label: 'Moving',
      text: `${moved.length} of ${known.length} Right now ${known.length === 1 ? 'card' : 'cards'} touched this week`,
      level: fromShare(moved.length / known.length),
      todo: stale ? `Pick ${quote(stale.title)} back up (untouched for ${idle} days)` : undefined,
    },
  ];
}

function reflectionSignal(r: CenterInput['reflections']): Signal | null {
  if (!r.total) return null;
  const n = r.due.length;
  return {
    label: 'Reflections',
    text: n ? `${n} of ${r.total} due` : 'All caught up',
    level: n === 0 ? 3 : n === 1 ? 2 : n <= 3 ? 1 : 0,
    todo: n ? `Sit with ${quote(r.due[0])} on the Why page (it's due)` : undefined,
  };
}

function reviewSignal(goals: Goal[], now: Date): Signal | null {
  if (!goals.length) return null;
  const dates = goals.map((g) => g.review?.date).filter((d): d is string => !!d && !Number.isNaN(Date.parse(d))).sort();
  if (!dates.length) return { label: 'Reviews', text: 'No goals review yet', level: null, todo: 'Do a Goals hub review to rate how each goal is moving' };
  const last = dates[dates.length - 1];
  const ago = Math.max(0, Math.floor((now.getTime() - parseDay(last).getTime()) / DAY));
  return {
    label: 'Reviews',
    text: `Last review ${shortDate(last)} (${ago === 0 ? 'today' : `${plural(ago, 'day')} ago`})`,
    level: ago <= 16 ? 3 : ago <= 24 ? 2 : ago <= 40 ? 1 : 0,
    todo: ago > 14 ? `Do your bi-weekly goals review (last one ${shortDate(last)})` : undefined,
  };
}

const DRAW_LEVEL: Record<Level, number> = { 0: 22, 1: 48, 2: 82, 3: 108 };

/** The chakra's state: the average of its signals, held at Low or below while any one is Blocked. */
export function chakraState(signals: Signal[]): Level | null {
  const scored = signals.map((s) => s.level).filter((l): l is Level => l !== null);
  if (!scored.length) return null;
  // Leans down: 2.5 reads Steady, not Open, so Open means nearly every signal is open.
  const mean = Math.floor(scored.reduce((s, l) => s + l, 0) / scored.length + 0.25) as Level;
  return scored.includes(0) ? (Math.min(mean, 1) as Level) : mean;
}

export function buildCenter(input: CenterInput): Reading[] {
  const { ledger, habits, goals, overdue, bills, focus, reflections, now = new Date() } = input;
  const weeks = habitWeeks(habits || [], ledger, now);
  const group = (id: string) => habitSignal(HABIT_GROUPS.find((g) => g.id === id)!.label, weeks.filter((w) => habitGroupOf(w.title) === id));
  const active = goals.filter((g) => g.status === 'active');
  const goalsOf = (c: ChakraId) => goalSignal(active.filter((g) => goalChakra(g) === c));
  const signals: Record<ChakraId, Array<Signal | null>> = {
    crown: [goalSignal(active, 'All goals'), reviewSignal(active, now)],
    eye: [group('mind'), reflectionSignal(reflections), goalsOf('eye')],
    throat: [group('practice'), goalsOf('throat')],
    heart: [group('marvel'), goalsOf('heart')],
    solar: [...focusSignals(focus, now), goalsOf('solar')],
    sacral: [group('care'), group('fuel'), group('move'), goalsOf('sacral')],
    root: [billSignal(overdue, bills), group('home'), goalsOf('root')],
  };
  return CHAKRA_ORDER.map((id) => {
    const list = signals[id].filter((s): s is Signal => !!s);
    const state = chakraState(list);
    // The step that lifts the weakest scored signal (the first one listed on a tie).
    const weakest = list.filter((s) => s.level !== null && s.level < 3 && s.todo).sort((a, b) => a.level! - b.level!)[0];
    const todo = weakest?.todo || list.find((s) => s.level === null && s.todo)?.todo || (state === 3 ? 'Nothing needs you here. Keep it going.' : '');
    return { id, chakra: id, side: CHAKRAS[id].side, dx: 0, dy: 0, state, signals: list, todo, level: state === null ? 34 : DRAW_LEVEL[state] };
  });
}

/** "4 of 7 are open or steady. Root needs you most. Bills: 3 overdue · $412." */
export function centerSummary(readings: Reading[]): string {
  const read = readings.filter((r) => r.state !== null);
  if (!read.length) return 'Nothing to read yet. Center fills in as your habits, goals and focus cards load.';
  const good = read.filter((r) => r.state! >= 2).length;
  // Lowest first; on a tie, the one nearer the root (the foundation comes first).
  const worst = [...read].sort((a, b) => a.state! - b.state! || CHAKRA_ORDER.indexOf(b.id) - CHAKRA_ORDER.indexOf(a.id))[0];
  let tail = '';
  if (worst.state! <= 1) {
    const s = worst.signals.filter((x) => x.level !== null).sort((a, b) => a.level! - b.level!)[0];
    tail = ` ${CHAKRAS[worst.id].name} needs you most. ${s.label}: ${s.text}.`;
  }
  return `${good} of ${read.length} are open or steady.${tail}`;
}
