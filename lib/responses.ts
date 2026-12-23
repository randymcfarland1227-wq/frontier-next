/**
 * Role Hub "Response required" items (`taskType: 'response'`): a company is waiting on Randy.
 * They are their own type, not tasks: Home shows them in one red box (ResponseRequired.tsx) and they
 * are taken out of the Role Hub task list, the Daily Brief and every open count, so nothing shows twice.
 */

import { metricsAfterLocalComplete } from './actionable';
import type { SourceSnapshot, TaskItem } from './types';

const isOpenResponse = (t: TaskItem) => t.taskType === 'response' && t.status !== 'done';

/** Open items, soonest reply-by first, then the longest wait. */
export function openResponses(snap?: SourceSnapshot): TaskItem[] {
  return (snap?.tasks || [])
    .filter(isOpenResponse)
    .sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999') || (a.received || '9999').localeCompare(b.received || '9999'));
}

/** The Role snapshot without them, for lists and counts. */
export function withoutResponses(snap: SourceSnapshot): SourceSnapshot {
  const ids = new Set(snap.tasks.filter(isOpenResponse).map(t => t.id));
  if (!ids.size) return snap;
  let metrics = snap.metrics;
  for (const id of ids) metrics = metricsAfterLocalComplete('role', { ...snap, metrics }, id);
  return { ...snap, metrics, tasks: snap.tasks.filter(t => !ids.has(t.id)), featured: snap.featured.filter(f => !ids.has(f.id)) };
}

/** "Response required · Company — Role · due 2026-12-23" → company and role. */
export function responseWho(detail = ''): { company: string; role: string } {
  const text = detail.replace(/^\s*Response required\s*·\s*/i, '').replace(/\s*·\s*due \d{4}-\d{2}-\d{2}\s*$/i, '').trim();
  const cut = text.indexOf(' — ');
  return cut < 0 ? { company: text, role: '' } : { company: text.slice(0, cut).trim(), role: text.slice(cut + 3).trim() };
}

const dayNumber = (day: string) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(day);
  return m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) / 86_400_000 : NaN;
};

export function waitingLabel(received: string | undefined, today: string): string {
  const days = dayNumber(today) - dayNumber(received || '');
  if (!Number.isFinite(days)) return '';
  return days <= 0 ? 'Came in today' : `Waiting ${days} ${days === 1 ? 'day' : 'days'}`;
}

export function replyByLabel(due: string | undefined, today: string): { text: string; late: boolean } | null {
  const at = dayNumber(due || '');
  if (!Number.isFinite(at)) return null;
  const left = at - dayNumber(today);
  const day = new Date(at * 86_400_000).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' });
  if (left < 0) return { text: `Reply was due ${day}`, late: true };
  return { text: left === 0 ? 'Reply by today' : left === 1 ? 'Reply by tomorrow' : `Reply by ${day}`, late: left === 0 };
}
