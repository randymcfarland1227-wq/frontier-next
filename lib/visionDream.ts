/**
 * Why › Vision › Dream (Randy, Dec 30): a blank space for finding new goals, not a review of the ones he has.
 * One open question at a time from a wide spread of angles. Whatever he writes lands as a loose "spark" with no part
 * of life and no date. Later, the ones that keep pulling at him can become goals in the window; the rest just stay.
 *
 * Saved next to the rest of Vision inside the synced Being map:
 *   vision:spark:<id>  one spark
 * The questions are general on purpose. This repo is public: never write Randy's own answers into it.
 */
import { BEING_EVENT, BEING_KEY } from './being';
import { readSaved, writeSaved } from './storage';

export type LensId = 'days' | 'places' | 'firsts' | 'make' | 'learn' | 'people' | 'give' | 'play' | 'proud' | 'free' | 'drop' | 'wild';
export type Lens = { id: LensId; name: string };
export type Ask = { id: string; lens: LensId; text: string };

/** Wide on purpose: none of these is one of the ten parts of life, so nothing nudges him back toward what he already has. */
export const LENSES: Lens[] = [
  { id: 'days', name: 'A day in it' },
  { id: 'places', name: 'Places' },
  { id: 'firsts', name: 'Firsts' },
  { id: 'make', name: 'Making' },
  { id: 'learn', name: 'Learning' },
  { id: 'people', name: 'People' },
  { id: 'give', name: 'Giving' },
  { id: 'play', name: 'Play & rest' },
  { id: 'proud', name: 'Proud of' },
  { id: 'free', name: 'If nothing stopped you' },
  { id: 'drop', name: 'Letting go' },
  { id: 'wild', name: 'Wild card' },
];
export const LENS = Object.fromEntries(LENSES.map((l) => [l.id, l])) as Record<LensId, Lens>;

const A = (lens: LensId, ...texts: string[]): Ask[] => texts.map((text, i) => ({ id: `${lens}-${i + 1}`, lens, text }));
export const ASKS: Ask[] = [
  ...A('days',
    'A Tuesday a year from now that you would love. Where do you wake up?',
    'What does the first hour of a perfect morning look like?',
    'Describe a Saturday you would want to repeat fifty times.',
    'What is on the walls, the shelves and the counter of the place you want to live?',
    'What does an evening look like when nothing is wrong?'),
  ...A('places',
    'Name a place you have never been that you would go tomorrow if you could.',
    'Somewhere you have been once and want to go back to. What would you do differently?',
    'A city you could picture living in for a month.',
    'What kind of view do you want to see out of a window?',
    'A place close by you have always meant to see and never have.'),
  ...A('firsts',
    'Something you have never done once, even badly.',
    'What would be a first for you this year?',
    'A food, a sport, a show, a feeling: something you have never tried.',
    'What would you like to do for the first time with someone else?'),
  ...A('make',
    'Something you want to exist that only you could make.',
    'If you finished one project this year, what would it be?',
    'What would you build with your hands if you had a weekend and the tools?',
    'Something you made years ago that you would like to make again, better.'),
  ...A('learn',
    'A skill you would learn if money did not matter.',
    'Something you would love to be able to explain to a stranger.',
    'Who do you know that can do something you wish you could do?',
    'A subject you could read about for hours.'),
  ...A('people',
    'Who do you want to see more of, and doing what?',
    'Someone you have lost touch with that you think about.',
    'What kind of people do you want to be around who are not in your life yet?',
    'A moment with someone you want to have happen this year.'),
  ...A('give',
    'Something you could do that would make someone else\u2019s year.',
    'What do you know that someone else would love to learn from you?',
    'A cause or a place you would give time to.',
    'Who has helped you that you would like to pay back?'),
  ...A('play',
    'What did you love doing as a kid that you stopped doing?',
    'What makes you lose track of time?',
    'Something you would do just because it is fun, with no point to it.',
    'What does real rest look like for you?'),
  ...A('proud',
    'Something you would be quietly proud to tell someone you did.',
    'What would make you look back on this year and say "that was the one"?',
    'A small thing that would feel huge if you pulled it off.',
    'What would the you of five years ago be amazed to see you doing?'),
  ...A('free',
    'If money were handled for a year, what would you do with the time?',
    'If nobody would ever judge it, what would you try?',
    'If you knew it would work, what would you start?',
    'If you had one free month, where would you be?'),
  ...A('drop',
    'Something you would like to stop doing.',
    'A worry you want to be done carrying by the end of the year.',
    'What takes up room in your week that you would happily give away?',
    'Something you have been "meaning to" for so long it is time to do it or drop it.'),
  ...A('wild',
    'Something a little ridiculous you would still love to do.',
    'What would you put on a list called "someday, for real"?',
    'If you got a surprise day off tomorrow, what would you do with it?',
    'Something you saw someone else do and thought "I want that".',
    'Write anything. It does not have to answer a question.'),
];
export const askById = (id?: string) => ASKS.find((a) => a.id === id);

/** The next question: a different one each time, never one he just saw, and from a different angle where it can. */
export function nextAsk(seen: string[], lens: LensId | null, pick = Math.random): Ask {
  const pool = ASKS.filter((a) => !lens || a.lens === lens);
  const last = askById(seen[seen.length - 1]);
  const fresh = pool.filter((a) => !seen.includes(a.id));
  const from = fresh.length ? fresh : pool.filter((a) => a.id !== last?.id);
  const turn = !lens && last ? from.filter((a) => a.lens !== last.lens) : from;
  const list = turn.length ? turn : from.length ? from : pool;
  return list[Math.min(list.length - 1, Math.floor(pick() * list.length))];
}

/* ---------- sparks ---------- */

export type Spark = {
  kind: 'vision-spark'; id: string; text: string;
  /** The question it answers, if any. */
  ask?: string; lens?: LensId;
  /** It keeps pulling at him. */
  pull?: boolean;
  /** The goal it became. */
  goal?: string;
  created: string; at: string; gone?: boolean;
};
type Store = Record<string, { at: string; kind?: string; gone?: boolean }>;
const load = (): Store => {
  const s = readSaved<Store>(BEING_KEY, {});
  return s && typeof s === 'object' ? s : {};
};
export function saveSpark(sp: Spark) {
  const s = load();
  s[`vision:spark:${sp.id}`] = { ...sp, at: new Date().toISOString() };
  writeSaved(BEING_KEY, s);
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(BEING_EVENT));
}
export const removeSpark = (sp: Spark) => saveSpark({ ...sp, gone: true });
export function makeSpark(text: string, ask?: Ask): Spark {
  return {
    kind: 'vision-spark', id: Date.now().toString(36) + Math.random().toString(36).slice(2, 7), text: text.trim(),
    ...(ask ? { ask: ask.id, lens: ask.lens } : {}), created: new Date().toISOString(), at: '',
  };
}
export const isSpark = (key: string, r: unknown): r is Spark => {
  const x = r as Partial<Spark>;
  return Boolean(x && typeof x === 'object' && x.kind === 'vision-spark' && key === `vision:spark:${x.id}` && typeof x.text === 'string' && x.text.trim());
};
/** Newest first: what he just wrote is where his eyes already are. */
export function readSparks(s: Store): Spark[] {
  return Object.entries(s)
    .filter((e): e is [string, Spark] => e[0].startsWith('vision:spark:') && !e[1]?.gone && isSpark(e[0], e[1]))
    .map(([, r]) => r)
    .sort((a, b) => b.created.localeCompare(a.created) || b.id.localeCompare(a.id));
}
