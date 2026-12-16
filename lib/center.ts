/**
 * Center (Home › Today view): where Randy stands in each part of life, one reading per chakra, on a
 * figure drawn in light. Pure data only; app/components/CenterView.tsx draws it. Never writes.
 *
 * Each part of life is read from the place it lives in Life Hub, not from Balance or the Review
 * backlog (completions still waiting to be sorted would make those readings wrong):
 *   - Goals hub goals and their latest bi-weekly review
 *   - Short-term focus cards and Active pursuits (Venture Lab ideas marked active or building)
 *   - Bills (overdue and due soon)
 *   - TickTick habits, grouped by what they're for (self-care is read as groups, never habit by habit)
 *   - Why › Being reflections (which are due)
 *
 * One scale for everything: each part is Blocked, Low, Steady or Open (0–3). A chakra's reading is
 * the average of its parts, leaning down, and held at Low while any part is Blocked. What's shown is
 * plain words and names; the numbers only set how brightly each light burns.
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
  /** One plain sentence: what this chakra holds in Randy's life */
  means: string;
  color: string;
  /** Height on the figure, as a share of its height from the top of the head */
  y: number;
  petals: number;
  /** Which side its label sits on (they alternate, so the light threads never cross) */
  side: 'l' | 'r';
};

export const CHAKRAS: Record<ChakraId, Chakra> = {
  crown: { name: 'Crown', theme: 'Purpose', area: 'Long-term goals', means: 'Your sense of purpose: the long-term goals you are living toward.', color: '#b47aff', y: 0.006, petals: 12, side: 'l' },
  eye: { name: 'Third eye', theme: 'Clarity', area: 'Mind & reflection', means: 'Seeing clearly: how you look after your mind and make time to reflect.', color: '#6f6bff', y: 0.05, petals: 2, side: 'r' },
  throat: { name: 'Throat', theme: 'Expression', area: 'Music & creative work', means: 'Your voice: music, practice and the creative work you put out.', color: '#35a9ff', y: 0.135, petals: 16, side: 'l' },
  heart: { name: 'Heart', theme: 'Connection', area: 'People & Marvel', means: 'Love and connection: Marvel, friends and family.', color: '#33d17f', y: 0.235, petals: 12, side: 'r' },
  solar: { name: 'Solar plexus', theme: 'Drive', area: 'Short-term focus & pursuits', means: 'Your drive: what you are pushing on right now, and the ventures you are building.', color: '#ffd23a', y: 0.32, petals: 10, side: 'l' },
  sacral: { name: 'Sacral', theme: 'Nourishment', area: 'Body & self-care', means: 'How you nourish and care for your body: grooming, food and rest, movement.', color: '#ff8a2a', y: 0.41, petals: 6, side: 'r' },
  root: { name: 'Root', theme: 'Safety', area: 'Money & home', means: 'The ground under you: bills, money and home.', color: '#ff4a3d', y: 0.485, petals: 4, side: 'l' },
};
/** Top of the head to the base of the spine */
export const CHAKRA_ORDER: ChakraId[] = ['crown', 'eye', 'throat', 'heart', 'solar', 'sacral', 'root'];

export type Level = 0 | 1 | 2 | 3;
export const LEVEL_NAME: Record<Level, string> = { 0: 'Blocked', 1: 'Low', 2: 'Steady', 3: 'Open' };

/** One named thing behind a part: a goal, a bill, a focus card, a pursuit, a reflection. */
export type Item = { title: string; note?: string; warn?: boolean };

export type Part = {
  /** What's read, e.g. "Bills", "Grooming", "Short-term focus" */
  label: string;
  /** Where it stands, in plain words */
  text: string;
  /** null = nothing to read yet: shown, not counted */
  level: Level | null;
  /** The named things behind it, most pressing first */
  items?: Item[];
  /** What's left out of items, e.g. "12 more on track" */
  more?: string;
  /** The one step that would lift this part */
  todo?: string;
};

export type Reading = {
  id: ChakraId;
  chakra: ChakraId;
  side: 'l' | 'r';
  dx: number;
  dy: number;
  /** null = none of its parts has anything to read yet */
  state: Level | null;
  parts: Part[];
  /** One short line for the label on the figure: its weakest part */
  headline: string;
  /** One next step, from its weakest part */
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
/** A Venture Lab idea marked active or building, and when its card was last touched (if known). */
export type PursuitCard = { title: string; status?: string; touched?: string };

export type CenterInput = {
  ledger: CompletionLedger;
  habits: HabitSchedule[] | null;
  goals: Goal[];
  /** Overdue bills, the most important first */
  overdue: BillDue[];
  bills: BillDue[];
  /** Open short-term focus cards (projects left out) */
  focus: FocusCard[];
  pursuits: PursuitCard[];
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
const daysSince = (iso: string, now: Date) => Math.floor((now.getTime() - Date.parse(iso)) / DAY);
/** Room for named things in one part before the rest is summed up */
const SHOW = 4;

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

const KEEPING: Record<Level, string> = { 3: 'Keeping up', 2: 'Mostly keeping up', 1: 'Slipping', 0: 'Dropped off' };

/**
 * A group of habits, read as one. Self-care stays a group (never habit by habit); `named` lists each
 * habit by name instead, for music practice, where each one is its own piece of the work.
 */
function habitPart(label: string, weeks: HabitWeek[], named = false): Part | null {
  if (!weeks.length) return null;
  const due = weeks.reduce((s, w) => s + w.due, 0);
  const done = weeks.reduce((s, w) => s + w.done, 0);
  if (!due) return { label, text: 'Nothing due this week', level: null };
  const level = fromShare(done / due);
  const miss = weeks.filter((w) => w.due > w.done).sort((a, b) => b.due - b.done - (a.due - a.done))[0];
  const items = named
    ? weeks
        .filter((w) => w.due)
        .map((w) => ({ w, l: fromShare(w.done / w.due) }))
        .sort((a, b) => a.l - b.l)
        .slice(0, SHOW)
        .map(({ w, l }) => ({ title: w.title, note: KEEPING[l], warn: l <= 1 }))
    : undefined;
  return { label, text: KEEPING[level], level, items, todo: miss && level < 3 ? `Make room for ${quote(miss.title)} this week` : undefined };
}

const MOMENTUM: Record<string, Level> = { 'on track': 3, slipping: 1, stalled: 0 };
const momentumOf = (g: Goal): Level | undefined => MOMENTUM[String(g.review?.momentum || '').toLowerCase()];
const MOVING: Record<Level, string> = { 3: 'On track', 2: 'Mostly on track', 1: 'Slipping', 0: 'Stalled' };
const goalNote = (g: Goal) => {
  const m = momentumOf(g);
  return m === undefined ? 'Not reviewed yet' : MOVING[m];
};

/** Goals in one chakra, by name, the ones that need you first. */
function goalPart(goals: Goal[], label = 'Goals', onlyNeeds = false): Part | null {
  if (!goals.length) return null;
  const rank = (g: Goal) => momentumOf(g) ?? 2;
  const sorted = [...goals].sort((a, b) => rank(a) - rank(b));
  const rated = goals.filter((g) => momentumOf(g) !== undefined);
  // Not on track: slipping and stalled first, then not reviewed yet.
  const needs = sorted.filter((g) => momentumOf(g) !== 3);
  const shown = (onlyNeeds && needs.length ? needs : sorted).slice(0, SHOW);
  const items = shown.map((g) => ({ title: g.title, note: goalNote(g), warn: (momentumOf(g) ?? 3) < 3 }));
  const left = goals.length - shown.length;
  const leftOnTrack = goals.filter((g) => momentumOf(g) === 3 && !shown.includes(g)).length;
  const more = left ? (leftOnTrack === left ? `${left} more on track` : `${left} more on the Goals page`) : undefined;
  if (!rated.length) return { label, text: 'Not reviewed yet', level: null, items, more, todo: 'Rate these goals in your next Goals review' };
  const level = Math.floor(rated.reduce((s, g) => s + momentumOf(g)!, 0) / rated.length + 0.25) as Level;
  const behind = rated.filter((g) => momentumOf(g)! < 3);
  const worst = behind.sort((a, b) => momentumOf(a)! - momentumOf(b)!)[0];
  return {
    label,
    text: behind.length ? `${plural(behind.length, 'needs', 'need')} attention` : 'All on track',
    level,
    items,
    more,
    todo: worst ? `Give ${quote(worst.title)} one step this week` : undefined,
  };
}

function billPart(overdue: BillDue[], bills: BillDue[]): Part {
  const soon = bills.filter((d) => d.days >= 0 && d.days <= 7 && !d.skipped && !d.bill.autopay).sort((a, b) => a.days - b.days);
  const when = (d: BillDue) => (d.days === 0 ? 'today' : d.days === 1 ? 'tomorrow' : weekday(d.due));
  const amt = (d: BillDue) => (d.bill.amount ? `${money(d.bill.amount)} · ` : '');
  const items: Item[] = [
    ...overdue.map((d) => ({ title: d.bill.name, note: `${amt(d)}was due ${shortDate(d.orig || d.due)}`, warn: true })),
    ...soon.map((d) => ({ title: d.bill.name, note: `${amt(d)}due ${when(d)}` })),
  ];
  const shown = items.slice(0, SHOW);
  const more = items.length > SHOW ? `${items.length - SHOW} more on the Money page` : undefined;
  if (overdue.length) {
    const sum = overdue.reduce((s, d) => s + (d.bill.amount || 0), 0);
    return {
      label: 'Bills',
      text: `${overdue.length} overdue${sum ? ` · ${money(sum)}` : ''}`,
      level: overdue.length >= 2 ? 0 : 1,
      items: shown,
      more,
      todo: `Pay or plan ${quote(overdue[0].bill.name)}`,
    };
  }
  if (!soon.length) return { label: 'Bills', text: 'Nothing overdue or due this week', level: 3 };
  return {
    label: 'Bills',
    text: 'Nothing overdue',
    level: soon[0].days <= 3 ? 2 : 3,
    items: shown,
    more,
    todo: soon[0].days <= 3 ? `${quote(soon[0].bill.name)} is due ${when(soon[0])}` : undefined,
  };
}

/** Short-term focus: each card by name, flagged when it's past its date or has sat still a week. */
function focusPart(cards: FocusCard[], now: Date): Part {
  if (!cards.length) return { label: 'Short-term focus', text: 'Nothing in focus', level: null, todo: 'Pick one thing to focus on in Short-term focus' };
  const today = dayKey(now);
  const soonDay = dayKey(new Date(now.getTime() + 3 * DAY));
  const touched = (c: FocusCard) => [c.at, c.added, c.since].find((d) => d && !Number.isNaN(Date.parse(d)));
  const late = (c: FocusCard) => !!c.date && c.date < today;
  const still = (c: FocusCard) => c.now && !!touched(c) && daysSince(touched(c)!, now) >= 7;
  const rows = cards.map((c) => {
    if (late(c)) return { c, rank: 0, item: { title: c.title, note: `was set for ${shortDate(c.date!)}`, warn: true } };
    if (still(c)) return { c, rank: 1, item: { title: c.title, note: `untouched ${daysSince(touched(c)!, now)} days`, warn: true } };
    if (c.date && c.date <= soonDay) return { c, rank: 2, item: { title: c.title, note: `set for ${weekday(c.date)}` } };
    return { c, rank: c.now ? 3 : 4, item: { title: c.title, note: c.date ? `set for ${shortDate(c.date)}` : c.now ? 'right now' : 'next few weeks' } };
  });
  rows.sort((a, b) => a.rank - b.rank);
  const past = rows.filter((r) => r.rank === 0).length;
  const idle = rows.filter((r) => r.rank === 1).length;
  const known = cards.filter((c) => c.now && touched(c)).length;
  const onTime: Level = past >= 2 ? 0 : past ? 1 : rows.some((r) => r.rank === 2) ? 2 : 3;
  const moving: Level | null = known ? fromShare((known - cards.filter(still).length) / known) : null;
  const level = moving === null ? onTime : (Math.floor((onTime + moving) / 2 + 0.25) as Level);
  const first = rows[0];
  return {
    label: 'Short-term focus',
    text: past ? `${past} past ${past === 1 ? 'its' : 'their'} date` : idle ? `${idle} sitting still` : 'On time and moving',
    level: onTime === 0 || moving === 0 ? (Math.min(level, 1) as Level) : level,
    items: rows.slice(0, SHOW).map((r) => r.item),
    more: rows.length > SHOW ? `${rows.length - SHOW} more in Short-term focus` : undefined,
    todo: first.rank === 0 ? `Finish or re-date ${quote(first.c.title)}` : first.rank === 1 ? `Pick ${quote(first.c.title)} back up` : undefined,
  };
}

/** Active pursuits: each Venture Lab idea by name, flagged when its card hasn't moved in two weeks. */
function pursuitPart(list: PursuitCard[], now: Date): Part | null {
  if (!list.length) return null;
  const age = (p: PursuitCard) => (p.touched && !Number.isNaN(Date.parse(p.touched)) ? daysSince(p.touched, now) : null);
  const rows = list.map((p) => ({ p, d: age(p) })).sort((a, b) => (b.d ?? -1) - (a.d ?? -1));
  const known = rows.filter((r) => r.d !== null);
  const stale = known.filter((r) => r.d! >= 14);
  const items = rows.slice(0, SHOW).map(({ p, d }) => ({
    title: p.title,
    note: d !== null && d >= 14 ? `untouched ${d} days` : p.status || undefined,
    warn: d !== null && d >= 14,
  }));
  const more = rows.length > SHOW ? `${rows.length - SHOW} more in Active pursuits` : undefined;
  if (!known.length) return { label: 'Active pursuits', text: `${plural(list.length, 'pursuit')} active`, level: null, items, more };
  const level = fromShare((known.length - stale.length) / known.length);
  return {
    label: 'Active pursuits',
    text: stale.length ? `${stale.length} sitting still` : 'All moving',
    level,
    items,
    more,
    todo: stale.length ? `Take one step on ${quote(stale[0].p.title)}` : undefined,
  };
}

function reflectionPart(r: CenterInput['reflections']): Part | null {
  if (!r.total) return null;
  const n = r.due.length;
  return {
    label: 'Reflections',
    text: n ? `${n} due` : 'Caught up',
    level: n === 0 ? 3 : n === 1 ? 2 : n <= 3 ? 1 : 0,
    items: r.due.slice(0, 3).map((t) => ({ title: t, note: 'due', warn: true })),
    more: n > 3 ? `${n - 3} more on the Why page` : undefined,
    todo: n ? `Sit with ${quote(r.due[0])} on the Why page` : undefined,
  };
}

function reviewPart(goals: Goal[], now: Date): Part | null {
  if (!goals.length) return null;
  const dates = goals.map((g) => g.review?.date).filter((d): d is string => !!d && !Number.isNaN(Date.parse(d))).sort();
  if (!dates.length) return { label: 'Goals review', text: 'Not done yet', level: null, todo: 'Do a Goals review to rate how each goal is moving' };
  const last = dates[dates.length - 1];
  const ago = Math.max(0, Math.floor((now.getTime() - parseDay(last).getTime()) / DAY));
  return {
    label: 'Goals review',
    text: `Last one ${shortDate(last)}`,
    level: ago <= 16 ? 3 : ago <= 24 ? 2 : ago <= 40 ? 1 : 0,
    todo: ago > 14 ? 'Do your every-two-weeks goals review' : undefined,
  };
}

const DRAW_LEVEL: Record<Level, number> = { 0: 22, 1: 48, 2: 82, 3: 108 };

/** The chakra's state: the average of its parts, leaning down (2.5 reads Steady), held at Low while any one is Blocked. */
export function chakraState(parts: Array<{ level: Level | null }>): Level | null {
  const scored = parts.map((s) => s.level).filter((l): l is Level => l !== null);
  if (!scored.length) return null;
  const mean = Math.floor(scored.reduce<number>((s, l) => s + l, 0) / scored.length + 0.25) as Level;
  return scored.includes(0) ? (Math.min(mean, 1) as Level) : mean;
}

export function buildCenter(input: CenterInput): Reading[] {
  const { ledger, habits, goals, overdue, bills, focus, pursuits, reflections, now = new Date() } = input;
  const weeks = habitWeeks(habits || [], ledger, now);
  const group = (id: string, named = false) => habitPart(HABIT_GROUPS.find((g) => g.id === id)!.label, weeks.filter((w) => habitGroupOf(w.title) === id), named);
  const active = goals.filter((g) => g.status === 'active');
  const goalsOf = (c: ChakraId) => goalPart(active.filter((g) => goalChakra(g) === c));
  const parts: Record<ChakraId, Array<Part | null>> = {
    crown: [goalPart(active, 'Long-term goals', true), reviewPart(active, now)],
    eye: [reflectionPart(reflections), group('mind'), goalsOf('eye')],
    throat: [group('practice', true), goalsOf('throat')],
    heart: [group('marvel'), goalsOf('heart')],
    solar: [focusPart(focus, now), pursuitPart(pursuits, now), goalsOf('solar')],
    sacral: [group('care'), group('fuel'), group('move'), goalsOf('sacral')],
    root: [billPart(overdue, bills), group('home'), goalsOf('root')],
  };
  return CHAKRA_ORDER.map((id) => {
    const list = parts[id].filter((s): s is Part => !!s);
    const state = chakraState(list);
    // The weakest scored part (the first one listed on a tie) speaks for the chakra.
    const weakest = list.filter((s) => s.level !== null).sort((a, b) => a.level! - b.level!)[0];
    const headline = !weakest ? 'Nothing to read yet' : state === 3 ? 'All flowing' : `${weakest.label}: ${weakest.text}`;
    const step = list.filter((s) => s.level !== null && s.level < 3 && s.todo).sort((a, b) => a.level! - b.level!)[0];
    const todo = step?.todo || list.find((s) => s.level === null && s.todo)?.todo || (state === 3 ? 'Nothing needs you here. Keep it going.' : '');
    return { id, chakra: id, side: CHAKRAS[id].side, dx: 0, dy: 0, state, parts: list, headline, todo, level: state === null ? 34 : DRAW_LEVEL[state] };
  });
}

/** One line over the figure: "Root needs you most. Bills: 1 overdue · $60." */
export function centerSummary(readings: Reading[]): string {
  const read = readings.filter((r) => r.state !== null);
  if (!read.length) return 'Nothing to read yet. Center fills in as your goals, focus cards and habits load.';
  // Lowest first; on a tie, the one nearer the root (the foundation comes first).
  const worst = [...read].sort((a, b) => a.state! - b.state! || CHAKRA_ORDER.indexOf(b.id) - CHAKRA_ORDER.indexOf(a.id))[0];
  if (worst.state! >= 2) return 'Nothing is blocked or low right now.';
  return `${CHAKRAS[worst.id].name} needs you most. ${worst.headline}.`;
}
