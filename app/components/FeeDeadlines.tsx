'use client';

import { BrandMark } from './BrandLogo';
import { useRowMenu } from './RowMenu';
import { FEE_HOT_DAYS, type FeeDeadline } from '../../lib/feeDeadlines';
import { payTag } from '../../lib/payTag';
import { fromDayKey, money, type BillDue } from '../../lib/schedule';

/**
 * Pay by these dates to skip a fee (Money, 2026-12-15): one row per last day to pay before a late fee, a shut-off or a higher
 * amount. The date is the biggest thing on the row; the line under the name says what happens after it.
 */
const short = (key: string) => fromDayKey(key).toLocaleDateString([], { month: 'short', day: 'numeric' });
const withDay = (key: string) => fromDayKey(key).toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' });
const left = (n: number) => (n <= 0 ? 'Today' : n === 1 ? 'Tomorrow' : `${n} days left`);

function afterText(f: FeeDeadline): string {
  if (f.kind === 'step') return f.next ? `Goes up to ${money(f.next.amount)} after ${short(f.by)}.` : `Last step: after ${short(f.by)} it's past due.`;
  if (f.d.bill.payByWhy) return f.d.bill.payByWhy;
  return `After ${short(f.by)} a late fee or a shut-off can apply.`;
}

function FeeRow({ f, onPaid, onOpen }: { f: FeeDeadline; onPaid: (d: BillDue) => void; onOpen: (key: string) => void }) {
  const { d } = f;
  const hot = f.daysLeft <= FEE_HOT_DAYS;
  const sub = f.wasDue ? `Was due ${short(f.wasDue)} · no fee until ${withDay(f.by)}` : f.kind === 'step' ? `${money(d.bill.amount) || 'This amount'} if paid by ${withDay(f.by)}` : `Due ${short(d.orig || d.due)} · no fee until ${withDay(f.by)}`;
  const { bind, menu, open } = useRowMenu(() => [
    { label: 'Details & history', onSelect: () => onOpen(d.key) },
    { label: 'Mark paid', onSelect: () => onPaid(d) },
  ], d.bill.name);
  const date = fromDayKey(f.by);
  const tag = payTag(d);
  return (
    <li className={`mny-fee-row${hot ? ' is-hot' : ''}`} {...bind}>
      <span className="mny-fee-date" aria-hidden="true">
        <b>{date.getDate()}</b>
        <small>{date.toLocaleDateString([], { month: 'short' })} · {date.toLocaleDateString([], { weekday: 'short' })}</small>
      </span>
      <span className="mny-fee-main">
        <span className="mny-fee-name">
          <i className={`mny-kind is-${tag.tone}`}>{tag.label}</i>
          <BrandMark name={`${d.bill.name} ${d.bill.notes || ''}`} size={18} />
          <button type="button" className="mny-item-link" onClick={() => onOpen(d.key)} title="Details">{d.bill.name}</button>
        </span>
        <small className="mny-fee-sub">{sub}</small>
        <small className="mny-fee-after">{afterText(f)}</small>
      </span>
      <span className="mny-fee-left">{left(f.daysLeft)}</span>
      <span className="mny-fee-amt">{money(d.bill.amount) || '?'}</span>
      <span className="mny-fee-tools">
        <button type="button" className="sk-btn is-small mny-pay-btn" onClick={() => onPaid(d)} aria-label={`Mark ${d.bill.name} paid`} title="Mark paid on Life Hub">
          Paid
        </button>
        <button type="button" className="shop-more" aria-haspopup="menu" aria-label={`More for ${d.bill.name}`} title="More (or right-click / long-press)" onClick={e => open(e.currentTarget)}>⋯</button>
      </span>
      {menu}
    </li>
  );
}

export function FeeDeadlineList({ rows, onPaid, onOpen }: { rows: FeeDeadline[]; onPaid: (d: BillDue) => void; onOpen: (key: string) => void }) {
  return (
    <ul className="mny-fee-list">
      {rows.map(f => (
        <FeeRow key={f.d.key} f={f} onPaid={onPaid} onOpen={onOpen} />
      ))}
    </ul>
  );
}
