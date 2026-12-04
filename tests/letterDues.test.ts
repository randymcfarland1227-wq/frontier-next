import assert from 'node:assert/strict';
import { test } from 'node:test';
import { debtDues, debtDueKey, type DebtItem } from '../lib/debtFile';

const item = (id: string, due?: string, extra: Partial<DebtItem> = {}): DebtItem => ({ id, group: 'md', name: id, amount: 6, status: 'toll notice', timeline: [], due, pay: 'DriveEzMD.com', ...extra });

test('every unpaid letter with a pay-by date becomes a bill; paid, gone, unverified and undated ones do not', () => {
  const today = new Date(2026, 11, 4);
  const items = [item('toll', '2026-11-30'), item('soon', '2026-12-10'), item('paid', '2026-12-10'), item('gone', '2026-12-10'), item('maybe', '2026-12-10', { unverified: true }), item('none'), item('done-here', '2026-12-08')];
  const dues = debtDues(items, { paid: { status: 'paid' }, gone: { status: 'gone' } }, new Set([debtDueKey(items[6])]), today);
  assert.deepEqual(dues.map(d => [d.bill.name, d.days]), [['soon', 6]], 'letters due before 12/4 stay on their liability items');
  assert.equal(dues[0].key, 'money:debt:soon:2026-12-10');
  assert.equal(dues[0].bill.amount, 6);
});
