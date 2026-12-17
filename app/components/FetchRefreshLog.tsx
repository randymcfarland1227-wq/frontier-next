/**
 * Money › Summary › Fetching Refresh: a running log of balance checks (cards, pay later). Each check is
 * its own entry with what was found and what changed on Life Hub; new checks add entries, never replace.
 */
import { useState } from 'react';
import { Icon } from '../sticker/Icon';
import { addRefreshEntry, STATUS_LABEL, STEP_LABEL, stepOf, useRefreshLog, type RefreshEntry, type RefreshRow, type RefreshStatus } from '../../lib/refreshLog';

const dayLabel = (d: string) => {
  const [y, m, day] = d.split('-').map(Number);
  return new Date(y, (m || 1) - 1, day || 1).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' });
};
const todayKey = () => {
  const n = new Date();
  return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-${String(n.getDate()).padStart(2, '0')}`;
};

function Chip({ s }: { s?: RefreshStatus }) {
  if (!s) return null;
  return <span className={`frl-chip is-${s}`}>{STATUS_LABEL[s]}</span>;
}

function counts(e: RefreshEntry) {
  const rows = e.rows || [];
  const of = (k: string) => rows.filter(r => stepOf(r) === k).length;
  return { n: rows.length, done: of('done'), you: of('you'), waiting: of('waiting') };
}
/** The row's next step, said plainly: its own words, else the step's name. */
function Next({ r }: { r: RefreshRow }) {
  const st = stepOf(r);
  if (!st && !r.next) return <>—</>;
  return (
    <span className="frl-next">
      {st ? <span className={`frl-step is-${st}`}>{STEP_LABEL[st]}</span> : null}
      {r.next ? <span className="frl-next-text">{r.next}</span> : st === 'done' ? <span className="frl-next-text">Nothing to do</span> : null}
    </span>
  );
}

/** Which kind of check an entry is, from its title, for its colour edge. */
function kindOf(e: RefreshEntry): 'card' | 'later' | 'note' {
  const t = e.title.toLowerCase();
  if (/card/.test(t)) return 'card';
  if (/pay.?later|paylater|bnpl|afterpay|klarna|affirm|zip|sezzle/.test(t)) return 'later';
  return e.rows?.length ? 'later' : 'note';
}

function Entry({ e, open }: { e: RefreshEntry; open: boolean }) {
  const c = counts(e);
  return (
    <details className={`skm-fold mg mg-fold frl-entry is-${kindOf(e)}`} open={open}>
      <summary className="mg-head">
        <Icon name="chevron" className="skm-fchev mg-chev" />
        <span className="skm-ftitle">{e.title}</span>
        <span className="sk-sec skm-fmeta">
          {dayLabel(e.date)}
          {e.by ? ` · ${e.by}` : ''}
        </span>
        {c.n ? (
          <span className="frl-tally">
            {c.you ? <span className="frl-step is-you">{c.you} your move</span> : null}
            {c.waiting ? <span className="frl-step is-waiting">{c.waiting} waiting</span> : null}
            {c.done ? <span className="frl-step is-done">{c.done} done</span> : null}
          </span>
        ) : null}
      </summary>
      <div className="skm-fbody frl-body">
        {e.summary ? <p className="frl-summary">{e.summary}</p> : null}
        {e.rows?.length ? (
          <div className="frl-table-wrap">
            <table className="frl-table">
              <thead>
                <tr>
                  <th>Account</th>
                  <th>Next step</th>
                  <th>Balance</th>
                  <th>Available</th>
                  <th>Next due</th>
                  <th>Payment</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {e.rows.map((r, i) => (
                  <tr key={`${r.name}-${i}`} className={[r.status ? `is-${r.status}` : '', stepOf(r) ? `step-${stepOf(r)}` : ''].join(' ').trim() || undefined}>
                    <td className="frl-name">{r.name}</td>
                    <td className="frl-next-cell"><Next r={r} /></td>
                    <td>{r.bal || '—'}</td>
                    <td>{r.avail || '—'}</td>
                    <td>{r.due || '—'}</td>
                    <td className="frl-pay">{r.payment || '—'}</td>
                    <td><Chip s={r.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
        {e.changes?.length ? (
          <div className="frl-changes">
            <h4>Changed on Life Hub</h4>
            <ul>
              {e.changes.map((x, i) => (
                <li key={i}>{x}</li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>
    </details>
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
        <input value={title} onChange={e => setTitle(e.target.value)} placeholder="Dec 20 · Pay later status" />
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
  const log = useRefreshLog();
  const [adding, setAdding] = useState(false);
  const last = log[0];
  return (
    <details className="skm-fold mg mg-fold frl" aria-label="Fetching Refresh log">
      <summary className="mg-head">
        <Icon name="chevron" className="skm-fchev mg-chev" />
        <span className="skm-ftitle">Fetching Refresh</span>
        <span className="sk-sec skm-fmeta">
          {log.length ? `${log.length} ${log.length === 1 ? 'check' : 'checks'} · last ${dayLabel(last.date)}` : 'no checks logged yet'}
        </span>
      </summary>
      <div className="skm-fbody frl-list">
        <p className="frl-hint">Each balance check against the real card and pay-later accounts, newest first. New checks add to the log; nothing is replaced.</p>
        {log.map((e, i) => (
          <Entry key={e.id} e={e} open={i === 0} />
        ))}
        {adding ? (
          <AddEntry onDone={() => setAdding(false)} />
        ) : (
          <button type="button" className="sk-btn is-small frl-add-btn" onClick={() => setAdding(true)}>+ Add entry</button>
        )}
      </div>
    </details>
  );
}
