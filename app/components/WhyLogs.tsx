'use client';

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { readSaved, writeSaved } from '../../lib/storage';
import {
  EVERY_LABEL,
  headingText,
  isHeading,
  newId,
  newOverview,
  prettyDate,
  questionCount,
  removeEntry,
  removeItem,
  removeOverview,
  saveEntry,
  saveItem,
  saveOverview,
  todayIso,
  useBeing,
  type BeingEntry,
  type BeingEvery,
  type BeingItem,
  type BeingOverview,
} from '../../lib/being';
import { RHYTHM_GROUP, alsoUrl, buildLogRows, docLink, dueText, shortDay, type LogRow } from '../../lib/intervalLogs';
import { latestOpenTickTick, TICKTICK_OPEN_EVENT, type OpenTickTickTask } from '../../lib/ticktickLive';
import type { CompletionLedger } from '../../lib/completions';
import type { SpaceId } from '../../lib/types';
import { Icon } from './BeingView';
import { useRowMenu } from './RowMenu';
import { WeeklyReviewHabits } from './HabitReview';
import './being.css';
import './logs.css';

/**
 * Why › Logs: every interval log in one list (Randy, Dec 30). Logs are prompted and routine: set questions that come
 * round on a rhythm. Being is the opposite, an unprompted journal.
 *  - The list: each log's name, rhythm, when it was last done and when it's next due, grouped by rhythm (folding groups).
 *  - A log: its questions as a form for this round, plus every past round in the rail (open one to read it back).
 *  - Logs kept elsewhere (music doc, Marvel's Den, Goals & Effort) show in the list with their dates and open there.
 *  - Step back (the overview: a long talk, a deep think) is one entry in the list, as before.
 * Data: `lifehub-being` (lib/being.ts); the logs themselves come from lib/intervalLogs.ts.
 */
const OPEN_KEY = 'lifehub-logs-open';
type Open =
  | { kind: 'entry' | 'overview'; id: string; from?: string }
  | { kind: 'item'; id: string | null; seed?: string }
  | { kind: 'log'; key: string }
  | null;
const EVERY_ORDER: BeingEvery[] = ['daily', 'weekly', 'biweekly', 'monthly', 'quarterly', 'yearly', 'any'];

/** The open TickTick list Life Hub already reads (no extra fetch): next due dates. */
function useOpenTickTick(): OpenTickTickTask[] | null {
  const [open, setOpen] = useState(() => latestOpenTickTick());
  useEffect(() => {
    const reload = () => setOpen(latestOpenTickTick());
    window.addEventListener(TICKTICK_OPEN_EVENT, reload);
    return () => window.removeEventListener(TICKTICK_OPEN_EVENT, reload);
  }, []);
  return open;
}

export function WhyLogs({
  ledger,
  enter,
  onBeing,
  onGoals,
}: {
  ledger: CompletionLedger | null;
  enter: (id: SpaceId) => void;
  onBeing: () => void;
  onGoals: () => void;
}) {
  const { items, entries, overviews } = useBeing();
  const ttOpen = useOpenTickTick();
  const rows = useMemo(() => buildLogRows(items, entries, overviews, ledger, ttOpen), [items, entries, overviews, ledger, ttOpen]);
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
  const seed = open?.kind === 'item' && open.seed ? rows.find((r) => r.key === open.seed) : undefined;
  const row = open?.kind === 'log' ? rows.find((r) => r.key === open.key) : undefined;
  const from = open && 'from' in open && open.from ? rows.find((r) => r.key === open.from) : undefined;
  const view = entry ? 'entry' : overview ? 'overview' : editing !== undefined ? 'item' : row ? 'log' : 'home';
  const tone = view === 'overview' || row?.kind === 'overview' ? 'bright' : view === 'item' ? 'tender' : 'calm';
  const itemOf = (e: BeingEntry) => items.find((i) => i.id === e.item);
  const rowOfItem = (id: string) => rows.find((r) => r.item?.id === id)?.key || `item:${id}`;
  const back = () => setOpen(from ? { kind: 'log', key: from.key } : null);
  const topRef = useRef<HTMLDivElement>(null);
  const viewKey = open ? `${open.kind}:${'id' in open ? open.id : 'key' in open ? open.key : ''}` : 'home';
  useEffect(() => {
    const el = topRef.current;
    if (el && el.getBoundingClientRect().top < 0) el.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }, [viewKey]);

  const startOverview = (fromKey?: string) => {
    const o = newOverview();
    saveOverview(o);
    setOpen({ kind: 'overview', id: o.id, from: fromKey });
  };
  const late = rows.filter((r) => r.state === 'late' || r.state === 'today').length;
  const headline =
    view === 'overview'
      ? 'What did you land on?'
      : view === 'entry'
        ? 'Read it back, or add to it'
        : view === 'item'
          ? 'Set the questions'
          : row
            ? row.kind === 'elsewhere'
              ? 'Kept somewhere else'
              : row.kind === 'overview'
                ? 'Step back and see it whole'
                : 'Answer this round'
            : 'Your check-ins on a rhythm';

  return (
    <div ref={topRef} className={`mr-page lg-page is-${tone}`}>
      <div className="mr-sky" aria-hidden="true">
        <i />
        <i />
        <i />
        <b />
      </div>

      <header className="mr-top">
        <div>
          <p className="mr-eyebrow">Logs{view === 'home' && late ? ` · ${late} due` : ''}</p>
          <h2 className="mr-headline">{headline}</h2>
          {view === 'home' ? (
            <p className="lg-lede">
              Set questions that come round on a schedule. For free writing with no prompt, use{' '}
              <button type="button" className="lg-link" onClick={onBeing}>
                Being
              </button>
              .
            </p>
          ) : null}
        </div>
        <div className="mr-top-tools">
          {view !== 'home' ? (
            <button type="button" className="mr-pill" onClick={() => setOpen(null)}>
              All logs
            </button>
          ) : null}
          {from && view !== 'log' ? (
            <button type="button" className="mr-pill" onClick={back}>
              Back to {from.title}
            </button>
          ) : null}
          {view === 'home' ? (
            <button type="button" className="mr-pill" onClick={() => setOpen({ kind: 'item', id: null })}>
              <Icon name="plus" /> New log
            </button>
          ) : null}
        </div>
      </header>

      {/* The list uses the full width: every log keeps its own past rounds, so no all-logs rail beside it. */}
      <div className={`mr-layout${view === 'home' ? ' lg-full' : ''}`}>
        {entry ? (
          <GuidedPage
            key={entry.id}
            entry={entry}
            item={itemOf(entry)}
            onDone={(kept) => {
              back();
              if (kept) flash(`${itemOf(entry)?.title || 'Log'} saved`);
            }}
          />
        ) : overview ? (
          <OverviewPage
            key={overview.id}
            overview={overview}
            onDone={(kept) => {
              back();
              if (kept) flash('Step back logged');
            }}
          />
        ) : editing !== undefined ? (
          <RoutineEditor
            key={editing?.id || seed?.key || 'new'}
            item={editing}
            seed={seed}
            entries={entries}
            onDone={(id) => setOpen(id ? { kind: 'log', key: rowOfItem(id) } : seed ? { kind: 'log', key: seed.key } : null)}
          />
        ) : row ? (
          <LogPage
            key={row.key}
            row={row}
            enter={enter}
            onGoals={onGoals}
            onEdit={() => setOpen(row.item ? { kind: 'item', id: row.item.id } : { kind: 'item', id: null, seed: row.key })}
            onOverview={() => startOverview(row.key)}
            onLogged={() => flash(`${row.title} logged`)}
          />
        ) : (
          <Home rows={rows} onOpen={(key) => setOpen({ kind: 'log', key })} />
        )}
        {row ? (
          <LogRail row={row} openId={null} onOpen={(o) => setOpen(o)} />
        ) : from && (entry || overview) ? (
          <LogRail row={from} openId={(entry || overview)?.id || null} onOpen={(o) => setOpen(o)} />
        ) : view === 'home' ? null : (
          <Rail entries={entries} overviews={overviews} itemOf={itemOf} openId={open && 'id' in open ? open.id : null} onOpen={(o) => setOpen(o)} />
        )}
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

/* ---------- The list: every log, grouped by rhythm ---------- */

/** Most pressing first: late, due today, due soon, then by next date; the step back (whenever) last. */
const STATE_RANK: Record<LogRow['state'], number> = { late: 0, today: 1, soon: 2, later: 3, done: 4, free: 5 };
function byNext(a: LogRow, b: LogRow) {
  return STATE_RANK[a.state] - STATE_RANK[b.state] || (a.next || '9999').localeCompare(b.next || '9999') || a.title.localeCompare(b.title);
}

function Home({ rows, onOpen }: { rows: LogRow[]; onOpen: (key: string) => void }) {
  const sorted = [...rows].sort(byNext);
  return (
    <article className="mr-journal lg-journal lg-home">
      <span className="mr-shine" aria-hidden="true" />
      <WeeklyReviewHabits />
      <div className="lg-table">
        <div className="lg-colheads" aria-hidden="true">
          <span />
          <span>Log</span>
          <span>Repeats</span>
          <span>Last done</span>
          <span>Next due</span>
          <span>Status</span>
          <span>Logged</span>
          <span />
        </div>
        <div className="lg-lines">
          {sorted.map((r, i) => (
            <LogLine key={r.key} r={r} i={i} onOpen={() => onOpen(r.key)} />
          ))}
        </div>
      </div>
    </article>
  );
}

function kindLine(r: LogRow): string {
  if (r.kind === 'overview') return 'Write-up and findings';
  if (r.kind === 'elsewhere' && r.def?.home.kind === 'elsewhere') return `In ${r.def.home.label}`;
  const q = questionCount(r.questions);
  return `${q} question${q === 1 ? '' : 's'}`;
}

function LogLine({ r, i, onOpen }: { r: LogRow; i: number; onOpen: () => void }) {
  const logged = r.kind === 'overview' ? r.overviews?.length || 0 : r.cycles.length;
  return (
    <button type="button" className={`lg-card lg-line is-${r.state} is-${r.kind}`} style={{ ['--i' as string]: i }} onClick={onOpen}>
      <span className="lg-dot" aria-hidden="true" />
      <span className="lg-line-name">
        <b>{r.title}</b>
        <em>{kindLine(r)}</em>
      </span>
      <span className={`lg-cell lg-every is-${r.every}`}>
        <small>Repeats</small>
        {RHYTHM_GROUP[r.every]}
      </span>
      <span className="lg-cell">
        <small>Last done</small>
        {r.last ? shortDay(r.last) : 'Not yet'}
      </span>
      <span className="lg-cell">
        <small>Next due</small>
        {r.every === 'any' ? 'Whenever' : r.next ? shortDay(r.next) : 'Now'}
      </span>
      <span className="lg-state">{dueText(r)}</span>
      <span className="lg-cell is-count">
        <small>Logged</small>
        {r.kind === 'elsewhere' ? (r.ticked.length ? `${r.ticked.length} ticked` : '—') : logged}
      </span>
      <span className="lg-go" aria-hidden="true">
        <Icon name="arrow" />
      </span>
    </button>
  );
}

/* ---------- One log: its facts, this round's questions (or where it lives) ---------- */

function LogPage({
  row,
  enter,
  onGoals,
  onEdit,
  onOverview,
  onLogged,
}: {
  row: LogRow;
  enter: (id: SpaceId) => void;
  onGoals: () => void;
  onEdit: () => void;
  onOverview: () => void;
  onLogged: () => void;
}) {
  const [round, setRound] = useState(0);
  const home = row.def?.home;
  const logged = row.kind === 'overview' ? row.overviews?.length || 0 : row.cycles.length;
  return (
    <article className={`mr-journal lg-journal lg-logpage is-${row.kind}`}>
      <span className="mr-shine" aria-hidden="true" />
      <div className="mr-head">
        <p className="lg-kind">
          {RHYTHM_GROUP[row.every]} · {kindLine(row)}
        </p>
        <h3 className="mr-title lg-static">{row.title}</h3>
        <div className="lg-facts">
          <Fact label="Last done" value={row.last ? shortDay(row.last) : 'Not yet'} />
          <Fact
            label="Next due"
            value={row.every === 'any' ? 'Whenever' : row.next ? shortDay(row.next) : 'Now'}
            sub={row.every === 'any' ? undefined : row.nextFrom === 'ticktick' ? 'Date from TickTick' : row.next ? 'One round after the last' : 'Never logged'}
            tone={row.state}
          />
          {row.kind === 'elsewhere' ? null : <Fact label={row.kind === 'overview' ? 'Step backs' : 'Logged here'} value={String(logged)} />}
          {row.ticked.length ? <Fact label="Ticked in TickTick" value={String(row.ticked.length)} sub={`Last ${shortDay(row.ticked[0].slice(0, 10))}`} /> : null}
        </div>
        {row.note ? <p className="lg-note">{row.note}</p> : null}
        {row.kind === 'here' || row.def?.also ? (
          <div className="lg-log-tools">
            {row.kind === 'here' ? (
              <button type="button" className="mr-pill" onClick={onEdit}>
                ✎ Edit questions
              </button>
            ) : null}
            {row.def?.also ? (
              <button
                type="button"
                className="mr-pill"
                onClick={() => {
                  const also = row.def!.also!;
                  const url = alsoUrl(also, row.ttDetail);
                  if (url) return void window.open(url, '_blank', 'noopener,noreferrer');
                  if (also.space === 'why') return onGoals();
                  for (const [k, v] of also.saved || []) writeSaved(k, v);
                  if (also.space) enter(also.space);
                }}
              >
                {alsoUrl(row.def.also, row.ttDetail) || !row.def.also.urlFrom ? row.def.also.label : 'Open Music Hub'} <Icon name="arrow" />
              </button>
            ) : null}
          </div>
        ) : null}
      </div>
      {row.kind === 'here' ? (
        <LogForm
          key={round}
          row={row}
          onDone={(kept) => {
            setRound((n) => n + 1);
            if (kept) onLogged();
          }}
        />
      ) : row.kind === 'overview' ? (
        <div className="lg-qs">
          <button type="button" className="lg-overview-cta" onClick={onOverview}>
            <Icon name="glow" />
            <span>
              Start a step back
              <small>Paste a transcript or summary, then list the findings</small>
            </span>
            <Icon name="arrow" />
          </button>
        </div>
      ) : home?.kind === 'elsewhere' ? (
        <Elsewhere row={row} enter={enter} onGoals={onGoals} />
      ) : null}
    </article>
  );
}

function Fact({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: string }) {
  return (
    <div className={`lg-fact${tone ? ` is-${tone}` : ''}`}>
      <small>{label}</small>
      <b>{value}</b>
      {sub ? <span>{sub}</span> : null}
    </div>
  );
}

function Elsewhere({ row, enter, onGoals }: { row: LogRow; enter: (id: SpaceId) => void; onGoals: () => void }) {
  const home = row.def?.home;
  if (home?.kind !== 'elsewhere') return null;
  const url = home.url || (home.urlFrom === 'doc' ? docLink(row.ttDetail) : undefined);
  const go = () => {
    if (url) window.open(url, '_blank', 'noopener,noreferrer');
    else if (home.space === 'why') onGoals();
    else if (home.space) {
      for (const [k, v] of home.saved || []) writeSaved(k, v);
      enter(home.space);
    } else enter('musichub');
  };
  return (
    <div className="lg-qs">
      <div className="lg-elsewhere">
        <p>{home.why}</p>
        <button type="button" className="mr-log" onClick={go}>
          <span>{url || home.space ? `Open ${home.label}` : 'Open Music Hub'}</span>
          <Icon name="arrow" />
        </button>
        {home.urlFrom === 'doc' && !url ? <p className="lg-hint">The doc’s link wasn’t on the TickTick task when Life Hub last read it, so this opens Music Hub.</p> : null}
        <p className="lg-hint">Last done and next due come from the TickTick task of the same name.</p>
      </div>
    </div>
  );
}

/** This round's questions. Nothing is saved until the first answer, so opening a log never leaves a blank entry. */
function LogForm({ row, onDone }: { row: LogRow; onDone: (kept: boolean) => void }) {
  const rowRef = useRef(row);
  useEffect(() => {
    rowRef.current = row;
  }, [row]);
  const itemId = useRef(row.item?.id || '');
  const saved = useRef(false);
  const [draft, setDraft] = useState<BeingEntry>(() => ({
    kind: 'entry',
    id: newId(),
    item: row.item?.id || '',
    date: todayIso(),
    questions: [...row.questions],
    answers: row.questions.map(() => ''),
    at: '',
  }));
  const write = useCallback((e: BeingEntry) => {
    const has = e.answers.some((a) => a.trim());
    if (!has && !saved.current) return;
    if (!itemId.current) {
      const r = rowRef.current;
      // First round of a log that only lived in the list: save it as his log, same name and questions.
      itemId.current = r.item?.id || saveItem({ title: r.title, every: r.every, note: r.note, questions: [...r.questions] });
    }
    saveEntry({ ...e, item: itemId.current });
    saved.current = true;
  }, []);
  const save = useDebouncedSave(draft, write);
  const filled = draft.answers.some((a) => a.trim());
  let n = 0;
  return (
    <>
      <div className="lg-round">
        <span>This round</span>
        <DateChip date={draft.date} onChange={(date) => setDraft((d) => ({ ...d, date }))} />
      </div>
      <WeeklyReviewHabits compact log={row.def?.id} />
      <div className="lg-qs">
        {draft.questions.map((q, i) =>
          isHeading(q) ? (
            <h4 key={i} className="lg-section">
              {headingText(q)}
            </h4>
          ) : (
            <label key={i} className="lg-q" style={{ ['--i' as string]: i }}>
              <span className="lg-q-text">
                <b>{++n}</b>
                {q}
              </span>
              <LastTime row={row} q={q} skip={draft.id} />
              <AutoText
                value={draft.answers[i] || ''}
                placeholder="Your answer…"
                onChange={(v) =>
                  setDraft((d) => {
                    const answers = [...d.answers];
                    answers[i] = v;
                    return { ...d, answers };
                  })
                }
              />
            </label>
          ),
        )}
      </div>
      <footer className="mr-foot lg-foot">
        <button
          type="button"
          className="lg-ghost"
          disabled={!filled}
          onClick={() => {
            save.cancel();
            if (saved.current) removeEntry({ ...draft, item: itemId.current });
            onDone(false);
          }}
        >
          Clear
        </button>
        <button
          type="button"
          className="mr-log"
          onClick={() => {
            save.flush();
            onDone(true);
          }}
          disabled={!filled}
        >
          <span>Log this round</span>
          <Icon name="arrow" />
        </button>
      </footer>
    </>
  );
}

/** What he answered to this question last round (Randy, Jan 2: "when I open it the next time, it has those answers"). */
function LastTime({ row, q, skip }: { row: LogRow; q: string; skip: string }) {
  const last = row.cycles.find((c) => c.id !== skip);
  const text = last ? (last.answers[last.questions.indexOf(q)] || '').trim() : '';
  if (!last || !text) return null;
  return (
    <span className="lg-prev">
      <em>Last round · {shortDay(last.date)}</em>
      {text}
    </span>
  );
}

/* ---------- One log's past rounds ---------- */

function LogRail({ row, openId, onOpen }: { row: LogRow; openId: string | null; onOpen: (o: Open) => void }) {
  const list: PastLog[] =
    row.kind === 'overview'
      ? (row.overviews || []).map((o) => ({ kind: 'overview' as const, id: o.id, date: o.date, title: o.title.trim() || 'Step back', line: o.findings[0] || o.text.trim().split('\n')[0] || '', remove: () => removeOverview(o) }))
      : row.cycles.map((e) => ({ kind: 'entry' as const, id: e.id, date: e.date, title: shortDay(e.date), line: e.answers.find((a) => a.trim()) || '', remove: () => removeEntry(e) }));
  const ticks = row.ticked.slice(0, 26);
  return (
    <aside className="mr-rail lg-rail">
      <div className="mr-rail-head">
        <h3>Past rounds</h3>
        <span className="mr-soft">{list.length || ''}</span>
      </div>
      {list.length ? (
        <div className="mr-rail-list lg-rail-list">
          {list.map((l, n) => (
            <LogRowItem key={l.id} l={l} n={n} current={l.id === openId} chip={row.kind === 'overview' ? 'Step back' : RHYTHM_GROUP[row.every]} onOpen={() => onOpen({ kind: l.kind, id: l.id, from: row.key })} />
          ))}
        </div>
      ) : row.kind !== 'elsewhere' ? (
        <p className="mr-rail-empty">{row.kind === 'overview' ? 'Each step back you log lands here.' : 'Each round you answer here lands in this list, newest first, and opens to read back.'}</p>
      ) : null}
      {ticks.length ? (
        <>
          <div className="mr-rail-head lg-rail-sub">
            <h3>Ticked off in TickTick</h3>
            <span className="mr-soft">{row.ticked.length}</span>
          </div>
          <ul className="lg-ticks">
            {ticks.map((t) => (
              <li key={t}>
                <Icon name="spark" /> {shortDay(t.slice(0, 10))}
              </li>
            ))}
          </ul>
          {row.kind === 'here' ? <p className="lg-rail-note">TickTick keeps the check-off only, so these rounds have no answers to open.</p> : null}
        </>
      ) : row.kind === 'elsewhere' ? (
        <p className="mr-rail-empty">No check-offs read from TickTick yet.</p>
      ) : null}
    </aside>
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
        <p className="lg-kind">Past round · {item ? EVERY_LABEL[item.every] : 'Log'}</p>
        <h3 className="mr-title lg-static">{item?.title || 'Log'}</h3>
        <div className="mr-meta">
          <DateChip date={draft.date} onChange={(date) => patch({ date })} />
        </div>
        {item?.note ? <p className="lg-note">{item.note}</p> : null}
      </div>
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
        <p className="lg-kind">Step back</p>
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

function RoutineEditor({ item, seed, entries, onDone }: { item: BeingItem | null; seed?: LogRow; entries: BeingEntry[]; onDone: (id?: string) => void }) {
  const [title, setTitle] = useState(item?.title || seed?.title || '');
  const [every, setEvery] = useState<BeingEvery>(item?.every || seed?.every || 'weekly');
  const [note, setNote] = useState(item?.note || seed?.note || '');
  const [qs, setQs] = useState((item?.questions || seed?.questions || []).join('\n'));
  const questions = qs
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  const ok = title.trim() && questionCount(questions) > 0;
  return (
    <article className="mr-journal lg-journal">
      <span className="mr-shine" aria-hidden="true" />
      <div className="mr-head">
        <p className="lg-kind">{item || seed ? 'Edit log' : 'New log'}</p>
        <input className="mr-title" value={title} placeholder="Name it" aria-label="Name" onChange={(e) => setTitle(e.target.value)} />
        <div className="mr-meta">
          <div className="lg-tabs lg-every-pick" role="radiogroup" aria-label="How often">
            {EVERY_ORDER.map((e) => (
              <button key={e} type="button" role="radio" aria-checked={every === e} className={every === e ? 'is-on' : ''} onClick={() => setEvery(e)}>
                {RHYTHM_GROUP[e]}
              </button>
            ))}
          </div>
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
          <button type="button" className="lg-ghost" onClick={() => onDone()}>
            Cancel
          </button>
        )}
        <button
          type="button"
          className="mr-log"
          disabled={!ok}
          onClick={() => {
            const id = saveItem({ id: item?.id, created: item?.created, title: title.trim(), every, note: note.trim() || undefined, questions });
            onDone(id);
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
      .map((o) => ({ kind: 'overview' as const, id: o.id, date: o.date, title: o.title.trim() || 'Step back', line: o.findings[0] || o.text.trim().split('\n')[0] || '', remove: () => removeOverview(o) })),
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
            <LogRowItem key={l.id} l={l} n={n} current={l.id === openId} onOpen={() => onOpen({ kind: l.kind, id: l.id })} />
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

function LogRowItem({ l, n, current, chip, onOpen }: { l: PastLog; n: number; current: boolean; chip?: string; onOpen: () => void }) {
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
          <span className="lg-chip">{chip || (l.kind === 'overview' ? 'Step back' : 'Log')}</span>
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
