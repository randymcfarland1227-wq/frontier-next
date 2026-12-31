import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cleanPlan, decodeRestarts, encodeRestarts, nextRestart, restartsShowing, whenText, daysUntil, type PlanRestart } from '../lib/payLaterRestarts';

// Made-up plans: real ones are private and only ever arrive by link (Randy, Dec 31).
const A: PlanRestart = { id: 'alpha', name: 'Alpha Pay', deal: 'A plan.', restart: '2027-01-11', restartExact: true, every: 'Every 14 days', amount: '$10.00', schedule: [{ date: '2027-01-11', amount: 10 }] };
const B: PlanRestart = { id: 'beta', name: 'Béta', deal: 'A pause.', restart: '2027-02-17', restartExact: false, every: 'Every 14 days', amount: 'Not given', rules: ['One rule.'] };
const at = (d: string) => new Date(`${d}T12:00`);

test('a link round-trips, accents and all', () => {
  const got = decodeRestarts(`#plr=${encodeRestarts([A, B])}`);
  assert.deepEqual(got.map((p) => [p.id, p.name, p.restart, p.restartExact]), [['alpha', 'Alpha Pay', '2027-01-11', true], ['beta', 'Béta', '2027-02-17', false]]);
});

test('malformed links and plans are dropped, never half-saved', () => {
  assert.deepEqual(decodeRestarts('#plr=not-json'), []);
  assert.deepEqual(decodeRestarts('#other=abc'), []);
  assert.equal(cleanPlan({ ...A, restart: 'Jan 11' }), undefined);
  assert.equal(cleanPlan({ ...A, id: 'Bad Id!' }), undefined);
  assert.equal(cleanPlan({ ...A, name: '' }), undefined);
});

test('shows until a week after the last restart; next restart and wording', () => {
  assert.equal(restartsShowing([A, B], at('2026-12-31')), true);
  assert.equal(restartsShowing([A, B], at('2027-02-24')), true);
  assert.equal(restartsShowing([A, B], at('2027-02-25')), false);
  assert.equal(restartsShowing([], at('2026-12-31')), false);
  assert.equal(nextRestart([B, A], at('2026-12-31'))?.id, 'alpha');
  assert.equal(nextRestart([A, B], at('2027-01-12'))?.id, 'beta');
  assert.equal(whenText(daysUntil('2027-01-11', at('2026-12-31'))), 'in 11 days');
  assert.equal(whenText(-3), 'started 3 days ago');
});
