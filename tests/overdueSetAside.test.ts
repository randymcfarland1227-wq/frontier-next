import assert from 'node:assert/strict';
import { test } from 'node:test';
import { briefBuckets, withoutActionListRows, type BriefSection } from '../lib/dailyBrief';
import type { BillDue } from '../lib/schedule';
import { asideScopeOf, isSetAside } from '../lib/overdueSetAside';
import type { HiddenItems } from '../lib/siteMoves';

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
  const [today] = briefBuckets(sectionsFor(bills), bills, [], [], [], NOW, (_, scope) => scope === 'overdue');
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

const hide = (...keys: string[]): HiddenItems => Object.fromEntries(keys.map(k => [k, { mark: 'hide', at: '2026-12-10T12:00:00Z' }]));
const bucketsWith = (bills: BillDue[], hidden: HiddenItems) =>
  briefBuckets(sectionsFor(bills.filter(d => d.days <= 0)), bills, [], [], [], NOW, (key, scope) => isSetAside(hidden, key, scope));

test('due today: the two Monongalia tax bills go aside and Atlas stays (Randy 12-31)', () => {
  const bills = [due('mon1', 'Monongalia personal property tax 1', 0, 90), due('mon2', 'Monongalia personal property tax 2', 0, 70), due('atlas', 'Atlas', 0, 40)];
  const [today] = bucketsWith(bills, hide('due-today::bill:mon1', 'due-today::bill:mon2'));
  assert.deepEqual(today.rows.map(r => r.title), ['Atlas']);
  const one = bucketsWith(bills, hide('due-today::bill:mon1'))[0].rows[0];
  assert.equal(one.title, '2 due today');
  assert.deepEqual(one.aside, ['bill:mon1']);
  assert.deepEqual(one.plKeys, ['bill:mon2', 'bill:atlas', 'bill:mon1']);
  assert.match(one.note || '', /\$110 · 1 set aside/);
});

test('upcoming: every bill on its own, soonest first, never folded; one set aside leaves the line and total', () => {
  const bills = [due('k2', 'Klarna B', 4, 30, 'paylater'), due('fios', 'Fios', 2, 100), due('k1', 'Klarna A', 1, 20, 'paylater')];
  const line = bucketsWith(bills, {})[1].rows[0];
  assert.deepEqual(line.children!.map(r => r.title), ['Klarna A', 'Fios', 'Klarna B']);
  const [, week] = bucketsWith(bills, hide('upcoming-due::bill:k2'));
  assert.deepEqual(week.rows[0].children!.map(r => r.title), ['Klarna A', 'Fios']);
  assert.deepEqual(week.rows[0].plKeys, ['bill:k1', 'bill:fios', 'bill:k2']);
  assert.match(week.rows[0].note || '', /1 set aside/);
  assert.match(week.hint, /\$120 to pay by Tue/);
});

test('a mark only counts in the list it was made in: the bill shows again once due today, and again once overdue', () => {
  assert.deepEqual([3, 1, 0, -1].map(asideScopeOf), ['upcoming', 'upcoming', 'today', 'overdue']);
  const hidden = hide('upcoming-due::bill:a', 'due-today::bill:b');
  const names = (bills: BillDue[]) => bucketsWith(bills, hidden).flatMap(b => b.rows.map(r => r.title));
  assert.deepEqual(names([due('a', 'A', 1, 5)]), []);
  assert.deepEqual(names([due('a', 'A', 0, 5)]), ['A']);
  assert.deepEqual(names([due('b', 'B', 0, 5)]), []);
  assert.deepEqual(names([due('b', 'B', -1, 5)]), ['B']);
});
