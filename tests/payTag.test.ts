import assert from 'node:assert/strict';
import { test } from 'node:test';
import { payTag } from '../lib/payTag';
import type { BillDue } from '../lib/schedule';

const due = (key: string, b: Partial<BillDue['bill']> = {}): BillDue => ({ bill: { id: key, name: 'Thing', amount: 10, ...b }, due: '2026-12-20', days: 5, key });

test('a plain bill is a Bill', () => {
  assert.deepEqual(payTag(due('money:a', { kind: 'bill' })), { label: 'Bill', tone: 'bill' });
  assert.equal(payTag(due('money:b')).label, 'Bill');
});

test('card, pay later, cash advance, subscription and planned keep their own tags', () => {
  assert.equal(payTag(due('money:c', { kind: 'card' })).label, 'Card');
  assert.equal(payTag(due('money:p', { kind: 'paylater' })).label, 'Pay later');
  assert.equal(payTag(due('money:x', { kind: 'cash' })).label, 'Cash advance');
  assert.equal(payTag(due('money:s', { kind: 'sub' })).label, 'Subscription');
  assert.equal(payTag(due('money:n', { kind: 'plan' })).label, 'Planned');
});

test('a bill named as a loan is a Loan', () => {
  assert.equal(payTag(due('money:l', { kind: 'bill', name: 'Car Loan' })).label, 'Loan');
  assert.equal(payTag(due('money:m', { kind: 'bill', name: 'Loaner fee' })).label, 'Bill');
});

test('tickets, taxes and letters from the debt file are Owed', () => {
  assert.equal(payTag(due('money:debt:own:md-1:2026-12-20', { kind: 'bill' })).label, 'Owed');
});
