/**
 * Money › Summary › Fetching Refresh: a running log of balance checks (cards, pay later). Each check is
 * its own card that says where things stand, then what is still open and what is done (accounts that
 * settled, and each change made on Life Hub). New checks add entries, never replace (lib/refreshLog.ts).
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


type Tone = 'good' | 'wait' | 'bad';
/** settled or just checked = done; credit held = waiting on the company; anything else = still open. */
const toneOf = (s?: RefreshStatus): Tone => (s === 'settled' || s === 'info' || !s ? 'good' : s === 'held' ? 'wait' : 'bad');

/** "Balance $218 · Available $100 · Next due $12 by 12/26", leaving out what wasn't read. */
const figs = (r: RefreshRow) =>
  [r.bal && `Balance ${r.bal}`, r.avail && `Available ${r.avail}`, r.due && `Next due ${r.due}`].filter(Boolean).join(' · ');

function Item({ r }: { r: RefreshRow }) {
  const tone = toneOf(r.status);
  const f = figs(r);
  return (
    <li className={`frl-item tone-${tone}`}>
      <span className="frl-mark" aria-hidden />
      <div>
        <div className="frl-line">
          <b>{r.name}</b>
          {r.status ? <span className="frl-state">{STATUS_LABEL[r.status]}</span> : null}
        </div>
        {f ? <div className="frl-figs">{f}</div> : null}
        {r.payment ? <p className="frl-note">{r.payment}</p> : null}
      </div>
    </li>
  );
}

function Entry({ e, at, startOpen }: { e: RefreshEntry; at: string; startOpen: boolean }) {
  const [open, setOpen] = useState(startOpen);
  const kind = kindOf(e);
  const rows = e.rows || [];
  const done = rows.filter(r => toneOf(r.status) === 'good');
  const left = rows.filter(r => toneOf(r.status) !== 'good');
  const changes = e.changes || [];
  const sub = [KIND[kind].label, timeOf(at), whoOf(e.by)].filter(Boolean).join(' · ');
  const bodyId = `frl-b-${e.id}`;
  return (
    <article className={`frl-card kind-${kind}${open ? ' is-open' : ''}`}>
      <button type="button" className="frl-head" onClick={() => setOpen(o => !o)} aria-expanded={open} aria-controls={bodyId}>
        <span className="frl-head-main">
          <span className="frl-title">{cleanTitle(e.title)}</span>
          <span className="frl-sub">{sub}</span>
        </span>
        {rows.length ? (
          <span className="frl-score">
            {done.length ? <span className="tone-good">{done.length} done</span> : null}
            {left.length ? <span className={left.some(r => toneOf(r.status) === 'bad') ? 'tone-bad' : 'tone-wait'}>{left.length} open</span> : null}
          </span>
        ) : null}
        <Icon name="chevron" size={13} className="frl-chev" />
      </button>
      {open ? (
        <div className="frl-body" id={bodyId}>
          {e.summary ? (
            <p className="frl-where">
              <b>Where things stand.</b> {e.summary}
            </p>
          ) : null}
          {rows.length || changes.length ? (
            <div className="frl-cols">
              {left.length ? (
                <section className="frl-col is-open">
                  <h5>Still open</h5>
                  <ul>
                    {left.map((r, i) => (
                      <Item key={`${r.name}-${i}`} r={r} />
                    ))}
                  </ul>
                </section>
              ) : null}
              {done.length || changes.length ? (
                <section className="frl-col is-done">
                  <h5>Done</h5>
                  <ul>
                    {done.map((r, i) => (
                      <Item key={`${r.name}-${i}`} r={r} />
                    ))}
                    {changes.map((x, i) => (
                      <li key={`c${i}`} className="frl-item tone-good">
                        <span className="frl-mark" aria-hidden />
                        <div>
                          <div className="frl-line">
                            <b>Updated on Life Hub</b>
                          </div>
                          <p className="frl-note">{x}</p>
                        </div>
                      </li>
                    ))}
                  </ul>
                </section>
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
          <p className="frl-hint">Card and pay later checks, newest first.</p>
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
