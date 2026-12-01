'use client';

import { useEffect, useRef, useState } from 'react';
import { readSaved, writeSaved } from '../../lib/storage';
import {
  EVERY_LABEL,
  STARTER,
  dueState,
  prettyDate,
  removeEntry,
  removeItem,
  saveEntry,
  saveItem,
  startEntry,
  todayIso,
  useBeing,
  type BeingEntry,
  type BeingEvery,
  type BeingItem,
} from '../../lib/being';

const OPEN_KEY = 'lifehub-being-open';
type Open = { item?: string; entry?: string };

/**
 * Why › Being: reflections on an interval. Three levels:
 *   1. every reflection (Next Step Awareness …) with how often, last sitting and whether one is due
 *   2. one reflection: its questions and every past sitting, newest first
 *   3. one sitting: each question with a box under it; typing saves (synced to the cloud)
 */
export function BeingView() {
  const { items, entries } = useBeing();
  const [open, setOpenState] = useState<Open>(() => readSaved<Open>(OPEN_KEY, {}) || {});
  const setOpen = (o: Open) => {
    setOpenState(o);
    writeSaved(OPEN_KEY, o);
  };
  const item = items.find((i) => i.id === open.item);
  const entry = entries.find((e) => e.id === open.entry);

  if (item && entry) return <EntryView key={entry.id} item={item} entry={entry} onBack={() => setOpen({ item: item.id })} />;
  if (item)
    return (
      <ItemView
        item={item}
        entries={entries.filter((e) => e.item === item.id)}
        onBack={() => setOpen({})}
        onOpen={(id) => setOpen({ item: item.id, entry: id })}
        onRemoved={() => setOpen({})}
      />
    );
  return <ItemList items={items} entries={entries} onOpen={(id) => setOpen({ item: id })} onStart={(i) => setOpen({ item: i.id, entry: startEntry(i) })} />;
}

function ItemList({ items, entries, onOpen, onStart }: { items: BeingItem[]; entries: BeingEntry[]; onOpen: (id: string) => void; onStart: (i: BeingItem) => void }) {
  const [adding, setAdding] = useState(false);
  const hasStarter = items.some((i) => i.title.toLowerCase() === STARTER.title.toLowerCase());
  return (
    <div className="bg-wrap">
      <div className="bg-head">
        <div>
          <h2 className="bg-title">Being</h2>
          <p className="bg-sub">Reflections that come round on their own rhythm. Open one to write today’s, or read back through the past ones.</p>
        </div>
        <button type="button" className="sk-btn is-small is-prominent" onClick={() => setAdding(true)}>
          + New reflection
        </button>
      </div>
      {adding ? <ItemForm onDone={(id) => { setAdding(false); if (id) onOpen(id); }} /> : null}
      {items.length === 0 && !adding ? <p className="bg-empty">No reflections yet.</p> : null}
      {!hasStarter && !adding ? (
        <button type="button" className="bg-starter" onClick={() => onOpen(saveItem({ ...STARTER }))}>
          <b>+ Start with “{STARTER.title}”</b>
          <span>Weekly · {STARTER.questions.length} questions from your TickTick review</span>
        </button>
      ) : null}
      <div className="bg-grid">
        {items.map((i) => {
          const mine = entries.filter((e) => e.item === i.id);
          const last = mine[0];
          const due = dueState(i, last);
          return (
            <div key={i.id} className={`bg-card is-${due}`}>
              <button type="button" className="bg-card-main" onClick={() => onOpen(i.id)}>
                <span className="bg-card-title">{i.title}</span>
                <span className="bg-card-meta">
                  {EVERY_LABEL[i.every]} · {mine.length} {mine.length === 1 ? 'entry' : 'entries'}
                  {last ? ` · last ${prettyDate(last.date)}` : ''}
                </span>
                {due === 'due' ? <span className="bg-pill">Due</span> : due === 'done' ? <span className="bg-pill is-ok">Done this round</span> : null}
              </button>
              <button type="button" className="sk-btn is-small" onClick={() => onStart(i)}>
                Write today’s
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function ItemForm({ item, onDone }: { item?: BeingItem; onDone: (id?: string) => void }) {
  const [title, setTitle] = useState(item?.title ?? '');
  const [every, setEvery] = useState<BeingEvery>(item?.every ?? 'weekly');
  const [note, setNote] = useState(item?.note ?? '');
  const [qs, setQs] = useState((item?.questions ?? []).join('\n'));
  const save = () => {
    const questions = qs.split('\n').map((q) => q.trim()).filter(Boolean);
    if (!title.trim() || !questions.length) return;
    onDone(saveItem({ id: item?.id, created: item?.created, title: title.trim(), every, note: note.trim() || undefined, questions }));
  };
  return (
    <div className="bg-form">
      <label>
        Name
        <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Next Step Awareness" autoFocus />
      </label>
      <label>
        How often
        <select value={every} onChange={(e) => setEvery(e.target.value as BeingEvery)}>
          {(Object.keys(EVERY_LABEL) as BeingEvery[]).map((k) => (
            <option key={k} value={k}>
              {EVERY_LABEL[k]}
            </option>
          ))}
        </select>
      </label>
      <label className="bg-wide">
        What it’s for (optional)
        <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="A line to read before you start" />
      </label>
      <label className="bg-wide">
        Questions, one per line
        <textarea rows={5} value={qs} onChange={(e) => setQs(e.target.value)} placeholder={'Which outcome am I choosing?\nWhat is one physical move?'} />
      </label>
      {item ? <p className="bg-hint">Changing questions only affects new entries. Past ones keep the questions they were written with.</p> : null}
      <div className="bg-actions">
        <button type="button" className="sk-btn is-small is-prominent" onClick={save} disabled={!title.trim() || !qs.trim()}>
          Save
        </button>
        <button type="button" className="sk-btn is-small" onClick={() => onDone()}>
          Cancel
        </button>
      </div>
    </div>
  );
}

function ItemView({ item, entries, onBack, onOpen, onRemoved }: { item: BeingItem; entries: BeingEntry[]; onBack: () => void; onOpen: (id: string) => void; onRemoved: () => void }) {
  const [editing, setEditing] = useState(false);
  const due = dueState(item, entries[0]);
  return (
    <div className="bg-wrap">
      <button type="button" className="bg-back" onClick={onBack}>
        ‹ All reflections
      </button>
      <div className="bg-head">
        <div>
          <h2 className="bg-title">{item.title}</h2>
          <p className="bg-sub">
            {EVERY_LABEL[item.every]} · {entries.length} {entries.length === 1 ? 'entry' : 'entries'}
            {due === 'due' ? ' · due now' : ''}
          </p>
          {item.note ? <p className="bg-note">{item.note}</p> : null}
        </div>
        <div className="bg-actions">
          <button type="button" className="sk-btn is-small is-prominent" onClick={() => onOpen(startEntry(item))}>
            + Write today’s
          </button>
          <button type="button" className="sk-btn is-small" onClick={() => setEditing((v) => !v)}>
            {editing ? 'Close' : 'Edit'}
          </button>
        </div>
      </div>
      {editing ? (
        <>
          <ItemForm item={item} onDone={() => setEditing(false)} />
          <button
            type="button"
            className="bg-remove"
            onClick={() => {
              if (window.confirm(`Remove “${item.title}” and its ${entries.length} entries?`)) {
                removeItem(item, entries);
                onRemoved();
              }
            }}
          >
            Remove this reflection
          </button>
        </>
      ) : (
        <ol className="bg-qs">
          {item.questions.map((q, i) => (
            <li key={i}>{q}</li>
          ))}
        </ol>
      )}
      <h3 className="bg-h3">Past entries</h3>
      {entries.length === 0 ? <p className="bg-empty">Nothing written yet. “Write today’s” starts the first one.</p> : null}
      <div className="bg-list">
        {entries.map((e) => {
          const first = e.answers.find((a) => a.trim()) ?? '';
          const filled = e.answers.filter((a) => a.trim()).length;
          return (
            <button key={e.id} type="button" className="bg-row" onClick={() => onOpen(e.id)}>
              <span className="bg-row-date">{prettyDate(e.date)}</span>
              <span className="bg-row-text">{first || <i>Empty</i>}</span>
              <span className="bg-row-count">
                {filled}/{e.questions.length}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function EntryView({ item, entry, onBack }: { item: BeingItem; entry: BeingEntry; onBack: () => void }) {
  const [draft, setDraft] = useState(entry);
  const [saved, setSaved] = useState(true);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef(entry);

  const flush = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    saveEntry(latest.current);
    setSaved(true);
  };
  useEffect(
    () => () => {
      if (timer.current) {
        clearTimeout(timer.current);
        saveEntry(latest.current);
      }
    },
    [],
  );

  const change = (next: BeingEntry) => {
    latest.current = next;
    setDraft(next);
    setSaved(false);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(flush, 700);
  };
  const setAnswer = (i: number, v: string) => {
    const answers = [...draft.answers];
    answers[i] = v;
    change({ ...draft, answers });
  };

  return (
    <div className="bg-wrap">
      <button type="button" className="bg-back" onClick={() => { if (timer.current) flush(); onBack(); }}>
        ‹ {item.title}
      </button>
      <div className="bg-head">
        <div>
          <h2 className="bg-title">{item.title}</h2>
          <p className="bg-sub">
            <input type="date" className="bg-date" value={draft.date} max={todayIso()} onChange={(e) => e.target.value && change({ ...draft, date: e.target.value })} />
            <span className="bg-saved">{saved ? 'Saved' : 'Saving…'}</span>
          </p>
          {item.note ? <p className="bg-note">{item.note}</p> : null}
        </div>
        <button
          type="button"
          className="bg-remove"
          onClick={() => {
            if (window.confirm(`Delete the ${prettyDate(draft.date)} entry?`)) {
              if (timer.current) clearTimeout(timer.current);
              timer.current = null;
              removeEntry(draft);
              onBack();
            }
          }}
        >
          Delete entry
        </button>
      </div>
      <div className="bg-answers">
        {draft.questions.map((q, i) => (
          <label key={i} className="bg-answer">
            <span className="bg-q">
              <b>{i + 1}</b> {q}
            </span>
            <textarea rows={4} value={draft.answers[i] ?? ''} onChange={(e) => setAnswer(i, e.target.value)} onBlur={() => timer.current && flush()} placeholder="Write here…" />
          </label>
        ))}
      </div>
    </div>
  );
}
