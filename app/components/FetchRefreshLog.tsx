/**
 * Money › Summary › Fetching Refresh: a running log of balance checks (cards, pay later). Each check is
 * its own entry with what was found and what changed on Life Hub; new checks add entries, never replace.
 */
import { createContext, useContext, useState, type MouseEvent } from 'react';
import { Icon } from '../sticker/Icon';
import { addSelfItem, loadSelfItems, setSelfHome } from '../../lib/adapters/self';
import { useRowMenu } from './RowMenu';
import { addRefreshBackground, addRefreshEntry, filledColumns, linkPayments, parseAccountLines, STATUS_LABEL, STEP_LABEL, stepOf, useRefreshLog, useRefreshNotes, type RefreshEntry, type RefreshRow, type RefreshStatus, type RefreshTarget } from '../../lib/refreshLog';

/**
 * What a log row can open on the Money page: its card or pay-later panel, each card of a several-card row,
 * and every scheduled pay-later payment, so a name in the text ("ALDI $79 → 12/26") opens that payment and
 * the moved date can be checked. Money page fills it.
 */
export type RefreshLinks = {
  account: (name: string) => (() => void) | undefined;
  cards: (name: string) => Array<{ label: string; open: () => void }>;
  provider: (name: string) => string | undefined;
  payments: () => RefreshTarget[];
  today: string;
};
export const RefreshLinksCtx = createContext<RefreshLinks | null>(null);

/** Opens on a click or a double-click, once (a double-click doesn't open it twice). */
const once = (open: () => void) => (ev: MouseEvent) => {
  if (ev.detail > 1) return;
  open();
};

/** Text with each payment it names turned into a link that opens that payment. */
function Linked({ text, rowName }: { text: string; rowName: string }) {
  const links = useContext(RefreshLinksCtx);
  if (!links) return <>{text}</>;
  const pieces = linkPayments(text, links.payments(), { provider: links.provider(rowName), today: links.today });
  return (
    <>
      {pieces.map((p, i) =>
        typeof p === 'string' ? (
          p
        ) : (
          <button key={i} type="button" className="frl-link" onClick={once(p.target.open)} title={`Open ${p.target.label}${p.target.due ? ` · due ${p.target.due.slice(5).replace('-', '/')}` : ''}`}>
            {p.text}
          </button>
        ),
      )}
    </>
  );
}

const taskId = (e: RefreshEntry, i: number) => `${e.id}:${i}`;
const hasTask = (id: string) => loadSelfItems().some(t => t.from?.source === 'refresh' && t.from.id === id);

/** One account row. Right-click / long-press: open it, or make a "Your move" step into a Finance task. */
type Cols = ReturnType<typeof filledColumns>;
function Row({ e, r, i, cols }: { e: RefreshEntry; r: RefreshRow; i: number; cols: Cols }) {
  const links = useContext(RefreshLinksCtx);
  const open = links?.account(r.name);
  const cards = links?.cards(r.name) || [];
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
      { label: `Open ${r.name}`, onSelect: open, hidden: !open || cards.length > 1 },
      ...cards.map(c => ({ label: `Open ${c.label}`, onSelect: c.open, hidden: cards.length < 2 })),
      { label: made ? 'Task made ✓' : 'Make a task', onSelect: made ? undefined : makeTask, on: made, hidden: st !== 'you' },
    ],
    r.name,
  );
  return (
    <tr className={[r.status ? `is-${r.status}` : '', st ? `step-${st}` : ''].join(' ').trim() || undefined} {...bind}>
      <td className="frl-name">
        {open ? (
          <button type="button" className="frl-link" onClick={once(open)} title={cards.length > 1 ? `Open ${cards[0].label} (right-click for the others)` : `Open ${r.name}`}>
            {r.name}
          </button>
        ) : (
          r.name
        )}
        {made ? <span className="frl-made">task</span> : null}
        {menu}
      </td>
      <td className="frl-next-cell">
        <Next r={r} />
      </td>
      {cols.bal ? <td className="frl-num">{r.bal || '—'}</td> : null}
      {cols.avail ? <td className="frl-num">{r.avail || '—'}</td> : null}
      {cols.limit ? <td className="frl-num">{r.limit || '—'}</td> : null}
      {cols.due ? <td className="frl-due">{r.due || '—'}</td> : null}
      {cols.payment ? <td className="frl-pay">{r.payment ? <Linked text={r.payment} rowName={r.name} /> : '—'}</td> : null}
      {cols.status ? (
        <td>
          <Chip s={r.status} />
        </td>
      ) : null}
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
function Next({ r }: { r: RefreshRow }) {
  const st = stepOf(r);
  if (!st && !r.next) return <>—</>;
  return (
    <span className="frl-next">
      {st ? <span className={`frl-step is-${st}`}>{STEP_LABEL[st]}</span> : null}
      {r.next ? <span className="frl-next-text"><Linked text={r.next} rowName={r.name} /></span> : st === 'done' ? <span className="frl-next-text">Nothing to do</span> : null}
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

/** Background written after an entry was saved: a short box under it, saved as its own note. */
function AddBackground({ id, onDone }: { id: string; onDone: () => void }) {
  const [text, setText] = useState('');
  return (
    <div className="frl-add frl-add-bg">
      <label className="is-wide">
        <span>What led to this</span>
        <textarea rows={3} value={text} onChange={ev => setText(ev.target.value)} />
      </label>
      <div className="frl-add-actions">
        <button type="button" className="sk-btn is-small" disabled={!text.trim()} onClick={() => { addRefreshBackground(id, text); onDone(); }}>Add background</button>
        <button type="button" className="sk-btn is-small is-quiet" onClick={onDone}>Cancel</button>
      </div>
    </div>
  );
}

function Entry({ e, open, notes }: { e: RefreshEntry; open: boolean; notes: string[] }) {
  const c = counts(e);
  const [addingBg, setAddingBg] = useState(false);
  const background = [e.background, ...notes].filter((x): x is string => !!x && !!x.trim());
  const cols = filledColumns(e.rows || []);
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
        {background.length ? (
          <div className="frl-bg">
            <h4>Background</h4>
            {background.map((b, i) => (
              <p key={i}>{b}</p>
            ))}
          </div>
        ) : null}
        {e.summary ? <p className="frl-summary">{e.summary}</p> : null}
        {e.rows?.length ? (
          <div className="frl-table-wrap">
            <table className="frl-table">
              <thead>
                <tr>
                  <th>Account</th>
                  <th>Next step</th>
                  {cols.bal ? <th className="frl-num">Balance</th> : null}
                  {cols.avail ? <th className="frl-num">Available</th> : null}
                  {cols.limit ? <th className="frl-num">Limit</th> : null}
                  {cols.due ? <th>Next due</th> : null}
                  {cols.payment ? <th>Payment</th> : null}
                  {cols.status ? <th>Status</th> : null}
                </tr>
              </thead>
              <tbody>
                {e.rows.map((r, i) => (
                  <Row key={`${r.name}-${i}`} e={e} r={r} i={i} cols={cols} />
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
        {addingBg ? (
          <AddBackground id={e.id} onDone={() => setAddingBg(false)} />
        ) : (
          <button type="button" className="frl-bg-btn" onClick={() => setAddingBg(true)}>
            {background.length ? '+ Add more background' : '+ Add background'}
          </button>
        )}
      </div>
    </details>
  );
}

function AddEntry({ onDone }: { onDone: () => void }) {
  const [title, setTitle] = useState('');
  const [date, setDate] = useState(todayKey());
  const [summary, setSummary] = useState('');
  const [background, setBackground] = useState('');
  const [changes, setChanges] = useState('');
  const [accounts, setAccounts] = useState('');
  const save = () => {
    if (!title.trim()) return;
    const rows = parseAccountLines(accounts);
    addRefreshEntry({
      title: title.trim(),
      date,
      by: 'Randy',
      background: background.trim() || undefined,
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
        <span>What led to this (optional)</span>
        <textarea rows={2} value={background} onChange={e => setBackground(e.target.value)} />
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
  const notes = useRefreshNotes();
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
          <Entry key={e.id} e={e} open={i === 0} notes={notes.get(e.id) || []} />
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
