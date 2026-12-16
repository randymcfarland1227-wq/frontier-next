import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createMix, groupSteps, loadLanes, moveWithin, orderMix, pinsInOrder, placePin, PLAN, saveLanes } from '../lib/priorityPins';
const memory = new Map<string, string>();
Object.assign(globalThis, { window: { dispatchEvent: () => true }, CustomEvent: class { constructor(public type: string) {} }, localStorage: {
  getItem: (key: string) => memory.get(key) ?? null,
  setItem: (key: string, value: string) => { memory.set(key, value); },
} });

const planSteps = () => {
  const lanes = loadLanes();
  const plan = pinsInOrder(lanes).filter((k) => lanes[k]?.lane === PLAN).map((key) => ({ key }));
  return groupSteps(plan, lanes);
};

test('items inside an Action List list can be reordered, and the list keeps its place', () => {
  memory.clear();
  placePin('self:a', PLAN);
  const id = createMix('Wednesday', ['ticktick:nails', 'ticktick:water', 'ticktick:work']);
  placePin('self:b', PLAN);
  const before = planSteps();
  assert.equal(before[1].kind, 'mix');
  const keys = before[1].kind === 'mix' ? before[1].items.map((i) => i.key) : [];
  assert.deepEqual(keys, ['ticktick:nails', 'ticktick:water', 'ticktick:work']);

  orderMix(id, moveWithin(keys, 'ticktick:work', 0));

  const after = planSteps();
  assert.deepEqual(after.map((s) => (s.kind === 'mix' ? s.name : s.item.key)), ['self:a', 'Wednesday', 'self:b']);
  assert.deepEqual(after[1].kind === 'mix' ? after[1].items.map((i) => i.key) : [], ['ticktick:work', 'ticktick:nails', 'ticktick:water']);
});

test('a list spread out on the Action List still keeps its place when its first item moves down', () => {
  memory.clear();
  const id = createMix('Wednesday', ['ticktick:nails']);
  placePin('self:a', PLAN);
  placePin('ticktick:water', PLAN);
  const map = loadLanes();
  map['ticktick:water'] = { ...map['ticktick:water'], mix: id };
  saveLanes(map);
  orderMix(id, ['ticktick:water', 'ticktick:nails']);
  const steps = planSteps();
  assert.deepEqual(steps.map((s) => (s.kind === 'mix' ? s.name : s.item.key)), ['Wednesday', 'self:a']);
  assert.deepEqual(steps[0].kind === 'mix' ? steps[0].items.map((i) => i.key) : [], ['ticktick:water', 'ticktick:nails']);
});

test('moveWithin clamps and leaves unknown keys alone', () => {
  assert.deepEqual(moveWithin(['a', 'b', 'c'], 'a', 9), ['b', 'c', 'a']);
  assert.deepEqual(moveWithin(['a', 'b', 'c'], 'c', -3), ['c', 'a', 'b']);
  assert.deepEqual(moveWithin(['a', 'b'], 'z', 0), ['a', 'b']);
});
