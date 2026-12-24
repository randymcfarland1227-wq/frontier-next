'use client';

/**
 * The Self add box (task, project, log done, ongoing goal, thought, idea…), taken out of the Self page's
 * CapturesPanel so the same form also opens from Home's + quick add (Randy, Dec 23). Same fields, same saves.
 */
import { FormEvent, useEffect, useRef, useState, type ReactNode } from 'react';
import { addSelfProject } from '../../lib/selfProjects';
import { addOngoingGoal } from '../../lib/ongoingGoals';
import { CAPTURE_KINDS, type CaptureKind } from '../../lib/captures';
import type { FocusArea } from '../../lib/focusAreas';
import type { SourceId } from '../../lib/types';
import { Icon } from '../sticker/Icon';
import { BulkAdd } from './BulkAdd';

/** Where a Self task can be moved (it then shows in that site's card). */
export const MOVE_TO: Array<[string, string]> = [
  ['radall', 'Finances'],
  ['repair', 'Repair Log'],
  ['role', 'Role Hub'],
  ['move', 'Move OS'],
  ['income', 'Venture Lab'],
  ['resale', 'Resale Hub'],
  ['candle', 'Peculiar Candle'],
];

const siteName = (id: string) => MOVE_TO.find(([x]) => x === id)?.[1] || 'Self';

export type SelfAddKind = 'project' | 'task' | 'log' | 'ongoing' | CaptureKind;
type Kind = SelfAddKind;

export const SELF_ADD_KINDS: Array<{ id: Kind; label: string }> = [
  { id: 'task', label: 'Task' },
  { id: 'project', label: 'Project' },
  { id: 'log', label: 'Log done' },
  { id: 'ongoing', label: 'Ongoing goal' },
  ...CAPTURE_KINDS,
];
const KINDS = SELF_ADD_KINDS;
const KIND_LABEL = Object.fromEntries(CAPTURE_KINDS.map(k => [k.id, k.label])) as Record<CaptureKind, string>;

export function localDay(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Today → now; an earlier day → noon that day, so it lands on the right day everywhere. */
function loggedAt(day: string) {
  if (!day || day >= localDay()) return new Date().toISOString();
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d, 12).toISOString();
}

export function shortDay(iso: string) {
  return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

/** "Added" confirmation that rises in and fades out (skeu.app-style motion; CSS does the easing). */
export function useAddedToast() {
  const [toast, setToast] = useState<{ text: string; open: boolean } | null>(null);
  const toastTimers = useRef<number[]>([]);
  useEffect(() => () => toastTimers.current.forEach(window.clearTimeout), []);
  const show = (text: string) => {
    toastTimers.current.forEach(window.clearTimeout);
    setToast({ text, open: false });
    toastTimers.current = [
      window.setTimeout(() => setToast({ text, open: true }), 30),
      window.setTimeout(() => setToast({ text, open: false }), 2600),
      window.setTimeout(() => setToast(null), 2950),
    ];
  };
  const node = toast ? (
    <p className={`sk-unfoldtoast${toast.open ? ' is-open' : ''}`} role="status">
      <Icon name="check" size={14} />
      {toast.text}
    </p>
  ) : null;
  return { show, node };
}

export type SelfAddProps = {
  areas: FocusArea[];
  onAdd: (input: { kind: CaptureKind; title: string; notes: string; url: string; focusAreaId: string }) => void;
  onAddTask: (title: string, detail: string, focusAreaId: string, due?: string, home?: string) => void;
  /** Record something already done (off-site) so it counts */
  onLogTask: (title: string, detail: string, focusAreaId: string, at: string) => void;
};

export function SelfAddForm({
  full = false,
  areas,
  onAdd,
  onAddTask,
  onLogTask,
  startKind = 'task',
  onAdded,
  showToast: showToastProp,
  toastNode,
}: SelfAddProps & {
  /** Always open (the Self page's full view, and the quick add pop-out) */
  full?: boolean;
  /** Kind picked when it opens (the quick add's tile) */
  startKind?: Kind;
  /** After a task (or several) is added */
  onAdded?: () => void;
  /** The page's own toast, when it has one (CapturesPanel shares it with its row menus) */
  showToast?: (text: string) => void;
  toastNode?: ReactNode;
}) {
  const ownToast = useAddedToast();
  const showToast = showToastProp || ownToast.show;
  const [kind, setKind] = useState<Kind>(startKind);
  const [bulk, setBulk] = useState(false);
  const [title, setTitle] = useState('');
  const [url, setUrl] = useState('');
  /** Site a new task/project is made on ('' = Self) */
  const [home, setHome] = useState('');
  const [notes, setNotes] = useState('');
  const [area, setArea] = useState('');
  const [goalSite, setGoalSite] = useState('');
  const [why, setWhy] = useState('');
  const [doneDay, setDoneDay] = useState(() => localDay());
  const [taskDay, setTaskDay] = useState('');
  const [logged, setLogged] = useState('');
  // The form starts as one line; the kind buttons, link, area and notes open when you click in.
  const [expanded, setExpanded] = useState(false);
  const formOpen = full || expanded || Boolean(title || url || notes);
  const formRef = useRef<HTMLFormElement>(null);
  // Close only when you click or tab somewhere outside the form (Safari doesn't focus buttons on
  // click, so a blur check would fold the form away mid-tap on "Log done").
  useEffect(() => {
    if (!expanded) return;
    const away = (e: Event) => {
      if (!formRef.current || formRef.current.contains(e.target as Node)) return;
      setExpanded(false);
      // Nothing typed: fold back to a plain "Task" box for next time.
      if (!title && !url && !notes) setKind(startKind);
    };
    document.addEventListener('pointerdown', away);
    document.addEventListener('focusin', away);
    return () => {
      document.removeEventListener('pointerdown', away);
      document.removeEventListener('focusin', away);
    };
  }, [expanded, title, url, notes, startKind]);
  const areaName = (id?: string) => areas.find(a => a.id === id)?.name;

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!title.trim()) return;
    if (kind === 'log') {
      if (!area) return;
      onLogTask(title, [notes, url].filter(Boolean).join('\n'), area, loggedAt(doneDay));
      setLogged(`Logged “${title.trim()}” · ${areaName(area)}${doneDay < localDay() ? ` · ${shortDay(loggedAt(doneDay))}` : ''}`);
      setDoneDay(localDay());
      onAdded?.();
    } else if (kind === 'project') {
      addSelfProject(title, notes, why, '', (home || 'self') as SourceId, home ? { kind: 'project' } : {});
      showToast(`Project added${home ? ` on ${siteName(home)}` : ''} · ${title.trim()}`);
    } else if (kind === 'ongoing') {
      addOngoingGoal({ title, note: notes, why, site: goalSite });
      showToast(`Ongoing goal · ${title.trim()} → Today · Short-term focus`);
    } else if (kind === 'task') {
      onAddTask(title, notes, area, taskDay || undefined, home || undefined);
      showToast(`Added to ${home ? siteName(home) : 'Self'} · ${title.trim()}`);
      setTaskDay('');
      onAdded?.();
    } else {
      onAdd({ kind, title, notes, url, focusAreaId: area });
      showToast(`Captured · ${KIND_LABEL[kind]} list · ${title.trim()}`);
    }
    setTitle('');
    setUrl('');
    setNotes('');
    setArea('');
    setWhy('');
    setGoalSite('');
    setHome('');
  }

  return (
    <>
      <form className={`sk-capform${formOpen ? ' is-open' : ''}`} onSubmit={submit} ref={formRef} onFocus={() => setExpanded(true)}>
        <div className="sk-fc-add">
          <input
            value={title}
            onChange={e => setTitle(e.target.value)}
            placeholder={
              !formOpen
                ? 'Capture a task or thought'
                : kind === 'task'
                  ? 'What needs doing?'
                  : kind === 'log'
                    ? 'What did you get done?'
                    : kind === 'ongoing'
                      ? 'The direction — e.g. Sourcing income'
                    : "What's the thought, idea, or question?"
            }
            aria-label="Capture title"
          />
          <button type="submit" className="sk-btn is-small" disabled={!title.trim() || (kind === 'log' && !area)}>
            <Icon name="plus" size={14} />
            {!formOpen ? 'Add' : kind === 'task' ? 'Add Task' : kind === 'log' ? 'Log as Done' : kind === 'project' ? 'Add Project' : kind === 'ongoing' ? 'Add Goal' : 'Capture'}
          </button>
        </div>
        <div className={`sk-unfold${formOpen ? ' is-open' : ''}`} inert={!formOpen}>
          <div className="sk-unfold-in">
            <div className="sk-chips sk-captabs" role="group" aria-label="Capture kind">
              {KINDS.map(k => (
                <button
                  key={k.id}
                  type="button"
                  aria-pressed={k.id === kind}
                  onClick={() => {
                    setKind(k.id);
                    setLogged('');
                  }}
                >
                  {k.label}
                </button>
              ))}
            </div>
            <p className="sk-sec">
              {kind === 'task'
                ? 'Tasks count toward Review when done.'
                : kind === 'project'
                  ? 'A project holds separate lists, linked tasks, finance items, context and references. Add it to open its editor.'
                : kind === 'log'
                  ? 'Log done records something you already finished off-site.'
                  : kind === 'ongoing'
                    ? 'Ongoing goals are directions, not one-time tasks. They show up in Today → Short-term focus, in their site’s colour.'
                  : 'Thoughts, ideas and research stay off task boards and Balance. Promote one when it becomes a task.'}
            </p>
            <div className="sk-capfields">
              {kind === 'ongoing' ? (
                <select value={goalSite} onChange={e => setGoalSite(e.target.value)} aria-label="Site this belongs to">
                  <option value="">No site (plain)</option>
                  {[['self', 'Self'], ...MOVE_TO].map(([id, name]) => (
                    <option key={id} value={id}>
                      {name}
                    </option>
                  ))}
                  <option value="ticktick">TickTick</option>
                </select>
              ) : kind === 'task' || kind === 'project' ? (
                <select value={home} onChange={e => setHome(e.target.value)} aria-label="Site to add it on" title="Site to add it on">
                  <option value="">Self</option>
                  {MOVE_TO.map(([id, name]) => (
                    <option key={id} value={id}>
                      {name}
                    </option>
                  ))}
                </select>
              ) : (
                <input value={url} onChange={e => setUrl(e.target.value)} placeholder="Link (optional)" aria-label="Link" inputMode="url" />
              )}
              {kind === 'log' ? (
                <input
                  type="date"
                  value={doneDay}
                  max={localDay()}
                  onChange={e => setDoneDay(e.target.value)}
                  aria-label="Day it was done"
                  title="Day it was done"
                />
              ) : null}
              {kind === 'task' ? (
                <input
                  type="date"
                  value={taskDay}
                  onChange={e => setTaskDay(e.target.value)}
                  aria-label="Day for it (optional)"
                  title="Day for it (optional) — shows on the calendar"
                />
              ) : null}
              {kind === 'ongoing' || kind === 'project' ? (
                <input value={why} onChange={e => setWhy(e.target.value)} placeholder="Why it matters (optional)" aria-label="Why" />
              ) : null}
              <select hidden={kind === 'ongoing'} value={area} onChange={e => setArea(e.target.value)} aria-label="Focus area" required={kind === 'log'}>
                <option value="">{kind === 'log' ? 'Pick an area…' : 'No area'}</option>
                {areas.map(a => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </div>
            <textarea value={notes} onChange={e => setNotes(e.target.value)} rows={2} placeholder="Notes (optional)" aria-label="Notes" />
          </div>
        </div>
        {toastNode ?? ownToast.node}
        {kind === 'log' && logged ? (
          <p className="sk-caplogged" role="status">
            <Icon name="check" size={14} />
            {logged}
          </p>
        ) : null}
      </form>
      {kind === 'task' ? (
        <div className="sk-bulkwrap">
          <button type="button" className="sk-bulklink" aria-expanded={bulk} onClick={() => setBulk(!bulk)}>
            {bulk ? 'Close' : '+ several at once'}
          </button>
          {bulk ? (
            <BulkAdd
              onDone={(_items, summary) => {
                showToast(`Added · ${summary}`);
                onAdded?.();
              }}
            />
          ) : null}
        </div>
      ) : null}
    </>
  );
}
