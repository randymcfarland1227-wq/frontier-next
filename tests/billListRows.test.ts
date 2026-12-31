import assert from 'node:assert/strict';
import { test } from 'node:test';
import { billListRows } from '../lib/billListRows';
import type { BillDue } from '../lib/schedule';

const due = (id: string, name: string, days: number, amount: number): BillDue =>
  ({ bill: { id, name, amount }, due: `2026-12-${String(20 + days).padStart(2, '0')}`, days, key: `bill:${id}` }) as unknown as BillDue;

// The overdue pop-out keeps the keys it was opened with; marking a bill paid takes it out of Money's open dues.
const opened = [due('fios', 'Fios', -3, 100), due('toyota', 'Toyota', -2, 330), due('bge', 'BGE', -1, 80)];
const keys = opened.map(d => d.key);

test('marking an overdue bill paid takes it out of the list (Randy 12-31)', () => {
  const before = billListRows(keys, opened, {});
  assert.deepEqual(before.rows.map(r => r.due.bill.name), ['Fios', 'Toyota', 'BGE']);
  assert.equal(before.paid, 0);
  // Paid: Money drops it from the open dues and logs a paid date.
  const after = billListRows(keys, opened.filter(d => d.key !== 'bill:toyota'), { 'bill:toyota': '2026-12-31' });
  assert.deepEqual(after.rows.map(r => r.due.bill.name), ['Fios', 'BGE']);
  assert.ok(after.rows.every(r => r.k !== 'bill:toyota'), 'no struck-out "Paid" row left behind');
  assert.equal(after.paid, 1);
});

test('a paid date alone is enough, even while the bill is still in the dues', () => {
  const { rows, paid } = billListRows(keys, opened, { 'bill:fios': '2026-12-31' });
  assert.deepEqual(rows.map(r => r.k), ['bill:toyota', 'bill:bge']);
  assert.equal(paid, 1);
});

test('four paid with the list open leave no leftover rows', () => {
  const eight = [...opened, due('a', 'A', -6, 1), due('b', 'B', -5, 2), due('c', 'C', -4, 3), due('d', 'D', -7, 4), due('e', 'E', -8, 5)];
  const paidKeys = ['bill:a', 'bill:b', 'bill:c', 'bill:d'];
  const { rows, paid } = billListRows(eight.map(d => d.key), eight.filter(d => !paidKeys.includes(d.key)), Object.fromEntries(paidKeys.map(k => [k, '2026-12-31'])));
  assert.equal(paid, 4);
  assert.deepEqual(rows.map(r => r.due.bill.name), ['E', 'Fios', 'Toyota', 'BGE']);
});

test('set aside ones go to the aside list; a paid set-aside one leaves both', () => {
  const aside = (k: string) => k === 'bill:toyota' || k === 'bill:bge';
  const open = billListRows(keys, opened, {}, aside);
  assert.deepEqual(open.rows.map(r => r.k), ['bill:fios']);
  assert.deepEqual(open.aside.map(r => r.k), ['bill:toyota', 'bill:bge']);
  const paidOne = billListRows(keys, opened.filter(d => d.key !== 'bill:bge'), { 'bill:bge': '2026-12-31' }, aside);
  assert.deepEqual(paidOne.aside.map(r => r.k), ['bill:toyota']);
  assert.equal(paidOne.paid, 1);
});
