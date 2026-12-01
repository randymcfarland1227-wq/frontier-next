'use client';

import { useEffect, useRef, useState } from 'react';
import { readSaved, writeSaved } from '../../lib/storage';
import {
  EVERY_LABEL,
  STARTERS,
  HEADING,
  headingText,
  isHeading,
  questionCount,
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
  const starters = STARTERS.filter((st) => !items.some((i) => i.title.toLowerCase() === st.title.toLowerCase()));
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
      {!adding
        ? starters.map((st) => (
            <button key={st.title} type="button" className="bg-starter" onClick={() => onOpen(saveItem({ ...st, questions: [...st.questions] }))}>
              <b>+ Start with “{st.title}”</b>
              <span>
                {EVERY_LABEL[st.every]} · {questionCount(st.questions)} questions from your TickTick review
              </span>
            </button>
          ))
        : null}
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
  const [qs, setQs] = useState<string[]>(() => (item?.questions.length ? [...item.questions] : ['']));
  const valid = qs.some((q) => q.trim() && !isHeading(q));
  const setAt = (i: number, v: string) => setQs((cur) => cur.map((q, j) => (j === i ? v : q)));
  const move = (i: number, d: number) =>
    setQs((cur) => {
      const j = i + d;
      if (j < 0 || j >= cur.length) return cur;
      const next = [...cur];
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });
  const drop = (i: number) => setQs((cur) => (cur.length > 1 ? cur.filter((_, j) => j !== i) : ['']));
  // Pasting several lines (e.g. a TickTick note) into one box splits them into separate questions;
  // ALL-CAPS lines become section headings, bullets are trimmed.
  const paste = (i: number, text: string) => {
    const lines = text.split(/\r?\n/).map((l) => l.replace(/^\s*[•\-*·]\s*/, '').trim()).filter(Boolean);
    if (lines.length < 2) return false;
    const parsed = lines.map((l) => (/^[A-Z0-9 &/'’-]{3,}$/.test(l) ? HEADING + l.charAt(0) + l.slice(1).toLowerCase() : l));
    setQs((cur) => [...cur.slice(0, i), ...parsed, ...cur.slice(i + 1)].filter((q, j, arr) => q.trim() || arr.length === 1));
    return true;
  };
  const save = () => {
    const questions = qs.map((q) => (isHeading(q) ? (headingText(q).trim() ? HEADING + headingText(q).trim() : '') : q.trim())).filter(Boolean);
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
      <div className="bg-wide bg-qedit">
        <span className="bg-qedit-label">Questions</span>
        {qs.map((q, i) => {
          const head = isHeading(q);
          const n = qs.slice(0, i + 1).filter((x) => !isHeading(x)).length;
          return (
            <div key={i} className={`bg-qrow${head ? ' is-head' : ''}`}>
              <span className="bg-qnum">{head ? '§' : n}</span>
              <input
                value={head ? headingText(q) : q}
                placeholder={head ? 'Section title (e.g. Short term)' : 'Type a question…'}
                onChange={(e) => setAt(i, head ? HEADING + e.target.value : e.target.value)}
                onPaste={(e) => {
                  if (paste(i, e.clipboardData.getData('text'))) e.preventDefault();
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    setQs((cur) => [...cur.slice(0, i + 1), '', ...cur.slice(i + 1)]);
                  }
                }}
              />
              <button type="button" className="bg-qbtn" aria-label="Move up" disabled={i === 0} onClick={() => move(i, -1)}>
                ↑
              </button>
              <button type="button" className="bg-qbtn" aria-label="Move down" disabled={i === qs.length - 1} onClick={() => move(i, 1)}>
                ↓
              </button>
              <button type="button" className="bg-qbtn" aria-label="Remove" onClick={() => drop(i)}>
                ×
              </button>
            </div>
          );
        })}
        <div className="bg-actions">
          <button type="button" className="sk-btn is-small" onClick={() => setQs((cur) => [...cur, ''])}>
            + Add question
          </button>
          <button type="button" className="sk-btn is-small" onClick={() => setQs((cur) => [...cur, HEADING])}>
            + Add section
          </button>
        </div>
        <p className="bg-hint">Tip: paste a whole TickTick note into a box and it splits into questions (ALL-CAPS lines become sections).</p>
      </div>
      {item ? <p className="bg-hint">Changing questions only affects new entries. Past ones keep the questions they were written with.</p> : null}
      <div className="bg-actions">
        <button type="button" className="sk-btn is-small is-prominent" onClick={save} disabled={!title.trim() || !valid}>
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
        <div className="bg-qs">
          {item.questions.map((q, i) =>
            isHeading(q) ? (
              <b key={i} className="bg-qs-head">
                {headingText(q)}
              </b>
            ) : (
              <span key={i}>• {q}</span>
            ),
          )}
        </div>
      )}
      <h3 className="bg-h3">Past entries</h3>
      {entries.length === 0 ? <p className="bg-empty">Nothing written yet. “Write today’s” starts the first one.</p> : null}
      <div className="bg-list">
        {entries.map((e) => {
          const first = e.answers.find((a) => a.trim()) ?? '';
          const filled = e.answers.filter((a) => a.trim()).length;
          const total = questionCount(e.questions);
          return (
            <button key={e.id} type="button" className="bg-row" onClick={() => onOpen(e.id)}>
              <span className="bg-row-date">{prettyDate(e.date)}</span>
              <span className="bg-row-text">{first || <i>Empty</i>}</span>
              <span className="bg-row-count">
                {filled}/{total}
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
        {sections(draft.questions).map((sec, si) => (
          <div key={si} className={`bg-sec${sec.title ? '' : ' is-plain'}`}>
            {sec.title ? <div className="bg-sec-title">{sec.title}</div> : null}
            <div className="bg-sec-qs">
              {sec.items.map(({ q, i, n }) => (
                <label key={i} className="bg-answer">
                  <span className="bg-q">
                    <b>{n}</b>
                    {q}
                  </span>
                  <textarea
                    rows={1}
                    ref={grow}
                    value={draft.answers[i] ?? ''}
                    onChange={(e) => {
                      grow(e.target);
                      setAnswer(i, e.target.value);
                    }}
                    onBlur={() => timer.current && flush()}
                    placeholder="Your answer…"
                  />
                </label>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/** Questions grouped under their "## " section headings (questions before any heading form an untitled group). */
function sections(questions: string[]) {
  const out: { title: string; items: { q: string; i: number; n: number }[] }[] = [];
  let n = 0;
  questions.forEach((q, i) => {
    if (isHeading(q)) out.push({ title: headingText(q), items: [] });
    else {
      if (!out.length) out.push({ title: '', items: [] });
      out[out.length - 1].items.push({ q, i, n: ++n });
    }
  });
  return out.filter((sec) => sec.items.length);
}

/** Answer boxes start one line tall and grow with what's written. */
function grow(el: HTMLTextAreaElement | null) {
  if (!el) return;
  el.style.height = 'auto';
  el.style.height = `${el.scrollHeight + 2}px`;
}
