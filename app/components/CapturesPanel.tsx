'use client';

import type { BillDue } from '../../lib/schedule';
import { addSelfProject } from '../../lib/selfProjects';
import type { SourceId } from '../../lib/types';
import { FocusTaskBoard, useLinkedPins, type SubTask } from './FocusSection';
import { BulkAdd } from './BulkAdd';
import { FormEvent, useEffect, useRef, useState, type ReactNode } from 'react';
import {
  CAPTURE_KINDS,
  catchListOf,
  type Capture,
  type CaptureKind,
  type CaptureStatus,
} from '../../lib/captures';
import type { FocusArea } from '../../lib/focusAreas';
import type { SelfItem } from '../../lib/adapters/self';
import { useRowMenu, type RowMenuItem } from './RowMenu';
import { useInProgress } from '../../lib/inProgress';
import { Circle, ListHead, Row, Tag } from '../sticker/kit';
import { Icon } from '../sticker/Icon';
import { VoiceMemoList } from './VoiceMemoList';
import { CatchLists, catchPatch } from './CatchLists';
import { DECK, loadLanes, openParentPicker, openTaskPanel, pinDragProps, pinKey, saveLanes, updatePinDetails, usePriorityPins } from '../../lib/priorityPins';
import { shortDay as shortStartDay, startDayOf } from '../../lib/scheduled';
import { useDayKey } from '../../lib/dayKey';
import { isHidden, useHiddenItems } from '../../lib/siteMoves';
import { convertSelfItems, setSelfBList } from '../../lib/adapters/self';
import { addOngoingGoal } from '../../lib/ongoingGoals';
import { addToSiteList, createSiteList, listOfTask, openSiteList, setListBList, useSiteListStore, useSiteLists, type SiteList } from '../../lib/siteLists';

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

type Tab = CaptureStatus | 'tasks';
type Kind = 'project' | 'task' | 'log' | 'ongoing' | CaptureKind;

const KINDS: Array<{ id: Kind; label: string }> = [
  { id: 'task', label: 'Task' },
  { id: 'project', label: 'Project' },
  { id: 'log', label: 'Log done' },
  { id: 'ongoing', label: 'Ongoing goal' },
  ...CAPTURE_KINDS,
];

function localDay(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Today → now; an earlier day → noon that day, so it lands on the right day everywhere. */
function loggedAt(day: string) {
  if (!day || day >= localDay()) return new Date().toISOString();
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d, 12).toISOString();
}

function shortDay(iso: string) {
  return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

/** "Sat, Oct 10" for a YYYY-MM-DD day */
function dueLabel(day: string) {
  const [y, m, d] = day.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  const diff = Math.round((date.getTime() - new Date(new Date().toDateString()).getTime()) / 86400000);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Tomorrow';
  return date.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
}

/** New captures land in the catch lists on the left (one per kind); here: your tasks, plus archived / dropped captures when there are any. */
const TABS: Array<{ id: Tab; label: string }> = [
  { id: 'tasks', label: 'Tasks' },
  { id: 'parked', label: 'Archived' },
  { id: 'dropped', label: 'Dropped' },
];

const KIND_LABEL = { ...Object.fromEntries(CAPTURE_KINDS.map(k => [k.id, k.label])), voice: 'Voice' } as Record<CaptureKind, string>;

function ago(iso: string) {
  const days = Math.floor((Date.now() - Date.parse(iso)) / 86400000);
  if (Number.isNaN(days)) return '';
  if (days <= 0) return 'today';
  if (days === 1) return '1 day ago';
  return `${days} days ago`;
}

export function CapturesPanel({
  full = false,
  bills,
  captures,
  areas,
  selfItems,
  onAdd,
  onStatus,
  onPatch,
  onPromote,
  onAddTask,
  onLogTask,
  onTaskDone,
  onTaskUndo,
  onTaskStar,
  onTaskDue,
  onTaskMove,
}: {
  full?: boolean;
  bills?: BillDue[];
  captures: Capture[];
  areas: FocusArea[];
  selfItems: SelfItem[];
  onAdd: (input: { kind: CaptureKind; title: string; notes: string; url: string; focusAreaId: string }) => void;
  onStatus: (id: string, status: Exclude<CaptureStatus, 'promoted'>) => void;
  /** Re-sort a capture (voice memo type or typed kind) into another catch list */
  onPatch?: (id: string, patch: Partial<Capture>) => void;
  onPromote: (capture: Capture, opts?: { home?: string; blist?: boolean; openPanel?: boolean }) => void;
  onAddTask: (title: string, detail: string, focusAreaId: string, due?: string, home?: string) => void;
  /** Record something already done (off-site) so it counts */
  onLogTask: (title: string, detail: string, focusAreaId: string, at: string) => void;
  onTaskDone: (id: string) => void;
  onTaskUndo: (id: string) => void;
  onTaskStar: (id: string) => void;
  /** Set or clear a task's optional day */
  onTaskDue: (id: string, due?: string) => void;
  /** Move a task to another site's card */
  onTaskMove?: (id: string, home: string) => void;
}) {
  const { isPinned, addPin, removePin, lanes } = usePriorityPins();
  const today = useDayKey();
  const [kind, setKind] = useState<Kind>('task');
  const [bulk, setBulk] = useState(false);
  const [title, setTitle] = useState('');
  const [url, setUrl] = useState('');
  /** Site a new task/project is made on ('' = Self) */
  const [home, setHome] = useState('');
  const [notes, setNotes] = useState('');
  const [area, setArea] = useState('');
  const [goalSite, setGoalSite] = useState('');
  const [why, setWhy] = useState('');
  const [tab, setTab] = useState<Tab>('tasks');
  const [doneDay, setDoneDay] = useState(() => localDay());
  const [taskDay, setTaskDay] = useState('');
  const [logged, setLogged] = useState('');
  // "Added" confirmation that rises in and fades out (skeu.app-style motion; CSS does the easing).
  const [toast, setToast] = useState<{ text: string; open: boolean } | null>(null);
  const toastTimers = useRef<number[]>([]);
  useEffect(() => () => toastTimers.current.forEach(window.clearTimeout), []);
  const showToast = (text: string) => {
    toastTimers.current.forEach(window.clearTimeout);
    setToast({ text, open: false });
    toastTimers.current = [
      window.setTimeout(() => setToast({ text, open: true }), 30),
      window.setTimeout(() => setToast({ text, open: false }), 2600),
      window.setTimeout(() => setToast(null), 2950),
    ];
  };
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
      if (!title && !url && !notes) setKind('task');
    };
    document.addEventListener('pointerdown', away);
    document.addEventListener('focusin', away);
    return () => {
      document.removeEventListener('pointerdown', away);
      document.removeEventListener('focusin', away);
    };
  }, [expanded, title, url, notes]);

  const areaName = (id?: string) => areas.find(a => a.id === id)?.name;
  /** Everything a Self task row used to show as buttons — star, pin, day, move — lives in its right-click / long-press menu. */
  const savedLists = useSiteListStore();
  const listStore = {...savedLists, ...useSiteLists().store};
  const hidden = useHiddenItems();
  const linkedPins = useLinkedPins();
  const myLists = Object.values(listStore).filter(l => l && !l.gone && l.site === 'self');
  const mainLists = myLists.filter(l => !l.blist);
  const bLists = myLists.filter(l => l.blist);
  const openInList = (l: SiteList) => l.tasks.filter(id => selfItems.some(i => i.id === id && !i.done && !isHidden(hidden, 'self', i.id))).length;
  const listMenu = (l: SiteList): RowMenuItem[] => [
    { label: 'Open this list', onSelect: () => openSiteList(l.id) },
    { label: l.blist ? 'Back to main tasks' : 'Move to B-list', onSelect: () => { setListBList(l.id, !l.blist); showToast(l.blist ? `Back with the main tasks · ${l.name}` : `On the B-list · ${l.name}`); } },
  ];
  const newList = (t: SelfItem) => {
    const name = window.prompt('Name the new list (e.g. Storefront)');
    if (name && name.trim()) createSiteList('self', name, [t.id]);
  };
  /**
   * Convert to project: the task becomes a Self project; its subtasks (typed ones and tasks linked in with
   * "Make subtask of…") become a list inside it. The task and its Self subtasks leave the Self list without
   * counting as done; subtasks from other sites stay linked (now from the project list).
   */
  const convertToProject = (t: SelfItem) => {
    const key = pinKey('self', t.id);
    const lanes = loadLanes();
    const subs = lanes[key]?.subs || [];
    const moved: string[] = [t.id];
    const tasks: SubTask[] = subs.map(s => {
      const id = crypto.randomUUID();
      if (s.pin?.startsWith('self:')) {
        const child = selfItems.find(i => `self:${i.id}` === s.pin);
        if (child) moved.push(child.id);
        return { id, text: child?.title || s.text, done: Boolean(child?.done ?? s.done) };
      }
      return { id, text: s.text, done: s.done, ...(s.pin ? { pin: s.pin } : {}), ...(s.fin ? { fin: s.fin } : {}) };
    });
    const pid = addSelfProject(t.title, t.detail || '', '', '', 'self', {
      lists: tasks.length ? [{ id: crypto.randomUUID(), name: 'Subtasks', tasks }] : [],
    });
    // The old task's links go with it, so nothing still counts as its subtask.
    if (lanes[key]) {
      lanes[key] = { ...lanes[key], lane: null, subs: [], at: new Date().toISOString() };
      saveLanes(lanes);
    }
    convertSelfItems(moved, pid);
    showToast(`Now a project · ${t.title}`);
  };
  const taskMenu = (t: SelfItem): RowMenuItem[] => [
    { label: isPinned('self', t.id) ? 'Take off Doing Now (stays here)' : 'Add to On Deck', hidden: t.done, onSelect: () => isPinned('self', t.id) ? removePin('self', t.id) : addPin('self', t.id, DECK) },
    ...(t.done ? [] : [{ label: 'Add to new list…', onSelect: () => newList(t) }]),
    ...(t.done ? [] : myLists.filter(l=>!l.auto).map(l => ({ label: `Add to list: ${l.name}`, onSelect: () => addToSiteList(l.id, [t.id]) }))),
    { label: t.starred ? 'Unstar' : 'Star', onSelect: () => onTaskStar(t.id), hidden: t.done },
    { label: 'Make subtask of…', onSelect: () => openParentPicker(pinKey('self', t.id)), hidden: t.done },
    { label: 'Convert to project', onSelect: () => convertToProject(t), hidden: t.done },
    { label: t.blist ? 'Back to main tasks' : 'Move to B-list', onSelect: () => { setSelfBList(t.id, !t.blist); showToast(t.blist ? `Back on the main list · ${t.title}` : `On the B-list · ${t.title}`); }, hidden: t.done },
    {
      label: 'Move to…',
      hidden: t.done || !onTaskMove,
      items: MOVE_TO.map(([id, name]) => ({ label: name, onSelect: () => onTaskMove?.(t.id, id) })),
    },
  ];
  // Dated tasks first (soonest first), then the rest in the order they were added.
  // Tasks moved to another site live in that site's card now.
  const mine = selfItems.filter(i => !i.home && !i.blist && !isHidden(hidden, 'self', i.id));
  // B-list: low-priority keepers from any site (a Self task filed under Finances still shows here).
  const bList = selfItems
    .filter(i => i.blist && !i.done && !i.home?.startsWith('project:') && !isHidden(hidden, 'self', i.id))
    .sort((a, b) => (a.due && b.due ? a.due.localeCompare(b.due) : a.due ? -1 : b.due ? 1 : a.createdAt.localeCompare(b.createdAt)));
  // Later (lib/scheduled.ts): a task whose day is still ahead waits folded under Later until that day,
  // off the main list and the Self count. One already in Doing Now stays here, marked "In Doing now".
  const selfDue = new Map<string, string>(selfItems.filter(i => i.due && !i.done).map(i => [i.id, i.due!] as [string, string]));
  const laterDay = (t: SelfItem) => {
    if (t.done || isPinned('self', t.id)) return undefined;
    const day = startDayOf('self', t, lanes, selfDue);
    return day && day > today ? day : undefined;
  };
  const laterTasks = mine
    .filter(i => laterDay(i) && !listOfTask(listStore, 'self', i.id) && !linkedPins.has(`self:${i.id}`))
    .map(t => ({ t, day: laterDay(t)! }))
    .sort((a, b) => a.day.localeCompare(b.day));
  const allOpen = mine
    .filter(i => !i.done && !laterDay(i) && !listOfTask(listStore, 'self', i.id) && !linkedPins.has(`self:${i.id}`))
    .map((t, i) => ({ t, i }))
    .sort((a, b) => Number(isPinned('self', a.t.id)) - Number(isPinned('self', b.t.id)) || (a.t.due && b.t.due ? a.t.due.localeCompare(b.t.due) : a.t.due ? -1 : b.t.due ? 1 : a.i - b.i))
    .map(x => x.t);
  // Starred ones sit in their own list above the tabs; Pin there is what sends one to Priority.
  const starredTasks = allOpen.filter(t => t.starred && !isPinned('self', t.id));
  const openTasks = allOpen.filter(t => !t.starred || isPinned('self', t.id));
  // Voice memos get their own foldable list; the tabs keep the typed captures.
  // Voice memos already sorted (Thought / Idea / Reminder / Inspiration) and typed catches live in their own lists.
  const memos = captures.filter(c => c.kind === 'voice' && c.status !== 'dropped' && !catchListOf(c));
  // Archived / dropped captures of every kind (live ones sit in the catch lists).
  const typed = captures.filter(c => c.kind !== 'voice' || catchListOf(c) || c.status === 'dropped');
  const patch = onPatch || (() => {});
  // Finished ones are kept on the Self page, not on the Daily Ops card.
  const counts: Record<Tab, number> = Object.fromEntries(
    TABS.map(t => [t.id, t.id === 'tasks' ? openTasks.length + mainLists.length : typed.filter(c => c.status === t.id).length]),
  ) as Record<Tab, number>;
  const visible = tab === 'tasks' ? [] : typed.filter(c => c.status === tab);

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!title.trim()) return;
    if (kind === 'log') {
      if (!area) return;
      onLogTask(title, [notes, url].filter(Boolean).join('\n'), area, loggedAt(doneDay));
      setLogged(`Logged “${title.trim()}” · ${areaName(area)}${doneDay < localDay() ? ` · ${shortDay(loggedAt(doneDay))}` : ''}`);
      setDoneDay(localDay());
      setTab('tasks');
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
      setTab('tasks');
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
    <div className={full ? 'self-workspace-container' : undefined}>
    <div className={`sk-captures${full ? ' self-workspace' : ''}`} aria-label="Thoughts, ideas, research and tasks">
      <div className="self-entry-column">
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
        {toast ? (
          <p className={`sk-unfoldtoast${toast.open ? ' is-open' : ''}`} role="status">
            <Icon name="check" size={14} />
            {toast.text}
          </p>
        ) : null}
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
                setTab('tasks');
              }}
            />
          ) : null}
        </div>
      ) : null}

      <VoiceMemoList memos={memos} onStatus={onStatus} onPromote={onPromote} onSort={(m, to) => patch(m.id, catchPatch(m, to))} />
      <CatchLists captures={captures.filter(c => c.status !== 'dropped')} areas={areas} onStatus={onStatus} onPatch={patch} onPromote={onPromote} />
      </div>
      <div className="self-items-column">
      {starredTasks.length ? (
        <div className="sk-src-starred" aria-label="Starred Self tasks">
          <ListHead
            title={
              <>
                <Icon name="star" size={14} className="sk-starred" />
                Starred
              </>
            }
            meta={starredTasks.length}
          />
          {starredTasks.map(t => {
            const pinned = isPinned('self', t.id);
            return (
              <SelfTaskRow
                key={t.id}
                t={t}
                items={() => taskMenu(t)}
                onDone={() => onTaskDone(t.id)}
                onUndo={() => onTaskUndo(t.id)}
                sub={
                  pinned ? (
                    <span className="sk-facts">
                      <span className="sk-fact" title="On your Priority list">
                        <Icon name="pin" size={14} />
                        Pinned
                      </span>
                    </span>
                  ) : undefined
                }
              >
              </SelfTaskRow>
            );
          })}
        </div>
      ) : null}



      <div className="sk-chips sk-captabs" role="tablist" aria-label="Capture status">
        {/* Empty tabs step aside (the open one always shows). */}
        {TABS.filter(t => t.id === tab || t.id === 'tasks' || counts[t.id] > 0).map(t => (
          <button key={t.id} type="button" role="tab" aria-selected={t.id === tab} onClick={() => setTab(t.id)}>
            {t.label}
            <span className="sk-chipcount">{counts[t.id]}</span>
          </button>
        ))}
      </div>

      {tab === 'tasks' ? (
        <div className="sk-list" role="tabpanel" aria-label="Tasks">
          {openTasks.length === 0 && mainLists.length === 0 ? <p className="sk-empty">No Self tasks yet.</p> : null}
          {[...mainLists].sort((a, b) => Number(isPinned('self', `list:${a.id}`)) - Number(isPinned('self', `list:${b.id}`))).map(l => (
            <SelfListRow key={l.id} l={l} open={openInList(l)} items={() => listMenu(l)} inMotion={isPinned('self', `list:${l.id}`)} />
          ))}
          {openTasks.map(t => (
            <SelfTaskRow
              key={t.id}
              t={t}
              items={() => taskMenu(t)}
              onDone={() => onTaskDone(t.id)}
              onUndo={() => onTaskUndo(t.id)}
              sub={
                <>
                  <span className="sk-facts">
                    {areaName(t.focusAreaId) ? <span>{areaName(t.focusAreaId)}</span> : null}
                    <span>{t.done ? `done · ${shortDay(t.createdAt)}` : ago(t.createdAt)}</span>
                    {t.forEvent ? (
                      <span className="sk-fact">
                        <Icon name="calendar" size={14} />
                        for {t.forEvent.title}
                      </span>
                    ) : null}
                  </span>
                  {t.detail ? <span className="sk-capnote">{t.detail}</span> : null}
                </>
              }
            >
            </SelfTaskRow>
          ))}
        </div>
      ) : (
        <div className="sk-list" role="tabpanel" aria-label={TABS.find(t => t.id === tab)?.label}>
          {visible.length === 0 ? (
            <p className="sk-empty">{tab === 'parked' ? 'Nothing archived.' : `Nothing ${tab}.`}</p>
          ) : (
            visible.map(c => {
              const task = c.promotedTo?.source === 'self' ? selfItems.find(i => i.id === c.promotedTo?.taskId) : undefined;
              return (
                <Row
                  key={c.id}
                  className={`sk-capture is-${c.status}`}
                  title={
                    c.url ? (
                      <a className="sk-shelf-link" href={c.url} target="_blank" rel="noopener noreferrer">
                        {c.title}
                        <Icon name="external" size={14} />
                      </a>
                    ) : (
                      c.title
                    )
                  }
                  sub={
                    <>
                      <span className="sk-facts">
                        {areaName(c.focusAreaId) ? <span>{areaName(c.focusAreaId)}</span> : null}
                        <span>{ago(c.createdAt)}</span>
                      </span>
                      {c.notes ? <span className="sk-capnote">{c.notes}</span> : null}
                      {c.done ? (
                        <span className="sk-capnote">Completed{c.completedAt ? ` · ${shortDay(c.completedAt)}` : ''}</span>
                      ) : null}
                      {c.status === 'promoted' ? (
                        <span className="sk-capnote">Now a Self task · {task ? (task.done ? 'done' : 'open') : 'removed'}</span>
                      ) : null}
                    </>
                  }
                  value={<Tag>{KIND_LABEL[c.kind]}</Tag>}
                >
                  {c.status === 'inbox' || c.status === 'parked' ? (
                    <div className="sk-ract">
                      <button type="button" className="sk-link" onClick={() => onPromote(c)}>
                        Promote
                      </button>
                      <button type="button" className="sk-link" onClick={() => {
                        if (c.done) patch(c.id, { done: false, completedAt: undefined, status: 'inbox' });
                        else onStatus(c.id, c.status === 'inbox' ? 'parked' : 'inbox');
                      }}>
                        {c.done ? 'Reopen' : c.status === 'inbox' ? 'Park' : 'Unpark'}
                      </button>
                      <button type="button" className="sk-link" onClick={() => onStatus(c.id, 'dropped')}>
                        Drop
                      </button>
                    </div>
                  ) : null}
                  {c.status === 'dropped' ? (
                    <div className="sk-ract">
                      <button type="button" className="sk-link" onClick={() => onStatus(c.id, 'inbox')}>
                        Restore
                      </button>
                    </div>
                  ) : null}
                </Row>
              );
            })
          )}
        </div>
      )}
      {laterTasks.length ? (
        <details className="sk-shelf sk-blist" aria-label="Later">
          <summary className="sk-listh">
            <span className="sk-hl">Later</span>
            <span className="sk-sec">{laterTasks.length}</span>
            <Icon name="chevronDown" className="sk-fchev" size={14} />
          </summary>
          <p className="task-split-label">
            <span className="task-split-note">has a day still ahead · back on the list that day · not counted until then</span>
          </p>
          <div className="sk-list">
            {laterTasks.map(({ t, day }) => (
              <SelfTaskRow
                key={t.id}
                t={t}
                items={() => [
                  ...taskMenu(t),
                  { label: 'Show it now (clear its day)', onSelect: () => { if (lanes[pinKey('self', t.id)]?.due) updatePinDetails(pinKey('self', t.id), { due: undefined }); if (t.due) onTaskDue(t.id, undefined); } },
                ]}
                onDone={() => onTaskDone(t.id)}
                onUndo={() => onTaskUndo(t.id)}
                sub={
                  <span className="sk-facts">
                    <span className="sk-later-day">Shows {shortStartDay(day)}</span>
                    {areaName(t.focusAreaId) ? <span>{areaName(t.focusAreaId)}</span> : null}
                  </span>
                }
              />
            ))}
          </div>
        </details>
      ) : null}
      {full || bList.length || bLists.length ? (
        <section className="sk-blist" aria-label="B-list">
          <p className="task-split-label">
            B-list · {bList.length + bLists.length}
            <span className="task-split-note">not a priority · get to it eventually</span>
          </p>
          <div className="sk-list">
            {!bList.length && !bLists.length ? <p className="sk-empty">Nothing here yet. Right-click or long-press a task or list → Move to B-list.</p> : null}
            {bLists.map(l => <SelfListRow key={l.id} l={l} open={openInList(l)} items={() => listMenu(l)} />)}
            {bList.map(t => (
              <SelfTaskRow
                key={t.id}
                t={t}
                items={() => taskMenu(t)}
                onDone={() => onTaskDone(t.id)}
                onUndo={() => onTaskUndo(t.id)}
                sub={
                  <>
                    <span className="sk-facts">
                      {t.home && t.home !== 'self' ? <span>{MOVE_TO.find(([id]) => id === t.home)?.[1] || t.home}</span> : null}
                      {areaName(t.focusAreaId) ? <span>{areaName(t.focusAreaId)}</span> : null}
                      <span>{ago(t.createdAt)}</span>
                    </span>
                    {t.detail ? <span className="sk-capnote">{t.detail}</span> : null}
                  </>
                }
              />
            ))}
          </div>
        </section>
      ) : null}
      {full ? <FocusTaskBoard compact bills={bills} /> : null}
      </div>
    </div>
    </div>
  );
}

/** A Self task in the kit row: circle to finish, the day as its value, everything else in the right-click / long-press menu. */
function SelfListRow({ l, open, items, inMotion }: { l: SiteList; open: number; items: () => RowMenuItem[]; inMotion?: boolean }) {
  const ip = useInProgress();
  const ipKey = pinKey('self', `list:${l.id}`);
  const { bind, menu } = useRowMenu(() => [ip.menuItem(ipKey), ...items()], l.name);
  const name = <span className={ip.lineClass(ipKey)}>{l.name}</span>;
  return (
    <>
      <Row
        bind={bind}
        title={open ? <><CountDot />{name}</> : name}
        className={inMotion ? 'self-in-motion' : undefined}
        value={inMotion ? 'In Doing now' : undefined}
        sub={<span className="sk-facts"><span className="sk-fact"><Icon name="steps" size={14} />List · {open} open</span></span>}
        onOpen={() => openSiteList(l.id)}
        hint="Open this list · right-click or long-press to move it to the B-list"
      />
      {menu}
    </>
  );
}

function SelfTaskRow({
  t,
  items,
  sub,
  onDone,
  onUndo,
  children,
}: {
  t: SelfItem;
  items: () => RowMenuItem[];
  sub?: ReactNode;
  onDone: () => void;
  onUndo: () => void;
  children?: ReactNode;
}) {
  const ip = useInProgress();
  const ipKey = pinKey('self', t.id);
  const { bind, menu } = useRowMenu(() => [ip.menuItem(ipKey, t.done), ...items()], t.title);
  const name = <span>{t.title}</span>;
  const { isPinned } = usePriorityPins();
  const inMotion = isPinned('self', t.id);
  const late = Boolean(t.due && !t.done && t.due < localDay());
  return (
    <>
      <Row
        bind={t.done ? bind : { ...bind, ...pinDragProps(pinKey('self', t.id)) }}
        className={t.done ? 'is-done' : inMotion ? 'self-in-motion' : undefined}
        lead={t.done ? null : <Circle onDone={onDone} label={`Done: ${t.title}`} className={ip.checkClass(ipKey)} />}
        title={t.done ? t.title : <><CountDot />{name}</>}
        sub={<>{sub}{inMotion ? <span className="sk-facts">↗ In Doing now</span> : null}</>}
        value={t.due ? dueLabel(t.due) : undefined}
        valueTone={late ? 'late' : undefined}
        onOpen={() => openTaskPanel(pinKey('self', t.id))}
        hint={[t.title, t.detail, 'Click for details, subtasks and plan · right-click or long-press to star, list, make it a subtask or project, or move it'].filter(Boolean).join(' — ')}
      >
        {t.done ? (
          <div className="sk-ract">
            <button type="button" className="sk-link" onClick={onUndo}>
              Undo
            </button>
          </div>
        ) : null}
        {children}
      </Row>
      {menu}
    </>
  );
}

/** Tiny green dot: this row is one of the open items in the Self count on the site tabs. */
function CountDot() {
  return <span className="sk-countdot" title="Counts in the Self total" aria-hidden="true" />;
}
