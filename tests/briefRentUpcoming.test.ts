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

test('This week folds payments till next Tuesday into one pop-out row', () => {
  const bills = [due('a', 'Dave Advance Repay', 5, 111), due('b', 'Cloudflare', 6, 5.15), due('c', 'Tilt Advance Repay', 1, 29), due('d', 'Old', -1, 9)];
  const week = briefBuckets([{ id: 'money', label: '', rows: [] }], bills, [], [], [], new Date('2026-12-10T12:00:00'))[1];
  assert.equal(week.rows.length, 1);
  assert.equal(week.rows[0].title, 'Upcoming Due');
  assert.deepEqual(week.rows[0].plKeys, ['bill:c', 'bill:a']);
  assert.equal(week.rows[0].plTitle, 'Upcoming Due');
  assert.match(week.hint, /\$140 to pay by Tue/);
});

test('overdue credit cards, cash advances and subscriptions each fold into one row with its own total (Randy 12-17)', () => {
  const bills = [
    due('cap1', 'Cap 1 V', -5, 25, 'card'), due('ml', 'MoneyLion', -4, 33.99, 'cash'), due('fios', 'Fios', -3, 100, 'bill'),
    due('indigo', 'Indigo', -2, 40, 'card'), due('cleo', 'Cleo', -1, 5.99, 'sub'), due('dave', 'Dave', -1, 111, 'cash'), due('spot', 'Spotify', -1, 13.71, 'sub'),
  ];
  const sections: BriefSection[] = [{ id: 'money', label: '', rows: bills.map(d => ({ id: `bill:${d.key}`, title: d.bill.name, note: '', go: 'money' as const })) }];
  const [today] = briefBuckets(sections, bills, [], [], [], new Date('2026-12-10T12:00:00'));
  const late = today.rows[0].children!;
  assert.deepEqual(late.map(r => r.title), ['Credit cards', 'Cash advances', 'Fios', 'Subscriptions']);
  assert.equal(late[0].amount, 65);
  assert.deepEqual(late[0].plKeys, ['bill:cap1', 'bill:indigo']);
  assert.equal(late[0].plTitle, 'Credit cards');
  assert.equal(late[1].amount, 144.99);
  assert.deepEqual(late[1].plKeys, ['bill:ml', 'bill:dave']);
  assert.equal(Math.round(late[3].amount! * 100), 1970);
  assert.deepEqual(late[3].plKeys, ['bill:cleo', 'bill:spot']);
});

test('a lone credit card stays its own row', () => {
  const bills = [due('cap1', 'Cap 1 V', -5, 25, 'card'), due('fios', 'Fios', -3, 100, 'bill')];
  const sections: BriefSection[] = [{ id: 'money', label: '', rows: bills.map(d => ({ id: `bill:${d.key}`, title: d.bill.name, note: '', go: 'money' as const })) }];
  const late = briefBuckets(sections, bills, [], [], [], new Date('2026-12-10T12:00:00'))[0].rows[0].children!;
  assert.deepEqual(late.map(r => r.title), ['Cap 1 V', 'Fios']);
});
