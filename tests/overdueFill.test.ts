import assert from 'node:assert/strict';
import { test } from 'node:test';
import { billLinkKey, fillOverdue, isOverdueCommand, isPaidLink, overdueRows } from '../lib/overdueFill';
import type { BillDue } from '../lib/schedule';
import { MAX_COLS, MAX_ROWS, blankSheet, evaluateSheet, sheetOf } from '../lib/sheetFormula';

const due = (name: string, day: string, amount?: number, extra: Partial<BillDue> = {}) =>
  ({ bill: { id: `money:bill:${name}`, name, amount }, due: day, days: -3, key: `money:bill:${name.toLowerCase().replace(/[^a-z]+/g, '-')}:${day}`, ...extra }) as unknown as BillDue;
const bills = [due('Fortiva', '2026-12-15', 21), due('Toyota', '2026-11-26', 328.68), due('Amazon [Sep 2] (plan)', '2026-12-02', 21.04)];
const rows = overdueRows(bills);

test('rows are oldest first, with the real due date when a bill was moved', () => {
  assert.deepEqual(rows.map((r) => [r.label, r.amount, r.due]), [['Toyota', 328.68, '11/26/26'], ['Amazon  Sep 2  (plan)', 21.04, '12/2/26'], ['Fortiva', 21, '12/15/26']]);
  assert.equal(overdueRows([due('X', '2026-12-20', 1, { orig: '2026-12-05' })])[0].due, '12/5/26');
});

test('fills item, amount and date down from the cell, with a total that adds up', () => {
  const done = fillOverdue(blankSheet(), { r: 1, c: 1 }, rows)!;
  const { cells } = done.sheet;
  assert.equal(cells.B2, '@[Toyota](money:bill:money:bill:toyota:2026-11-26)');
  assert.equal(cells.C2, '328.68');
  assert.equal(cells.D2, '11/26/26');
  assert.equal(cells.B5, 'Total');
  assert.equal(Math.round(Number(evaluateSheet(cells).C5) * 100), 37072);
  assert.equal(done.moved, false);
  // what's saved reads back the same
  assert.deepEqual(sheetOf(JSON.parse(JSON.stringify(done.sheet))).cells, cells);
});

test('never writes over a filled cell: goes to the first free rows below', () => {
  const sheet = { ...blankSheet(), cells: { A1: 'mine', B3: '5', C9: 'note', E1: 'elsewhere' } };
  const done = fillOverdue(sheet, { r: 0, c: 0 }, rows)!;
  assert.deepEqual(done.at, { r: 3, c: 0 });
  assert.equal(done.moved, true);
  for (const [k, v] of Object.entries(sheet.cells)) assert.equal(done.sheet.cells[k], v);
});

test('steps past merged cells, grows the sheet, and says no when it cannot fit', () => {
  assert.equal(fillOverdue({ ...blankSheet(), merges: ['A2:B3'] }, { r: 0, c: 0 }, rows)!.at.r, 3);
  assert.equal(fillOverdue(blankSheet(), { r: 19, c: 9 }, rows)!.sheet.rows, 23);
  assert.equal(fillOverdue(blankSheet(), { r: 19, c: 9 }, rows)!.sheet.cols, 12);
  assert.equal(fillOverdue(blankSheet(), { r: MAX_ROWS - 3, c: 0 }, rows), null);
  assert.ok(fillOverdue(blankSheet(), { r: MAX_ROWS - 4, c: 0 }, rows));
  assert.equal(fillOverdue(blankSheet(), { r: 0, c: MAX_COLS - 2 }, rows), null);
  assert.equal(fillOverdue(blankSheet(), { r: 0, c: 0 }, []), null);
});

test('a bill with no amount leaves the amount empty, and a column width set by hand stays', () => {
  const done = fillOverdue({ ...blankSheet(), widths: { 0: 60 } }, { r: 0, c: 0 }, overdueRows([due('Water', '2026-12-01')]))!;
  assert.equal(done.sheet.cells.B1, undefined);
  assert.equal(done.sheet.widths?.[0], 60);
});

test('@overdue on its own is the command; a lone bill link is a double-click cell', () => {
  assert.ok(isOverdueCommand('@Overdue ') && isOverdueCommand('＠overdue'));
  assert.ok(!isOverdueCommand('@overdue rent') && !isOverdueCommand('overdue'));
  assert.equal(billLinkKey('@[Toyota](money:bill:money:bill:toyota:2026-11-26)'), 'money:bill:money:bill:toyota:2026-11-26');
  assert.equal(billLinkKey('pay @[Toyota](money:bill:x)'), null);
  assert.equal(billLinkKey('@[Visa](money:item:x)'), null);
});

test('a paid bill reads as paid until it is reopened', () => {
  const key = rows[0].key;
  const paid = new Set([bills[1].key]);
  assert.equal(isPaidLink(key, { overdue: [], paid }), true);
  assert.equal(isPaidLink(key, { overdue: bills, paid }), false);
  assert.equal(isPaidLink(key, { overdue: [], paid: new Set() }), false);
});
