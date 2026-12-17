import assert from 'node:assert/strict';
import { test } from 'node:test';
import { moneyBillDues, type MoneyItem, type MoneyModel } from '../lib/money';

const item = (over: Partial<MoneyItem>): MoneyItem => ({ id: `money:${over.name}`, kind: 'paylater', name: 'x', amount: 10, date: '2026-12-15', dateText: '12/15', cells: { name: { text: over.name || 'x' } } as MoneyItem['cells'], ...over });
const model = (items: MoneyItem[]) => ({ items } as unknown as MoneyModel);

test('a pay later carries its provider for the source tag; no provider means no tag', () => {
  const out = moneyBillDues(model([
    item({ name: 'Amazon (Sep 2 plan)', provider: ' Affirm ', installment: '3 of 4' }),
    item({ name: 'BJs', installment: '2 of 4' }),
    item({ name: 'Verizon', kind: 'bill', provider: 'Zip' }),
  ]), new Set(), new Date('2026-12-17T12:00:00'));
  const by = Object.fromEntries(out.map(d => [d.bill.name, d.bill.provider]));
  assert.equal(by['Amazon (Sep 2 plan)'], 'Affirm');
  assert.equal(by['BJs'], undefined);
  assert.equal(by['Verizon'], undefined);
});
