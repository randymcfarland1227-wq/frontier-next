import assert from 'node:assert/strict';
import { test } from 'node:test';
import { withLaterShelf } from '../lib/scheduled';
import type { SourceSnapshot } from '../lib/types';

// Randy, Dec 23: a Role Hub task to prepare for the FedEx interview (Jan 11), set to show on Jan 8.
const role = (): SourceSnapshot => ({
  source: 'role',
  metrics: { open: 3 },
  featured: [{ id: 'hubtask:fedex', title: 'Prep FedEx interview', detail: '', meta: '', completable: true }],
  refreshedAt: '',
  tasks: [
    { id: 'hubtask:fedex', title: 'Prep FedEx interview', status: 'open', due: '2027-01-11', scheduled: '2027-01-08' },
    { id: 'hubtask:a', title: 'Apply to Zillow', status: 'open', due: '2026-12-30' },
    { id: 'hubtask:b', title: 'Send memo', status: 'open' },
  ],
});
const none = new Map<string, string>();

test('a task with a start day ahead leaves the open list and count, and waits on Later', () => {
  const out = withLaterShelf(role(), 'role', {}, none, '2026-12-23');
  assert.deepEqual(out.tasks.map(t => t.id), ['hubtask:a', 'hubtask:b']);
  assert.equal(out.featured.length, 0);
  assert.equal(out.metrics.open, 2);
  const later = out.shelves?.find(s => s.id === 'later')?.items || [];
  assert.deepEqual(later.map(t => [t.id, t.startsOn]), [['hubtask:fedex', '2027-01-08']]);
});

test('on its start day it is back on the open list', () => {
  const out = withLaterShelf(role(), 'role', {}, none, '2027-01-08');
  assert.equal(out.tasks.length, 3);
  assert.equal(out.metrics.open, 3);
  assert.equal(out.shelves?.find(s => s.id === 'later'), undefined);
});

test('a site due date alone (a deadline) never hides a task', () => {
  const out = withLaterShelf(role(), 'role', {}, none, '2026-12-23');
  assert.ok(out.tasks.some(t => t.id === 'hubtask:a'));
});

test('the Day set on Life Hub wins, and a task in Doing Now stays put', () => {
  const lanes = { 'role:hubtask:b': { lane: null, order: 0, at: '', due: '2027-01-02' }, 'role:hubtask:a': { lane: 'now', order: 0, at: '', due: '2027-01-05' } };
  const out = withLaterShelf(role(), 'role', lanes as never, none, '2026-12-23');
  const later = out.shelves?.find(s => s.id === 'later')?.items || [];
  assert.deepEqual(later.map(t => t.id), ['hubtask:b', 'hubtask:fedex']);
  assert.ok(out.tasks.some(t => t.id === 'hubtask:a'));
});

test('a Self task filed under a site uses its own day', () => {
  const snap: SourceSnapshot = { source: 'role', metrics: { open: 1 }, featured: [], refreshedAt: '', tasks: [{ id: 'self:x1', title: 'Iron shirt', status: 'open' }] };
  const out = withLaterShelf(snap, 'role', {}, new Map([['x1', '2027-01-10']]), '2026-12-23');
  assert.equal(out.tasks.length, 0);
  assert.equal(out.metrics.open, 0);
});
