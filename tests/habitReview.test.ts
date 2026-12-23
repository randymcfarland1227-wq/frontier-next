import assert from 'node:assert/strict';
import { test } from 'node:test';
import { habitBaseId, habitReviewKey, habitReviews } from '../lib/habitReview';
import type { MoneyMeta } from '../lib/moneyMeta';

test('a habit keeps one review mark whichever way its id shows', () => {
  assert.equal(habitBaseId('habit-6a93abc'), '6a93abc');
  assert.equal(habitBaseId('habit-6a93abc::2026-12-23'), '6a93abc');
  assert.equal(habitBaseId('ticktick:habit-6a93abc'), '6a93abc');
  assert.equal(habitReviewKey('habit-6a93abc::2026-12-22'), 'review:habit:6a93abc');
});

test('the weekly review list holds marked habits only, oldest mark first, and drops cleared ones', () => {
  const at = '2026-12-23T03:00:00.000Z';
  const meta: MoneyMeta = {
    'review:habit:b': { at, habitReview: true, name: 'Vacuum Brush Marvel', note: 'needs to change interval or title', markedOn: '2026-12-23' },
    'review:habit:a': { at, habitReview: true, name: 'Weigh-in', markedOn: '2026-12-20' },
    'review:habit:c': { at, habitReview: true, name: 'Old one', markedOn: '2026-12-19', gone: true },
    'decide:netflix': { at, decide: 'open', name: 'Netflix' },
  };
  const list = habitReviews(meta);
  assert.deepEqual(list.map(r => r.title), ['Weigh-in', 'Vacuum Brush Marvel']);
  assert.equal(list[1].note, 'needs to change interval or title');
  assert.equal(list[1].habitId, 'b');
});
