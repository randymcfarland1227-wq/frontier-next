/**
 * Why › Vision (Randy, Dec 30): the life he wants comes first, then what it takes to get there.
 * Three groups hold ten parts of life. Each part has a picture of life when it's right, this year's version of it,
 * big goals, a bucket list, and the everyday efforts that already live in the Goals hub (read only here).
 * This is a working tool. It doesn't read or change Map › 2027, which is an information page.
 *
 * Saved inside the synced Being map (lib/being.ts: newest wins per key, deletes keep `gone`), so it needs no new sync code:
 *   vision:life       the life in one line, a normal day, and a line for each year
 *   vision:area:<id>  one part of life
 *   vision:goal:<id>  a big goal or a bucket list item
 *   vision:spark:<id> a loose thought from Dream (lib/visionDream.ts)
 * This repo is public: never write Randy's own goal text into it.
 */
import { useEffect, useState } from 'react';
import { BEING_EVENT, BEING_KEY } from './being';
import type { Goal } from './goals';
import { readSaved, writeSaved } from './storage';
import { isSpark, readSparks, type Spark } from './visionDream';

export type AreaId = 'home' | 'money' | 'work' | 'body' | 'mind' | 'spirit' | 'music' | 'people' | 'marvel' | 'adventure';
export type Area = { id: AreaId; name: string; ask: string };
export type Group = { id: string; name: string; line: string; areas: AreaId[] };

/** Clockwise from the lower right, so Foundation sits at the base of the window and Music at the top. */
export const GROUPS: Group[] = [
  { id: 'ground', name: 'Foundation', line: 'What holds it up', areas: ['home', 'money', 'work'] },
  { id: 'self', name: 'Me', line: "Who's living it", areas: ['body', 'mind', 'spirit'] },
  { id: 'world', name: 'Out there', line: "What it's all for", areas: ['music', 'people', 'marvel', 'adventure'] },
];
const AREA_LIST: Area[] = [
  { id: 'home', name: 'Home', ask: 'Where do you wake up? What do you see, hear and own?' },
  { id: 'money', name: 'Money', ask: 'What does a month cost, and what are you never worried about?' },
  { id: 'work', name: 'Work', ask: 'What do you do, for how long, and who for?' },
  { id: 'body', name: 'Body', ask: 'How do you feel getting out of bed, and in the mirror?' },
  { id: 'mind', name: 'Mind', ask: 'What is your head like on a normal day?' },
  { id: 'spirit', name: 'Spirit', ask: 'What keeps you feeling like yourself?' },
  { id: 'music', name: 'Music', ask: 'What are you making, and who hears it?' },
  { id: 'people', name: 'People', ask: "Who's at the table, and how often?" },
  { id: 'marvel', name: 'Marvel', ask: 'What does a good day look like for the two of you?' },
  { id: 'adventure', name: 'Adventure', ask: 'What have you seen and done by the end of it?' },
];
export const AREAS = Object.fromEntries(AREA_LIST.map((a) => [a.id, a])) as Record<AreaId, Area>;
export const AREA_ORDER: AreaId[] = GROUPS.flatMap((g) => g.areas);
export const groupOf = (id: AreaId) => GROUPS.find((g) => g.areas.includes(id))!;

export type Sort = 'big' | 'bucket';
export const SORT_NAME: Record<Sort, string> = { big: 'Big goal', bucket: 'Bucket list' };
/** `lead` = weeks before the goal's date (set by planning backward, so the step moves with the date). `task` = its copy in Self. */
export type Step = { id: string; text: string; by?: string; lead?: number; done?: string; task?: string };
export type Fact = { text: string; url?: string };
export type VisionGoal = {
  kind: 'vision-goal'; id: string; title: string; area: AreaId; sort: Sort;
  /** The year he chose it for; none = not yet. */
  year?: number;
  /** One of the year's three. */
  star?: boolean;
  picture?: string;
  /** YYYY-MM or YYYY-MM-DD */
  when?: string;
  cost?: number; saved?: number; who?: string;
  /** Goals that have to come first. */
  needs?: string[];
  steps?: Step[]; facts?: Fact[]; from?: string;
  /** The Life Hub project it became. */
  project?: string;
  doneAt?: string; order?: number; created: string; at: string; gone?: boolean;
};
export type AreaNote = { kind: 'vision-area'; id: AreaId; dream?: string; years?: Record<string, string>; near?: number;
  /** `near` as it stood each month (YYYY-MM), to see it move. */
  log?: Record<string, number>;
  from?: string; at: string; gone?: boolean };
export type DayPart = 'morning' | 'day' | 'evening' | 'night';
export type LifeNote = { kind: 'vision-life'; line?: string; day?: Partial<Record<DayPart, string>>; years?: Record<string, string>; from?: string; at: string; gone?: boolean };
type Rec = VisionGoal | AreaNote | LifeNote | Spark;
type Store = Record<string, { at: string; kind?: string; gone?: boolean }>;

export const NEAR = ['Not yet', 'A little', 'Halfway', 'Mostly', 'Living it'];
export const DAY_PARTS: Array<{ id: DayPart; name: string }> = [
  { id: 'morning', name: 'Morning' }, { id: 'day', name: 'Daytime' }, { id: 'evening', name: 'Evening' }, { id: 'night', name: 'Night' },
];

/* ---------- saving ---------- */

const load = (): Store => {
  const s = readSaved<Store>(BEING_KEY, {});
  return s && typeof s === 'object' ? s : {};
};
function putMany(recs: Array<[string, Rec]>) {
  if (!recs.length) return;
  const s = load();
  const at = new Date().toISOString();
  for (const [key, rec] of recs) s[key] = { ...rec, at };
  writeSaved(BEING_KEY, s);
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(BEING_EVENT));
}
export const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
export const saveGoal = (g: VisionGoal) => putMany([[`vision:goal:${g.id}`, g]]);
export const saveGoals = (list: VisionGoal[]) => putMany(list.map((g) => [`vision:goal:${g.id}`, g]));
export const removeGoal = (g: VisionGoal) => saveGoal({ ...g, gone: true });
export const saveArea = (a: AreaNote) => putMany([[`vision:area:${a.id}`, a]]);
export const saveLife = (l: LifeNote) => putMany([['vision:life', l]]);
const stored = <T extends Rec>(key: string): T | undefined => {
  const r = load()[key];
  return r && !r.gone ? (r as unknown as T) : undefined;
};
/** Change part of a record, starting from what's saved right now, so two fields saved together can't undo each other. */
export function patchGoal(id: string, change: Partial<VisionGoal> | ((g: VisionGoal) => Partial<VisionGoal>)) {
  const g = stored<VisionGoal>(`vision:goal:${id}`);
  if (g) saveGoal({ ...g, ...(typeof change === 'function' ? change(g) : change) });
}
export function patchArea(id: AreaId, change: (a: AreaNote) => Partial<AreaNote>) {
  const a = stored<AreaNote>(`vision:area:${id}`) || { kind: 'vision-area', id, at: '' };
  saveArea({ ...a, ...change(a) });
}
export function patchLife(change: (l: LifeNote) => Partial<LifeNote>) {
  const l = stored<LifeNote>('vision:life') || { kind: 'vision-life', at: '' };
  saveLife({ ...l, ...change(l) });
}
export const patchStep = (goalId: string, stepId: string, change: Partial<Step>) =>
  patchGoal(goalId, (g) => ({ steps: (g.steps || []).map((s) => (s.id === stepId ? { ...s, ...change } : s)) }));
/** Steps he sent to Self and finished there are finished here too. */
export function finishFromTasks(doneTasks: Set<string>) {
  const hit = (s: Step) => Boolean(s.task && !s.done && doneTasks.has(s.task));
  const at = new Date().toISOString();
  saveGoals(
    readVision(load()).goals
      .filter((g) => (g.steps || []).some(hit))
      .map((g) => ({ ...g, steps: (g.steps || []).map((s) => (hit(s) ? { ...s, done: at } : s)) })),
  );
}
export function makeGoal(p: Pick<VisionGoal, 'title' | 'area' | 'sort'> & Partial<VisionGoal>): VisionGoal {
  return { kind: 'vision-goal', id: newId(), created: new Date().toISOString(), at: '', ...p };
}

export type Vision = { goals: VisionGoal[]; areas: Partial<Record<AreaId, AreaNote>>; life: LifeNote; sparks: Spark[] };
const byOrder = (a: VisionGoal, b: VisionGoal) => (a.order ?? 1e9) - (b.order ?? 1e9) || a.created.localeCompare(b.created) || a.id.localeCompare(b.id);
export function readVision(s: Store): Vision {
  const goals: VisionGoal[] = [];
  const areas: Vision['areas'] = {};
  let life: LifeNote = { kind: 'vision-life', at: '' };
  for (const [key, rec] of Object.entries(s)) {
    if (!key.startsWith('vision:') || !rec || rec.gone) continue;
    if (rec.kind === 'vision-goal' && AREAS[(rec as VisionGoal).area]) goals.push(rec as VisionGoal);
    else if (rec.kind === 'vision-area') areas[(rec as AreaNote).id] = rec as AreaNote;
    else if (rec.kind === 'vision-life') life = rec as LifeNote;
  }
  return { goals: goals.sort(byOrder), areas, life, sparks: readSparks(s) };
}
export function useVision(): Vision {
  const [v, set] = useState<Vision>(() => readVision(load()));
  useEffect(() => {
    const reload = () => set(readVision(load()));
    window.addEventListener(BEING_EVENT, reload);
    window.addEventListener('lifehub:synced', reload);
    return () => {
      window.removeEventListener(BEING_EVENT, reload);
      window.removeEventListener('lifehub:synced', reload);
    };
  }, []);
  return v;
}

/** Everything in Vision as text, and back again. Pasting adds; it asks before it replaces, and never removes. */
export function copyOut(): string {
  const mine = Object.entries(load()).filter(([k, r]) => k.startsWith('vision:') && r && !r.gone);
  return JSON.stringify({ lifeHubVision: 1, records: Object.fromEntries(mine) }, null, 1);
}
const okRecord = (key: string, r: unknown): r is Rec => {
  const x = r as { kind?: string; id?: string; title?: string; area?: AreaId };
  if (!x || typeof x !== 'object') return false;
  if (key === 'vision:life') return x.kind === 'vision-life';
  if (key.startsWith('vision:spark:')) return isSpark(key, r);
  if (key === `vision:area:${x.id}`) return x.kind === 'vision-area' && Boolean(AREAS[x.id as AreaId]);
  return key === `vision:goal:${x.id}` && x.kind === 'vision-goal' && Boolean(x.title) && Boolean(AREAS[x.area as AreaId]);
};
const same = (a: object, b: object) => JSON.stringify({ ...a, at: '' }) === JSON.stringify({ ...b, at: '' });
export type Pasted = Array<[string, Rec]>;
/** What a paste holds: `fresh` isn't here yet, `clash` was changed or deleted here since it was copied. Nothing is saved. */
export function readPaste(text: string, s: Store = load()): { total: number; fresh: Pasted; clash: Pasted } {
  let got: Pasted = [];
  try {
    got = Object.entries((JSON.parse(text) as { records?: Record<string, unknown> }).records || {}).filter((e): e is [string, Rec] => okRecord(e[0], e[1]));
  } catch {
    // Not a copied vision: total stays 0 and the pop-out says so.
  }
  return { total: got.length, fresh: got.filter(([k]) => !s[k]), clash: got.filter(([k, r]) => s[k] && (s[k].gone || !same(s[k], r))) };
}
export const bringIn = (recs: Pasted) => putMany(recs);

/* ---------- dates ---------- */

const pad = (n: number) => String(n).padStart(2, '0');
export const isoDay = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const toDate = (s: string) => {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d || 1, 12);
};
/** From November on, the year being planned is the next one. */
export const planYear = (now = new Date()) => now.getFullYear() + (now.getMonth() >= 10 ? 1 : 0);
export function whenText(s?: string): string {
  if (!s) return '';
  const d = toDate(s);
  if (Number.isNaN(d.getTime())) return '';
  const day = s.length > 7;
  const far = d.getFullYear() !== planYear();
  return d.toLocaleDateString('en-US', { month: 'short', ...(day ? { day: 'numeric' } : {}), ...(far || !day ? { year: 'numeric' } : {}) });
}
export const daysTo = (s: string, now = new Date()) => Math.round((toDate(s).getTime() - toDate(isoDay(now)).getTime()) / 864e5);

/* ---------- how lit a pane is ---------- */

export type Stage = 'done' | 'moving' | 'planned' | 'picked' | 'someday';
export const STAGE_NAME: Record<Stage, string> = { done: 'Done', moving: 'Moving', planned: 'Planned', picked: 'Chosen', someday: 'Not yet' };
export const openSteps = (g: VisionGoal) => (g.steps || []).filter((s) => !s.done);
export const nextStep = (g: VisionGoal): Step | undefined => {
  const open = openSteps(g);
  return open.filter((s) => s.by).sort((a, b) => a.by!.localeCompare(b.by!))[0] || open[0];
};
/** Worked out from what's written down, so there's nothing extra to keep up. */
export function stageOf(g: VisionGoal): Stage {
  if (g.doneAt) return 'done';
  if ((g.steps || []).some((s) => s.done)) return 'moving';
  if (!g.year) return 'someday';
  return openSteps(g).length ? 'planned' : 'picked';
}
export function levelOf(g: VisionGoal): number {
  const st = stageOf(g);
  if (st === 'done') return 1;
  if (st === 'moving') return 0.62 + 0.26 * ((g.steps || []).filter((s) => s.done).length / (g.steps || []).length);
  return st === 'planned' ? 0.52 : st === 'picked' ? 0.34 : 0.17;
}

/* ---------- what opens what ---------- */

export const unlocks = (g: VisionGoal, goals: VisionGoal[]) => goals.filter((o) => (o.needs || []).includes(g.id));
/** Everything this goal opens the way for, near and far. */
export function opensAll(g: VisionGoal, goals: VisionGoal[], seen = new Set<string>()): Set<string> {
  for (const o of unlocks(g, goals)) {
    if (seen.has(o.id)) continue;
    seen.add(o.id);
    opensAll(o, goals, seen);
  }
  return seen;
}
/** Would needing `other` make a loop? */
export const wouldLoop = (g: VisionGoal, other: VisionGoal, goals: VisionGoal[]) => other.id === g.id || opensAll(g, goals).has(other.id);
export const waitingOn = (g: VisionGoal, goals: VisionGoal[]) => goals.filter((o) => (g.needs || []).includes(o.id) && !o.doneAt);
/** The unfinished goal that opens the most others (two or more). */
export function keystone(goals: VisionGoal[]): { goal: VisionGoal; opens: number } | null {
  let best: { goal: VisionGoal; opens: number } | null = null;
  for (const goal of goals) {
    if (goal.doneAt) continue;
    const opens = opensAll(goal, goals).size;
    if (opens > (best?.opens ?? 1)) best = { goal, opens };
  }
  return best;
}

/* ---------- planning backward ---------- */

export type PlanKind = 'trip' | 'cruise' | 'city' | 'event' | 'move' | 'credit' | 'make' | 'buy' | 'other';
type Lead = [weeks: number, text: string];
const PASSPORT = 'Check your passport (routine renewals take 4 to 6 weeks, plus mailing)';
/** Weeks before the date to have each step finished. A starting guide: every step and date can be changed. */
export const PLANS: Record<PlanKind, { name: string; steps: Lead[] }> = {
  trip: { name: 'Trip', steps: [[20, "Pick dates and who's coming"], [18, 'Set the budget'], [16, PASSPORT], [12, 'Book the place to stay'], [8, 'Book the flight or train'], [6, 'Set up dog care'], [2, 'Plan the days']] },
  cruise: { name: 'Cruise', steps: [[40, 'Pick the sailing and cabin'], [38, 'Pay the deposit'], [26, PASSPORT], [16, 'Finish paying (the cruise line sets the exact date)'], [10, 'Book travel to the port'], [8, 'Set up dog care'], [3, 'Outfits and excursions']] },
  city: { name: 'City weekend', steps: [[20, "Pick the weekend and who's coming"], [18, 'Set the budget'], [16, 'Book the hotel'], [10, 'Book the show or dinner'], [8, 'Book the train, bus or flight'], [4, 'Set up dog care'], [1, 'Plan the route']] },
  event: { name: 'Event', steps: [[16, 'Get tickets'], [12, 'Book the place to stay'], [8, 'Book the way there'], [3, 'Pick the outfit']] },
  move: { name: 'A move', steps: [[26, 'Set a top monthly rent'], [22, 'Pick the city and neighborhoods'], [20, 'Pull credit and proof of income'], [8, 'Have the deposit and first month saved'], [6, 'Tour places'], [4, 'Apply and sign'], [2, 'Set up utilities, movers and mail']] },
  credit: { name: 'Fixing credit', steps: [[26, 'Pull all three reports (free at annualcreditreport.com)'], [25, "List every balance, and anything that isn't right"], [24, 'Dispute the errors (bureaus usually have 30 days to answer)'], [18, 'Read the answers and follow up'], [8, 'Bring card balances well under their limits'], [0, 'Check the score against your goal']] },
  make: { name: 'Something to make', steps: [[26, 'Write down what finished looks like'], [18, 'Finish a rough version'], [12, 'Get feedback on it'], [4, 'Finish the final version'], [0, 'Share it']] },
  buy: { name: 'Something to buy', steps: [[12, 'Pick the exact one and its price'], [10, 'Start setting money aside'], [0, 'Buy it']] },
  other: { name: 'Something else', steps: [[24, 'Write down what finished looks like'], [22, 'Do the first small piece'], [12, 'Halfway check: what changes?'], [2, 'Last pieces'], [0, 'Finished']] },
};
const PLAN_HINTS: Array<[PlanKind, RegExp]> = [
  ['cruise', /\bcruise\b/i],
  ['credit', /\bcredit\b/i],
  ['move', /\b(own (place|space)|apartment|house|move|moving)\b/i],
  ['city', /\b(weekend|new york|nyc|christmas|city)\b/i],
  ['event', /\b(concert|festival|show|tickets?)\b/i],
  ['make', /\b(songs?|album|ep|record|release|write|video|launch|finish)\b/i],
  ['trip', /\b(trips?|travel|visit|backpack\w*|europe|vacation|beach|road ?trip)\b/i],
  ['buy', /\b(buy|own an?|new)\b/i],
];
const PLAN_BY_AREA: Partial<Record<AreaId, PlanKind>> = { adventure: 'trip', music: 'make' };
export const guessPlan = (g: Pick<VisionGoal, 'title' | 'area'>): PlanKind => PLAN_HINTS.find(([, re]) => re.test(g.title))?.[0] || PLAN_BY_AREA[g.area] || 'other';
/** That many weeks before the date, but never in the past. */
function backFrom(when: string, weeks: number, today: string): string {
  const d = toDate(when);
  d.setDate(d.getDate() - weeks * 7);
  const by = isoDay(d);
  return by < today ? today : by;
}
export const planBack = (kind: PlanKind, when: string, now = new Date()): Step[] =>
  PLANS[kind].steps.map(([lead, text]) => ({ id: newId(), text, lead, by: backFrom(when, lead, isoDay(now)) }));
const plain = (t: string) => t.toLowerCase().replace(/\b(my|your|the|an?)\b/g, ' ').replace(/[^a-z0-9]+/g, ' ').trim();
/** The plan added to what's there. A step he already wrote gets the date instead of showing up twice. */
export function addPlan(old: Step[], kind: PlanKind, when: string, now = new Date()): Step[] {
  const plan = planBack(kind, when, now);
  const kept = old.map((s) => {
    const i = plan.findIndex((p) => plain(p.text) === plain(s.text));
    if (i < 0) return s;
    const [p] = plan.splice(i, 1);
    return s.done || s.by ? s : { ...s, by: p.by, lead: p.lead };
  });
  return [...kept, ...plan];
}
/** A new date for the goal. Planned steps move with it; steps he dated himself stay where he put them. */
export function moveDate(g: VisionGoal, when: string, now = new Date()): Partial<VisionGoal> {
  if (!when) return { when: undefined };
  const steps = g.steps?.map((s) => (s.done || s.lead == null ? s : { ...s, by: backFrom(when, s.lead, isoDay(now)) }));
  return { when, year: Number(when.slice(0, 4)), ...(steps ? { steps } : {}) };
}
/** What's left to pay, spread over the months until it happens. */
export function perMonth(g: VisionGoal, now = new Date()): { left: number; months: number; each: number } | null {
  if (!g.cost || !g.when || g.doneAt) return null;
  const left = g.cost - (g.saved || 0);
  const w = toDate(g.when);
  const months = Math.max(1, (w.getFullYear() - now.getFullYear()) * 12 + w.getMonth() - now.getMonth());
  return left > 0 ? { left, months, each: Math.ceil(left / months) } : null;
}
export const money = (n: number) => `$${Math.round(n).toLocaleString('en-US')}`;
export type NextUp = { goal: VisionGoal; step: Step; days: number | null };
/** The next open step of every goal picked for a year, soonest first. */
export function nextUp(goals: VisionGoal[], now = new Date()): NextUp[] {
  const out: NextUp[] = [];
  for (const goal of goals) {
    if (goal.doneAt || !goal.year) continue;
    const step = nextStep(goal);
    if (step) out.push({ goal, step, days: step.by ? daysTo(step.by, now) : null });
  }
  return out.sort((a, b) => (a.days ?? 1e6) - (b.days ?? 1e6) || Number(Boolean(b.goal.star)) - Number(Boolean(a.goal.star)));
}

/* ---------- pour it out ---------- */

const HINTS: Array<[AreaId, RegExp]> = [
  ['marvel', /\b(marvel|dog|puppy|vet|walks?)\b/i],
  ['music', /\b(music|songs?|album|ep|sing(ing)?|vocals?|guitar|record(ing)?|produc(e|tion|ing)|ableton|open mic|perform(ing)?|gigs?)\b/i],
  ['adventure', /\b(trips?|travel|cruise|vacation|visit|backpack\w*|europe|new york|nyc|christmas|festival|concert|beach|ski(ing)?|camping|road ?trip|abroad|hike)\b/i],
  ['money', /\b(credit|debts?|sav(e|ings?)|money|budget|loans?|collections?|invest(ing)?|emergency fund|pay off)\b/i],
  ['home', /\b(own (place|space)|apartment|house|home|move|moving|rent|lease|yard|furniture|decorat\w*|declutter)\b/i],
  ['work', /\b(job|career|business|work|clients?|launch|salary|promotion|degree|certif\w+|candles?|resale)\b/i],
  ['body', /\b(body|gym|muscle|weight|abs|run|marathon|sleep|protein|dentist|doctor|skin|teeth|lift)\b/i],
  ['people', /\b(friends?|family|date|dating|partner|relationship|dinner part(y|ies)|community|host|love|mom|dad)\b/i],
  ['mind', /\b(read(ing)?|books?|journal\w*|therapy|learn|mind|language|screen time|class)\b/i],
  ['spirit', /\b(spirit\w*|meditat\w*|astrology|tarot|ground(ing|ed)|ritual|church|gratitude|joy)\b/i],
];
const BUCKET = /\b(trips?|cruise|vacation|visit|backpack\w*|christmas|festival|concert|see|go to|try|skydiv\w*|hike|road ?trip|new york|nyc|europe|once)\b/i;
export function guess(text: string): { area: AreaId; sort: Sort } {
  const area = HINTS.find(([, re]) => re.test(text))?.[0] || 'adventure';
  return { area, sort: area === 'adventure' || BUCKET.test(text) ? 'bucket' : 'big' };
}
const OPENERS = [
  /^[-•*\s]+|^\d+[.)]\s*/,
  /^(and|also|then|like|maybe|um|uh|so|oh|plus|or)\b[\s,]*/i,
  /^(i'm|i am|i've been|i was)?\s*(thinking( of| about)?( like)?)\b[\s,]*/i,
  /^i (want to|wanna|want|would like to|would love to|need to|gotta|have to)\b[\s,]*/i,
  /^(going|to go|go) on (?=(a|an)\b)/i,
];
function trimOpeners(line: string): string {
  let s = line.trim();
  for (let round = 0; round < 6; round++) {
    const before = s;
    for (const re of OPENERS) s = s.replace(re, '').trim();
    if (s === before) break;
  }
  return s.replace(/[.,\s]+$/, '');
}
/** One thing per line, or one long spoken sentence: commas and full stops split it too. */
export function splitPour(text: string): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const line of text.split(/[\n;]+/)) {
    const spoken = line.split(',').length > 2 || /[.!?]\s+\S/.test(line);
    for (const part of spoken ? line.split(/,|[.!?]\s+/) : [line]) {
      const t = trimOpeners(part);
      if (t.length < 3 || seen.has(t.toLowerCase())) continue;
      seen.add(t.toLowerCase());
      out.push(t[0].toUpperCase() + t.slice(1));
    }
  }
  return out;
}

/* ---------- everyday efforts (Goals hub) ---------- */

const EFFORT_AREA: Record<string, AreaId> = {
  'spiritual-guitar': 'music', 'spiritual-vocal': 'music', 'spiritual-production': 'music', 'connection-training': 'marvel', 'connection-experiences': 'adventure',
  'mental-grounding': 'spirit', 'mental-cleanspaces': 'home', 'upkeep-financial': 'money', 'financial-independence': 'work',
};
const CATEGORY_AREA: Record<string, AreaId> = { physical: 'body', mental: 'mind', connection: 'people', financial: 'money', spiritual: 'spirit', upkeep: 'home' };
export const areaOfEffort = (g: Pick<Goal, 'id' | 'categoryId'>): AreaId => EFFORT_AREA[g.id] || CATEGORY_AREA[g.categoryId] || 'home';
