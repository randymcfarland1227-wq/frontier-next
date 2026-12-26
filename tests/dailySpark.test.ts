import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sparkCycle, sparkFor } from '../lib/dailySpark';

test('every deck item appears once per cycle, never the same kind two days running', () => {
  const c = sparkCycle();
  assert.ok(c.length >= 300);
  assert.equal(new Set(c.map(s => s.text)).size, c.length);
  for (let i = 1; i < c.length; i++) assert.notEqual(c[i].kind, c[i - 1].kind);
});

test('the pick depends only on the date and wraps around', () => {
  const n = sparkCycle().length;
  assert.deepEqual(sparkFor(new Date(2026, 11, 25, 7)), sparkFor(new Date(2026, 11, 25, 23)));
  assert.deepEqual(sparkFor(new Date(2026, 11, 25)), sparkFor(new Date(2026, 11, 25 + n)));
  assert.notDeepEqual(sparkFor(new Date(2026, 11, 25)), sparkFor(new Date(2026, 11, 26)));
});
