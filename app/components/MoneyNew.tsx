'use client';

/**
 * Money's new look (Randy, Dec 26): the five-tab design from his "Money tab redesign" review, built beside the
 * classic Money tab with a small Classic / New switch (like Outlook's). This file holds only the new pieces;
 * MoneyPage.tsx maps each new tab and chip onto the classic views, so every list is still the one list it was
 * and reads the same live data.
 *   - MoneyDesignSwitch: the switch. Saved in the cloud money details (`ui:money-design`), so it follows him.
 *   - NewMoneyTabs: Due · Plan · Accounts · Owed · Spending, each a question, with one figure.
 *   - NewChips: one row of chips inside a tab (two levels of tabs at most).
 *   - NewAnswer: the one-sentence answer at the top of a tab.
 *   - DueDeck: the Due tab. Fee deadlines (Pay by dates) are rows of their own at the top, then Late, this week
 *     by day, the rest of the month and the next few weeks, then Paid this month folded. List · Calendar · Check off.
 *   - CoverRail: "Will this week's cash cover it?" (cash on hand against what's due and late this week).
 *   - FigureTiles: Owed's credit picture.
 * Paid works exactly as everywhere else (onPaid; Undo = requestUnpayBill). Nothing here decides what's paid.
 */

import { MoneyAlerts } from './MoneyAlerts';
import { Fragment, useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import { isOverdue } from '../../lib/billEdits';
import { requestUnpayBill } from '../../lib/finLinks';
import { MONEY_KINDS } from '../../lib/money';
import { setMeta, useMoneyMeta } from '../../lib/moneyMeta';
import { addDays, daysBetween, dayKey, fromDayKey, money, startOfDay, type BillDue } from '../../lib/schedule';
import { readSaved, writeSaved } from '../../lib/storage';
import { Dialog } from '../sticker/Dialog';
import { isFoldShut, saveFold } from './moneyFolds';
import './money-new.css';
import { tint } from "../../lib/themeTint";

// ---------------------------------------------------------------------------
// The switch
// ---------------------------------------------------------------------------

export type MoneyDesign = 'classic' | 'new';
export const MONEY_DESIGN_KEY = 'ui:money-design';

/** Which Money look is on. New unless he switched back to Classic (any device). */
export function useMoneyDesign(): [MoneyDesign, (d: MoneyDesign) => void] {
  const { get } = useMoneyMeta();
  const saved = get(MONEY_DESIGN_KEY)?.moneyDesign;
  return [saved === 'classic' ? 'classic' : 'new', d => setMeta(MONEY_DESIGN_KEY, { moneyDesign: d })];
}

export function MoneyDesignSwitch({ design, onChange }: { design: MoneyDesign; onChange: (d: MoneyDesign) => void }) {
  const on = design === 'new';
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      className={`mnx-switch${on ? ' is-on' : ''}`}
      onClick={() => onChange(on ? 'classic' : 'new')}
      title={on ? 'You’re on the new Money look. Tap to go back to Classic.' : 'Try the new Money look. You can come back to Classic any time.'}
    >
      <span className="mnx-switch-l">New look</span>
      <span className="mnx-switch-track" aria-hidden="true">
        <i className="mnx-switch-knob" />
      </span>
    </button>
  );
}

// ---------------------------------------------------------------------------
// Tabs, chips, the answer line
// ---------------------------------------------------------------------------

export type NewTabId = 'due' | 'plan' | 'accounts' | 'owed' | 'spending';
export const NEW_TAB_IDS: readonly NewTabId[] = ['due', 'plan', 'accounts', 'owed', 'spending'];

const NEW_TABS: Array<{ id: NewTabId; label: string; what: string; tone: string }> = [
  { id: 'due', label: 'Due', what: 'Bills and payments', tone: 'due' },
  { id: 'plan', label: 'Plan', what: 'Will cash cover it?', tone: 'plan' },
  { id: 'accounts', label: 'Accounts', what: 'What you have', tone: 'cash' },
  { id: 'owed', label: 'Owed', what: 'What you owe', tone: 'owed' },
  { id: 'spending', label: 'Spending', what: 'Renews and wants', tone: 'shop' },
];

export function NewMoneyTabs({ tab, onTab, figures, tail }: { tab: NewTabId; onTab: (t: NewTabId) => void; figures: Partial<Record<NewTabId, { text: string; hot?: boolean }>>; tail?: ReactNode }) {
  return (
    <div className="mnx-tabbar">
      <div className="mnx-tabs" role="tablist" aria-label="Money">
        {NEW_TABS.map((t, i) => {
          const f = figures[t.id];
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              className={`mnx-tab is-${t.tone}${tab === t.id ? ' is-on' : ''}`}
              style={{ '--i': i } as CSSProperties}
              title={t.what}
              aria-label={`${t.label}: ${t.what}${f?.text ? `, ${f.text}` : ''}`}
              onClick={() => onTab(t.id)}
            >
              <b className="mnx-tab-l">{t.label}</b>
              {f?.text ? <span className={`mnx-tab-f${f.hot ? ' is-hot' : ''}`}>{f.text}</span> : null}
            </button>
          );
        })}
      </div>
      {tail ? <div className="mnx-tail">{tail}</div> : null}
    </div>
  );
}

/** The sub-tab strip: a solid glass bar that sits right under the five tabs, so both levels are in one place
 *  (Randy, Dec 26: sub-tabs below the big answer split the navigation). `extra` sits at its right end (Due's filters). */
export function NewChips<T extends string>({ value, options, onChange, label, extra }: { value: T; options: Array<[T, string, string?]>; onChange: (v: T) => void; label: string; extra?: ReactNode }) {
  return (
    <div className="mnx-subbar">
      <div className="mnx-chips" role="tablist" aria-label={label}>
        {options.map(([id, text, fig]) => (
          <button key={id} type="button" role="tab" aria-selected={value === id} className={`mnx-chip${value === id ? ' is-on' : ''}`} onClick={() => onChange(id)}>
            <span>{text}</span>
            {fig ? <small>{fig}</small> : null}
          </button>
        ))}
      </div>
      {extra}
    </div>
  );
}

/** The tab's answer as one line under the sub-tabs: the answer, its loud half in colour, then the quiet facts. */
export function NewAnswer({ main, loud, sub, tone = 'due' }: { main: string; loud?: string; sub?: string; tone?: string }) {
  return (
    <p className={`mnx-answer is-${tone}`} role="status">
      <b className="mnx-ans">{main}</b>
      {loud ? <em className="mnx-ans-loud">{loud}</em> : null}
      {sub ? <span className="mnx-ans-sub">{sub}</span> : null}
    </p>
  );
}

// ---------------------------------------------------------------------------
// Due
// ---------------------------------------------------------------------------

type DueFilter = 'all' | 'bill' | 'card' | 'paylater' | 'sub' | 'cash';
const DUE_FILTERS: Array<[DueFilter, string]> = [
  ['all', 'All'],
  ['bill', 'Bills'],
  ['card', 'Cards'],
  ['paylater', 'Pay later'],
  ['sub', 'Subscriptions'],
  ['cash', 'Cash advances'],
];
type DueView = 'list' | 'calendar' | 'checkoff';
const DUE_VIEW_KEY = 'lifehub-money-due-view';

const kindOf = (d: BillDue) => d.bill.kind || 'bill';
const shortDay = (k: string) => fromDayKey(k).toLocaleDateString([], { month: 'short', day: 'numeric' });
const weekday = (k: string) => fromDayKey(k).toLocaleDateString([], { weekday: 'short' });
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

function tagOf(d: BillDue): string {
  const k = kindOf(d);
  if (k === 'paylater') return d.bill.provider || (d.bill.notes || '').split(' · ')[1] || 'Pay later';
  if (k === 'card') return 'Card';
  if (k === 'sub') return 'Sub';
  if (k === 'cash') return 'Cash advance';
  if (k === 'plan') return 'Planned';
  return 'Bill';
}

/** A bill held on its Pay by day (lib/billEdits holdForPayBy): its due day is the Pay by day, its orig the real one. */
const isHeld = (d: BillDue) => Boolean(d.bill.payBy && d.orig && d.bill.payBy === d.due && d.days >= 0);

type Loud = 'hot' | 'late' | 'soft' | 'soon' | 'normal' | 'done';

function DeadRow({ d, loud, lines, i, onPaid, onOpen, done, paidOn }: { d: BillDue; loud: Loud; lines: string[]; i: number; onPaid: (d: BillDue) => void; onOpen: (key: string) => void; done?: boolean; paidOn?: string }) {
  const k = kindOf(d);
  const kindColor = tint((MONEY_KINDS as Record<string, { color: string }>)[k]?.color || '#a8632a');
  const dayFor = done ? d.orig || d.due : d.due;
  return (
    <li className={`mnx-row is-${loud}`} style={{ '--i': Math.min(i, 14), '--kc': kindColor } as CSSProperties}>
      <span className="mnx-day" aria-hidden="true">
        <b>{fromDayKey(dayFor).getDate()}</b>
        <small>{weekday(dayFor)}</small>
      </span>
      <span className="mnx-what">
        <button type="button" className="mnx-name" onClick={() => onOpen(d.key)} title="Open its details and history">
          <i className="mnx-tag">{tagOf(d)}</i>
          {d.bill.priority ? <i className="mnx-tag is-first">Pay first</i> : null}
          <span>{d.bill.name}</span>
        </button>
        {lines.length ? (
          <small className="mnx-line">
            {lines.map((l, n) => (
              <Fragment key={n}>
                {n ? ' · ' : null}
                <span className={n === lines.length - 1 && (loud === 'hot' || loud === 'late') ? 'is-loud' : undefined}>{l}</span>
              </Fragment>
            ))}
          </small>
        ) : null}
      </span>
      <span className="mnx-amt">
        <b>{money(d.bill.amount) || '?'}</b>
        {done ? (
          <button type="button" className="mnx-undo" onClick={() => requestUnpayBill(d.key)} title={paidOn ? `Marked paid ${paidOn}` : 'Marked paid'}>Undo</button>
        ) : d.skipped ? null : (
          <button type="button" className="sk-btn is-small mnx-paid" onClick={() => onPaid(d)} aria-label={`Mark ${d.bill.name} paid`}>Paid</button>
        )}
      </span>
    </li>
  );
}

/** Open or shut, remembered on this device (same list as the rest of the new look's folds). */
function useRememberedOpen(key: string, startOpen: boolean): [boolean, (v: boolean) => void] {
  const [open, setOpenState] = useState(() => (isFoldShut(key) ? false : isFoldShut(`${key}|open`) ? true : startOpen));
  return [
    open,
    v => {
      setOpenState(v);
      saveFold(key, !v);
      saveFold(`${key}|open`, v);
    },
  ];
}

function Group({ title, foldKey, total, tone = 'normal', children, count, startOpen = true }: { title: string; foldKey: string; total?: number; tone?: 'loud' | 'warm' | 'normal' | 'done'; children: ReactNode; count?: number; startOpen?: boolean }) {
  const [open, setOpen] = useRememberedOpen(foldKey, startOpen);
  return (
    <section className={`mnx-grp is-${tone}${open ? ' is-open' : ''}`}>
      <button type="button" className="mnx-grp-h" aria-expanded={open} onClick={() => setOpen(!open)}>
        <i className={`mnx-grp-chev${open ? ' is-open' : ''}`} aria-hidden="true">›</i>
        <span className="mnx-grp-t">{title}</span>
        {count !== undefined ? <small className="mnx-grp-n">{count}</small> : null}
        {total !== undefined ? <b className="mnx-grp-sum">{money(total)}</b> : null}
      </button>
      {open ? <ul className="mnx-rows">{children}</ul> : null}
    </section>
  );
}

const sumOf = (list: BillDue[]) => list.reduce((s, d) => s + (d.skipped ? 0 : d.bill.amount || 0), 0);

export type DueBuckets = { fee: BillDue[]; late: BillDue[]; week: BillDue[]; rest: BillDue[]; next: BillDue[]; paid: BillDue[] };

/** Every unpaid payment in exactly one bucket, loudest first. Same rules as the classic lists: Paid on Life Hub = paid. */
export function dueBuckets(dues: BillDue[], monthDues: BillDue[], paidAt: Record<string, string>, today = startOfDay(new Date())): DueBuckets {
  const sunday = addDays(today, 6 - ((today.getDay() + 6) % 7));
  const monthEnd = new Date(today.getFullYear(), today.getMonth() + 1, 0);
  const soonEnd = addDays(monthEnd, 21);
  const seen = new Set<string>();
  const open = dues.filter(d => !d.skipped && !paidAt[d.key] && d.bill.kind !== 'plan' && !seen.has(d.key) && seen.add(d.key));
  const fee = open.filter(isHeld).sort((a, b) => a.due.localeCompare(b.due));
  const feeKeys = new Set(fee.map(d => d.key));
  const rest = open.filter(d => !feeKeys.has(d.key));
  const byDue = (a: BillDue, b: BillDue) => a.due.localeCompare(b.due) || (b.bill.amount || 0) - (a.bill.amount || 0);
  const late = rest.filter(isOverdue).sort((a, b) => Number(Boolean(b.bill.priority)) - Number(Boolean(a.bill.priority)) || byDue(a, b));
  const lateKeys = new Set(late.map(d => d.key));
  const ahead = rest.filter(d => !lateKeys.has(d.key) && d.days >= 0);
  const at = (d: BillDue) => fromDayKey(d.due);
  const paidSeen = new Set<string>();
  return {
    fee,
    late,
    week: ahead.filter(d => at(d) <= sunday).sort(byDue),
    rest: ahead.filter(d => at(d) > sunday && at(d) <= monthEnd).sort(byDue),
    next: ahead.filter(d => at(d) > sunday && at(d) > monthEnd && at(d) <= soonEnd).sort(byDue),
    paid: [...monthDues, ...dues].filter(d => paidAt[d.key] && !paidSeen.has(d.key) && paidSeen.add(d.key)).sort((a, b) => (paidAt[b.key] || '').localeCompare(paidAt[a.key] || '')),
  };
}

export function dueAnswer(b: DueBuckets): { main: string; loud?: string } {
  const hot = b.fee.filter(d => d.days <= 7);
  const soonest = b.fee[0];
  const feeText = hot.length
    ? `${plural(hot.length, 'payment')} ${hot.length === 1 ? 'has' : 'have'} a fee deadline ${soonest.days === 0 ? 'today' : soonest.days === 1 ? 'tomorrow' : `in ${soonest.days} days`}.`
    : '';
  const lateText = b.late.length ? `${plural(b.late.length, 'payment')} ${b.late.length === 1 ? 'is' : 'are'} late.` : '';
  if (feeText) return { main: feeText, loud: lateText || undefined };
  if (lateText) return { main: lateText };
  if (b.week.length) return { main: 'Nothing is late.', loud: `${plural(b.week.length, 'payment')} left this week.` };
  return { main: 'Nothing is late, and nothing else is due this week.' };
}

function useDueView(): [DueView, (v: DueView) => void] {
  const [v, setV] = useState<DueView>(() => {
    const s = readSaved<string>(DUE_VIEW_KEY, 'list');
    return s === 'calendar' || s === 'checkoff' ? s : 'list';
  });
  return [v, (n: DueView) => (setV(n), writeSaved(DUE_VIEW_KEY, n))];
}

export function DueDeck({
  dues,
  monthDues,
  paidAt,
  onPaid,
  onOpen,
  cashText,
  calendar,
  checkoff,
  checkoffGrouped,
  rail,
  after,
}: {
  dues: BillDue[];
  monthDues: BillDue[];
  paidAt: Record<string, string>;
  onPaid: (d: BillDue) => void;
  onOpen: (key: string) => void;
  cashText: string;
  /** The classic month board (Overview › Month view) */
  calendar: ReactNode;
  /** The classic month ledger, to tick off the month */
  checkoff: ReactNode;
  /** The same month grouped by kind (classic Ledger › By category) */
  checkoffGrouped?: ReactNode;
  /** "Will it cover?" rail, beside the list on a wide screen */
  rail?: ReactNode;
  /** Folded extras under the list (focus tasks, account updates) */
  after?: ReactNode;
}) {
  const [view, setView] = useDueView();
  const [filterPick, setFilter] = useState<DueFilter>('all');
  const [grouped, setGrouped] = useState(false);
  const today = startOfDay(new Date());
  const all = useMemo(() => dueBuckets(dues, monthDues, paidAt, today), [dues, monthDues, paidAt]); // eslint-disable-line react-hooks/exhaustive-deps
  // Filter chips only list kinds that have something open, so none of them leads to an empty page.
  const kindsOpen = new Set([...all.fee, ...all.late, ...all.week, ...all.rest, ...all.next].map(kindOf));
  const filters = DUE_FILTERS.filter(([id]) => id === 'all' || kindsOpen.has(id));
  // A kind that has nothing left open (all paid) falls back to All.
  const filter: DueFilter = filterPick !== 'all' && !kindsOpen.has(filterPick) ? 'all' : filterPick;
  const pick = (list: BillDue[]) => (filter === 'all' ? list : list.filter(d => kindOf(d) === filter));
  const b: DueBuckets = { fee: pick(all.fee), late: pick(all.late), week: pick(all.week), rest: pick(all.rest), next: pick(all.next), paid: pick(all.paid) };
  const answer = dueAnswer(all);
  const weekDue = sumOf(all.week) + sumOf(all.fee.filter(d => d.days <= 7));

  let i = 0;
  const row = (d: BillDue, loud: Loud, lines: string[]) => <DeadRow key={d.key} d={d} loud={loud} lines={lines} i={i++} onPaid={onPaid} onOpen={onOpen} />;
  const daysLate = (d: BillDue) => -daysBetween(today, fromDayKey(d.due));
  const lateLine = (d: BillDue) => {
    const n = daysLate(d);
    const passed = d.bill.payBy && d.bill.payBy <= d.due ? `Pay by date passed ${shortDay(d.bill.payBy)}` : '';
    return [passed || `Was due ${shortDay(d.orig || d.due)}`, `${plural(n, 'day')} late`];
  };
  const byDay = (list: BillDue[]) => {
    const days: Array<[string, BillDue[]]> = [];
    for (const d of list) {
      const last = days[days.length - 1];
      if (last && last[0] === d.due) last[1].push(d);
      else days.push([d.due, [d]]);
    }
    return days;
  };
  const monthName = today.toLocaleDateString([], { month: 'long' });
  const nextName = new Date(today.getFullYear(), today.getMonth() + 1, 1).toLocaleDateString([], { month: 'long' });
  const nothingOpen = !b.fee.length && !b.late.length && !b.week.length && !b.rest.length && !b.next.length;

  return (
    <div className="mnx-due">
      <NewChips
        label="How to see Due"
        value={view}
        onChange={setView}
        options={[['list', 'List'], ['calendar', 'Calendar'], ['checkoff', 'Check off the month']]}
        extra={
          view === 'list' && filters.length > 2 ? (
            <div className="mnx-filters" role="group" aria-label="Show only">
              {filters.map(([id, text]) => (
                <button key={id} type="button" aria-pressed={filter === id} className={`mnx-filter${filter === id ? ' is-on' : ''}`} onClick={() => setFilter(id)}>{text}</button>
              ))}
            </div>
          ) : null
        }
      />
      <NewAnswer main={answer.main} loud={answer.loud} sub={`${money(weekDue) || '$0'} due this week · ${cashText} on hand`} />
      <MoneyAlerts where="money" />
      {view === 'calendar' ? <div className="mnx-classic-wrap">{calendar}</div> : null}
      {view === 'checkoff' ? (
        <div className="mnx-classic-wrap">
          {checkoffGrouped ? (
            <div className="mnx-filters" role="group" aria-label="Order the month">
              <button type="button" aria-pressed={!grouped} className={`mnx-filter${!grouped ? ' is-on' : ''}`} onClick={() => setGrouped(false)}>By date</button>
              <button type="button" aria-pressed={grouped} className={`mnx-filter${grouped ? ' is-on' : ''}`} onClick={() => setGrouped(true)}>By kind</button>
            </div>
          ) : null}
          {grouped && checkoffGrouped ? checkoffGrouped : checkoff}
        </div>
      ) : null}
      {view === 'list' ? (
        <div className={`mnx-due-cols${rail ? ' has-rail' : ''}`}>
          <div className="mnx-due-main">
            {b.fee.length ? (
              <Group foldKey="due|fee" title="Pay by these dates to skip a fee" total={sumOf(b.fee)} tone="loud" count={b.fee.length}>
                {b.fee.map(d => row(d, d.days <= 7 ? 'hot' : 'soon', [
                  `Was due ${shortDay(d.orig!)} · held till its Pay by date`,
                  d.days === 0 ? 'Last day today · then a late fee or suspension' : `${plural(d.days, 'day')} left · then a late fee or suspension`,
                ]))}
              </Group>
            ) : null}
            {b.late.length ? (
              <Group foldKey="due|late" title="Late" total={sumOf(b.late)} tone="loud" count={b.late.length}>
                {b.late.map(d => row(d, d.bill.nonCritical ? 'soft' : 'late', lateLine(d)))}
              </Group>
            ) : null}
            {b.week.length ? (
              <Group foldKey="due|week" title="This week" total={sumOf(b.week)} tone="warm" count={b.week.length}>
                {byDay(b.week).flatMap(([day, list]) => [
                  <li key={`d${day}`} className="mnx-dayhead">{day === dayKey(today) ? 'Today' : fromDayKey(day).toLocaleDateString([], { weekday: 'long', month: 'short', day: 'numeric' })}</li>,
                  ...list.map(d => row(d, 'soon', [d.editNote || ''].filter(Boolean))),
                ])}
              </Group>
            ) : null}
            {b.rest.length ? (
              <Group foldKey="due|rest" title={`Rest of ${monthName}`} total={sumOf(b.rest)} count={b.rest.length} startOpen={b.rest.length <= 6}>
                {b.rest.map(d => row(d, 'normal', [shortDay(d.due)]))}
              </Group>
            ) : null}
            {b.next.length ? (
              <Group foldKey="due|next" title={`Early ${nextName}`} total={sumOf(b.next)} count={b.next.length} startOpen={false}>
                {b.next.map(d => row(d, 'normal', [shortDay(d.due)]))}
              </Group>
            ) : null}
            {nothingOpen ? <p className="mnx-empty">{filter === 'all' ? 'Nothing to pay right now.' : 'Nothing of this kind to pay right now.'}</p> : null}
            {b.paid.length ? (
              <Group foldKey="due|paid" title="✓ Paid this month" total={sumOf(b.paid)} tone="done" count={b.paid.length} startOpen={false}>
                {b.paid.map((d, n) => (
                  <DeadRow key={d.key} d={d} loud="done" lines={[`Paid ${new Date(paidAt[d.key]).toLocaleDateString([], { month: 'short', day: 'numeric' })}`]} i={n} onPaid={onPaid} onOpen={onOpen} done paidOn={paidAt[d.key]} />
                ))}
              </Group>
            ) : null}
          </div>
          {rail ? <aside className="mnx-due-rail">{rail}</aside> : null}
        </div>
      ) : null}
      {after ? <div className="mnx-after">{after}</div> : null}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Plan: will it cover?
// ---------------------------------------------------------------------------

export function coverText(onHand: number | undefined, due: number): { main: string; loud?: string; left?: number } {
  if (onHand === undefined) return { main: 'Cash on hand isn’t in the sheet yet,', loud: 'so I can’t tell.' };
  const left = onHand - due;
  if (left >= 0) return { main: 'Yes,', loud: `with ${money(left) || '$0'} to spare this week.`, left };
  return { main: 'Not yet:', loud: `${money(-left)} short this week.`, left };
}

export function CoverRail({ onHand, onHandText, due, nextIn, tools, foldKey = 'cover' }: { onHand?: number; onHandText: string; due: number; nextIn?: { day: string; amount?: number; source: string }; tools: Array<{ label: string; onClick: () => void }>; foldKey?: string }) {
  const c = coverText(onHand, due);
  const top = Math.max(onHand || 0, due, 1);
  const pct = (n: number) => `${Math.max(2, Math.min(100, (n / top) * 100))}%`;
  const [open, setOpen] = useRememberedOpen(foldKey, true);
  return (
    <div className={`mnx-rail${open ? '' : ' is-shut'}`}>
      <button type="button" className="mnx-rail-q" aria-expanded={open} onClick={() => setOpen(!open)}>
        <i className={`mnx-grp-chev${open ? ' is-open' : ''}`} aria-hidden="true">›</i>
        <span>Will this week’s cash cover it?</span>
        {!open && c.left !== undefined ? <b className={c.left < 0 ? 'is-short' : 'is-ok'}>{c.left < 0 ? `${money(-c.left)} short` : `${money(c.left) || '$0'} left`}</b> : null}
      </button>
      {open ? (
      <>
      <div className="mnx-cov">
        <div><small>On hand</small><span className="mnx-bar"><i style={{ width: pct(onHand || 0) }} /></span><b>{onHandText}</b></div>
        <div className="is-due"><small>Due + late</small><span className="mnx-bar"><i style={{ width: pct(due) }} /></span><b>{money(due) || '$0'}</b></div>
        {c.left !== undefined ? (
          <div className={c.left >= 0 ? 'is-ok' : 'is-short'}><small>{c.left >= 0 ? 'Left after' : 'Short by'}</small><span className="mnx-bar"><i style={{ width: pct(Math.abs(c.left)) }} /></span><b>{money(Math.abs(c.left)) || '$0'}</b></div>
        ) : null}
      </div>
      <p className="mnx-rail-a">
        {c.main} {c.loud}
        {nextIn ? ` Next money in: ${nextIn.source}${nextIn.amount ? ` ${money(nextIn.amount)}` : ''}, ${weekday(nextIn.day)} ${shortDay(nextIn.day)}.` : ''}
      </p>
      {tools.length ? (
        <div className="mnx-tools">
          {tools.map(t => (
            <button key={t.label} type="button" className="mnx-tool" onClick={t.onClick}>
              <span>{t.label}</span>
              <i aria-hidden="true">›</i>
            </button>
          ))}
        </div>
      ) : null}
      </>
      ) : null}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Owed / Accounts: figure tiles
// ---------------------------------------------------------------------------

export function FigureTiles({ tiles }: { tiles: Array<{ label: string; value: string; note?: string; hot?: boolean; onClick?: () => void }> }) {
  return (
    <div className="mnx-tiles">
      {tiles.map((t, i) => {
        const body = (
          <>
            <small>{t.label}</small>
            <b>{t.value || '—'}</b>
            {t.note ? <span>{t.note}</span> : null}
          </>
        );
        return t.onClick ? (
          <button key={t.label} type="button" className={`mnx-tile${t.hot ? ' is-hot' : ''}`} style={{ '--i': i } as CSSProperties} onClick={t.onClick}>{body}</button>
        ) : (
          <div key={t.label} className={`mnx-tile${t.hot ? ' is-hot' : ''}`} style={{ '--i': i } as CSSProperties}>{body}</div>
        );
      })}
    </div>
  );
}

// ---------------------------------------------------------------------------
// At a glance: the summary pop-out when Money opens (Randy, Dec 26: big summary out of the page, into a
// dismissable pop-up). Shown each time the Money page opens in the new look; "At a glance" in the tab row reopens it.
// ---------------------------------------------------------------------------

export function MoneyGlance({
  buckets,
  cashText,
  cover,
  owedText,
  onSeeDue,
  onOpen,
  onClose,
}: {
  buckets: DueBuckets;
  cashText: string;
  cover: { main: string; loud?: string; left?: number };
  owedText: string;
  onSeeDue: () => void;
  onOpen: (key: string) => void;
  onClose: () => void;
}) {
  const answer = dueAnswer(buckets);
  const feeSoon = buckets.fee.filter(d => d.days <= 7);
  const weekDue = sumOf(buckets.week) + sumOf(feeSoon);
  const loudest = [...buckets.fee, ...buckets.late].slice(0, 4);
  const tiles: Array<{ label: string; value: string; note?: string; hot?: boolean }> = [
    { label: 'Late', value: `${buckets.late.length}`, note: money(sumOf(buckets.late)) || '$0', hot: buckets.late.length > 0 },
    { label: 'Fee deadlines', value: `${buckets.fee.length}`, note: buckets.fee[0] ? (buckets.fee[0].days === 0 ? 'first one today' : `first in ${plural(buckets.fee[0].days, 'day')}`) : 'none', hot: feeSoon.length > 0 },
    { label: 'Due this week', value: money(weekDue) || '$0' },
    { label: 'On hand', value: cashText },
    { label: cover.left !== undefined && cover.left < 0 ? 'Short this week' : 'Left after this week', value: cover.left === undefined ? '—' : money(Math.abs(cover.left)) || '$0', hot: cover.left !== undefined && cover.left < 0 },
    { label: 'Owed in all', value: owedText },
  ];
  return (
    <Dialog label="Money at a glance" onClose={onClose} className="mnx-glance" backClassName="mnx-glance-back">
      <div className="mnx-gl-head">
        <b className="mnx-gl-title">Money at a glance</b>
        <small className="mnx-gl-date">{new Date().toLocaleDateString([], { weekday: 'long', month: 'short', day: 'numeric' })}</small>
        <button type="button" className="mnx-gl-x" aria-label="Close" onClick={onClose}>✕</button>
      </div>
      <p className="mnx-gl-ans">
        {answer.main}
        {answer.loud ? <em> {answer.loud}</em> : null}
      </p>
      <div className="mnx-gl-tiles">
        {tiles.map((t, i) => (
          <div key={t.label} className={`mnx-gl-tile${t.hot ? ' is-hot' : ''}`} style={{ '--i': i } as CSSProperties}>
            <small>{t.label}</small>
            <b>{t.value}</b>
            {t.note ? <span>{t.note}</span> : null}
          </div>
        ))}
      </div>
      {loudest.length ? (
        <div className="mnx-gl-list">
          <small className="mnx-gl-h">Pay these first</small>
          {loudest.map(d => (
            <button key={d.key} type="button" className="mnx-gl-row" onClick={() => (onClose(), onOpen(d.key))}>
              <span className="mnx-gl-n">{d.bill.name}</span>
              <span className="mnx-gl-m">{isHeld(d) ? (d.days === 0 ? 'fee after today' : `fee in ${plural(d.days, 'day')}`) : `${plural(-d.days, 'day')} late`}</span>
              <b>{money(d.bill.amount) || '?'}</b>
            </button>
          ))}
          {buckets.fee.length + buckets.late.length > loudest.length ? <small className="mnx-gl-more">+{buckets.fee.length + buckets.late.length - loudest.length} more in Due</small> : null}
        </div>
      ) : null}
      <div className="mnx-gl-foot">
        <button type="button" className="sk-btn is-prominent" data-autofocus onClick={() => (onClose(), onSeeDue())}>See what’s due</button>
        <button type="button" className="sk-btn is-small mnx-gl-close" onClick={onClose}>Close</button>
      </div>
    </Dialog>
  );
}
