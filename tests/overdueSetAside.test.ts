import assert from 'node:assert/strict';
import { test } from 'node:test';
import { briefBuckets, withoutActionListRows, type BriefSection } from '../lib/dailyBrief';
import type { BillDue } from '../lib/schedule';

const due = (id: string, name: string, days: number, amount: number, kind?: string): BillDue =>
  ({ bill: { id, name, amount, ...(kind ? { kind } : {}) }, due: `2026-12-${String(10 + days).padStart(2, '0')}`, days, key: `bill:${id}` }) as unknown as BillDue;
const NOW = new Date('2026-12-10T12:00:00');
const sectionsFor = (bills: BillDue[]): BriefSection[] => [{ id: 'money', label: '', rows: bills.map(d => ({ id: `bill:${d.key}`, title: d.bill.name, note: '', go: 'money' as const })) }];

test('a bill set aside leaves the overdue line, its count and its total; the rest stay (Randy 12-31)', () => {
  const bills = [due('fios', 'Fios', -3, 100), due('toyota', 'Toyota', -2, 330), due('bge', 'BGE', -1, 80)];
  const [today] = briefBuckets(sectionsFor(bills), bills, [], [], [], NOW, key => key === 'bill:toyota');
  const line = today.rows[0];
  assert.equal(line.id, 'g:late');
  assert.equal(line.title, '2 overdue');
  assert.deepEqual(line.children!.map(r => r.title), ['Fios', 'BGE']);
  assert.match(line.note || '', /\$180/);
  assert.match(line.note || '', /1 set aside/);
  assert.deepEqual(line.aside, ['bill:toyota']);
  // The pop-out still gets the set-aside key, so it can list it under Set aside and bring it back.
  assert.deepEqual(line.plKeys, ['bill:fios', 'bill:bge', 'bill:toyota']);
  // Its ids (clear ✕, new marks) no longer include the set-aside bill.
  assert.deepEqual(line.ids, ['bill:bill:fios', 'bill:bill:bge']);
});

test('nothing set aside: the overdue line is as before', () => {
  const bills = [due('fios', 'Fios', -3, 100), due('toyota', 'Toyota', -2, 330)];
  const before = briefBuckets(sectionsFor(bills), bills, [], [], [], NOW)[0].rows[0];
  const after = briefBuckets(sectionsFor(bills), bills, [], [], [], NOW, () => false)[0].rows[0];
  assert.deepEqual(after, before);
  assert.equal(after.aside, undefined);
  assert.doesNotMatch(after.note || '', /set aside/);
});

test('due today bills are never set aside by an overdue mark', () => {
  const bills = [due('fios', 'Fios', 0, 100), due('toyota', 'Toyota', 0, 330)];
  const [today] = briefBuckets(sectionsFor(bills), bills, [], [], [], NOW, () => true);
  assert.equal(today.rows[0].id, 'g:due');
  assert.equal(today.rows[0].children!.length, 2);
});

test('set aside inside a fold (pay laters) drops just that one', () => {
  const bills = [due('k1', 'Klarna A', -4, 20, 'paylater'), due('k2', 'Klarna B', -3, 30, 'paylater'), due('k3', 'Affirm', -2, 40, 'paylater'), due('fios', 'Fios', -1, 100)];
  const line = briefBuckets(sectionsFor(bills), bills, [], [], [], NOW, key => key === 'bill:k2')[0].rows[0];
  const pl = line.children!.find(r => r.title === 'Pay laters')!;
  assert.equal(pl.amount, 60);
  assert.deepEqual(pl.plKeys, ['bill:k1', 'bill:k3']);
});

test('the set aside note survives the Action List filter', () => {
  const bills = [due('fios', 'Fios', -3, 100), due('toyota', 'Toyota', -2, 330), due('bge', 'BGE', -1, 80)];
  const rows = briefBuckets(sectionsFor(bills), bills, [], [], [], NOW, key => key === 'bill:toyota')[0].rows;
  const [line] = withoutActionListRows(rows, pin => pin === 'radall:bill:fios');
  assert.equal(line.title, '1 overdue');
  assert.match(line.note || '', /1 set aside/);
});
