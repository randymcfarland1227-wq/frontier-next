'use client';

import { useEffect, useMemo, useState } from 'react';
import { Icon } from '../sticker/Icon';
import type { CompletionLedger } from '../../lib/completions';
import type { TaskItem } from '../../lib/types';
import { dayKey } from '../../lib/energy';
import { eventStart, type ScheduleSnapshot } from '../../lib/schedule';
import { getHabitSchedule, TICKTICK_DAYLOG_EVENT } from '../../lib/ticktickDone';
import { useTickTickOff } from '../../lib/ticktickLog';
import {
  baseHabitId, clockLabel, HABIT_TIMING_EVENT, headsUp, isNearlyDaily, loadTimingEdits, saveTimingEdit, timingFor,
} from '../../lib/habitTiming';
import { sourceById } from '../../lib/sources';
import type { SourceId, SourceSnapshot } from '../../lib/types';

/** Re-read the habit schedule after each TickTick pull, and tick the clock every minute. */
function useHabitClock() {
  const [now, setNow] = useState(() => new Date());
  const [schedule, setSchedule] = useState(getHabitSchedule);
  const [edits, setEdits] = useState(loadTimingEdits);
  useEffect(() => {
    const pull = () => setSchedule(getHabitSchedule());
    const timing = () => setEdits(loadTimingEdits());
    const tick = window.setInterval(() => { setNow(new Date()); pull(); }, 60_000);
    window.addEventListener(TICKTICK_DAYLOG_EVENT, pull);
    window.addEventListener(HABIT_TIMING_EVENT, timing);
    return () => {
      window.clearInterval(tick);
      window.removeEventListener(TICKTICK_DAYLOG_EVENT, pull);
      window.removeEventListener(HABIT_TIMING_EVENT, timing);
    };
  }, []);
  return { now, schedule, edits };
}

/** Rows shown before "Show more". */
const FOLD = 6;
const things = (n: number) => (n === 1 ? '1 thing' : `${n} things`);

/**
 * Night-before heads-up (top of the Daily Brief; Randy named it, Dec 15). What's coming that isn't
 * an every-day thing: habits on a weekly or longer rhythm (weigh-in, waist, photos) and one-off tasks
 * like vacuuming the car. From 5 PM it shows tomorrow; earlier in the day, today's non-daily habits
 * (today's tasks are already in Do today), with a time and a late mark where a habit has a set time.
 */
export function HeadsUp({ ledger, schedule: cal, snapshots, complete }: {
  ledger?: CompletionLedger;
  schedule: ScheduleSnapshot | null;
  snapshots?: Record<SourceId, SourceSnapshot>;
  complete?: (source: SourceId, t: TaskItem) => void;
}) {
  const { now, schedule, edits } = useHabitClock();
  const off = useTickTickOff();
  const [editing, setEditing] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const events = useMemo(
    () => (cal?.events || [])
      .filter(e => e.myStatus === 'owner' || e.myStatus === 'yes')
      .map(e => ({ id: e.id, title: e.title, start: eventStart(e), allDay: e.allDay })),
    [cal],
  );
  const tasks = useMemo(
    () => Object.entries(snapshots || {}).flatMap(([source, snap]) => (snap?.tasks || []).map(task => ({ source, task }))),
    [snapshots],
  );
  const hu = headsUp(schedule, ledger, now, { edits, events, off, tasks });
  const evening = hu.when === 'tomorrow';
  const todayKey = dayKey(now);
  const asTask = (id: string, title: string): TaskItem => ({ id, title, status: 'open', kind: 'habit', due: todayKey });
  const findTask = (source: string, id: string) => snapshots?.[source as SourceId]?.tasks?.find(t => t.id === id);

  if (!schedule && !tasks.length) return null;
  if (!hu.items.length && !editing) return null;

  const rows = hu.items;
  const shown = showAll ? rows : rows.slice(0, FOLD);
  const left = rows.filter(i => !i.done);
  const firstBy = left.find(i => i.by)?.by;
  const head = evening ? 'Tomorrow' : now.getHours() < 12 ? 'This morning' : 'Today';
  const sub = editing ? 'Pick which habits show here and by when.'
    : evening ? (left.length ? `${things(left.length)} coming up${firstBy ? `, the first by ${clockLabel(firstBy)}` : ''}` : 'Nothing coming up tomorrow')
    : !left.length ? 'All done'
    : left.some(i => i.late) ? `${clockLabel(left.find(i => i.late)!.by!)} has passed. You can still log it.`
    : `${things(left.length)} left${firstBy ? `, by ${clockLabel(firstBy)}` : ''}`;

  return (
    <section className={`sk-hu${evening ? '' : ' is-morning'}`} aria-label="Night-before heads-up">
      <div className="sk-hu-top">
        <div className="sk-hu-tile" aria-hidden="true">
          <span>{hu.day.toLocaleDateString([], { weekday: 'short' }).toUpperCase()}</span>
          <b>{hu.day.getDate()}</b>
        </div>
        <div className="sk-hu-hl">
          <span className="sk-hu-eyebrow"><Icon name={evening ? 'moon' : 'sun'} size={12} />Night-before heads-up</span>
          <h3 className="sk-hu-title">{head}</h3>
          <p className="sk-hu-sub">{sub}</p>
        </div>
        <button type="button" className="sk-hu-gear" aria-pressed={editing} aria-label={editing ? 'Done setting times' : 'Set times'} title="Choose which habits show here and by when" onClick={() => setEditing(v => !v)}>
          <Icon name={editing ? 'check' : 'settings'} size={17} />
        </button>
      </div>

      {editing ? <TimingEditor schedule={schedule || []} edits={edits} /> : <>
        {rows.length ? <ol className="sk-hu-tl">
          {shown.map((i, n) => {
            const same = n > 0 && shown[n - 1].by === i.by;
            return (
              <li key={i.id} className={`is-${i.kind}${i.done ? ' is-done' : ''}${i.late ? ' is-late' : ''}`}>
                <time className={same ? 'is-same' : undefined}>{i.by ? clockLabel(i.by) : 'Any time'}</time>
                <span className="sk-hu-rail"><span className="sk-hu-dot" /></span>
                <span className="sk-hu-what">
                  <b>{i.title}</b>
                  {i.cue || i.late || i.kind === 'task' ? <small>{[i.late ? 'Time passed' : '', i.cue, i.kind === 'task' ? sourceById[i.source as SourceId]?.shortName || 'Task' : ''].filter(Boolean).join(' · ')}</small> : null}
                </span>
                {!evening && complete ? (
                  <button type="button" className="sk-hu-ok" disabled={i.done} aria-label={`${i.done ? 'Done' : 'Mark done'}: ${i.title}`} title={i.kind === 'habit' ? 'Checks it in on TickTick' : 'Marks it done'} onClick={() => i.kind === 'habit' ? complete('ticktick', asTask(i.id, i.title)) : (() => { const t = findTask(i.source!, i.id); if (t) complete(i.source as SourceId, t); })()}>
                    <Icon name="check" size={17} />
                  </button>
                ) : <span />}
              </li>
            );
          })}
        </ol> : null}
        {rows.length > FOLD ? <button type="button" className="sk-hu-more" aria-expanded={showAll} onClick={() => setShowAll(v => !v)}>
          {showAll ? 'Show less' : `Show ${rows.length - FOLD} more`}
        </button> : null}
        {rows.some(i => i.kind === 'task') ? <p className="sk-hu-key" aria-hidden="true"><span><i />Habit</span><span><i className="is-task" />Task</span></p> : null}
      </>}
    </section>
  );
}

function TimingEditor({ schedule, edits }: { schedule: NonNullable<ReturnType<typeof getHabitSchedule>>; edits: ReturnType<typeof loadTimingEdits> }) {
  const habits = schedule
    .filter(h => h.title && !isNearlyDaily(h))
    .map(h => ({ h, t: timingFor(h, edits), hidden: Boolean(edits[baseHabitId(h.id)]?.off) }))
    .sort((a, b) => Number(a.hidden) - Number(b.hidden) || (a.t?.by || '99').localeCompare(b.t?.by || '99') || a.h.title!.localeCompare(b.h.title!));
  const set = (id: string, patch: { by?: string; cue?: string; off?: boolean }) => {
    const cur = timingFor(schedule.find(h => h.id === id)!, edits) || {};
    saveTimingEdit(id, { by: cur.by, cue: cur.cue, ...patch });
  };
  return (
    <div className="sk-hu-editor">
      <p className="sk-hu-also">Your habits that don’t come round every day. Give one a time if it has to happen by then. Kept on this device.</p>
      <ul className="sk-hu-rows">
        {habits.map(({ h, t, hidden }) => (
          <li key={h.id} className={`sk-hu-row${hidden ? ' is-hidden' : ''}`}>
            <input type="time" className="sk-hu-input" value={t?.by || ''} disabled={hidden} aria-label={`Do ${h.title} by`} onChange={e => set(h.id, { by: e.target.value || undefined })} />
            <span className="sk-hu-main">
              <span className="sk-hu-name">{h.title}</span>
              <input type="text" className="sk-hu-cue" value={t?.cue || ''} disabled={hidden} placeholder="How, e.g. before food" aria-label={`How to do ${h.title}`} onChange={e => set(h.id, { cue: e.target.value || undefined })} />
            </span>
            <button type="button" className="sk-link" onClick={() => hidden ? saveTimingEdit(h.id, null) : saveTimingEdit(h.id, { ...(t || {}), off: true })}>
              {hidden ? 'Show' : 'Hide'}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
