/**
 * Center (Home › Today view): the state of everything in Randy's life at a glance, one panel per
 * chakra around a figure drawn in light. Pure data only; app/components/CenterView.tsx draws it.
 * Never writes.
 *
 * Every goal shows once: in the panel of the part of life its type is for, else in the crown.
 * Each chakra reads the place its part of life already lives in Life Hub, never Balance or the
 * Review backlog:
 *   Crown   · Goals page (ongoing goals, by goal type, % from their steps)
 *   Third eye · Projects (plain project cards, like the unemployment one) and the job search (Role Hub)
 *   Throat  · Music goals and projects, and music practice habits
 *   Heart   · Marvel and people goals, Marvel care habits
 *   Solar   · Short-term focus cards (%, days left) and Active pursuits
 *   Sacral  · Self-care habits as groups (grooming, fuel & rest, movement) and body goals
 *   Root    · The month as gauges (bills and subscriptions paid, card utilization, savings, debts,
 *             money in) and overdue bills by name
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
/** A number in a panel's header line, e.g. "4 focus · 38%". */
export type Stat = { label: string; value: string; warn?: boolean };
/** Root's money gauges: a ring (or a big figure when there's no %). `bad` = a high % is bad (card use). */
export type Gauge = { label: string; pct: number | null; value: string; sub?: string; warn?: boolean; bad?: boolean };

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
  /** Everything behind it, the ones that need you first; capped so the whole view fits one screen */
  tiles: Tile[];
  /** "+3 more" when some didn't fit */
  more?: string;
  empty?: string;
  /** Root only */
  gauges?: Gauge[];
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
  /** This month so far: bills and subscriptions paid of those due this month */
  month: { bills: { paid: number; total: number }; subs: { paid: number; total: number } } | null;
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
/** Root lists this many overdue bills by name */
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

/** Cards as tiles: the ones that need you first, then the furthest along. `tag` goes in front of the note. */
const tilesOf = (cards: Card[], now: Date, tag?: string): Tile[] =>
  cards.map((c) => {
    const t = cardTile(c, now);
    return tag ? { ...t, note: t.note ? `${tag} · ${t.note}` : tag } : t;
  });
const rank = (t: Tile[]) => [...t].sort((a, b) => Number(b.warn) - Number(a.warn) || (b.pct ?? -1) - (a.pct ?? -1));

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
  // Every goal and project lives in exactly one panel: the part of life its type is for, else the crown.
  const goalsAt = (id: ChakraId) => input.goals.filter((g) => groupChakra(g.group, g.title) === id);
  const projAt = (id: ChakraId) => input.projects.filter((p) => {
    const c = groupChakra(p.group, p.title);
    return id === 'eye' ? c === 'crown' || c === 'eye' : c === id;
  });
  const habitTiles = (id: string, named: boolean, label: string): Tile[] => {
    if (!named) {
      const t = habitTile(label, habitsIn(id));
      return t ? [t] : [];
    }
    return habitsIn(id)
      .filter((w) => w.due)
      .map((w) => ({ title: w.title, pct: Math.round(Math.min(1, w.done / w.due) * 100), note: `Practice · ${w.done} of ${w.due} this week`, warn: w.done / w.due < 0.5 }));
  };
  const pctStat = (label: string, cards: Card[]): Stat => {
    const a = avg(cards);
    return { label, value: `${cards.length}${a === null ? '' : ` · ${a}%`}` };
  };
  const out: Partial<Record<ChakraId, { stats: Stat[]; tiles: Tile[]; empty?: string; extra?: Level[]; gauges?: Gauge[]; keepAll?: boolean; hidden?: number }>> = {};

  const crown = goalsAt('crown');
  out.crown = { stats: [pctStat('goals', crown)], tiles: tilesOf(crown, now).map((t, i) => ({ ...t, note: t.warn ? t.note : crown[i].group || t.note })), empty: 'No goals here yet.' };

  const eyeProjects = projAt('eye');
  const job = input.job;
  out.eye = {
    stats: [pctStat('projects', eyeProjects), ...(job ? [{ label: 'job steps open', value: String(job.open) }] : [])],
    tiles: [...tilesOf(eyeProjects, now, 'Project'), ...tilesOf(goalsAt('eye'), now, 'Goal'), ...(job ? job.next.map((t) => ({ title: t, pct: null, note: 'Job search' })) : [])],
    empty: 'No projects yet.',
  };

  out.throat = {
    stats: [],
    tiles: [...tilesOf([...goalsAt('throat'), ...projAt('throat')], now, 'Goal'), ...habitTiles('practice', true, 'Practice')],
    empty: 'No music goals yet. Give one the type “Music” on the Goals page.',
  };

  out.heart = { stats: [], tiles: [...tilesOf([...goalsAt('heart'), ...projAt('heart')], now, 'Goal'), ...habitTiles('marvel', false, 'Marvel care')], empty: 'No Marvel or people goals yet.' };

  const late = input.focus.filter((c) => c.date && daysTo(c.date, now) < 0).length;
  out.solar = {
    stats: [pctStat('focus', input.focus), ...(late ? [{ label: 'past its date', value: String(late), warn: true }] : []), ...(input.pursuits.length ? [{ label: 'pursuits', value: String(input.pursuits.length) }] : [])],
    tiles: [...tilesOf(input.focus, now), ...tilesOf(input.pursuits, now, 'Pursuit')],
    empty: 'No Short-term focus cards yet.',
  };

  out.sacral = {
    stats: [],
    tiles: [...['care', 'fuel', 'move'].flatMap((id) => habitTiles(id, false, HABIT_GROUPS.find((g) => g.id === id)!.label)), ...tilesOf([...goalsAt('sacral'), ...projAt('sacral')], now, 'Goal')],
    empty: 'No self-care habits this week.',
    keepAll: true,
  };

  // Root: the month at a glance as gauges, then overdue bills by name.
  const overdue = input.bills.filter((d) => d.days < 0 && !d.skipped).sort((a, b) => a.days - b.days);
  const lateSum = overdue.reduce((s, d) => s + (d.bill.amount || 0), 0);
  const limited = input.cards.filter((c) => c.limit);
  const owed = limited.reduce((s, c) => s + Math.max(0, c.owed), 0), limit = limited.reduce((s, c) => s + (c.limit || 0), 0);
  const util = limit ? Math.round((owed / limit) * 100) : null;
  const share = (x: { paid: number; total: number }) => (x.total ? Math.round((x.paid / x.total) * 100) : null);
  const gauges: Gauge[] = [];
  const m = input.month;
  if (m && m.bills.total) gauges.push({ label: 'Bills paid this month', pct: share(m.bills), value: `${m.bills.paid} of ${m.bills.total}` });
  if (m && m.subs.total) gauges.push({ label: 'Subscriptions paid', pct: share(m.subs), value: `${m.subs.paid} of ${m.subs.total}` });
  if (util !== null) gauges.push({ label: 'Card utilization', pct: util, value: `${money(owed)} of ${money(limit)}`, bad: true, warn: util >= 30 });
  for (const sv of input.savings.slice(0, 2))
    gauges.push({ label: sv.name, pct: sv.target ? Math.min(100, Math.round((sv.amount / sv.target) * 100)) : null, value: sv.target ? `${money(sv.amount)} of ${money(sv.target)}` : money(sv.amount) });
  const debts = input.debts;
  if (debts) gauges.push({ label: 'Debts & liabilities', pct: null, value: money(debts.behind + debts.liability), sub: debts.behind ? `${money(debts.behind)} past due` : undefined, warn: debts.behind > 0 });
  const monthIn = input.incoming.filter((x) => daysSince(x.date, now) <= 30).reduce((s, x) => s + x.amount, 0);
  if (input.incoming.length) gauges.push({ label: 'Money in, 30 days', pct: null, value: money(monthIn) });
  const rootExtra: Level[] = [overdue.length >= 2 ? 0 : overdue.length ? 1 : 3];
  if (util !== null) rootExtra.push(util >= 90 ? 0 : util >= 50 ? 1 : util >= 30 ? 2 : 3);
  if (debts && debts.behind > 0) rootExtra.push(1);
  if (m && m.bills.total) rootExtra.push(fromShare(m.bills.paid / m.bills.total));
  out.root = {
    stats: [{ label: overdue.length === 1 ? 'bill overdue' : 'bills overdue', value: overdue.length ? `${overdue.length} · ${money(lateSum)}` : '0', warn: overdue.length > 0 }],
    tiles: [
      ...overdue.slice(0, 3).map((d) => ({ title: d.bill.name, pct: null, note: `${d.bill.amount ? money(d.bill.amount) + ' · ' : ''}was due ${shortDate(d.orig || d.due)}`, warn: true })),
      ...rank(tilesOf([...goalsAt('root'), ...projAt('root')], now, 'Goal')).slice(0, 3),
    ],
    hidden: Math.max(0, overdue.length - 3) + Math.max(0, goalsAt('root').length + projAt('root').length - 3),
    keepAll: true,
    empty: 'Nothing overdue.',
    extra: rootExtra,
    gauges,
  };

  return CHAKRA_ORDER.map((id) => {
    const o = out[id]!;
    const all = o.keepAll ? o.tiles : rank(o.tiles);
    const hidden = o.hidden ?? Math.max(0, all.length - SHOW);
    const state = stateOf(o.tiles, o.extra);
    return {
      id, side: CHAKRAS[id].side, state, level: state === null ? 34 : DRAW[state], dx: 0, dy: 0,
      stats: o.stats, tiles: all.slice(0, SHOW), more: hidden ? `+${hidden} more` : undefined, empty: o.tiles.length ? undefined : o.empty, gauges: o.gauges,
    };
  });
}

/** One line over everything: what needs Randy most, or that nothing does. */
export function centerSummary(panels: Panel[]): string {
  const low = panels.filter((p) => p.state !== null && p.state <= 1).sort((a, b) => a.state! - b.state!);
  if (!low.length) return 'Every part of your life is steady or open right now.';
  const names = low.map((p) => CHAKRAS[p.id].area.toLowerCase());
  return low.length === 1 ? `${CHAKRAS[low[0].id].area} needs you most right now.` : `Needs you most: ${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}.`;
}
