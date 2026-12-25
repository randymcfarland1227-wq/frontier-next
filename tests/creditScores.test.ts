import assert from 'node:assert/strict';
import { test } from 'node:test';
import { latestByBureau, loggedScores, mergeScores, validScore } from '../lib/creditScores';
import { logTargetFor } from '../lib/completionLogs';
import { SELF_REPEATS } from '../lib/selfRepeats';
import type { MoneyMeta } from '../lib/moneyMeta';

const at = '2026-12-25T08:00:00.000Z';
const meta: MoneyMeta = {
  'score:a': { at, creditScore: { date: '2027-01-01', bureau: 'Experian', score: 601, from: 'Experian app' } },
  'score:b': { at, creditScore: { date: '2026-12-23', bureau: 'Equifax', score: 590 } },
  'score:c': { at, gone: true, creditScore: { date: '2027-01-01', bureau: 'TransUnion', score: 610 } },
  'score:d': { at, creditScore: { date: '2027-01-01', bureau: 'Equifax', score: 9000 } },
  'decide:netflix': { at, decide: 'open' },
};

test('only real, kept scores count as his logged ones, newest first', () => {
  const list = loggedScores(meta);
  assert.deepEqual(list.map(p => `${p.bureau} ${p.score}`), ['Experian 601', 'Equifax 590']);
  assert.ok(list.every(p => p.mine && p.key?.startsWith('score:')));
  assert.equal(validScore(299), false);
  assert.equal(validScore(850), true);
});

test('reports and his checks share one timeline, and his number wins on the same day', () => {
  const reported = [
    { bureau: 'Equifax', date: '2026-12-23', score: 584 },
    { bureau: 'Experian', date: '2026-12-23', score: 588 },
    { bureau: 'Nope', date: '2026-12-23', score: 600 },
  ];
  const points = mergeScores(reported, loggedScores(meta));
  assert.deepEqual(points.map(p => `${p.date} ${p.bureau} ${p.score} ${p.mine}`), [
    '2026-12-23 Equifax 590 true',
    '2026-12-23 Experian 588 false',
    '2027-01-01 Experian 601 true',
  ]);
  const latest = latestByBureau(points);
  assert.equal(latest.Experian.now?.score, 601);
  assert.equal(latest.Experian.prev?.score, 588);
  assert.equal(latest.TransUnion.now, undefined);
});

test('checking off the monthly credit check opens the score log', () => {
  assert.deepEqual(logTargetFor('', 'Monthly credit report check'), { kind: 'credit' });
  assert.equal(logTargetFor('', 'Credit Card Update / Next Payment Amount Verification')?.kind, undefined);
  const rule = SELF_REPEATS.find(r => r.id === 'credit-check');
  assert.ok(rule && 'monthDay' in rule && rule.monthDay === 1);
  assert.equal(rule?.title, 'Monthly credit report check');
});
