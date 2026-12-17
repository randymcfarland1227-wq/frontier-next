'use client';

import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from 'react';
import { readSaved, writeSaved } from '../../lib/storage';
import { prettyDate, todayIso } from '../../lib/being';
import { addCapture, CAPTURE_KINDS, CAPTURES_EVENT } from '../../lib/captures';
import { addSelfItem, SELF_ITEMS_EVENT } from '../../lib/adapters/self';
import {
  FEELINGS,
  OPEN_REFLECTION_EVENT,
  OPEN_REFLECTION_KEY,
  TONE_LABEL,
  blankReflection,
  feelingPattern,
  hasContent,
  removeReflection,
  saveCustomFeelings,
  saveReflection,
  toneOf,
  useReflections,
  type CatchTo,
  type RefKind,
  type Reflection,
  type ReflectionRef,
  type Tone,
} from '../../lib/reflections';
import { useRowMenu } from './RowMenu';
import './being.css';

/** Something an @ can point at. `hint` is the small word after it in the picker (Project, TickTick, Bill…). */
export type RefOption = { kind: RefKind; id: string; label: string; hint: string };
type Custom = Array<{ name: string; tone: Tone }>;

const KIND_WORD: Record<RefKind, string> = { focus: 'Focus', task: 'Task', bill: 'Bill', list: 'List', goal: 'Goal' };
const TONES: Tone[] = ['bright', 'calm', 'tender', 'stormy'];
const CATCHES: Array<{ to: CatchTo; label: string }> = [
  { to: 'task', label: 'Task' },
  ...CAPTURE_KINDS.filter((k) => k.id !== 'voice').map((k) => ({ to: k.id as CatchTo, label: k.id === 'inspiration' ? 'Inspiration' : k.label })),
];
const catchLabel = (to: CatchTo) => CATCHES.find((c) => c.to === to)?.label || to;
const PROMPTS = ['How are you, really?', 'What’s sitting with you today?', 'What has your attention?', 'What do you want to remember about today?', 'What keeps coming back to you?'];

/**
 * Why › Being: a mirror, not an action plan. Write freely, tie what you feel to real things with @,
 * pick every feeling that fits, and send any line to Self as a catch (it remembers this reflection).
 * Everything saves as you type into the synced Being map (lib/reflections.ts).
 */
export function BeingView({ catalog, onOpenRef, onOpenLogs }: { catalog: RefOption[]; onOpenRef: (ref: ReflectionRef) => void; onOpenLogs: () => void }) {
  const { reflections, custom } = useReflections();
  const reflectionsRef = useRef(reflections);
  useEffect(() => {
    reflectionsRef.current = reflections;
  }, [reflections]);
  const [draft, setDraftState] = useState<Reflection>(() => {
    const open = readSaved<{ reflection?: string }>(OPEN_REFLECTION_KEY, {});
    const saved = open?.reflection ? reflections.find((r) => r.id === open.reflection) : undefined;
    return saved || reflections.find((r) => r.date === todayIso()) || blankReflection();
  });
  const draftRef = useRef(draft);
  const dirty = useRef(false);
  const [status, setStatus] = useState<'idle' | 'saving' | 'saved'>('idle');
  const [toast, setToast] = useState<string | null>(null);

  const flush = () => {
    if (!dirty.current) return;
    dirty.current = false;
    if (hasContent(draftRef.current)) {
      saveReflection(draftRef.current);
      setStatus('saved');
    }
  };
  const setDraft = (next: Reflection) => {
    draftRef.current = next;
    dirty.current = true;
    setDraftState(next);
    setStatus('saving');
  };
  // Save shortly after typing stops, and on the way out.
  useEffect(() => {
    if (!dirty.current) return;
    const t = window.setTimeout(flush, 600);
    return () => window.clearTimeout(t);
  });
  useEffect(() => {
    window.addEventListener('pagehide', flush);
    return () => {
      window.removeEventListener('pagehide', flush);
      flush();
    };
  }, []);
  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 2600);
    return () => window.clearTimeout(t);
  }, [toast]);

  const show = (r: Reflection) => {
    flush();
    draftRef.current = r;
    setDraftState(r);
    setStatus('idle');
    writeSaved(OPEN_REFLECTION_KEY, { reflection: r.id });
  };
  const open = (r: Reflection) => {
    show(r);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  // A Self catch's "From a reflection" link lands here.
  useEffect(() => {
    const onOpen = (e: Event) => {
      const r = reflectionsRef.current.find((x) => x.id === String((e as CustomEvent).detail || ''));
      if (r) open(r);
    };
    window.addEventListener(OPEN_REFLECTION_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_REFLECTION_EVENT, onOpen);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Another device (through the cloud) changed the open reflection while it sits untouched here: show theirs.
  useEffect(() => {
    if (dirty.current) return;
    const latest = reflections.find((r) => r.id === draftRef.current.id);
    if (latest && latest.at > draftRef.current.at) {
      draftRef.current = latest;
      setDraftState(latest);
    }
  }, [reflections]);

  const startNew = () => show(blankReflection());

  const prompt = useMemo(() => PROMPTS[new Date().getDate() % PROMPTS.length], []);
  const isSaved = reflections.some((r) => r.id === draft.id);
  const toneCounts = TONES.map((t) => draft.feelings.filter((f) => toneOf(f, custom) === t).length);
  const lead = draft.feelings.length ? TONES[toneCounts.indexOf(Math.max(...toneCounts))] : 'calm';

  const toggleFeeling = (name: string) =>
    setDraft({ ...draft, feelings: draft.feelings.includes(name) ? draft.feelings.filter((f) => f !== name) : [...draft.feelings, name] });

  const caught = (to: CatchTo, text: string) => {
    const clean = text.replace(/^\s*[-•*]\s*/, '').trim();
    if (!clean) return;
    const notes = `From your reflection on ${prettyDate(draft.date)}`;
    if (to === 'task') {
      addSelfItem(clean, notes, { from: { source: 'being', id: draft.id } });
      window.dispatchEvent(new CustomEvent(SELF_ITEMS_EVENT));
    } else {
      addCapture({ kind: to, title: clean, fromReflection: { id: draft.id, date: draft.date } });
      window.dispatchEvent(new CustomEvent(CAPTURES_EVENT));
    }
    const at = new Date().toISOString();
    setDraft({ ...draft, catches: [...draft.catches, { id: at, to, text: clean, at }] });
    setToast(`Caught as ${catchLabel(to)} in Self`);
  };

  return (
    <div className={`mr-page is-${lead}`}>
      <div className="mr-aurora" aria-hidden="true">
        <i />
        <i />
        <i />
      </div>
      <header className="mr-hero">
        <div>
          <p className="mr-eyebrow">Being · {prettyDate(draft.date)}</p>
          <h2 className="mr-prompt">{prompt}</h2>
        </div>
        <div className="mr-hero-tools">
          <span className={`mr-status is-${status}`} aria-live="polite">
            {status === 'saving' ? 'Saving…' : status === 'saved' || (isSaved && hasContent(draft)) ? 'Saved' : ''}
          </span>
          {isSaved && hasContent(draft) ? (
            <button type="button" className="mr-ghost" onClick={startNew}>
              + New reflection
            </button>
          ) : null}
        </div>
      </header>

      <div className="mr-layout">
        <section className="mr-main">
          <div className="mr-card mr-feel">
            <div className="mr-card-head">
              <h3>How does it feel?</h3>
              <span className="mr-soft">Pick as many as fit</span>
            </div>
            <FeelingPicker picked={draft.feelings} custom={custom} onToggle={toggleFeeling} />
          </div>

          <Composer key={draft.id} draft={draft} catalog={catalog} onChange={setDraft} onOpenRef={onOpenRef} onCatch={caught} />
        </section>

        <aside className="mr-side">
          <Pattern reflections={reflections} custom={custom} />
        </aside>
      </div>

      <Timeline reflections={reflections} custom={custom} current={draft.id} onOpen={open} onOpenRef={onOpenRef} onRemoved={(r) => (r.id === draft.id ? startNew() : undefined)} />

      <p className="mr-logs">
        <span>Your weekly prompted logs (Next Step Awareness and the rest) now live in Flow, with every past entry.</span>
        <button type="button" className="mr-link" onClick={onOpenLogs}>
          Open logs in Flow
        </button>
      </p>

      {toast ? (
        <div className="mr-toast" role="status">
          {toast}
        </div>
      ) : null}
    </div>
  );
}

/* ---------- Feelings ---------- */

function FeelingPicker({ picked, custom, onToggle }: { picked: string[]; custom: Custom; onToggle: (name: string) => void }) {
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [tone, setTone] = useState<Tone>('calm');
  const all = [...FEELINGS, ...custom.filter((c) => !FEELINGS.some((f) => f.name.toLowerCase() === c.name.toLowerCase()))];
  const add = () => {
    const n = name.trim().replace(/^./, (c) => c.toUpperCase());
    if (!n) return;
    const existing = all.find((f) => f.name.toLowerCase() === n.toLowerCase());
    if (!existing) saveCustomFeelings([...custom, { name: n, tone }]);
    const final = existing?.name || n;
    if (!picked.includes(final)) onToggle(final);
    setName('');
    setAdding(false);
  };
  return (
    <div className="mr-tones">
      {TONES.map((t) => (
        <div key={t} className={`mr-tone is-${t}`}>
          <span className="mr-tone-name">{TONE_LABEL[t]}</span>
          <div className="mr-chips">
            {all
              .filter((f) => f.tone === t)
              .map((f) => {
                const mine = !FEELINGS.some((x) => x.name === f.name);
                return (
                  <button
                    key={f.name}
                    type="button"
                    className={`mr-feeling${picked.includes(f.name) ? ' is-on' : ''}`}
                    aria-pressed={picked.includes(f.name)}
                    onClick={() => onToggle(f.name)}
                    onContextMenu={
                      mine
                        ? (e) => {
                            e.preventDefault();
                            saveCustomFeelings(custom.filter((c) => c.name !== f.name));
                          }
                        : undefined
                    }
                    title={mine ? 'Your own feeling · right-click to take it off the list' : undefined}
                  >
                    {f.name}
                  </button>
                );
              })}
          </div>
        </div>
      ))}
      {picked.some((p) => !all.some((f) => f.name === p)) ? (
        <div className="mr-tone is-calm">
          <span className="mr-tone-name">Also</span>
          <div className="mr-chips">
            {picked
              .filter((p) => !all.some((f) => f.name === p))
              .map((p) => (
                <button key={p} type="button" className="mr-feeling is-on" aria-pressed onClick={() => onToggle(p)}>
                  {p}
                </button>
              ))}
          </div>
        </div>
      ) : null}
      {adding ? (
        <div className="mr-addfeel">
          <input
            autoFocus
            value={name}
            placeholder="Name the feeling"
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') add();
              if (e.key === 'Escape') setAdding(false);
            }}
          />
          <div className="mr-tonepick" role="radiogroup" aria-label="Which kind of feeling">
            {TONES.map((t) => (
              <button key={t} type="button" role="radio" aria-checked={tone === t} className={`mr-tonedot is-${t}${tone === t ? ' is-on' : ''}`} onClick={() => setTone(t)}>
                {TONE_LABEL[t]}
              </button>
            ))}
          </div>
          <button type="button" className="mr-solid" onClick={add} disabled={!name.trim()}>
            Add
          </button>
          <button type="button" className="mr-ghost" onClick={() => setAdding(false)}>
            Cancel
          </button>
        </div>
      ) : (
        <button type="button" className="mr-feeling is-add" onClick={() => setAdding(true)}>
          + Your own
        </button>
      )}
    </div>
  );
}

/* ---------- Writing, @ links and catches ---------- */

type Mark = { start: number; end: number; cls: string };

/** Where each @link and each caught piece sits in the text, so the layer behind the words can light them up. */
function marksOf(text: string, refs: ReflectionRef[], catches: Reflection['catches']): Mark[] {
  const out: Mark[] = [];
  const every = (needle: string, cls: string) => {
    if (!needle) return;
    for (let i = text.indexOf(needle); i !== -1; i = text.indexOf(needle, i + needle.length)) out.push({ start: i, end: i + needle.length, cls });
  };
  for (const r of refs) every(`@${r.label}`, `mr-hl-ref is-${r.kind}`);
  for (const c of catches) every(c.text, 'mr-hl-catch');
  out.sort((a, b) => a.start - b.start || b.end - a.end);
  const kept: Mark[] = [];
  for (const m of out) if (!kept.length || m.start >= kept[kept.length - 1].end) kept.push(m);
  return kept;
}

/** The @ word being typed at the caret, if any: where its @ is and what follows it. */
function tokenAt(text: string, caret: number): { at: number; query: string } | null {
  const before = text.slice(0, caret);
  const at = before.lastIndexOf('@');
  if (at === -1) return null;
  if (at > 0 && !/[\s(]/.test(before[at - 1])) return null;
  const query = before.slice(at + 1);
  if (query.includes('\n') || query.length > 40) return null;
  return { at, query };
}

function matches(catalog: RefOption[], query: string): RefOption[] {
  const q = query.trim().toLowerCase();
  if (!q) return catalog.filter((o) => o.kind === 'focus' || o.kind === 'goal').slice(0, 7);
  return catalog
    .map((o) => {
      const l = o.label.toLowerCase();
      const i = l.indexOf(q);
      return { o, s: i === -1 ? 0 : i === 0 || /\W/.test(l[i - 1]) ? 2 : 1 };
    })
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s || a.o.label.length - b.o.label.length)
    .slice(0, 7)
    .map((x) => x.o);
}

function Composer({
  draft,
  catalog,
  onChange,
  onOpenRef,
  onCatch,
}: {
  draft: Reflection;
  catalog: RefOption[];
  onChange: (r: Reflection) => void;
  onOpenRef: (r: ReflectionRef) => void;
  onCatch: (to: CatchTo, text: string) => void;
}) {
  const box = useRef<HTMLTextAreaElement>(null);
  const caretMark = useRef<HTMLSpanElement>(null);
  const [sel, setSel] = useState<[number, number]>([0, 0]);
  const [hotAt, setHotAt] = useState<{ q: string; i: number }>({ q: '', i: 0 });
  const [shut, setShut] = useState(false);
  const [pop, setPop] = useState<{ left: number; top: number } | null>(null);
  const [focused, setFocused] = useState(false);
  const caret = sel[1];

  const token = focused && !shut && sel[0] === sel[1] ? tokenAt(draft.text, caret) : null;
  const found = token ? matches(catalog, token.query) : [];
  const showPop = Boolean(token && found.length);
  const marks = useMemo(() => marksOf(draft.text, draft.refs, draft.catches), [draft.text, draft.refs, draft.catches]);

  // Grow with the words; the glowing layer behind sits exactly under them.
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    el.style.height = '0px';
    el.style.height = `${Math.max(el.scrollHeight, 180)}px`;
  }, [draft.text]);
  useLayoutEffect(() => {
    const m = caretMark.current;
    setPop(showPop && m ? { left: m.offsetLeft, top: m.offsetTop + m.offsetHeight + 6 } : null);
  }, [showPop, token?.at, draft.text]);
  // The highlighted row goes back to the top whenever the words after @ change.
  const hot = token && hotAt.q === token.query ? hotAt.i : 0;
  const setHot = (next: (h: number) => number) => setHotAt({ q: token?.query || '', i: next(hot) });

  const track = () => {
    const el = box.current;
    if (el) setSel([el.selectionStart, el.selectionEnd]);
  };

  const pick = (o: RefOption) => {
    if (!token) return;
    const insert = `@${o.label} `;
    const text = draft.text.slice(0, token.at) + insert + draft.text.slice(caret);
    const refs = draft.refs.some((r) => r.kind === o.kind && r.id === o.id) ? draft.refs : [...draft.refs, { kind: o.kind, id: o.id, label: o.label }];
    onChange({ ...draft, text, refs });
    const pos = token.at + insert.length;
    setSel([pos, pos]);
    requestAnimationFrame(() => {
      box.current?.focus();
      box.current?.setSelectionRange(pos, pos);
    });
  };

  const onKey = (e: ReactKeyboardEvent<HTMLTextAreaElement>) => {
    if (!showPop) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHot((h) => (h + 1) % found.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHot((h) => (h - 1 + found.length) % found.length);
    } else if (e.key === 'Enter' || e.key === 'Tab') {
      e.preventDefault();
      pick(found[Math.min(hot, found.length - 1)]);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      setShut(true);
    }
  };

  // What a catch takes: the words selected, or else the line the cursor is on.
  const selected = draft.text.slice(sel[0], sel[1]).trim();
  const lineStart = draft.text.lastIndexOf('\n', Math.max(0, caret - 1)) + 1;
  const lineEnd = draft.text.indexOf('\n', caret);
  const line = draft.text.slice(lineStart, lineEnd === -1 ? undefined : lineEnd).trim();
  const piece = selected || line;

  // The layer behind the words: the same text, with @links and caught pieces lit, and a marker where the @ picker anchors.
  const backdrop: ReactNode[] = [];
  let pos = 0;
  const pushText = (text: string, start: number, cls?: string) => {
    const anchor = showPop && token && token.at >= start && token.at < start + text.length;
    const body = anchor ? (
      <>
        {text.slice(0, token!.at - start)}
        <span ref={caretMark} className="mr-caret" />
        {text.slice(token!.at - start)}
      </>
    ) : (
      text
    );
    const k = backdrop.length;
    backdrop.push(cls ? <mark key={k} className={cls}>{body}</mark> : <Fragment key={k}>{body}</Fragment>);
  };
  for (const m of marks) {
    if (m.start > pos) pushText(draft.text.slice(pos, m.start), pos);
    pushText(draft.text.slice(m.start, m.end), m.start, m.cls);
    pos = m.end;
  }
  if (pos < draft.text.length) pushText(draft.text.slice(pos), pos);

  return (
    <div className={`mr-card mr-write${focused ? ' is-focused' : ''}`}>
      <div className="mr-card-head">
        <h3>What’s on your mind?</h3>
        <span className="mr-soft">Type @ to tie it to a goal, project, task, list or bill</span>
      </div>
      <div className="mr-field">
        <div className="mr-backdrop" aria-hidden="true">
          {backdrop}
          {showPop && token && token.at >= draft.text.length ? <span ref={caretMark} className="mr-caret" /> : null}
          {'\u200b'}
        </div>
        <textarea
          ref={box}
          className="mr-text"
          value={draft.text}
          placeholder="Write it the way it comes. “@rent has been making me feel…”"
          spellCheck
          onChange={(e) => {
            setShut(false);
            onChange({ ...draft, text: e.target.value });
            setSel([e.target.selectionStart, e.target.selectionEnd]);
          }}
          onKeyDown={onKey}
          onKeyUp={track}
          onClick={track}
          onSelect={track}
          onFocus={() => setFocused(true)}
          onBlur={() => window.setTimeout(() => setFocused(false), 150)}
        />
        {showPop && pop ? (
          <div className="mr-pop" style={{ left: pop.left, top: pop.top }} role="listbox" aria-label="Tie it to">
            {found.map((o, n) => (
              <button
                key={`${o.kind}:${o.id}`}
                type="button"
                role="option"
                aria-selected={n === hot}
                className={`mr-pop-row is-${o.kind}${n === hot ? ' is-hot' : ''}`}
                onMouseDown={(e) => {
                  e.preventDefault();
                  pick(o);
                }}
                onMouseEnter={() => setHot(() => n)}
              >
                <span className="mr-pop-dot" />
                <span className="mr-pop-label">{o.label}</span>
                <span className="mr-pop-hint">{o.hint}</span>
              </button>
            ))}
          </div>
        ) : null}
      </div>

      {draft.refs.length ? (
        <div className="mr-linked">
          <span className="mr-soft">Tied to</span>
          {draft.refs.map((r) => (
            <button key={`${r.kind}:${r.id}`} type="button" className={`mr-refchip is-${r.kind}`} onClick={() => onOpenRef(r)} title={`Open ${r.label}`}>
              <span className="mr-refkind">{KIND_WORD[r.kind]}</span>
              {r.label}
            </button>
          ))}
        </div>
      ) : null}

      <div className={`mr-catchbar${piece ? ' is-ready' : ''}`}>
        <span className="mr-catch-lead">{piece ? (selected ? 'Catch the selected words to Self as' : 'Catch this line to Self as') : 'Select words, or click into a line, to catch it to Self'}</span>
        <div className="mr-catch-btns">
          {CATCHES.map((c) => (
            <button key={c.to} type="button" className="mr-catch" disabled={!piece} onMouseDown={(e) => e.preventDefault()} onClick={() => onCatch(c.to, piece)}>
              {c.label}
            </button>
          ))}
        </div>
      </div>

      {draft.catches.length ? (
        <ul className="mr-caught">
          {draft.catches.map((c) => (
            <li key={c.id}>
              <span className="mr-caught-kind">{catchLabel(c.to)}</span>
              <span className="mr-caught-text">{c.text}</span>
            </li>
          ))}
        </ul>
      ) : null}

      <div className="mr-foot">
        <label className="mr-date">
          <span>About</span>
          <input type="date" value={draft.date} max={todayIso()} onChange={(e) => e.target.value && onChange({ ...draft, date: e.target.value })} />
        </label>
      </div>
    </div>
  );
}

/* ---------- Patterns ---------- */

function Pattern({ reflections, custom }: { reflections: Reflection[]; custom: Custom }) {
  const p = useMemo(() => feelingPattern(reflections, custom, 30), [reflections, custom]);
  const total = TONES.reduce((n, t) => n + p.tones[t], 0);
  const max = Math.max(1, ...p.top.map(([, n]) => n));
  return (
    <div className="mr-card mr-mirror">
      <div className="mr-card-head">
        <h3>Your mirror</h3>
        <span className="mr-soft">Last 30 days</span>
      </div>
      {total === 0 ? (
        <p className="mr-empty">Pick feelings as you write. This fills in with what keeps coming back.</p>
      ) : (
        <>
          <div className="mr-strip" aria-label="Feelings by day">
            {p.days.map((d) => (
              <span key={d.day} className="mr-day" title={`${prettyDate(d.day)}${d.tones.length ? ` · ${d.tones.map((t) => TONE_LABEL[t]).join(', ')}` : ''}`}>
                {d.tones.slice(0, 4).map((t, n) => (
                  <i key={n} className={`is-${t}`} />
                ))}
              </span>
            ))}
          </div>
          <div className="mr-balance" aria-label="Kinds of feelings">
            {TONES.filter((t) => p.tones[t]).map((t) => (
              <span key={t} className={`is-${t}`} style={{ flexGrow: p.tones[t] }} title={`${TONE_LABEL[t]} · ${p.tones[t]}`} />
            ))}
          </div>
          <div className="mr-legend">
            {TONES.filter((t) => p.tones[t]).map((t) => (
              <span key={t} className={`is-${t}`}>
                {TONE_LABEL[t]} {Math.round((p.tones[t] / total) * 100)}%
              </span>
            ))}
          </div>
          <ol className="mr-top">
            {p.top.map(([name, n]) => (
              <li key={name} className={`is-${toneOf(name, custom)}`}>
                <span className="mr-top-name">{name}</span>
                <span className="mr-top-bar">
                  <i style={{ width: `${(n / max) * 100}%` }} />
                </span>
                <span className="mr-top-n">{n}×</span>
              </li>
            ))}
          </ol>
          <p className="mr-soft mr-count">
            {p.total} {p.total === 1 ? 'reflection' : 'reflections'}
          </p>
        </>
      )}
    </div>
  );
}

/* ---------- Past reflections ---------- */

function Timeline({
  reflections,
  custom,
  current,
  onOpen,
  onOpenRef,
  onRemoved,
}: {
  reflections: Reflection[];
  custom: Custom;
  current: string;
  onOpen: (r: Reflection) => void;
  onOpenRef: (r: ReflectionRef) => void;
  onRemoved: (r: Reflection) => void;
}) {
  const [all, setAll] = useState(false);
  const list = reflections.filter((r) => hasContent(r));
  if (!list.length) return null;
  const shown = all ? list : list.slice(0, 8);
  return (
    <section className="mr-past">
      <h3 className="mr-past-title">Past reflections</h3>
      <div className="mr-past-grid">
        {shown.map((r) => (
          <PastCard
            key={r.id}
            r={r}
            custom={custom}
            current={r.id === current}
            onOpen={() => onOpen(r)}
            onOpenRef={onOpenRef}
            onRemove={() => {
              removeReflection(r);
              onRemoved(r);
            }}
          />
        ))}
      </div>
      {list.length > 8 ? (
        <button type="button" className="mr-ghost mr-more" onClick={() => setAll(!all)}>
          {all ? 'Show fewer' : `Show all ${list.length}`}
        </button>
      ) : null}
    </section>
  );
}

function PastCard({
  r,
  custom,
  current,
  onOpen,
  onOpenRef,
  onRemove,
}: {
  r: Reflection;
  custom: Custom;
  current: boolean;
  onOpen: () => void;
  onOpenRef: (r: ReflectionRef) => void;
  onRemove: () => void;
}) {
  const { bind, menu } = useRowMenu(
    () => [
      { label: 'Details', onSelect: onOpen },
      { label: 'Delete reflection', danger: true, onSelect: onRemove },
    ],
    prettyDate(r.date),
  );
  const excerpt = r.text.length > 220 ? `${r.text.slice(0, 220).trimEnd()}…` : r.text;
  return (
    <>
      <article className={`mr-past-card${current ? ' is-current' : ''}`} {...bind} tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && onOpen()}>
        <header>
          <span className="mr-past-date">{prettyDate(r.date)}</span>
          {current ? <span className="mr-past-now">Open above</span> : null}
        </header>
        {r.feelings.length ? (
          <div className="mr-past-feel">
            {r.feelings.map((f) => (
              <span key={f} className={`is-${toneOf(f, custom)}`}>
                {f}
              </span>
            ))}
          </div>
        ) : null}
        {excerpt ? <p className="mr-past-text">{excerpt}</p> : null}
        {r.refs.length || r.catches.length ? (
          <footer>
            {r.refs.map((x) => (
              <button key={`${x.kind}:${x.id}`} type="button" className={`mr-refchip is-${x.kind} is-small`} onClick={() => onOpenRef(x)}>
                {x.label}
              </button>
            ))}
            {r.catches.length ? <span className="mr-soft">{r.catches.length} caught to Self</span> : null}
          </footer>
        ) : null}
      </article>
      {menu}
    </>
  );
}
