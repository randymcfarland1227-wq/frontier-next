'use client';

import { useEffect, useMemo, useState } from 'react';
import { Circle } from '../sticker/kit';
import { Icon } from '../sticker/Icon';
import type { CompletionLedger } from '../../lib/completions';
import type { TaskItem } from '../../lib/types';
import { dayKey, habitDueOn } from '../../lib/energy';
import { eventStart, type ScheduleSnapshot } from '../../lib/schedule';
import { getHabitSchedule, TICKTICK_DAYLOG_EVENT } from '../../lib/ticktickDone';
import { useTickTickOff } from '../../lib/ticktickLog';
import {
  baseHabitId, clockLabel, HABIT_TIMING_EVENT, headsUp, loadTimingEdits, MACROS_HABIT_ID, saveTimingEdit, timingFor,
} from '../../lib/habitTiming';
import { EatingCheck } from './EatingCheck';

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

const longDay = (d: Date) => d.toLocaleDateString([], { weekday: 'long', month: 'short', day: 'numeric' });

/**
 * Night-before heads-up (top of the Daily Brief; Randy chose the name, Dec 15): habits that have a set time, shown before the time passes.
 * From 5 PM it shows tomorrow morning; the rest of the day it shows today's, with a late mark once
 * a time has gone by. In the evening it also asks how eating went (the looser macros check).
 */
export function HeadsUp({ ledger, schedule: cal, completeHabit }: {
  ledger?: CompletionLedger;
  schedule: ScheduleSnapshot | null;
  completeHabit?: (t: TaskItem) => void;
}) {
  const { now, schedule, edits } = useHabitClock();
  const off = useTickTickOff();
  const [editing, setEditing] = useState(false);
  const events = useMemo(
    () => (cal?.events || [])
      .filter(e => e.myStatus === 'owner' || e.myStatus === 'yes')
      .map(e => ({ id: e.id, title: e.title, start: eventStart(e), allDay: e.allDay })),
    [cal],
  );
  const hu = headsUp(schedule, ledger, now, { edits, events, off });
  const evening = hu.when === 'tomorrow';
  const todayKey = dayKey(now);
  const macros = (schedule || []).find(h => h.id === MACROS_HABIT_ID);
  const macrosDue = Boolean(macros && habitDueOn(macros, now)) && !off[MACROS_HABIT_ID];
  const macrosDone = Boolean(ledger && Object.values(ledger.entries).some(e => e.source === 'ticktick' && e.taskId === MACROS_HABIT_ID && dayKey(new Date(e.completedAt)) === todayKey && (!e.reopenedAt || e.reopenedAt < e.completedAt)));
  const askEating = evening && macrosDue;
  const asTask = (id: string, title: string): TaskItem => ({ id, title, status: 'open', kind: 'habit', due: todayKey });
  const checkMacros = completeHabit && macros && macrosDue ? () => completeHabit(asTask(macros.id, macros.title || 'Hit Macros')) : undefined;

  if (!schedule) return null;
  if (!hu.items.length && !askEating && !editing) return null;

  const title = evening ? 'Tomorrow morning' : now.getHours() < 4 ? 'Later this morning' : 'Today';
  const left = hu.items.filter(i => !i.done).length;

  return (
    <section className={`sk-hu${evening ? ' is-evening' : ''}`} aria-label="Night-before heads-up">
      <header className="sk-hu-head">
        <span className="sk-hu-badge"><Icon name="sun" size={12} />Night-before heads-up</span>
        <span className="sk-hu-title">{title}</span>
        <span className="sk-hu-day">{longDay(hu.day)}</span>
        <button type="button" className="sk-link sk-hu-edit" aria-pressed={editing} onClick={() => setEditing(v => !v)} title="Choose which habits show here and by when">
          {editing ? 'Done' : 'Set times'}
        </button>
      </header>

      {editing ? <TimingEditor schedule={schedule} edits={edits} /> : <>
        {hu.items.length ? <ul className="sk-hu-rows">
          {hu.items.map(i => (
            <li key={i.id} className={`sk-hu-row${i.done ? ' is-done' : ''}${i.late ? ' is-late' : ''}`}>
              <span className="sk-hu-time">{i.by ? `by ${clockLabel(i.by)}` : 'any time'}</span>
              <span className="sk-hu-main">
                <span className="sk-hu-name">{i.title}</span>
                <small>{[i.late ? 'Time passed · you can still log it' : '', i.done ? 'Done' : '', i.cue].filter(Boolean).join(' · ')}</small>
              </span>
              {!evening && !i.done && completeHabit ? <span className="sk-hu-check"><Circle onDone={() => completeHabit(asTask(i.id, i.title))} label={`Done: ${i.title}`} /></span> : null}
            </li>
          ))}
        </ul> : null}
        {evening && left ? <p className="sk-hu-note">{left === 1 ? 'One thing to catch tomorrow before its time.' : `${left} things to catch tomorrow before their time.`} Leave what you need out tonight so it’s the first thing you see.</p> : null}
        {hu.early.length ? <p className="sk-hu-note">
          First on the calendar: {hu.early.slice(0, 2).map(e => `${e.title} at ${e.start.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`).join(', ')}
        </p> : null}
        {askEating ? <EatingCheck compact checkIn={checkMacros} checkedIn={macrosDone} /> : null}
      </>}
    </section>
  );
}

function TimingEditor({ schedule, edits }: { schedule: NonNullable<ReturnType<typeof getHabitSchedule>>; edits: ReturnType<typeof loadTimingEdits> }) {
  const habits = schedule.filter(h => h.title).map(h => ({ h, t: timingFor(h, edits) }));
  const timed = habits.filter(x => x.t).sort((a, b) => (a.t!.by || '99').localeCompare(b.t!.by || '99'));
  const others = habits.filter(x => !x.t).sort((a, b) => a.h.title!.localeCompare(b.h.title!));
  const set = (id: string, patch: { by?: string; cue?: string; off?: boolean }) => {
    const cur = timingFor(schedule.find(h => h.id === id)!, edits) || {};
    saveTimingEdit(id, { by: cur.by, cue: cur.cue, ...patch });
  };
  return (
    <div className="sk-hu-editor">
      <p className="sk-hu-note">These show the night before and that morning. Times are kept on this device.</p>
      <ul className="sk-hu-rows">
        {timed.map(({ h, t }) => (
          <li key={h.id} className="sk-hu-row is-edit">
            <input type="time" className="sk-hu-input" value={t!.by || ''} aria-label={`Do ${h.title} by`} onChange={e => set(h.id, { by: e.target.value || undefined })} />
            <span className="sk-hu-main">
              <span className="sk-hu-name">{h.title}</span>
              <input type="text" className="sk-hu-cue" value={t!.cue || ''} placeholder="How, e.g. before food" aria-label={`How to do ${h.title}`} onChange={e => set(h.id, { cue: e.target.value || undefined })} />
            </span>
            <button type="button" className="sk-link" onClick={() => saveTimingEdit(h.id, { off: true })} title="Stop showing this habit in the heads-up">Remove</button>
          </li>
        ))}
      </ul>
      {others.length ? <label className="sk-hu-add">
        <span>Add a habit:</span>
        <select value="" onChange={e => { if (e.target.value) saveTimingEdit(e.target.value, { by: '09:00' }); }}>
          <option value="">Pick one…</option>
          {others.map(({ h }) => <option key={h.id} value={baseHabitId(h.id)}>{h.title}</option>)}
        </select>
      </label> : null}
    </div>
  );
}

