/**
 * Subtasks across rounds of a repeating task (Randy, Dec 30).
 *
 * A TickTick repeating task keeps one id, so every round shares one Doing Now entry and its subtasks.
 * When a round is finished and the next one comes up, the finished subtasks of the last round should not
 * come back — unless the subtask is itself an interval (repeating) task, which comes back unticked:
 *
 * - Plain or bill subtask: finished last round → dropped. Still open → carried into the new round.
 * - Linked one-off task: finished last round → dropped (unlinked; its finish stays on its own site).
 * - Linked repeating Self task (`self:self-rep-<rule>-<day>`): follows its series. Once a newer occurrence
 *   exists the link moves to it; until then it's 'next': hidden from the pop-out and left out of the count.
 * - Linked repeating TickTick task: kept; its last-round finish is remembered in `prevDone`, so it reads open
 *   (or hidden while waiting for its next round) until it's finished again.
 *
 * A new round = the parent is open again with a finish recorded since its last round (`entry.round`) and its
 * current occurrence is due on or after that finish's day. A subtask added after that finish belongs to the new
 * round and is never touched. Pure functions; PriorityBoard and makeDueSelfRepeats call them.
 */
import type { CompletionLedger } from './completions';
import type { BeforeStep, LaneEntry, LaneMap } from './priorityPins';

const titleKey = (t?: string) => (t || '').toLowerCase().replace(/\s+/g, ' ').trim();

/** Every finish recorded for a pin key. A repeating TickTick task finished in TickTick comes back as a copy with
 *  its own id and the same name (lib/syncState.ts collapseTickTickCopies), so for TickTick a same-named finish counts too. */
function finishes(ledger: CompletionLedger | undefined, key: string, title?: string): string[] {
  const i = key.indexOf(':');
  if (i < 0 || !ledger) return [];
  const prefix = `${key.slice(0, i)}::${key.slice(i + 1)}`;
  const name = key.startsWith('ticktick:') ? titleKey(title) : '';
  const out: string[] = [];
  for (const [k, e] of Object.entries(ledger.entries)) {
    if (!e?.completedAt) continue;
    if (k === prefix || k.startsWith(`${prefix}::`) || (name && e.source === 'ticktick' && titleKey(e.title) === name)) out.push(e.completedAt);
  }
  return out;
}

/** Most recent finish recorded for a pin key ('' = none). */
export function lastDone(ledger: CompletionLedger | undefined, key: string, title?: string): string {
  return finishes(ledger, key, title).reduce((a, b) => (b > a ? b : a), '');
}

/** Days it was finished on (a repeating task gets finished on more than one). */
function doneDays(ledger: CompletionLedger, key: string, title?: string): number {
  return new Set(finishes(ledger, key, title).map(localDay)).size;
}

const localDay = (iso: string) => {
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/** A repeating Self occurrence: its rule and day. */
export function selfRepeatOf(pin: string): { rule: string; day: string } | null {
  const m = /^self:self-rep-(.+)-(\d{4}-\d{2}-\d{2})$/.exec(pin);
  return m ? { rule: m[1], day: m[2] } : null;
}

/** When a subtask was added (its id is `s-<ms>`); 0 = unknown. */
const addedAt = (s: BeforeStep) => Number(/^s-(\d{12,})/.exec(s.id)?.[1]) || 0;

export type RoundCtx = {
  ledger: CompletionLedger;
  /** Open now, anywhere in Life Hub */
  isOpen: (key: string) => boolean;
  /** The day the parent's current round is due (TickTick), if known */
  dueOf: (key: string) => string | undefined;
  /** A plain or bill subtask is done (bill = paid) */
  stepDone: (s: BeforeStep) => boolean;
  /** A task's name (TickTick finishes made in TickTick are matched by name) */
  titleOf?: (key: string) => string | undefined;
  /** Newest occurrence made so far of a repeating Self rule, and whether it's done */
  newest: (rule: string) => { key: string; day: string; done: boolean } | undefined;
};

/** How a linked subtask reads in this round. 'next' = a repeating task finished last round, not back yet. */
export function linkedState(step: BeforeStep, ctx: Pick<RoundCtx, 'ledger' | 'isOpen' | 'titleOf'>): 'done' | 'open' | 'next' {
  const pin = step.pin!;
  const last = lastDone(ctx.ledger, pin, ctx.titleOf?.(pin) || step.text);
  if (step.prevDone) {
    if (last > step.prevDone) return 'done';
    return ctx.isOpen(pin) ? 'open' : 'next';
  }
  return !ctx.isOpen(pin) || last ? 'done' : 'open';
}

/** The finish that starts a new round for this entry, or '' when it's still the same round. */
export function newRound(key: string, entry: LaneEntry | undefined, ctx: RoundCtx): string {
  if (!entry?.subs?.length || !key.startsWith('ticktick:') || !ctx.isOpen(key)) return '';
  const done = lastDone(ctx.ledger, key, ctx.titleOf?.(key) || entry.title);
  if (!done || done <= (entry.round || '')) return '';
  const due = ctx.dueOf(key);
  return due && due >= localDay(done) ? done : '';
}

/** A repeating Self link moves to its newest occurrence once that one is newer and the linked one is finished. */
function follow(step: BeforeStep, ctx: RoundCtx): BeforeStep {
  const rep = step.pin ? selfRepeatOf(step.pin) : null;
  if (!rep) return step;
  const newest = ctx.newest(rep.rule);
  if (!newest || newest.day <= rep.day || newest.done || ctx.isOpen(step.pin!) || !lastDone(ctx.ledger, step.pin!)) return step;
  return { ...step, pin: newest.key, prevDone: undefined };
}

/** The subtasks the new round starts with (`since` = the finish that ended the last round). */
export function rollSubs(subs: BeforeStep[], since: string, ctx: RoundCtx): BeforeStep[] {
  const cut = Date.parse(since);
  const out: BeforeStep[] = [];
  for (const s of subs) {
    if (addedAt(s) > cut) {
      out.push(s);
      continue;
    }
    if (!s.pin) {
      if (!ctx.stepDone(s)) out.push(s);
      continue;
    }
    const state = linkedState(s, ctx);
    if (state !== 'done') {
      out.push(s);
      continue;
    }
    const title = ctx.titleOf?.(s.pin) || s.text;
    const last = lastDone(ctx.ledger, s.pin, title);
    if (selfRepeatOf(s.pin)) {
      const moved = follow(s, ctx);
      out.push(moved.pin !== s.pin ? moved : { ...s, prevDone: last || since });
    } else if (s.pin.startsWith('ticktick:') && (ctx.isOpen(s.pin) || doneDays(ctx.ledger, s.pin, title) >= 2)) {
      out.push({ ...s, prevDone: last || since });
    }
    // Anything else finished last round: dropped.
  }
  return out;
}

/** Start new rounds and move repeating Self links on. Returns the changed map, or null when nothing changed. */
export function rollRounds(map: LaneMap, ctx: RoundCtx, at = new Date().toISOString()): LaneMap | null {
  let next: LaneMap | null = null;
  for (const [key, entry] of Object.entries(map)) {
    if (!entry?.subs?.length) continue;
    const since = newRound(key, entry, ctx);
    let subs = since ? rollSubs(entry.subs, since, ctx) : entry.subs;
    const followed = subs.map(s => follow(s, ctx));
    if (followed.some((s, i) => s !== subs[i])) subs = followed;
    if (!since && subs === entry.subs) continue;
    next = next || { ...map };
    next[key] = { ...entry, subs: subs.length ? subs : undefined, ...(since ? { round: since } : {}), at };
  }
  return next;
}
