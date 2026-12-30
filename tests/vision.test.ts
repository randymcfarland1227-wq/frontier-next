import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  addPlan, AREA_ORDER, areaOfEffort, guess, guessPlan, keystone, levelOf, makeGoal, moveDate, nextUp, opensAll, perMonth, planBack, planYear, readPaste, readVision, splitPour, stageOf, wouldLoop,
  type VisionGoal,
} from '../lib/vision';

const NOW = new Date(2026, 11, 30, 9);
const goal = (id: string, p: Partial<VisionGoal> = {}): VisionGoal => ({ ...makeGoal({ title: id, area: 'home', sort: 'big' }), id, created: `2026-12-30T00:00:0${id.length}Z`, ...p });

test('late in the year it plans the next one', () => {
  assert.equal(planYear(NOW), 2027);
  assert.equal(planYear(new Date(2027, 5, 1)), 2027);
  assert.equal(planYear(new Date(2027, 10, 1)), 2028);
});

test('a pane gets brighter from someday to done', () => {
  const step = { id: 's', text: 'one' };
  const levels = [goal('a'), goal('a', { year: 2027 }), goal('a', { year: 2027, steps: [step] }), goal('a', { year: 2027, steps: [{ ...step, done: 'x' }, { ...step, id: 't' }] }), goal('a', { doneAt: 'x' })];
  assert.deepEqual(levels.map(stageOf), ['someday', 'picked', 'planned', 'moving', 'done']);
  for (let i = 1; i < levels.length; i++) assert.ok(levelOf(levels[i]) > levelOf(levels[i - 1]));
});

test('planning backward counts from the date and never lands in the past', () => {
  const steps = planBack('city', '2027-12', NOW);
  assert.equal(steps.at(-1)?.by, '2027-11-24');
  assert.equal(steps.find((s) => s.text === 'Book the hotel')?.by, '2027-08-11');
  const late = planBack('cruise', '2027-03-07', NOW);
  assert.ok(late.every((s) => s.by! >= '2026-12-30'));
});

test('moving the date moves planned steps, and leaves done and hand-dated ones alone', () => {
  const g = goal('a', { when: '2027-06', steps: [{ id: '1', text: 'planned', lead: 4, by: '2027-05-04' }, { id: '2', text: 'mine', by: '2027-02-02' }, { id: '3', text: 'done', lead: 8, by: '2027-04-06', done: 'x' }] });
  const moved = moveDate(g, '2027-12', NOW);
  assert.equal(moved.year, 2027);
  assert.deepEqual(moved.steps?.map((s) => s.by), ['2027-11-03', '2027-02-02', '2027-04-06']);
  assert.deepEqual(moveDate(g, '', NOW), { when: undefined });
});

test('it guesses the right kind of plan', () => {
  const plan = (title: string, area: VisionGoal['area'] = 'adventure') => guessPlan({ title, area });
  assert.deepEqual([plan('Alaska cruise'), plan('Boston weekend'), plan('Credit score to 700', 'money'), plan('First apartment', 'home'), plan('Record an album', 'music'), plan('Visit Japan'), plan('Feel rested', 'body')], ['cruise', 'city', 'credit', 'move', 'make', 'trip', 'other']);
});

test('cost spreads over the months left, after what is saved', () => {
  assert.deepEqual(perMonth(goal('a', { cost: 1400, saved: 200, when: '2027-12' }), NOW), { left: 1200, months: 12, each: 100 });
  assert.equal(perMonth(goal('a', { cost: 100, saved: 100, when: '2027-12' }), NOW), null);
  assert.equal(perMonth(goal('a', { cost: 100 }), NOW), null);
});

test('the keystone is the open goal that opens the most, and loops are refused', () => {
  const a = goal('a');
  const b = goal('bb', { needs: ['a'] });
  const c = goal('ccc', { needs: ['bb'] });
  const all = [a, b, c];
  assert.deepEqual([...opensAll(a, all)].sort(), ['bb', 'ccc']);
  assert.equal(keystone(all)?.goal.id, 'a');
  assert.equal(keystone([{ ...a, doneAt: 'x' }, b, c]), null);
  assert.equal(wouldLoop(a, c, all), true);
  assert.equal(wouldLoop(c, a, all), false);
});

test('next up is the soonest open step, and someday goals stay out', () => {
  const soon = goal('a', { year: 2027, steps: [{ id: '1', text: 'late', by: '2027-05-01' }, { id: '2', text: 'soon', by: '2027-01-09' }] });
  const undated = goal('bb', { year: 2027, steps: [{ id: '3', text: 'whenever' }] });
  const list = nextUp([undated, soon, goal('ccc', { steps: [{ id: '4', text: 'someday' }] })], NOW);
  assert.deepEqual(list.map((x) => x.step.text), ['soon', 'whenever']);
  assert.equal(list[0].days, 10);
});

test('a spoken list splits into clean titles and sorts itself', () => {
  assert.deepEqual(splitPour("I'm thinking like going on a hike, and learning to surf, um raising my credit score"), ['A hike', 'Learning to surf', 'Raising my credit score']);
  assert.deepEqual(splitPour('- Learn piano\n2. Learn piano\n\nSee snow'), ['Learn piano', 'See snow']);
  assert.deepEqual(guess('Raising my credit score'), { area: 'money', sort: 'big' });
  assert.deepEqual(guess('A weekend trip to Boston'), { area: 'adventure', sort: 'bucket' });
  assert.deepEqual(guess('A house with a yard'), { area: 'home', sort: 'big' });
});

test('reading skips deleted and unknown records, and every effort finds a part of life', () => {
  const v = readVision({ 'vision:goal:a': goal('a'), 'vision:goal:b': { ...goal('b'), gone: true }, 'item:x': { at: '', kind: 'item' }, 'vision:goal:z': { ...goal('z'), area: 'nope' } as never });
  assert.deepEqual(v.goals.map((g) => g.id), ['a']);
  assert.equal(areaOfEffort({ id: 'spiritual-vocal', categoryId: 'spiritual' }), 'music');
  assert.equal(areaOfEffort({ id: 'physical-sleep', categoryId: 'physical' }), 'body');
  assert.equal(AREA_ORDER.length, 10);
});

test('planning back dates a step that is already there instead of adding it twice', () => {
  const mine = [{ id: 'a', text: 'Set my top monthly rent' }, { id: 'b', text: 'Measure the couch' }];
  const all = addPlan(mine, 'move', '2027-09', NOW);
  assert.equal(all.filter((s) => /top monthly rent/i.test(s.text)).length, 1);
  assert.equal(all[0].id, 'a');
  assert.ok(all[0].by && all[0].lead);
  assert.equal(all[1].by, undefined);
  assert.equal(addPlan(all, 'move', '2027-09', NOW).length, all.length);
});

test('pasting a copy never quietly undoes what changed since', () => {
  const a = goal('a'); const b = goal('b');
  const copy = JSON.stringify({ records: { 'vision:goal:a': a, 'vision:goal:b': b, 'vision:goal:c': goal('c'), 'item:x': { kind: 'item', id: 'x' } } });
  const here = { 'vision:goal:a': { ...a, at: 'later' }, 'vision:goal:b': { ...b, title: 'Edited here' } };
  const got = readPaste(copy, here as never);
  assert.equal(got.total, 3);
  assert.deepEqual(got.fresh.map(([k]) => k), ['vision:goal:c']);
  assert.deepEqual(got.clash.map(([k]) => k), ['vision:goal:b']);
  assert.equal(readPaste(copy, { 'vision:goal:a': { ...a, gone: true } } as never).clash.length, 1);
  assert.equal(readPaste('not a copy', {}).total, 0);
});
