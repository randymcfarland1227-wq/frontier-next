import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addToMix, createMix, doneInMix, groupSteps, loadLanes, pinsInOrder, placePin, PLAN, updatePinDetails } from '../lib/priorityPins';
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
const flow = 'ticktick:daily-work-income';

test('a repeating task finished inside a list comes back as its own row, not inside that old list', () => {
  memory.clear();
  const friyay = createMix('Friyay', [flow, 'ticktick:laundry']);
  doneInMix(flow, 'Daily Work & Income Flow'); // Friday: checked off inside Friyay, laundry still open there

  placePin(flow, PLAN); // Monday: added again
  const steps = planSteps();
  assert.ok(steps.some((s) => s.kind === 'one' && s.item.key === flow), 'shows as its own row');
  const old = steps.find((s) => s.kind === 'mix' && s.id === friyay);
  assert.ok(old && old.kind === 'mix');
  assert.deepEqual(old.items.map((i) => i.key), ['ticktick:laundry'], 'Friyay keeps its own open item');
  assert.deepEqual(old.done, [], 'no crossed-off copy left behind in Friyay');
  assert.equal(loadLanes()['mix:' + friyay]?.gone, undefined, 'the old list is not deleted');
});

test('reopening a crossed-off row keeps it in its list', () => {
  memory.clear();
  const id = createMix('Friyay', [flow, 'ticktick:laundry']);
  doneInMix(flow, 'Daily Work & Income Flow');
  updatePinDetails(flow, { doneTitle: undefined, lane: PLAN });
  const steps = planSteps();
  const mix = steps.find((s) => s.kind === 'mix' && s.id === id);
  assert.ok(mix && mix.kind === 'mix' && mix.items.some((i) => i.key === flow));
});

// List ids come from the clock, so lists made in the same millisecond would share one.
const tick = () => new Promise((r) => setTimeout(r, 3));

test('adding a finished copy to a new list joins it open, not struck through', async () => {
  memory.clear();
  createMix('Friyay', [flow, 'ticktick:laundry']);
  doneInMix(flow, 'Daily Work & Income Flow');
  await tick();
  const monday = createMix('Monday', ['ticktick:email']);
  addToMix(monday, flow);
  placePin(flow, PLAN);
  const mix = planSteps().find((s) => s.kind === 'mix' && s.id === monday);
  assert.ok(mix && mix.kind === 'mix');
  assert.deepEqual(mix.items.map((i) => i.key).sort(), ['ticktick:daily-work-income', 'ticktick:email']);
  assert.deepEqual(mix.done, []);

  await tick();
  const again = createMix('Tuesday', [flow]);
  assert.equal(loadLanes()[flow].mix, again);
  assert.equal(loadLanes()[flow].doneTitle, undefined);
});
