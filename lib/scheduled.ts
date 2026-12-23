/**
 * Later (2026-12-23): a task with a start day still ahead waits on its site's "Later" shelf, off All,
 * the site's main list and its open count, and comes back by itself on that day.
 *
 * A task's start day, first found wins:
 *  1. the Day set on Life Hub (task pop-out Day / day menu; the Priority entry's `due`);
 *  2. a Self task's own day (`SelfItem.due`, for `self:<id>` and `<site>:self:<id>`);
 *  3. the day its site says to do it (`TaskItem.scheduled`, e.g. Role Hub's "Do on").
 * A site's own due date (a deadline) never hides anything. Items already in Doing Now (Action List /
 * On Deck) stay where they are: Randy put them there.
 */
import { metricsAfterLocalComplete } from './actionable';
import type { LaneMap } from './priorityPins';
import type { SourceId, SourceSnapshot, TaskItem } from './types';

export const LATER_SHELF = { id: 'later', label: 'Later' } as const;

const day10 = (s?: string) => (s ? s.slice(0, 10) : undefined);

/** The Self item id behind a key, if it's a Self task (`self:<id>` or `<site>:self:<id>`). */
function selfIdOf(source: string, id: string): string | undefined {
  if (source === 'self') return id.startsWith('list:') || id.startsWith('ftask:') ? undefined : id;
  return id.startsWith('self:') ? id.slice(5) : undefined;
}

export function startDayOf(source: string, task: Pick<TaskItem, 'id' | 'scheduled'>, lanes: LaneMap, selfDue: ReadonlyMap<string, string>): string | undefined {
  const lane = lanes[`${source}:${task.id}`];
  if (lane?.due) return day10(lane.due);
  const selfId = selfIdOf(source, task.id);
  if (selfId && selfDue.get(selfId)) return day10(selfDue.get(selfId));
  return day10(task.scheduled);
}

/** Move tasks whose start day is after `today` onto the Later shelf (soonest first), dropping them from the counts. */
export function withLaterShelf(snap: SourceSnapshot, source: SourceId, lanes: LaneMap, selfDue: ReadonlyMap<string, string>, today: string): SourceSnapshot {
  const later = new Map<string, string>();
  for (const t of snap.tasks) {
    if (t.status === 'done' || t.kind === 'habit' || t.id.startsWith('habit-')) continue;
    if (lanes[`${source}:${t.id}`]?.lane) continue;
    const day = startDayOf(source, t, lanes, selfDue);
    if (day && day > today) later.set(t.id, day);
  }
  if (!later.size) return snap;
  // Counts drop the way they do when the item is finished on Life Hub, but the done counters stay.
  let metrics = snap.metrics;
  for (const id of later.keys()) metrics = metricsAfterLocalComplete(source, { ...snap, metrics }, id);
  metrics = { ...metrics };
  for (const k of ['done', 'completedTasks']) {
    if (k in (snap.metrics || {})) metrics[k] = snap.metrics[k];
    else delete metrics[k];
  }
  const items = snap.tasks
    .filter(t => later.has(t.id))
    .map(t => ({ ...t, startsOn: later.get(t.id)! }))
    .sort((a, b) => a.startsOn.localeCompare(b.startsOn));
  const shelves = [...(snap.shelves || []).filter(s => s.id !== LATER_SHELF.id), { ...LATER_SHELF, items }];
  return {
    ...snap,
    tasks: snap.tasks.filter(t => !later.has(t.id)),
    featured: snap.featured.filter(f => !later.has(f.id)),
    shelves,
    metrics: { ...metrics, later: items.length },
  };
}

/** "Jan 8" for a YYYY-MM-DD day. */
export function shortDay(day: string): string {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString([], { month: 'short', day: 'numeric' });
}
