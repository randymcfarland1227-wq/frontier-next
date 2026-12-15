import assert from 'node:assert/strict';
import { test } from 'node:test';
import { headsUp, isNearlyDaily, timingFor } from '../lib/habitTiming';

const WEIGH = { id: 'habit-6afc0f8e8f087a59c826d494', title: 'Weigh-in — Morning, Before Food', repeatRule: 'RRULE:FREQ=WEEKLY;BYDAY=MO,WE,FR', targetStartDate: 20261118, exDates: [] };
const WAIST = { id: 'habit-6afc0f928f08cf67d963cb7a', title: 'Measure Belly (Waist at Navel)', repeatRule: 'RRULE:FREQ=WEEKLY;BYDAY=MO', targetStartDate: 20261123, exDates: [] };
const TEETH = { id: 'habit-6a939b628f087e0df42d25f2', title: 'Teeth Brushing — Night Routine', repeatRule: 'RRULE:FREQ=DAILY;INTERVAL=1', targetStartDate: 20260829, exDates: [], reminders: ['23:00'] };
const WATER = { id: 'habit-6a939b9a8f08defd959116e4', title: 'Drink 5 Bottles of Water', repeatRule: 'RRULE:FREQ=DAILY;INTERVAL=1', targetStartDate: 20260829, exDates: [] };
const schedule = [WEIGH, WAIST, TEETH, WATER];
const empty = { entries: {} };

test('Tuesday evening shows Wednesday’s weigh-in, not the Monday-only waist', () => {
  const hu = headsUp(schedule, empty, new Date(2026, 11, 15, 21, 0));
  assert.equal(hu.when, 'tomorrow');
  const titles = hu.items.map(i => i.title);
  assert.ok(titles.includes(WEIGH.title));
  assert.ok(!titles.includes(WAIST.title));
  // No set time and no reminder: water isn't a timed habit.
  assert.ok(!titles.includes(WATER.title));
  assert.equal(hu.items[0].by, '09:00');
});

test('Sunday evening shows both Monday morning check-ins', () => {
  const hu = headsUp(schedule, empty, new Date(2026, 11, 20, 19, 0));
  assert.deepEqual(hu.items.filter(i => i.by === '09:00').map(i => i.title).sort(), [WAIST.title, WEIGH.title].sort());
});

test('after 9 AM an open weigh-in is marked late; a check-in clears it', () => {
  const late = headsUp(schedule, empty, new Date(2026, 11, 16, 10, 30));
  assert.equal(late.when, 'today');
  assert.equal(late.items.find(i => i.title === WEIGH.title)?.late, true);
  const ledger = { entries: { a: { source: 'ticktick', taskId: WEIGH.id, completedAt: new Date(2026, 11, 16, 8, 0).toISOString(), via: 'origin-done' } } } as never;
  const done = headsUp(schedule, ledger, new Date(2026, 11, 16, 10, 30));
  const w = done.items.find(i => i.title === WEIGH.title)!;
  assert.equal(w.done, true);
  assert.equal(w.late, false);
});

test('a TickTick reminder gives a habit its time; an edit can switch one off', () => {
  assert.equal(timingFor(TEETH)?.by, '23:00');
  assert.equal(timingFor(WEIGH, { '6afc0f8e8f087a59c826d494': { off: true } }), null);
  assert.equal(timingFor(WATER, { '6a939b9a8f08defd959116e4': { by: '12:00' } })?.by, '12:00');
});

test('a habit skipped today drops out of today’s heads-up', () => {
  const hu = headsUp(schedule, empty, new Date(2026, 11, 16, 7, 0), { off: { [WEIGH.id]: 'skipped' } });
  assert.ok(!hu.items.some(i => i.title === WEIGH.title));
});

test('only what isn’t every day: daily habits stay out, tomorrow’s tasks come in', () => {
  const tasks = [
    { source: 'ticktick', task: { id: 't1', title: 'Vacuum the car', due: '2026-12-16' } },
    { source: 'ticktick', task: { id: 't2', title: 'Call the bank', due: '2026-12-16T14:30:00' } },
    { source: 'ticktick', task: { id: 't3', title: 'Already done', due: '2026-12-16', status: 'done' } },
    { source: 'ticktick', task: { id: 't4', title: 'Next week', due: '2026-12-22' } },
  ];
  const hu = headsUp(schedule, empty, new Date(2026, 11, 15, 21, 0), { tasks });
  const titles = hu.items.map(i => i.title);
  assert.ok(!titles.includes(TEETH.title) && !titles.includes(WATER.title));
  assert.ok(titles.includes('Vacuum the car') && titles.includes('Call the bank'));
  assert.ok(!titles.includes('Already done') && !titles.includes('Next week'));
  assert.equal(hu.items.find(i => i.title === 'Call the bank')?.by, '14:30');
  // During the day, today's tasks are already in Do today.
  const day = headsUp(schedule, empty, new Date(2026, 11, 16, 8, 0), { tasks });
  assert.ok(!day.items.some(i => i.kind === 'task'));
});

test('a weekly habit with no set time still shows; a hidden one does not', () => {
  const MOW = { id: 'habit-x1', title: 'Wash the dog', repeatRule: 'RRULE:FREQ=WEEKLY;BYDAY=WE', targetStartDate: 20261101, exDates: [] };
  const hu = headsUp([MOW], empty, new Date(2026, 11, 15, 21, 0));
  assert.equal(hu.items[0]?.title, 'Wash the dog');
  assert.equal(hu.items[0]?.by, undefined);
  const hid = headsUp([MOW], empty, new Date(2026, 11, 15, 21, 0), { edits: { x1: { off: true } } });
  assert.equal(hid.items.length, 0);
  assert.equal(isNearlyDaily(TEETH), true);
  assert.equal(isNearlyDaily(WEIGH), false);
});

test('four or more days a week counts as routine', () => {
  const GYM = { id: 'habit-g', title: 'Full Gym Session', repeatRule: 'RRULE:FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR,SA', targetStartDate: 20260829, exDates: [] };
  const EVERY3 = { id: 'habit-r', title: 'Read', repeatRule: 'RRULE:FREQ=DAILY;INTERVAL=3', targetStartDate: 20260428, exDates: [] };
  const PHOTOS = { id: 'habit-p', title: 'Progress Photos', repeatRule: 'RRULE:FREQ=WEEKLY;INTERVAL=2;BYDAY=SU', targetStartDate: 20261122, exDates: [] };
  assert.equal(isNearlyDaily(GYM), true);
  assert.equal(isNearlyDaily(EVERY3), false);
  assert.equal(isNearlyDaily(PHOTOS), false);
});
