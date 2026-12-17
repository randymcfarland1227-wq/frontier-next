import assert from 'node:assert/strict';
import { test } from 'node:test';
import { makeDueSelfRepeats } from '../lib/selfRepeats';

const records = new Map<string, string>();
const target = new EventTarget();
Object.assign(globalThis, {
  window: { dispatchEvent: target.dispatchEvent.bind(target) },
  localStorage: {
    getItem: (key: string) => records.get(key) ?? null,
    setItem: (key: string, value: string) => records.set(key, value),
  },
  CustomEvent: class extends Event {
    detail: unknown;
    constructor(type: string, options?: { detail: unknown }) { super(type); this.detail = options?.detail; }
  },
});
const selfIds = () => (JSON.parse(records.get('lifehub-self-inbox') || '[]') as Array<{ id: string }>).map(i => i.id);

test('nothing before the start day; Friday and the 22nd each make one task, once', () => {
  assert.equal(makeDueSelfRepeats(new Date(2026, 10, 25)), false); // Wed Nov 25: last Fri (20th) and 22nd are before start
  assert.equal(makeDueSelfRepeats(new Date(2026, 10, 28)), true); // Sat after Fri Nov 27
  assert.deepEqual(selfIds(), ['self-rep-paylater-verify-2026-11-27']);
  assert.equal(makeDueSelfRepeats(new Date(2026, 10, 29)), false); // same Friday again: no copy
  makeDueSelfRepeats(new Date(2026, 11, 23)); // Wed Dec 23: Friday Dec 18 + the 22nd
  assert.ok(selfIds().includes('self-rep-card-verify-2026-12-22'));
  assert.ok(selfIds().includes('self-rep-paylater-verify-2026-12-18'));
});

test('card checks run every two weeks from Dec 22, with the manual First Premier + Atlas task on the same days', () => {
  records.clear();
  makeDueSelfRepeats(new Date(2026, 11, 21)); // Mon Dec 21: before the first card check
  assert.ok(!selfIds().some(id => id.startsWith('self-rep-card-verify')));
  makeDueSelfRepeats(new Date(2026, 11, 22));
  assert.ok(selfIds().includes('self-rep-card-verify-2026-12-22'));
  assert.ok(selfIds().includes('self-rep-card-verify-manual-2026-12-22'));
  makeDueSelfRepeats(new Date(2027, 0, 4)); // Jan 4: still the Dec 22 round, no new copy
  assert.ok(!selfIds().some(id => id.endsWith('2027-01-04')));
  makeDueSelfRepeats(new Date(2027, 0, 6)); // Jan 6: the Jan 5 round
  assert.ok(selfIds().includes('self-rep-card-verify-2027-01-05'));
  assert.ok(selfIds().includes('self-rep-card-verify-manual-2027-01-05'));
  makeDueSelfRepeats(new Date(2027, 2, 16)); // Mar 16 (after the DST change): Dec 22 + 12 weeks
  assert.ok(selfIds().includes('self-rep-card-verify-2027-03-16'));
});
