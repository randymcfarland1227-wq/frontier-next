/**
 * Follow-ups that wait on a payment (Randy, Dec 23: "subtasks within the pay task", e.g. send a goodwill
 * letter only once that bill is paid).
 *
 * A bill pinned to Doing now is the "Pay …" task, and its pop-out can hold subtasks. Paying the bill
 * (Paid anywhere, or checking it off in Doing now) takes that task away, so its open subtasks would go
 * with it. Instead, each open subtask becomes its own Self task, put on deck in Doing now, with the pay
 * task's plan note in its details, and a reminder pops up (BillFollowUpPop) the moment it's marked paid.
 * Subtasks already done, linked to a finance item (`fin`) or linked in from another task (`pin`) stay put.
 */
import { addSelfItems, type SelfItem } from './adapters/self';
import { DECK, loadLanes, pinKey, placePin, updatePinDetails } from './priorityPins';

/** Fired after a carry-over, so BillFollowUpPop can show the reminder. */
export const BILL_FOLLOWUPS_EVENT = 'lifehub:bill-followups';
export type BillFollowUpNotice = { bill: string; items: Array<{ key: string; title: string; note?: string }> };

export function carryBillFollowUps(dueKey: string, billName: string): SelfItem[] | null {
  const key = pinKey('radall', dueKey);
  const entry = loadLanes()[key];
  const subs = entry?.subs || [];
  const open = subs.filter((s) => !s.done && !s.fin && !s.pin && s.text.trim());
  if (!open.length) return null;
  const from = `After paying ${billName}.`;
  const detail = [from, entry?.note?.trim()].filter(Boolean).join('\n\n');
  const items = addSelfItems(open.map((s) => ({ title: s.text, detail })));
  // addSelfItems puts the new ones first, in the order given.
  items.slice(0, open.length).forEach((it) => placePin(pinKey('self', it.id), DECK));
  const keep = subs.filter((s) => !open.includes(s));
  updatePinDetails(key, { subs: keep.length ? keep : undefined });
  if (typeof window !== 'undefined') {
    const notice: BillFollowUpNotice = {
      bill: billName,
      items: items.slice(0, open.length).map((it) => ({ key: pinKey('self', it.id), title: it.title, note: entry?.note?.trim() || undefined })),
    };
    window.dispatchEvent(new CustomEvent(BILL_FOLLOWUPS_EVENT, { detail: notice }));
  }
  return items;
}
