'use client';

/**
 * Money › Ledger › Forecaster (Randy 2026-11-30): a range of weeks, each a T chart — income on the left,
 * that week's payments on the right, auto-summed to what's left. Items can be taken off a week into the
 * Pool (a fold-away sidebar that also holds overdue items) and put back into any week. Each week can add a
 * "solve" chart to work through a shortfall; typing @Dave (any cash provider) plans an advance, which only
 * becomes real — a logged advance with its repay in the bill list — after "Confirm advance taken".
 * A paid line turns green and can't be moved: its amount comes off the cash side (Income − Paid) and out of
 * the debits total, so what's left stays right and only the unpaid items move around.
 */

import { useMemo, useRef, useState, type DragEvent, type ReactNode } from 'react';
import { Dialog } from '../sticker/Dialog';
import { addDays, dayKey, fromDayKey, type BillDue } from '../../lib/schedule';
import { buildForecast, dueAmount, placeDue, setForecastCfg, setSolve, setWeekBase, solveRows, solveTotals, useForecast, type ForecastWeek, type PlannedAdvance, type PoolItem, type SolveRow } from '../../lib/forecaster';
import { cashProviderName, cashProviders, logCashAdvance, CASH_PROVIDERS } from '../../lib/cashAdvances';
import { useFindings } from '../../lib/finFindings';
import { openBillPop, requestOpenDebt, requestUnpayBill } from '../../lib/finLinks';
import { useFinLinker } from './FocusCards';
import type { MentionOpt } from './Worksheet';
import './forecaster.css';

const usd = (n: number) => `${n < 0 ? '-' : ''}$${Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 })}`;
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const short = (k: string) => { const d = fromDayKey(k); return `${MON[d.getMonth()]} ${d.getDate()}`; };
const dayShort = (k: string) => { const d = fromDayKey(k); return `${DAY[d.getDay()].toUpperCase()} ${d.getDate()}`; };
const num = (v: string) => { const n = Number(v.replace(/[$,\s]/g, '')); return v.trim() && Number.isFinite(n) ? Math.round(n * 100) / 100 : undefined; };
const LINK_RE = /@\[([^\]\n]{1,120})\]\(([^)\s]{1,240})\)/g;
const uid = () => (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `r${Date.now()}${Math.random()}`);
const DRAG = 'text/x-lifehub-due';

function openMention(key: string) {
  if (key.startsWith('money:bill:')) return openBillPop(key.slice(11));
  if (key.startsWith('money:item:')) return requestOpenDebt(key.slice(11), 'owed');
  if (key.startsWith('money:')) return requestOpenDebt(undefined, 'owed');
}

export function Forecaster({ dues, paidAt, onPaid }: { dues: BillDue[]; paidAt: Record<string, string>; onPaid: (d: BillDue) => void }) {
  const store = useForecast();
  const f = useMemo(() => buildForecast(dues, store, paidAt), [dues, store, paidAt]);
  const [poolOpen, setPoolOpen] = useState(true);
  const findings = useFindings();
  const linker = useFinLinker(dues);
  const providers = useMemo(() => cashProviders(findings).filter(p => !p.removed).map(p => p.name), [findings]);
  const mentions = useMemo<MentionOpt[]>(() => [
    ...providers.map(name => ({ key: `cash:${name}`, label: name, sub: 'plan a cash advance', group: 'Cash advance' })),
    ...linker.options.map(o => ({ key: `money:${o.key}`, label: o.label, sub: o.sub, group: 'Money' })),
  ], [providers, linker.options]);
  const totals = useMemo(() => {
    const inc = f.weeks.reduce((t, w) => t + w.base, 0);
    const out = f.weeks.reduce((t, w) => t + w.out, 0);
    return { inc, out, left: Math.round((inc - out) * 100) / 100 };
  }, [f.weeks]);
  const [drag, setDrag] = useState<string | null>(null);
  const [pop, setPop] = useState<string | null>(null);
  const popDue = pop ? dues.find(d => d.key === pop) : undefined;
  const drop = (to: string | null) => (e: DragEvent) => {
    e.preventDefault();
    const key = e.dataTransfer.getData(DRAG) || drag;
    setDrag(null);
    if (key) placeDue(key, to);
  };
  const weekOpts = f.weeks.map(w => w.key);
  const cfg = f.cfg;

  return (
    <div className={`mfc-wrap${poolOpen ? '' : ' is-pool-shut'}`}>
      <div className="mfc-bar">
        <div className="mfc-range">
          <label>From<input type="date" value={cfg.from} onChange={e => e.target.value && setForecastCfg(store, { from: e.target.value, to: e.target.value > cfg.to ? dayKey(addDays(fromDayKey(e.target.value), 27)) : cfg.to })} /></label>
          <label>To<input type="date" value={cfg.to} min={cfg.from} onChange={e => e.target.value && setForecastCfg(store, { to: e.target.value })} /></label>
          <label>Weekly in<MoneyInput value={cfg.base} onSave={n => setForecastCfg(store, { base: n ?? 400 })} /></label>
          <label>Week starts<select value={cfg.weekStart} onChange={e => setForecastCfg(store, { weekStart: Number(e.target.value) })}>{DAY.map((d, i) => <option key={d} value={i}>{d}</option>)}</select></label>
          <label className="mfc-check"><input type="checkbox" checked={cfg.carry} onChange={e => setForecastCfg(store, { carry: e.target.checked })} />Carry leftover</label>
        </div>
        <div className="mfc-sum" aria-label="Range totals">
          <span className="is-in"><b>{usd(totals.inc)}</b>coming in</span>
          <span className="is-out"><b>{usd(totals.out)}</b>going out</span>
          <span className={totals.left < 0 ? 'is-neg' : 'is-pos'}><b>{usd(totals.left)}</b>{totals.left < 0 ? 'short' : 'left'}</span>
          <button type="button" className="is-pool" onClick={() => setPoolOpen(!poolOpen)} aria-expanded={poolOpen}><b>{usd(f.poolTotal)}</b>pool · {f.pool.length}</button>
        </div>
      </div>

      <div className="mfc-body">
        <div className="mfc-weeks">
          {f.weeks.map(w => (
            <WeekCard key={w.key} w={w} thisWeek={f.thisWeek} store={store} paidAt={paidAt} mentions={mentions} onOpen={setPop}
              weekOpts={weekOpts} dragging={!!drag} onDrag={setDrag} onDrop={drop(w.key)} />
          ))}
          {!f.weeks.length ? <p className="mfc-empty">Pick a range to forecast.</p> : null}
        </div>
        <aside className={`mfc-pool${drag ? ' is-target' : ''}`} onDragOver={e => e.preventDefault()} onDrop={drop('pool')} aria-label="Pool">
          <button type="button" className="mfc-pool-head" onClick={() => setPoolOpen(!poolOpen)} aria-expanded={poolOpen}>
            <span>Pool</span><b>{usd(f.poolTotal)}</b><i aria-hidden>{poolOpen ? '›' : '‹'}</i>
          </button>
          {poolOpen ? (
            <div className="mfc-pool-list">
              {f.pool.length ? f.pool.map(p => <PoolRow key={p.d.key} p={p} weekOpts={weekOpts} onDrag={setDrag} onPaid={onPaid} onOpen={setPop} />) : <p className="mfc-empty">Nothing waiting. Overdue items and items you take off a week land here.</p>}
            </div>
          ) : null}
        </aside>
      </div>
      {popDue ? <LinePop d={popDue} paid={Boolean(paidAt[popDue.key])} paidOn={paidAt[popDue.key]} weekOpts={weekOpts} onPaid={onPaid} onClose={() => setPop(null)} /> : null}
    </div>
  );
}

/** A line's pop-out: mark it paid (it turns green and comes off the cash), move it, or open its full panel. */
function LinePop({ d, paid, paidOn, weekOpts, onPaid, onClose }: { d: BillDue; paid: boolean; paidOn?: string; weekOpts: string[]; onPaid: (d: BillDue) => void; onClose: () => void }) {
  const move = (to: string | null) => { placeDue(d.key, to); onClose(); };
  return (
    <Dialog label={d.bill.name} onClose={onClose} className="mb-ca-dialog mfc-popdlg">
      <header className="mb-ca-head">
        <div><h2>{d.bill.name}</h2><p>{usd(dueAmount(d))} · due {dayShort(d.due)} {short(d.due)}{paid ? ` · paid ${paidOn ? short(paidOn.slice(0, 10)) : ''}` : ''}</p></div>
      </header>
      <div className="mfc-popacts">
        {paid ? (
          <button type="button" className="sk-btn is-small" onClick={() => { requestUnpayBill(d.key); onClose(); }}>Undo paid</button>
        ) : (
          <button type="button" className="sk-btn is-small is-primary mfc-paynow" onClick={() => { onPaid(d); onClose(); }}>Mark paid</button>
        )}
        {!paid ? <button type="button" className="sk-btn is-small" onClick={() => move('pool')}>Take off → Pool</button> : null}
        {!paid ? (
          <select className="mfc-popmove" aria-label="Move to a week" value="" onChange={e => e.target.value && move(e.target.value === '__home' ? null : e.target.value)}>
            <option value="">Move to week…</option>
            {weekOpts.map(k => <option key={k} value={k}>Week of {short(k)}</option>)}
            <option value="__home">Its own week</option>
          </select>
        ) : null}
        <button type="button" className="sk-link" onClick={() => { onClose(); openBillPop(d.key); }}>Full details ↗</button>
      </div>
    </Dialog>
  );
}

function MoneyInput({ value, onSave, placeholder, label }: { value?: number; onSave: (n: number | undefined) => void; placeholder?: string; label?: string }) {
  const [v, setV] = useState<string | null>(null);
  return (
    <input className="mfc-num" inputMode="decimal" aria-label={label} value={v ?? (value == null ? '' : String(value))} placeholder={placeholder}
      onFocus={e => { setV(value == null ? '' : String(value)); e.currentTarget.select(); }}
      onChange={e => setV(e.target.value)}
      onBlur={() => { if (v !== null && num(v) !== value) onSave(num(v)); setV(null); }}
      onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') { setV(null); e.currentTarget.blur(); } }} />
  );
}

function DueName({ d, onOpen }: { d: BillDue; onOpen: (key: string) => void }) {
  return <button type="button" className="mfc-name" title={`${d.bill.name} — open`} onClick={() => onOpen(d.key)}>{d.bill.name}</button>;
}

function WeekCard({ w, thisWeek, store, paidAt, mentions, onOpen, weekOpts, dragging, onDrag, onDrop }: {
  w: ForecastWeek; thisWeek: string; store: ReturnType<typeof useForecast>; paidAt: Record<string, string>;
  mentions: MentionOpt[]; onOpen: (key: string) => void; weekOpts: string[]; dragging: boolean; onDrag: (k: string | null) => void; onDrop: (e: DragEvent) => void;
}) {
  const rows = solveRows(store, w.key);
  const tone = w.left < 0 ? 'is-neg' : 'is-pos';
  return (
    <section className={`mfc-week${w.key === thisWeek ? ' is-now' : ''}${w.key < thisWeek ? ' is-past' : ''}${dragging ? ' is-target' : ''}`} onDragOver={e => e.preventDefault()} onDrop={onDrop} aria-label={`Week of ${short(w.key)}`}>
      <header className="mfc-whead">
        <h3>{short(w.key)} – {short(w.end)}{w.key === thisWeek ? <em>this week</em> : null}</h3>
        <span className={`mfc-left ${tone}`}>{usd(w.left)}<small>{w.left < 0 ? 'short' : 'left'}</small></span>
      </header>
      <div className="mfc-t">
        <div className="mfc-col is-cr">
          <div className="mfc-colhead">Credits</div>
          <div className="mfc-line">
            <span>Income</span>
            <MoneyInput value={w.base} label="Income this week" onSave={n => setWeekBase(w.key, n ?? null)} />
          </div>
          {w.baseSet ? <button type="button" className="mfc-reset" onClick={() => setWeekBase(w.key, null)}>use weekly base</button> : null}
          {w.carryIn ? <div className="mfc-line is-carry"><span>From last week</span><b>{usd(w.carryIn)}</b></div> : null}
          {w.paidOut ? <div className="mfc-line is-paidout" title="Paid items come out of your cash"><span>Paid</span><b>{usd(-w.paidOut)}</b></div> : null}
        </div>
        <div className="mfc-col is-db">
          <div className="mfc-colhead">Debits</div>
          {w.items.map(i => (
            <div key={i.d.key} className={`mfc-line is-due${i.paid ? ' is-paid' : ''}`} draggable={!i.paid} onDragStart={e => { e.dataTransfer.setData(DRAG, i.d.key); onDrag(i.d.key); }} onDragEnd={() => onDrag(null)}>
              <small className="mfc-day" title={i.d.orig ? `Moved from ${short(i.d.orig)}` : undefined}>{i.moved ? `${dayShort(i.d.due).split(' ')[0]} ${short(i.d.due)}` : dayShort(i.d.due)}</small>
              <DueName d={i.d} onOpen={onOpen} />
              <b>{usd(-dueAmount(i.d))}</b>
              <span className="mfc-acts">
                {i.paid ? <span className="mfc-paid" title={`Paid ${paidAt[i.d.key]?.slice(0, 10) || ''}`}>✓</span> : (
                  <>
                    <select className="mfc-move" aria-label={`Move ${i.d.bill.name}`} value="" onChange={e => e.target.value && placeDue(i.d.key, e.target.value === '__home' ? null : e.target.value)}>
                      <option value="">⇄</option>
                      <option value="pool">Take off → Pool</option>
                      {weekOpts.filter(k => k !== w.key).map(k => <option key={k} value={k}>Week of {short(k)}</option>)}
                      {i.moved ? <option value="__home">Back to its own week</option> : null}
                    </select>
                    <button type="button" className="mfc-x" title="Take off this week (to the Pool)" aria-label={`Take ${i.d.bill.name} off this week`} onClick={() => placeDue(i.d.key, 'pool')}>×</button>
                  </>
                )}
              </span>
            </div>
          ))}
          {w.planned.map((p, n) => (
            <div key={`pl${n}`} className="mfc-line is-planned" title="Planned advance repay — not in the bill list until you confirm the advance">
              <small className="mfc-day">plan</small><span className="mfc-name">{p.label}</span><b>{usd(-p.amount)}</b><span className="mfc-acts" />
            </div>
          ))}
          {!w.items.length && !w.planned.length ? <p className="mfc-empty">Nothing due.</p> : null}
        </div>
      </div>
      <footer className="mfc-foot">
        <span className="is-cr" title={w.paidOut ? 'Cash now: income minus what you paid' : undefined}>{usd(w.cash)}</span>
        <span className="is-db" title="Still to pay">{usd(-w.out)}</span>
        <span className={`mfc-net ${tone}`}>{usd(w.left)}</span>
      </footer>
      {rows ? <SolveChart week={w} rows={rows} mentions={mentions} /> : (
        <button type="button" className="mfc-addsolve" onClick={() => setSolve(w.key, [{ id: uid(), text: '' }])}>+ Solve chart</button>
      )}
    </section>
  );
}

function PoolRow({ p, weekOpts, onDrag, onPaid, onOpen }: { p: PoolItem; weekOpts: string[]; onDrag: (k: string | null) => void; onPaid: (d: BillDue) => void; onOpen: (key: string) => void }) {
  return (
    <div className={`mfc-prow is-${p.why}`} draggable onDragStart={e => { e.dataTransfer.setData(DRAG, p.d.key); onDrag(p.d.key); }} onDragEnd={() => onDrag(null)}>
      <div className="mfc-pmain">
        <DueName d={p.d} onOpen={onOpen} />
        <b>{usd(dueAmount(p.d))}</b>
      </div>
      <div className="mfc-pmeta">
        <small>{p.why === 'overdue' ? `Overdue · ${short(p.d.due)}` : `Taken off · was ${short(p.d.due)}`}</small>
        <select aria-label={`Put ${p.d.bill.name} into a week`} value="" onChange={e => e.target.value && placeDue(p.d.key, e.target.value === '__home' ? null : e.target.value)}>
          <option value="">+ Week…</option>
          {weekOpts.map(k => <option key={k} value={k}>Week of {short(k)}</option>)}
          {p.why === 'off' ? <option value="__home">Its own week</option> : null}
        </select>
        <button type="button" className="mfc-paidbtn" onClick={() => onPaid(p.d)}>Paid</button>
      </div>
    </div>
  );
}

// ---- Solve chart ---------------------------------------------------------------------------------------

function SolveChart({ week, rows, mentions }: { week: ForecastWeek; rows: SolveRow[]; mentions: MentionOpt[] }) {
  const run = solveTotals(rows, week.left);
  const end = run.length ? run[run.length - 1] : week.left;
  const [planFor, setPlanFor] = useState<{ id: string; provider: string } | null>(null);
  const save = (next: SolveRow[]) => setSolve(week.key, next);
  const patch = (id: string, p: Partial<SolveRow>) => save(rows.map(r => (r.id === id ? { ...r, ...p } : r)));
  return (
    <div className="mfc-solve">
      <div className="mfc-shead">
        <b>Solve</b>
        <span>In</span><span>Out</span><span>Running</span>
        <button type="button" className="mfc-x" title="Remove the solve chart" aria-label="Remove the solve chart" onClick={() => setSolve(week.key, null)}>×</button>
      </div>
      <div className="mfc-srow is-open"><span className="mfc-stext">Week leftover</span><span /><span /><b className={week.left < 0 ? 'is-neg' : ''}>{usd(week.left)}</b><span /></div>
      {rows.map((r, n) => (
        <SolveLine key={r.id} r={r} total={run[n]} mentions={mentions} onPatch={p => patch(r.id, p)} onRemove={() => save(rows.filter(x => x.id !== r.id))}
          onPlan={provider => setPlanFor({ id: r.id, provider })} />
      ))}
      <div className="mfc-sfoot">
        <button type="button" className="mfc-addline" onClick={() => save([...rows, { id: uid(), text: '' }])}>+ Line</button>
        <span className={`mfc-net ${end < 0 ? 'is-neg' : 'is-pos'}`}>{usd(end)}<small>after solve</small></span>
      </div>
      {planFor ? (
        <AdvancePlanner provider={planFor.provider} week={week} initial={rows.find(r => r.id === planFor.id)?.adv}
          onClose={() => setPlanFor(null)}
          onSave={adv => { patch(planFor.id, { adv, inAmt: adv.received }); setPlanFor(null); }} />
      ) : null}
    </div>
  );
}

function SolveLine({ r, total, mentions, onPatch, onRemove, onPlan }: { r: SolveRow; total: number; mentions: MentionOpt[]; onPatch: (p: Partial<SolveRow>) => void; onRemove: () => void; onPlan: (provider: string) => void }) {
  const [err, setErr] = useState('');
  const confirm = () => {
    if (!r.adv) return;
    try {
      const key = logCashAdvance({ provider: r.adv.provider, received: r.adv.received, repay: r.adv.repay, due: r.adv.due, takenOn: r.adv.takenOn });
      onPatch({ adv: { ...r.adv, confirmed: key } });
      setErr('');
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not log the advance.');
    }
  };
  return (
    <>
      <div className={`mfc-srow${r.adv ? (r.adv.confirmed ? ' is-taken' : ' is-plan') : ''}`}>
        <AtInput value={r.text} mentions={mentions} onChange={text => onPatch({ text })} onPick={o => { if (o.key.startsWith('cash:')) onPlan(o.label); }} />
        <MoneyInput value={r.inAmt} placeholder="+" label="Money in" onSave={n => onPatch({ inAmt: n })} />
        <MoneyInput value={r.outAmt} placeholder="−" label="Money out" onSave={n => onPatch({ outAmt: n })} />
        <b className={total < 0 ? 'is-neg' : ''}>{usd(total)}</b>
        <button type="button" className="mfc-x" aria-label="Remove line" title="Remove line" onClick={onRemove}>×</button>
      </div>
      {r.adv ? (
        <div className={`mfc-adv${r.adv.confirmed ? ' is-taken' : ''}`}>
          {r.adv.confirmed ? (
            <span>✓ {r.adv.provider} advance taken · repay {usd(r.adv.repay)} on {short(r.adv.due)} is in your bills</span>
          ) : (
            <>
              <span><i>Planned</i> {r.adv.provider} {usd(r.adv.received)} · repay {usd(r.adv.repay)} on {short(r.adv.due)} · not in your bills yet</span>
              <button type="button" className="sk-link" onClick={() => onPlan(r.adv!.provider)}>Edit</button>
              <button type="button" className="sk-btn is-small mfc-confirm" onClick={confirm}>Confirm advance taken</button>
            </>
          )}
          {err ? <em className="mfc-err">{err}</em> : null}
        </div>
      ) : null}
    </>
  );
}

/** One-line text input with the @ picker: picking inserts @[label](key); links show as chips when not editing. */
function AtInput({ value, mentions, onChange, onPick }: { value: string; mentions: MentionOpt[]; onChange: (v: string) => void; onPick: (o: MentionOpt) => void }) {
  const [edit, setEdit] = useState<string | null>(null);
  const [caret, setCaret] = useState(0);
  const [hi, setHi] = useState(0);
  const ref = useRef<HTMLInputElement>(null);
  const v = edit ?? value;
  const mq = edit === null ? null : (() => {
    const m = /(^|[\s(,=+])@([^@[\]\n]{0,40})$/.exec(edit.slice(0, caret));
    return m ? { start: caret - m[2].length - 1, text: m[2] } : null;
  })();
  const hits = useMemo(() => {
    if (!mq) return [];
    const n = mq.text.toLowerCase();
    const hit = mentions.filter(m => !n || `${m.label} ${m.sub || ''} ${m.group}`.toLowerCase().includes(n));
    return [...hit.filter(m => m.group === 'Cash advance'), ...hit.filter(m => m.group !== 'Cash advance')].slice(0, 10);
  }, [mq?.text, mentions]); // eslint-disable-line react-hooks/exhaustive-deps
  const pick = (o: MentionOpt) => {
    if (edit === null || !mq) return;
    const token = `@[${o.label.replace(/[[\]\n]/g, ' ').trim()}](${o.key}) `;
    const next = edit.slice(0, mq.start) + token + edit.slice(caret);
    setEdit(next);
    onChange(next);
    setCaret(mq.start + token.length);
    requestAnimationFrame(() => ref.current?.setSelectionRange(mq.start + token.length, mq.start + token.length));
    onPick(o);
  };
  // A typed "@Dave" with no pick still plans an advance when the input is left.
  const typedProvider = (t: string) => {
    if (t.includes('](cash:')) return null;
    const m = /(?:^|\s)@([A-Za-z]+)\b/.exec(t);
    return m && CASH_PROVIDERS.some(p => p.toLowerCase() === m[1].toLowerCase()) ? cashProviderName(m[1]) : null;
  };
  if (edit === null && value.includes('@[')) {
    return <div className="mfc-stext mfc-chips" tabIndex={0} onClick={() => { setEdit(value); setCaret(value.length); requestAnimationFrame(() => ref.current?.focus()); }} onFocus={() => { setEdit(value); setCaret(value.length); requestAnimationFrame(() => ref.current?.focus()); }}><Chips text={value} /></div>;
  }
  return (
    <div className="mfc-stext mfc-at">
      <input ref={ref} value={v} placeholder="Item — type @ to link" onFocus={() => { if (edit === null) { setEdit(value); setCaret(value.length); } }}
        onChange={e => { setEdit(e.target.value); setCaret(e.target.selectionStart ?? e.target.value.length); setHi(0); }}
        onSelect={e => setCaret(e.currentTarget.selectionStart ?? 0)}
        onKeyDown={e => {
          if (mq && hits.length) {
            if (e.key === 'ArrowDown') { e.preventDefault(); setHi((hi + 1) % hits.length); return; }
            if (e.key === 'ArrowUp') { e.preventDefault(); setHi((hi - 1 + hits.length) % hits.length); return; }
            if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); pick(hits[Math.min(hi, hits.length - 1)]); return; }
          }
          if (e.key === 'Enter') e.currentTarget.blur();
        }}
        onBlur={() => {
          if (edit !== null && edit !== value) onChange(edit);
          const p = edit !== null ? typedProvider(edit) : null;
          setEdit(null);
          if (p) {
            const t = edit!.replace(new RegExp(`@${p}\\b`, 'i'), `@[${p}](cash:${p})`);
            onChange(t);
            onPick({ key: `cash:${p}`, label: p, group: 'Cash advance' });
          }
        }} />
      {mq && hits.length ? (
        <ul className="mfc-pop" role="listbox">
          {hits.map((o, n) => (
            <li key={o.key} role="option" aria-selected={n === hi} className={n === hi ? 'is-hi' : ''} onMouseDown={e => { e.preventDefault(); pick(o); }}>
              <span>{o.label}</span><small>{o.sub || o.group}</small>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

function Chips({ text }: { text: string }) {
  const out: ReactNode[] = [];
  let last = 0;
  for (const m of text.matchAll(LINK_RE)) {
    if (m.index! > last) out.push(text.slice(last, m.index));
    const key = m[2];
    out.push(
      <a key={m.index} className={`sk-ws-mention${key.startsWith('cash:') ? ' is-cash' : ''}`} role="link" tabIndex={-1} title={key.startsWith('cash:') ? `${m[1]} cash advance` : `${m[1]} — click to open`}
        onMouseDown={e => { if (key.startsWith('cash:')) return; e.preventDefault(); e.stopPropagation(); openMention(key); }}>
        @{m[1]}
      </a>,
    );
    last = m.index! + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return <>{out}</>;
}

function AdvancePlanner({ provider, week, initial, onClose, onSave }: { provider: string; week: ForecastWeek; initial?: PlannedAdvance; onClose: () => void; onSave: (a: PlannedAdvance) => void }) {
  const [received, setReceived] = useState(initial ? String(initial.received) : '100');
  const [repay, setRepay] = useState(initial ? String(initial.repay) : '100');
  const [takenOn, setTakenOn] = useState(initial?.takenOn || week.key);
  const [due, setDue] = useState(initial?.due || dayKey(addDays(fromDayKey(week.key), 14)));
  const [err, setErr] = useState('');
  return (
    <Dialog label="Plan a cash advance" onClose={onClose} className="mb-ca-dialog">
      <header className="mb-ca-head">
        <div><h2>Plan a {provider} advance</h2><p>A plan only. It reaches your bills after you tap “Confirm advance taken” on the line.</p></div>
      </header>
      <form className="mb-ca-form" onSubmit={e => {
        e.preventDefault();
        const r = num(received), p = num(repay);
        if (!r || r <= 0 || !p || p <= 0 || !due || !takenOn || due < takenOn) return setErr('Positive amounts and a repay date on or after the day it’s taken.');
        onSave({ provider, received: r, repay: p, due, takenOn, confirmed: initial?.confirmed });
      }}>
        <label>Advance amount<input autoFocus inputMode="decimal" value={received} onChange={e => { if (repay === received) setRepay(e.target.value); setReceived(e.target.value); }} /></label>
        <label>Repay amount<input inputMode="decimal" value={repay} onChange={e => setRepay(e.target.value)} /></label>
        <label>Taken on<input type="date" value={takenOn} onChange={e => setTakenOn(e.target.value)} /></label>
        <label>Repay date<input type="date" value={due} min={takenOn} onChange={e => setDue(e.target.value)} /></label>
        {err ? <p className="mfc-err">{err}</p> : null}
        <div className="mb-ca-actions" style={{ gridColumn: '1 / -1' }}>
          <button type="button" className="sk-btn is-small" onClick={onClose}>Cancel</button>
          <button type="submit" className="sk-btn is-small is-primary">Save plan</button>
        </div>
      </form>
    </Dialog>
  );
}
