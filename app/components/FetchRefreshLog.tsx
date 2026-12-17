/**
 * Money › Summary › Fetching Refresh: a running log of balance checks (cards, pay later). Each check is
 * its own card: kind of check and how many accounts are settled, then one line per account;
 * tapping a row opens its full payment note. New checks add entries, never replace (lib/refreshLog.ts).
 */
import { useState } from 'react';
import { Icon, type IconName } from '../sticker/Icon';
import { addRefreshEntry, STATUS_LABEL, useRefreshLogTimed, type RefreshEntry, type RefreshRow, type RefreshStatus } from '../../lib/refreshLog';

const pad = (n: number) => String(n).padStart(2, '0');
const keyOf = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const todayKey = () => keyOf(new Date());
const dateOf = (d: string) => {
  const [y, m, day] = d.split('-').map(Number);
  return new Date(y, (m || 1) - 1, day || 1);
};
const dayLabel = (d: string) => dateOf(d).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' });
const shortDay = (d: string) => dateOf(d).toLocaleDateString([], { month: 'short', day: 'numeric' });
function dayName(d: string) {
  const y = new Date();
  y.setDate(y.getDate() - 1);
  if (d === todayKey()) return 'Today';
  if (d === keyOf(y)) return 'Yesterday';
  return dateOf(d).toLocaleDateString([], { weekday: 'long' });
}
const timeOf = (at: string) => {
  const t = new Date(at);
  return Number.isNaN(t.getTime()) ? '' : t.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
};

/** The title often starts with its own date ("Dec 17 · …"); the card already shows the date. */
const cleanTitle = (t: string) => t.replace(/^[A-Z][a-z]{2,8}\.? \d{1,2}\s*[·•\-–]\s*/, '') || t;

type Kind = 'paylater' | 'cards' | 'manual' | 'other';
const KIND: Record<Kind, { label: string; icon: IconName }> = {
  paylater: { label: 'Pay later check', icon: 'clock' },
  cards: { label: 'Card check', icon: 'wallet' },
  manual: { label: 'Your note', icon: 'pencil' },
  other: { label: 'Balance check', icon: 'refresh' },
};
function kindOf(e: RefreshEntry): Kind {
  const s = `${e.by || ''} ${e.title}`;
  if (/pay ?later|klarna|affirm|afterpay|\bzip\b|sezzle/i.test(s)) return 'paylater';
  if (/card|capital one|concora|credit/i.test(s)) return 'cards';
  if (e.by && !/claude/i.test(e.by)) return 'manual';
  return 'other';
}
/** "Claude · pay later check" → "Claude" */
const whoOf = (by?: string) => (by ? by.split('·')[0].trim() : '');

type Tone = 'good' | 'wait' | 'bad' | 'info';
const toneOf = (s?: RefreshStatus): Tone =>
  s === 'settled' ? 'good' : s === 'held' ? 'wait' : s === 'info' || !s ? 'info' : 'bad';

function tally(rows: RefreshRow[] = []) {
  const t = { good: 0, wait: 0, bad: 0, info: 0 };
  rows.forEach(r => t[toneOf(r.status)]++);
  return t;
}


/** Text that runs long shows one line and a More / Less tap. */
function Clamp({ text, limit }: { text: string; limit: number }) {
  const [open, setOpen] = useState(false);
  const long = text.length > limit;
  return (
    <p className={`frl-found${long && !open ? ' is-shut' : ''}`}>
      <span>{text}</span>
      {long ? (
        <button type="button" className="frl-more" onClick={() => setOpen(o => !o)} aria-expanded={open}>
          {open ? 'Less' : 'More'}
        </button>
      ) : null}
    </p>
  );
}

/** One account on one line; tap it to read the full payment note. */
function Row({ r }: { r: RefreshRow }) {
  const [open, setOpen] = useState(false);
  const tone = toneOf(r.status);
  const cells = (
    <>
      <span className="frl-c-name">{r.name}</span>
      <span className="frl-c-num" data-l="Balance">{r.bal || '—'}</span>
      <span className="frl-c-num" data-l="Available">{r.avail || '—'}</span>
      <span className="frl-c-num" data-l="Next due">{r.due || '—'}</span>
      <span className="frl-c-status">{r.status ? <span className={`frl-chip tone-${tone}`}>{STATUS_LABEL[r.status]}</span> : null}</span>
      <span className="frl-c-note">{r.payment || ''}</span>
    </>
  );
  return (
    <div className={`frl-row tone-${tone}${open ? ' is-open' : ''}`}>
      {r.payment ? (
        <button type="button" className="frl-row-main" onClick={() => setOpen(o => !o)} aria-expanded={open}>
          {cells}
        </button>
      ) : (
        <div className="frl-row-main">{cells}</div>
      )}
      {open && r.payment ? <p className="frl-row-note">{r.payment}</p> : null}
    </div>
  );
}

/** Solid count pills for the card header. */
function Counts({ rows }: { rows?: RefreshRow[] }) {
  if (!rows?.length) return null;
  const t = tally(rows);
  return (
    <span className="frl-counts">
      {t.good ? <span className="frl-count tone-good">{t.good} settled</span> : null}
      {t.wait ? <span className="frl-count tone-wait">{t.wait} waiting</span> : null}
      {t.bad ? <span className="frl-count tone-bad">{t.bad} need{t.bad === 1 ? 's' : ''} a look</span> : null}
      {!t.good && !t.wait && !t.bad ? <span className="frl-count tone-info">{rows.length} checked</span> : null}
    </span>
  );
}

function Entry({ e, at, startOpen }: { e: RefreshEntry; at: string; startOpen: boolean }) {
  const [open, setOpen] = useState(startOpen);
  const [showChanges, setShowChanges] = useState(false);
  const kind = kindOf(e);
  const who = whoOf(e.by);
  const time = timeOf(at);
  const n = e.changes?.length || 0;
  const bodyId = `frl-b-${e.id}`;
  return (
    <article className={`frl-card kind-${kind}${open ? ' is-open' : ''}`}>
      <button type="button" className="frl-head" onClick={() => setOpen(o => !o)} aria-expanded={open} aria-controls={bodyId}>
        <Icon name="chevron" size={14} className="frl-chev" />
        <span className="frl-kind">
          <Icon name={KIND[kind].icon} size={12} />
          {KIND[kind].label}
        </span>
        <span className="frl-title">{cleanTitle(e.title)}</span>
        <span className="frl-sub">{[who, time].filter(Boolean).join(' · ')}</span>
        <Counts rows={e.rows} />
      </button>
      {open ? (
        <div className="frl-body" id={bodyId}>
          {e.summary ? <Clamp text={e.summary} limit={160} /> : null}
          {e.rows?.length ? (
            <div className="frl-rows">
              <div className="frl-rows-head" aria-hidden>
                <span>Account</span>
                <span>Balance</span>
                <span>Available</span>
                <span>Next due</span>
                <span>Status</span>
                <span>Latest payment · tap a row to read it all</span>
              </div>
              {e.rows.map((r, i) => (
                <Row key={`${r.name}-${i}`} r={r} />
              ))}
            </div>
          ) : null}
          {n ? (
            <div className="frl-changes">
              <button type="button" className="frl-changes-btn" onClick={() => setShowChanges(s => !s)} aria-expanded={showChanges}>
                <Icon name="checks" size={13} />
                {n} {n === 1 ? 'change' : 'changes'} made on Life Hub
                <Icon name="chevron" size={12} className={`frl-chev${showChanges ? ' is-on' : ''}`} />
              </button>
              {showChanges ? (
                <ul>
                  {e.changes!.map((x, i) => (
                    <li key={i}>{x}</li>
                  ))}
                </ul>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}
    </article>
  );
}

function AddEntry({ onDone }: { onDone: () => void }) {
  const [title, setTitle] = useState('');
  const [date, setDate] = useState(todayKey());
  const [summary, setSummary] = useState('');
  const [changes, setChanges] = useState('');
  const save = () => {
    if (!title.trim()) return;
    addRefreshEntry({
      title: title.trim(),
      date,
      by: 'Randy',
      summary: summary.trim() || undefined,
      changes: changes.split('\n').map(s => s.trim()).filter(Boolean),
    });
    onDone();
  };
  return (
    <div className="frl-add">
      <label>
        <span>Title</span>
        <input value={title} onChange={e => setTitle(e.target.value)} placeholder="Pay later status" />
      </label>
      <label>
        <span>Date</span>
        <input type="date" value={date} onChange={e => setDate(e.target.value)} />
      </label>
      <label className="is-wide">
        <span>What was found</span>
        <textarea rows={2} value={summary} onChange={e => setSummary(e.target.value)} />
      </label>
      <label className="is-wide">
        <span>What changed (one per line)</span>
        <textarea rows={3} value={changes} onChange={e => setChanges(e.target.value)} />
      </label>
      <div className="frl-add-actions">
        <button type="button" className="sk-btn is-small" onClick={save} disabled={!title.trim()}>Add to log</button>
        <button type="button" className="sk-btn is-small is-quiet" onClick={onDone}>Cancel</button>
      </div>
    </div>
  );
}

export function FetchRefreshLog() {
  const log = useRefreshLogTimed();
  const [adding, setAdding] = useState(false);
  const last = log[0]?.entry;
  const days: Array<{ date: string; items: typeof log }> = [];
  for (const x of log) {
    const g = days[days.length - 1];
    if (g && g.date === x.entry.date) g.items.push(x);
    else days.push({ date: x.entry.date, items: [x] });
  }
  return (
    <details className="skm-fold mg mg-fold frl" aria-label="Fetching Refresh log">
      <summary className="mg-head">
        <Icon name="chevron" className="skm-fchev mg-chev" />
        <span className="skm-ftitle">Fetching Refresh</span>
        <span className="sk-sec skm-fmeta">
          {last ? `${log.length} ${log.length === 1 ? 'check' : 'checks'} · last ${dayLabel(last.date)}` : 'no checks logged yet'}
        </span>
      </summary>
      <div className="skm-fbody frl-list">
        <div className="frl-top">
          <p className="frl-hint">Card and pay later checks, newest first. Each check adds its own entry.</p>
          {adding ? null : (
            <button type="button" className="sk-btn is-small frl-add-btn" onClick={() => setAdding(true)}>
              <Icon name="plus" size={13} /> Add entry
            </button>
          )}
        </div>
        {adding ? <AddEntry onDone={() => setAdding(false)} /> : null}
        {days.map(g => (
          <section key={g.date} className="frl-day" aria-label={dayLabel(g.date)}>
            <h4 className="frl-day-name">
              {dayName(g.date)} <span>{shortDay(g.date)}</span>
            </h4>
            {g.items.map(x => (
              <Entry key={x.entry.id} e={x.entry} at={x.at} startOpen={x === log[0]} />
            ))}
          </section>
        ))}
      </div>
    </details>
  );
}
