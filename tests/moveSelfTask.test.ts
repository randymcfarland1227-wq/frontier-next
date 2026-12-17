import assert from 'node:assert/strict';
import { test } from 'node:test';
const memory = new Map<string, string>();
Object.assign(globalThis, {
  window: { dispatchEvent: () => true, addEventListener: () => {}, removeEventListener: () => {} },
  CustomEvent: class { constructor(public type: string) {} },
  localStorage: { getItem: (k: string) => memory.get(k) ?? null, setItem: (k: string, v: string) => { memory.set(k, v); } },
});
import { moveSelfTask } from '../lib/siteMoves';
import { loadLanes, saveLanes, linkedChildren } from '../lib/priorityPins';
import { loadLevels } from '../lib/featuredLevels';
import { loadSelfItems, saveSelfItems } from '../lib/adapters/self';
import { isInProgress } from '../lib/inProgress';
import { STORAGE_KEYS } from '../lib/storage';

const at = '2026-12-01T00:00:00.000Z';

test('moving a Self task to Repair Log keeps its Doing Now place, plan, subtasks and marks', () => {
  saveSelfItems([{ id: 'self-1', title: 'Randall finance tab', done: false, starred: false, createdAt: at, due: '2026-12-20' }]);
  saveLanes({
    'self:self-1': { lane: 'next', order: 2, at, note: 'quick facts', subs: [{ id: 's1', text: 'upcoming list', done: false }] },
    'radall:r9': { lane: 'now', order: 0, at, subs: [{ id: 'x', text: 'linked', done: false, pin: 'self:self-1' }], lock: { kind: 'task', key: 'self:self-1', label: 'Randall finance tab' } },
  });
  memory.set(STORAGE_KEYS.featuredLevels, JSON.stringify({
    'self::self-1': { level: 'red', at },
    'self::self-1::critical': { level: 'critical', at },
    'progress::self:self-1': { level: 'progress', at },
    'progress::self:self-1#sub:s1': { level: 'progress', at },
  }));

  const key = moveSelfTask('self-1', 'self', 'repair');
  assert.equal(key, 'repair:self:self-1');
  assert.equal(loadSelfItems()[0].home, 'repair');
  assert.equal(loadSelfItems()[0].due, '2026-12-20');

  const lanes = loadLanes();
  assert.equal(lanes[key].lane, 'next');
  assert.equal(lanes[key].order, 2);
  assert.equal(lanes[key].note, 'quick facts');
  assert.equal(lanes[key].subs?.[0].text, 'upcoming list');
  assert.equal(lanes['self:self-1'].lane, null);
  assert.equal(linkedChildren(lanes).get(key), 'radall:r9');
  assert.deepEqual(lanes['radall:r9'].lock, { kind: 'task', key, label: 'Randall finance tab' });

  const levels = loadLevels();
  assert.equal(levels['repair::self:self-1']?.level, 'red');
  assert.equal(levels['repair::self:self-1::critical']?.level, 'critical');
  assert.equal(levels['self::self-1']?.level, null);
  assert.equal(isInProgress(levels, key), true);
  assert.equal(isInProgress(levels, `${key}#sub:s1`), true);
  assert.equal(isInProgress(levels, 'self:self-1'), false);
});

test('moving it on to another site, then back to Self, carries the same data', () => {
  const key = moveSelfTask('self-1', 'repair', 'radall');
  assert.equal(key, 'radall:self:self-1');
  assert.equal(loadLanes()[key].note, 'quick facts');
  const back = moveSelfTask('self-1', 'radall', 'self');
  assert.equal(back, 'self:self-1');
  assert.equal(loadSelfItems()[0].home, undefined);
  assert.equal(loadLanes()[back].lane, 'next');
  assert.equal(loadLevels()['self::self-1']?.level, 'red');
});
