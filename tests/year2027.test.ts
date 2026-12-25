import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ITEMS, LUNATIONS, dayOf, daysUntilYear, pack, todayIndex, whenText } from '../lib/year2027';

test('dates land on the right day of 2027, times as fractions', () => {
  assert.equal(dayOf('2027-01-01'), 0);
  assert.equal(dayOf('2027-12-31'), 364);
  assert.equal(dayOf('2027-01-22T12:00'), 21.5);
});

test('twelve lunations, each named, with the Wolf Moon on Jan 22 at 7:17 AM', () => {
  assert.equal(LUNATIONS.length, 12);
  assert.equal(LUNATIONS[0].name, 'Wolf Moon');
  assert.equal(whenText(LUNATIONS[0].fullAt), 'Fri, Jan 22, 7:17 AM');
  assert.equal(LUNATIONS[8].name, 'Harvest Moon');
});

test('today on Randy’s clock: none before 2027, a day index inside it', () => {
  assert.equal(todayIndex(new Date('2026-12-24T15:00:00Z')), null);
  assert.equal(daysUntilYear(new Date('2026-12-24T15:00:00Z')), 8);
  assert.equal(Math.floor(todayIndex(new Date('2027-03-01T15:00:00Z'))!), 59);
});

test('packing never puts two bars on one row where they overlap', () => {
  const veg = ITEMS.filter((i) => i.lane === 'veg');
  const rows = pack(veg, 4, (t) => t.length * 6);
  for (const a of veg)
    for (const b of veg)
      if (a.id !== b.id && rows.get(a.id) === rows.get(b.id)) assert.ok(a.end! <= b.start || b.end! <= a.start, `${a.label} / ${b.label}`);
});

test('every item has a pop-out heading and at least one fact', () => {
  for (const it of ITEMS) assert.ok(it.title && it.facts.length, it.id);
});

import { NATAL, houseOf, signHouses, lunationYou } from '../lib/year2027Me';

test('his natal houses match his chart site (Placidus)', () => {
  assert.equal(houseOf(NATAL.Sun), 9);
  assert.equal(houseOf(NATAL.Moon), 10);
  assert.equal(houseOf(NATAL.Venus), 11);
  assert.equal(houseOf(NATAL.Saturn), 1);
  assert.equal(signHouses(1), 'your 12th house, then your 1st from 11°');
});

test('the birthday new moon gets its own note, other moons name their house', () => {
  assert.match(lunationYou('2027-12-27T15:12', 'new') || '', /birthday/);
  assert.match(lunationYou('2027-07-18T11:44', 'full') || '', /10th house/);
});

test('your chart and plan rows are filled', () => {
  for (const lane of ['transits', 'stretch', 'mydays', 'body', 'trips', 'work', 'home'])
    assert.ok(ITEMS.some((i) => i.lane === lane), lane);
});
