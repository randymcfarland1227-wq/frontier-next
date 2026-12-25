'use client';

import { LATER_SHELF } from '../../lib/scheduled';
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from '../sticker/Icon';
import './rhythm-polish.css';
import type { CompletionLedger } from '../../lib/completions';
import type { TaskItem } from '../../lib/types';
import { dayKey } from '../../lib/energy';
import { eventStart, type ScheduleSnapshot } from '../../lib/schedule';
import { getHabitSchedule, TICKTICK_DAYLOG_EVENT } from '../../lib/ticktickDone';
import { useTickTickOff } from '../../lib/ticktickLog';
import {
  clockLabel, HABIT_TIMING_EVENT, isBedtime, habitsAllHandled, headsUp, isHidden, loadDismissed, loadPopped, saveDismissed, savePopped, isNearlyDaily, loadTimingEdits, saveTimingEdit, timingFor,
} from '../../lib/habitTiming';
import { sourceById } from '../../lib/sources';
import { BedtimeButton } from '../sticker/Bedtime';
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
 * Night-before heads-up (Randy named it, Dec 15). What's coming tomorrow that isn't an every-day
 * thing: habits on a weekly or longer rhythm (weigh-in, waist, photos) and tasks due tomorrow, like
 * vacuuming the car. Randy, Dec 15: it isn't a standing card. Once every habit today is checked in or
 * marked, it pops up once (mode "popup", mounted on Home); after that it sits in Daily Rhythm (mode
 * "card") so he can look again. Randy, Dec 17: from 11 PM to 6 AM it's always in Daily Rhythm, even with
 * nothing coming up, and it carries the Bedtime button (Bedtime.tsx). Randy, Dec 25: once read it can be
 * dismissed from Daily Rhythm (Dismiss in its top row); it stays gone for that night and comes back the next.
 */
export function HeadsUp({ mode, ledger, schedule: cal, snapshots, complete }: {
  mode: 'card' | 'popup';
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
    () => Object.entries(snapshots || {}).flatMap(([source, snap]) => [
      ...(snap?.tasks || []).map(task => ({ source, task })),
      // Tasks waiting on the Later shelf until their start day: the night before, that day is tomorrow.
      ...(snap?.shelves?.find(s => s.id === LATER_SHELF.id)?.items || []).map(task => ({
        source,
        task: { ...task, scheduled: task.scheduled?.slice(0, 10) === task.startsOn ? task.scheduled : task.startsOn },
      })),
    ]),
    [snapshots],
  );
  const allHandled = habitsAllHandled(schedule, ledger, now, off);
  const hu = headsUp(schedule, ledger, now, { edits, events, off, tasks, allHandled });
  // Pops up on its own once a day, when the last habit of the day is checked in or marked.
  const [popped, setPopped] = useState(loadPopped);
  // Already dismissed for this night in Daily Rhythm (read fresh: the card is a separate copy): no pop-up either.
  const popOpen = mode === 'popup' && allHandled && hu.show && hu.items.length > 0 && popped !== dayKey(now) && loadDismissed() !== dayKey(hu.day);
  const closePop = () => { const d = dayKey(now); savePopped(d); setPopped(d); };
  // Dismissed in Daily Rhythm: hidden for the night it's for. A short Undo line shows right after.
  const [dismissed, setDismissed] = useState(loadDismissed);
  const [undoing, setUndoing] = useState(false);
  useEffect(() => {
    if (!undoing) return;
    const t = window.setTimeout(() => setUndoing(false), 8000);
    return () => window.clearTimeout(t);
  }, [undoing]);
  const huDay = dayKey(hu.day);
  const dismiss = () => { saveDismissed(huDay); setDismissed(huDay); setUndoing(true); };
  const undoDismiss = () => { saveDismissed(''); setDismissed(''); setUndoing(false); };
  const okRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!popOpen) return;
    okRef.current?.focus();
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') closePop(); };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  });
  const evening = hu.when === 'tomorrow';
  const bedtime = isBedtime(now);
  const todayKey = dayKey(now);
  const asTask = (id: string, title: string): TaskItem => ({ id, title, status: 'open', kind: 'habit', due: todayKey });
  const findTask = (source: string, id: string) => snapshots?.[source as SourceId]?.tasks?.find(t => t.id === id);

  // From 11 PM to 6 AM the card always shows in Daily Rhythm, even with nothing coming up, for Bedtime.
  const always = mode === 'card' && hu.show;
  if (mode === 'card' && hu.show && dismissed === huDay) {
    return undoing ? (
      <p className="sk-hu-gone" role="status">
        <Icon name="check" size={13} />Heads-up dismissed for tonight
        <button type="button" className="sk-hu-undo" onClick={undoDismiss}>Undo</button>
      </p>
    ) : null;
  }
  if (!always && !schedule && !tasks.length) return null;
  if (mode === 'card' && !hu.show) return null;
  if (!always && !hu.items.length && !editing) return null;

  const rows = hu.items;
  const shown = showAll ? rows : rows.slice(0, FOLD);
  const left = rows.filter(i => !i.done);
  const firstBy = left.find(i => i.by)?.by;
  const head = evening ? (dayKey(hu.day) === todayKey ? 'Today' : 'Tomorrow') : now.getHours() < 12 ? 'This morning' : 'Today';
  const sub = editing ? 'Pick which habits show here and by when.'
    : evening ? (left.length ? `${things(left.length)} coming up${firstBy ? `, the first by ${clockLabel(firstBy)}` : ''}` : 'Nothing coming up tomorrow')
    : !left.length ? 'All done'
    : left.some(i => i.late) ? `${clockLabel(left.find(i => i.late)!.by!)} has passed. You can still log it.`
    : `${things(left.length)} left${firstBy ? `, by ${clockLabel(firstBy)}` : ''}`;

  const card = (popup: boolean) => (
    <section className={`sk-hu${popup ? ' is-popup' : ''}${evening ? '' : ' is-morning'}`} aria-label="Night-before heads-up">
      {popup ? <p className="sk-hu-done"><Icon name="check" size={13} />Every habit for today is handled</p> : null}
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
        {popup ? null : (
          <button type="button" className="sk-hu-x" onClick={dismiss} title="I've read it: hide it for tonight. Tomorrow night's comes back on its own.">
            <Icon name="close" size={14} />Dismiss
          </button>
        )}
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
      {bedtime || popup ? (
        <div className="sk-hu-foot">
          {bedtime ? <BedtimeButton /> : null}
          {popup ? <button ref={okRef} type="button" className="sk-hu-gotit" onClick={closePop}>Got it</button> : null}
        </div>
      ) : null}
    </section>
  );

  const host = popOpen && typeof document !== 'undefined' ? document.querySelector('.sk-app') || document.body : null;
  if (mode === 'card') return card(false);
  return <>
    {host ? createPortal(
      <div className="sk-hu-pop" role="dialog" aria-modal="true" aria-label="Night-before heads-up">
        <button type="button" className="sk-hu-scrim" aria-label="Close" onClick={closePop} />
        {card(true)}
      </div>,
      host,
    ) : null}
  </>;
}

function TimingEditor({ schedule, edits }: { schedule: NonNullable<ReturnType<typeof getHabitSchedule>>; edits: ReturnType<typeof loadTimingEdits> }) {
  const habits = schedule
    .filter(h => h.title && !isNearlyDaily(h))
    .map(h => ({ h, t: timingFor(h, edits), hidden: isHidden(h.id, edits) }))
    .sort((a, b) => Number(a.hidden) - Number(b.hidden) || (a.t?.by || '99').localeCompare(b.t?.by || '99') || a.h.title!.localeCompare(b.h.title!));
  const set = (id: string, patch: { by?: string; cue?: string; off?: boolean }) => {
    const cur = timingFor(schedule.find(h => h.id === id)!, edits) || {};
    saveTimingEdit(id, { by: cur.by, cue: cur.cue, off: false, ...patch });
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
            <button type="button" className="sk-link" onClick={() => saveTimingEdit(h.id, { by: t?.by, cue: t?.cue, off: !hidden })}>
              {hidden ? 'Show' : 'Hide'}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
