import assert from 'node:assert/strict';
import { test } from 'node:test';
import { briefBuckets, daysToCycleEnd, type BriefSection } from '../lib/dailyBrief';
import type { BillDue } from '../lib/schedule';

const due = (id: string, name: string, days: number, amount: number, kind?: string): BillDue =>
  ({ bill: { id, name, amount, ...(kind ? { kind } : {}) }, due: `2026-12-${String(10 + days).padStart(2, '0')}`, days, key: `bill:${id}` }) as unknown as BillDue;

test('pay cycle ends next Tuesday', () => {
  assert.equal(daysToCycleEnd(new Date('2026-12-10T12:00:00')), 5); // Thu → Tue 12/15
  assert.equal(daysToCycleEnd(new Date('2026-12-15T12:00:00')), 7); // Tue → next Tue
  assert.equal(daysToCycleEnd(new Date('2026-12-14T12:00:00')), 1); // Mon → Tue
});

test('overdue rent folds into one Rent row with its own total', () => {
  const bills = [due('rent-old', 'Overdue Rent Portion (Oct-November)-', -2, 736), due('toyota', 'Toyota', -1, 330), due('rent-dec', 'December Rent', -1, 400)];
  const sections: BriefSection[] = [{ id: 'money', label: '', rows: bills.map(d => ({ id: `bill:${d.key}`, title: d.bill.name, note: '', go: 'money' as const })) }];
  const [today] = briefBuckets(sections, bills, [], [], [], new Date('2026-12-10T12:00:00'));
  const late = today.rows[0].children!;
  assert.deepEqual(late.map(r => r.title), ['Rent', 'Toyota']);
  assert.equal(late[0].amount, 1136);
  assert.deepEqual(late[0].plKeys, ['bill:rent-old', 'bill:rent-dec']);
});

test('This week lists unpaid payments till next Tuesday, each with a Paid circle', () => {
  const bills = [due('a', 'Dave Advance Repay', 5, 111), due('b', 'Cloudflare', 6, 5.15), due('c', 'Tilt Advance Repay', 1, 29), due('d', 'Old', -1, 9)];
  const week = briefBuckets([{ id: 'money', label: '', rows: [] }], bills, [], [], [], new Date('2026-12-10T12:00:00'))[1];
  assert.deepEqual(week.rows.map(r => r.title), ['Tilt Advance Repay', 'Dave Advance Repay']);
  assert.ok(week.rows.every(r => r.payKey && r.ids.length));
  assert.match(week.hint, /\$140 to pay by Tue/);
});
