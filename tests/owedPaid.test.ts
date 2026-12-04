import test from 'node:test';
import assert from 'node:assert/strict';
import { paidOnFinding } from '../app/components/OutstandingView';

test('paid payments come off a line: ticked in the pop-out or paid in the ledger', () => {
  const f = { key: 'k', at: '', amount: 1290, payments: [
    { id: 'p1', amount: 75, due: '2026-11-30' },
    { id: 'p2', amount: 75, due: '2026-12-30', paid: true },
    { id: 'p3', amount: 75, due: '2027-01-30' },
  ] };
  assert.equal(paidOnFinding(f, { 'money:find:p1:2026-11-30': '2026-11-30' }), 150);
  assert.equal(paidOnFinding(undefined, {}), 0);
});
