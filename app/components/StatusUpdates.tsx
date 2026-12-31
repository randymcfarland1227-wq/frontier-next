'use client';

/**
 * Daily Brief › Do today › Status updates (Randy, Dec 31): one line per thing he asked to have checked and
 * reported on every day, right under Needs you. Each line says what it is, when it was checked and what was found
 * (even "Nothing new"); tapping it opens the details; the ✕ dismisses it until the next day's check.
 * Data and dismiss: lib/statusUpdates.ts. Rows: lib/statusRows.ts.
 */
import { useEffect, useState } from 'react';
import { Dialog } from '../sticker/Dialog';
import { Icon } from '../sticker/Icon';
import { checkedToday, checkedWhen, type StatusRow } from '../../lib/statusRows';
import { dismissStatus, undismissStatus, type StatusLine } from '../../lib/statusUpdates';
import './status-updates.css';

const STATE_MARK: Record<StatusRow['state'], string> = { new: 'New', none: '', done: 'Settled' };
const md = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

/** "2 checked today · 1 new" (or when the newest check ran, if none ran today). */
export function statusSummary(lines: StatusLine[], now = new Date()): string {
  const today = lines.filter((l) => checkedToday(l.row.checkedAt, now)).length;
  const fresh = lines.filter((l) => l.row.state === 'new').length;
  const newest = lines.map((l) => l.row.checkedAt).sort().pop();
  return [
    today ? `${today} checked today` : newest ? `Last checked ${checkedWhen(newest, now)}` : '',
    fresh ? `${fresh} new` : today === lines.length ? 'nothing needs you' : '',
  ].filter(Boolean).join(' · ');
}

/** The Do today row: a head line plus one line per watched item. Returns null when there's nothing to show. */
export function StatusUpdatesRow({ lines }: { lines: StatusLine[] }) {
  const [open, setOpen] = useState<StatusLine | null>(null);
  const [undo, setUndo] = useState<{ ids: string[]; what: string } | null>(null);
  useEffect(() => {
    if (!undo) return;
    const t = window.setTimeout(() => setUndo(null), 8000);
    return () => window.clearTimeout(t);
  }, [undo]);
  if (!lines.length && !undo) return null;
  const dismiss = (ls: StatusLine[]) => {
    const ids = ls.map((l) => l.row.id);
    dismissStatus(ids);
    setUndo({ ids, what: ls.length === 1 ? ls[0].row.name : `${ls.length} status updates` });
  };
  return <li className="sk-brow is-today is-status is-group is-open">
    <div className="sk-brow-line">
      <span className="sk-btag" data-tag="status">check</span>
      <span className="sk-brow-main sk-st-headtext" title="Things you asked me to check on every day; each line comes back with the next day’s check">
        <span className="sk-brow-title"><span className="sk-brow-text">Status updates</span></span>
        <small aria-live="polite">{undo ? null : statusSummary(lines)}{undo ? <span className="sk-st-undo">Dismissed {undo.what} · <button type="button" className="sk-link" onClick={() => { undismissStatus(undo.ids); setUndo(null); }}>Undo</button></span> : null}</small>
      </span>
      {lines.length ? <button type="button" className="sk-brow-clear" aria-label="Dismiss every status update until the next check" title="Dismiss them all (each comes back with the next day’s check)" onClick={() => dismiss(lines)}><Icon name="close" size={11} /></button> : null}
    </div>
    {lines.length ? <ul className="sk-brow-kids sk-st-lines">{lines.map((l) => <li key={l.row.id} className="sk-brow sk-st-line" data-state={l.row.state}>
      <div className="sk-brow-line">
        <button type="button" className="sk-brow-main" onClick={() => setOpen(l)} aria-haspopup="dialog" title={`${l.row.name} · checked ${checkedWhen(l.row.checkedAt)} · ${l.row.finding}`}>
          <span className="sk-brow-title">
            <span className="sk-brow-text">{l.row.name}</span>
            {STATE_MARK[l.row.state] ? <span className="sk-st-mark">{STATE_MARK[l.row.state]}</span> : null}
            <em className="sk-brow-when">Checked {checkedWhen(l.row.checkedAt)}</em>
          </span>
          <small>{l.row.finding}</small>
        </button>
        <button type="button" className="sk-brow-clear" aria-label={`Dismiss ${l.row.name} until the next check`} title="Dismiss (it comes back with the next day’s check)" onClick={() => dismiss([l])}><Icon name="close" size={11} /></button>
      </div>
    </li>)}</ul> : null}
    {open ? <StatusPop line={open} close={() => setOpen(null)} dismiss={() => { dismiss([open]); setOpen(null); }} /> : null}
  </li>;
}

/** One item's full story: the finding, the details, the newest related email and the earlier checks. */
function StatusPop({ line, close, dismiss }: { line: StatusLine; close: () => void; dismiss: () => void }) {
  const r = line.row;
  return <Dialog label={`Status: ${r.name}`} onClose={close} className="sk-st-pop" backClassName="sk-st-back">
    <header className="sk-dialog-head">
      <span className="sk-st-pop-dot" data-state={r.state} aria-hidden="true" />
      <div className="sk-st-pop-title">
        <b>{r.name}</b>
        <small>Checked {checkedWhen(r.checkedAt)}{STATE_MARK[r.state] ? ` · ${STATE_MARK[r.state]}` : ''}</small>
      </div>
      <button type="button" className="sk-btn is-small is-icon" onClick={close} aria-label="Close"><Icon name="close" size={16} /></button>
    </header>
    <section className="sk-st-part">
      <h3>What I found</h3>
      <p>{r.finding || 'Nothing new'}</p>
      {r.detail ? <p className="sk-st-detail">{r.detail}</p> : null}
    </section>
    {r.subject || r.link ? <section className="sk-st-part">
      <h3>Newest email about it</h3>
      <p>{r.subject ? `“${r.subject}”` : 'Email'}{r.newsDay ? `, ${md(r.newsDay)}` : ''}</p>
      {r.link ? <a className="sk-btn is-small" href={r.link} target="_blank" rel="noreferrer"><Icon name="mail" size={13} />Open in Gmail</a> : null}
    </section> : null}
    {line.earlier.length ? <section className="sk-st-part">
      <h3>Earlier checks</h3>
      <ul className="sk-st-earlier">{line.earlier.slice(0, 7).map((e) => <li key={e.id}><span>{checkedWhen(e.checkedAt)}</span><span>{e.finding}</span></li>)}</ul>
    </section> : null}
    <footer className="sk-st-foot">
      <span>{r.state === 'done' ? 'Settled, so the daily check stops watching it.' : 'Checked once a day. Dismiss hides it until the next check.'}</span>
      <button type="button" className="sk-btn is-quiet" onClick={dismiss}>Dismiss</button>
      <button type="button" className="sk-btn is-prominent" onClick={close} data-autofocus>Done</button>
    </footer>
  </Dialog>;
}
