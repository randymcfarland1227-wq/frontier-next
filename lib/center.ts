/**
 * Center (Home › Today view): the state of everything in Randy's life at a glance, one panel per
 * chakra around a figure drawn in light. Pure data only; app/components/CenterView.tsx draws it.
 * Never writes.
 *
 * Every goal shows in the crown (the whole Goals page) and again in the panel of the part of life it's for.
 * Each chakra reads the place its part of life already lives in Life Hub, never Balance or the
 * Review backlog:
 *   Crown   · Goals page (ongoing goals, by goal type, % from their steps)
 *   Third eye · Projects (plain project cards, like the unemployment one) and the job search (Role Hub)
 *   Throat  · Music goals and projects, and music practice habits
 *   Heart   · Marvel and people goals, Marvel care habits
 *   Solar   · Short-term focus cards (%, days left) and Active pursuits
 *   Sacral  · Self-care habits as groups (grooming, fuel & rest, movement) and body goals
 *   Root    · Overdue and coming bills, card utilization, debts and liabilities, savings, money in
 *
 * Each chakra also gets one state on one scale (Blocked, Low, Steady, Open), which only sets how
 * brightly its light burns on the figure.
 */
import type { CompletionLedger } from './completions';
import { dayKey, habitDueOn, type HabitSchedule } from './energy';
import type { BillDue } from './schedule';
import { isRealCompletion } from './syncState';

export type ChakraId = 'crown' | 'eye' | 'throat' | 'heart' | 'solar' | 'sacral' | 'root';

export type Chakra = {
  name: string;
  /** What it stands for, in a word */
  theme: string;
  /** The part of life it holds */
  area: string;
  color: string;
  /** Height on the figure, as a share of its height from the top of the head */
  y: number;
  petals: number;
  /** Which side of the figure its panel sits on */
  side: 'l' | 'r';
};

export const CHAKRAS: Record<ChakraId, Chakra> = {
  crown: { name: 'Crown', theme: 'Purpose', area: 'Goals', color: '#b47aff', y: 0.006, petals: 12, side: 'l' },
  eye: { name: 'Third eye', theme: 'Vision', area: 'Projects & job search', color: '#6f6bff', y: 0.05, petals: 2, side: 'r' },
  throat: { name: 'Throat', theme: 'Expression', area: 'Music', color: '#35a9ff', y: 0.135, petals: 16, side: 'l' },
  heart: { name: 'Heart', theme: 'Connection', area: 'Marvel & people', color: '#33d17f', y: 0.235, petals: 12, side: 'r' },
  solar: { name: 'Solar plexus', theme: 'Drive', area: 'Short-term focus & pursuits', color: '#ffd23a', y: 0.32, petals: 10, side: 'l' },
  sacral: { name: 'Sacral', theme: 'Nourishment', area: 'Self-care & body', color: '#ff8a2a', y: 0.41, petals: 6, side: 'r' },
  root: { name: 'Root', theme: 'Safety', area: 'Money & stability', color: '#ff4a3d', y: 0.485, petals: 4, side: 'l' },
};
/** Top of the head to the base of the spine */
export const CHAKRA_ORDER: ChakraId[] = ['crown', 'eye', 'throat', 'heart', 'solar', 'sacral', 'root'];

export type Level = 0 | 1 | 2 | 3;
export const LEVEL_NAME: Record<Level, string> = { 0: 'Blocked', 1: 'Low', 2: 'Steady', 3: 'Open' };

/** A goal, focus card, project or pursuit as Center needs it. */
export type Card = {
  title: string;
  /** Share of its steps done (0–100); null = no steps yet */
  pct: number | null;
  /** Goals page group ("Music", "Fitness"…) */
  group?: string;
  /** Day it counts down to (YYYY-MM-DD) */
  date?: string;
  /** When it last changed (ISO) */
  touched?: string;
  /** The next open step */
  next?: string;
  /** A running business: no % */
  running?: boolean;
  /** On the Right now list */
  now?: boolean;
};

/** One thing shown in a panel: a ring with its % (or a dot when there's no %), a name, a short note. */
export type Tile = { title: string; pct: number | null; note?: string; warn?: boolean; done?: boolean };
/** A big figure at the top of a panel. `meter` (0–100) draws a bar under it. */
export type Stat = { label: string; value: string; sub?: string; meter?: number; warn?: boolean };
export type Group = { label: string; tiles: Tile[]; more?: string; empty?: string };

export type Panel = {
  id: ChakraId;
  side: 'l' | 'r';
  /** null = nothing to read yet */
  state: Level | null;
  /** Brightness for the drawing (about 20–110) */
  level: number;
  /** Offsets of its light inside the chakra (one light per chakra, so always 0) */
  dx: number;
  dy: number;
  stats: Stat[];
  groups: Group[];
};

export type CenterInput = {
  now?: Date;
  ledger: CompletionLedger;
  habits: HabitSchedule[] | null;
  /** Goals page goals (not done, projects left out) */
  goals: Card[];
  /** Short-term focus cards (not done, projects left out) */
  focus: Card[];
  /** Plain projects */
  projects: Card[];
  /** Active pursuits (Venture Lab ideas marked active or building) */
  pursuits: Card[];
  /** Bills: overdue (days < 0) and coming */
  bills: BillDue[];
  /** Credit cards: what's owed and the limit */
  cards: Array<{ name: string; owed: number; limit?: number }>;
  /** Debts file: past-due accounts and liabilities, not yet settled */
  debts: { behind: number; liability: number; items: Array<{ name: string; owed: number }> } | null;
  /** Savings set aside, by what it's for (rent fund…) */
  savings: Array<{ name: string; amount: number; target?: number }>;
  /** Money logged in, newest first (unemployment, paychecks…) */
  incoming: Array<{ source: string; amount: number; date: string }>;
  /** Job search from Role Hub: open steps and the next few by name */
  job: { open: number; next: string[] } | null;
};

const DAY = 86400000;
export const money = (n: number) => `$${Math.round(n).toLocaleString('en-US')}`;
const parseDay = (iso: string) => new Date(`${iso.slice(0, 10)}T12:00:00`);
const shortDate = (iso: string) => parseDay(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
const daysTo = (iso: string, now: Date) => Math.round((parseDay(iso).getTime() - new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12).getTime()) / DAY);
const daysSince = (iso: string, now: Date) => Math.floor((now.getTime() - Date.parse(iso)) / DAY);
const bareHabitId = (id: string) => id.replace(/^habit-/, '').split('::')[0];
/** Rings shown per group before the rest is counted */
const SHOW = 6;
const STALE = 14;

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


const fromShare = (s: number): Level => (s >= 0.75 ? 3 : s >= 0.5 ? 2 : s >= 0.25 ? 1 : 0);
const KEEPING: Record<Level, string> = { 3: 'Keeping up', 2: 'Mostly', 1: 'Slipping', 0: 'Dropped off' };

/** Habit groups. First match wins, so Marvel's walk is Marvel care. */
export const HABIT_GROUPS: Array<{ id: string; label: string; words: string[] }> = [
  { id: 'marvel', label: 'Marvel care', words: ['marvel'] },
  { id: 'practice', label: 'Practice', words: ['vocal', 'creative', 'tinker', 'guitar', 'production', 'song', 'music', 'ableton', 'piano'] },
  { id: 'care', label: 'Grooming', words: ['face', 'moistur', 'shower', 'bath', 'teeth', 'shav', 'skin'] },
  { id: 'fuel', label: 'Fuel & rest', words: ['water', 'fruit', 'vegetable', 'medicine', 'vitamin', 'creatine', 'supplement', 'protein', 'meal', 'macro', 'recovery', 'rest', 'sleep'] },
  { id: 'move', label: 'Movement', words: ['gym', 'cardio', 'abdominal', 'active pt', 'movement', 'stretch', 'walk', 'run', 'workout'] },
];
export function habitGroupOf(title: string): string | undefined {
  const t = title.toLowerCase();
  return HABIT_GROUPS.find((g) => g.words.some((w) => t.includes(w)))?.id;
}

/** A habit group as one ring: share of the week's check-ins made. */
function habitTile(label: string, weeks: HabitWeek[]): Tile | null {
  const due = weeks.reduce((s, w) => s + w.due, 0);
  if (!weeks.length || !due) return null;
  const done = weeks.reduce((s, w) => s + w.done, 0);
  const share = Math.min(1, done / due);
  return { title: label, pct: Math.round(share * 100), note: `${KEEPING[fromShare(share)]} this week`, warn: share < 0.5 };
}

/** Goals page group → the chakra that holds it (the rest stay with the crown). */
const GROUP_CHAKRA: Array<[ChakraId, string[]]> = [
  ['throat', ['music', 'song', 'vocal', 'guitar', 'produc', 'creative', 'art']],
  ['heart', ['marvel', 'people', 'friend', 'family', 'social', 'connection', 'relationship', 'love']],
  ['sacral', ['fitness', 'nutrition', 'body', 'health', 'self-care', 'self care', 'gym', 'food', 'sleep']],
  ['root', ['money', 'finance', 'financial', 'debt', 'credit', 'saving', 'budget', 'home', 'rent']],
  ['eye', ['career', 'job', 'work']],
];
export function groupChakra(group = '', title = ''): ChakraId {
  const g = `${group} ${title}`.toLowerCase();
  return GROUP_CHAKRA.find(([, words]) => words.some((w) => g.includes(w)))?.[0] || 'crown';
}

function cardTile(c: Card, now: Date): Tile {
  const pct = c.running ? null : c.pct;
  let note = c.running ? 'Running' : c.next ? `Next: ${c.next}` : c.pct === null ? 'No steps yet' : undefined;
  let warn = false;
  if (c.date) {
    const d = daysTo(c.date, now);
    if (d < 0) [note, warn] = [`Was set for ${shortDate(c.date)}`, true];
    else note = d === 0 ? 'Today' : d === 1 ? 'Tomorrow' : `${d} days left`;
  } else if (c.touched && daysSince(c.touched, now) >= STALE) [note, warn] = [`Untouched ${daysSince(c.touched, now)} days`, true];
  return { title: c.title, pct, note, warn, done: (pct ?? 0) >= 100 };
}

function group(label: string, cards: Card[], now: Date, empty?: string): Group | null {
  if (!cards.length) return empty ? { label, tiles: [], empty } : null;
  // Things that need you first, then the furthest along.
  const tiles = cards.map((c) => cardTile(c, now)).sort((a, b) => Number(b.warn) - Number(a.warn) || (b.pct ?? -1) - (a.pct ?? -1));
  const more = tiles.length > SHOW ? `+${tiles.length - SHOW} more` : undefined;
  return { label, tiles: tiles.slice(0, SHOW), more };
}

const avg = (cards: Card[]) => {
  const v = cards.filter((c) => c.pct !== null && !c.running).map((c) => c.pct!);
  return v.length ? Math.round(v.reduce((s, n) => s + n, 0) / v.length) : null;
};

/** A chakra's state from its cards and anything flagged: share moving, pulled down by warnings. */
function stateOf(tiles: Tile[], extra: Level[] = []): Level | null {
  const scored: Level[] = tiles.map((t) => (t.warn ? 1 : t.pct === null ? 2 : t.pct >= 66 ? 3 : t.pct >= 25 ? 2 : 2));
  const all = [...scored, ...extra];
  if (!all.length) return null;
  const mean = all.reduce<number>((s, n) => s + n, 0) / all.length;
  const st = Math.floor(mean + 0.25) as Level;
  return extra.includes(0) ? (Math.min(st, 1) as Level) : st;
}

const DRAW: Record<Level, number> = { 0: 22, 1: 48, 2: 82, 3: 108 };

export function buildCenter(input: CenterInput): Panel[] {
  const now = input.now || new Date();
  const weeks = input.habits ? habitWeeks(input.habits, input.ledger, now) : [];
  const habitsIn = (id: string) => weeks.filter((w) => habitGroupOf(w.title) === id);
  const goalsAt = (id: ChakraId) => input.goals.filter((g) => groupChakra(g.group, g.title) === id);
  const projAt = (id: ChakraId) => input.projects.filter((p) => groupChakra(p.group, p.title) === id && id !== 'crown');
  const ownProjects = input.projects.filter((p) => !['throat', 'heart', 'sacral', 'root'].includes(groupChakra(p.group, p.title)));
  const out: Partial<Record<ChakraId, { stats: Stat[]; groups: (Group | null)[]; extra?: Level[] }>> = {};

  // Crown: the whole Goals page, every goal with its type. Goals also show again in the panel of the part of life they're for.
  const goalAvg = avg(input.goals);
  const typed = [...input.goals].sort((x, y) => (x.group || 'Other').localeCompare(y.group || 'Other'));
  const crownTiles = typed.map((c) => {
    const t = cardTile(c, now);
    return { ...t, note: t.warn ? `${c.group || 'Other'} · ${t.note}` : c.group || 'Other' };
  });
  out.crown = {
    stats: [{ label: 'Goals', value: String(input.goals.length), sub: goalAvg === null ? 'no steps yet' : `${goalAvg}% average`, meter: goalAvg ?? undefined }],
    groups: [
      crownTiles.length
        ? { label: 'Every goal', tiles: crownTiles.slice(0, 16), more: crownTiles.length > 16 ? `+${crownTiles.length - 16} more` : undefined }
        : { label: 'Every goal', tiles: [], empty: 'No goals on the Goals page yet.' },
    ],
  };

  // Third eye: projects and the job search.
  const job = input.job;
  out.eye = {
    stats: [
      { label: 'Projects', value: String(ownProjects.length), sub: avg(ownProjects) === null ? undefined : `${avg(ownProjects)}% average`, meter: avg(ownProjects) ?? undefined },
      ...(job ? [{ label: 'Job search', value: String(job.open), sub: job.open === 1 ? 'step open' : 'steps open', warn: false }] : []),
    ],
    groups: [
      group('Projects', ownProjects, now, 'No projects yet.'),
      group('Career goals', goalsAt('eye'), now),
      job && job.next.length ? { label: 'Job search · next', tiles: job.next.map((t) => ({ title: t, pct: null })) } : null,
    ],
  };

  // Throat: music goals and projects, and practice.
  const practice = habitsIn('practice');
  const musicCards = [...goalsAt('throat'), ...projAt('throat')];
  out.throat = {
    stats: [],
    groups: [
      group('Music goals & projects', musicCards, now, 'No music goals yet. Add one on the Goals page with the type “Music”.'),
      practice.length ? { label: 'Practice this week', tiles: practice.filter((w) => w.due).map((w) => ({ title: w.title, pct: Math.round(Math.min(1, w.done / w.due) * 100), note: `${w.done} of ${w.due}`, warn: w.done / w.due < 0.5 })) } : null,
    ],
  };

  // Heart: Marvel and people.
  const marvel = habitTile('Marvel care', habitsIn('marvel'));
  out.heart = {
    stats: [],
    groups: [group('Goals', [...goalsAt('heart'), ...projAt('heart')], now, 'No Marvel or people goals yet.'), marvel ? { label: 'This week', tiles: [marvel] } : null],
  };

  // Solar plexus: short-term focus and active pursuits.
  const late = input.focus.filter((c) => c.date && daysTo(c.date, now) < 0).length;
  const fAvg = avg(input.focus);
  out.solar = {
    stats: [
      { label: 'Short-term focus', value: String(input.focus.length), sub: fAvg === null ? undefined : `${fAvg}% average`, meter: fAvg ?? undefined },
      ...(late ? [{ label: 'Past its date', value: String(late), warn: true }] : []),
    ],
    groups: [group('Right now', input.focus.filter((c) => c.now), now), group('Next few weeks', input.focus.filter((c) => !c.now), now), group('Active pursuits', input.pursuits, now)],
  };

  // Sacral: self-care as groups, body goals.
  const care = ['care', 'fuel', 'move'].map((id) => habitTile(HABIT_GROUPS.find((g) => g.id === id)!.label, habitsIn(id))).filter(Boolean) as Tile[];
  out.sacral = {
    stats: [],
    groups: [care.length ? { label: 'Self-care this week', tiles: care } : { label: 'Self-care this week', tiles: [], empty: 'No self-care habits this week.' }, group('Body goals', [...goalsAt('sacral'), ...projAt('sacral')], now)],
  };

  // Root: money.
  const overdue = input.bills.filter((d) => d.days < 0 && !d.skipped);
  const soon = input.bills.filter((d) => d.days >= 0 && d.days <= 7 && !d.skipped && !d.bill.autopay).sort((a, b) => a.days - b.days);
  const lateSum = overdue.reduce((s, d) => s + (d.bill.amount || 0), 0);
  const limited = input.cards.filter((c) => c.limit);
  const owed = limited.reduce((s, c) => s + Math.max(0, c.owed), 0), limit = limited.reduce((s, c) => s + (c.limit || 0), 0);
  const util = limit ? Math.round((owed / limit) * 100) : null;
  const debts = input.debts;
  const saved = input.savings.reduce((s, x) => s + x.amount, 0);
  const monthIn = input.incoming.filter((x) => daysSince(x.date, now) <= 30).reduce((s, x) => s + x.amount, 0);
  const rootExtra: Level[] = [overdue.length >= 2 ? 0 : overdue.length ? 1 : 3];
  if (util !== null) rootExtra.push(util >= 90 ? 0 : util >= 50 ? 1 : util >= 30 ? 2 : 3);
  if (debts && debts.behind > 0) rootExtra.push(1);
  out.root = {
    stats: [
      { label: 'Overdue', value: overdue.length ? money(lateSum) : '0', sub: overdue.length ? `${overdue.length} bill${overdue.length === 1 ? '' : 's'}` : 'nothing late', warn: overdue.length > 0 },
      ...(util !== null ? [{ label: 'Card utilization', value: `${util}%`, sub: `${money(owed)} of ${money(limit)}`, meter: util, warn: util >= 30 }] : []),
      ...(debts ? [{ label: 'Debts & liabilities', value: money(debts.behind + debts.liability), sub: debts.behind ? `${money(debts.behind)} past due` : undefined, warn: debts.behind > 0 }] : []),
      ...(input.savings.length ? [{ label: 'Saved', value: money(saved) }] : []),
      ...(input.incoming.length ? [{ label: 'Money in, 30 days', value: money(monthIn) }] : []),
    ],
    groups: [
      overdue.length || soon.length
        ? {
            label: 'Bills',
            tiles: [
              ...overdue.map((d) => ({ title: d.bill.name, pct: null, note: `${d.bill.amount ? money(d.bill.amount) + ' · ' : ''}was due ${shortDate(d.orig || d.due)}`, warn: true })),
              ...soon.map((d) => ({ title: d.bill.name, pct: null, note: `${d.bill.amount ? money(d.bill.amount) + ' · ' : ''}${d.days === 0 ? 'due today' : d.days === 1 ? 'due tomorrow' : `due ${shortDate(d.due)}`}` })),
            ].slice(0, 8),
            more: overdue.length + soon.length > 8 ? `+${overdue.length + soon.length - 8} more` : undefined,
          }
        : null,
      input.cards.length
        ? { label: 'Cards', tiles: [...input.cards].sort((a, b) => (b.limit ? b.owed / b.limit : 0) - (a.limit ? a.owed / a.limit : 0)).slice(0, 6).map((c) => {
            const u = c.limit ? Math.round((Math.max(0, c.owed) / c.limit) * 100) : null;
            return { title: c.name, pct: u, note: c.limit ? `${money(c.owed)} of ${money(c.limit)}` : `${money(c.owed)} owed`, warn: (u ?? 0) >= 50 };
          }) }
        : null,
      input.savings.length ? { label: 'Savings', tiles: input.savings.map((s) => ({ title: s.name, pct: s.target ? Math.min(100, Math.round((s.amount / s.target) * 100)) : null, note: s.target ? `${money(s.amount)} of ${money(s.target)}` : money(s.amount) })) } : null,
      debts && debts.items.length ? { label: 'Debts', tiles: debts.items.slice(0, 4).map((d) => ({ title: d.name, pct: null, note: money(d.owed), warn: true })), more: debts.items.length > 4 ? `+${debts.items.length - 4} more` : undefined } : null,
      group('Money goals', [...goalsAt('root'), ...projAt('root')], now),
    ],
    extra: rootExtra,
  };

  return CHAKRA_ORDER.map((id) => {
    const o = out[id]!;
    const groups = o.groups.filter(Boolean) as Group[];
    const state = stateOf(groups.flatMap((g) => g.tiles), o.extra);
    return { id, side: CHAKRAS[id].side, state, level: state === null ? 34 : DRAW[state], dx: 0, dy: 0, stats: o.stats, groups };
  });
}

/** One line over everything: what needs Randy most, or that nothing does. */
export function centerSummary(panels: Panel[]): string {
  const low = panels.filter((p) => p.state !== null && p.state <= 1).sort((a, b) => a.state! - b.state!);
  if (!low.length) return 'Every part of your life is steady or open right now.';
  const names = low.map((p) => CHAKRAS[p.id].area.toLowerCase());
  return low.length === 1 ? `${CHAKRAS[low[0].id].area} needs you most right now.` : `Needs you most: ${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}.`;
}
