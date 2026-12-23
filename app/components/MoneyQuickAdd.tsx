'use client';

/**
 * Money quick add (Randy, Dec 23): one glass pop-out, opened from Home › Doing Now & Sites › Finances (and from a
 * "Needs you" finding's right-click), that files a money item where the Money page keeps it, with the same choices
 * Money offers (a cash advance picks an existing source or a new one, a subscription can be marked Deciding…).
 * After each add it goes back to the types, so several things can be added in a row.
 * Where each kind lands: lib/moneyQuickAdd.ts.
 */
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Dialog } from '../sticker/Dialog';
import { Icon, type IconName } from '../sticker/Icon';
import { FinanceTaskAdd } from './FinanceTaskAdd';
import { PayLaterAdd } from './MoneyAddRows';
import { addLifeSub } from '../../lib/lifeSubs';
import { billRuleKey, setBillEnd } from '../../lib/billEdits';
import { decisionOf, markDeciding } from '../../lib/subDeciding';
import { useMoneyMeta } from '../../lib/moneyMeta';
import { cashProviders, logCashAdvance } from '../../lib/cashAdvances';
import { addOwnItem, useFindings } from '../../lib/finFindings';
import { addIncoming, type Incoming } from '../../lib/incoming';
import { markInboxTasked } from '../../lib/routineInbox';
import { localDayKey } from '../../lib/dayKey';
import { fromDayKey, money } from '../../lib/schedule';
import type { BillDue } from '../../lib/schedule';
import type { MoneyModel } from '../../lib/money';
import type { Save } from '../../lib/sheetQueue';
import {
  NEED_LOW, NEED_OUT, QUICK_ADD_EVENT, amountIn, guessKind, openMoneyQuickAdd, restockAdd, restockByCategory, restockNeedEdit,
  splitBill, splitOf, splitPlan, wishAdd, type QuickKind, type QuickPrefill, type SplitPart,
} from '../../lib/moneyQuickAdd';
import './money-quick-add.css';

type Tile = { kind: QuickKind; label: string; sub: string; icon: IconName };
export const CHUNKS: Array<{ id: string; title: string; hue: number; tiles: Tile[] }> = [
  {
    id: 'owe', title: 'Owe & pay', hue: 265, tiles: [
      { kind: 'bill', label: 'Bill', sub: 'Every month, once, or a few months', icon: 'file' },
      { kind: 'split', label: 'Split a bill', sub: 'Payment plan on one you have', icon: 'steps' },
      { kind: 'sub', label: 'Subscription', sub: 'Can remind you to cancel', icon: 'repeat' },
      { kind: 'cash', label: 'Cash advance', sub: 'Pick a source or a new one', icon: 'wallet' },
      { kind: 'paylater', label: 'Pay later', sub: 'Klarna, Affirm, Afterpay, Zip', icon: 'clock' },
    ],
  },
  {
    id: 'shop', title: 'Shopping', hue: 150, tiles: [
      { kind: 'out', label: 'I’m out of…', sub: 'Restock list', icon: 'apple' },
      { kind: 'buy', label: 'To buy', sub: 'Buy soon', icon: 'tag' },
      { kind: 'want', label: 'Want', sub: 'Someday list', icon: 'star' },
      { kind: 'need', label: 'Need', sub: 'Kept on Life Hub', icon: 'pin' },
    ],
  },
  {
    id: 'other', title: 'Other', hue: 35, tiles: [
      { kind: 'income', label: 'Money coming in', sub: 'Pay, refund, payout', icon: 'sprout' },
      { kind: 'task', label: 'Finance task', sub: 'A to-do for Finances', icon: 'todo' },
    ],
  },
];
const TILE = Object.fromEntries(CHUNKS.flatMap(c => c.tiles.map(t => [t.kind, { ...t, hue: c.hue }]))) as Record<QuickKind, Tile & { hue: number }>;

type Added = (text: string, where: string) => void;
type Init = { title: string; note: string };
const shortDay = (k: string) => fromDayKey(k).toLocaleDateString([], { month: 'short', day: 'numeric' });
const badStart = (v: string) => /^[=+@]/.test(v.trim());
const ordinal = (n: number) => `${n}${n % 10 === 1 && n !== 11 ? 'st' : n % 10 === 2 && n !== 12 ? 'nd' : n % 10 === 3 && n !== 13 ? 'rd' : 'th'}`;

/** The bar in the Finances tab: one button that opens the pop-out. */
export function MoneyQuickBar() {
  return (
    <div className="mqa-bar">
      <button type="button" className="mqa-open" onClick={() => openMoneyQuickAdd()}>
        <span className="mqa-plus" aria-hidden="true"><Icon name="plus" size={15} /></span>
        <span className="mqa-open-text">
          <b>Quick add to Money</b>
          <small>Bill · split · subscription · cash advance · shopping · money in</small>
        </span>
      </button>
    </div>
  );
}

/** Mounted once on the page (life-hub.tsx); opens on `openMoneyQuickAdd()`. */
export function MoneyQuickAddHost({ model, dues, onSave }: { model: MoneyModel | null; dues: BillDue[]; onSave: Save }) {
  const [open, setOpen] = useState<{ n: number; prefill: QuickPrefill } | null>(null);
  useEffect(() => {
    const on = (e: Event) => setOpen(cur => ({ n: (cur?.n || 0) + 1, prefill: (e as CustomEvent<QuickPrefill>).detail || {} }));
    window.addEventListener(QUICK_ADD_EVENT, on);
    return () => window.removeEventListener(QUICK_ADD_EVENT, on);
  }, []);
  if (!open || typeof document === 'undefined') return null;
  return <QuickAddPop key={open.n} model={model} dues={dues} onSave={onSave} prefill={open.prefill} onClose={() => setOpen(null)} />;
}

function QuickAddPop({ model, dues, onSave, prefill, onClose }: { model: MoneyModel | null; dues: BillDue[]; onSave: Save; prefill: QuickPrefill; onClose: () => void }) {
  const [kind, setKind] = useState<QuickKind | null>(prefill.kind || null);
  // A finding's words fill the first form only; after it's added the pop-out starts clean.
  const [from, setFrom] = useState<QuickPrefill>(prefill);
  const [added, setAdded] = useState<Array<{ id: number; text: string; where: string }>>([]);
  const suggest = from.title ? guessKind(`${from.title} ${from.note || ''}`) : undefined;
  const init: Init = { title: from.title || '', note: from.note || '' };
  const back = () => setKind(null);
  const done: Added = (text, where) => {
    if (from.inboxId) markInboxTasked(from.inboxId, `Money › ${where}`);
    setAdded(a => [{ id: Date.now(), text, where }, ...a].slice(0, 3));
    setFrom({});
    setKind(null);
  };
  const tile = kind ? TILE[kind] : null;
  const form: ReactNode = !kind ? null
    : kind === 'bill' ? <BillForm init={init} onAdded={done} />
    : kind === 'split' ? <SplitForm init={init} start={from.due} dues={dues} onAdded={done} />
    : kind === 'sub' ? <SubForm init={init} dues={dues} onAdded={done} />
    : kind === 'cash' ? <CashForm init={init} onAdded={done} />
    : kind === 'paylater' ? <PayLaterAdd onSave={onSave} startOpen name={init.title} onDone={(ok, name) => (ok ? done(`Added ${name}`, 'Outgoing › Pay Later (the sheet’s Paylater tab)') : back())} />
    : kind === 'out' ? <OutForm init={init} model={model} onSave={onSave} onAdded={done} />
    : kind === 'buy' || kind === 'want' || kind === 'need' ? <WishForm key={kind} kind={kind} init={init} model={model} onSave={onSave} onAdded={done} />
    : kind === 'income' ? <IncomeForm init={init} onAdded={done} />
    : <FinanceTaskAdd startOpen initial={init} onAdded={t => done(`Added ${t}`, 'Finance tasks (also sent to the sheet’s Task List)')} onCancel={back} />;
  return (
    <Dialog label="Quick add to Money" onClose={onClose} className="mqa-pop" backClassName="mqa-back">
      <header className="mqa-head">
        {kind ? (
          <button type="button" className="mqa-back-btn" onClick={back}><Icon name="chevron" size={14} className="mqa-flip" /> All types</button>
        ) : (
          <span className="mqa-title"><Icon name="wallet" size={15} /> Quick add to Money</span>
        )}
        <span className="mqa-sum">{tile ? tile.label : 'Pick what it is. It goes where Money keeps it.'}</span>
        <button type="button" className="mqa-x" onClick={onClose} aria-label="Close quick add"><Icon name="close" size={14} /></button>
      </header>
      {from.title ? (
        <p className="mqa-from"><span>From Needs you</span><b>{from.title}</b>{from.inboxId ? <small>It’s marked handled once it’s added.</small> : null}</p>
      ) : null}
      {added.length && !kind ? (
        <ul className="mqa-added" role="status">
          {added.map(a => <li key={a.id}><Icon name="check" size={13} /> {a.text}<small>{a.where}</small></li>)}
        </ul>
      ) : null}
      {kind ? (
        <div className="mqa-form" style={{ ['--h' as string]: tile?.hue ?? 265 }}>{form}</div>
      ) : (
        <div className="mqa-chunks">
          {CHUNKS.map((c, ci) => (
            <section key={c.id} className="mqa-chunk" style={{ ['--h' as string]: c.hue, ['--i' as string]: ci }} aria-label={c.title}>
              <h3>{c.title}</h3>
              <div className="mqa-tiles">
                {c.tiles.map((t, i) => (
                  <button key={t.kind} type="button" className={`mqa-tile${suggest === t.kind ? ' is-suggested' : ''}`} style={{ ['--i' as string]: i }} onClick={() => setKind(t.kind)}>
                    <Icon name={t.icon} size={16} />
                    <b>{t.label}</b>
                    <small>{suggest === t.kind ? 'Looks like this one' : t.sub}</small>
                  </button>
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
    </Dialog>
  );
}

// ── Small shared pieces ─────────────────────────────────────────────────────────────────────────

function Lands({ children }: { children: ReactNode }) {
  return <p className="mqa-lands"><Icon name="folder" size={12} /> {children}</p>;
}

function Actions({ busy, label, err }: { busy?: boolean; label: string; err?: string }) {
  return (
    <>
      {err ? <p className="mqa-err" role="alert">{err}</p> : null}
      <div className="mqa-actions">
        <button type="submit" className="mqa-go" disabled={busy}>{busy ? 'Saving…' : label}</button>
      </div>
    </>
  );
}

/** Pills in chunks: one chunk open at a time (closed chunks show their name and count). */
function ChunkPicker<T>({ groups, pick, label, chosen, allOpen }: {
  groups: Array<{ name: string; items: T[] }>;
  /** Searching: every chunk shows its matches */
  allOpen?: boolean;
  pick: (item: T) => void;
  label: (item: T) => { key: string; text: string; sub?: string; tone?: string };
  chosen?: string;
}) {
  const [openName, setOpenName] = useState<string | null>(() => (groups.length === 1 ? groups[0].name : groups.find(g => g.items.some(i => label(i).key === chosen))?.name ?? null));
  if (!groups.length) return <p className="mqa-empty">Nothing here yet.</p>;
  return (
    <div className="mqa-pick">
      {groups.map((g, gi) => {
        const on = allOpen || openName === g.name || groups.length === 1;
        return (
          <div key={g.name} className={`mqa-pick-chunk${on ? ' is-open' : ''}${openName && !on ? ' is-dim' : ''}`} style={{ ['--k' as string]: (gi * 53) % 360 }}>
            <button type="button" className="mqa-pick-face" aria-expanded={on} onClick={() => setOpenName(on ? null : g.name)}>
              <b>{g.name}</b><span>{g.items.length}</span>
            </button>
            {on ? (
              <div className="mqa-pills">
                {g.items.map((it, i) => {
                  const l = label(it);
                  return (
                    <button key={l.key} type="button" className={`mqa-pill${chosen === l.key ? ' is-on' : ''}${l.tone ? ` ${l.tone}` : ''}`} style={{ ['--i' as string]: i }} onClick={() => pick(it)}>
                      {l.text}{l.sub ? <small>{l.sub}</small> : null}
                    </button>
                  );
                })}
              </div>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}

// ── Bills ───────────────────────────────────────────────────────────────────────────────────────

/** Same as Money › Outgoing › Bills "+ Add bill": kept on Life Hub (the sheet isn't written). */
function BillForm({ init, onAdded }: { init: Init; onAdded: Added }) {
  const [name, setName] = useState(init.title);
  const [amount, setAmount] = useState('');
  const [repeat, setRepeat] = useState<'routine' | 'once' | 'months'>('once');
  const [day, setDay] = useState(String(new Date().getDate()));
  const [first, setFirst] = useState(localDayKey);
  const [times, setTimes] = useState('2');
  const [note, setNote] = useState(init.note);
  const [err, setErr] = useState('');
  return (
    <form className="mqa-fields" onSubmit={e => {
      e.preventDefault();
      const n = name.trim();
      if (!n || badStart(n)) return setErr('Give it a name (it can’t start with =, + or @).');
      const amt = amountIn(amount);
      setBillEnd(billRuleKey({ name: n, kind: 'bill' }), null);
      if (repeat === 'routine') {
        const d = Number(day);
        if (!(d >= 1 && d <= 31)) return setErr('Pick a day from 1 to 31.');
        addLifeSub({ name: n, kind: 'bill', amount: amt, day: d, cycle: 'monthly', status: 'active', note: note.trim() || undefined });
        return onAdded(`Added ${n} · every month on the ${ordinal(d)}`, 'Outgoing › Bills and To Pay');
      }
      const count = repeat === 'once' ? 1 : Math.round(Number(times));
      if (!(count >= 1 && count <= 36)) return setErr('Payments: 2 to 36.');
      addLifeSub({ name: n, kind: 'bill', amount: amt, day: Number(first.slice(8)), cycle: 'monthly', start: first, times: count, status: 'active', note: note.trim() || undefined });
      onAdded(`Added ${n} · ${count === 1 ? `due ${shortDay(first)}` : `${count} monthly payments from ${shortDay(first)}`}`, 'Outgoing › Bills and To Pay');
    }}>
      <label className="is-wide"><span>Bill</span><input autoFocus data-autofocus value={name} onChange={e => setName(e.target.value)} placeholder="e.g. Water bill" required /></label>
      <label><span>Amount</span><input inputMode="decimal" value={amount} onChange={e => setAmount(e.target.value)} placeholder="$" /></label>
      <div className="mqa-seg is-wide" role="radiogroup" aria-label="How often">
        {([['once', 'Just once'], ['months', 'A few months, then done'], ['routine', 'Every month']] as const).map(([id, l]) => (
          <button key={id} type="button" role="radio" aria-checked={repeat === id} className={repeat === id ? 'is-on' : ''} onClick={() => setRepeat(id)}>{l}</button>
        ))}
      </div>
      {repeat === 'routine' ? (
        <label><span>Due on day</span><input type="number" min={1} max={31} value={day} onChange={e => setDay(e.target.value)} required /></label>
      ) : (
        <>
          <label><span>{repeat === 'once' ? 'Due on' : 'First payment'}</span><input type="date" value={first} onChange={e => setFirst(e.target.value)} required /></label>
          {repeat === 'months' ? <label><span>Payments</span><input type="number" min={2} max={36} value={times} onChange={e => setTimes(e.target.value)} required /></label> : null}
        </>
      )}
      <label className="is-wide"><span>Note</span><input value={note} onChange={e => setNote(e.target.value)} placeholder="Optional" /></label>
      <Lands>Money › Outgoing › Bills, and To Pay on its day. Kept on Life Hub; the sheet isn’t changed.</Lands>
      <Actions label="Add bill" err={err} />
    </form>
  );
}

// ── Split a bill into a payment plan ────────────────────────────────────────────────────────────

function SplitForm({ init, start, dues, onAdded }: { init: Init; start?: BillDue; dues: BillDue[]; onAdded: Added }) {
  const candidates = useMemo(
    () => dues.filter(d => d.bill.amount && !d.skipped && d.bill.kind !== 'cash' && d.bill.kind !== 'paylater' && d.days >= -90 && d.days <= 75 && !splitOf(d.key))
      .sort((a, b) => a.due.localeCompare(b.due)),
    [dues],
  );
  const [find, setFind] = useState(() => {
    const word = init.title.split(/\s+/)[0] || '';
    return word && candidates.some(d => d.bill.name.toLowerCase().includes(word.toLowerCase())) ? word : '';
  });
  const [pickedKey, setPickedKey] = useState(start?.key || '');
  const picked = candidates.find(d => d.key === pickedKey) || (start?.key === pickedKey ? start : undefined);
  const shown = candidates.filter(d => !find.trim() || d.bill.name.toLowerCase().includes(find.trim().toLowerCase()));
  const groups = [
    { name: 'Overdue', items: shown.filter(d => d.days < 0) },
    { name: 'Next 2 weeks', items: shown.filter(d => d.days >= 0 && d.days <= 14) },
    { name: 'Later', items: shown.filter(d => d.days > 14) },
  ].filter(g => g.items.length);
  return (
    <div className="mqa-fields">
      {!picked ? (
        <>
          <label className="is-wide"><span>Which bill?</span><input autoFocus data-autofocus value={find} onChange={e => setFind(e.target.value)} placeholder="Type to find it, e.g. Verizon" /></label>
          <div className="is-wide">
            <ChunkPicker groups={groups} allOpen={Boolean(find.trim())} pick={d => setPickedKey(d.key)}
              label={d => ({ key: d.key, text: d.bill.name, sub: `${money(d.bill.amount)} · ${shortDay(d.due)}`, tone: d.days < 0 ? 'is-late' : '' })} />
          </div>
          <Lands>Pick the payment to split. The others of that bill stay as they are.</Lands>
        </>
      ) : (
        <SplitPlanForm key={picked.key} due={picked} onBack={() => setPickedKey('')} onAdded={onAdded} />
      )}
    </div>
  );
}

/**
 * The split form inside a payment's Change form (Money pop-outs, calendar, bill lists). It stays in place
 * because those pop-outs are modal: a second pop-out opened over them couldn't be used.
 */
export function SplitInline({ due, onBack, onDone }: { due: BillDue; onBack: () => void; onDone: (said: string) => void }) {
  return (
    <div className="mqa-inline" style={{ ['--h' as string]: 265 }}>
      <SplitPlanForm due={due} onBack={onBack} backLabel="Back" onAdded={text => onDone(`${text}.`)} />
    </div>
  );
}

function SplitPlanForm({ due, onBack, onAdded, backLabel = 'Change' }: { due: BillDue; onBack: () => void; onAdded: Added; backLabel?: string }) {
  const total = due.bill.amount || 0;
  const [count, setCount] = useState(2);
  const [every, setEvery] = useState<'week2' | 'month'>('month');
  const [first, setFirst] = useState(due.due);
  const [parts, setParts] = useState<Array<{ amount: string; due: string }>>(() => splitPlan(total, 2, due.due, 'month').map(p => ({ amount: p.amount.toFixed(2), due: p.due })));
  const [err, setErr] = useState('');
  const remake = (n: number, f: string, ev: 'week2' | 'month') => {
    setCount(n); setFirst(f); setEvery(ev);
    if (/^\d{4}-\d{2}-\d{2}$/.test(f)) setParts(splitPlan(total, n, f, ev).map(p => ({ amount: p.amount.toFixed(2), due: p.due })));
  };
  const sum = parts.reduce((s, p) => s + (amountIn(p.amount) || 0), 0);
  const off = Math.round((sum - total) * 100) / 100;
  return (
    <form className="mqa-fields" onSubmit={e => {
      e.preventDefault();
      const out: SplitPart[] = parts.map(p => ({ amount: amountIn(p.amount) || 0, due: p.due }));
      try {
        splitBill(due, out);
        onAdded(`Split ${due.bill.name} into ${out.length} payments · ${out.map(p => `${money(p.amount)} ${shortDay(p.due)}`).join(', ')}`, 'To Pay (each payment on its own day)');
      } catch (x) { setErr(x instanceof Error ? x.message : 'Couldn’t split it.'); }
    }}>
      <div className="mqa-chosen is-wide">
        <b>{due.bill.name}</b><span>{money(total)} · due {shortDay(due.orig || due.due)}</span>
        <button type="button" className="mqa-link" onClick={onBack}>{backLabel}</button>
      </div>
      <div className="mqa-seg is-wide" role="radiogroup" aria-label="How many payments">
        <span className="mqa-seg-label">Payments</span>
        {[2, 3, 4, 6].map(n => <button key={n} type="button" role="radio" aria-checked={count === n} className={count === n ? 'is-on' : ''} onClick={() => remake(n, first, every)}>{n}</button>)}
      </div>
      <label><span>First payment</span><input type="date" value={first} onChange={e => remake(count, e.target.value, every)} required /></label>
      <div className="mqa-seg" role="radiogroup" aria-label="Then every">
        <span className="mqa-seg-label">Then every</span>
        {([['month', 'Month'], ['week2', '2 weeks']] as const).map(([id, l]) => <button key={id} type="button" role="radio" aria-checked={every === id} className={every === id ? 'is-on' : ''} onClick={() => remake(count, first, id)}>{l}</button>)}
      </div>
      <ol className="mqa-parts is-wide">
        {parts.map((p, i) => (
          <li key={i} style={{ ['--i' as string]: i }}>
            <span className="mqa-part-n">{i + 1} of {parts.length}</span>
            <input type="date" aria-label={`Payment ${i + 1} day`} value={p.due} onChange={e => setParts(parts.map((x, j) => (j === i ? { ...x, due: e.target.value } : x)))} required />
            <input inputMode="decimal" aria-label={`Payment ${i + 1} amount`} value={p.amount} onChange={e => setParts(parts.map((x, j) => (j === i ? { ...x, amount: e.target.value } : x)))} required />
          </li>
        ))}
      </ol>
      <p className={`mqa-total is-wide${off ? ' is-off' : ''}`}>
        Adds up to {money(sum)}{off ? ` · ${off > 0 ? `${money(off)} more` : `${money(-off)} less`} than the bill (fine if the plan has a fee)` : ' · matches the bill'}
      </p>
      <Lands>Payment 1 replaces this one (same paid button); the rest show in To Pay on their own days. Kept on Life Hub; the sheet isn’t changed. To undo: open the payment’s Change form → Undo the split.</Lands>
      <Actions label={`Split into ${parts.length}`} err={err} />
    </form>
  );
}

// ── Subscriptions ───────────────────────────────────────────────────────────────────────────────

function SubForm({ init, dues, onAdded }: { init: Init; dues: BillDue[]; onAdded: Added }) {
  const [mode, setMode] = useState<'new' | 'have'>('new');
  const [name, setName] = useState(init.title);
  const [amount, setAmount] = useState('');
  const [day, setDay] = useState(String(new Date().getDate()));
  const [cycle, setCycle] = useState<'monthly' | 'yearly'>('monthly');
  const [month, setMonth] = useState(new Date().getMonth());
  const [status, setStatus] = useState<'active' | 'trial'>('active');
  const [deciding, setDeciding] = useState(false);
  const [note, setNote] = useState(init.note);
  const [err, setErr] = useState('');
  const { meta } = useMoneyMeta();
  // Subscriptions you already have (sheet + Life Hub), one per name.
  const have = useMemo(() => {
    const seen = new Map<string, BillDue>();
    for (const d of dues) if (d.bill.kind === 'sub' && !seen.has(d.bill.name.toLowerCase())) seen.set(d.bill.name.toLowerCase(), d);
    return [...seen.values()].sort((a, b) => a.bill.name.localeCompare(b.bill.name));
  }, [dues]);
  const openMark = (n: string) => decisionOf(meta, n)?.decide === 'open';
  const bands: Array<[string, RegExp]> = [['A – F', /^[a-f0-9]/i], ['G – M', /^[g-m]/i], ['N – S', /^[n-s]/i], ['T – Z', /^[^a-s0-9]/i]];
  if (mode === 'have') {
    return (
      <div className="mqa-fields">
        <div className="mqa-seg is-wide" role="tablist">
          <button type="button" onClick={() => setMode('new')}>New subscription</button>
          <button type="button" className="is-on">Mark one I have as Deciding</button>
        </div>
        <div className="is-wide">
          <ChunkPicker groups={bands.map(([b, re]) => ({ name: b, items: have.filter(d => re.test(d.bill.name)) })).filter(g => g.items.length)}
            pick={d => {
              if (openMark(d.bill.name)) return;
              const hub = /^money:lhsub:([^:]+):/.exec(d.bill.id)?.[1];
              markDeciding(d.bill.name, hub);
              onAdded(`Marked ${d.bill.name} as Deciding`, 'Outgoing › Subscriptions · reminder 5 days before it renews');
            }}
            label={d => ({ key: d.key, text: d.bill.name, sub: openMark(d.bill.name) ? 'Deciding already' : money(d.bill.amount) || undefined, tone: openMark(d.bill.name) ? 'is-quiet' : '' })} />
        </div>
        <Lands>Deciding reminds you 5 days before it renews, on Home and in Subscriptions. Keep or Cancel from its right-click. Life Hub never cancels it with the company.</Lands>
      </div>
    );
  }
  return (
    <form className="mqa-fields" onSubmit={e => {
      e.preventDefault();
      const n = name.trim();
      const d = Number(day);
      if (!n || badStart(n)) return setErr('Give it a name (it can’t start with =, + or @).');
      if (!(d >= 1 && d <= 31)) return setErr('Pick a day from 1 to 31.');
      setBillEnd(billRuleKey({ name: n, kind: 'sub' }), null);
      const id = addLifeSub({ name: n, amount: amountIn(amount), day: d, cycle, month: cycle === 'yearly' ? month : undefined, status, note: note.trim() || undefined });
      if (deciding) markDeciding(n, id);
      onAdded(`Added ${n}${deciding ? ' · marked Deciding' : ''}`, `Outgoing › Subscriptions${deciding ? ' · reminder 5 days before it renews' : ''}`);
    }}>
      <div className="mqa-seg is-wide" role="tablist">
        <button type="button" className="is-on">New subscription</button>
        <button type="button" onClick={() => setMode('have')}>Mark one I have as Deciding</button>
      </div>
      <label className="is-wide"><span>Subscription</span><input autoFocus data-autofocus value={name} onChange={e => setName(e.target.value)} placeholder="e.g. Netflix" required /></label>
      <label><span>Amount</span><input inputMode="decimal" value={amount} onChange={e => setAmount(e.target.value)} placeholder="$9.99" /></label>
      <label><span>Charges on day</span><input type="number" min={1} max={31} value={day} onChange={e => setDay(e.target.value)} required /></label>
      <div className="mqa-seg" role="radiogroup" aria-label="Every">
        <span className="mqa-seg-label">Every</span>
        {([['monthly', 'Month'], ['yearly', 'Year']] as const).map(([id, l]) => <button key={id} type="button" role="radio" aria-checked={cycle === id} className={cycle === id ? 'is-on' : ''} onClick={() => setCycle(id)}>{l}</button>)}
      </div>
      {cycle === 'yearly' ? (
        <label><span>In</span><select value={month} onChange={e => setMonth(Number(e.target.value))}>{Array.from({ length: 12 }, (_, i) => <option key={i} value={i}>{new Date(2026, i, 1).toLocaleDateString([], { month: 'long' })}</option>)}</select></label>
      ) : null}
      <div className="mqa-seg" role="radiogroup" aria-label="Status">
        {([['active', 'Paying'], ['trial', 'Free trial']] as const).map(([id, l]) => <button key={id} type="button" role="radio" aria-checked={status === id} className={status === id ? 'is-on' : ''} onClick={() => { setStatus(id); if (id === 'trial') setDeciding(true); }}>{l}</button>)}
      </div>
      <button type="button" role="switch" aria-checked={deciding} className={`mqa-switch is-wide${deciding ? ' is-on' : ''}`} onClick={() => setDeciding(!deciding)}>
        <span className="mqa-switch-knob" aria-hidden="true" />
        <span><b>Not sure I’ll keep it</b><small>Mark it Deciding: a reminder 5 days before it renews, then Keep or Cancel.</small></span>
      </button>
      <label className="is-wide"><span>Note</span><input value={note} onChange={e => setNote(e.target.value)} placeholder="Optional, e.g. cancel before the trial ends" /></label>
      <Lands>Money › Outgoing › Subscriptions, and To Pay on its charge day. Kept on Life Hub; the sheet isn’t changed.</Lands>
      <Actions label="Add subscription" err={err} />
    </form>
  );
}

// ── Cash advances ───────────────────────────────────────────────────────────────────────────────

/** Same as Money › Cash advances "+ Log an advance": pick a source you use, or a new one. */
function CashForm({ init, onAdded }: { init: Init; onAdded: Added }) {
  const store = useFindings();
  const sources = cashProviders(store).filter(p => !p.removed);
  const [source, setSource] = useState(() => sources.find(s => init.title.toLowerCase().includes(s.name.toLowerCase()))?.name || '');
  const [fresh, setFresh] = useState('');
  const [received, setReceived] = useState('');
  const [repay, setRepay] = useState('');
  const [takenOn, setTakenOn] = useState(localDayKey);
  const [due, setDue] = useState('');
  const [err, setErr] = useState('');
  const isNew = source === '__new';
  return (
    <form className="mqa-fields" onSubmit={e => {
      e.preventDefault();
      const name = isNew ? fresh.trim() : source;
      if (!name) return setErr('Pick a source, or add a new one.');
      try {
        logCashAdvance({ provider: name, received: Number(received), repay: Number(repay), due, takenOn });
        onAdded(`Logged a ${name} advance · ${money(Number(repay))} due ${shortDay(due)}`, 'Outgoing › Cash advances and To Pay');
      } catch (x) { setErr(x instanceof Error ? x.message : 'Couldn’t save the advance.'); }
    }}>
      <div className="is-wide mqa-source">
        <span className="mqa-seg-label">Source</span>
        <div className="mqa-pills">
          {sources.map((s, i) => <button key={s.key} type="button" style={{ ['--i' as string]: i }} className={`mqa-pill${source === s.name ? ' is-on' : ''}`} onClick={() => setSource(s.name)}>{s.name}</button>)}
          <button type="button" className={`mqa-pill is-add${isNew ? ' is-on' : ''}`} onClick={() => setSource('__new')}>＋ New source</button>
        </div>
      </div>
      {isNew ? <label className="is-wide"><span>New source name</span><input autoFocus data-autofocus maxLength={100} value={fresh} onChange={e => setFresh(e.target.value)} placeholder="e.g. Klover" required /></label> : null}
      <label><span>Advance received</span><input type="number" inputMode="decimal" min="0.01" step="0.01" required value={received} onChange={e => { if (!repay || repay === received) setRepay(e.target.value); setReceived(e.target.value); }} placeholder="45.00" /></label>
      <label><span>Repay amount</span><input type="number" inputMode="decimal" min="0.01" step="0.01" required value={repay} onChange={e => setRepay(e.target.value)} placeholder="With fees" /></label>
      <label><span>Advance date</span><input type="date" required value={takenOn} onChange={e => setTakenOn(e.target.value)} /></label>
      <label><span>Repay date</span><input type="date" min={takenOn} required value={due} onChange={e => setDue(e.target.value)} /></label>
      <Lands>Money › Outgoing › Cash advances under that source, and the repayment in To Pay.</Lands>
      <Actions label="Log advance" err={err} />
    </form>
  );
}

// ── Shopping ────────────────────────────────────────────────────────────────────────────────────

/** "I'm out of…": mark a Restock item Needed (or running low) in the sheet, or add it if it isn't on the list. */
function OutForm({ init, model, onSave, onAdded }: { init: Init; model: MoneyModel | null; onSave: Save; onAdded: Added }) {
  const table = model?.recurring || null;
  const cats = useMemo(() => restockByCategory(table), [table]);
  const [find, setFind] = useState(init.title);
  const [chosen, setChosen] = useState<string>('');
  const [adding, setAdding] = useState(false);
  const [cat, setCat] = useState('');
  const [price, setPrice] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  if (!table) return <p className="mqa-empty">The Restock list hasn’t come in from the sheet yet. Try Refresh sources, then come back.</p>;
  const q = find.trim().toLowerCase();
  const groups = cats.map(c => ({ name: c.name, items: c.rows.filter(r => !q || r[1].text.toLowerCase().includes(q)) })).filter(g => g.items.length);
  const row = table.rows.find(r => `${r[0].r}` === chosen);
  const result = async (p: ReturnType<Save>, text: string) => {
    setBusy(true); setErr('');
    const res = await p;
    setBusy(false);
    const bad = res.results.find(x => !x.ok);
    if (!res.ok || bad) return setErr(`The sheet didn’t take it (${bad?.error || res.error || 'error'}). Nothing changed; try again or use Money › Shopping.`);
    onAdded(text, 'Outgoing › Shopping › Restock (the sheet)');
  };
  const mark = (value: string) => {
    if (!row || busy) return;
    const cell = row[0];
    if (cell.formula || cell.pending) return setErr('That row can’t be changed from here yet. Use Money › Shopping.');
    void result(onSave([restockNeedEdit(cell, value)], { what: 'the change', item: row[1].text, wait: true }), `${row[1].text.trim()} · ${value === NEED_OUT ? 'out of it (Needed)' : 'running low'}`);
  };
  if (adding) {
    return (
      <form className="mqa-fields" onSubmit={e => {
        e.preventDefault();
        const item = find.trim();
        if (!item || badStart(item)) return setErr('Give it a name (it can’t start with =, + or @).');
        const amt = amountIn(price);
        const { edit, opts } = restockAdd(table, { item, need: NEED_OUT, price: amt ? String(amt) : '', category: cat });
        void result(onSave([edit], opts), `${item} · added to Restock as Needed`);
      }}>
        <label className="is-wide"><span>Item</span><input autoFocus data-autofocus value={find} onChange={e => setFind(e.target.value)} required /></label>
        <label><span>Category</span><select value={cat} onChange={e => setCat(e.target.value)}><option value="">None</option>{cats.filter(c => c.name !== 'Everything else').map(c => <option key={c.name}>{c.name}</option>)}</select></label>
        <label><span>Price</span><input inputMode="decimal" value={price} onChange={e => setPrice(e.target.value)} placeholder="Optional" /></label>
        <button type="button" className="mqa-link is-wide" onClick={() => setAdding(false)}>Back to the list</button>
        <Lands>A new row on the sheet’s Restock list, marked Needed. Store, brand and routine: Money › Shopping.</Lands>
        <Actions busy={busy} label="Add to Restock" err={err} />
      </form>
    );
  }
  return (
    <div className="mqa-fields">
      <label className="is-wide"><span>What are you out of?</span><input autoFocus data-autofocus value={find} onChange={e => { setFind(e.target.value); setChosen(''); }} placeholder="Type to find it, or open a category" /></label>
      <div className="is-wide">
        <ChunkPicker key={q} groups={groups} allOpen={Boolean(q)} chosen={chosen} pick={r => setChosen(`${r[0].r}`)}
          label={r => {
            const need = r[0].text.trim();
            return { key: `${r[0].r}`, text: r[1].text.trim(), sub: /^yes$/i.test(need) ? 'Needed' : /low/i.test(need) ? 'Low' : /^ordered$/i.test(need) ? 'Ordered' : undefined, tone: /^yes$/i.test(need) ? 'is-late' : /low/i.test(need) ? 'is-low' : '' };
          }} />
        {!groups.length && q ? <p className="mqa-empty">“{find.trim()}” isn’t on the Restock list.</p> : null}
      </div>
      {row ? (
        <div className="mqa-chosen is-wide">
          <b>{row[1].text.trim()}</b><span>Now: {row[0].text.trim() || 'not marked'}</span>
          <div className="mqa-chosen-acts">
            <button type="button" className="mqa-go" disabled={busy} onClick={() => mark(NEED_OUT)}>Out of it</button>
            <button type="button" className="mqa-go is-soft" disabled={busy} onClick={() => mark(NEED_LOW)}>Running low</button>
          </div>
        </div>
      ) : null}
      <button type="button" className="mqa-link is-wide" onClick={() => setAdding(true)}>＋ Not on the list? Add {find.trim() ? `“${find.trim()}”` : 'it'}</button>
      {err ? <p className="mqa-err is-wide" role="alert">{err}</p> : null}
      <Lands>Sets the item’s Needed column on the sheet’s Restock list, the same as Money › Shopping.</Lands>
    </div>
  );
}

const WISH: Record<'buy' | 'want' | 'need', { label: string; where: string }> = {
  buy: { label: 'To buy', where: 'Outgoing › Shopping › To buy' },
  want: { label: 'Want', where: 'Outgoing › Shopping › Wants' },
  need: { label: 'Need', where: 'Outgoing › Shopping › Needs (on Life Hub)' },
};

/** To buy and Wants go to the sheet's list when it has one; Needs (and a missing list) stay on Life Hub, like Money. */
function WishForm({ kind, init, model, onSave, onAdded }: { kind: 'buy' | 'want' | 'need'; init: Init; model: MoneyModel | null; onSave: Save; onAdded: Added }) {
  const [list, setList] = useState(kind);
  const [item, setItem] = useState(init.title);
  const [price, setPrice] = useState('');
  const [note, setNote] = useState(init.note);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const table = list === 'buy' ? model?.restockNeeded : list === 'want' ? model?.wants : null;
  return (
    <form className="mqa-fields" onSubmit={async e => {
      e.preventDefault();
      const name = item.trim();
      if (!name || [name, note].some(badStart)) return setErr('Give it a name (entries can’t start with =, + or @).');
      const amt = amountIn(price);
      if (list !== 'need' && table) {
        const { edit, opts } = wishAdd(table, list, { item: name, note: note.trim(), cost: amt ? String(amt) : '' });
        setBusy(true); setErr('');
        const res = await onSave([edit], opts);
        setBusy(false);
        const bad = res.results.find(x => !x.ok);
        if (!res.ok || bad) return setErr(`The sheet didn’t take it (${bad?.error || res.error || 'error'}). Nothing was added; try again.`);
        return onAdded(`Added ${name}`, `${WISH[list].where} (the sheet)`);
      }
      addOwnItem(name, { buy: true, wish: list, ...(amt ? { amount: amt } : {}), ...(note.trim() ? { note: note.trim() } : {}) });
      onAdded(`Added ${name}`, list === 'need' ? WISH.need.where : `${WISH[list].where} (on Life Hub)`);
    }}>
      <div className="mqa-seg is-wide" role="radiogroup" aria-label="Which list">
        {(['buy', 'want', 'need'] as const).map(k => <button key={k} type="button" role="radio" aria-checked={list === k} className={list === k ? 'is-on' : ''} onClick={() => setList(k)}>{WISH[k].label}</button>)}
      </div>
      <label className="is-wide"><span>Item</span><input autoFocus data-autofocus value={item} onChange={e => setItem(e.target.value)} placeholder="e.g. Shower curtain" required /></label>
      <label><span>Price</span><input inputMode="decimal" value={price} onChange={e => setPrice(e.target.value)} placeholder="Optional" /></label>
      <label className="is-wide"><span>Note</span><input value={note} onChange={e => setNote(e.target.value)} placeholder="Optional" /></label>
      <Lands>Money › {WISH[list].where}{list !== 'need' && table ? ', a new row on the sheet' : ', kept on Life Hub'}.</Lands>
      <Actions busy={busy} label={`Add to ${WISH[list].label}`} err={err} />
    </form>
  );
}

// ── Money coming in ─────────────────────────────────────────────────────────────────────────────

function IncomeForm({ init, onAdded }: { init: Init; onAdded: Added }) {
  const [source, setSource] = useState(init.title);
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(localDayKey);
  const [cycle, setCycle] = useState<Incoming['cycle']>('once');
  const [err, setErr] = useState('');
  return (
    <form className="mqa-fields" onSubmit={e => {
      e.preventDefault();
      if (!source.trim() || badStart(source)) return setErr('Say where it comes from.');
      addIncoming({ source, amount: amountIn(amount), date, cycle });
      onAdded(`Added ${source.trim()}${amountIn(amount) ? ` · ${money(amountIn(amount))}` : ''} · ${cycle === 'once' ? shortDay(date) : `from ${shortDay(date)}`}`, 'Money coming in');
    }}>
      <label className="is-wide"><span>From</span><input autoFocus data-autofocus value={source} onChange={e => setSource(e.target.value)} placeholder="e.g. Unemployment, refund, Vinted payout" required /></label>
      <label><span>Amount</span><input inputMode="decimal" value={amount} onChange={e => setAmount(e.target.value)} placeholder="$" /></label>
      <label><span>{cycle === 'once' ? 'Date' : 'First date'}</span><input type="date" value={date} onChange={e => setDate(e.target.value)} required /></label>
      <div className="mqa-seg is-wide" role="radiogroup" aria-label="Repeats">
        {([['once', 'Just once'], ['weekly', 'Every week'], ['biweekly', 'Every 2 weeks'], ['monthly', 'Every month']] as const).map(([id, l]) => <button key={id} type="button" role="radio" aria-checked={cycle === id} className={cycle === id ? 'is-on' : ''} onClick={() => setCycle(id)}>{l}</button>)}
      </div>
      <Lands>Money’s Coming in list (the same as + Log income). Kept on Life Hub.</Lands>
      <Actions label="Add" err={err} />
    </form>
  );
}
