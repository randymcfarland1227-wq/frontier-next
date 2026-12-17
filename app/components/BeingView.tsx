'use client';

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from 'react';
import { readSaved, writeSaved } from '../../lib/storage';
import { prettyDate, todayIso } from '../../lib/being';
import { addCapture, CAPTURES_EVENT } from '../../lib/captures';
import { addSelfItem, SELF_ITEMS_EVENT } from '../../lib/adapters/self';
import {
  FEELINGS,
  OPEN_REFLECTION_EVENT,
  OPEN_REFLECTION_KEY,
  TONE_LABEL,
  blankReflection,
  cleanHtml,
  hasContent,
  refChipHtml,
  refsInHtml,
  removeReflection,
  saveCustomFeelings,
  saveReflection,
  textToHtml,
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
type Patch = Partial<Pick<Reflection, 'html' | 'text' | 'refs' | 'title' | 'date' | 'feelings'>>;

const KIND_WORD: Record<RefKind, string> = { focus: 'Focus', task: 'Task', bill: 'Bill', list: 'List', goal: 'Goal' };
const TONES: Tone[] = ['bright', 'calm', 'tender', 'stormy'];
const TONE_HINT: Record<Tone, string> = { bright: 'Good energy', calm: 'Steady', tender: 'Low', stormy: 'On edge' };

/** Catches come in three chunks, opened one at a time, so they never show as one long row. */
const CATCH_GROUPS: Array<{ id: string; label: string; hint: string; items: Array<{ to: CatchTo; label: string }> }> = [
  { id: 'do', label: 'Do it', hint: 'Task or reminder', items: [{ to: 'task', label: 'Task' }, { to: 'reminder', label: 'Reminder' }] },
  {
    id: 'think',
    label: 'Think on it',
    hint: 'Thought, idea, inspiration',
    items: [
      { to: 'thought', label: 'Thought' },
      { to: 'idea', label: 'Idea' },
      { to: 'inspiration', label: 'Inspiration' },
    ],
  },
  {
    id: 'find',
    label: 'Find out',
    hint: 'Research, look into, learn',
    items: [
      { to: 'research', label: 'Research' },
      { to: 'lookinto', label: 'Look into' },
      { to: 'learn', label: 'Learn' },
    ],
  },
];
const catchLabel = (to: CatchTo) => CATCH_GROUPS.flatMap((g) => g.items).find((c) => c.to === to)?.label || to;
const PROMPTS = ['Write it the way it comes…', 'What’s sitting with you today?', 'What has your attention right now?', 'What keeps coming back to you?', 'Start anywhere. “@rent has been making me feel…”'];

/**
 * Why › Being: a journal page, not an action plan. Write freely with formatting, give it a title if you want,
 * tie what you feel to real things with @, pick feelings from the wheel, and send any piece to Self as a catch
 * (it remembers which reflection it came from). Everything saves as you type into the synced Being map.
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
  const [logging, setLogging] = useState(false);

  const flush = useCallback(() => {
    if (!dirty.current) return;
    dirty.current = false;
    if (hasContent(draftRef.current)) {
      saveReflection(draftRef.current);
      setStatus('saved');
    }
  }, []);
  const setDraft = (next: Reflection) => {
    draftRef.current = next;
    dirty.current = true;
    setDraftState(next);
    setStatus('saving');
  };
  const patch = (p: Patch) => setDraft({ ...draftRef.current, ...p });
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
  }, [flush]);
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
  // Log it: save now, let the page lift away, and open a fresh one. The logged page waits in Past pages.
  const logIt = () => {
    if (!hasContent(draftRef.current) || logging) return;
    dirty.current = true;
    flush();
    setLogging(true);
    setToast('Logged. A fresh page is ready.');
    window.setTimeout(() => {
      startNew();
      setLogging(false);
    }, 560);
  };

  const prompt = useMemo(() => PROMPTS[new Date().getDate() % PROMPTS.length], []);
  const isSaved = reflections.some((r) => r.id === draft.id);
  const toneCounts = TONES.map((t) => draft.feelings.filter((f) => toneOf(f, custom) === t).length);
  const lead = draft.feelings.length ? TONES[toneCounts.indexOf(Math.max(...toneCounts))] : 'calm';

  const toggleFeeling = (name: string) => {
    const f = draftRef.current.feelings;
    patch({ feelings: f.includes(name) ? f.filter((x) => x !== name) : [...f, name] });
  };

  const caught = (to: CatchTo, text: string) => {
    const clean = text.replace(/^\s*[-•*]\s*/, '').trim();
    if (!clean) return false;
    const d = draftRef.current;
    const notes = `From your reflection on ${prettyDate(d.date)}`;
    if (to === 'task') {
      addSelfItem(clean, notes, { from: { source: 'being', id: d.id } });
      window.dispatchEvent(new CustomEvent(SELF_ITEMS_EVENT));
    } else {
      addCapture({ kind: to, title: clean, fromReflection: { id: d.id, date: d.date } });
      window.dispatchEvent(new CustomEvent(CAPTURES_EVENT));
    }
    const at = new Date().toISOString();
    setDraft({ ...draftRef.current, catches: [...draftRef.current.catches, { id: at, to, text: clean, at }] });
    setToast(`Caught as ${catchLabel(to)} in Self`);
    return true;
  };

  return (
    <div className={`mr-page is-${lead}`}>
      <div className="mr-sky" aria-hidden="true">
        <i />
        <i />
        <i />
        <b />
      </div>

      <header className="mr-top">
        <div>
          <p className="mr-eyebrow">Being</p>
          <h2 className="mr-headline">What’s on your mind?</h2>
        </div>
        <div className="mr-top-tools">
          <span className={`mr-status is-${status}`} aria-live="polite">
            <i />
            {status === 'saving' ? 'Saving' : status === 'saved' || (isSaved && hasContent(draft)) ? 'Saved' : 'New page'}
          </span>
          {isSaved && hasContent(draft) ? (
            <button type="button" className="mr-pill" onClick={startNew}>
              <Icon name="plus" /> New page
            </button>
          ) : null}
        </div>
      </header>

      <div className="mr-layout">
        <Journal
          key={draft.id}
          draft={draft}
          custom={custom}
          catalog={catalog}
          prompt={prompt}
          logging={logging}
          onPatch={patch}
          onToggleFeeling={toggleFeeling}
          onOpenRef={onOpenRef}
          onCatch={caught}
          onLog={logIt}
        />
        <Rail reflections={reflections} custom={custom} current={draft.id} onOpen={open} onRemoved={(r) => (r.id === draft.id ? startNew() : undefined)} onOpenLogs={onOpenLogs} />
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

/* ---------- The journal page ---------- */

function Journal({
  draft,
  custom,
  catalog,
  prompt,
  logging,
  onPatch,
  onToggleFeeling,
  onOpenRef,
  onCatch,
  onLog,
}: {
  draft: Reflection;
  custom: Custom;
  catalog: RefOption[];
  prompt: string;
  logging: boolean;
  onPatch: (p: Patch) => void;
  onToggleFeeling: (name: string) => void;
  onOpenRef: (r: ReflectionRef) => void;
  onCatch: (to: CatchTo, text: string) => boolean;
  onLog: () => void;
}) {
  const [wheel, setWheel] = useState<Tone | 'shut' | 'open'>('shut');
  return (
    <article className={`mr-journal${logging ? ' is-logging' : ''}`}>
      <span className="mr-shine" aria-hidden="true" />
      <div className="mr-head">
        <input className="mr-title" value={draft.title || ''} placeholder="Untitled" aria-label="Title (optional)" onChange={(e) => onPatch({ title: e.target.value })} />
        <div className="mr-meta">
          <label className="mr-date">
            <Icon name="moon" />
            <span>{prettyDate(draft.date)}</span>
            <input type="date" value={draft.date} max={todayIso()} onChange={(e) => e.target.value && onPatch({ date: e.target.value })} aria-label="Day it’s about" />
          </label>
          <div className="mr-feel-wrap">
            <button type="button" className={`mr-feel-btn${wheel !== 'shut' ? ' is-open' : ''}`} onClick={() => setWheel(wheel === 'shut' ? 'open' : 'shut')} aria-expanded={wheel !== 'shut'}>
              <span className="mr-feel-orb" aria-hidden="true">
                {TONES.map((t) => (
                  <i key={t} className={`is-${t}`} />
                ))}
              </span>
              {draft.feelings.length ? `${draft.feelings.length} ${draft.feelings.length === 1 ? 'feeling' : 'feelings'}` : 'How does it feel?'}
            </button>
            {wheel !== 'shut' ? (
              <FeelingWheel key={wheel} picked={draft.feelings} custom={custom} start={wheel === 'open' ? null : wheel} onToggle={onToggleFeeling} onClose={() => setWheel('shut')} />
            ) : null}
          </div>
          {draft.feelings.map((f) => {
            const t = toneOf(f, custom);
            return (
              <span key={f} className={`mr-feeling-tag is-${t}`}>
                <button type="button" onClick={() => setWheel(t)} title={`${TONE_LABEL[t]} · open this chunk`}>
                  {f}
                </button>
                <button type="button" className="mr-x" onClick={() => onToggleFeeling(f)} aria-label={`Take off ${f}`}>
                  ×
                </button>
              </span>
            );
          })}
        </div>
      </div>

      <Editor draft={draft} catalog={catalog} placeholder={prompt} onPatch={onPatch} onOpenRef={onOpenRef} onCatch={onCatch} />

      <footer className="mr-foot">
        <div className="mr-foot-info">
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
          {draft.catches.length ? (
            <div className="mr-linked">
              <span className="mr-soft">Caught to Self</span>
              {draft.catches.map((c) => (
                <span key={c.id} className="mr-caughtchip" title={c.text}>
                  <span className="mr-refkind">{catchLabel(c.to)}</span>
                  {c.text.length > 48 ? `${c.text.slice(0, 48).trimEnd()}…` : c.text}
                </span>
              ))}
            </div>
          ) : null}
        </div>
        <button type="button" className="mr-log" onClick={onLog} disabled={!hasContent(draft)}>
          <span>Log it</span>
          <Icon name="arrow" />
        </button>
      </footer>
    </article>
  );
}

/* ---------- Writing: formatting, @ links and catches ---------- */

type Fmt = { b: boolean; i: boolean; u: boolean; s: boolean; mark: boolean; block: string; list: '' | 'ul' | 'ol' };
const NO_FMT: Fmt = { b: false, i: false, u: false, s: false, mark: false, block: 'p', list: '' };
type Token = { node: Text; at: number; query: string; left: number; top: number };
const BLOCKS = 'p,div,li,h2,h3,blockquote';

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

const exec = (cmd: string, value?: string) => {
  try {
    return document.execCommand(cmd, false, value);
  } catch {
    return false;
  }
};
const state = (cmd: string) => {
  try {
    return document.queryCommandState(cmd);
  } catch {
    return false;
  }
};

function Editor({
  draft,
  catalog,
  placeholder,
  onPatch,
  onOpenRef,
  onCatch,
}: {
  draft: Reflection;
  catalog: RefOption[];
  placeholder: string;
  onPatch: (p: Patch) => void;
  onOpenRef: (r: ReflectionRef) => void;
  onCatch: (to: CatchTo, text: string) => boolean;
}) {
  const body = useRef<HTMLDivElement>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const lastHtml = useRef('');
  const range = useRef<Range | null>(null);
  const [focused, setFocused] = useState(false);
  const [empty, setEmpty] = useState(!draft.text.trim() && !draft.refs.length);
  const [fmt, setFmt] = useState<Fmt>(NO_FMT);
  const [bubble, setBubble] = useState<{ left: number; top: number } | null>(null);
  const [piece, setPiece] = useState<{ text: string; selected: boolean }>({ text: '', selected: false });
  const [token, setToken] = useState<Token | null>(null);
  const [hotAt, setHotAt] = useState<{ q: string; i: number }>({ q: '', i: 0 });
  const [catching, setCatching] = useState<'bubble' | 'bar' | null>(null);

  // First paint: the saved words (older plain reflections become paragraphs with chips).
  useLayoutEffect(() => {
    const el = body.current;
    if (!el) return;
    const html = draft.html != null ? cleanHtml(draft.html) : draft.text ? textToHtml(draft.text, draft.refs) : '';
    el.innerHTML = html || '<p><br></p>';
    lastHtml.current = draft.html ?? '';
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // The cloud brought newer words for this page while it isn't being written in.
  useEffect(() => {
    const el = body.current;
    if (!el || draft.html == null || draft.html === lastHtml.current || document.activeElement === el) return;
    el.innerHTML = cleanHtml(draft.html) || '<p><br></p>';
    lastHtml.current = draft.html;
    setEmpty(!(el.innerText || '').trim() && !el.querySelector('[data-ref-kind]'));
  }, [draft.html]);

  const emit = () => {
    const el = body.current;
    if (!el) return;
    const html = cleanHtml(el.innerHTML);
    const text = (el.innerText || '').replace(/\u00a0/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
    lastHtml.current = html;
    setEmpty(!text && !el.querySelector('[data-ref-kind]'));
    onPatch({ html, text, refs: refsInHtml(el) });
  };

  const inside = (n: Node | null | undefined) => Boolean(n && body.current && body.current.contains(n));
  const blockOf = (n: Node | null | undefined): HTMLElement | null => {
    const e = n instanceof HTMLElement ? n : n?.parentElement || null;
    const b = e?.closest<HTMLElement>(BLOCKS) || null;
    return b && body.current?.contains(b) && b !== body.current ? b : null;
  };

  // Follow the cursor: what's bold, which block it's in, the selection bubble, the @ picker, and what a catch would take.
  const read = useCallback(() => {
    const sel = window.getSelection();
    const el = body.current;
    const box = wrap.current;
    if (!sel || !sel.rangeCount || !el || !box || !inside(sel.anchorNode)) {
      setBubble(null);
      setToken(null);
      return;
    }
    const r = sel.getRangeAt(0);
    range.current = r.cloneRange();
    const at = sel.anchorNode instanceof Element ? sel.anchorNode : sel.anchorNode?.parentElement;
    const b = blockOf(sel.anchorNode);
    setFmt({
      b: state('bold'),
      i: state('italic'),
      u: state('underline'),
      s: state('strikeThrough'),
      mark: Boolean(at?.closest('mark:not([data-caught])')),
      block: b ? b.tagName.toLowerCase() : 'p',
      list: at?.closest('ol') ? 'ol' : at?.closest('ul') ? 'ul' : '',
    });
    const outer = box.getBoundingClientRect();
    const words = sel.toString().replace(/\s+/g, ' ').trim();
    if (!sel.isCollapsed && words) {
      const rect = r.getBoundingClientRect();
      setBubble({ left: rect.left + rect.width / 2 - outer.left, top: rect.top - outer.top });
      setPiece({ text: words, selected: true });
      setToken(null);
      return;
    }
    setBubble(null);
    setPiece({ text: (b?.innerText || '').replace(/\s+/g, ' ').trim(), selected: false });
    // An @ word being typed right before the cursor.
    const node = sel.anchorNode;
    if (node && node.nodeType === 3) {
      const before = (node as Text).data.slice(0, sel.anchorOffset);
      const pos = before.lastIndexOf('@');
      const query = pos === -1 ? '' : before.slice(pos + 1);
      if (pos !== -1 && (pos === 0 || /[\s(\u00a0]/.test(before[pos - 1])) && query.length <= 40 && !/\n/.test(query)) {
        const mark = document.createRange();
        mark.setStart(node, pos);
        mark.setEnd(node, pos + 1);
        const rect = mark.getBoundingClientRect();
        setToken((old) => (old && old.node === node && old.at === pos && old.query === query ? old : { node: node as Text, at: pos, query, left: rect.left - outer.left, top: rect.bottom - outer.top + 8 }));
        return;
      }
    }
    setToken(null);
  }, []);
  useEffect(() => {
    document.addEventListener('selectionchange', read);
    return () => document.removeEventListener('selectionchange', read);
  }, [read]);

  const found = token ? matches(catalog, token.query) : [];
  const showPick = Boolean(token && found.length && focused);
  const hot = token && hotAt.q === token.query ? Math.min(hotAt.i, found.length - 1) : 0;
  const setHot = (i: number) => setHotAt({ q: token?.query || '', i });

  const restore = () => {
    const el = body.current;
    if (!el) return;
    el.focus();
    const sel = window.getSelection();
    if (range.current && sel && inside(range.current.startContainer)) {
      sel.removeAllRanges();
      sel.addRange(range.current);
    }
  };
  const run = (cmd: string, value?: string) => {
    restore();
    exec(cmd, value);
    emit();
    read();
  };
  const blockAs = (tag: 'h2' | 'h3' | 'blockquote') => run('formatBlock', fmt.block === tag ? '<p>' : `<${tag}>`);
  const wrapRange = (r: Range, caught?: CatchTo) => {
    const m = document.createElement('mark');
    if (caught) {
      m.dataset.caught = caught;
      m.className = 'mr-caught-mark';
    }
    try {
      m.appendChild(r.extractContents());
      r.insertNode(m);
      const sel = window.getSelection();
      sel?.removeAllRanges();
      const after = document.createRange();
      after.setStartAfter(m);
      after.collapse(true);
      sel?.addRange(after);
    } catch {
      /* a selection that can't be wrapped still gets caught, just without the glow */
    }
  };
  const toggleMark = () => {
    restore();
    const sel = window.getSelection();
    if (!sel || !sel.rangeCount) return;
    const at = sel.anchorNode instanceof Element ? sel.anchorNode : sel.anchorNode?.parentElement;
    const m = at?.closest<HTMLElement>('mark:not([data-caught])');
    if (m && inside(m)) m.replaceWith(...Array.from(m.childNodes));
    else if (!sel.isCollapsed) wrapRange(sel.getRangeAt(0));
    emit();
    read();
  };

  const pick = (o: RefOption) => {
    if (!token) return;
    const sel = window.getSelection();
    const node = token.node;
    if (!node.isConnected) return;
    const r = document.createRange();
    r.setStart(node, token.at);
    r.setEnd(node, Math.min(node.length, token.at + 1 + token.query.length));
    r.deleteContents();
    const chip = document.createRange().createContextualFragment(refChipHtml({ kind: o.kind, id: o.id, label: o.label })).firstChild as HTMLElement;
    const space = document.createTextNode('\u00a0');
    r.insertNode(space);
    r.insertNode(chip);
    const after = document.createRange();
    after.setStart(space, 1);
    after.collapse(true);
    sel?.removeAllRanges();
    sel?.addRange(after);
    setToken(null);
    emit();
  };

  const doCatch = (to: CatchTo) => {
    if (!piece.text || !onCatch(to, piece.text)) return;
    const r = range.current;
    if (r && inside(r.startContainer)) {
      if (piece.selected && !r.collapsed) wrapRange(r, to);
      else {
        const b = blockOf(r.startContainer);
        if (b && !b.querySelector('mark[data-caught]')) {
          const whole = document.createRange();
          whole.selectNodeContents(b);
          wrapRange(whole, to);
        }
      }
      emit();
    }
    setCatching(null);
    setBubble(null);
  };

  const onKey = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (showPick) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setHot((hot + 1) % found.length);
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setHot((hot - 1 + found.length) % found.length);
        return;
      }
      if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault();
        pick(found[hot]);
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        setToken(null);
        return;
      }
    }
    if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === 'h') {
      e.preventDefault();
      toggleMark();
    }
  };

  // Typing "# ", "## ", "- ", "1. " or "> " at the start of a line turns it into a heading, list or quote.
  const onInput = (e: FormEvent<HTMLDivElement>) => {
    const ev = e.nativeEvent as InputEvent;
    if (ev.inputType === 'insertText' && (ev.data === ' ' || ev.data === '\u00a0')) {
      const sel = window.getSelection();
      const node = sel?.anchorNode;
      const b = blockOf(node);
      if (sel && node && node.nodeType === 3 && b && b.tagName !== 'LI') {
        const t = node as Text;
        const before = t.data.slice(0, sel.anchorOffset).replace(/\u00a0/g, ' ');
        const m = /^(##|#|[-*]|1\.|>) $/.exec(before);
        if (m && (b.innerText || '').replace(/\u00a0/g, ' ').startsWith(before)) {
          t.deleteData(0, sel.anchorOffset);
          const caret = document.createRange();
          caret.setStart(t, 0);
          caret.collapse(true);
          sel.removeAllRanges();
          sel.addRange(caret);
          const k = m[1];
          if (k === '#') exec('formatBlock', '<h2>');
          else if (k === '##') exec('formatBlock', '<h3>');
          else if (k === '>') exec('formatBlock', '<blockquote>');
          else if (k === '1.') exec('insertOrderedList');
          else exec('insertUnorderedList');
        }
      }
    }
    emit();
  };

  return (
    <div className={`mr-editor${focused ? ' is-focused' : ''}`} ref={wrap}>
      <div className="mr-toolbar" role="toolbar" aria-label="Formatting">
        <div className="mr-tgroup">
          <Tool title="Big heading (type # then space)" on={fmt.block === 'h2'} onAct={() => blockAs('h2')}><span className="mr-tool-h">H1</span></Tool>
          <Tool title="Small heading (type ## then space)" on={fmt.block === 'h3'} onAct={() => blockAs('h3')}><span className="mr-tool-h is-small">H2</span></Tool>
        </div>
        <div className="mr-tgroup">
          <Tool title="Bold (Ctrl or ⌘ B)" on={fmt.b} onAct={() => run('bold')}><b>B</b></Tool>
          <Tool title="Italic (Ctrl or ⌘ I)" on={fmt.i} onAct={() => run('italic')}><i className="mr-tool-i">I</i></Tool>
          <Tool title="Underline (Ctrl or ⌘ U)" on={fmt.u} onAct={() => run('underline')}><u>U</u></Tool>
          <Tool title="Strike through" on={fmt.s} onAct={() => run('strikeThrough')}><s>S</s></Tool>
          <Tool title="Glow highlight (Ctrl or ⌘ Shift H)" on={fmt.mark} onAct={toggleMark}><Icon name="glow" /></Tool>
        </div>
        <div className="mr-tgroup">
          <Tool title="Bullet list (type - then space)" on={fmt.list === 'ul'} onAct={() => run('insertUnorderedList')}><Icon name="list" /></Tool>
          <Tool title="Numbered list (type 1. then space)" on={fmt.list === 'ol'} onAct={() => run('insertOrderedList')}><Icon name="numbers" /></Tool>
          <Tool title="Quote (type > then space)" on={fmt.block === 'blockquote'} onAct={() => blockAs('blockquote')}><Icon name="quote" /></Tool>
          <Tool title="Divider line" on={false} onAct={() => run('insertHorizontalRule')}><Icon name="line" /></Tool>
        </div>
        <div className="mr-tgroup is-end">
          <button type="button" className="mr-tool is-word" title="Tie it to a goal, project, task, list or bill" onMouseDown={(e) => e.preventDefault()} onClick={() => run('insertText', '@')}>
            <Icon name="at" /> Link
          </button>
          <div className="mr-catch-wrap">
            <button
              type="button"
              className={`mr-tool is-word is-catch${catching === 'bar' ? ' is-on' : ''}`}
              title={piece.text ? (piece.selected ? 'Catch the selected words to Self' : 'Catch this line to Self') : 'Select words or click into a line first'}
              disabled={!piece.text}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => setCatching(catching === 'bar' ? null : 'bar')}
            >
              <Icon name="spark" /> Catch
            </button>
            {catching === 'bar' ? <CatchMenu what={piece} onPick={doCatch} onClose={() => setCatching(null)} align="right" /> : null}
          </div>
        </div>
      </div>

      <div className="mr-paper">
        <div
          ref={body}
          className={`mr-body${empty ? ' is-empty' : ''}`}
          contentEditable
          suppressContentEditableWarning
          role="textbox"
          aria-multiline="true"
          aria-label="What’s on your mind"
          data-placeholder={placeholder}
          spellCheck
          onInput={onInput}
          onKeyDown={onKey}
          onFocus={() => {
            setFocused(true);
            exec('defaultParagraphSeparator', 'p');
          }}
          onBlur={() => window.setTimeout(() => setFocused(false), 160)}
          onPaste={(e) => {
            e.preventDefault();
            exec('insertText', e.clipboardData.getData('text/plain'));
            emit();
          }}
          onDrop={(e) => e.preventDefault()}
          onClick={(e) => {
            const chip = (e.target as HTMLElement).closest<HTMLElement>('[data-ref-kind]');
            if (!chip) return;
            onOpenRef({ kind: chip.dataset.refKind as RefKind, id: chip.dataset.refId || '', label: (chip.textContent || '').replace(/^@/, '') });
          }}
        />
      </div>

      {bubble && focused && !showPick ? (
        <div className="mr-bubble" style={{ left: bubble.left, top: bubble.top }} onMouseDown={(e) => e.preventDefault()}>
          <Tool title="Bold" on={fmt.b} onAct={() => run('bold')}><b>B</b></Tool>
          <Tool title="Italic" on={fmt.i} onAct={() => run('italic')}><i className="mr-tool-i">I</i></Tool>
          <Tool title="Underline" on={fmt.u} onAct={() => run('underline')}><u>U</u></Tool>
          <Tool title="Glow highlight" on={fmt.mark} onAct={toggleMark}><Icon name="glow" /></Tool>
          <span className="mr-bubble-gap" />
          <div className="mr-catch-wrap">
            <button type="button" className={`mr-tool is-word is-catch${catching === 'bubble' ? ' is-on' : ''}`} onClick={() => setCatching(catching === 'bubble' ? null : 'bubble')}>
              <Icon name="spark" /> Catch
            </button>
            {catching === 'bubble' ? <CatchMenu what={piece} onPick={doCatch} onClose={() => setCatching(null)} align="center" /> : null}
          </div>
        </div>
      ) : null}

      {showPick && token ? (
        <div className="mr-pop" style={{ left: token.left, top: token.top }} role="listbox" aria-label="Tie it to">
          <p className="mr-pop-head">Tie it to…</p>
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
              onMouseEnter={() => setHot(n)}
            >
              <span className="mr-pop-dot" />
              <span className="mr-pop-label">{o.label}</span>
              <span className="mr-pop-hint">{o.hint}</span>
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function Tool({ title, on, onAct, children }: { title: string; on: boolean; onAct: () => void; children: ReactNode }) {
  return (
    <button type="button" className={`mr-tool${on ? ' is-on' : ''}`} title={title} aria-label={title} aria-pressed={on} onMouseDown={(e) => e.preventDefault()} onClick={onAct}>
      {children}
    </button>
  );
}

/* ---------- Catch to Self: three chunks, opened one at a time ---------- */

function CatchMenu({ what, onPick, onClose, align }: { what: { text: string; selected: boolean }; onPick: (to: CatchTo) => void; onClose: () => void; align: 'right' | 'center' }) {
  const [open, setOpen] = useState<string | null>(null);
  const ref = useOutside<HTMLDivElement>(onClose);
  return (
    <div ref={ref} className={`mr-catchmenu is-${align}`} role="dialog" aria-label="Catch to Self" onMouseDown={(e) => e.preventDefault()}>
      <p className="mr-catch-what">
        <span>{what.selected ? 'Catching to Self' : 'Catching this line to Self'}</span>“{what.text.length > 70 ? `${what.text.slice(0, 70).trimEnd()}…` : what.text}”
      </p>
      <div className="mr-chunks">
        {CATCH_GROUPS.map((g) => (
          <div key={g.id} className={`mr-chunk is-${g.id}${open === g.id ? ' is-open' : ''}${open && open !== g.id ? ' is-dim' : ''}`}>
            <button type="button" className="mr-chunk-face" onClick={() => setOpen(open === g.id ? null : g.id)} aria-expanded={open === g.id}>
              <strong>{g.label}</strong>
              <span>{g.hint}</span>
            </button>
            {open === g.id ? (
              <div className="mr-chunk-items">
                {g.items.map((c, n) => (
                  <button key={c.to} type="button" style={{ ['--i' as string]: n }} onClick={() => onPick(c.to)}>
                    {c.label}
                  </button>
                ))}
              </div>
            ) : null}
          </div>
        ))}
      </div>
    </div>
  );
}

/* ---------- Feelings: a wheel in four chunks ---------- */

const ARC: Record<Tone, [number, number]> = { bright: [-135, -45], calm: [-45, 45], tender: [45, 135], stormy: [135, 225] };
function arcPath(a0: number, a1: number, r0: number, r1: number) {
  const rad = (d: number) => (d * Math.PI) / 180;
  const p = (r: number, a: number) => `${(100 + r * Math.cos(rad(a))).toFixed(2)} ${(100 + r * Math.sin(rad(a))).toFixed(2)}`;
  const g = 2.2;
  return `M ${p(r1, a0 + g)} A ${r1} ${r1} 0 0 1 ${p(r1, a1 - g)} L ${p(r0, a1 - g * 1.7)} A ${r0} ${r0} 0 0 0 ${p(r0, a0 + g * 1.7)} Z`;
}

function FeelingWheel({ picked, custom, start, onToggle, onClose }: { picked: string[]; custom: Custom; start: Tone | null; onToggle: (name: string) => void; onClose: () => void }) {
  const [chunk, setChunk] = useState<Tone | null>(start);
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const ref = useOutside<HTMLDivElement>(onClose);
  const all = [...FEELINGS, ...custom.filter((c) => !FEELINGS.some((f) => f.name.toLowerCase() === c.name.toLowerCase()))];
  const count = (t: Tone) => picked.filter((p) => toneOf(p, custom) === t).length;
  const add = () => {
    const n = name.trim().replace(/^./, (c) => c.toUpperCase());
    if (!n || !chunk) return;
    const existing = all.find((f) => f.name.toLowerCase() === n.toLowerCase());
    if (!existing) saveCustomFeelings([...custom, { name: n, tone: chunk }]);
    const final = existing?.name || n;
    if (!picked.includes(final)) onToggle(final);
    setName('');
    setAdding(false);
  };
  return (
    <div ref={ref} className={`mr-wheel-pop${chunk ? ` has-${chunk}` : ''}`} role="dialog" aria-label="How does it feel?">
      <div className="mr-wheel">
        <svg viewBox="0 0 200 200" role="group" aria-label="Kinds of feelings">
          <defs>
            {TONES.map((t) => (
              <radialGradient key={t} id={`mr-g-${t}`} cx="100" cy="100" r="100" gradientUnits="userSpaceOnUse">
                <stop offset="45%" className={`mr-stop-a is-${t}`} />
                <stop offset="100%" className={`mr-stop-b is-${t}`} />
              </radialGradient>
            ))}
          </defs>
          {TONES.map((t) => {
            const [a0, a1] = ARC[t];
            const mid = ((a0 + a1) / 2) * (Math.PI / 180);
            const on = chunk === t;
            const n = count(t);
            const toggle = () => setChunk(on ? null : t);
            return (
              <g
                key={t}
                className={`mr-seg is-${t}${on ? ' is-on' : ''}${chunk && !on ? ' is-dim' : ''}`}
                style={{ ['--dx' as string]: `${(Math.cos(mid) * 6).toFixed(1)}px`, ['--dy' as string]: `${(Math.sin(mid) * 6).toFixed(1)}px` }}
                role="button"
                tabIndex={0}
                aria-pressed={on}
                aria-label={`${TONE_LABEL[t]}${n ? `, ${n} picked` : ''}`}
                onClick={toggle}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    toggle();
                  }
                }}
              >
                <path d={arcPath(a0, a1, 50, 96)} fill={`url(#mr-g-${t})`} />
                <text x={100 + Math.cos(mid) * 73} y={100 + Math.sin(mid) * 73 + 4} textAnchor="middle">
                  {TONE_LABEL[t]}
                </text>
                {n ? (
                  <g className="mr-seg-n">
                    <circle cx={100 + Math.cos(mid) * 89} cy={100 + Math.sin(mid) * 89} r="8.5" />
                    <text x={100 + Math.cos(mid) * 89} y={100 + Math.sin(mid) * 89 + 3.5} textAnchor="middle">
                      {n}
                    </text>
                  </g>
                ) : null}
              </g>
            );
          })}
          <circle className="mr-wheel-core" cx="100" cy="100" r="44" />
          <text className="mr-wheel-big" x="100" y={chunk ? 98 : 99} textAnchor="middle">
            {chunk ? TONE_LABEL[chunk] : picked.length || '✦'}
          </text>
          <text className="mr-wheel-small" x="100" y="114" textAnchor="middle">
            {chunk ? TONE_HINT[chunk] : picked.length === 1 ? 'feeling' : picked.length ? 'feelings' : 'tap a chunk'}
          </text>
        </svg>
      </div>

      <div className="mr-wheel-side">
        {chunk ? (
          <>
            <p className={`mr-side-head is-${chunk}`}>{TONE_LABEL[chunk]}</p>
            <div className="mr-petals" key={chunk}>
              {all
                .filter((f) => f.tone === chunk)
                .map((f, n) => {
                  const mine = !FEELINGS.some((x) => x.name === f.name);
                  const on = picked.includes(f.name);
                  return (
                    <button
                      key={f.name}
                      type="button"
                      className={`mr-petal is-${chunk}${on ? ' is-on' : ''}`}
                      style={{ ['--i' as string]: n }}
                      aria-pressed={on}
                      onClick={() => onToggle(f.name)}
                      onContextMenu={
                        mine
                          ? (e) => {
                              e.preventDefault();
                              saveCustomFeelings(custom.filter((c) => c.name !== f.name));
                            }
                          : undefined
                      }
                      title={mine ? 'Your own feeling · right-click to take it off the wheel' : undefined}
                    >
                      {f.name}
                    </button>
                  );
                })}
              {adding ? (
                <span className="mr-petal-add">
                  <input
                    autoFocus
                    value={name}
                    placeholder="Name it"
                    onChange={(e) => setName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') add();
                      if (e.key === 'Escape') setAdding(false);
                    }}
                    onBlur={() => (name.trim() ? add() : setAdding(false))}
                  />
                </span>
              ) : (
                <button type="button" className="mr-petal is-add" style={{ ['--i' as string]: 9 }} onClick={() => setAdding(true)}>
                  + Your own
                </button>
              )}
            </div>
          </>
        ) : (
          <div className="mr-side-empty">
            <p>Tap a chunk of the wheel to see its feelings.</p>
            <p className="mr-soft">Pick as many as fit, from any chunk.</p>
          </div>
        )}
        <button type="button" className="mr-pill is-done" onClick={onClose}>
          Done
        </button>
      </div>
    </div>
  );
}

/* ---------- Past pages ---------- */

function Rail({
  reflections,
  custom,
  current,
  onOpen,
  onRemoved,
  onOpenLogs,
}: {
  reflections: Reflection[];
  custom: Custom;
  current: string;
  onOpen: (r: Reflection) => void;
  onRemoved: (r: Reflection) => void;
  onOpenLogs: () => void;
}) {
  const [all, setAll] = useState(false);
  const list = reflections.filter((r) => hasContent(r));
  const shown = all ? list : list.slice(0, 10);
  return (
    <aside className="mr-rail">
      <div className="mr-rail-head">
        <h3>Past pages</h3>
        <span className="mr-soft">{list.length || ''}</span>
      </div>
      {list.length ? (
        <div className="mr-rail-list">
          {shown.map((r, n) => (
            <PastRow
              key={r.id}
              r={r}
              n={n}
              custom={custom}
              current={r.id === current}
              onOpen={() => onOpen(r)}
              onRemove={() => {
                removeReflection(r);
                onRemoved(r);
              }}
            />
          ))}
        </div>
      ) : (
        <p className="mr-rail-empty">Every page you log lands here.</p>
      )}
      {list.length > 10 ? (
        <button type="button" className="mr-pill mr-more" onClick={() => setAll(!all)}>
          {all ? 'Show fewer' : `Show all ${list.length}`}
        </button>
      ) : null}
      <button type="button" className="mr-logs" onClick={onOpenLogs}>
        <span>
          Weekly prompted logs
          <small>Now in Flow, every past entry kept</small>
        </span>
        <Icon name="arrow" />
      </button>
    </aside>
  );
}

function PastRow({ r, n, custom, current, onOpen, onRemove }: { r: Reflection; n: number; custom: Custom; current: boolean; onOpen: () => void; onRemove: () => void }) {
  const { bind, menu } = useRowMenu(
    () => [
      { label: 'Open', onSelect: onOpen },
      { label: 'Delete reflection', danger: true, onSelect: onRemove },
    ],
    prettyDate(r.date),
  );
  const lines = r.text.split('\n').filter((l) => l.trim());
  const titled = Boolean(r.title?.trim());
  const head = titled ? r.title!.trim() : lines[0] || '';
  const rest = titled ? lines[0] || '' : lines[1] || '';
  return (
    <>
      <article className={`mr-row${current ? ' is-current' : ''}`} style={{ ['--i' as string]: n }} {...bind} role="button" tabIndex={0} onClick={onOpen} onKeyDown={(e) => e.key === 'Enter' && onOpen()}>
        <div className="mr-row-top">
          <span className="mr-row-date">{prettyDate(r.date)}</span>
          <span className="mr-row-dots" aria-label={r.feelings.join(', ')}>
            {r.feelings.slice(0, 5).map((f) => (
              <i key={f} className={`is-${toneOf(f, custom)}`} title={f} />
            ))}
          </span>
        </div>
        {head ? <p className={`mr-row-title${titled ? ' is-titled' : ''}`}>{head}</p> : null}
        {rest ? <p className="mr-row-text">{rest}</p> : null}
        {current ? <span className="mr-row-now">Open</span> : null}
      </article>
      {menu}
    </>
  );
}

/* ---------- Bits ---------- */

/** Close when a press lands outside, or on Escape. */
function useOutside<T extends HTMLElement>(onClose: () => void) {
  const ref = useRef<T>(null);
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });
  useEffect(() => {
    const down = (e: PointerEvent) => {
      const t = e.target as HTMLElement;
      if (ref.current && !ref.current.contains(t) && !t.closest?.('.mr-feel-btn, .mr-feeling-tag, .mr-catch-wrap')) close.current();
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close.current();
    };
    document.addEventListener('pointerdown', down);
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('pointerdown', down);
      document.removeEventListener('keydown', key);
    };
  }, []);
  return ref;
}

const ICONS: Record<string, ReactNode> = {
  plus: <path d="M12 5v14M5 12h14" />,
  arrow: <path d="M5 12h14M13 6l6 6-6 6" />,
  spark: <path d="M12 3l1.8 5.4L19 10l-5.2 1.6L12 17l-1.8-5.4L5 10l5.2-1.6zM19 16l.7 2 2 .7-2 .7-.7 2-.7-2-2-.7 2-.7z" />,
  moon: <path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z" />,
  glow: (
    <>
      <path d="M4 20h16" />
      <path d="M7 16l6-11 4 7-3 4z" />
    </>
  ),
  list: (
    <>
      <path d="M9 6h11M9 12h11M9 18h11" />
      <circle cx="4.5" cy="6" r="1.2" />
      <circle cx="4.5" cy="12" r="1.2" />
      <circle cx="4.5" cy="18" r="1.2" />
    </>
  ),
  numbers: <path d="M10 6h10M10 12h10M10 18h10M4 4.5h1.5V9M3.5 9h3M3.5 14.5c.5-.9 2.8-.9 2.8.6 0 1.2-2.8 2.2-2.8 3.4h3" />,
  quote: <path d="M7 7c-2 1-3 3-3 6v4h5v-5H6.5c0-2 .8-3.2 2.2-4zM17 7c-2 1-3 3-3 6v4h5v-5h-2.5c0-2 .8-3.2 2.2-4z" />,
  line: <path d="M3 12h18M7 7h10M7 17h10" opacity="0.5" />,
  at: <path d="M16 12a4 4 0 1 1-1.2-2.9M16 8v5.5a2.5 2.5 0 0 0 5 0V12a9 9 0 1 0-3.5 7.1" />,
};
function Icon({ name }: { name: string }) {
  return (
    <svg className="mr-icon" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {ICONS[name]}
    </svg>
  );
}
