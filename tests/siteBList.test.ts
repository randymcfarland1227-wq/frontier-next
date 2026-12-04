import assert from 'node:assert/strict';
import { test } from 'node:test';
import { withSiteBList, withTaggedShelves } from '../lib/roleShelves';
import type { SourceSnapshot } from '../lib/types';

const snap = (): SourceSnapshot => ({
  source: 'income', metrics: {}, featured: [{ id: 'a', title: 'A' }], refreshedAt: '',
  tasks: [{ id: 'a', title: 'A', status: 'open' }, { id: 'todo:r', title: 'Call bank', status: 'open', shelf: 'reminder' }, { id: 'c', title: 'C', status: 'open' }],
} as unknown as SourceSnapshot);

test('reminders and B-listed Venture items leave the open tasks for their own shelves', () => {
  const out = withSiteBList(withTaggedShelves(snap()), 'income', { 'bl:income:a': { mark: 'blist', at: '' } });
  assert.deepEqual(out.tasks.map(t => t.id), ['c']);
  assert.deepEqual(out.featured, []);
  assert.deepEqual(out.shelves!.map(s => `${s.id}:${s.items.length}`), ['reminder:1', 'blist:1']);
  assert.equal(withSiteBList(snap(), 'income', { 'bl:income:a': { mark: null, at: '' } }).tasks.length, 3);
});
