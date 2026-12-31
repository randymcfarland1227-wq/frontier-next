/**
 * Money › Summary › Daily Updates: what the daily Life Hub check added or changed from emails, day by day
 * (Randy 2026-12-23). The same entries as the Updates list in the Needs you pop-out; marking one read there
 * takes it off that list, never out of this log. Nothing extra is saved.
 */
import { useState, type CSSProperties } from 'react';
import { Icon } from '../sticker/Icon';
import { addSelfItem, setSelfHome } from '../../lib/adapters/self';
import { markInboxTasked, setInboxStatus, splitUpdateTitle, updateDays, useInboxStore, type InboxItem } from '../../lib/routineInbox';
import { useRowMenu } from './RowMenu';
import { PutOnMoney } from './PaymentUpdates';
import { UPDATE_META_PREFIX } from '../../lib/billUpdates';
import { useMoneyMeta } from '../../lib/moneyMeta';
import { EVENT_INFO, isFeedItem } from '../../lib/moneyWatch';
import { openMoneyWatch } from './MoneyAlerts';

/** Days shown before "Show older days". */
const FIRST_DAYS = 14;
const dayName = (d: string, opts: Intl.DateTimeFormatOptions) => (d ? new Date(`${d}T12:00:00`).toLocaleDateString([], opts) : 'No date');

function Row({ r }: { r: InboxItem }) {
  const { verb, name } = splitUpdateTitle(r.title);
  const read = r.status === 'done' || r.status === 'dismissed';
  // From the hourly Money Watch check (lib/moneyWatch.ts): its verb chip takes the kind's colour and the name opens the pop-out.
  const feed = isFeedItem(r);
  const feedColor = feed ? Object.values(EVENT_INFO).find((e) => e.verb === verb)?.color : undefined;
  const [placing, setPlacing] = useState(false);
  // On Money already: the daily check sent it as a payment, or it was put there from this row.
  const { get } = useMoneyMeta();
  const onMoney = Boolean(r.bill) || Boolean(get(`${UPDATE_META_PREFIX}inbox-${r.id}`)?.billUpdate);
  const makeTask = () => {
    const detail = [r.detail, ...(r.notes || []), r.link ? `Email: ${r.link}` : ''].filter(Boolean).join('\n');
    const [t] = addSelfItem(name, detail, { from: { source: 'daily check', id: r.id, ...(r.link ? { url: r.link } : {}) } });
    setSelfHome(t.id, 'radall');
    markInboxTasked(r.id, 'Finances');
  };
  const { bind, menu } = useRowMenu(
    () => [
      { label: 'Open the full story', onSelect: () => openMoneyWatch(r.id), hidden: !feed },
      { label: r.task ? 'Task made ✓' : 'Make a Finance task', onSelect: r.task ? undefined : makeTask, on: !!r.task },
      { label: 'Open email', href: r.link, hidden: !r.link },
      { label: onMoney ? 'On Money ✓ (change…)' : 'Put on Money…', onSelect: () => setPlacing(true), hidden: Boolean(r.bill) },
      { label: 'Mark as read', onSelect: () => setInboxStatus([r.id], 'done'), hidden: read || r.status === 'replied' },
    ],
    name,
  );
  const state = r.task ? `Task in ${r.task.where}` : r.status === 'replied' ? 'Change asked' : read ? 'Read' : 'New';
  return (
    <>
    <tr {...bind}>
      <td className="frl-name">{feed ? <button type="button" className="sk-link" onClick={() => openMoneyWatch(r.id)} title="Open the full story">{name}</button> : name}{menu}</td>
      <td>{verb ? feedColor ? <span className="mw-verb" style={{ '--mwk': feedColor } as CSSProperties}>{verb}</span> : <span className={`frl-step is-${verb === 'Changed' ? 'waiting' : 'done'}`}>{verb}</span> : '—'}</td>
      <td className="dul-what">
        {r.detail}
        {r.notes?.map((n) => <small key={n}>{n}</small>)}
        {r.answer ? <small>Daily check: {r.answer}</small> : null}
      </td>
      <td>{r.link ? <a className="frl-link" href={r.link} target="_blank" rel="noreferrer" aria-label={`Open the email about ${name}`}>Email</a> : '—'}</td>
      <td>
        <span className={`frl-chip is-${state === 'New' ? 'held' : 'info'}`}>{state}</span>
        {onMoney ? <span className="frl-chip is-info">On Money</span> : null}
      </td>
    </tr>
    {placing ? (
      <tr className="dul-place">
        <td colSpan={5}><PutOnMoney item={r} name={name} onDone={() => setPlacing(false)} /></td>
      </tr>
    ) : null}
    </>
  );
}

export function DailyUpdatesLog() {
  const days = updateDays(useInboxStore());
  const [all, setAll] = useState(false);
  const total = days.reduce((n, d) => n + d.items.length, 0);
  const shown = all ? days : days.slice(0, FIRST_DAYS);
  return (
    <details className="skm-fold mg mg-fold frl" aria-label="Daily Updates log">
      <summary className="mg-head">
        <Icon name="chevron" className="skm-fchev mg-chev" />
        <span className="skm-ftitle">Daily Updates</span>
        <span className="sk-sec skm-fmeta">{total ? `${total} ${total === 1 ? 'update' : 'updates'} · last ${dayName(days[0].day, { month: 'short', day: 'numeric', year: 'numeric' })}` : 'nothing logged yet'}</span>
      </summary>
      <div className="skm-fbody frl-list">
        <p className="frl-hint">What the daily check added or changed from your emails, and the hourly Money Watch check&rsquo;s bill news, newest day first. Tap a Money Watch name for its full story. Marking one read keeps it here. Right-click or long-press a row to make it a task, or to put a payment on Money.</p>
        {shown.map((d, i) => (
          <details key={d.day || 'none'} className="skm-fold mg mg-fold frl-entry is-later" open={i === 0}>
            <summary className="mg-head">
              <Icon name="chevron" className="skm-fchev mg-chev" />
              <span className="skm-ftitle">{dayName(d.day, { weekday: 'short', month: 'short', day: 'numeric' })}</span>
              <span className="sk-sec skm-fmeta">{d.items.length} {d.items.length === 1 ? 'update' : 'updates'}</span>
            </summary>
            <div className="skm-fbody frl-body">
              <div className="frl-table-wrap">
                <table className="frl-table dul-table">
                  <thead><tr><th>Item</th><th>What</th><th>Details</th><th>Source</th><th>Status</th></tr></thead>
                  <tbody>{d.items.map((r) => <Row key={r.id} r={r} />)}</tbody>
                </table>
              </div>
            </div>
          </details>
        ))}
        {days.length > shown.length ? <button type="button" className="sk-btn is-small frl-add-btn" onClick={() => setAll(true)}>Show older days</button> : null}
      </div>
    </details>
  );
}
