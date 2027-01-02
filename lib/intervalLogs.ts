/**
 * Why › Logs: every interval log Randy keeps (Randy, Dec 30: "logs … have interval logs of different things that
 * this will be the place where I go in to do them"). Logs are prompted and routine (set questions on a rhythm);
 * Being is the unprompted journal.
 *
 * Each log here is a starting point taken from his TickTick task of the same name (Dec 30): its rhythm and the
 * questions written in the task's details. Nothing is saved until he logs a cycle or edits the questions; then
 * the log becomes a `item:` record in `lifehub-being` (lib/being.ts) and his saved version wins from then on.
 *
 * Last done = the newest of a Life Hub entry and a TickTick check-off of the same name (completion ledger).
 * Next due  = the open TickTick task's date (lib/ticktickLive.ts, read-only), else last done + one interval.
 */
import { EVERY_LABEL, STARTERS, todayIso, type BeingEntry, type BeingEvery, type BeingItem, type BeingOverview } from './being';
import { sameName } from './logNames';
import type { CompletionLedger } from './completions';
import type { OpenTickTickTask } from './ticktickLive';
import type { SpaceId } from './types';

export type LogHome =
  /** Answered here, in Life Hub */
  | { kind: 'here' }
  /** Kept somewhere else: a page inside Life Hub, or a doc / site in its own window. */
  | { kind: 'elsewhere'; label: string; space?: SpaceId; saved?: Array<[string, string]>; url?: string; urlFrom?: 'doc'; why: string };

export type LogAlso = { label: string; space?: SpaceId; saved?: Array<[string, string]>; url?: string; urlFrom?: 'doc' };

export type LogDef = {
  id: string;
  title: string;
  every: BeingEvery;
  /** TickTick task names that are this log */
  tt: string[];
  home: LogHome;
  note?: string;
  questions: string[];
  /** A page that goes with it (the log is still answered here): a Life Hub page, a site, or the doc in the TickTick task's notes */
  also?: LogAlso;
};

export const MARVELS_DEN = 'https://marvels-den.randymcfarland1227.workers.dev/';

export const LOG_DEFS: LogDef[] = [
  { id: 'next-step', title: STARTERS[0].title, every: 'weekly', tt: ['Next Step Awareness Review'], home: { kind: 'here' }, note: STARTERS[0].note, questions: [...STARTERS[0].questions] },
  { id: 'life-path', title: STARTERS[1].title, every: 'weekly', tt: ['Life Path & Active Project Direction'], home: { kind: 'here' }, note: STARTERS[1].note, questions: [...STARTERS[1].questions] },
  {
    id: 'personal-check-in',
    title: 'Personal Check In',
    every: 'biweekly',
    tt: ['Personal Check In (Bi Weekly)', 'Personal Check In'],
    home: { kind: 'here' },
    note: 'Routines, projects and tasks, and how you are doing yourself.',
    questions: [
      '## Routines check in',
      'Which routines held, and which slipped?',
      '## Projects and tasks',
      'Where do my projects and tasks stand?',
      '## Self grounding',
      'How am I doing, and what do I need?',
    ],
  },
  {
    id: 'weekly-finances',
    title: 'Weekly Finances Review',
    every: 'weekly',
    tt: ['Weekly Finances Review', 'Saturday Big Review'],
    home: { kind: 'here' },
    also: { label: 'Open Money', space: 'money' },
    questions: [
      'Personal finance allocation: upcoming bills and needed expenses, and how I allocated.',
      'Needed / recurring purchases: what the inventory and sheet say is needed.',
      'Savings allocation: what was left after the personal allocation, and what moved to savings.',
      'Marvel supply count: food, treats, chews and toys, and what to resupply.',
      '## Optional',
      'Family finance review: what the family finances tracker shows, and the plan.',
      'Family altruism review: where the bucket list action items stand.',
    ],
  },
  {
    id: 'venture-sweep',
    title: 'Venture Sweep',
    every: 'weekly',
    tt: ['Venture Sweep'],
    home: { kind: 'here' },
    also: { label: 'Open Venture Lab', space: 'income' },
    note: 'Go through Income & Venture Lab.',
    questions: ['Which active pursuits moved this week?', 'What is the next step for each one?'],
  },
  // Jan 2 2027 (Randy: "I want each of these logs to have like a structured, prompted … question answer"): the three
  // monthly reviews that only opened somewhere else now have their own rounds here. Their TickTick tasks hold no
  // questions (Goal Review: a Sep 5 note; Music Month: the doc link; Marvel: a link to his August review), so these
  // questions are Claude's, written from what each review is for (Marvel's from the themes of his August review).
  {
    id: 'goal-review',
    title: 'Goal Review',
    every: 'monthly',
    tt: ['Goal Review'],
    home: { kind: 'here' },
    also: { label: 'Open Goals & Effort', space: 'why', saved: [['lifehub-why-tab', 'goals'], ['lifehub-why-goals-pane', 'goals']] },
    note: 'A month of your goals: what moved, what stalled, and what changes for next month. Goals & Effort shows the work attached to each goal.',
    questions: [
      '## This month',
      'Which goals moved, and what moved them?',
      'Which goals stalled, and what got in the way?',
      '## Next month',
      'Which goal should change, pause or end? Does any need a new name, date or measure?',
      'What is the one focus for each active goal next month?',
    ],
  },
  {
    id: 'music-month',
    title: 'Music Month Review',
    every: 'monthly',
    tt: ['Music Month Review'],
    home: { kind: 'here' },
    also: { label: 'Open the Monthly Music Review doc', urlFrom: 'doc', space: 'musichub' },
    note: 'The month in music. The long version can still go in your Monthly Music Review doc.',
    questions: [
      '## This month',
      'What did I make or finish?',
      'What did I practice (guitar, vocals, songwriting, Ableton, Serum), and how did it feel?',
      'What did I learn about my sound?',
      '## Next month',
      'What got in the way, and what will I change?',
      'Which one project or skill do I push next month?',
    ],
  },
  {
    id: 'marvel-review',
    title: 'Marvel Review',
    every: 'monthly',
    tt: ['Marvel Review'],
    home: { kind: 'here' },
    also: { label: 'Open Marvel’s Den', url: MARVELS_DEN },
    note: 'Marvel’s month. His day-to-day logs stay on Marvel’s Den; this is the look back.',
    questions: [
      '## How he is',
      'How has Marvel been this month: mood, energy and behavior?',
      'Is he getting enough stimulation and attention? What would add more?',
      '## Training',
      'How are walks and impulse control going?',
      'What is he learning, and what do I teach him next?',
      '## Care',
      'Grooming, health, food and supplies: what got done and what is due?',
    ],
  },
];

const EVERY_DAYS: Record<BeingEvery, number> = { daily: 1, weekly: 7, biweekly: 14, monthly: 30, quarterly: 91, yearly: 365, any: 0 };
export const RHYTHM_ORDER: BeingEvery[] = ['daily', 'weekly', 'biweekly', 'monthly', 'quarterly', 'yearly', 'any'];
export const RHYTHM_GROUP: Record<BeingEvery, string> = { ...EVERY_LABEL, any: 'Whenever' };

export type DueState = 'late' | 'today' | 'soon' | 'later' | 'done' | 'free';

export type LogRow = {
  /** Stable key for this log in the list (`def:<id>`, `item:<id>` or `overview`) */
  key: string;
  title: string;
  every: BeingEvery;
  kind: 'here' | 'elsewhere' | 'overview';
  def?: LogDef;
  /** His saved version (questions he edited, or the record made the first time he logged it) */
  item?: BeingItem;
  questions: string[];
  note?: string;
  /** Life Hub entries with answers, newest first */
  cycles: BeingEntry[];
  overviews?: BeingOverview[];
  /** TickTick check-offs of the same name, newest first (ISO times) */
  ticked: string[];
  last?: string;
  next?: string;
  /** Where the next date came from */
  nextFrom?: 'ticktick' | 'rhythm';
  state: DueState;
  /** Open TickTick task details (for the music doc link) */
  ttDetail?: string;
};

const dayOf = (iso: string) => {
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const addDays = (day: string, n: number) => {
  const d = new Date(`${day}T12:00:00`);
  d.setDate(d.getDate() + n);
  return dayOf(d.toISOString());
};
export const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T12:00:00`) - Date.parse(`${a}T12:00:00`)) / 86400000);

const filled = (e: BeingEntry) => e.answers.some((a) => a && a.trim());

function stateOf(next: string | undefined, last: string | undefined, every: BeingEvery, today: string): DueState {
  if (every === 'any') return 'free';
  if (!next) return 'late';
  const gap = daysBetween(today, next);
  if (gap < 0) return 'late';
  if (gap === 0) return last === today ? 'done' : 'today';
  if (last && daysBetween(last, today) < EVERY_DAYS[every]) return 'done';
  return gap <= 2 ? 'soon' : 'later';
}

/** Every log in one list: the TickTick ones, any guided log he made himself, and the step-back overview. */
export function buildLogRows(
  items: BeingItem[],
  entries: BeingEntry[],
  overviews: BeingOverview[],
  ledger: CompletionLedger | null,
  open: OpenTickTickTask[] | null,
  today = todayIso(),
): LogRow[] {
  const done = Object.values(ledger?.entries || {}).filter((e) => e.source === 'ticktick' && e.title && !(e.reopenedAt && e.reopenedAt >= e.completedAt));
  const rows: LogRow[] = [];
  const used = new Set<string>();

  const finish = (r: Omit<LogRow, 'last' | 'next' | 'nextFrom' | 'state' | 'ticked' | 'ttDetail'>, names: string[]): LogRow => {
    const match = (t?: string) => Boolean(t && names.some((n) => sameName(n, t)));
    const ticked = done.filter((e) => match(e.title)).map((e) => e.completedAt).sort((a, b) => b.localeCompare(a));
    const lastHere = r.cycles[0]?.date;
    const lastTick = ticked[0] ? dayOf(ticked[0]) : undefined;
    const last = [lastHere, lastTick].filter(Boolean).sort().pop();
    const task = (open || []).filter((t) => t.dueAt && match(t.title)).sort((a, b) => (a.dueAt || '').localeCompare(b.dueAt || ''))[0];
    let next: string | undefined;
    let nextFrom: LogRow['nextFrom'];
    if (r.every !== 'any') {
      const step = EVERY_DAYS[r.every];
      if (task?.dueAt) {
        next = dayOf(task.dueAt);
        nextFrom = 'ticktick';
        // Logged here on or after the TickTick date: this cycle is done, the next one is one rhythm on.
        if (lastHere && lastHere >= next) next = addDays(next, step);
      } else if (last) {
        next = addDays(last, step);
        nextFrom = 'rhythm';
      }
    }
    return { ...r, ticked, last, next, nextFrom, state: stateOf(next, last, r.every, today), ttDetail: task?.detail };
  };

  for (const def of LOG_DEFS) {
    const item = items.find((i) => !used.has(i.id) && (sameName(i.title, def.title) || def.tt.some((t) => sameName(i.title, t))));
    if (item) used.add(item.id);
    const cycles = item ? entries.filter((e) => e.item === item.id && filled(e)) : [];
    rows.push(
      finish(
        {
          key: `def:${def.id}`,
          title: item?.title || def.title,
          every: item?.every || def.every,
          kind: def.home.kind,
          def,
          item,
          questions: item?.questions || def.questions,
          note: item ? item.note : def.note,
          cycles,
        },
        [def.title, ...def.tt],
      ),
    );
  }
  for (const item of items) {
    if (used.has(item.id)) continue;
    rows.push(
      finish(
        { key: `item:${item.id}`, title: item.title, every: item.every, kind: 'here', item, questions: item.questions, note: item.note, cycles: entries.filter((e) => e.item === item.id && filled(e)) },
        [item.title],
      ),
    );
  }
  const shown = overviews.filter((o) => o.title.trim() || o.text.trim() || o.findings.length || o.transcript?.trim());
  rows.push({
    key: 'overview',
    title: 'Step back',
    every: 'any',
    kind: 'overview',
    questions: [],
    note: 'A big step back: a long talk, a deep think. Keep the write-up and what it found.',
    cycles: [],
    overviews: shown,
    ticked: [],
    last: shown[0]?.date,
    state: 'free',
  });
  return rows;
}

/** The Google Doc link written in the TickTick task's details, if any (kept out of the code on purpose). */
export function docLink(detail?: string): string | undefined {
  const doc = detail?.match(/https:\/\/docs\.google\.com\/document\/d\/[\w-]+/)?.[0];
  return doc ? `${doc}/edit` : undefined;
}

/** "Mon Jan 5" (no year when it's this year). */
export function shortDay(day?: string): string {
  if (!day) return '';
  const d = new Date(`${day}T12:00:00`);
  if (Number.isNaN(d.getTime())) return day;
  // The year only when it's far off (a date within ~10 months reads fine without it, Jan 3 next year included).
  const near = Math.abs(d.getTime() - Date.now()) < 300 * 86400000;
  return d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', ...(near ? {} : { year: 'numeric' }) });
}

/** "Due today", "3 days late", "in 4 days", "Done this round" … */
export function dueText(r: LogRow, today = todayIso()): string {
  if (r.state === 'free') return 'Whenever you need it';
  if (!r.next) return 'Never logged · due now';
  const gap = daysBetween(today, r.next);
  if (r.state === 'done') return 'Done';
  if (gap < 0) return `${-gap} day${gap === -1 ? '' : 's'} late`;
  if (gap === 0) return 'Due today';
  if (gap === 1) return 'Due tomorrow';
  return `In ${gap} days`;
}

/** Where a log's extra button goes: the doc in the TickTick task's notes, a site, or a Life Hub page. */
export function alsoUrl(also: LogAlso | undefined, detail?: string): string | undefined {
  if (!also) return undefined;
  return also.url || (also.urlFrom === 'doc' ? docLink(detail) : undefined);
}
