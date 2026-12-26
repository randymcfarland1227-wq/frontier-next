/**
 * Payment updates on Life Hub (lib/billUpdates.ts):
 *  - PaymentStatusControls: in every payment's pop-out (under "Edit amount, date or note"): what the last update
 *    said, "Didn't go through" (opens it again even if it was marked paid), and "+ Another payment" for a second
 *    payment of the same bill (Root: the reinstatement on the 10th, the regular one on the 26th).
 *  - PutOnMoney: a Daily Updates row's "Put on Money…" form, filled in from the update's words, for news the
 *    daily check wrote as text only.
 * Saved in money meta (`upd:*`, cloud-synced). The sheet isn't written.
 */
import { useState } from 'react';
import { BILL_UPDATE_TEXT, billUpdateEntry, guessFromText, inboxUpdateEntry, type BillUpdateStatus } from '../../lib/billUpdates';
import { useBillUpdateFor } from '../../lib/billUpdatesShown';
import { removeMeta, setMeta } from '../../lib/moneyMeta';
import { fromDayKey, money, type BillDue } from '../../lib/schedule';
import type { InboxItem } from '../../lib/routineInbox';
import './payment-updates.css';

const shortDay = (k: string) => fromDayKey(k).toLocaleDateString([], { month: 'short', day: 'numeric' });
const STATUS_PICKS: Array<[BillUpdateStatus, string]> = [['due', 'Still due'], ['failed', "Didn't go through"], ['paid', 'Paid']];

export function PaymentStatusControls({ due }: { due: BillDue }) {
  const upd = useBillUpdateFor(due.key);
  const [adding, setAdding] = useState(false);
  const [day, setDay] = useState('');
  const [amount, setAmount] = useState(due.bill.amount !== undefined ? String(due.bill.amount) : '');
  const [said, setSaid] = useState('');
  const mine = upd?.source === 'hub';
  const failed = () => {
    const { key, patch } = billUpdateEntry(due, 'failed');
    setMeta(key, patch);
    setSaid('Marked as not gone through. It shows as owed again until you mark it paid.');
  };
  const add = () => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return;
    const n = amount.trim() ? Number(amount.replace(/[$,]/g, '')) : undefined;
    const { key, patch } = billUpdateEntry(due, 'due', { due: day, amount: n !== undefined && Number.isFinite(n) ? n : undefined });
    setMeta(key, patch);
    setAdding(false);
    setSaid(`Added another ${due.bill.name} payment on ${shortDay(day)}. It has its own row and its own Paid.`);
  };
  return (
    <div className="pay-upd">
      {upd ? (
        <p className="mb-dim pay-upd-note">
          {upd.source === 'routine' ? 'Daily update' : 'Update'}: {BILL_UPDATE_TEXT[upd.status].toLowerCase()}
          {upd.amount !== undefined ? ` · ${money(upd.amount)}` : ''}{upd.note ? ` · ${upd.note}` : ''}
          {upd.link ? <> · <a href={upd.link} target="_blank" rel="noreferrer">email</a></> : null}
          {mine ? <> · <button type="button" className="pay-upd-undo" onClick={() => { if (upd) removeMeta(upd.id); setSaid(''); }}>Undo</button></> : null}
        </p>
      ) : null}
      <div className="pay-upd-acts">
        {upd?.status === 'failed' ? null : <button type="button" className="sk-btn is-small" onClick={failed}>Didn’t go through</button>}
        <button type="button" className="sk-btn is-small" aria-expanded={adding} onClick={() => setAdding(a => !a)}>+ Another payment</button>
      </div>
      {adding ? (
        <div className="pay-upd-form">
          <label>Due <input type="date" value={day} onChange={e => setDay(e.target.value)} /></label>
          <label>Amount <input inputMode="decimal" value={amount} onChange={e => setAmount(e.target.value)} placeholder="$0.00" /></label>
          <button type="button" className="sk-btn is-small is-prominent" onClick={add} disabled={!day}>Add payment</button>
        </div>
      ) : null}
      {said ? <p className="mb-saved" role="status">{said}</p> : null}
    </div>
  );
}

/** A Daily Updates row → one payment on Money. */
export function PutOnMoney({ item, name, onDone }: { item: InboxItem; name: string; onDone: () => void }) {
  const guess = guessFromText([item.title, item.detail, ...(item.notes || [])].filter(Boolean).join(' · '));
  const [bill, setBill] = useState(item.bill?.name || name);
  const [day, setDay] = useState(item.bill?.due || guess.due || '');
  const [amount, setAmount] = useState(String(item.bill?.amount ?? guess.amount ?? ''));
  const [status, setStatus] = useState<BillUpdateStatus>(item.bill?.status || guess.status);
  const save = () => {
    const n = amount.trim() ? Number(amount.replace(/[$,]/g, '')) : undefined;
    const { key, patch } = inboxUpdateEntry(item.id, { name: bill, due: day, status, amount: n !== undefined && Number.isFinite(n) ? n : undefined, link: item.link });
    setMeta(key, patch);
    onDone();
  };
  return (
    <div className="pay-upd-form is-row">
      <label>Bill <input value={bill} onChange={e => setBill(e.target.value)} /></label>
      <label>Due <input type="date" value={day} onChange={e => setDay(e.target.value)} /></label>
      <label>Amount <input inputMode="decimal" value={amount} onChange={e => setAmount(e.target.value)} placeholder="$0.00" /></label>
      <label>
        Now
        <select value={status} onChange={e => setStatus(e.target.value as BillUpdateStatus)}>
          {STATUS_PICKS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
      </label>
      <button type="button" className="sk-btn is-small is-prominent" onClick={save} disabled={!bill.trim() || !/^\d{4}-\d{2}-\d{2}$/.test(day)}>Put on Money</button>
      <button type="button" className="sk-btn is-small" onClick={onDone}>Cancel</button>
    </div>
  );
}
