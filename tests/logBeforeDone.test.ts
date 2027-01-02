import assert from 'node:assert/strict';
import { test } from 'node:test';
import { itemLogFor, logDefFor } from '../lib/completionLogs';
import { isLogName } from '../lib/logNames';
import { habitReviews, reviewLogOf, reviewsForLog } from '../lib/habitReview';
import { alsoUrl, LOG_DEFS } from '../lib/intervalLogs';
import type { MoneyMeta } from '../lib/moneyMeta';

test('each TickTick review task opens its own Why › Logs round', () => {
  const cases: Array<[string, string]> = [
    ['Next Step Awareness Review', 'next-step'],
    ['Life Path & Active Project Direction', 'life-path'],
    ['Personal Check In (Bi Weekly)', 'personal-check-in'],
    ['Weekly Finances Review', 'weekly-finances'],
    ['Saturday Big Review', 'weekly-finances'],
    ['Venture Sweep', 'venture-sweep'],
    ['Goal Review', 'goal-review'],
    ['Music Month Review', 'music-month'],
    ['Marvel Review', 'marvel-review'],
  ];
  for (const [title, id] of cases) {
    const log = itemLogFor('ticktick', 't1', title);
    assert.equal(log?.logsKey, `def:${id}`, title);
    assert.equal(log?.target.kind, 'guided', title);
  }
});

test('the extra way in: Money, Venture Lab, Goals & Effort, the music doc, Marvel’s Den, a Being reflection', () => {
  assert.deepEqual(itemLogFor('ticktick', 'a', 'Weekly Finances Review')?.extras.map((x) => x.label), ['Open Money']);
  assert.deepEqual(itemLogFor('ticktick', 'a', 'Personal Check In (Bi Weekly)')?.extras.map((x) => x.target.kind), ['reflect']);
  const music = itemLogFor('ticktick', 'a', 'Music Month Review', '[Monthly Music Review](https://docs.google.com/document/d/abc_-1/edit?tab=t.0)');
  assert.equal(music?.extras[0].target.kind, 'link');
  assert.equal(itemLogFor('ticktick', 'a', 'Music Month Review')?.extras[0].label, 'Open Music Hub');
  assert.equal(itemLogFor('ticktick', 'a', 'Marvel Review')?.extras[0].target.kind, 'link');
  const goals = itemLogFor('ticktick', 'a', 'Goal Review')?.extras[0].target;
  assert.equal(goals?.kind === 'space' && goals.space, 'why');
  assert.equal(alsoUrl(LOG_DEFS.find((d) => d.id === 'marvel-review')!.also), 'https://marvels-den.randymcfarland1227.workers.dev/');
});

test('other logs stay the same, and items with no log get none', () => {
  assert.equal(itemLogFor('ticktick', 'habit-6afc0f8e8f087a59c826d494', 'Weigh-in — Morning, Before Food')?.target.kind, 'weigh');
  assert.equal(itemLogFor('ticktick', 'x', 'Gym Session')?.target.kind, 'space');
  assert.equal(itemLogFor('ticktick', 'x', 'Journal')?.target.kind, 'reflect');
  assert.equal(itemLogFor('ticktick', 'x', 'Walk Marvel')?.target.kind, 'link');
  assert.equal(itemLogFor('ticktick', 'x', 'Walk Marvel')?.logsKey, undefined);
  assert.equal(itemLogFor('ticktick', 'x', 'Take out the trash'), null);
  assert.equal(itemLogFor('self', 'x', 'Monthly credit report check')?.target.kind, 'credit');
  assert.equal(itemLogFor('self', 'x', 'Journal'), null);
  assert.equal(itemLogFor('radall', 'x', 'Weekly Finances Review'), null);
});

test('a one-word log name only matches itself', () => {
  assert.ok(isLogName('Marvel Review', 'Marvel Review'));
  assert.ok(!isLogName('Marvel Review', 'Vacuum Brush Marvel'));
  assert.ok(!isLogName('Weekly Finances Review', 'Family finances tracker'));
  assert.ok(isLogName('Personal Check In', 'Personal Check In (Bi Weekly)'));
  assert.equal(logDefFor('Goal Review Prep notes')?.id, undefined);
});

test('a habit marked for review waits in the right log, or the one he picked', () => {
  const at = '2027-01-02T03:00:00.000Z';
  const meta: MoneyMeta = {
    'review:habit:a': { at, habitReview: true, name: 'Meditate 10 minutes', markedOn: '2026-12-20' },
    'review:habit:b': { at, habitReview: true, name: 'Brush Marvel', markedOn: '2026-12-21' },
    'review:habit:c': { at, habitReview: true, name: 'Meditate 10 minutes', markedOn: '2026-12-22', reviewLog: 'goal-review' },
  };
  assert.equal(reviewLogOf('a', 'Meditate 10 minutes', {}), 'personal-check-in');
  const all = habitReviews(meta);
  assert.deepEqual(reviewsForLog(all, 'goal-review').map((r) => r.habitId), ['c']);
  assert.equal(all.find((r) => r.habitId === 'c')?.logPicked, true);
  assert.ok(reviewsForLog(all, 'personal-check-in').some((r) => r.habitId === 'a'));
  assert.deepEqual(reviewsForLog(all, undefined), []);
});
