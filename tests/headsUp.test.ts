import assert from 'node:assert/strict';
import { test } from 'node:test';
import { headsUp, shortHabitName, timingFor } from '../lib/habitTiming';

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

test('card names are short and plain', () => {
  assert.equal(shortHabitName('Weigh-in — Morning, Before Food'), 'Weigh-in');
  assert.equal(shortHabitName('Measure Belly (Waist at Navel)'), 'Measure belly');
  assert.equal(shortHabitName('Progress Photos — Every 2 Weeks'), 'Progress photos');
});
