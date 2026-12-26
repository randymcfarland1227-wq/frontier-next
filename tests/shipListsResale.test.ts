import assert from 'node:assert/strict';
import { test } from 'node:test';

const store = new Map<string, string>();
const g = globalThis as unknown as Record<string, unknown>;
g.window = globalThis;
g.localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) };
g.CustomEvent ??= class extends Event { detail: unknown; constructor(t: string, o?: { detail?: unknown }) { super(t); this.detail = o?.detail; } };
g.dispatchEvent ??= () => true;

const snap = (tasks: Array<Record<string, unknown>>, open: number) => ({ tasks, featured: [], metrics: { open }, refreshedAt: '' }) as never;

test('ship tasks from Self join the one Ship Items list in Resale, and leave Self', async () => {
  const { withShippingLists, applySiteLists } = await import('../lib/siteLists');
  const pools = {
    resale: snap([{ id: 'inv-1', title: 'Champion Stringer Tank', kind: 'ship', tag: 'Ship', status: 'open' }, { id: 'inv-2', title: 'Levi 501 Jeans', status: 'open' }], 2),
    self: snap([{ id: 's1', title: 'Ship Vans Old Skool', status: 'open' }, { id: 's2', title: 'Call Affirm', status: 'open' }], 2),
  };
  const lists = withShippingLists(pools, {});
  assert.deepEqual(Object.keys(lists), ['shipping:resale']);
  assert.deepEqual(lists['shipping:resale'].tasks, ['inv-1', 's1']);
  assert.deepEqual(lists['shipping:resale'].from, { s1: 'self' });
  const out = applySiteLists(pools, lists) as Record<string, { tasks: Array<{ id: string; shippingTasks?: Array<{ id: string; homeSite?: string }> }>; metrics: Record<string, number> }>;
  // Self keeps only its own work; its ship task now counts in Resale's list.
  assert.deepEqual(out.self.tasks.map(t => t.id), ['s2']);
  assert.equal(out.self.metrics.open, 1);
  const row = out.resale.tasks.find(t => t.id === 'list:shipping:resale')!;
  assert.deepEqual(row.shippingTasks!.map(t => [t.id, t.homeSite]), [['inv-1', undefined], ['s1', 'self']]);
  // Resale: Levi + one list row.
  assert.equal(out.resale.metrics.open, 2);
  assert.deepEqual(out.resale.tasks.map(t => t.id), ['inv-2', 'list:shipping:resale']);
});

test('only Self has ship tasks: the list still lives in Resale and counts once there', async () => {
  const { withShippingLists, applySiteLists } = await import('../lib/siteLists');
  const pools = { resale: snap([], 0), self: snap([{ id: 's1', title: 'Ship Vans', status: 'open' }], 1) };
  const out = applySiteLists(pools, withShippingLists(pools, {})) as Record<string, { tasks: Array<{ id: string }>; metrics: Record<string, number> }>;
  assert.equal(out.self.tasks.length, 0);
  assert.equal(out.self.metrics.open, 0);
  assert.deepEqual(out.resale.tasks.map(t => t.id), ['list:shipping:resale']);
  assert.equal(out.resale.metrics.open, 1);
});

test('a Ship Items member is covered by its own pin in a list, or by a ship row naming the same item', async () => {
  const { makeShipCover, shipListCovered } = await import('../lib/shipCover');
  const at = '2026-12-26T00:00:00.000Z';
  const lanes = {
    'mix:m1': { lane: 'next', order: 0, at, name: 'Items to ship' },
    'self:s1': { lane: 'next', order: 1, at, mix: 'm1' },
    'gmail:g1': { lane: 'next', order: 2, at, mix: 'm1' },
    'resale:inv-9': { lane: 'next', order: 3, at },
  } as never;
  const snaps = {
    gmail: { tasks: [], featured: [{ id: 'g1', title: 'You made the sale for Champion Stringer Tank', detail: '', meta: '' }], metrics: {}, refreshedAt: '' },
    resale: { tasks: [{ id: 'inv-9', title: 'Nike Air Max 90', kind: 'ship' }, { id: 'inv-8', title: 'Nike Air Max 95', kind: 'ship' }], featured: [], metrics: {}, refreshedAt: '' },
  } as never;
  const cover = makeShipCover(lanes, snaps);
  assert.equal(cover('resale', { id: 's1', title: 'Ship Vans', homeSite: 'self' }), true); // its own key
  assert.equal(cover('resale', { id: 'inv-1', title: 'Champion Stringer Tank' }), true); // the sale email in his list
  assert.equal(cover('resale', { id: 'inv-8', title: 'Nike Air Max 95' }), false); // a different pair
  assert.equal(cover('resale', { id: 'inv-2', title: 'Levi 501 Jeans' }), false);
  const row = (ids: Array<{ id: string; title: string; homeSite?: 'self' }>) => ({ id: 'list:shipping:resale', title: 'Ship Items', shippingTasks: ids });
  assert.equal(shipListCovered('resale', row([{ id: 's1', title: 'Ship Vans', homeSite: 'self' }, { id: 'inv-1', title: 'Champion Stringer Tank' }]), cover), true);
  assert.equal(shipListCovered('resale', row([{ id: 'inv-1', title: 'Champion Stringer Tank' }, { id: 'inv-2', title: 'Levi 501 Jeans' }]), cover), false);
});
