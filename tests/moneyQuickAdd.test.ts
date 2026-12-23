import assert from 'node:assert/strict';
import { test } from 'node:test';
import { splitPlan, splitBill, splitOf, unsplitBill, splitKey, wishAdd, restockAdd, restockByCategory, guessKind, amountIn } from '../lib/moneyQuickAdd';
import { loadBillEdits, applyBillEdits } from '../lib/billEdits';
import { findingPaymentDues, loadFindings } from '../lib/finFindings';

const memory = new Map<string, string>();
Object.assign(globalThis, {
  window: { dispatchEvent: () => true, addEventListener: () => {}, removeEventListener: () => {} },
  CustomEvent: class { constructor(public type: string) {} },
  localStorage: { getItem: (k: string) => memory.get(k) ?? null, setItem: (k: string, v: string) => { memory.set(k, v); }, removeItem: (k: string) => { memory.delete(k); } },
});


const verizon = { bill: { id: 'money:verizon', name: 'Verizon Mobile', amount: 180, kind: 'bill' as const }, due: '2026-12-28', days: 5, key: 'money:verizon:2026-12-28' };

test('a plan splits evenly and the last payment takes the leftover cents', () => {
  const p = splitPlan(100, 3, '2026-12-28', 'month');
  assert.deepEqual(p.map(x => x.amount), [33.33, 33.33, 33.34]);
  assert.deepEqual(p.map(x => x.due), ['2026-12-28', '2027-01-28', '2027-02-28']);
  assert.deepEqual(splitPlan(50, 2, '2027-01-31', 'month').map(x => x.due), ['2027-01-31', '2027-02-28']);
  assert.deepEqual(splitPlan(50, 2, '2026-12-28', 'week2').map(x => x.due), ['2026-12-28', '2027-01-11']);
});

test('splitting Verizon: payment 1 replaces this one, payment 2 shows in To Pay, and undo puts it back', () => {
  memory.clear();
  splitBill(verizon, [{ amount: 90, due: '2026-12-28' }, { amount: 92.5, due: '2027-01-28' }]);
  const edit = loadBillEdits()[verizon.key];
  assert.equal(edit.amount, 90);
  assert.equal(edit.moveTo, undefined);
  assert.match(edit.note || '', /Payment plan · 1 of 2/);
  const shown = applyBillEdits([verizon], loadBillEdits(), new Date('2026-12-23T12:00:00'));
  assert.equal(shown[0].bill.amount, 90);
  const extra = findingPaymentDues(loadFindings(), new Set(), new Date('2026-12-23T12:00:00'));
  assert.equal(extra.length, 1);
  assert.equal(extra[0].bill.name, 'Verizon Mobile');
  assert.equal(extra[0].bill.amount, 92.5);
  assert.equal(extra[0].due, '2027-01-28');
  assert.ok(splitOf(verizon.key));
  assert.ok(!splitKey(verizon.key).startsWith('own:'), 'not a hand-typed liability (would land in Taxes / Legal)');
  unsplitBill(verizon.key);
  assert.equal(splitOf(verizon.key), undefined);
  assert.equal(findingPaymentDues(loadFindings(), new Set(), new Date('2026-12-23T12:00:00')).length, 0);
  assert.equal(applyBillEdits([verizon], loadBillEdits(), new Date('2026-12-23T12:00:00'))[0].bill.amount, 180);
});

test('a split that moves payment 1 keeps the original day as the moved-from day', () => {
  memory.clear();
  splitBill(verizon, [{ amount: 90, due: '2026-12-30' }, { amount: 90, due: '2027-01-30' }]);
  const shown = applyBillEdits([verizon], loadBillEdits(), new Date('2026-12-23T12:00:00'));
  assert.equal(shown[0].due, '2026-12-30');
  assert.equal(shown[0].orig, '2026-12-28');
  assert.throws(() => splitBill(verizon, [{ amount: 0, due: '2026-12-30' }, { amount: 90, due: '2027-01-30' }]));
});

const cell = (r: number, c: number, text: string, pending = false) => ({ tab: 'Restock/Purchases', r, c, text, formula: false, struck: false, pending });
test('shopping rows go under the last real row of their sheet list, with the same cells Money sends', () => {
  const table = { key: 'w', title: 'Wants', tab: 'Restock/Purchases', header: [], rows: [[cell(10, 0, '12/01'), cell(10, 1, 'Lamp')], [cell(11, 0, '12/02'), cell(11, 1, 'Rug')], [cell(-5, 0, '', true)]] };
  const { edit, opts } = wishAdd(table, 'want', { item: ' Shower curtain ', cost: '12' }, new Date('2026-12-23T12:00:00'));
  assert.deepEqual(edit, { tab: 'Restock/Purchases', addRows: true, title: 'Wants', under: 'Date', width: 7, wholeRows: true, rows: [['12/23', 'Shower curtain', '', '', '12', '', '']] });
  assert.deepEqual(opts.shift, { tab: 'Restock/Purchases', row: 12 });
  assert.equal(opts.pending?.list, 'wants');
  const r = restockAdd({ ...table, title: 'Needed Re-Occurring/Restock' }, { item: 'Dish soap', need: 'Yes', category: 'Kitchen' });
  assert.deepEqual((r.edit as { rows: string[][] }).rows[0], ['Yes', 'Dish soap', '', '', '', '', 'Kitchen']);
});

test('restock items come grouped by category, A to Z, with Everything else last', () => {
  const t = { key: 'r', title: 'Needed', tab: 'x', header: [], rows: [
    [cell(1, 0, 'No'), cell(1, 1, 'Toothpaste'), cell(1, 2, ''), cell(1, 3, ''), cell(1, 4, ''), cell(1, 5, ''), cell(1, 6, 'Self Care')],
    [cell(2, 0, 'Yes'), cell(2, 1, 'Batteries')],
    [cell(3, 0, 'No'), cell(3, 1, 'Floss'), cell(3, 2, ''), cell(3, 3, ''), cell(3, 4, ''), cell(3, 5, ''), cell(3, 6, 'Self Care')],
  ] };
  assert.deepEqual(restockByCategory(t).map(g => [g.name, g.rows.map(r => r[1].text)]), [['Self Care', ['Floss', 'Toothpaste']], ['Everything else', ['Batteries']]]);
});

test('a finding’s words suggest a type', () => {
  assert.equal(guessKind('Klarna payment Dec 26 not on the sheet'), 'paylater');
  assert.equal(guessKind('Dave advance repaid?'), 'cash');
  assert.equal(guessKind('Hulu free trial ends Jan 2'), 'sub');
  assert.equal(guessKind('Verizon payment arrangement set up'), 'split');
  assert.equal(amountIn('$1,250.5'), 1250.5);
  assert.equal(amountIn('abc'), undefined);
});
