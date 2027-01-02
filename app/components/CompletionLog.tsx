'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Dialog } from '../sticker/Dialog';
import { Icon } from '../sticker/Icon';
import { OPEN_LOG_EVENT, itemLogFor, openItemLog, openLogsPage, sameName, type ItemLog, type LogOpen, type LogTarget } from '../../lib/completionLogs';
import { LOG_DEFS } from '../../lib/intervalLogs';
import { reviewsForLog, useHabitReview } from '../../lib/habitReview';
import {
  STARTERS,
  headingText,
  isHeading,
  prettyDate,
  saveEntry,
  saveItem,
  todayIso,
  useBeing,
  type BeingEntry,
} from '../../lib/being';
import {
  fmt,
  fromKg,
  loadUnits,
  removeWeighIn,
  saveUnits,
  saveWeighIn,
  useWeighIns,
  weeklyAverages,
  weightInKg,
  type WaistUnit,
  type WeighIn,
  type WeightUnit,
} from '../../lib/weighIns';
import type { SpaceId } from '../../lib/types';
import { writeSaved } from '../../lib/storage';
import { MACRO_TARGETS, addMeal, mealsToday, setWaterToday, waterToday } from '../../lib/mealLog';
import { blankReflection, hasContent, saveReflection } from '../../lib/reflections';
import { CreditScoreForm } from './CreditScores';
import './completion-log.css';

/**
 * The log pop-out (lib/completionLogs.ts). Rendered once in Life Hub; it listens for openItemLog, which the Log
 * card in a task's pop-out and the Log button on Daily Rhythm / Habits & Tasks rows send BEFORE the item is checked
 * off (Randy, Jan 2 2027: "why would i mark something done then do it"). A Why › Logs log opens its own page there
 * (this round's questions, last round's answers, habits marked for review); a page or site opens; the rest (weigh-in,
 * meals, water, a reflection, credit scores) fill in right here. Closing, Not now, or leaving it empty saves nothing.
 */
export function CompletionLog({ enter }: { enter: (id: SpaceId) => void }) {
  const [offer, setOffer] = useState<(LogOpen & { n: number }) | null>(null);
  const [toast, setToast] = useState('');
  const enterRef = useRef(enter);
  useEffect(() => {
    enterRef.current = enter;
  });
  useEffect(() => {
    let n = 0;
    const on = (e: Event) => {
      const d = (e as CustomEvent<LogOpen>).detail;
      if (!d?.target) return;
      const t = d.target;
      // Runs inside the tap, so a new window isn't blocked.
      if (d.logsKey) return openLogsPage(d.logsKey, enterRef.current);
      if (t.kind === 'link') return void window.open(t.url, '_blank', 'noopener,noreferrer');
      if (t.kind === 'space') {
        for (const [k, v] of t.saved || []) writeSaved(k, v);
        return enterRef.current(t.space);
      }
      setOffer({ ...d, n: ++n });
    };
    window.addEventListener(OPEN_LOG_EVENT, on);
    return () => window.removeEventListener(OPEN_LOG_EVENT, on);
  }, []);
  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(''), 2600);
    return () => window.clearTimeout(t);
  }, [toast]);

  const close = (saved?: string) => {
    setOffer(null);
    if (saved) setToast(saved);
  };
  return (
    <>
      {offer ? <LogPop key={offer.n} offer={offer} onClose={close} enter={enter} /> : null}
      {toast
        ? createPortal(
            <div className="lp-toast" role="status">
              <Icon name="check" size={14} />
              {toast}
            </div>,
            document.querySelector('.sk-app') || document.body,
          )
        : null}
    </>
  );
}

function LogPop({ offer, onClose, enter }: { offer: LogOpen; onClose: (saved?: string) => void; enter: (id: SpaceId) => void }) {
  const t = offer.target;
  const tone =
    t.kind === 'weigh' || t.kind === 'meal' || t.kind === 'water' ? 'is-body' : t.kind === 'space' || t.kind === 'link' ? 'is-space' : t.kind === 'reflect' ? 'is-reflect' : t.kind === 'credit' ? 'is-credit' : 'is-guided';
  // It opens over the task's pop-out: Escape closes only this one.
  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      closeRef.current();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);
  return (
    <Dialog label={`Log for ${offer.taskTitle}`} onClose={() => onClose()} className={`lp-pop ${tone}`} backClassName="lp-back">
      <div className="lp-glow" aria-hidden="true">
        <i />
        <i />
      </div>
      <header className="lp-head">
        <span className="lp-done">
          <Icon name="logs" size={12} />
          Log first, then check it off
        </span>
        <button type="button" className="lp-x" aria-label="Close without saving" onClick={() => onClose()}>
          <Icon name="close" size={14} />
        </button>
      </header>
      <p className="lp-task">{offer.taskTitle}</p>
      {t.kind === 'guided' ? (
        <GuidedForm target={t} onClose={onClose} />
      ) : t.kind === 'weigh' ? (
        <WeighForm focus={t.focus} onClose={onClose} />
      ) : t.kind === 'meal' ? (
        <MealForm onClose={onClose} />
      ) : t.kind === 'water' ? (
        <WaterForm goal={t.goal} onClose={onClose} />
      ) : t.kind === 'reflect' ? (
        <ReflectForm onClose={onClose} enter={enter} />
      ) : t.kind === 'credit' ? (
        <CreditScoreForm onClose={onClose} />
      ) : t.kind === 'link' ? (
        <LinkCard target={t} onClose={onClose} />
      ) : (
        <SpaceCard target={t} onClose={onClose} enter={enter} />
      )}
    </Dialog>
  );
}

/* ---------- The Log card in a task's pop-out, and the Log button on rows ---------- */

/** What the log's button says and the line under its name. */
function logWords(log: ItemLog): { go: string; line: string } {
  const t = log.target;
  if (log.logsKey) return { go: 'Open this round', line: 'Opens in Why › Logs with last round’s answers. Check the item off after.' };
  switch (t.kind) {
    case 'weigh':
      return { go: t.focus === 'waist' ? 'Log today’s waist' : 'Log today’s weight', line: 'Saves to Body’s weight tracker.' };
    case 'meal':
      return { go: 'Add today’s meals', line: 'Today’s totals against your macro targets.' };
    case 'water':
      return { go: 'Set today’s bottles', line: `Your goal is ${t.goal} bottles.` };
    case 'reflect':
      return { go: 'Write a reflection', line: 'Saves to Why › Being.' };
    case 'credit':
      return { go: 'Log this month’s scores', line: 'Saves to Money › Credit.' };
    case 'space':
    case 'link':
      return { go: t.kind === 'link' ? `Open ${t.name} ↗` : `Open ${t.name}`, line: t.what };
    default:
      return { go: 'Open the log', line: '' };
  }
}

/** Logged today (a Why › Logs round with answers), and the habits waiting in it for review. */
function useLogState(log: ItemLog | null) {
  const { items, entries } = useBeing();
  const { all } = useHabitReview();
  const defId = log?.logsKey?.startsWith('def:') ? log.logsKey.slice(4) : undefined;
  const def = defId ? LOG_DEFS.find((d) => d.id === defId) : undefined;
  const itemId = log?.logsKey?.startsWith('item:') ? log.logsKey.slice(5) : undefined;
  const item = itemId ? items.find((i) => i.id === itemId) : def ? items.find((i) => sameName(i.title, def.title) || def.tt.some((n) => sameName(i.title, n))) : undefined;
  const today = todayIso();
  const loggedToday = Boolean(item && entries.some((e) => e.item === item.id && e.date === today && e.answers.some((a) => a && a.trim())));
  return { loggedToday, reviews: reviewsForLog(all, defId).length };
}

/** Top of a task's pop-out (PriorityPanel): the log that goes with it, one tap away, before the Done button. */
export function LogCard({ source, id, title, detail, onLeave }: { source: string; id: string; title: string; detail?: string; onLeave?: () => void }) {
  const log = useMemo(() => itemLogFor(source, id, title, detail), [source, id, title, detail]);
  const { loggedToday, reviews } = useLogState(log);
  if (!log) return null;
  const w = logWords(log);
  const go = (l: ItemLog) => {
    // Leaving for another page (Why › Logs, Money…): the task pop-out closes first.
    if (l.logsKey || l.target.kind === 'space') onLeave?.();
    openItemLog(l, title);
  };
  return (
    <section className={`plan-log${loggedToday ? ' is-logged' : ''}`} aria-labelledby="plan-log-h">
      <div className="plan-log-head">
        <span className="plan-log-orb" aria-hidden="true">
          <Icon name={loggedToday ? 'check' : 'logs'} size={15} />
        </span>
        <div>
          <h3 id="plan-log-h">
            {log.name}
            <span className="plan-log-tag">{loggedToday ? 'Logged today' : 'Log first'}</span>
          </h3>
          <p className="plan-log-line">
            {w.line}
            {reviews ? ` ${reviews} ${reviews === 1 ? 'habit is' : 'habits are'} marked for review in it.` : ''}
          </p>
        </div>
      </div>
      <div className="plan-log-actions">
        <button type="button" className="sk-btn is-small is-prominent" onClick={() => go(log)}>
          {w.go}
        </button>
        {log.extras.map((x) => (
          <button key={x.label} type="button" className="sk-btn is-small" onClick={() => go({ target: x.target, name: x.label, extras: [] })}>
            {x.label}
          </button>
        ))}
      </div>
    </section>
  );
}

/** A small Log button after a row's title (rows with no pop-out of their own: Daily Rhythm, Habits & Tasks). */
export function LogChip({ id, title, detail, onLeave }: { id?: string; title: string; detail?: string; onLeave?: () => void }) {
  const log = useMemo(() => (id ? itemLogFor('ticktick', id, title, detail) : null), [id, title, detail]);
  if (!log) return null;
  const w = logWords(log);
  return (
    <button
      type="button"
      className="sk-logchip"
      title={`${log.name}: ${w.line}`}
      aria-label={`${w.go}: ${log.name}`}
      onClick={(e) => {
        e.stopPropagation();
        if (log.logsKey || log.target.kind === 'space') onLeave?.();
        openItemLog(log, title);
      }}
    >
      <Icon name="logs" size={11} />
      Log
    </button>
  );
}

/* ---------- Guided log (Why › Logs routine) ---------- */

function GuidedForm({ target, onClose }: { target: Extract<LogTarget, { kind: 'guided' }>; onClose: (saved?: string) => void }) {
  const { items, entries } = useBeing();
  const item = target.itemId ? items.find((i) => i.id === target.itemId) : undefined;
  const starter = target.starter !== undefined ? STARTERS[target.starter] : undefined;
  const questions = useMemo(() => item?.questions || starter?.questions || [], [item, starter]);
  const note = item?.note || starter?.note;
  const [date, setDate] = useState(todayIso);
  // Already logged that day (say, in Why › Logs): open that entry to add to it, not a second one.
  const existing: BeingEntry | undefined = item ? entries.find((e) => e.item === item.id && e.date === date) : undefined;
  const fill = (e: BeingEntry | undefined, keep: string[] = []) => questions.map((q, i) => (e ? e.answers[e.questions.indexOf(q)] || '' : keep[i] || ''));
  const [answers, setAnswers] = useState<string[]>(() => fill(existing));
  const [loadedFor, setLoadedFor] = useState(existing?.id);
  if (existing?.id !== loadedFor) {
    setLoadedFor(existing?.id);
    setAnswers(fill(existing, answers));
  }
  const typed = answers.some((a) => a.trim());
  // Question numbers, skipping section headings.
  const nums = questions.reduce<number[]>((acc, q) => [...acc, (acc[acc.length - 1] || 0) + (isHeading(q) ? 0 : 1)], []);

  const save = () => {
    if (!typed) return onClose();
    const itemId = item?.id || (starter ? saveItem({ title: starter.title, every: starter.every, questions: starter.questions, note: starter.note }) : '');
    if (!itemId) return onClose();
    const entry: BeingEntry = existing
      ? { ...existing, questions: [...questions], answers }
      : { kind: 'entry', id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), item: itemId, date, questions: [...questions], answers, at: '' };
    saveEntry(entry);
    onClose(`${target.title} logged in Why › Logs`);
  };

  return (
    <>
      <div className="lp-meta">
        <span className="lp-kind">
          <Icon name="logs" size={13} />
          {target.title}
        </span>
        <DateField date={date} onDate={setDate} />
      </div>
      {note ? <p className="lp-note">{note}</p> : null}
      {existing ? <p className="lp-hint">Already started for {prettyDate(date)}. Your answers so far are below.</p> : null}
      <div className="lp-qs">
        {questions.map((q, i) =>
          isHeading(q) ? (
            <h4 key={i} className="lp-section">
              {headingText(q)}
            </h4>
          ) : (
            <label key={i} className="lp-q">
              <span>
                <b>{nums[i]}</b>
                {q}
              </span>
              <textarea
                rows={2}
                value={answers[i] || ''}
                data-autofocus={nums[i] === 1 ? '' : undefined}
                placeholder="Type, or leave it for later"
                onChange={(e) => setAnswers((a) => a.map((x, j) => (j === i ? e.target.value : x)))}
              />
            </label>
          ),
        )}
      </div>
      <footer className="lp-foot">
        <button type="button" className="lp-ghost" onClick={() => onClose()}>
          Not now
        </button>
        <button type="button" className="lp-save" disabled={!typed} onClick={save}>
          {existing ? 'Save changes' : 'Save entry'}
        </button>
      </footer>
      <p className="lp-fine">Nothing is saved unless you type something.</p>
    </>
  );
}

/* ---------- Weigh-in (Body) ---------- */

function WeighForm({ focus, onClose, editing }: { focus: 'weight' | 'waist'; onClose: (saved?: string) => void; editing?: WeighIn }) {
  const list = useWeighIns();
  const [date, setDate] = useState(() => editing?.date || todayIso());
  const existing = editing || list.find((w) => w.date === date);
  const units = loadUnits();
  const [unit, setUnit] = useState<WeightUnit>(existing?.unit || units.weight);
  const [waistUnit, setWaistUnit] = useState<WaistUnit>(existing?.waistUnit || units.waist);
  const [weight, setWeight] = useState(existing?.weight !== undefined ? String(existing.weight) : '');
  const [waist, setWaist] = useState(existing?.waist !== undefined ? String(existing.waist) : '');
  const [note, setNote] = useState(existing?.note || '');
  const [loadedFor, setLoadedFor] = useState(existing?.id);
  if (existing?.id !== loadedFor) {
    setLoadedFor(existing?.id);
    setWeight(existing?.weight !== undefined ? String(existing.weight) : '');
    setWaist(existing?.waist !== undefined ? String(existing.waist) : '');
    setNote(existing?.note || '');
    if (existing) {
      setUnit(existing.unit);
      setWaistUnit(existing.waistUnit);
    }
  }
  const num = (s: string) => {
    const v = parseFloat(s.replace(',', '.'));
    return Number.isFinite(v) && v > 0 ? v : undefined;
  };
  const w = num(weight);
  const wa = num(waist);
  const before = list.filter((x) => x.date < date && x.weight !== undefined)[0];
  const avg = weeklyAverages(list, todayIso());

  const save = () => {
    saveUnits({ weight: unit, waist: waistUnit });
    const ok = saveWeighIn({ id: existing?.id, date, weight: w, unit, waist: wa, waistUnit, note });
    onClose(ok ? `Weigh-in saved for ${prettyDate(date)}` : undefined);
  };

  return (
    <>
      <div className="lp-meta">
        <span className="lp-kind">
          <Icon name="target" size={13} />
          Body · Weigh-ins
        </span>
        <DateField date={date} onDate={setDate} />
      </div>
      <div className={`lp-nums is-${focus}`}>
        <NumBox
          label="Weight"
          value={weight}
          onValue={setWeight}
          units={['kg', 'lb']}
          unit={unit}
          onUnit={(u) => setUnit(u as WeightUnit)}
          autoFocus={focus === 'weight'}
          hint={before?.weight !== undefined ? `Last: ${fmt(fromKg(weightInKg(before)!, unit))} ${unit}` : 'First one'}
        />
        <NumBox
          label="Waist at navel"
          value={waist}
          onValue={setWaist}
          units={['cm', 'in']}
          unit={waistUnit}
          onUnit={(u) => setWaistUnit(u as WaistUnit)}
          autoFocus={focus === 'waist'}
          hint="Optional"
        />
      </div>
      {avg.thisWeek !== undefined ? (
        <p className="lp-hint">
          This week’s average so far: <b>{fmt(fromKg(avg.thisWeek, unit))} {unit}</b>
          {avg.lastWeek !== undefined ? ` · last week ${fmt(fromKg(avg.lastWeek, unit))} ${unit}` : ''}. Compare averages, not single days.
        </p>
      ) : null}
      <input className="lp-line" value={note} placeholder="Note (optional): slept badly, salty dinner…" onChange={(e) => setNote(e.target.value)} />
      <footer className="lp-foot">
        {existing ? (
          <button
            type="button"
            className="lp-ghost is-danger"
            onClick={() => {
              removeWeighIn(existing);
              onClose(`Weigh-in for ${prettyDate(existing.date)} removed`);
            }}
          >
            Remove
          </button>
        ) : null}
        <button type="button" className="lp-ghost" onClick={() => onClose()}>
          Not now
        </button>
        <button type="button" className="lp-save" disabled={!w && !wa} onClick={save}>
          {existing ? 'Save changes' : 'Save'}
        </button>
      </footer>
      <p className="lp-fine">Nothing is saved unless you type a number.</p>
    </>
  );
}

function NumBox({
  label,
  value,
  onValue,
  units,
  unit,
  onUnit,
  autoFocus,
  hint,
}: {
  label: string;
  value: string;
  onValue: (v: string) => void;
  units: string[];
  unit: string;
  onUnit: (u: string) => void;
  autoFocus?: boolean;
  hint?: string;
}) {
  return (
    <label className={`lp-num${autoFocus ? ' is-main' : ''}`}>
      <span className="lp-num-label">{label}</span>
      <span className="lp-num-row">
        <input inputMode="decimal" value={value} placeholder="0.0" data-autofocus={autoFocus ? '' : undefined} onChange={(e) => onValue(e.target.value.replace(/[^\d.,]/g, ''))} />
        <span className="lp-units" role="group" aria-label={`${label} unit`}>
          {units.map((u) => (
            <button key={u} type="button" className={u === unit ? 'is-on' : ''} aria-pressed={u === unit} onClick={() => onUnit(u)}>
              {u}
            </button>
          ))}
        </span>
      </span>
      {hint ? <small>{hint}</small> : null}
    </label>
  );
}

/* ---------- A session that lives on another site ---------- */

function SpaceCard({ target, onClose, enter }: { target: Extract<LogTarget, { kind: 'space' }>; onClose: () => void; enter: (id: SpaceId) => void }) {
  return (
    <>
      <p className="lp-note">Want to note what you did? {target.name} is where this session lives.</p>
      <footer className="lp-foot">
        <button type="button" className="lp-ghost" onClick={() => onClose()}>
          Not now
        </button>
        <button
          type="button"
          className="lp-save"
          data-autofocus=""
          onClick={() => {
            for (const [key, value] of target.saved || []) writeSaved(key, value);
            onClose();
            enter(target.space);
          }}
        >
          <Icon name="external" size={14} />
          {target.what}
        </button>
      </footer>
      <p className="lp-fine">Check the item off when you’re back.</p>
    </>
  );
}

function LinkCard({ target, onClose }: { target: Extract<LogTarget, { kind: 'link' }>; onClose: () => void }) {
  return (
    <>
      <p className="lp-note">Want to note what you did? This lives in {target.name}, which opens in its own window.</p>
      <footer className="lp-foot">
        <button type="button" className="lp-ghost" onClick={() => onClose()}>
          Not now
        </button>
        <a className="lp-save" data-autofocus="" href={target.url} target="_blank" rel="noopener noreferrer" onClick={() => onClose()}>
          <Icon name="external" size={14} />
          {target.what}
        </a>
      </footer>
      <p className="lp-fine">Check the item off when you’re back.</p>
    </>
  );
}

/* ---------- Hit Macros: add a meal to Dashboard › Nutrition ---------- */

function MealForm({ onClose }: { onClose: (saved?: string) => void }) {
  const today = mealsToday();
  const sum = (k: 'kcal' | 'p' | 'c' | 'f') => today.reduce((a, m) => a + (m[k] || 0), 0);
  const [name, setName] = useState('');
  const [v, setV] = useState({ kcal: '', p: '', c: '', f: '' });
  const num = (s: string) => {
    const n = parseFloat(s);
    return Number.isFinite(n) && n > 0 ? n : undefined;
  };
  const any = Object.values(v).some((x) => num(x));
  const rows: Array<{ k: 'kcal' | 'p' | 'c' | 'f'; label: string }> = [
    { k: 'kcal', label: 'Calories' },
    { k: 'p', label: 'Protein g' },
    { k: 'c', label: 'Carbs g' },
    { k: 'f', label: 'Fat g' },
  ];
  return (
    <>
      <div className="lp-meta">
        <span className="lp-kind">
          <Icon name="apple" size={13} />
          Nutrition · Today’s meals
        </span>
      </div>
      <div className="lp-macros">
        {rows.map((r) => {
          const have = sum(r.k);
          const goal = MACRO_TARGETS[r.k];
          return (
            <div key={r.k} className="lp-macro">
              <small>{r.label}</small>
              <b>
                {Math.round(have)}
                <span> / {goal.toLocaleString()}</span>
              </b>
              <i style={{ width: `${Math.min(100, (have / goal) * 100)}%` }} />
            </div>
          );
        })}
      </div>
      <p className="lp-hint">{today.length ? `${today.length} meal${today.length === 1 ? '' : 's'} logged today.` : 'No meals logged today yet.'} Add one if it’s missing.</p>
      <input className="lp-line" value={name} data-autofocus="" placeholder="Meal (chicken bowl, Greek yogurt…)" onChange={(e) => setName(e.target.value)} />
      <div className="lp-four">
        {rows.map((r) => (
          <label key={r.k} className="lp-mini">
            <span>{r.label}</span>
            <input inputMode="decimal" value={v[r.k]} placeholder="0" onChange={(e) => setV((o) => ({ ...o, [r.k]: e.target.value.replace(/[^\d.]/g, '') }))} />
          </label>
        ))}
      </div>
      <footer className="lp-foot">
        <button type="button" className="lp-ghost" onClick={() => onClose()}>
          Not now
        </button>
        <button
          type="button"
          className="lp-save"
          disabled={!any}
          onClick={() => {
            const ok = addMeal({ name, kcal: num(v.kcal), p: num(v.p), c: num(v.c), f: num(v.f) });
            onClose(ok ? 'Meal added to today’s Nutrition' : undefined);
          }}
        >
          Add meal
        </button>
      </footer>
      <p className="lp-fine">Nothing is saved unless you type a number.</p>
    </>
  );
}

/* ---------- Water: today's bottles ---------- */

function WaterForm({ goal, onClose }: { goal: number; onClose: (saved?: string) => void }) {
  const had = waterToday();
  const [n, setN] = useState(Math.max(had, goal));
  const max = Math.max(goal + 3, n);
  return (
    <>
      <div className="lp-meta">
        <span className="lp-kind">
          <Icon name="checks" size={13} />
          Nutrition · Water
        </span>
      </div>
      <p className="lp-note">How many bottles today? The tracker shows {had} so far.</p>
      <div className="lp-bottles" role="group" aria-label="Bottles of water today">
        {Array.from({ length: max }, (_, i) => (
          <button key={i} type="button" className={i < n ? 'is-on' : ''} aria-pressed={i < n} aria-label={`${i + 1} bottle${i ? 's' : ''}`} onClick={() => setN(i + 1 === n ? i : i + 1)}>
            <i />
          </button>
        ))}
        <b>{n}</b>
      </div>
      <footer className="lp-foot">
        <button type="button" className="lp-ghost" onClick={() => onClose()}>
          Not now
        </button>
        <button
          type="button"
          className="lp-save"
          data-autofocus=""
          disabled={n === had}
          onClick={() => {
            setWaterToday(n);
            onClose(`Water set to ${n} bottle${n === 1 ? '' : 's'} today`);
          }}
        >
          Save {n} bottle{n === 1 ? '' : 's'}
        </button>
      </footer>
      <p className="lp-fine">Nothing changes unless you press Save.</p>
    </>
  );
}

/* ---------- Journal / check-in: a Being reflection ---------- */

function ReflectForm({ onClose, enter }: { onClose: (saved?: string) => void; enter: (id: SpaceId) => void }) {
  const [title, setTitle] = useState('');
  const [text, setText] = useState('');
  const save = () => {
    const r = { ...blankReflection(), title: title.trim() || undefined, text: text.trim() };
    if (!hasContent(r)) return onClose();
    saveReflection(r);
    onClose('Saved to Why › Being');
  };
  return (
    <>
      <div className="lp-meta">
        <span className="lp-kind">
          <Icon name="sparkles" size={13} />
          Why · Being
        </span>
        <span className="lp-hint">{prettyDate(todayIso())}</span>
      </div>
      <input className="lp-line is-title" value={title} placeholder="Title (optional)" onChange={(e) => setTitle(e.target.value)} />
      <label className="lp-q">
        <span>What’s on your mind?</span>
        <textarea rows={5} value={text} data-autofocus="" placeholder="A few lines is plenty" onChange={(e) => setText(e.target.value)} />
      </label>
      <footer className="lp-foot">
        <button
          type="button"
          className="lp-ghost is-left"
          onClick={() => {
            writeSaved('lifehub-why-tab', 'being');
            onClose();
            enter('why');
          }}
        >
          Write in Being instead
        </button>
        <button type="button" className="lp-ghost" onClick={() => onClose()}>
          Not now
        </button>
        <button type="button" className="lp-save" disabled={!text.trim() && !title.trim()} onClick={save}>
          Save reflection
        </button>
      </footer>
      <p className="lp-fine">Feelings and @ links are on the Being page. Nothing is saved unless you type something.</p>
    </>
  );
}

function DateField({ date, onDate }: { date: string; onDate: (d: string) => void }) {
  return (
    <label className="lp-date">
      <Icon name="calendar" size={13} />
      <input type="date" value={date} max={todayIso()} onChange={(e) => e.target.value && onDate(e.target.value)} />
    </label>
  );
}

/* ---------- Body page: the weigh-in strip above Daylight Matrix ---------- */

/** Slim glass bar: latest weight, this week's average against last week's, a dot per recent weigh-in. */
export function WeighStrip() {
  const list = useWeighIns();
  const [unit] = useState<WeightUnit>(() => loadUnits().weight);
  const [open, setOpen] = useState<WeighIn | 'new' | null>(null);
  const [toast, setToast] = useState('');
  const timer = useRef<number>(0);
  const flash = (s?: string) => {
    if (!s) return;
    setToast(s);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setToast(''), 2400);
  };
  const today = todayIso();
  const avg = weeklyAverages(list, today);
  const withWeight = list.filter((w) => w.weight !== undefined);
  const last = withWeight[0];
  const recent = withWeight.slice(0, 12).reverse();
  const kgs = recent.map((w) => weightInKg(w)!);
  const lo = Math.min(...kgs);
  const hi = Math.max(...kgs);
  const diff = avg.thisWeek !== undefined && avg.lastWeek !== undefined ? fromKg(avg.thisWeek, unit) - fromKg(avg.lastWeek, unit) : undefined;
  const lastWaist = list.find((w) => w.waist !== undefined);

  return (
    <section className="lp-strip" aria-label="Weigh-ins">
      <div className="lp-strip-stat">
        <small>Latest</small>
        <b>{last ? `${fmt(fromKg(weightInKg(last)!, unit))} ${unit}` : '—'}</b>
        <span>{last ? prettyDate(last.date).replace(/, \d{4}$/, '') : 'No weigh-ins yet'}</span>
      </div>
      <div className="lp-strip-stat">
        <small>This week avg</small>
        <b>{avg.thisWeek !== undefined ? `${fmt(fromKg(avg.thisWeek, unit))} ${unit}` : '—'}</b>
        <span>
          {diff !== undefined ? `${diff > 0 ? '+' : diff < 0 ? '−' : '±'}${fmt(Math.abs(diff))} vs last week` : avg.lastWeek !== undefined ? `Last week ${fmt(fromKg(avg.lastWeek, unit))}` : `${avg.count} of 3 this week`}
        </span>
      </div>
      {lastWaist ? (
        <div className="lp-strip-stat">
          <small>Waist</small>
          <b>
            {fmt(lastWaist.waist!)} {lastWaist.waistUnit}
          </b>
          <span>{prettyDate(lastWaist.date).replace(/, \d{4}$/, '')}</span>
        </div>
      ) : null}
      <div className="lp-spark" aria-label="Recent weigh-ins">
        {recent.length > 1 ? (
          recent.map((w, i) => {
            const kg = kgs[i];
            const y = hi === lo ? 50 : 88 - ((kg - lo) / (hi - lo)) * 76;
            return (
              <button
                key={w.id}
                type="button"
                className="lp-dot"
                style={{ left: `${(i / (recent.length - 1)) * 100}%`, top: `${y}%` }}
                title={`${prettyDate(w.date)}: ${fmt(fromKg(kg, unit))} ${unit}`}
                aria-label={`Edit ${prettyDate(w.date)}, ${fmt(fromKg(kg, unit))} ${unit}`}
                onClick={() => setOpen(w)}
              />
            );
          })
        ) : (
          <span className="lp-spark-empty">Your trend shows here after two weigh-ins</span>
        )}
      </div>
      <button type="button" className="lp-strip-add" onClick={() => setOpen('new')}>
        <Icon name="plus" size={14} />
        Log weigh-in
      </button>
      {open ? (
        <Dialog label="Weigh-in" onClose={() => setOpen(null)} className="lp-pop is-body" backClassName="lp-back">
          <div className="lp-glow" aria-hidden="true">
            <i />
            <i />
          </div>
          <header className="lp-head">
            <span className="lp-done">{open === 'new' ? 'New weigh-in' : 'Edit weigh-in'}</span>
            <button type="button" className="lp-x" aria-label="Close without saving" onClick={() => setOpen(null)}>
              <Icon name="close" size={14} />
            </button>
          </header>
          <WeighForm
            focus="weight"
            editing={open === 'new' ? undefined : open}
            onClose={(s) => {
              setOpen(null);
              flash(s);
            }}
          />
        </Dialog>
      ) : null}
      {toast ? (
        <div className="lp-toast" role="status">
          <Icon name="check" size={14} />
          {toast}
        </div>
      ) : null}
    </section>
  );
}
