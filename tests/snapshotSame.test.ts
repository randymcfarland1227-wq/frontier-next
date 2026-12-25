import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sameSnapshotContent } from '../lib/snapshotSame';
import type { SourceSnapshot } from '../lib/types';

const snap = (over: Partial<SourceSnapshot> = {}): SourceSnapshot => ({
  source: 'resale',
  metrics: { decisions: 2 },
  featured: [],
  tasks: [{ id: 't1', title: 'Ship the lamp' } as SourceSnapshot['tasks'][number]],
  refreshedAt: '2026-12-25T08:00:00.000Z',
  ...over,
});

test('the same content with a newer time stamp counts as the same', () => {
  assert.equal(sameSnapshotContent(snap(), snap({ refreshedAt: '2026-12-25T08:00:12.000Z' })), true);
});

test('a changed number, task or shelf counts as new', () => {
  assert.equal(sameSnapshotContent(snap(), snap({ metrics: { decisions: 3 } })), false);
  assert.equal(sameSnapshotContent(snap(), snap({ tasks: [] })), false);
  assert.equal(sameSnapshotContent(snap(), snap({ shelves: [{ id: 's', label: 'Active', items: [] }] })), false);
});

test('no earlier snapshot is never the same', () => {
  assert.equal(sameSnapshotContent(undefined, snap()), false);
});
