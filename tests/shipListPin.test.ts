import assert from 'node:assert/strict';
import { test } from 'node:test';

const store = new Map<string, string>();
const g = globalThis as unknown as Record<string, unknown>;
g.window = globalThis;
g.localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) };
g.CustomEvent ??= class extends Event { detail: unknown; constructor(t: string, o?: { detail?: unknown }) { super(t); this.detail = o?.detail; } };
g.dispatchEvent ??= () => true;

test('the auto Ship Items list steps aside for the Items to ship mix instead of hiding inside it', async () => {
  const { autoShipMix, loadLanes, saveLanes } = await import('../lib/priorityPins');
  const at = '2026-12-01T00:00:00.000Z';
  saveLanes({
    'mix:m1': { lane: null, order: 0, at, name: 'Items to ship', auto: 'ship', heldBy: 'proj1' },
    'self:routine-ship-a': { lane: null, order: 1, at, mix: 'm1' },
    // Folded in by the old build: pinned but hidden.
    'self:list:shipping:self': { lane: 'next', order: 2, at, mix: 'm1', joined: at },
    'self:other': { lane: 'next', order: 3, at },
  });
  autoShipMix([{ key: 'self:list:shipping:self', title: 'Ship Items', tag: 'List' }, { key: 'self:other', title: 'Other' }]);
  const lanes = loadLanes();
  assert.equal(lanes['self:list:shipping:self'].mix, undefined);
  assert.equal(lanes['self:list:shipping:self'].lane, null);
  assert.equal(lanes['self:routine-ship-a'].mix, 'm1');
  // No mix: the list stays its own Action List row and never starts a mix by itself.
  saveLanes({ 'self:list:shipping:self': { lane: 'next', order: 1, at }, 'self:list:sl-1': { lane: 'next', order: 2, at } });
  autoShipMix([{ key: 'self:list:shipping:self', title: 'Ship Items', tag: 'List' }, { key: 'self:list:sl-1', title: 'Ship stuff', tag: 'List' }]);
  const after = loadLanes();
  assert.equal(after['self:list:shipping:self'].lane, 'next');
  assert.equal(after['self:list:shipping:self'].mix, undefined);
  assert.ok(!Object.keys(after).some((k) => k.startsWith('mix:')));
});

test('a mix held by a finished project follows its continuation, or comes back to the Action List', async () => {
  const { loadLanes, saveLanes } = await import('../lib/priorityPins');
  const { healHeldMixes } = await import('../lib/combineProjects');
  const at = '2026-12-01T00:00:00.000Z';
  const card = (id: string, extra: object) => ({ id, title: id, at, lists: [], kind: 'project', ...extra });
  store.set('lifehub-focus-now2', JSON.stringify({ scope: '', items: [card('old', { done: true, continuedAs: 'new' }), card('new', {})] }));
  saveLanes({ 'mix:m1': { lane: null, order: 0, at, name: 'Items to ship', auto: 'ship', heldBy: 'old' }, 'self:ship-a': { lane: null, order: 1, at, mix: 'm1' } });
  healHeldMixes();
  assert.equal(loadLanes()['mix:m1'].heldBy, 'new');
  const next = JSON.parse(store.get('lifehub-focus-now2')!).items.find((c: { id: string }) => c.id === 'new');
  assert.equal(next.lists[0].mix, 'm1');
  assert.equal(next.lists[0].tasks[0].pin, 'self:ship-a');
  healHeldMixes(); // nothing more to do
  assert.equal(JSON.parse(store.get('lifehub-focus-now2')!).items.find((c: { id: string }) => c.id === 'new').lists.length, 1);

  // The successor is finished too: the list comes back to the Action List.
  store.set('lifehub-focus-now2', JSON.stringify({ scope: '', items: [card('old', { done: true, continuedAs: 'new' }), card('new', { done: true })] }));
  healHeldMixes();
  const lanes = loadLanes();
  assert.equal(lanes['mix:m1'].heldBy, undefined);
  assert.equal(lanes['self:ship-a'].lane, 'next');
});
