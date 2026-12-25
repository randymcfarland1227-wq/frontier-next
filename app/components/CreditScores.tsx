'use client';

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Dialog } from '../sticker/Dialog';
import { Icon } from '../sticker/Icon';
import { useMoneyMeta } from '../../lib/moneyMeta';
import {
  BUREAUS,
  SCORE_MAX,
  SCORE_MIN,
  lastFrom,
  loggedScores,
  removeScore,
  saveScoreCheck,
  validScore,
  type Bureau,
  type ScorePoint,
} from '../../lib/creditScores';
import './completion-log.css';
import './credit-scores.css';

/**
 * Money › Credit: Randy's own score tracker (Dec 25). One line per bureau on one graph, from the reports
 * already on file plus every monthly check he logs. The log form is also what checking off "Monthly
 * credit report check" opens (lib/completionLogs.ts → CompletionLog).
 */

const SHORT: Record<Bureau, string> = { Experian: 'EX', Equifax: 'EQ', TransUnion: 'TU' };
const CLS: Record<Bureau, string> = { Experian: 'is-ex', Equifax: 'is-eq', TransUnion: 'is-tu' };

/** The common FICO ranges, in plain words, drawn as faint bands behind the lines. */
const BANDS: Array<{ from: number; to: number; label: string }> = [
  { from: 300, to: 580, label: 'Poor' },
  { from: 580, to: 670, label: 'Fair' },
  { from: 670, to: 740, label: 'Good' },
  { from: 740, to: 800, label: 'Very good' },
  { from: 800, to: 850, label: 'Excellent' },
];
/** His goal (Dec 2026): the mid-650s first, ideally 700. */
const GOALS = [
  { at: 650, label: 'First goal 650' },
  { at: 700, label: 'Goal 700' },
];

const todayIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const dayMs = (iso: string) => new Date(`${iso}T12:00:00`).getTime();
const pretty = (iso: string, year = true) =>
  new Date(`${iso}T12:00:00`).toLocaleDateString([], { month: 'short', day: 'numeric', ...(year ? { year: 'numeric' } : {}) });
const signed = (n: number) => `${n > 0 ? '▲' : n < 0 ? '▼' : '±'}${Math.abs(n)}`;

/* ───────────────────────────── The log form ───────────────────────────── */

/**
 * Date, one box per bureau, where he read them and a note. A blank box saves nothing for that bureau;
 * a day already logged opens with its numbers so a second save updates it.
 */
export function CreditScoreForm({ onClose, startDate }: { onClose: (saved?: string) => void; startDate?: string }) {
  const { meta } = useMoneyMeta();
  const mine = useMemo(() => loggedScores(meta), [meta]);
  const [date, setDate] = useState(startDate || todayIso());
  const thatDay = mine.filter(m => m.date === date);
  const fill = () => Object.fromEntries(BUREAUS.map(b => [b, String(thatDay.find(m => m.bureau === b)?.score ?? '')])) as Record<Bureau, string>;
  const [vals, setVals] = useState<Record<Bureau, string>>(fill);
  const [from, setFrom] = useState(() => thatDay.find(m => m.from)?.from || lastFrom(meta));
  const [note, setNote] = useState(() => thatDay.find(m => m.note)?.note || '');
  const [loadedFor, setLoadedFor] = useState(date);
  if (loadedFor !== date) {
    setLoadedFor(date);
    setVals(fill());
    if (thatDay.length) {
      setFrom(thatDay.find(m => m.from)?.from || from);
      setNote(thatDay.find(m => m.note)?.note || '');
    }
  }
  const num = (s: string) => (s.trim() ? Number(s) : undefined);
  const bad = BUREAUS.filter(b => vals[b].trim() && !validScore(Number(vals[b])));
  const ready = BUREAUS.some(b => vals[b].trim() && validScore(Number(vals[b]))) && !bad.length;
  const before = (b: Bureau) => mine.filter(m => m.bureau === b && m.date < date)[0];

  const save = () => {
    const scores: Partial<Record<Bureau, number>> = {};
    for (const b of BUREAUS) if (vals[b].trim()) scores[b] = num(vals[b]);
    const n = saveScoreCheck(meta, { date, scores, from, note });
    onClose(n ? `${n} score${n === 1 ? '' : 's'} saved for ${pretty(date)}` : undefined);
  };

  return (
    <>
      <div className="lp-meta">
        <span className="lp-kind">
          <Icon name="target" size={13} />
          Money · Credit scores
        </span>
        <label className="lp-date">
          <Icon name="calendar" size={13} />
          <input type="date" value={date} max={todayIso()} onChange={e => e.target.value && setDate(e.target.value)} />
        </label>
      </div>
      <div className="cs-boxes">
        {BUREAUS.map((b, i) => {
          const v = num(vals[b]);
          const prev = before(b);
          const off = vals[b].trim() !== '' && !validScore(v!);
          return (
            <label key={b} className={`cs-box ${CLS[b]}${off ? ' is-off' : ''}`}>
              <span className="cs-box-name">{b}</span>
              <input
                inputMode="numeric"
                value={vals[b]}
                placeholder="—"
                maxLength={3}
                data-autofocus={i === 0 ? '' : undefined}
                aria-label={`${b} score`}
                onChange={e => setVals({ ...vals, [b]: e.target.value.replace(/\D/g, '').slice(0, 3) })}
              />
              <small>
                {off
                  ? `Scores run ${SCORE_MIN} to ${SCORE_MAX}`
                  : prev
                    ? v !== undefined && validScore(v)
                      ? `${signed(v - prev.score)} since ${pretty(prev.date, false)}`
                      : `Last: ${prev.score} on ${pretty(prev.date, false)}`
                    : 'Leave blank to skip'}
              </small>
            </label>
          );
        })}
      </div>
      <input className="lp-line" value={from} placeholder="Where you got them (optional): Credit Karma, Experian app…" onChange={e => setFrom(e.target.value)} />
      <p className="lp-hint">
        Apps use different scoring formulas (FICO or VantageScore), so the same number can differ by app. Reading them from the same place each month keeps the lines fair.
      </p>
      <input className="lp-line" value={note} placeholder="What changed (optional): paid down Indigo, a collection came off…" onChange={e => setNote(e.target.value)} />
      <footer className="lp-foot">
        {thatDay.length ? (
          <button
            type="button"
            className="lp-ghost is-danger"
            onClick={() => {
              thatDay.forEach(m => m.key && removeScore(m.key));
              onClose(`Scores for ${pretty(date)} removed`);
            }}
          >
            Remove this day
          </button>
        ) : null}
        <button type="button" className="lp-ghost" onClick={() => onClose()}>
          Not now
        </button>
        <button type="button" className="lp-save" disabled={!ready} onClick={save}>
          {thatDay.length ? 'Save changes' : 'Save'}
        </button>
      </footer>
      <p className="lp-fine">Nothing is saved unless you type a score.</p>
    </>
  );
}

/** The form in its own glass pop-out (from the graph's Log button or a dot). */
function ScorePop({ startDate, onClose }: { startDate?: string; onClose: (saved?: string) => void }) {
  return (
    <Dialog label="Log credit scores" onClose={() => onClose()} className="lp-pop is-credit" backClassName="lp-back">
      <div className="lp-glow" aria-hidden="true">
        <i />
        <i />
      </div>
      <header className="lp-head">
        <span className="lp-done">{startDate ? 'Edit scores' : 'New check'}</span>
        <button type="button" className="lp-x" aria-label="Close without saving" onClick={() => onClose()}>
          <Icon name="close" size={14} />
        </button>
      </header>
      <CreditScoreForm startDate={startDate} onClose={onClose} />
    </Dialog>
  );
}

/* ───────────────────────────── The graph ───────────────────────────── */

type Range = '6m' | '1y' | 'all';
const RANGES: Array<{ id: Range; label: string; months?: number }> = [
  { id: '6m', label: '6 months', months: 6 },
  { id: '1y', label: '1 year', months: 12 },
  { id: 'all', label: 'All' },
];

export function CreditScoreChart({ points }: { points: ScorePoint[] }) {
  const [range, setRange] = useState<Range>('1y');
  const [hidden, setHidden] = useState<Set<Bureau>>(() => new Set());
  const [pop, setPop] = useState<{ date?: string } | null>(null);
  const [tip, setTip] = useState<ScorePoint | null>(null);
  const [toast, setToast] = useState('');
  const wrap = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(800);
  useLayoutEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setW(Math.max(280, el.clientWidth)));
    ro.observe(el);
    setW(Math.max(280, el.clientWidth));
    return () => ro.disconnect();
  }, []);
  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(''), 2600);
    return () => window.clearTimeout(t);
  }, [toast]);

  const today = todayIso();
  const months = RANGES.find(r => r.id === range)?.months;
  const startIso = useMemo(() => {
    if (!months) return points[0]?.date || today;
    const d = new Date(`${today}T12:00:00`);
    d.setMonth(d.getMonth() - months);
    return d.toISOString().slice(0, 10);
  }, [months, points, today]);
  const inRange = points.filter(p => p.date >= startIso);
  const shown = inRange.filter(p => !hidden.has(p.bureau));

  const H = 260;
  const pad = { l: 40, r: 92, t: 16, b: 28 };
  const plotW = Math.max(40, w - pad.l - pad.r);
  const plotH = H - pad.t - pad.b;
  const x0 = dayMs(startIso);
  const x1 = Math.max(dayMs(today), x0 + 86_400_000 * 20);
  const vals = shown.map(p => p.score);
  const lo = Math.max(SCORE_MIN, Math.floor(((vals.length ? Math.min(...vals) : 560) - 25) / 10) * 10);
  const hi = Math.min(SCORE_MAX, Math.ceil((Math.max(710, ...vals) + 15) / 10) * 10);
  const X = (iso: string) => pad.l + ((dayMs(iso) - x0) / (x1 - x0)) * plotW;
  const Y = (s: number) => pad.t + (1 - (s - lo) / (hi - lo)) * plotH;

  // Month marks along the bottom; the year shows on January and on the first mark.
  const ticks: Array<{ x: number; label: string }> = [];
  {
    const d = new Date(x0);
    d.setDate(1);
    d.setMonth(d.getMonth() + 1);
    const span = (x1 - x0) / 86_400_000;
    const step = span > 500 ? 3 : span > 200 ? 2 : 1;
    let first = true;
    while (d.getTime() <= x1) {
      const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`;
      const m = d.toLocaleDateString([], { month: 'short' });
      ticks.push({ x: X(iso), label: first || d.getMonth() === 0 ? `${m} ’${String(d.getFullYear()).slice(2)}` : m });
      first = false;
      d.setMonth(d.getMonth() + step);
    }
  }

  const lines = BUREAUS.filter(b => !hidden.has(b)).map(b => {
    const ps = inRange.filter(p => p.bureau === b);
    const d = ps.map((p, i) => `${i ? 'L' : 'M'}${X(p.date).toFixed(1)},${Y(p.score).toFixed(1)}`).join(' ');
    return { b, ps, d };
  });

  // Legend: each bureau's latest and how far it moved across the range shown.
  const legend = BUREAUS.map(b => {
    const ps = inRange.filter(p => p.bureau === b);
    const all = points.filter(p => p.bureau === b);
    const now = all[all.length - 1];
    const first = ps[0];
    return { b, now, move: now && first && first !== now ? now.score - first.score : undefined, since: first?.date };
  });
  const lastCheck = points.filter(p => p.mine).map(p => p.date).sort().pop();
  const tipPrev = tip ? points.filter(p => p.bureau === tip.bureau && p.date < tip.date).pop() : undefined;

  return (
    <section className="cs-card" aria-label="Credit scores over time">
      <div className="cs-glow" aria-hidden="true">
        <i />
        <i />
      </div>
      <header className="cs-head">
        <div className="cs-titles">
          <h3>Credit scores over time</h3>
          <p>
            {lastCheck ? `Last check you logged: ${pretty(lastCheck)}.` : 'Reports on file are drawn in; your monthly checks add to them.'} Tap a bureau to hide or show its line.
          </p>
        </div>
        <div className="cs-ranges" role="group" aria-label="How far back">
          {RANGES.map(r => (
            <button key={r.id} type="button" className={r.id === range ? 'is-on' : ''} aria-pressed={r.id === range} onClick={() => setRange(r.id)}>
              {r.label}
            </button>
          ))}
        </div>
        <button type="button" className="cs-add" onClick={() => setPop({})}>
          <Icon name="plus" size={14} />
          Log scores
        </button>
      </header>

      <div className="cs-legend">
        {legend.map(({ b, now, move, since }) => (
          <button
            key={b}
            type="button"
            className={`cs-key ${CLS[b]}${hidden.has(b) ? ' is-hidden' : ''}`}
            aria-pressed={!hidden.has(b)}
            onClick={() => {
              const next = new Set(hidden);
              if (next.has(b)) next.delete(b);
              else next.add(b);
              setHidden(next);
            }}
          >
            <i aria-hidden="true" />
            <span className="cs-key-name">{b}</span>
            <b>{now ? now.score : '—'}</b>
            {move !== undefined && since ? (
              <small className={move > 0 ? 'is-up' : move < 0 ? 'is-down' : ''}>
                {signed(move)} since {pretty(since, false)}
              </small>
            ) : (
              <small>{now ? pretty(now.date) : 'No score yet'}</small>
            )}
          </button>
        ))}
      </div>

      <div className="cs-plot" ref={wrap} onMouseLeave={() => setTip(null)}>
        {points.length ? (
          <svg width={w} height={H} role="img" aria-label="Line graph of each bureau's credit score by date" key={`${range}|${[...hidden].join()}`}>
            <defs>
              <clipPath id="cs-clip">
                <rect x={pad.l} y={pad.t} width={plotW + 1} height={plotH} />
              </clipPath>
            </defs>
            <g clipPath="url(#cs-clip)">
              {BANDS.filter(r => r.to > lo && r.from < hi).map((r, i) => (
                <rect key={r.label} className={`cs-band b${i}`} x={pad.l} width={plotW} y={Y(Math.min(r.to, hi))} height={Y(Math.max(r.from, lo)) - Y(Math.min(r.to, hi))} />
              ))}
            </g>
            {BANDS.filter(r => r.to > lo && r.from < hi).map(r => {
              const mid = (Math.max(r.from, lo) + Math.min(r.to, hi)) / 2;
              return Y(Math.max(r.from, lo)) - Y(Math.min(r.to, hi)) > 16 ? (
                <text key={r.label} className="cs-band-label" x={w - 8} y={Y(mid) + 4} textAnchor="end">
                  {r.label}
                </text>
              ) : null;
            })}
            {GOALS.filter(g => g.at > lo && g.at < hi).map(g => (
              <g key={g.at} className="cs-goal">
                <line x1={pad.l} x2={pad.l + plotW} y1={Y(g.at)} y2={Y(g.at)} />
                <text x={pad.l + 6} y={Y(g.at) - 5}>
                  {g.label}
                </text>
              </g>
            ))}
            {Array.from({ length: Math.floor((hi - lo) / 50) + 1 }, (_, i) => Math.ceil(lo / 50) * 50 + i * 50)
              .filter(v => v >= lo && v <= hi)
              .map(v => (
                <text key={v} className="cs-axis" x={pad.l - 8} y={Y(v) + 4} textAnchor="end">
                  {v}
                </text>
              ))}
            {ticks.map(t => (
              <g key={t.x}>
                <line className="cs-tick" x1={t.x} x2={t.x} y1={pad.t} y2={pad.t + plotH} />
                <text className="cs-axis" x={t.x} y={H - 8} textAnchor="middle">
                  {t.label}
                </text>
              </g>
            ))}
            {lines.map(({ b, d, ps }) =>
              ps.length > 1 ? <path key={b} className={`cs-line ${CLS[b]}`} d={d} pathLength={1} /> : null,
            )}
            {lines.flatMap(({ b, ps }) =>
              ps.map((p, i) => (
                <g
                  key={`${b}${p.date}`}
                  className={`cs-dot ${CLS[b]}${p.mine ? ' is-mine' : ''}${tip === p ? ' is-on' : ''}`}
                  style={{ animationDelay: `${0.25 + (i / Math.max(1, ps.length)) * 0.6}s` }}
                  tabIndex={0}
                  role="button"
                  aria-label={`${b} ${p.score} on ${pretty(p.date)}${p.mine ? ', tap to edit' : ', from a report'}`}
                  onMouseEnter={() => setTip(p)}
                  onFocus={() => setTip(p)}
                  onBlur={() => setTip(null)}
                  onClick={() => (p.mine ? setPop({ date: p.date }) : setTip(p))}
                  onKeyDown={e => e.key === 'Enter' && p.mine && setPop({ date: p.date })}
                >
                  <circle className="cs-dot-hit" cx={X(p.date)} cy={Y(p.score)} r={12} />
                  <circle cx={X(p.date)} cy={Y(p.score)} r={p.mine ? 5 : 4} />
                </g>
              )),
            )}
          </svg>
        ) : (
          <div className="cs-empty">
            <b>No scores yet</b>
            <span>Log your first check and each bureau gets its own line here.</span>
          </div>
        )}
        {tip ? (
          <div
            className={`cs-tip ${CLS[tip.bureau]}`}
            style={{ left: Math.min(Math.max(X(tip.date), 90), w - 110), top: Y(tip.score) }}
            role="status"
          >
            <span className="cs-tip-name">
              {SHORT[tip.bureau]} · {pretty(tip.date)}
            </span>
            <b>{tip.score}</b>
            {tipPrev ? <small className={tip.score >= tipPrev.score ? 'is-up' : 'is-down'}>{signed(tip.score - tipPrev.score)} from {tipPrev.score}</small> : null}
            <small>{tip.mine ? (tip.from ? `From ${tip.from}` : 'Logged by you') : 'From a credit report on file'}</small>
            {tip.note ? <small className="cs-tip-note">{tip.note}</small> : null}
            {tip.mine ? <small className="cs-tip-edit">Click to edit</small> : null}
          </div>
        ) : null}
      </div>
      <p className="cs-foot">
        Big dots are checks you logged, small ones come from reports on file. Bands are the usual FICO ranges: Fair is 580 to 669, Good is 670 to 739.
      </p>

      {pop ? (
        <ScorePop
          startDate={pop.date}
          onClose={s => {
            setPop(null);
            if (s) setToast(s);
          }}
        />
      ) : null}
      {toast
        ? createPortal(
            <div className="lp-toast" role="status">
              <Icon name="check" size={14} />
              {toast}
            </div>,
            document.querySelector('.sk-app') || document.body,
          )
        : null}
    </section>
  );
}
