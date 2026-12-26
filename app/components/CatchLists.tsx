'use client';

import {
  CATCH_LISTS,
  captureLinksOf,
  catchListOf,
  normalizeUrl,
  type Capture,
  type CaptureLink,
  type CaptureStatus,
  type CaptureStep,
  type CatchList,
} from '../../lib/captures';
import type { FocusArea } from '../../lib/focusAreas';
import { useState, type FormEvent } from 'react';
import { Dialog } from '../sticker/Dialog';
import { Icon } from '../sticker/Icon';
import { Circle, Row, Tag } from '../sticker/kit';
import { useRowMenu, type RowMenuItem } from './RowMenu';
import { useInProgress } from '../../lib/inProgress';
import { VoicePlayer } from './VoicePlayer';
import { openReflection } from '../../lib/reflections';
import { prettyDate } from '../../lib/being';
import { SendTo, SITE_TARGETS } from './SendTo';
import { sentLabel } from '../../lib/sendToMusic';

const whenOf = (c: Capture) => {
  const d = new Date(c.loggedAt || c.createdAt);
  return d.toLocaleDateString([], { month: 'short', day: 'numeric' }) + ' · ' + d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
};

const hostOf = (raw: string) => {
  try {
    return new URL(raw).hostname.replace(/^www\./, '');
  } catch {
    return raw;
  }
};

const stepId = () => (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `st-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`);

/** Move a capture into another catch list: voice memos change their sort, typed ones their kind. */
export function catchPatch(c: Capture, to: CatchList): Partial<Capture> {
  return c.kind === 'voice' ? { memoType: CATCH_LISTS.find(l => l.id === to)!.memo } : { kind: to };
}

export type PromoteFn = (capture: Capture, opts?: { home?: string; blist?: boolean; openPanel?: boolean }) => void;

/** A capture's pop-out: details, links, steps, category, promote. Also used by Home's Jots tab. */
export function CapturePop({
  capture,
  listId,
  areas,
  onPatch,
  onStatus,
  onPromote,
  onClose,
}: {
  capture: Capture;
  /** Unset = a voice memo not sorted into a list yet */
  listId?: CatchList;
  areas: FocusArea[];
  onPatch: (id: string, patch: Partial<Capture>) => void;
  onStatus: (id: string, status: Exclude<CaptureStatus, 'promoted'>) => void;
  onPromote?: PromoteFn;
  onClose: () => void;
}) {
  const [title, setTitle] = useState(capture.title);
  const [notes, setNotes] = useState(capture.notes || '');
  const [linkUrl, setLinkUrl] = useState('');
  const [linkLabel, setLinkLabel] = useState('');
  const [stepText, setStepText] = useState('');
  const [targetSite, setTargetSite] = useState('');
  const [sending, setSending] = useState(false);

  const links = captureLinksOf(capture);
  const steps = capture.steps || [];
  const doneSteps = steps.filter(s => s.done).length;

  const commitTitle = () => {
    const next = title.trim();
    if (!next) {
      setTitle(capture.title);
      return;
    }
    if (next !== capture.title) onPatch(capture.id, { title: next });
  };

  const commitNotes = () => {
    const next = notes.trim();
    if (next !== (capture.notes || '')) onPatch(capture.id, { notes: next || undefined });
  };

  /** Keep a flush copy of unsaved title/notes when promoting or completing. */
  const currentCapture = (): Capture => ({
    ...capture,
    title: title.trim() || capture.title,
    notes: notes.trim() || undefined,
  });

  const addLink = (e: FormEvent) => {
    e.preventDefault();
    const url = normalizeUrl(linkUrl);
    if (!url) return;
    if (links.some(l => l.url === url)) {
      setLinkUrl('');
      setLinkLabel('');
      return;
    }
    const next: CaptureLink[] = [...links, { id: stepId(), url, ...(linkLabel.trim() ? { label: linkLabel.trim() } : {}) }];
    onPatch(capture.id, { links: next, url: undefined });
    setLinkUrl('');
    setLinkLabel('');
  };

  const removeLink = (id: string) => {
    const next = links.filter(l => l.id !== id);
    onPatch(capture.id, { links: next, url: undefined });
  };

  const addStep = (e: FormEvent) => {
    e.preventDefault();
    const text = stepText.trim();
    if (!text) return;
    const next: CaptureStep[] = [...steps, { id: stepId(), text, done: false }];
    onPatch(capture.id, { steps: next });
    setStepText('');
  };

  const toggleStep = (id: string) => {
    const next = steps.map(s => (s.id === id ? { ...s, done: !s.done } : s));
    onPatch(capture.id, { steps: next });
  };

  const removeStep = (id: string) => {
    onPatch(capture.id, { steps: steps.filter(s => s.id !== id) });
  };

  const markComplete = () => {
    commitTitle();
    commitNotes();
    onPatch(capture.id, { done: true, completedAt: new Date().toISOString(), status: 'parked' });
    onClose();
  };

  const makeTask = (blist = false) => {
    if (!onPromote) return;
    commitTitle();
    commitNotes();
    onPromote(currentCapture(), { ...(targetSite ? { home: targetSite } : {}), ...(blist ? { blist: true } : {}) });
    onClose();
  };

  // Send to Music Hub swaps this pop-out for the Send pop-out (one pop-out at a time).
  if (sending) return <SendTo capture={currentCapture()} onPatch={onPatch} startOn="music" onClose={onClose} />;

  return (
    <Dialog label={capture.title} onClose={onClose} className="sk-cap-pop">
      <header className="sk-cap-pop-head">
        <div className="sk-cap-pop-meta">
          <Tag tone="needs">{CATCH_LISTS.find(l => l.id === listId)?.label || listId || 'To sort'}</Tag>
          <span>{whenOf(capture)}</span>
          {capture.kind === 'voice' ? <span>Voice memo</span> : null}
          {capture.fromReflection ? <FromReflection from={capture.fromReflection} onGo={onClose} /> : null}
          {capture.status === 'promoted' ? <Tag tone="done">Task created</Tag> : null}
          {capture.sentTo ? <Tag tone="done">{sentLabel(capture.sentTo)}</Tag> : null}
        </div>
        <button type="button" className="sk-btn is-small is-icon" onClick={onClose} aria-label="Close">
          <Icon name="close" size={14} />
        </button>
      </header>

      <input
        className="sk-cap-pop-title"
        value={title}
        onChange={e => setTitle(e.target.value)}
        onBlur={commitTitle}
        aria-label="Title"
        data-autofocus
      />

      {capture.audio ? <VoicePlayer audio={capture.audio} /> : null}

      <div className="sk-cap-pop-sec">
        <label className="sk-cap" htmlFor={`cap-notes-${capture.id}`}>Details</label>
        <textarea
          id={`cap-notes-${capture.id}`}
          className="sk-cap-pop-notes"
          rows={3}
          value={notes}
          onChange={e => setNotes(e.target.value)}
          onBlur={commitNotes}
          placeholder="Add details, context, or thoughts…"
        />
      </div>

      <div className="sk-cap-pop-sec">
        <div className="sk-cap-pop-sh">
          <span className="sk-cap">Links</span>
          {links.length ? <small>{links.length}</small> : null}
        </div>
        {links.length ? (
          <ul className="sk-cap-pop-links">
            {links.map(l => (
              <li key={l.id}>
                <a className="sk-link" href={l.url} target="_blank" rel="noopener noreferrer">
                  <Icon name="external" size={12} />
                  <span>{l.label || hostOf(l.url)}</span>
                  {l.label ? <small>{hostOf(l.url)}</small> : null}
                </a>
                <button type="button" className="sk-cap-pop-del" onClick={() => removeLink(l.id)} aria-label={`Remove link ${l.label || l.url}`}>
                  <Icon name="close" size={11} />
                </button>
              </li>
            ))}
          </ul>
        ) : null}
        <form className="sk-cap-pop-add" onSubmit={addLink}>
          <input
            value={linkUrl}
            onChange={e => setLinkUrl(e.target.value)}
            placeholder="Paste link (e.g. example.com)…"
            aria-label="Link URL"
            inputMode="url"
          />
          <input
            className="is-short"
            value={linkLabel}
            onChange={e => setLinkLabel(e.target.value)}
            placeholder="Label (optional)"
            aria-label="Link label"
          />
          <button type="submit" className="sk-btn is-small" disabled={!normalizeUrl(linkUrl)}>Add</button>
        </form>
      </div>

      <div className="sk-cap-pop-sec">
        <div className="sk-cap-pop-sh">
          <span className="sk-cap">Next steps</span>
          {steps.length ? <small>{doneSteps}/{steps.length} done</small> : null}
        </div>
        {steps.length ? (
          <ul className="sk-cap-pop-steps">
            {steps.map(s => (
              <li key={s.id} className={s.done ? 'is-done' : undefined}>
                <label>
                  <input type="checkbox" checked={s.done} onChange={() => toggleStep(s.id)} />
                  <span>{s.text}</span>
                </label>
                <button type="button" className="sk-cap-pop-del" onClick={() => removeStep(s.id)} aria-label={`Remove step ${s.text}`}>
                  <Icon name="close" size={11} />
                </button>
              </li>
            ))}
          </ul>
        ) : null}
        <form className="sk-cap-pop-add" onSubmit={addStep}>
          <input
            value={stepText}
            onChange={e => setStepText(e.target.value)}
            placeholder="Add a next step…"
            aria-label="Next step"
          />
          <button type="submit" className="sk-btn is-small" disabled={!stepText.trim()}>Add</button>
        </form>
      </div>

      <div className="sk-cap-pop-props">
        <label>
          <span>Category</span>
          <select value={listId || ''} onChange={e => e.target.value && onPatch(capture.id, catchPatch(capture, e.target.value as CatchList))}>
            {listId ? null : <option value="">To sort</option>}
            {CATCH_LISTS.map(l => <option key={l.id} value={l.id}>{l.label}</option>)}
          </select>
        </label>
        {areas.length ? (
          <label>
            <span>Area</span>
            <select value={capture.focusAreaId || ''} onChange={e => onPatch(capture.id, { focusAreaId: e.target.value || undefined })}>
              <option value="">No area</option>
              {areas.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          </label>
        ) : null}
        {onPromote ? (
          <label>
            <span>Task site</span>
            <select value={targetSite} onChange={e => setTargetSite(e.target.value)}>
              {SITE_TARGETS.map(([id, name]) => <option key={id || 'self'} value={id}>{name}</option>)}
            </select>
          </label>
        ) : null}
      </div>

      <footer className="sk-cap-pop-foot">
        {onPromote ? (
          <>
            <button type="button" className="sk-btn is-small" onClick={() => makeTask(false)}>
              Make task{targetSite ? ` → ${SITE_TARGETS.find(([id]) => id === targetSite)?.[1]}` : ''}
            </button>
            <button type="button" className="sk-btn is-small" onClick={() => makeTask(true)}>
              Send to B-list
            </button>
          </>
        ) : null}
        <button
          type="button"
          className="sk-btn is-small"
          onClick={() => {
            commitTitle();
            commitNotes();
            setSending(true);
          }}
        >
          <Icon name="music" size={13} />
          Send to Music Hub…
        </button>
        <button type="button" className="sk-link" onClick={() => { onStatus(capture.id, 'parked'); onClose(); }}>
          Archive
        </button>
        <button type="button" className="sk-link is-danger" onClick={() => { onStatus(capture.id, 'dropped'); onClose(); }}>
          Drop
        </button>
        <button type="button" className="sk-btn is-small sk-cap-pop-done" onClick={markComplete}>
          <Icon name="check" size={14} />
          Mark complete
        </button>
      </footer>
    </Dialog>
  );
}

/** A catch made from a Why › Being reflection: says so, and opens that reflection. */
function FromReflection({ from, onGo }: { from: NonNullable<Capture['fromReflection']>; onGo?: () => void }) {
  return (
    <button
      type="button"
      className="sk-link sk-from-reflection"
      onClick={(e) => {
        e.stopPropagation();
        onGo?.();
        openReflection(from.id);
      }}
      title="Open the reflection this came from"
    >
      From a reflection · {prettyDate(from.date)}
    </button>
  );
}

function CatchRow({
  c,
  listId,
  onOpen,
  onStatus,
  onPatch,
  onPromote,
}: {
  c: Capture;
  listId: CatchList;
  onOpen: () => void;
  onStatus: (id: string, status: Exclude<CaptureStatus, 'promoted'>) => void;
  onPatch: (id: string, patch: Partial<Capture>) => void;
  onPromote?: PromoteFn;
}) {
  const links = captureLinksOf(c);
  const steps = c.steps || [];
  const doneSteps = steps.filter(s => s.done).length;
  const [sending, setSending] = useState(false);
  const complete = () => onPatch(c.id, { done: true, completedAt: new Date().toISOString(), status: 'parked' });

  const items = (): RowMenuItem[] => [
    { label: 'Open details', onSelect: onOpen },
    { label: 'Mark complete', onSelect: complete },
    ...(onPromote
      ? [
          { label: 'Make a task (Self)', onSelect: () => onPromote(c) },
          { label: 'Send to B-list', onSelect: () => onPromote(c, { blist: true }) },
          {
            label: 'Move to site…',
            items: [
              { label: 'Music Hub (as an idea or note)…', onSelect: () => setSending(true) },
              ...SITE_TARGETS.filter(([id]) => id !== '').map(([id, name]) => ({
                label: name,
                onSelect: () => onPromote(c, { home: id }),
              })),
            ],
          },
        ]
      : []),
    {
      label: 'Move category…',
      items: CATCH_LISTS.filter(l => l.id !== listId).map(l => ({
        label: l.label,
        onSelect: () => onPatch(c.id, catchPatch(c, l.id)),
      })),
    },
    { label: 'Archive', onSelect: () => onStatus(c.id, 'parked') },
    { label: 'Drop', danger: true, onSelect: () => onStatus(c.id, 'dropped') },
  ];

  const ip = useInProgress();
  const ipKey = `catch:${c.id}`;
  const { bind, menu } = useRowMenu(() => [ip.menuItem(ipKey, c.done), ...items()], c.title);

  return (
    <>
      <Row
        bind={bind}
        className="sk-catch-row"
        lead={<Circle onDone={complete} label={`Complete: ${c.title}`} className={ip.checkClass(ipKey, c.done)} />}
        title={<span>{c.title}</span>}
        onOpen={onOpen}
        hint="Click for details, links & next steps · right-click or long-press for actions"
        value={c.status === 'promoted' ? <Tag tone="done">Task</Tag> : undefined}
        sub={
          <>
            <span className="sk-facts">
              <span>{whenOf(c)}</span>
              {c.kind === 'voice' ? <span>Voice memo</span> : null}
              {c.fromReflection ? <FromReflection from={c.fromReflection} /> : null}
              {links.length ? <span>{links.length === 1 ? hostOf(links[0].url) : `${links.length} links`}</span> : null}
              {steps.length ? <span>{doneSteps}/{steps.length} steps</span> : null}
            </span>
            {c.audio ? <VoicePlayer audio={c.audio} /> : null}
            {c.notes ? <span className="sk-capnote">{c.notes}</span> : null}
          </>
        }
      />
      {menu}
      {sending ? <SendTo capture={c} onPatch={onPatch} onPromote={onPromote} startOn="music" onClose={() => setSending(false)} /> : null}
    </>
  );
}

function OneList({
  id,
  label,
  items,
  onOpen,
  onStatus,
  onPatch,
  onPromote,
}: {
  id: CatchList;
  label: string;
  items: Capture[];
  onOpen: (id: string) => void;
  onStatus: (id: string, status: Exclude<CaptureStatus, 'promoted'>) => void;
  onPatch: (id: string, patch: Partial<Capture>) => void;
  onPromote?: PromoteFn;
}) {
  return (
    <div className="sk-catch" aria-label={label}>
      {items.length === 0 ? (
        <p className="sk-empty">Nothing here yet.</p>
      ) : (
        <div className="sk-list">
          {items.map(c => (
            <CatchRow
              key={c.id}
              c={c}
              listId={id}
              onOpen={() => onOpen(c.id)}
              onStatus={onStatus}
              onPatch={onPatch}
              onPromote={onPromote}
            />
          ))}
        </div>
      )}
    </div>
  );
}

/** Self's catch lists: Inspiration catch, Thoughts, Ideas, Reminders — dynamic entities with full popouts. */
export function CatchLists({
  captures,
  areas = [],
  onStatus,
  onPatch,
  onPromote,
}: {
  captures: Capture[];
  areas?: FocusArea[];
  onStatus: (id: string, status: Exclude<CaptureStatus, 'promoted'>) => void;
  onPatch: (id: string, patch: Partial<Capture>) => void;
  onPromote?: PromoteFn;
}) {
  const [selected, setSelected] = useState<CatchList>(CATCH_LISTS[0].id);
  const [openId, setOpenId] = useState<string | null>(null);
  const live = captures.filter(c => (c.status === 'inbox' || c.status === 'promoted') && !c.done);
  const openCapture = openId ? captures.find(c => c.id === openId) : undefined;
  const openListId = openCapture ? catchListOf(openCapture) || selected : selected;

  return (
    <div className="sk-catches">
      <div className="sk-chips sk-captabs" role="tablist" aria-label="Memo and capture categories">
        {CATCH_LISTS.map(list => {
          const count = live.filter(c => catchListOf(c) === list.id).length;
          return (
            <button type="button" role="tab" key={list.id} aria-selected={selected === list.id} onClick={() => setSelected(list.id)}>
              {list.label}
              <span className={`sk-chipcount${count > 0 ? ' is-nonzero' : ''}`}>{count}</span>
            </button>
          );
        })}
      </div>
      {CATCH_LISTS.filter(l => l.id === selected).map(l => (
        <OneList
          key={l.id}
          id={l.id}
          label={l.label}
          onOpen={setOpenId}
          onStatus={onStatus}
          onPatch={onPatch}
          onPromote={onPromote}
          items={live
            .filter(c => catchListOf(c) === l.id)
            .sort((a, b) => (b.loggedAt || b.createdAt).localeCompare(a.loggedAt || a.createdAt))}
        />
      ))}
      {openCapture ? (
        <CapturePop
          key={openCapture.id}
          capture={openCapture}
          listId={openListId}
          areas={areas}
          onPatch={onPatch}
          onStatus={onStatus}
          onPromote={onPromote}
          onClose={() => setOpenId(null)}
        />
      ) : null}
    </div>
  );
}
