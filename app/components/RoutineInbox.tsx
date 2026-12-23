'use client';

import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { INBOX_GROUPS, markInboxTasked, needsYou, replyToInbox, setInboxStatus, type InboxItem } from '../../lib/routineInbox';
import { addSelfItem } from '../../lib/adapters/self';
import { SELF_HOMES } from '../../lib/siteMoves';
import { addStepToList, eventTargetLists } from '../../lib/combineProjects';
import { useRowMenu } from './RowMenu';
import { Icon } from '../sticker/Icon';
import { openMoneyQuickAdd } from '../../lib/moneyQuickAdd';

const md = (d?: string) => (d ? new Date(d.length === 10 ? `${d}T12:00:00` : d).toLocaleDateString([], { month: 'short', day: 'numeric' }) : '');

/** One line for Do today, e.g. "Packages 1 · Sheet 1 · 1 waiting on the daily check". */
export function inboxSummary(items: InboxItem[]) {
  const now = needsYou(items);
  const counts = INBOX_GROUPS.map((g) => [g.title.split(' ')[0], now.filter((i) => i.group === g.id).length] as const).filter(([, n]) => n);
  const waiting = items.length - now.length;
  return [...counts.map(([t, n]) => `${t} ${n}`), waiting ? `${waiting} waiting on the daily check` : ''].filter(Boolean).join(' · ');
}

/** What a finding's task carries in its pop-out: the finding's details, where it came from, and its email link. */
const taskDetail = (r: InboxItem) => [r.detail, `From the daily Life Hub check${r.run ? ` (${md(r.run)})` : ''}`, r.link ? `Email: ${r.link}` : ''].filter(Boolean).join('\n');

/**
 * Make a finding into a task (Randy, Dec 23): right-click / long-press → Make a task…. The title starts as the
 * finding's title (trim it to the short action); the details, run date and email link go in the task's pop-out.
 * Pick where it goes: Self or a site, or a list inside a project. Projects come in chunks; one opens at a time.
 */
function MakeTask({ r, onMade, onClose }: { r: InboxItem; onMade: (title: string, where: string) => void; onClose: () => void }) {
  const [title, setTitle] = useState(r.title);
  const [chunk, setChunk] = useState<string | null>(null);
  const projects = useMemo(() => eventTargetLists(), []);
  const t = title.trim();
  const toSite = (home: string, name: string) => {
    if (!t) return;
    addSelfItem(t, taskDetail(r), { from: { source: 'daily check', id: r.id, ...(r.link ? { url: r.link } : {}) }, ...(home === 'self' ? {} : { home }) });
    markInboxTasked(r.id, name);
    onMade(t, name);
  };
  const toList = (cardId: string, listId: string, where: string) => {
    if (!t || !addStepToList(cardId, listId, t, taskDetail(r))) return;
    markInboxTasked(r.id, where);
    onMade(t, where);
  };
  return (
    <div
      className="sk-inbox-mk"
      role="group"
      aria-label={`Make a task from ${r.title}`}
      onKeyDown={(e) => {
        if (e.key !== 'Escape') return;
        e.stopPropagation();
        if (chunk) setChunk(null);
        else onClose();
      }}
    >
      <label className="sk-inbox-mk-title">
        <span>Task title · keep it to the short action</span>
        <input value={title} onChange={(e) => setTitle(e.target.value)} autoFocus aria-label="Task title" />
      </label>
      <p className="sk-inbox-mk-hint">The finding’s details{r.link ? ' and email link' : ''} go in the task’s pop-out. Pick where it goes:</p>
      <div className="sk-inbox-mk-chunks">
        <div className={`sk-inbox-mk-chunk is-sites${chunk && chunk !== 'sites' ? ' is-dim' : ''}`} style={{ ['--h' as string]: 200 }}>
          <strong>Self or a site</strong>
          <div className="sk-inbox-mk-picks">
            {SELF_HOMES.map(([id, name], i) => (
              <button key={id} type="button" disabled={!t} style={{ ['--i' as string]: i }} onClick={() => toSite(id, name)}>{name}</button>
            ))}
          </div>
        </div>
        {projects.map((p, n) => (
          <div key={p.id} className={`sk-inbox-mk-chunk${chunk === p.id ? ' is-open' : ''}${chunk && chunk !== p.id ? ' is-dim' : ''}`} style={{ ['--h' as string]: (n * 47) % 360 }}>
            <button type="button" className="sk-inbox-mk-face" aria-expanded={chunk === p.id} onClick={() => setChunk(chunk === p.id ? null : p.id)}>
              <strong>{p.title}</strong>
              <span>{p.lists.length} {p.lists.length === 1 ? 'list' : 'lists'}</span>
            </button>
            {chunk === p.id ? (
              <div className="sk-inbox-mk-picks">
                {p.lists.map((l, i) => (
                  <button key={l.id} type="button" disabled={!t} style={{ ['--i' as string]: i }} onClick={() => toList(p.id, l.id, `${p.title} › ${l.name}`)}>{l.name}</button>
                ))}
              </div>
            ) : null}
          </div>
        ))}
      </div>
      <div className="sk-inbox-mk-foot">
        {projects.length ? <small>Tap a project to see its lists.</small> : <small>No project lists yet.</small>}
        <button type="button" className="sk-link" onClick={onClose}>Cancel</button>
      </div>
    </div>
  );
}

function Row({ r, onMade }: { r: InboxItem; onMade: (title: string, where: string) => void }) {
  const [writing, setWriting] = useState(false);
  const [making, setMaking] = useState(false);
  const [text, setText] = useState(r.reply || '');
  const save = () => { replyToInbox(r.id, text); setWriting(false); };
  const { bind, menu } = useRowMenu(
    () => [
      { label: 'Make a task…', onSelect: () => { setWriting(false); setMaking(true); } },
      { label: 'Add to Money…', onSelect: () => { setWriting(false); setMaking(false); openMoneyQuickAdd({ title: r.title, note: [r.detail, r.link ? `Email: ${r.link}` : ''].filter(Boolean).join(' · '), inboxId: r.id }); } },
      { label: r.reply ? 'Edit your answer' : 'Answer it for the daily check', hidden: r.status === 'answered', onSelect: () => { setMaking(false); setWriting(true); } },
      { label: 'Open email', href: r.link, hidden: !r.link },
      { label: r.status === 'answered' ? 'Looks good, clear it' : 'Handled', onSelect: () => setInboxStatus([r.id], 'done') },
      { label: 'Dismiss', danger: true, hidden: r.status === 'answered', onSelect: () => setInboxStatus([r.id], 'dismissed') },
    ],
    r.title,
  );
  return (
    <li className={[r.status ? `is-${r.status}` : '', making ? 'is-making' : ''].filter(Boolean).join(' ') || undefined} {...bind}
      // Typing fields keep the normal right-click (paste…); the row's menu opens everywhere else.
      onContextMenu={(e) => { if (!(e.target as HTMLElement).closest('input, textarea')) bind.onContextMenu(e); }}>
      <div className="sk-inbox-text">
        <b>{r.title}</b>
        {r.detail ? <small>{r.detail}</small> : null}
        {r.link ? <a href={r.link} target="_blank" rel="noreferrer" className="sk-inbox-link">Open email <Icon name="external" size={11} /></a> : null}
        {r.reply && !writing ? <p className="sk-inbox-reply"><span>You{r.repliedAt ? ` · ${md(r.repliedAt)}` : ''}</span>{r.reply}</p> : null}
        {r.status === 'replied' && !writing ? <em className="sk-inbox-wait">Waiting for the next daily check</em> : null}
        {r.answer && !writing ? <p className="sk-inbox-answer"><span>Daily check{r.answeredAt ? ` · ${md(r.answeredAt)}` : ''}</span>{r.answer}</p> : null}
        {writing ? (
          <div className="sk-inbox-write">
            <textarea value={text} onChange={(e) => setText(e.target.value)} rows={3} autoFocus placeholder="Tell the daily check what to do, e.g. “Klarna is right, change the sheet to Dec 12, Dec 26, Jan 9.”" aria-label={`Reply about ${r.title}`}
              onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) save(); }} />
            <div>
              <button type="button" className="sk-btn is-small" onClick={save} disabled={!text.trim() && !r.reply}>{text.trim() ? 'Send to the daily check' : 'Take reply back'}</button>
              <button type="button" className="sk-link" onClick={() => { setText(r.reply || ''); setWriting(false); }}>Cancel</button>
            </div>
          </div>
        ) : null}
        {making ? <MakeTask r={r} onClose={() => setMaking(false)} onMade={onMade} /> : null}
        {menu}
      </div>
      {r.status === 'answered' ? null : <button type="button" className={`sk-inbox-btn is-reply${r.reply ? ' is-on' : ''}`} onClick={() => setWriting((w) => !w)} aria-label={`${r.reply ? 'Edit reply' : 'Reply'}: ${r.title}`} title={r.reply ? 'Edit your reply' : 'Answer it: the next daily check reads this and acts on it'}><Icon name="pencil" size={12} /></button>}
      <button type="button" className="sk-inbox-btn is-done" onClick={() => setInboxStatus([r.id], 'done')} aria-label={`Done: ${r.title}`} title={r.status === 'answered' ? 'Looks good, clear it' : 'Handled'}><Icon name="check" size={13} /></button>
      {r.status === 'answered' ? null : <button type="button" className="sk-inbox-btn" onClick={() => setInboxStatus([r.id], 'dismissed')} aria-label={`Dismiss: ${r.title}`} title="Dismiss (won’t come back)"><Icon name="close" size={12} /></button>}
    </li>
  );
}

/** Pop-out: one list per kind of finding. ✎ = answer it for the next run, ✓ = handled, ✕ = dismiss (won't come back). */
export function RoutineInboxPop({ items, close }: { items: InboxItem[]; close: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [close]);
  // The last line made into a task: say where it went (the finding itself leaves the list as handled).
  const [made, setMade] = useState<{ title: string; where: string } | null>(null);
  useEffect(() => {
    if (!made) return;
    const t = window.setTimeout(() => setMade(null), 6000);
    return () => window.clearTimeout(t);
  }, [made]);
  // Empty: close, after a moment if the last one just became a task so the line can be read.
  useEffect(() => {
    if (items.length) return;
    const t = window.setTimeout(close, made ? 1600 : 0);
    return () => window.clearTimeout(t);
  }, [items.length, close, made]);
  const groups = INBOX_GROUPS.map((g) => ({ ...g, rows: items.filter((i) => i.group === g.id) })).filter((g) => g.rows.length);
  const runs = [...new Set(items.map((i) => i.run).filter(Boolean))].sort();
  const now = needsYou(items);
  // Rendered at the page root, not inside Daily Brief: the brief's glass panel (backdrop-filter) traps a
  // position:fixed child, so the pop-out used to open where the brief was, under the header and later panels.
  const host = typeof document !== 'undefined' ? document.querySelector('.sk-app') || document.body : null;
  if (!host) return null;
  return createPortal(
    <div className="sk-subpop-back sk-inbox-back" onClick={(e) => e.target === e.currentTarget && close()}>
      <div className="sk-subpop sk-inbox" role="dialog" aria-modal="true" aria-label="Needs you: findings to confirm">
        <header className="sk-subpop-head">
          <Icon name="bell" size={15} />
          <b className="sk-subpop-title">Needs you · {now.length} to confirm</b>
          <button type="button" className="sk-btn is-small is-icon is-quiet" onClick={close} aria-label="Close"><Icon name="close" size={16} /></button>
        </header>
        <p className="sk-subpop-from">From the daily Life Hub check{runs.length ? ` (${runs.map(md).join(', ')})` : ''}. ✎ answer it and the next check acts on your answer. ✓ when it’s handled. ✕ to dismiss it so it won’t come back. Right-click or long-press one to make it a task or add it to Money.</p>
        {made ? <p className="sk-inbox-made" role="status"><Icon name="check" size={13} /> Made “{made.title}” a task in {made.where}.</p> : null}
        <div className="sk-inbox-lists">
          {groups.map((g) => (
            <section key={g.id} className="sk-inbox-list" data-group={g.id} aria-label={g.title}>
              <h3>{g.title}<span>{g.rows.length}</span></h3>
              <ul>{g.rows.map((r) => <Row key={r.id} r={r} onMade={(title, where) => setMade({ title, where })} />)}</ul>
            </section>
          ))}
        </div>
        <footer className="sk-inbox-foot">
          {now.some((i) => !i.status) ? <button type="button" className="sk-link" onClick={() => setInboxStatus(now.filter((i) => !i.status).map((i) => i.id), 'dismissed')}>Dismiss the rest</button> : null}
        </footer>
      </div>
    </div>,
    host,
  );
}
