'use client';

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { readSaved, writeSaved } from '../../lib/storage';
import {
  EVERY_LABEL,
  STARTERS,
  dueState,
  headingText,
  isHeading,
  newOverview,
  prettyDate,
  questionCount,
  removeEntry,
  removeItem,
  removeOverview,
  saveEntry,
  saveItem,
  saveOverview,
  startEntry,
  todayIso,
  useBeing,
  type BeingEntry,
  type BeingEvery,
  type BeingItem,
  type BeingOverview,
} from '../../lib/being';
import { Icon } from './BeingView';
import { useRowMenu } from './RowMenu';
import { WeeklyReviewHabits } from './HabitReview';
import './being.css';
import './logs.css';

/**
 * Why › Logs: the same glass page as Being, without its @-links and catches. Two kinds of log:
 *  - Guided: a routine (Next Step Awareness, …) that comes round on its rhythm; each question gets its own answer box.
 *  - Overview: a big step back (a long talk with an agent, a deep think) — the write-up plus the findings it landed on.
 * Data: the `lifehub-being` map (lib/being.ts), the same one Flow's old Logs page used, so every past entry is here.
 */
const OPEN_KEY = 'lifehub-logs-open';
type Open = { kind: 'entry' | 'overview'; id: string } | { kind: 'item'; id: string | null } | null;
const EVERY_ORDER: BeingEvery[] = ['daily', 'weekly', 'biweekly', 'monthly', 'quarterly', 'yearly', 'any'];

export function WhyLogs() {
  const { items, entries, overviews } = useBeing();
  const [open, setOpenState] = useState<Open>(() => readSaved<Open>(OPEN_KEY, null));
  const [toast, setToast] = useState('');
  const setOpen = (o: Open) => {
    setOpenState(o);
    writeSaved(OPEN_KEY, o);
  };
  const flash = (t: string) => {
    setToast(t);
    window.setTimeout(() => setToast(''), 2600);
  };
  const entry = open?.kind === 'entry' ? entries.find((e) => e.id === open.id) : undefined;
  const overview = open?.kind === 'overview' ? overviews.find((o) => o.id === open.id) : undefined;
  const editing = open?.kind === 'item' ? (open.id ? items.find((i) => i.id === open.id) || null : null) : undefined;
  const view = entry ? 'entry' : overview ? 'overview' : editing !== undefined ? 'item' : 'home';
  const tone = view === 'overview' ? 'bright' : view === 'item' ? 'tender' : 'calm';
  const itemOf = (e: BeingEntry) => items.find((i) => i.id === e.item);

  const start = (it: BeingItem) => setOpen({ kind: 'entry', id: startEntry(it) });
  const startOverview = () => {
    const o = newOverview();
    saveOverview(o);
    setOpen({ kind: 'overview', id: o.id });
  };

  return (
    <div className={`mr-page lg-page is-${tone}`}>
      <div className="mr-sky" aria-hidden="true">
        <i />
        <i />
        <i />
        <b />
      </div>

      <header className="mr-top">
        <div>
          <p className="mr-eyebrow">Logs</p>
          <h2 className="mr-headline">{view === 'overview' ? 'What did you land on?' : view === 'entry' ? 'Check in, one question at a time' : 'What are you logging?'}</h2>
        </div>
        <div className="mr-top-tools">
          {view !== 'home' ? (
            <button type="button" className="mr-pill" onClick={() => setOpen(null)}>
              All logs
            </button>
          ) : null}
          <button type="button" className="mr-pill" onClick={startOverview}>
            <Icon name="plus" /> New overview
          </button>
        </div>
      </header>

      <div className="mr-layout">
        {entry ? (
          <GuidedPage
            key={entry.id}
            entry={entry}
            item={itemOf(entry)}
            onDone={(kept) => {
              setOpen(null);
              if (kept) flash(`${itemOf(entry)?.title || 'Log'} logged`);
            }}
          />
        ) : overview ? (
          <OverviewPage
            key={overview.id}
            overview={overview}
            onDone={(kept) => {
              setOpen(null);
              if (kept) flash('Overview logged');
            }}
          />
        ) : editing !== undefined ? (
          <RoutineEditor key={editing?.id || 'new'} item={editing} entries={entries} onDone={() => setOpen(null)} />
        ) : (
          <Home items={items} entries={entries} onStart={start} onEdit={(id) => setOpen({ kind: 'item', id })} onOverview={startOverview} />
        )}
        <Rail entries={entries} overviews={overviews} itemOf={itemOf} openId={open && 'id' in open ? open.id : null} onOpen={(o) => setOpen(o)} />
      </div>

      {toast ? (
        <div className="mr-toast" role="status">
          <Icon name="spark" />
          {toast}
        </div>
      ) : null}
    </div>
  );
}

/* ---------- Nothing open: pick a guided log or start an overview ---------- */

function Home({
  items,
  entries,
  onStart,
  onEdit,
  onOverview,
}: {
  items: BeingItem[];
  entries: BeingEntry[];
  onStart: (it: BeingItem) => void;
  onEdit: (id: string | null) => void;
  onOverview: () => void;
}) {
  const rows = items
    .map((it) => {
      const last = entries.find((e) => e.item === it.id);
      return { it, last, state: dueState(it, last) };
    })
    .sort((a, b) => (a.state === 'due' ? 0 : 1) - (b.state === 'due' ? 0 : 1));
  return (
    <article className="mr-journal lg-journal">
      <span className="mr-shine" aria-hidden="true" />
      <WeeklyReviewHabits />
      <section className="lg-group is-guided">
        <div className="lg-group-head">
          <h3>Guided</h3>
          <span>Routine check-ins: answer each question in its own box</span>
        </div>
        {rows.length ? (
          <div className="lg-cards">
            {rows.map(({ it, last, state }) => (
              <div key={it.id} className={`lg-card is-${state}`}>
                <div className="lg-card-main">
                  <p className="lg-card-title">{it.title}</p>
                  <p className="lg-card-sub">
                    {EVERY_LABEL[it.every]} · {questionCount(it.questions)} questions · {last ? `last ${prettyDate(last.date)}` : 'never logged'}
                  </p>
                </div>
                {state === 'due' ? <span className="lg-due">Due</span> : null}
                <button type="button" className="lg-icon-btn" onClick={() => onEdit(it.id)} title="Edit questions" aria-label={`Edit ${it.title}`}>
                  ✎
                </button>
                <button type="button" className="mr-pill lg-start" onClick={() => onStart(it)}>
                  Start <Icon name="arrow" />
                </button>
              </div>
            ))}
          </div>
        ) : (
          <div className="lg-empty">
            <p>No guided logs yet.</p>
            <button
              type="button"
              className="mr-pill"
              onClick={() => STARTERS.forEach((s) => saveItem({ title: s.title, every: s.every, note: s.note, questions: [...s.questions] }))}
            >
              Add Next Step Awareness + Life Path
            </button>
          </div>
        )}
        <button type="button" className="lg-add" onClick={() => onEdit(null)}>
          <Icon name="plus" /> New guided log
        </button>
      </section>

      <section className="lg-group is-overview">
        <div className="lg-group-head">
          <h3>Overview</h3>
          <span>A big step back: a long talk, a deep think. Keep the write-up and what it found.</span>
        </div>
        <button type="button" className="lg-overview-cta" onClick={onOverview}>
          <Icon name="glow" />
          <span>
            Start an overview
            <small>Paste a transcript or summary, then list the findings</small>
          </span>
          <Icon name="arrow" />
        </button>
      </section>
    </article>
  );
}

/* ---------- A guided sitting: each question with its own answer box ---------- */

function GuidedPage({ entry, item, onDone }: { entry: BeingEntry; item?: BeingItem; onDone: (kept: boolean) => void }) {
  const [draft, setDraft] = useState(entry);
  const [isNew] = useState(() => !entry.answers.some((a) => a.trim()));
  const save = useDebouncedSave(draft, saveEntry);
  const patch = (p: Partial<BeingEntry>) => setDraft((d) => ({ ...d, ...p }));
  const filled = draft.answers.some((a) => a.trim());
  const finish = () => {
    if (filled) save.flush();
    else {
      save.cancel();
      removeEntry(draft);
    }
    onDone(filled);
  };
  let n = 0;
  return (
    <article className="mr-journal lg-journal">
      <span className="mr-shine" aria-hidden="true" />
      <div className="mr-head">
        <p className="lg-kind">Guided · {item ? EVERY_LABEL[item.every] : 'Log'}</p>
        <h3 className="mr-title lg-static">{item?.title || 'Log'}</h3>
        <div className="mr-meta">
          <DateChip date={draft.date} onChange={(date) => patch({ date })} />
        </div>
        {item?.note ? <p className="lg-note">{item.note}</p> : null}
      </div>
      {item?.every === 'weekly' ? <WeeklyReviewHabits compact /> : null}
      <div className="lg-qs">
        {draft.questions.map((q, i) =>
          isHeading(q) ? (
            <h4 key={i} className="lg-section">
              {headingText(q)}
            </h4>
          ) : (
            <label key={i} className="lg-q">
              <span className="lg-q-text">
                <b>{++n}</b>
                {q}
              </span>
              <AutoText
                value={draft.answers[i] || ''}
                placeholder="Your answer…"
                onChange={(v) => {
                  const answers = [...draft.answers];
                  answers[i] = v;
                  patch({ answers });
                }}
              />
            </label>
          ),
        )}
      </div>
      <footer className="mr-foot lg-foot">
        <button
          type="button"
          className={`lg-ghost${isNew ? '' : ' is-danger'}`}
          onClick={() => {
            if (!isNew && !window.confirm(`Delete this ${item?.title || 'log'} entry?`)) return;
            save.cancel();
            removeEntry(draft);
            onDone(false);
          }}
        >
          {isNew ? 'Discard' : 'Delete'}
        </button>
        <button type="button" className="mr-log" onClick={finish} disabled={!filled}>
          <span>{isNew ? 'Log it' : 'Done'}</span>
          <Icon name="arrow" />
        </button>
      </footer>
    </article>
  );
}

/* ---------- An overview: title, where it came from, findings, the write-up ---------- */

function OverviewPage({ overview, onDone }: { overview: BeingOverview; onDone: (kept: boolean) => void }) {
  const [draft, setDraft] = useState(overview);
  const [tab, setTab] = useState<'summary' | 'transcript'>('summary');
  const [isNew] = useState(() => !overviewFilled(overview));
  const save = useDebouncedSave(draft, saveOverview);
  const patch = (p: Partial<BeingOverview>) => setDraft((d) => ({ ...d, ...p }));
  const filled = overviewFilled(draft);
  const finish = () => {
    if (filled) save.flush();
    else {
      save.cancel();
      removeOverview(draft);
    }
    onDone(filled);
  };
  const words = (t?: string) => (t ? t.trim().split(/\s+/).length : 0);
  return (
    <article className="mr-journal lg-journal is-overview">
      <span className="mr-shine" aria-hidden="true" />
      <div className="mr-head">
        <p className="lg-kind">Overview</p>
        <input className="mr-title" value={draft.title} placeholder="Name this step back" aria-label="Title" onChange={(e) => patch({ title: e.target.value })} />
        <div className="mr-meta">
          <DateChip date={draft.date} onChange={(date) => patch({ date })} />
          <input
            className="lg-source"
            value={draft.source || ''}
            placeholder="Where it came from (a talk with an agent, a walk…)"
            aria-label="Where it came from"
            onChange={(e) => patch({ source: e.target.value || undefined })}
          />
        </div>
        <div className="lg-tabs" role="tablist" aria-label="Overview parts">
          <button type="button" role="tab" aria-selected={tab === 'summary'} className={tab === 'summary' ? 'is-on' : ''} onClick={() => setTab('summary')}>
            Findings &amp; summary
          </button>
          <button type="button" role="tab" aria-selected={tab === 'transcript'} className={tab === 'transcript' ? 'is-on' : ''} onClick={() => setTab('transcript')}>
            Transcript{draft.transcript?.trim() ? <small>{words(draft.transcript).toLocaleString()} words</small> : null}
          </button>
        </div>
      </div>
      {tab === 'summary' ? (
        <div className="lg-qs">
          <LineList label="Findings" value={draft.findings} placeholder={'What became clear\nWhat to change\nWhat to keep'} onChange={(findings) => patch({ findings })} tone="findings" />
          <LineList label="Open questions" value={draft.questions || []} placeholder={'What still needs an answer?'} onChange={(questions) => patch({ questions: questions.length ? questions : undefined })} tone="questions" />
          <Prose label="Summary" value={draft.text} placeholder="The write-up: what it all adds up to…" onChange={(text) => patch({ text })} />
        </div>
      ) : (
        <div className="lg-qs">
          <Prose label="Transcript" value={draft.transcript || ''} placeholder="Paste the full transcript here…" onChange={(transcript) => patch({ transcript: transcript || undefined })} />
        </div>
      )}
      <footer className="mr-foot lg-foot">
        <button
          type="button"
          className={`lg-ghost${isNew ? '' : ' is-danger'}`}
          onClick={() => {
            if (!isNew && !window.confirm(`Delete “${draft.title || 'this overview'}”?`)) return;
            save.cancel();
            removeOverview(draft);
            onDone(false);
          }}
        >
          {isNew ? 'Discard' : 'Delete'}
        </button>
        <button type="button" className="mr-log" onClick={finish} disabled={!filled}>
          <span>{isNew ? 'Log it' : 'Done'}</span>
          <Icon name="arrow" />
        </button>
      </footer>
    </article>
  );
}

function overviewFilled(o: BeingOverview) {
  return Boolean(o.title.trim() || o.text.trim() || o.findings.length || o.questions?.length || o.transcript?.trim());
}

/** A list (findings, questions) shown as a list, with an Edit switch to a one-per-line box. */
function LineList({ label, value, placeholder, onChange, tone }: { label: string; value: string[]; placeholder: string; onChange: (v: string[]) => void; tone: string }) {
  const [editing, setEditing] = useState(!value.length);
  const [raw, setRaw] = useState(value.join('\n'));
  return (
    <section className={`lg-q is-${tone}`}>
      <div className="lg-part-head">
        <span className="lg-q-text">
          {label}
          {editing ? <em> · one per line</em> : null}
        </span>
        {value.length || editing ? (
          <button type="button" className="lg-edit" onClick={() => setEditing(!editing)}>
            {editing ? 'Done' : 'Edit'}
          </button>
        ) : null}
      </div>
      {editing ? (
        <AutoText
          value={raw}
          placeholder={placeholder}
          onChange={(v) => {
            setRaw(v);
            onChange(v.split('\n').map((l) => l.replace(/^\s*[-•*]\s*|^\s*\d+[.)]\s+/, '').trim()).filter(Boolean));
          }}
        />
      ) : (
        <ol className="lg-list">
          {value.map((v, i) => (
            <li key={i}>{v}</li>
          ))}
        </ol>
      )}
    </section>
  );
}

/** Long text shown as a readable page (## headings, - bullets, paragraphs), with an Edit switch to the raw box. */
function Prose({ label, value, placeholder, onChange }: { label: string; value: string; placeholder: string; onChange: (v: string) => void }) {
  const [editing, setEditing] = useState(!value.trim());
  return (
    <section className="lg-q is-writeup">
      <div className="lg-part-head">
        <span className="lg-q-text">{label}</span>
        {value.trim() || editing ? (
          <button type="button" className="lg-edit" onClick={() => setEditing(!editing)}>
            {editing ? 'Done' : 'Edit'}
          </button>
        ) : null}
      </div>
      {editing ? <AutoText value={value} placeholder={placeholder} onChange={onChange} big /> : <ProseView text={value} />}
    </section>
  );
}

function ProseView({ text }: { text: string }) {
  const blocks = text.split(/\n\s*\n/).map((b) => b.trim()).filter(Boolean);
  const out: ReactNode[] = [];
  let bullets: string[] = [];
  const flush = () => {
    if (bullets.length) out.push(<ul key={`u${out.length}`}>{bullets.map((b, i) => <li key={i}>{b}</li>)}</ul>);
    bullets = [];
  };
  for (const b of blocks) {
    if (b.startsWith('- ')) {
      bullets.push(b.slice(2));
      continue;
    }
    flush();
    if (b.startsWith('## ')) out.push(<h4 key={out.length} className="lg-section">{b.slice(3)}</h4>);
    else out.push(<p key={out.length}>{b}</p>);
  }
  flush();
  return <div className="lg-prose">{out}</div>;
}

/* ---------- Make or change a guided log's questions ---------- */

function RoutineEditor({ item, entries, onDone }: { item: BeingItem | null; entries: BeingEntry[]; onDone: () => void }) {
  const [title, setTitle] = useState(item?.title || '');
  const [every, setEvery] = useState<BeingEvery>(item?.every || 'weekly');
  const [note, setNote] = useState(item?.note || '');
  const [qs, setQs] = useState((item?.questions || []).join('\n'));
  const questions = qs
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  const ok = title.trim() && questionCount(questions) > 0;
  return (
    <article className="mr-journal lg-journal">
      <span className="mr-shine" aria-hidden="true" />
      <div className="mr-head">
        <p className="lg-kind">{item ? 'Edit guided log' : 'New guided log'}</p>
        <input className="mr-title" value={title} placeholder="Name it" aria-label="Name" onChange={(e) => setTitle(e.target.value)} />
        <div className="mr-meta">
          <select className="lg-select" value={every} onChange={(e) => setEvery(e.target.value as BeingEvery)} aria-label="How often">
            {EVERY_ORDER.map((e) => (
              <option key={e} value={e}>
                {EVERY_LABEL[e]}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div className="lg-qs">
        <label className="lg-q">
          <span className="lg-q-text">A line under the title (optional)</span>
          <AutoText value={note} placeholder="What this log is for" onChange={setNote} />
        </label>
        <label className="lg-q">
          <span className="lg-q-text">Questions · one per line · start a line with ## for a section</span>
          <AutoText value={qs} placeholder={'## Short term\nWhat do I want?\nWhat is one concrete move?'} onChange={setQs} big />
        </label>
      </div>
      <footer className="mr-foot lg-foot">
        {item ? (
          <button
            type="button"
            className="lg-ghost is-danger"
            onClick={() => {
              if (window.confirm(`Delete “${item.title}” and its past entries?`)) {
                removeItem(item, entries);
                onDone();
              }
            }}
          >
            Delete
          </button>
        ) : (
          <button type="button" className="lg-ghost" onClick={onDone}>
            Cancel
          </button>
        )}
        <button
          type="button"
          className="mr-log"
          disabled={!ok}
          onClick={() => {
            saveItem({ id: item?.id, created: item?.created, title: title.trim(), every, note: note.trim() || undefined, questions });
            onDone();
          }}
        >
          <span>Save</span>
          <Icon name="arrow" />
        </button>
      </footer>
    </article>
  );
}

/* ---------- Past logs ---------- */

type PastLog = { kind: 'entry' | 'overview'; id: string; date: string; title: string; line: string; remove: () => void };

function Rail({
  entries,
  overviews,
  itemOf,
  openId,
  onOpen,
}: {
  entries: BeingEntry[];
  overviews: BeingOverview[];
  itemOf: (e: BeingEntry) => BeingItem | undefined;
  openId: string | null;
  onOpen: (o: Open) => void;
}) {
  const [all, setAll] = useState(false);
  const list: PastLog[] = [
    ...entries
      .filter((e) => e.answers.some((a) => a.trim()))
      .map((e) => ({
        kind: 'entry' as const,
        id: e.id,
        date: e.date,
        title: itemOf(e)?.title || 'Log',
        line: e.answers.find((a) => a.trim()) || '',
        remove: () => removeEntry(e),
      })),
    ...overviews
      .filter((o) => o.title.trim() || o.text.trim() || o.findings.length)
      .map((o) => ({ kind: 'overview' as const, id: o.id, date: o.date, title: o.title.trim() || 'Overview', line: o.findings[0] || o.text.trim().split('\n')[0] || '', remove: () => removeOverview(o) })),
  ].sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
  const shown = all ? list : list.slice(0, 10);
  return (
    <aside className="mr-rail">
      <div className="mr-rail-head">
        <h3>Past logs</h3>
        <span className="mr-soft">{list.length || ''}</span>
      </div>
      {list.length ? (
        <div className="mr-rail-list">
          {shown.map((l, n) => (
            <LogRow key={l.id} l={l} n={n} current={l.id === openId} onOpen={() => onOpen({ kind: l.kind, id: l.id })} />
          ))}
        </div>
      ) : (
        <p className="mr-rail-empty">Every log lands here.</p>
      )}
      {list.length > 10 ? (
        <button type="button" className="mr-pill mr-more" onClick={() => setAll(!all)}>
          {all ? 'Show fewer' : `Show all ${list.length}`}
        </button>
      ) : null}
    </aside>
  );
}

function LogRow({ l, n, current, onOpen }: { l: PastLog; n: number; current: boolean; onOpen: () => void }) {
  const { bind, menu } = useRowMenu(
    () => [
      { label: 'Open', onSelect: onOpen },
      { label: 'Delete log', danger: true, onSelect: l.remove },
    ],
    prettyDate(l.date),
  );
  return (
    <>
      <article className={`mr-row lg-row is-${l.kind}${current ? ' is-current' : ''}`} style={{ ['--i' as string]: n }} {...bind} role="button" tabIndex={0} onClick={onOpen} onKeyDown={(e) => e.key === 'Enter' && onOpen()}>
        <div className="mr-row-top">
          <span className="mr-row-date">{prettyDate(l.date)}</span>
          <span className="lg-chip">{l.kind === 'overview' ? 'Overview' : 'Guided'}</span>
        </div>
        <p className="mr-row-title is-titled">{l.title}</p>
        {l.line ? <p className="mr-row-text">{l.line}</p> : null}
        {current ? <span className="mr-row-now">Open</span> : null}
      </article>
      {menu}
    </>
  );
}

/* ---------- Bits ---------- */

function DateChip({ date, onChange }: { date: string; onChange: (d: string) => void }) {
  return (
    <label className="mr-date">
      <Icon name="moon" />
      <span>{prettyDate(date)}</span>
      <input type="date" value={date} max={todayIso()} onChange={(e) => e.target.value && onChange(e.target.value)} aria-label="Day it’s about" />
    </label>
  );
}

/** A textarea that grows with what's in it. */
function AutoText({ value, placeholder, onChange, big }: { value: string; placeholder?: string; onChange: (v: string) => void; big?: boolean }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight + 2, big ? 900 : 420)}px`;
  }, [value, big]);
  return <textarea ref={ref} className={`lg-answer${big ? ' is-big' : ''}`} value={value} placeholder={placeholder} rows={big ? 6 : 2} onChange={(e) => onChange(e.target.value)} />;
}

/** Save a draft a moment after typing stops (and on leaving), so a long paste isn't written on every key. */
function useDebouncedSave<T>(draft: T, write: (v: T) => void) {
  const latest = useRef(draft);
  const dirty = useRef(false);
  const first = useRef(true);
  useEffect(() => {
    latest.current = draft;
    if (first.current) {
      first.current = false;
      return;
    }
    dirty.current = true;
    const t = window.setTimeout(() => {
      write(latest.current);
      dirty.current = false;
    }, 600);
    return () => window.clearTimeout(t);
  }, [draft, write]);
  useEffect(
    () => () => {
      if (dirty.current) write(latest.current);
    },
    [write],
  );
  return {
    flush: () => {
      write(latest.current);
      dirty.current = false;
    },
    cancel: () => {
      dirty.current = false;
    },
  };
}
