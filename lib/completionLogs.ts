/**
 * Logs that go with a habit or task (Randy, Dec 23; moved before the check-off Jan 2, 2027). Some TickTick
 * habits and tasks have a log or a space that goes with them. The log now sits in the item's own pop-out (and
 * as a small Log button on Daily Rhythm / Habits & Tasks rows), so it's done first and the item checked off
 * after. Randy, Jan 2: "why would i mark something done then do it". Checking an item off no longer opens
 * anything. The logs:
 *  - guided: a Why › Logs log with the same name (Next Step Awareness, Life Path, Personal Check In, Weekly
 *    Finances Review, Venture Sweep, or one he made) → its questions, each with an answer box.
 *  - weigh: the weigh-in and waist habits → Body's weight tracker (lib/weighIns.ts).
 *  - meal / water: Hit Macros and the water habit → today's meals / bottles.
 *  - reflect: journal and self-discovery → a Being reflection.
 *  - credit: the monthly credit check (a Self task too) → Money › Credit's score log.
 *  - space / link: a log kept somewhere else (Body, Music Hub, Venture Lab, Goals & Effort, the music doc,
 *    Marvel's Den) → a one-tap way there.
 * Closing the log or leaving it empty saves nothing, so there are no blank entries.
 */
import { readSaved, writeSaved } from './storage';
import { BEING_KEY, STARTERS, type BeingItem } from './being';
import type { SourceId, SpaceId } from './types';
import { loadEating } from './habitTiming';
import { localDayKey } from './dayKey';
import { waterToday } from './mealLog';
import { isLogName, sameName } from './logNames';
import { LOG_DEFS, alsoUrl, docLink, type LogDef } from './intervalLogs';

export { sameName };

export const OPEN_LOG_EVENT = 'lifehub:open-log';

export type LogTarget =
  /** `def` = a Why › Logs log (lib/intervalLogs.ts LOG_DEFS) that may not be saved as his own log yet. */
  | { kind: 'guided'; itemId?: string; starter?: number; def?: string; title: string }
  | { kind: 'weigh'; focus: 'weight' | 'waist' }
  | { kind: 'meal' }
  | { kind: 'water'; goal: number }
  | { kind: 'reflect' }
  /** The monthly credit check → Money › Credit's score log (app/components/CreditScores.tsx). */
  | { kind: 'credit' }
  /** A page inside Life Hub; `saved` are tab choices written first so the page opens on the right tab. */
  | { kind: 'space'; space: SpaceId; name: string; what: string; saved?: Array<[string, string]> }
  /** A site that only works in its own window (Marvel's Den keeps its logs behind its own sign-in), or a doc. */
  | { kind: 'link'; url: string; name: string; what: string };

/** A second way in that goes with the log (Money beside the finances review, a Being reflection beside the check-in). */
export type LogExtra = { label: string; target: LogTarget };

/** The log an item has: what opens, its name, extra ways in, and its page in Why › Logs (past rounds) if it has one. */
export type ItemLog = { target: LogTarget; name: string; extras: LogExtra[]; logsKey?: string };

export type LogOpen = ItemLog & { taskTitle: string };

export const MARVELS_DEN_URL = 'https://marvels-den.randymcfarland1227.workers.dev/';

const WEIGH_IN_HABIT = '6afc0f8e8f087a59c826d494'; // Weigh-in — Morning, Before Food
const WAIST_HABIT = '6afc0f928f08cf67d963cb7a'; // Measure Belly (Waist at Navel)
const MACROS_HABIT = '6afc0f948f088035a8cda5f6'; // Hit Macros — 2,450 kcal · 205g Protein

function guidedItems(): BeingItem[] {
  const s = readSaved<Record<string, BeingItem & { kind?: string }>>(BEING_KEY, {});
  return Object.values(s && typeof s === 'object' ? s : {}).filter((v): v is BeingItem => Boolean(v && v.kind === 'item' && !v.gone));
}

/** The log that goes with a TickTick habit or task, or null when it has none. `detail` is the task's notes. */
export function logTargetFor(id: string, title: string, detail = ''): LogTarget | null {
  const raw = id.replace(/^habit-/, '');
  const t = title.toLowerCase();
  if (raw === WEIGH_IN_HABIT || /\bweigh[\s-]?in\b/.test(t)) return { kind: 'weigh', focus: 'weight' };
  if (raw === WAIST_HABIT || /measure belly|\bwaist\b/.test(t)) return { kind: 'weigh', focus: 'waist' };

  // A Why › Logs log (Randy, Dec 30: Logs holds every interval log): its questions here, or the place it's kept.
  const def = logDefFor(title);
  if (def) {
    if (def.home.kind !== 'here') return elsewhereTarget(def, detail);
    const mine = guidedItems().find((i) => sameName(i.title, def.title) || def.tt.some((n) => sameName(i.title, n)));
    return { kind: 'guided', itemId: mine?.id, def: def.id, title: mine?.title || def.title };
  }

  const item = guidedItems().find((i) => sameName(i.title, title));
  if (item) return { kind: 'guided', itemId: item.id, title: item.title };
  // Not set up in Logs yet but one of its starting routines: the first save adds it there too.
  const starter = STARTERS.findIndex((s) => sameName(s.title, title));
  if (starter >= 0) return { kind: 'guided', starter, title: STARTERS[starter].title };

  // Body: gym sessions, macros, water (Randy picked these, Dec 23)
  if (/gym session|\bcardio\b|abdominal training/.test(t)) return { kind: 'space', space: 'body', name: 'Body', what: 'Log today’s workout on Body' };
  // Checked in from the eating check or by filling the water bottles: that already was the log.
  if (raw === MACROS_HABIT || /hit macros/.test(t)) return loadEating()[localDayKey()] ? null : { kind: 'meal' };
  if (/\bwater\b/.test(t) && /drink|bottle/.test(t)) {
    const goal = Number(t.match(/(\d+)\s*bottles?/)?.[1]) || 5;
    return waterToday() >= goal ? null : { kind: 'water', goal };
  }
  // Monthly credit report check (a Self repeat, or the same task in TickTick) → the credit score log
  if (/credit (report|score)s? check|check (my )?credit (report|score)s?/.test(t)) return { kind: 'credit' };
  // Journal and check-ins → a Being reflection
  if (/journal|self[\s-]discovery|personal check[\s-]?in/.test(t)) return { kind: 'reflect' };
  // Marvel's Den only works in its own window
  if (/\bmarvel/.test(t)) return { kind: 'link', url: MARVELS_DEN_URL, name: 'Marvel’s Den', what: 'Open Marvel’s Den' };
  // Reviews
  if (/finances? review/.test(t)) return { kind: 'space', space: 'money', name: 'Money', what: 'Open Money' };
  if (/^goals? review/.test(t))
    return { kind: 'space', space: 'why', name: 'Goals & Effort', what: 'Open Goals & Effort', saved: [['lifehub-why-tab', 'goals'], ['lifehub-why-goals-pane', 'goals']] };
  if (/music month review/.test(t)) {
    const doc = detail.match(/https:\/\/docs\.google\.com\/document\/d\/[\w-]+/)?.[0];
    return doc
      ? { kind: 'link', url: `${doc}/edit`, name: 'your Monthly Music Review doc', what: 'Open the Monthly Music Review doc' }
      : { kind: 'space', space: 'musichub', name: 'My Music Hub', what: 'Open Music Hub' };
  }

  if (/^music\s+session/.test(t)) return { kind: 'space', space: 'musichub', name: 'My Music Hub', what: 'Open today’s session in Music Hub' };
  if (/vocal (training|warm)/.test(t)) return { kind: 'space', space: 'musichub', name: 'My Music Hub', what: 'Open Vocal Glow in Music Hub' };
  if (/venture sweep/.test(t)) return { kind: 'space', space: 'income', name: 'Venture Lab', what: 'Update active pursuits and next steps in Venture Lab' };
  return null;
}

/** The Why › Logs log a task is, by name (its title or one of its TickTick names). */
export function logDefFor(title: string): LogDef | undefined {
  return LOG_DEFS.find((d) => isLogName(d.title, title) || d.tt.some((t) => isLogName(t, title)));
}

/** A Why › Logs log kept somewhere else (Goals & Effort, the music doc, Marvel's Den) → the way there. */
function elsewhereTarget(def: LogDef, detail: string): LogTarget | null {
  const home = def.home;
  if (home.kind !== 'elsewhere') return null;
  const url = home.url || (home.urlFrom === 'doc' ? docLink(detail) : undefined);
  if (url) return { kind: 'link', url, name: home.label, what: `Open ${home.label}` };
  if (home.space) return { kind: 'space', space: home.space, name: home.label, what: `Open ${home.label}`, saved: home.saved };
  return { kind: 'space', space: 'musichub', name: 'My Music Hub', what: 'Open Music Hub' };
}

const TARGET_NAME: Partial<Record<LogTarget['kind'], string>> = {
  weigh: 'Body weight tracker',
  meal: 'Today’s meals',
  water: 'Water bottles',
  reflect: 'Being reflection',
  credit: 'Credit score log',
};

/**
 * The log that goes with an item, or null when it has none. TickTick habits and tasks go by name; a Self task
 * only for the monthly credit check, so a Self task that happens to be called "Journal" doesn't grow one.
 */
export function itemLogFor(source: SourceId | string, id: string, title: string, detail = ''): ItemLog | null {
  if (!title) return null;
  if (source === 'self') {
    const t = logTargetFor('', title);
    return t?.kind === 'credit' ? { target: t, name: TARGET_NAME.credit!, extras: [] } : null;
  }
  if (source !== 'ticktick') return null;
  const target = logTargetFor(id, title, detail);
  if (!target) return null;
  const def = target.kind === 'guided' || target.kind === 'link' || target.kind === 'space' ? logDefFor(title) : undefined;
  const extras: LogExtra[] = [];
  if (def?.also) {
    const url = alsoUrl(def.also, detail);
    const name = def.also.label.replace(/^Open (the )?/, '');
    if (url) extras.push({ label: `${def.also.label} ↗`, target: { kind: 'link', url, name, what: def.also.label } });
    else if (def.also.space)
      extras.push({ label: def.also.urlFrom ? 'Open Music Hub' : def.also.label, target: { kind: 'space', space: def.also.space, name, what: def.also.label, saved: def.also.saved } });
  }
  // Personal Check In opened a Being reflection on check-off (his Dec 22 pick); it stays one tap away.
  if (def?.id === 'personal-check-in') extras.push({ label: 'Write a Being reflection', target: { kind: 'reflect' } });
  const name = target.kind === 'guided' ? target.title : target.kind === 'space' || target.kind === 'link' ? target.name : TARGET_NAME[target.kind] || title;
  const logsKey = def ? `def:${def.id}` : target.kind === 'guided' && target.itemId ? `item:${target.itemId}` : undefined;
  return { target, name, extras, ...(logsKey ? { logsKey } : {}) };
}

/** Opens the log pop-out (app/components/CompletionLog.tsx) for an item, before it's checked off. */
export function openItemLog(log: ItemLog, taskTitle: string) {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent<LogOpen>(OPEN_LOG_EVENT, { detail: { ...log, taskTitle } }));
}

/** Why › Logs, opened on one log's page (its facts, this round's questions and past rounds). */
export function openLogsPage(logsKey: string, enter: (id: SpaceId) => void) {
  writeSaved('lifehub-logs-open', { kind: 'log', key: logsKey });
  writeSaved('lifehub-why-tab', 'logs');
  enter('why');
}
