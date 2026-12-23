import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addToBListShelf, isBListSite, withSiteBList, withTaggedShelves } from '../lib/roleShelves';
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

test('every site but Self has a B-list, and a site-sent count drops while done stays', () => {
  assert.equal(isBListSite('radall'), true);
  assert.equal(isBListSite('self'), false);
  const radall = { source: 'radall', metrics: { open: 3, done: 5 }, featured: [], refreshedAt: '',
    tasks: [{ id: 'r1', title: 'Pay', status: 'open' }, { id: 'r2', title: 'File', status: 'open' }, { id: 'r3', title: 'Call', status: 'open' }] } as unknown as SourceSnapshot;
  const out = withSiteBList(radall, 'radall', { 'bl:radall:r2': { mark: 'blist', at: '' } });
  assert.deepEqual(out.tasks.map(t => t.id), ['r1', 'r3']);
  assert.equal(out.metrics.open, 2);
  assert.equal(out.metrics.done, 5);
  assert.equal(withSiteBList(radall, 'self', { 'bl:self:r2': { mark: 'blist', at: '' } }), radall);
});

test('habits never go on a B-list', () => {
  const tt = { source: 'ticktick', metrics: {}, featured: [], refreshedAt: '',
    tasks: [{ id: 'h1', title: 'Walk', status: 'open', kind: 'habit' }] } as unknown as SourceSnapshot;
  assert.equal(withSiteBList(tt, 'ticktick', { 'bl:ticktick:h1': { mark: 'blist', at: '' } }).tasks.length, 1);
});

test('rows added to the B-list shelf join the existing one once', () => {
  const out = withSiteBList(snap(), 'income', { 'bl:income:a': { mark: 'blist', at: '' } });
  const more = addToBListShelf(out, [{ id: 'self:x', title: 'X', status: 'open' }, { id: 'a', title: 'A', status: 'open' }]);
  assert.deepEqual(more.shelves!.find(s => s.id === 'blist')!.items.map(t => t.id), ['a', 'self:x']);
  assert.equal(more.tasks.length, out.tasks.length);
  assert.equal(addToBListShelf(out, []), out);
});
