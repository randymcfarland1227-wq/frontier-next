import assert from 'node:assert/strict';
import { test } from 'node:test';
import { applyBillEdits, isOverdue } from '../lib/billEdits';
import type { BillDue } from '../lib/schedule';

const bill = { id: 'money:gforce', name: 'G Force', amount: 40, kind: 'bill' as const };
const due = (d: string, days: number): BillDue => ({ bill, due: d, days, key: `money:bill:gforce:${d}` });
const today = new Date('2026-11-30T12:00:00');

test('a later Pay by holds a past-due bill off Overdue until that date', () => {
  const [d] = applyBillEdits([due('2026-11-25', -5)], { 'money:bill:gforce:2026-11-25': { payBy: '2026-12-12', at: 'x' } }, today, {});
  assert.equal(d.due, '2026-12-12');
  assert.equal(d.orig, '2026-11-25');
  assert.equal(d.days, 12);
  assert.equal(isOverdue(d), false);
});

test('once the Pay by date passes it is overdue again', () => {
  const [d] = applyBillEdits([due('2026-11-10', -20)], { 'money:bill:gforce:2026-11-10': { payBy: '2026-11-20', at: 'x' } }, today, {});
  assert.equal(d.due, '2026-11-20');
  assert.equal(isOverdue(d), true);
});

test('no Pay by: past due stays overdue', () => {
  const [d] = applyBillEdits([due('2026-11-25', -5)], {}, today, {});
  assert.equal(isOverdue(d), true);
});
