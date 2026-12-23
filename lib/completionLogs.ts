/**
 * Check-off companions (Randy, Dec 23). Some TickTick habits and tasks have a log or a space that goes
 * with them. Checking one off on Life Hub still finishes it right away, as before; then this offers the
 * matching log in a pop-out, dated today and ready to type in:
 *  - guided: a Why › Logs routine with the same name (Next Step Awareness, Life Path, any weekly review
 *    he adds there) → its questions, each with an answer box.
 *  - weigh: the weigh-in and waist habits → Body's weight tracker (lib/weighIns.ts).
 *  - space: a session that lives on another site (music sessions, vocal warm-ups, Venture Sweep) → a
 *    one-tap way to open that site's page inside Life Hub.
 * Closing the pop-out or leaving it empty saves nothing, so there are no blank entries, and nothing about
 * the check-off ever waits on it.
 */
import { readSaved } from './storage';
import { BEING_KEY, STARTERS, type BeingItem } from './being';
import type { SpaceId } from './types';

export const OFFER_LOG_EVENT = 'lifehub:offer-log';

export type LogTarget =
  | { kind: 'guided'; itemId?: string; starter?: number; title: string }
  | { kind: 'weigh'; focus: 'weight' | 'waist' }
  | { kind: 'space'; space: SpaceId; name: string; what: string };

export type LogOffer = { target: LogTarget; taskTitle: string };

const WEIGH_IN_HABIT = '6afc0f8e8f087a59c826d494'; // Weigh-in — Morning, Before Food
const WAIST_HABIT = '6afc0f928f08cf67d963cb7a'; // Measure Belly (Waist at Navel)

const plain = (s: string) =>
  s
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
/** Drops the filler words, unless that leaves nothing ("Weekly Review" stays "weekly review"). */
const norm = (s: string) => plain(s).replace(/\b(review|reviews|weekly|log)\b/g, ' ').replace(/\s+/g, ' ').trim() || plain(s);

/** Same name, give or take "Review" / "Weekly" and punctuation: "Next Step Awareness Review" ↔ "Next Step Awareness". */
export function sameName(a: string, b: string): boolean {
  const x = norm(a);
  const y = norm(b);
  if (!x || !y) return false;
  if (x.length < 6 || y.length < 6) return x === y;
  return x === y || x.includes(y) || y.includes(x);
}

function guidedItems(): BeingItem[] {
  const s = readSaved<Record<string, BeingItem & { kind?: string }>>(BEING_KEY, {});
  return Object.values(s && typeof s === 'object' ? s : {}).filter((v): v is BeingItem => Boolean(v && v.kind === 'item' && !v.gone));
}

/** The log that goes with a TickTick habit or task, or null when it has none. */
export function logTargetFor(id: string, title: string): LogTarget | null {
  const raw = id.replace(/^habit-/, '');
  const t = title.toLowerCase();
  if (raw === WEIGH_IN_HABIT || /\bweigh[\s-]?in\b/.test(t)) return { kind: 'weigh', focus: 'weight' };
  if (raw === WAIST_HABIT || /measure belly|\bwaist\b/.test(t)) return { kind: 'weigh', focus: 'waist' };

  const item = guidedItems().find((i) => sameName(i.title, title));
  if (item) return { kind: 'guided', itemId: item.id, title: item.title };
  // Not set up in Logs yet but one of its starting routines: the first save adds it there too.
  const starter = STARTERS.findIndex((s) => sameName(s.title, title));
  if (starter >= 0) return { kind: 'guided', starter, title: STARTERS[starter].title };

  if (/^music\s+session/.test(t)) return { kind: 'space', space: 'musichub', name: 'My Music Hub', what: 'Open today’s session in Music Hub' };
  if (/vocal (training|warm)/.test(t)) return { kind: 'space', space: 'musichub', name: 'My Music Hub', what: 'Open Vocal Glow in Music Hub' };
  if (/venture sweep/.test(t)) return { kind: 'space', space: 'income', name: 'Venture Lab', what: 'Update active pursuits and next steps in Venture Lab' };
  return null;
}

/** Called right after a TickTick check-off is recorded. Never throws and never blocks the check-off. */
export function offerCompletionLog(id: string, title: string | undefined) {
  if (typeof window === 'undefined' || !title) return;
  try {
    const target = logTargetFor(id, title);
    if (!target) return;
    window.dispatchEvent(new CustomEvent<LogOffer>(OFFER_LOG_EVENT, { detail: { target, taskTitle: title } }));
  } catch {
    /* a log is a nice-to-have; the check-off already happened */
  }
}
