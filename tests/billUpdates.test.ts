import assert from 'node:assert/strict';
import { test } from 'node:test';
import { applyCycleUpdates, collectBillUpdates, crossedDues, guessFromText, matchUpdate, resolveBillUpdates, type BillUpdate } from '../lib/billUpdates';
import type { MoneyItem, MoneyModel } from '../lib/money';
import type { BillDue } from '../lib/schedule';

const today = new Date('2026-12-26T19:00:00');
const due = (name: string, date: string, amount: number, kind = 'bill', key = `money:${kind}:${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}:${date}`): BillDue =>
  ({ bill: { id: key, name, amount, kind }, due: date, days: 0, key });
const upd = (u: Partial<BillUpdate> & Pick<BillUpdate, 'name' | 'due' | 'status'>): BillUpdate => ({ id: `u-${u.name}-${u.due}`, source: 'routine', at: '2026-12-26T17:00:00.000Z', ...u });

const rootDec10 = due('Root Insurance', '2026-12-10', 208);
const rootZip = due('Root Insurance ($204 plan)', '2026-12-24', 52.5, 'paylater');

test('Root: a second payment the same month gets its own row, owed, and the 10th stays paid', () => {
  const paidAt = { [rootDec10.key]: '2026-12-10T15:00:00.000Z' };
  const r = resolveBillUpdates([rootDec10, rootZip], [], [upd({ name: 'Root Insurance', due: '2026-12-26', amount: 210.67, status: 'failed' })], paidAt, today);
  assert.equal(r.added.length, 1);
  assert.equal(r.added[0].key, 'money:upd:bill:root-insurance:2026-12-26');
  assert.equal(r.added[0].bill.amount, 210.67);
  assert.equal(r.added[0].days, 0);
  assert.ok(r.paidAt[rootDec10.key], 'the 10th stays paid');
  assert.ok(!r.paidAt[r.added[0].key], 'the 26th is owed');
  assert.ok(!r.byKey[rootZip.key], "the Zip plan isn't touched");
});

test("didn't go through after a Paid tap opens it again; a newer Paid tap wins back", () => {
  const paidAt = { [rootDec10.key]: '2026-12-10T15:00:00.000Z' };
  const failed = upd({ name: 'Root', due: '2026-12-11', status: 'failed', at: '2026-12-12T10:00:00.000Z' });
  assert.ok(!resolveBillUpdates([rootDec10], [], [failed], paidAt, today).paidAt[rootDec10.key]);
  const repaid = upd({ name: 'Root Insurance', due: '2026-12-10', status: 'paid', onKey: rootDec10.key, source: 'hub', at: '2026-12-13T10:00:00.000Z' });
  assert.ok(resolveBillUpdates([rootDec10], [], [failed, repaid], {}, today).paidAt[rootDec10.key]);
  // An old "didn't go through" doesn't undo a newer Paid tap.
  assert.ok(resolveBillUpdates([rootDec10], [], [failed], { [rootDec10.key]: '2026-12-20T10:00:00.000Z' }, today).paidAt[rootDec10.key]);
});

test('matching: same bill within 3 days, best name first; pay later only when asked', () => {
  assert.equal(matchUpdate(upd({ name: 'root insurance', due: '2026-12-12', status: 'due' }), [rootDec10, rootZip])?.key, rootDec10.key);
  assert.equal(matchUpdate(upd({ name: 'Root Insurance', due: '2026-12-25', status: 'due' }), [rootDec10, rootZip]), undefined);
  assert.equal(matchUpdate(upd({ name: 'Root Insurance ($204 plan)', due: '2026-12-25', status: 'due', kind: 'paylater' }), [rootDec10, rootZip])?.key, rootZip.key);
  assert.equal(matchUpdate(upd({ name: 'Roo', due: '2026-12-10', status: 'due' }), [rootDec10]), undefined, 'too short to match loosely');
});

const cell = (r: number, c: number, text: string) => ({ tab: 'Randy', r, c, text, formula: false, struck: true });
const atlasRow: MoneyItem = {
  id: 'money:card:atlas:2026-12-04', logged: true, kind: 'card', name: 'Atlas', amount: 47.04, date: '2026-12-04', dateText: '12/4/2026', skipped: true,
  cells: { name: cell(10, 18, 'Atlas'), amount: cell(10, 19, '$47.04'), date: cell(10, 20, '12/4/2026') },
};
const model = (items: MoneyItem[]) => ({ items } as unknown as MoneyModel);

test("Atlas: the one crossed-out row shows as the next statement, open, once an update gives its new day", () => {
  const next = applyCycleUpdates(model([atlasRow]), [upd({ name: 'Atlas', due: '2026-12-31', amount: 47.04, status: 'due' })]);
  const row = next!.items[0];
  assert.equal(row.id, 'money:card:atlas:2026-12-31');
  assert.equal(row.date, '2026-12-31');
  assert.equal(row.skipped, false);
  // Paid news or an older day leaves the row as it is.
  assert.equal(applyCycleUpdates(model([atlasRow]), [upd({ name: 'Atlas', due: '2026-12-31', status: 'paid' })])!.items[0].skipped, true);
  assert.equal(applyCycleUpdates(model([atlasRow]), [upd({ name: 'Atlas', due: '2026-11-30', status: 'due' })])!.items[0].skipped, true);
});

test("a crossed-out sheet row reopens when its payment didn't go through", () => {
  const vm: MoneyItem = { id: 'money:bill:vmobile:2026-12-12', kind: 'bill', name: 'Vmobile', amount: 95, date: '2026-12-12', dateText: '12/12', skipped: true, cells: { name: cell(16, 7, 'Vmobile') } };
  const crossed = crossedDues(model([vm]), today);
  const r = resolveBillUpdates([], crossed, [upd({ name: 'Vmobile', due: '2026-12-12', status: 'failed' })], {}, today);
  assert.deepEqual(r.added.map(d => d.key), [vm.id]);
  // Paid news about a crossed row changes nothing.
  assert.equal(resolveBillUpdates([], crossed, [upd({ name: 'Vmobile', due: '2026-12-12', status: 'paid' })], {}, today).added[0].key, 'money:upd:bill:vmobile:2026-12-12');
});

test('updates come from Life Hub (upd:*) and the daily check (inbox bill), not dismissed ones', () => {
  const list = collectBillUpdates(
    { 'upd:x': { at: '2026-12-26T01:00:00.000Z', billUpdate: { id: 'upd:x', name: 'Atlas', due: '2026-12-31', status: 'due', source: 'hub', at: '2026-12-26T01:00:00.000Z' } }, 'upd:gone': { at: 'x', gone: true } },
    {
      a: { id: 'a', group: 'payments', kind: 'update', title: 'Changed: Root Insurance', at: '2026-12-26T16:30:00.000Z', bill: { name: 'Root Insurance', due: '2026-12-26', amount: 210.67, status: 'failed' } },
      b: { id: 'b', group: 'payments', title: 'x', at: '2026-12-26T16:30:00.000Z', status: 'dismissed', bill: { name: 'Root', due: '2026-12-26', status: 'paid' } },
      c: { id: 'c', group: 'payments', title: 'no bill', at: '2026-12-26T16:30:00.000Z' },
    },
  );
  assert.deepEqual(list.map(u => [u.source, u.name, u.status]), [['hub', 'Atlas', 'due'], ['routine', 'Root Insurance', 'failed']]);
});

test("guess from an update's words", () => {
  assert.deepEqual(guessFromText("Root Insurance: the $210.67 payment due 12/26 didn't go through", today), { due: '2026-12-26', amount: 210.67, status: 'failed' });
  assert.deepEqual(guessFromText('Atlas statement balance $47.04 due December 31', today), { due: '2026-12-31', amount: 47.04, status: 'due' });
  assert.equal(guessFromText('Klarna payment due Jan 2', today).due, '2027-01-02');
  assert.equal(guessFromText('Smart Pay is complete: $18.21', today).status, 'paid');
});

test('moving a crossed-out More Cards row to its next statement also un-crosses it', async () => {
  const { rowChangeEdits } = await import('../lib/money');
  const ed = rowChangeEdits({ ...atlasRow, cells: { ...atlasRow.cells } }, { date: '2026-12-31' });
  assert.deepEqual(ed[0], { tab: 'Randy', r: 10, c1: 18, c2: 20, expect: 'Atlas', strike: false });
  assert.equal((ed[1] as { value: string }).value.startsWith('12/31'), true);
  // A regular bill row keeps its cross-off (each month is its own row there).
  assert.equal(rowChangeEdits({ ...atlasRow, logged: false }, { date: '2026-12-31' }).some(e => 'strike' in e), false);
});
