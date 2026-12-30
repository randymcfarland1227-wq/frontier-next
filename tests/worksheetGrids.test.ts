import assert from 'node:assert/strict';
import { test, beforeEach } from 'node:test';

// A tiny browser stand-in: storage and events, enough for lib/storage.ts.
const mem = new Map<string, string>();
const g = globalThis as unknown as Record<string, unknown>;
g.localStorage = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k) };
g.window = { dispatchEvent: () => true, addEventListener: () => {}, removeEventListener: () => {} };
if (typeof g.CustomEvent === 'undefined') g.CustomEvent = class { type: string; constructor(type: string) { this.type = type; } };

const { freshGrid } = await import('../lib/worksheetPanes');
const { deleteGrid, gridName, loadGrids, newGrid, saveGrid } = await import('../lib/worksheetGrids');
const { loadWorksheets, newWorksheet, isGridRecord } = await import('../lib/worksheets');

beforeEach(() => mem.clear());

test('going from one worksheet to a square starts fresh: square 1 keeps it, the other three are empty', () => {
  const before = { layout: 1 as const, more: ['old-b', 'old-c', 'old-d'] as [string, string, string], tints: [{}, {}, {}, {}] as never, active: 0, grid: 'wsg-x' };
  const { ids, state } = freshGrid('ws-new', before, 4);
  assert.deepEqual(ids, ['ws-new', '', '', '']);
  assert.deepEqual(state.more, ['', '', '']);
  assert.equal(state.layout, 4);
  assert.equal(state.grid, undefined);
});

test('a saved grid keeps its squares and colours and comes back the same', () => {
  const a = newWorksheet('Trip plan');
  const b = newWorksheet('Budget');
  const id = newGrid('Birthday', 4, [a, b, '', ''], [{}, { night: 'purple' }, {}, {}]);
  const [grid] = loadGrids();
  assert.equal(grid.id, id);
  assert.equal(grid.title, 'Birthday');
  assert.deepEqual(grid.ids, [a, b, '', '']);
  assert.equal(grid.tints[1].night, 'purple');
});

test('changes save into the grid; nothing changed leaves its time alone', () => {
  const id = newGrid('G', 4, ['x', '', '', ''], []);
  const at = loadGrids()[0].at;
  saveGrid(id, { layout: 4, ids: ['x', '', '', ''], tints: [{}, {}, {}, {}] });
  assert.equal(loadGrids()[0].at, at);
  saveGrid(id, { ids: ['x', 'y', '', ''] });
  assert.deepEqual(loadGrids()[0].ids, ['x', 'y', '', '']);
  saveGrid(id, { title: 'Renamed', layout: 2 });
  assert.equal(loadGrids()[0].title, 'Renamed');
  assert.equal(loadGrids()[0].layout, 2);
});

test('deleting a grid keeps its worksheets and leaves a marker for sync', () => {
  const a = newWorksheet('Keep me');
  const id = newGrid('G', 2, [a, '', '', ''], []);
  deleteGrid(id);
  assert.equal(loadGrids().length, 0);
  const all = loadWorksheets() as Record<string, { gone?: boolean }>;
  assert.equal(all[id].gone, true);
  assert.equal(all[a].gone, undefined);
  assert.equal(isGridRecord(all[id]), true);
  assert.equal(isGridRecord(all[a]), false);
});

test('a suggested name uses the worksheet titles', () => {
  assert.equal(gridName(['Trip', '', 'Budget']), 'Trip + Budget');
  assert.equal(gridName(['A', 'B', 'C', 'D']), 'A + B + 2 more');
  assert.match(gridName(['', '']), /^Grid · /);
});
