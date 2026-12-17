/**
 * Money › Summary › Fetching Refresh: a running log of balance checks (cards, pay later). Each check is
 * its own card: what kind of check it was, how many accounts are settled, then one tile per account
 * with the long notes tucked behind a tap. New checks add entries, never replace (lib/refreshLog.ts).
 */
import { useState, type ReactNode } from 'react';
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

/** Text that runs long shows two lines and a More / Less tap. */
function Clamp({ text, limit, className }: { text: string; limit: number; className?: string }) {
  const [open, setOpen] = useState(false);
  const long = text.length > limit;
  return (
    <div className={`frl-clamp${className ? ` ${className}` : ''}${long && !open ? ' is-shut' : ''}`}>
      <p>{text}</p>
      {long ? (
        <button type="button" className="frl-more" onClick={() => setOpen(o => !o)} aria-expanded={open}>
          {open ? 'Less' : 'More'}
        </button>
      ) : null}
    </div>
  );
}

function Fig({ label, value }: { label: string; value?: string }) {
  return (
    <div className="frl-fig">
      <span>{label}</span>
      <b className={value ? undefined : 'is-none'}>{value || '—'}</b>
    </div>
  );
}

function Tile({ r }: { r: RefreshRow }) {
  const tone = toneOf(r.status);
  return (
    <div className={`frl-tile tone-${tone}`}>
      <div className="frl-tile-top">
        <span className="frl-tile-name">{r.name}</span>
        {r.status ? <span className={`frl-chip tone-${tone}`}>{STATUS_LABEL[r.status]}</span> : null}
      </div>
      <div className="frl-figs">
        <Fig label="Balance" value={r.bal} />
        <Fig label="Available" value={r.avail} />
        <Fig label="Next due" value={r.due} />
      </div>
      {r.payment ? <Clamp text={r.payment} limit={110} className="frl-note" /> : null}
    </div>
  );
}

/** One dot per account, coloured by how it stands, then the count in words. */
function Health({ rows }: { rows?: RefreshRow[] }) {
  if (!rows?.length) return null;
  const t = tally(rows);
  const words = [
    t.good ? `${t.good} settled` : '',
    t.wait ? `${t.wait} waiting` : '',
    t.bad ? `${t.bad} need${t.bad === 1 ? 's' : ''} a look` : '',
  ].filter(Boolean);
  return (
    <span className="frl-health" aria-label={words.join(', ') || `${rows.length} checked`}>
      <span className="frl-dots" aria-hidden>
        {rows.map((r, i) => (
          <i key={i} className={`tone-${toneOf(r.status)}`} />
        ))}
      </span>
      <span className="frl-health-txt">{words.length ? words.join(' · ') : `${rows.length} checked`}</span>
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
        <span className="frl-kicon" aria-hidden>
          <Icon name={KIND[kind].icon} size={16} />
        </span>
        <span className="frl-head-main">
          <span className="frl-title">{cleanTitle(e.title)}</span>
          <span className="frl-sub">
            <span className="frl-kind">{KIND[kind].label}</span>
            {who ? <span>by {who}</span> : null}
            {time ? <span>{time}</span> : null}
          </span>
        </span>
        <Health rows={e.rows} />
        <Icon name="chevron" size={15} className="frl-chev" />
      </button>
      <div className="frl-reveal" id={bodyId}>
        <div className="frl-reveal-in">
          <div className="frl-body">
            {e.summary ? (
              <div className="frl-found">
                <span className="frl-label">What was found</span>
                <Clamp text={e.summary} limit={220} />
              </div>
            ) : null}
            {e.rows?.length ? (
              <div className="frl-tiles">
                {e.rows.map((r, i) => (
                  <Tile key={`${r.name}-${i}`} r={r} />
                ))}
              </div>
            ) : null}
            {n ? (
              <div className={`frl-changes${showChanges ? ' is-open' : ''}`}>
                <button type="button" className="frl-changes-btn" onClick={() => setShowChanges(s => !s)} aria-expanded={showChanges}>
                  <Icon name="checks" size={14} />
                  <span>
                    {n} {n === 1 ? 'change' : 'changes'} made on Life Hub
                  </span>
                  <Icon name="chevron" size={13} className="frl-chev" />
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
        </div>
      </div>
    </article>
  );
}

function Day({ date, children }: { date: string; children: ReactNode }) {
  const d = dateOf(date);
  return (
    <section className="frl-day" aria-label={dayLabel(date)}>
      <div className="frl-day-mark">
        <b>{d.getDate()}</b>
        <span>{d.toLocaleDateString([], { month: 'short' })}</span>
      </div>
      <div className="frl-day-items">
        <div className="frl-day-name">
          {dayName(date)} <span>· {shortDay(date)}</span>
        </div>
        {children}
      </div>
    </section>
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
          <p className="frl-hint">Every balance check on your cards and pay laters, newest first. A new check adds its own entry; nothing gets replaced.</p>
          {adding ? null : (
            <button type="button" className="sk-btn is-small frl-add-btn" onClick={() => setAdding(true)}>
              <Icon name="plus" size={13} /> Add entry
            </button>
          )}
        </div>
        {adding ? <AddEntry onDone={() => setAdding(false)} /> : null}
        {days.map(g => (
          <Day key={g.date} date={g.date}>
            {g.items.map(x => (
              <Entry key={x.entry.id} e={x.entry} at={x.at} startOpen={x === log[0]} />
            ))}
          </Day>
        ))}
      </div>
    </details>
  );
}
