import assert from 'node:assert/strict';
import { test } from 'node:test';
import { feeDeadlines, findingKeyOfDue } from '../lib/feeDeadlines';
import type { BillDue } from '../lib/schedule';
import type { FindingStore } from '../lib/finFindings';

const today = '2026-12-15';
const bill = (id: string, extra: Partial<BillDue['bill']> = {}) => ({ id, name: id, amount: 40, kind: 'bill' as const, ...extra });
const due = (id: string, d: string, days: number, extra: Partial<BillDue> = {}, b: Partial<BillDue['bill']> = {}): BillDue => ({ bill: bill(id, b), due: d, days, key: `${id}:${d}`, ...extra });

test('a past-due bill held to its Pay by date shows, with the day it was due', () => {
  const held = due('money:gforce', '2026-12-20', 5, { orig: '2026-12-08' }, { payBy: '2026-12-20' });
  const [row] = feeDeadlines([held], {}, {}, today);
  assert.equal(row.kind, 'grace');
  assert.equal(row.by, '2026-12-20');
  assert.equal(row.daysLeft, 5);
  assert.equal(row.wasDue, '2026-12-08');
});

test('an upcoming bill with a later Pay by shows without a was-due day', () => {
  const [row] = feeDeadlines([due('money:verizon', '2026-12-18', 3, {}, { payBy: '2026-12-28' })], {}, {}, today);
  assert.equal(row.by, '2026-12-28');
  assert.equal(row.wasDue, undefined);
});

test('paid, skipped, no Pay by, or a Pay by already past: no row', () => {
  const rows = feeDeadlines([
    due('a', '2026-12-20', 5, {}, { payBy: '2026-12-22' }),
    due('b', '2026-12-20', 5, { skipped: true }, { payBy: '2026-12-22' }),
    due('c', '2026-12-20', 5),
    due('d', '2026-12-10', -5, {}, { payBy: '2026-12-12' }),
  ], { 'a:2026-12-20': 'x' }, {}, today);
  assert.deepEqual(rows, []);
});

test('a far-off Pay by waits until it is within the window; a held one always shows', () => {
  const far = due('far', '2027-02-01', 48, {}, { payBy: '2027-02-10' });
  const heldFar = due('heldFar', '2027-02-10', 57, { orig: '2026-12-01' }, { payBy: '2027-02-10' });
  const rows = feeDeadlines([far, heldFar], {}, {}, today);
  assert.deepEqual(rows.map(r => r.d.bill.id), ['heldFar']);
});

test('a stepped tax ticket shows today\'s step and what it becomes after', () => {
  const findings: FindingStore = { 'own:wv-tax': { key: 'own:wv-tax', name: 'County tax', schedule: [{ by: '2026-12-31', amount: 120 }, { by: '2026-11-30', amount: 115 }, { by: '2027-01-31', amount: 126 }], at: 'x' } };
  const d = due('money:debt:own:wv-tax', '2026-12-31', 16, { key: 'money:debt:own:wv-tax:2026-12-31' });
  const [row] = feeDeadlines([d], {}, findings, today);
  assert.equal(row.kind, 'step');
  assert.equal(row.by, '2026-12-31');
  assert.deepEqual(row.next, { by: '2027-01-31', amount: 126 });
  assert.equal(row.steps?.[0].by, '2026-11-30');
});

test('a single-step or paid item is not a step row', () => {
  const findings: FindingStore = {
    'own:one': { key: 'own:one', schedule: [{ by: '2026-12-31', amount: 50 }], at: 'x' },
    'own:paid': { key: 'own:paid', paid: true, schedule: [{ by: '2026-12-31', amount: 50 }, { by: '2027-01-31', amount: 55 }], at: 'x' },
  };
  const rows = feeDeadlines([
    due('one', '2026-12-31', 16, { key: 'money:debt:own:one:2026-12-31' }),
    due('paid', '2026-12-31', 16, { key: 'money:debt:own:paid:2026-12-31' }),
  ], {}, findings, today);
  assert.deepEqual(rows, []);
});

test('rows sort by the last day to pay', () => {
  const rows = feeDeadlines([
    due('late', '2026-12-20', 5, {}, { payBy: '2026-12-29' }),
    due('soon', '2026-12-16', 1, {}, { payBy: '2026-12-17' }),
  ], {}, {}, today);
  assert.deepEqual(rows.map(r => r.d.bill.id), ['soon', 'late']);
});

test('findingKeyOfDue reads the own: key back out of a letter due key', () => {
  assert.equal(findingKeyOfDue('money:debt:own:wv-tax:2026-12-31'), 'own:wv-tax');
  assert.equal(findingKeyOfDue('money:debt:letter-7:2026-12-31'), undefined);
  assert.equal(findingKeyOfDue('money:bill:gforce:2026-12-31'), undefined);
});
