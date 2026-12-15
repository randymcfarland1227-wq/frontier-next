import assert from 'node:assert/strict';
import { test } from 'node:test';
import { coverCheck } from '../lib/coverCheck';
import type { BillDue } from '../lib/schedule';
import type { IncomingDue } from '../lib/incoming';

const due = (id: string, amount: number | undefined, d = '2026-12-17', extra: Partial<BillDue> = {}): BillDue => ({ bill: { id, name: id, amount }, due: d, days: 2, key: id, ...extra });
const inc = (amount: number | undefined, d: string, days: number): IncomingDue => ({ item: { id: 'p', source: 'Pay', amount, cycle: 'once', date: d, createdAt: 'x', updatedAt: 'x' }, due: d, days, key: `in:${d}` });

test('on hand minus late and this week, plus money coming in', () => {
  const c = coverCheck(1000, [due('late', 95, '2026-12-10')], [due('a', 35), due('b', 175)], [inc(400, '2026-12-19', 4)], {}, '2026-12-21');
  assert.equal(c.out, 305);
  assert.equal(c.inn, 400);
  assert.equal(c.left, 1095);
  assert.equal(c.nextIn, '2026-12-19');
});

test('paid, skipped and repeated items count once or not at all', () => {
  const a = due('a', 50);
  const c = coverCheck(100, [a], [a, due('b', 20, '2026-12-17', { skipped: true }), due('c', 30)], [], { c: 'x' }, '2026-12-21');
  assert.equal(c.out, 50);
  assert.equal(c.left, 50);
});

test('a shortfall shows as a negative left', () => {
  assert.equal(coverCheck(100, [], [due('a', 160)], [], {}, '2026-12-21').left, -60);
});

test('unknown amounts are counted, not guessed', () => {
  const c = coverCheck(100, [], [due('a', undefined), due('b', 10)], [], {}, '2026-12-21');
  assert.equal(c.unknown, 1);
  assert.equal(c.out, 10);
});

test('no on-hand figure: no answer', () => {
  assert.equal(coverCheck(undefined, [], [due('a', 10)], [], {}, '2026-12-21').left, undefined);
});

test('money after Sunday or already past does not count', () => {
  const c = coverCheck(0, [], [], [inc(50, '2026-12-22', 7), inc(30, '2026-12-14', -1), inc(20, '2026-12-16', 1)], {}, '2026-12-21');
  assert.equal(c.inn, 20);
  assert.equal(c.nextIn, '2026-12-16');
});
