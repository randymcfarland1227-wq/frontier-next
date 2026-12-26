import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createWheelSwipe, touchStep, wrapStep, GAP_MS } from '../lib/tabSwipe';

const TABS = ['brief', 'rhythm', 'focus', 'goals', 'calendar', 'money', 'sites', 'worksheet'];

test('wraps past the ends: Worksheet → Daily Brief and back', () => {
  assert.equal(wrapStep(TABS, 'worksheet', 1), 'brief');
  assert.equal(wrapStep(TABS, 'brief', -1), 'worksheet');
  assert.equal(wrapStep(TABS, 'goals', 1), 'calendar');
  assert.equal(wrapStep(TABS, 'gone', 1), 'brief');
});

/** A trackpad swipe: a run of sideways wheel events 16 ms apart, then momentum. */
function run(feed: ReturnType<typeof createWheelSwipe>, t0: number, deltas: [number, number][], opts: { blocked?: boolean; ctrl?: boolean } = {}) {
  return deltas.map(([dx, dy], i) => feed({ dx, dy, t: t0 + i * 16, ...opts }));
}

test('one swipe = one tab, however long the momentum runs', () => {
  const feed = createWheelSwipe();
  const out = run(feed, 0, [[4, 1], [12, 2], [30, 3], [40, 2], [60, 1], [50, 0], [40, 0], [30, 0], [20, 0], [10, 0], [5, 0], [2, 0]]);
  assert.equal(out.filter((r) => r.step).length, 1);
  assert.equal(out.find((r) => r.step)?.step, 1);
  assert.ok(out.every((r) => r.prevent), 'every event of the swipe is cancelled, so Chrome does not go back a page');
});

test('a second swipe after a pause moves again; the other way goes back', () => {
  const feed = createWheelSwipe();
  run(feed, 0, [[10, 0], [30, 0], [40, 0]]);
  const back = run(feed, 32 + GAP_MS + 50, [[-10, 0], [-30, 0], [-40, 0]]);
  assert.equal(back.find((r) => r.step)?.step, -1);
});

test('up/down scrolling with a little sideways drift stays a scroll', () => {
  const feed = createWheelSwipe();
  const out = run(feed, 0, [[2, 10], [8, 30], [15, 50], [20, 60], [20, 40]]);
  assert.ok(out.every((r) => !r.prevent && !r.step));
});

test('a sideways start that turns into a scroll lets go', () => {
  const feed = createWheelSwipe();
  const out = run(feed, 0, [[3, 2], [2, 20], [1, 30], [0, 40]]);
  assert.ok(!out.some((r) => r.step));
  assert.equal(out[out.length - 1].prevent, false);
});

test('over a sideways scroller or while pinch-zooming nothing changes', () => {
  assert.ok(run(createWheelSwipe(), 0, [[20, 0], [40, 0], [60, 0]], { blocked: true }).every((r) => !r.prevent && !r.step));
  assert.ok(run(createWheelSwipe(), 0, [[20, 0], [40, 0], [60, 0]], { ctrl: true }).every((r) => !r.prevent && !r.step));
});

test('phone swipe: a quick sideways flick, fingers left = next', () => {
  assert.equal(touchStep(-120, 10, 250), 1);
  assert.equal(touchStep(120, 10, 250), -1);
  assert.equal(touchStep(-40, 0, 200), 0);
  assert.equal(touchStep(-120, 100, 250), 0);
  assert.equal(touchStep(-120, 0, 1500), 0);
});

test('before the tab changes, the swipe reports how far the fingers have gone (for the lean)', () => {
  const feed = createWheelSwipe();
  const out = run(feed, 0, [[10, 0], [20, 0]]);
  assert.deepEqual(out.map((r) => r.drag), [10, 30]);
  assert.equal(run(feed, 32, [[40, 0]])[0].drag, 0, 'the change itself reports no lean');
});
