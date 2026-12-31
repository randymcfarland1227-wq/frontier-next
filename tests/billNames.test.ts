import assert from 'node:assert/strict';
import { test } from 'node:test';
import { billNameMatch } from '../lib/billNames';
import { withoutSheetTwins } from '../lib/lifeSubs';
import { matchUpdate, resolveBillUpdates, type BillUpdate } from '../lib/billUpdates';
import type { BillDue } from '../lib/schedule';

const due = (name: string, date: string, amount: number | undefined, kind: BillDue['bill']['kind'] = 'sub', key = `money:${kind}:${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}:${date}`): BillDue =>
  ({ bill: { id: key, name, amount, kind }, due: date, days: 0, key });
const upd = (u: Partial<BillUpdate> & Pick<BillUpdate, 'name' | 'due' | 'status'>): BillUpdate => ({ id: `u-${u.name}-${u.due}`, source: 'routine', at: '2026-12-31T07:00:00.000Z', ...u });
const today = new Date('2026-12-31T09:00:00');

// Randy, Dec 31: AppleCare $10.99 due Jan 1 was hidden as a copy of the Apple subscription ($7.31, Jan 13).
const apple = due('Apple', '2027-01-13', 7.31);
const appleCareHub = due('AppleCare', '2027-01-01', 10.99, 'sub', 'money:lhsub:sub-applecare:2027-01-01');

test('names: a word that only starts the same is another bill', () => {
  assert.equal(billNameMatch('Apple', 'AppleCare'), 'none');
  assert.equal(billNameMatch('Apple', 'Apple Care'), 'loose');
  assert.equal(billNameMatch('AppleCare', 'Apple Care'), 'same');
  assert.equal(billNameMatch('Root', 'Root Insurance'), 'loose');
  assert.equal(billNameMatch('Cap 1 S', 'Cap 1 Sec'), 'loose');
  assert.equal(billNameMatch('G Force', 'GForce'), 'same');
});

test('AppleCare added on Life Hub stays on the list next to the sheet\'s Apple', () => {
  assert.deepEqual(withoutSheetTwins([appleCareHub], [apple]).map(d => d.key), [appleCareHub.key]);
});

test('real copies of a sheet subscription are still left out', () => {
  // Same name, other spelling or a note in brackets: always the sheet's charge that month.
  assert.equal(withoutSheetTwins([due('Google One (200 GB)', '2027-01-27', 2.99, 'sub', 'hub-g1')], [due('Google One', '2027-01-27', 2.99)]).length, 0);
  assert.equal(withoutSheetTwins([due('Apple', '2027-01-12', 7.31, 'sub', 'hub-apple')], [apple]).length, 0);
  // A fuller name close in day and amount: the same charge.
  assert.equal(withoutSheetTwins([due('Claude Pro', '2027-01-11', 21.2, 'sub', 'hub-claude')], [due('Claude', '2027-01-11', 21.2)]).length, 0);
  // A fuller name on another day or for another amount: its own subscription.
  assert.equal(withoutSheetTwins([due('Apple Music', '2027-01-01', 10.99, 'sub', 'hub-music')], [apple]).length, 1);
  assert.equal(withoutSheetTwins([due('Apple Music', '2027-01-13', 10.99, 'sub', 'hub-music')], [apple]).length, 1);
});

test('an AppleCare update makes its own AppleCare payment, not an Apple one', () => {
  const u = upd({ name: 'AppleCare', due: '2027-01-01', amount: 10.99, status: 'due', kind: 'sub' });
  assert.equal(matchUpdate({ ...u, due: '2027-01-12' }, [apple]), undefined, 'not Apple even 1 day apart');
  const r = resolveBillUpdates([apple], [], [u], {}, today);
  assert.equal(r.added.length, 1);
  assert.equal(r.added[0].bill.name, 'AppleCare');
  assert.equal(r.added[0].bill.amount, 10.99);
  assert.equal(r.added[0].key, 'money:upd:sub:applecare:2027-01-01');
  assert.ok(!r.byKey[apple.key], 'the Apple payment is untouched');
});

test('a shorter update name still lands on the known bill\'s name', () => {
  const root = due('Root Insurance', '2026-12-10', 208, 'bill');
  const r = resolveBillUpdates([root], [], [upd({ name: 'Root', due: '2026-12-26', status: 'due' })], {}, today);
  assert.equal(r.added[0].bill.name, 'Root Insurance');
  assert.equal(r.added[0].bill.amount, 208);
});
