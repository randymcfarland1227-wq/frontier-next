import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isNotMine, isNotMineDue, isNotMineInbox, isNotMinePaid, withoutNotMine } from '../lib/notMine';
import type { BillDue } from '../lib/schedule';
import type { InboxItem } from '../lib/routineInbox';

const due = (name: string, key = `money:sub:sub-1:2026-12-28`): BillDue => ({ bill: { id: 'x', name, kind: 'bill' } as BillDue['bill'], due: '2026-12-28', days: -1, key });
const item = (p: Partial<InboxItem>): InboxItem => ({ id: 'x', group: 'payments', title: '', at: 'x', ...p });

test('the Xfinity Mobile bill is hidden, other bills are not', () => {
  assert.equal(isNotMineDue(due('Xfinity Mobile')), true);
  assert.equal(isNotMineDue(due('Verizon Fios')), false);
  assert.deepEqual(withoutNotMine([due('Xfinity Mobile'), due('Root Insurance')]).map(d => d.bill.name), ['Root Insurance']);
});

test('the Xfinity Mobile collection stays (credit report)', () => {
  assert.equal(isNotMine('Get Xfinity Mobile (Credence) balance + offer'), false);
  assert.equal(isNotMineDue(due('Xfinity Mobile', 'money:debt:xfinity-tsi:2027-01-10')), false);
  assert.equal(isNotMineInbox(item({ id: 'update-debt-xfinity-tsi-2026-12-24', group: 'debts', kind: 'update', title: 'Added: Xfinity Mobile, new collector and offer' })), false);
  assert.equal(isNotMineInbox(item({ id: 'debt-xfinity-tsi-offer-1', group: 'payments', title: 'Xfinity Mobile: $153.60 offer ends Dec 25', detail: 'Transworld (TSI) will settle' })), false);
});

test('daily update items about the bill are hidden', () => {
  assert.equal(isNotMineInbox(item({ id: 'update-xfinity-mobile-2026-12-26', kind: 'update', title: 'Added: Xfinity Mobile bill' })), true);
  assert.equal(isNotMineInbox(item({ id: 'pay-xfinity-autopay-declined-2026-12', title: 'Xfinity autopay $105.74 declined (12/1)' })), true);
  assert.equal(isNotMineInbox(item({ id: 'other-xfinity-line-suspended-2026-12-26', group: 'other', title: 'Xfinity suspended your iPhone line' })), true);
  assert.equal(isNotMineInbox(item({ id: 'update-root-2026-12-26', title: 'Changed: Root Insurance', bill: { name: 'Root Insurance', due: '2026-12-26', status: 'failed' } as InboxItem['bill'] })), false);
});

test('a Paid mark on the bill earns no credit', () => {
  assert.equal(isNotMinePaid('radall', 'money:sub:sub-1:2026-12-28', 'Paid Xfinity Mobile'), true);
  assert.equal(isNotMinePaid('radall', 'money:bill:rootinsurance:2026-12-26', 'Paid Root Insurance'), false);
  assert.equal(isNotMinePaid('ticktick', 'abc', 'Call Xfinity'), false);
});
