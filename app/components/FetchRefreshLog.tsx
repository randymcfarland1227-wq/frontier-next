/**
 * Money › Summary › Fetching Refresh: a running log of balance checks (cards, pay later). Each check is
 * its own entry with what was found and what changed on Life Hub; new checks add entries, never replace.
 */
import { createContext, useContext, useState, type ReactNode } from 'react';
import { Icon } from '../sticker/Icon';
import { addSelfItem, loadSelfItems, setSelfHome } from '../../lib/adapters/self';
import { useRowMenu } from './RowMenu';
import { addRefreshEntry, parseAccountLines, STATUS_LABEL, STEP_LABEL, stepOf, useRefreshLog, type RefreshEntry, type RefreshRow, type RefreshStatus } from '../../lib/refreshLog';

/**
 * What a log row can open on the Money page: its card or pay-later panel, and the single payments it
 * names (e.g. "Grocer" in "Grocer $60 → 12/26") so the moved date can be checked. Money page fills it.
 */
export type RefreshLinks = {
  account: (name: string) => (() => void) | undefined;
  payments: (name: string) => Array<{ label: string; open: () => void }>;
};
export const RefreshLinksCtx = createContext<RefreshLinks | null>(null);

/** Text with each named payment turned into a link that opens that payment. */
function Linked({ text, pays }: { text: string; pays: Array<{ label: string; open: () => void }> }) {
  if (!pays.length) return <>{text}</>;
  const esc = (x: string) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const byLen = [...pays].sort((a, b) => b.label.length - a.label.length);
  const re = new RegExp(`(${byLen.map(p => esc(p.label)).join('|')})`, 'gi');
  const out: ReactNode[] = [];
  let last = 0;
  for (const m of text.matchAll(re)) {
    const at = m.index ?? 0;
    const hit = byLen.find(p => p.label.toLowerCase() === m[0].toLowerCase());
    if (!hit) continue;
    if (at > last) out.push(text.slice(last, at));
    out.push(
      <button key={at} type="button" className="frl-link" onClick={hit.open} title={`Open ${hit.label}`}>
        {m[0]}
      </button>,
    );
    last = at + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return <>{out}</>;
}

const taskId = (e: RefreshEntry, i: number) => `${e.id}:${i}`;
const hasTask = (id: string) => loadSelfItems().some(t => t.from?.source === 'refresh' && t.from.id === id);

/** One account row. Right-click / long-press: open it, or make a "Your move" step into a Finance task. */
function Row({ e, r, i, limit }: { e: RefreshEntry; r: RefreshRow; i: number; limit: boolean }) {
  const links = useContext(RefreshLinksCtx);
  const open = links?.account(r.name);
  const pays = links?.payments(r.name) || [];
  const st = stepOf(r);
  const id = taskId(e, i);
  const [made, setMade] = useState(() => hasTask(id));
  const makeTask = () => {
    const title = r.next ? `${r.name}: ${r.next}` : `${r.name}: next step`;
    const detail = [e.title, r.payment].filter(Boolean).join('\n');
    const [t] = addSelfItem(title, detail, { from: { source: 'refresh', id } });
    setSelfHome(t.id, 'radall');
    setMade(true);
  };
  const { bind, menu } = useRowMenu(
    () => [
      { label: `Open ${r.name}`, onSelect: open, hidden: !open },
      { label: made ? 'Task made ✓' : 'Make a task', onSelect: made ? undefined : makeTask, on: made, hidden: st !== 'you' },
    ],
    r.name,
  );
  return (
    <tr className={[r.status ? `is-${r.status}` : '', st ? `step-${st}` : ''].join(' ').trim() || undefined} {...bind}>
      <td className="frl-name">
        {open ? (
          <button type="button" className="frl-link" onClick={open} title={`Open ${r.name}`}>
            {r.name}
          </button>
        ) : (
          r.name
        )}
        {made ? <span className="frl-made">task</span> : null}
        {menu}
      </td>
      <td className="frl-next-cell">
        <Next r={r} pays={pays} />
      </td>
      <td className="frl-num">{r.bal || '—'}</td>
      <td className="frl-num">{r.avail || '—'}</td>
      {limit ? <td className="frl-num">{r.limit || '—'}</td> : null}
      <td className="frl-due">{r.due || '—'}</td>
      <td className="frl-pay">{r.payment ? <Linked text={r.payment} pays={pays} /> : '—'}</td>
      <td>
        <Chip s={r.status} />
      </td>
    </tr>
  );
}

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
function Next({ r, pays = [] }: { r: RefreshRow; pays?: Array<{ label: string; open: () => void }> }) {
  const st = stepOf(r);
  if (!st && !r.next) return <>—</>;
  return (
    <span className="frl-next">
      {st ? <span className={`frl-step is-${st}`}>{STEP_LABEL[st]}</span> : null}
      {r.next ? <span className="frl-next-text"><Linked text={r.next} pays={pays} /></span> : st === 'done' ? <span className="frl-next-text">Nothing to do</span> : null}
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
                  <th className="frl-num">Balance</th>
                  <th className="frl-num">Available</th>
                  {e.rows.some(r => r.limit) ? <th className="frl-num">Limit</th> : null}
                  <th>Next due</th>
                  <th>Payment</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {e.rows.map((r, i) => (
                  <Row key={`${r.name}-${i}`} e={e} r={r} i={i} limit={!!e.rows?.some(x => x.limit)} />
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
  const [accounts, setAccounts] = useState('');
  const save = () => {
    if (!title.trim()) return;
    const rows = parseAccountLines(accounts);
    addRefreshEntry({
      title: title.trim(),
      date,
      by: 'Randy',
      summary: summary.trim() || undefined,
      rows: rows.length ? rows : undefined,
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
        <span>Accounts, one per line: Account | next step | done, you or waiting</span>
        <textarea rows={3} value={accounts} onChange={e => setAccounts(e.target.value)} placeholder="Affirm | Retry the chat or call in the morning | you" />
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
