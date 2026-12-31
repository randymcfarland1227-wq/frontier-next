/**
 * Money Watch on Life Hub (lib/moneyWatch.ts, Randy Dec 31): the hourly email check's news lands here and nowhere else.
 *  - MoneyAlerts: the three urgent kinds (payment failed; cancel or shutoff within 5 days; due today with no paid
 *    email) as cards at the top of Daily Brief's right column and of Money › Due. Hidden when there are none.
 *  - MoneyWatchHost (mounted once in life-hub.tsx): the pop-out with an email's full story, opened from an alert,
 *    from a Daily Updates row or from anywhere with `openMoneyWatch(id)`.
 * Marking handled or making a task saves the same way as the daily check's updates (routineInbox), so phone and Mac agree.
 */
import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { Dialog } from '../sticker/Dialog';
import { Icon } from '../sticker/Icon';
import { useFold } from './Collapsible';
import { useDayKey } from '../../lib/dayKey';
import { addSelfItem, setSelfHome } from '../../lib/adapters/self';
import { markInboxTasked, setInboxStatus, useInboxStore, type InboxStore } from '../../lib/routineInbox';
import {
  DATE_IS_TEXT, EVENT_INFO, FEED_ID_PREFIX, MONEY_FEED_EVENT, loadFeedRows, money, moneyAlerts,
  type MoneyAlert, type MoneyFeedRow,
} from '../../lib/moneyWatch';
import './money-alerts.css';

const OPEN_EVENT = 'lifehub:open-money-watch';
/** Open an email's pop-out by its update id (`mw:<id>`) or its feed id. */
export const openMoneyWatch = (id: string) => window.dispatchEvent(new CustomEvent(OPEN_EVENT, { detail: id.startsWith(FEED_ID_PREFIX) ? id : `${FEED_ID_PREFIX}${id}` }));

export function useMoneyFeed(): MoneyFeedRow[] {
  const [rows, setRows] = useState<MoneyFeedRow[]>(loadFeedRows);
  useEffect(() => {
    const on = () => setRows(loadFeedRows());
    window.addEventListener(MONEY_FEED_EVENT, on);
    window.addEventListener('lifehub:synced', on);
    return () => {
      window.removeEventListener(MONEY_FEED_EVENT, on);
      window.removeEventListener('lifehub:synced', on);
    };
  }, []);
  return rows;
}

const isHandled = (store: InboxStore) => (id: string) => {
  const i = store[id];
  return Boolean(i && (i.status === 'done' || i.status === 'dismissed'));
};

export function useMoneyAlerts(): MoneyAlert[] {
  const rows = useMoneyFeed();
  const store = useInboxStore();
  const day = useDayKey();
  // Xfinity Mobile and other bills someone else pays are already out of the store (shownInbox): leave them out here too.
  return useMemo(() => moneyAlerts(rows.filter((r) => store[`${FEED_ID_PREFIX}${r.id}`]), new Date(), isHandled(store)), [rows, store, day]); // eslint-disable-line react-hooks/exhaustive-deps
}

const dayText = (key: string) => { const [y, m, d] = key.split('-').map(Number); return new Date(y, m - 1, d).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }); };
const timeText = (iso: string) => new Date(iso).toLocaleString('en-US', { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
const fromToday = (n: number) => (n === 0 ? 'today' : n === 1 ? 'tomorrow' : n === -1 ? 'yesterday' : n > 0 ? `in ${n} days` : `${-n} days ago`);
const daysFrom = (key: string) => { const [y, m, d] = key.split('-').map(Number); const t = new Date(); return Math.round((new Date(y, m - 1, d).getTime() - new Date(t.getFullYear(), t.getMonth(), t.getDate()).getTime()) / 86_400_000); };

/** The urgent cards. `where` keeps the fold separate on Home and on Money. */
export function MoneyAlerts({ where }: { where: 'brief' | 'money' }) {
  const alerts = useMoneyAlerts();
  // The 'brief-' prefix keeps it open on a phone (Collapsible PHONE_OPEN): urgent money news is never folded away by default.
  const [shut, toggle] = useFold(where === 'brief' ? 'brief-money-alerts' : 'brief-money-alerts-money');
  if (!alerts.length) return null;
  return (
    <section className={`mw-alerts is-${where}`} aria-label="Money alerts">
      <header className="mw-alerts-head">
        <button type="button" className="mw-alerts-fold" aria-expanded={!shut} onClick={toggle}>
          <Icon name="chevron" size={11} className="mw-alerts-chev" />
          <span className="mw-alerts-title">Money alerts</span>
          <span className="mw-alerts-count">{alerts.length}</span>
        </button>
        <span className="mw-alerts-hint">From your email, checked every hour</span>
      </header>
      {shut ? null : (
        <ul className="mw-alert-list">
          {alerts.map((a, i) => (
            <li key={a.key} style={{ '--i': i, '--mwk': EVENT_INFO[a.row.event].color } as CSSProperties}>
              <button type="button" className={`mw-alert is-${a.kind}`} onClick={() => openMoneyWatch(a.row.id)} title={`${a.title}: open the full story`}>
                <span className="mw-alert-title">{a.title}</span>
                <span className="mw-alert-mark">{a.mark}</span>
                {a.row.sure ? null : <span className="mw-alert-unsure" title="The check isn't sure which bill this email is about">Not sure which bill</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** The pop-out for one email. Mounted once (life-hub.tsx); opens on `openMoneyWatch`. */
export function MoneyWatchHost() {
  const [openId, setOpenId] = useState<string | null>(null);
  useEffect(() => {
    const on = (e: Event) => setOpenId(String((e as CustomEvent).detail || '') || null);
    window.addEventListener(OPEN_EVENT, on);
    return () => window.removeEventListener(OPEN_EVENT, on);
  }, []);
  const rows = useMoneyFeed();
  const store = useInboxStore();
  const alerts = useMoneyAlerts();
  if (!openId) return null;
  const row = rows.find((r) => `${FEED_ID_PREFIX}${r.id}` === openId);
  if (!row) return null;
  return <MoneyWatchPop row={row} rows={rows} store={store} alert={alerts.find((a) => a.row.id === row.id)} close={() => setOpenId(null)} />;
}

function MoneyWatchPop({ row, rows, store, alert, close }: { row: MoneyFeedRow; rows: MoneyFeedRow[]; store: InboxStore; alert?: MoneyAlert; close: () => void }) {
  const id = `${FEED_ID_PREFIX}${row.id}`;
  const info = EVENT_INFO[row.event];
  const saved = store[id];
  const handled = isHandled(store)(id);
  const title = alert?.title || `${info.verb === 'News' ? 'Read' : 'Check'} ${row.company}`;
  // Newest email decides: show anything newer about the same bill right here.
  const key = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '');
  const newer = rows
    .filter((r) => r.id !== row.id && key(r.company) === key(row.company) && Date.parse(r.emailAt) > Date.parse(row.emailAt))
    .sort((a, b) => Date.parse(b.emailAt) - Date.parse(a.emailAt))[0];
  const makeTask = () => {
    const detail = [
      row.what,
      row.amount !== undefined ? `Amount: ${money(row.amount)}` : 'Amount: not in the email',
      row.date ? `${DATE_IS_TEXT[row.dateIs || 'due']}: ${dayText(row.date)}` : '',
      row.subject ? `Email: “${row.subject}”, ${timeText(row.emailAt)}` : '',
      row.note || '',
      row.link ? `Email link: ${row.link}` : '',
    ].filter(Boolean).join('\n');
    const [t] = addSelfItem(title, detail, { from: { source: 'Money Watch', id, ...(row.link ? { url: row.link } : {}) } });
    setSelfHome(t.id, 'radall');
    markInboxTasked(id, 'Finances');
  };
  return (
    <Dialog label={`${title}: ${info.label}`} onClose={close} className="mw-pop">
      <header className="mw-pop-head" style={{ '--mwk': info.color } as CSSProperties}>
        <span className="mw-pop-kind">{alert ? alert.mark : info.label}</span>
        {row.sure ? null : <span className="mw-pop-kind is-unsure">Not sure which bill</span>}
        {handled ? <span className="mw-pop-kind is-handled">{saved?.task ? `Task in ${saved.task.where}` : 'Handled'}</span> : null}
        <button type="button" className="sk-btn is-small is-icon is-quiet mw-pop-x" onClick={close} aria-label="Close"><Icon name="close" size={14} /></button>
      </header>
      <h2 className="mw-pop-title">{title}</h2>
      <p className="mw-pop-what">{row.what}</p>
      <p className="mw-pop-explain" style={{ '--mwk': info.color } as CSSProperties}><b>{info.label}:</b> {info.explain}</p>
      <dl className="mw-pop-facts">
        <div><dt>Company</dt><dd>{row.company}</dd></div>
        <div><dt>Amount</dt><dd>{row.amount !== undefined ? <b>{money(row.amount)}</b> : 'Not in the email'}</dd></div>
        <div><dt>{DATE_IS_TEXT[row.dateIs || 'due']}</dt><dd>{row.date ? <>{dayText(row.date)} <em>{fromToday(daysFrom(row.date))}</em></> : 'No date in the email'}</dd></div>
        <div className="is-wide"><dt>Email</dt><dd>{row.subject ? `“${row.subject}”` : 'No subject'}<small>{timeText(row.emailAt)}</small></dd></div>
        {row.note ? <div className="is-wide"><dt>Note</dt><dd>{row.note}</dd></div> : null}
        {row.sure ? null : <div className="is-wide is-unsure"><dt>Which bill</dt><dd>The check isn&rsquo;t sure which bill this email is about. Open the email to see.</dd></div>}
        {newer ? <div className="is-wide is-newer"><dt>Newer email</dt><dd>{EVENT_INFO[newer.event].label}: {newer.what}<small>{timeText(newer.emailAt)} · the newest email is what counts</small></dd></div> : null}
      </dl>
      <p className="mw-pop-from">Found by the hourly Money Watch check{row.found ? `, ${timeText(row.found)}` : ''}. It only reads your email; it never pays, replies or deletes.</p>
      <footer className="mw-pop-actions">
        {row.link ? <a className="sk-btn" href={row.link} target="_blank" rel="noreferrer"><Icon name="mail" size={14} />Open the email</a> : null}
        {saved?.task ? null : <button type="button" className="sk-btn" onClick={makeTask}><Icon name="todo" size={14} />Make a Finance task</button>}
        {handled
          ? <button type="button" className="sk-btn is-quiet" onClick={() => setInboxStatus([id], undefined)}>Not handled yet</button>
          : <button type="button" className="sk-btn is-prominent" onClick={() => { setInboxStatus([id], 'done'); close(); }}><Icon name="check" size={14} />Mark handled</button>}
      </footer>
    </Dialog>
  );
}
