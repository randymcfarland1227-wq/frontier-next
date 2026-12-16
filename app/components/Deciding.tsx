'use client';

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { BrandMark } from './BrandLogo';
import { Icon } from '../sticker/Icon';
import { useMoneyMeta, type MetaEntry, type MoneyMeta } from '../../lib/moneyMeta';
import { dayKey, fromDayKey, money, type BillDue } from '../../lib/schedule';
import {
  REMIND_DAYS, bringBack, cancelSub, decideIcs, decideKey, decisions, decisionsDue, keepSub, loadDecidePopped, remindOn, reopenSub, saveDecidePopped, type DueDecision,
} from '../../lib/subDeciding';
import './deciding.css';

const longDay = (k: string) => fromDayKey(k).toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' });
const shortDay = (k: string) => fromDayKey(k).toLocaleDateString([], { month: 'short', day: 'numeric' });
const monthOf = (ym: string) => new Date(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)) - 1, 1).toLocaleDateString([], { month: 'long' });
const inDays = (n: number) => (n === 0 ? 'today' : n === 1 ? 'tomorrow' : `in ${n} days`);

/** Save a calendar file so the phone itself alerts him, even with Life Hub closed. */
export function saveDecideReminder(name: string, renewal: BillDue): boolean {
  const ics = decideIcs(name, renewal);
  if (!ics) return false;
  const url = URL.createObjectURL(new Blob([ics], { type: 'text/calendar' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `Decide ${name.replace(/[^\w ]+/g, '').trim() || 'subscription'}.ics`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return true;
}

/** The small "Deciding" chip on a subscription row, with when the reminder starts. */
export function DecidingChip({ renewal }: { renewal?: BillDue }) {
  const on = renewal ? remindOn(renewal.due) : undefined;
  const now = on !== undefined && on <= dayKey(new Date());
  return (
    <span className={`dc-chip${now ? ' is-now' : ''}`} title={renewal ? `Reminds you ${REMIND_DAYS} days before it renews on ${longDay(renewal.due)}` : 'No renewal date found yet'}>
      <i aria-hidden="true" />
      Deciding
      {on && !now ? <small>· reminder {shortDay(on)}</small> : null}
    </span>
  );
}

/** Days left before the renewal, as a ring that empties. */
function DaysRing({ days }: { days: number }) {
  const r = 21;
  const c = 2 * Math.PI * r;
  const left = Math.max(0, Math.min(REMIND_DAYS, days)) / REMIND_DAYS;
  return (
    <span className={`dc-ring${days <= 1 ? ' is-close' : ''}`} aria-hidden="true">
      <svg viewBox="0 0 50 50" width="50" height="50">
        <circle cx="25" cy="25" r={r} className="dc-ring-track" />
        <circle cx="25" cy="25" r={r} className="dc-ring-fill" style={{ strokeDasharray: c, strokeDashoffset: c * (1 - left) }} />
      </svg>
      <b>{days}</b>
      <small>{days === 1 ? 'day' : 'days'}</small>
    </span>
  );
}

type Done = { name: string; kind: 'kept' | 'cancelled'; entry: MetaEntry };

/** One subscription to decide on: when it renews, and Keep it / Cancel it. */
function DecideRow({ d, onDone }: { d: DueDecision; onDone: (x: Done) => void }) {
  return (
    <li className="dc-row">
      <DaysRing days={d.days} />
      <span className="dc-what">
        <span className="dc-name"><BrandMark name={d.name} size={18} />{d.name}</span>
        <small>
          Renews {inDays(d.days)} · {longDay(d.renewal.due)}
          {d.renewal.bill.amount ? <> · <b>{money(d.renewal.bill.amount)}</b></> : null}
        </small>
      </span>
      <span className="dc-btns">
        <button type="button" className="dc-keep" onClick={() => { keepSub(d.name); onDone({ name: d.name, kind: 'kept', entry: d.entry }); }}>
          <Icon name="check" size={15} />Keep it
        </button>
        <button type="button" className="dc-cancel" onClick={() => { cancelSub(d.name, d.renewal, d.entry); onDone({ name: d.name, kind: 'cancelled', entry: d.entry }); }}>
          <Icon name="close" size={15} />Cancel it
        </button>
      </span>
    </li>
  );
}

/** What just happened, with Undo. Cancelling here doesn't reach the company, so it says so. */
function DoneLine({ done, onUndo }: { done: Done; onUndo: () => void }) {
  return (
    <p className={`dc-done is-${done.kind}`} role="status">
      <Icon name={done.kind === 'kept' ? 'check' : 'folder'} size={14} />
      <span>
        {done.kind === 'kept'
          ? <><b>{done.name}</b> stays. The Deciding mark is off.</>
          : <><b>{done.name}</b> is archived. Cancel it with the company too, if you haven’t.</>}
      </span>
      <button type="button" className="dc-undo" onClick={onUndo}>Undo</button>
    </p>
  );
}

/** Undo the last answer: a keep puts the mark back on, a cancel brings the subscription back. */
function useDone(meta: MoneyMeta) {
  const [done, setDone] = useState<Done | null>(null);
  const undoIt = (d: Done) => {
    const now = meta[decideKey(d.name)];
    if (d.kind === 'cancelled' && now?.decide === 'cancelled') bringBack(d.name, now);
    else if (d.kind === 'kept') reopenSub(d.name);
    setDone(null);
  };
  return { done, setDone, undoIt };
}

/** Top of Money › Subscriptions while a marked one renews within five days. */
export function DecideBanner({ dues }: { dues: BillDue[] }) {
  const { meta } = useMoneyMeta();
  const { done, setDone, undoIt } = useDone(meta);
  const due = decisionsDue(meta, dues);
  if (!due.length && !done) return null;
  return (
    <section className="dc-panel is-inline" aria-label="Deciding: keep or cancel">
      {due.length ? (
        <header className="dc-head">
          <span className="dc-eyebrow"><Icon name="clock" size={12} />Deciding</span>
          <h3>Keep or cancel?</h3>
          <p>{due.length === 1 ? '1 subscription you weren’t sure about renews' : `${due.length} subscriptions you weren’t sure about renew`} in the next {REMIND_DAYS} days.</p>
        </header>
      ) : null}
      {due.length ? <ul className="dc-list">{due.map(d => <DecideRow key={d.key} d={d} onDone={setDone} />)}</ul> : null}
      {done ? <DoneLine done={done} onUndo={() => undoIt(done)} /> : null}
    </section>
  );
}

/** Home: pops up once a day while a marked subscription renews within five days. */
export function DecidingReminder({ dues }: { dues: BillDue[] }) {
  const { meta } = useMoneyMeta();
  const { done, setDone, undoIt } = useDone(meta);
  const [popped, setPopped] = useState(loadDecidePopped);
  const today = dayKey(new Date());
  const due = decisionsDue(meta, dues);
  // Stays open after the last answer ("All decided") until he closes it.
  const [opened, setOpened] = useState(false);
  if (popped !== today && due.length > 0 && !opened) setOpened(true);
  const shouldOpen = popped !== today && opened;
  const close = () => { saveDecidePopped(today); setPopped(today); setOpened(false); };
  const okRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!shouldOpen) return;
    okRef.current?.focus();
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  });
  const host = shouldOpen && typeof document !== 'undefined' ? document.querySelector('.sk-app') || document.body : null;
  if (!host) return null;
  return createPortal(
    <div className="dc-pop" role="dialog" aria-modal="true" aria-label="Deciding: keep or cancel">
      <button type="button" className="dc-scrim" aria-label="Close" onClick={close} />
      <section className="dc-panel is-popup">
        <header className="dc-head">
          <span className="dc-eyebrow"><Icon name="clock" size={12} />Deciding</span>
          <h3>{due.length ? 'Keep or cancel?' : 'All decided'}</h3>
          <p>{due.length ? `${due.length === 1 ? 'A subscription you marked renews' : `${due.length} subscriptions you marked renew`} soon. Pick one answer for each.` : 'Nothing left to decide for now.'}</p>
        </header>
        {due.length ? <ul className="dc-list">{due.map(d => <DecideRow key={d.key} d={d} onDone={setDone} />)}</ul> : null}
        {done ? <DoneLine done={done} onUndo={() => undoIt(done)} /> : null}
        <button ref={okRef} type="button" className="dc-later" onClick={close}>{due.length ? 'Decide later' : 'Done'}</button>
        {due.length ? <p className="dc-note">Life Hub only keeps track. It doesn’t contact the company.</p> : null}
      </section>
    </div>,
    host,
  );
}

/** Bottom of Subscriptions: the ones cancelled from a Deciding reminder, with Bring back. */
export function ArchivedSubs() {
  const { meta } = useMoneyMeta();
  const [open, setOpen] = useState(false);
  const list = decisions(meta).filter(d => d.entry.decide === 'cancelled');
  if (!list.length) return null;
  return (
    <section className="dc-archive">
      <button type="button" className="dc-archive-head" aria-expanded={open} onClick={() => setOpen(v => !v)}>
        <Icon name="folder" size={14} />Archived<span className="dc-count">{list.length}</span>
        <Icon name="chevronDown" size={14} className={open ? 'dc-flip' : undefined} />
      </button>
      {open ? (
        <ul className="dc-archive-list">
          {list.map(({ key, entry }) => {
            const name = entry.name || key.slice(7);
            return (
              <li key={key}>
                <BrandMark name={name} size={16} />
                <span className="dc-archive-name">
                  {name}
                  <small>Cancelled {entry.decidedOn ? shortDay(entry.decidedOn) : ''}{entry.stopFrom ? ` · stops counting from ${monthOf(entry.stopFrom)}` : ''}</small>
                </span>
                <button type="button" className="dc-undo" onClick={() => bringBack(name, entry)}>Bring back</button>
              </li>
            );
          })}
        </ul>
      ) : null}
    </section>
  );
}
