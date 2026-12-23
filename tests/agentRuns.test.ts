import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AGENTS, clockText, nextRun, runsOn, untilText, weekDays, etDay, type Agent } from '../lib/agentRuns';

test('a winter day on Randy’s clock: brief at 8:21 AM, Muse at 9, check-ins at 7:51 AM, 1:51 PM and 7:51 PM', () => {
  const runs = runsOn(new Date('2026-12-23T15:00:00Z'));
  assert.deepEqual(runs.map((r) => `${r.agent.id} ${clockText(r.at)}`), [
    'checkin 7:51 AM',
    'brief 8:21 AM',
    'muse 9:00 AM',
    'checkin 1:51 PM',
    'checkin 7:51 PM',
  ]);
});

test('the 00:51 UTC check-in counts on the evening before, not the next morning', () => {
  const runs = runsOn(new Date('2026-12-23T23:30:00Z')); // 6:30 PM Dec 23 in Baltimore
  const last = runs[runs.length - 1];
  assert.equal(last.at.toISOString(), '2026-12-24T00:51:00.000Z');
  assert.equal(last.min, 19 * 60 + 51);
});

test('summer time moves the runs an hour later, as the real routines do', () => {
  const brief = runsOn(new Date('2026-07-01T15:00:00Z')).find((r) => r.agent.id === 'brief');
  assert.equal(brief && clockText(brief.at), '9:21 AM');
});

test('next run after 10:30 PM is the next morning’s first check-in', () => {
  const now = new Date('2026-12-24T03:30:00Z');
  const next = nextRun(now);
  assert.equal(next?.agent.id, 'checkin');
  assert.equal(next?.at.toISOString(), '2026-12-24T12:51:00.000Z');
  assert.equal(untilText(now, next!.at), 'in 9h 21m');
});

test('a weekly run only shows on its day', () => {
  const weekly: Agent = { ...AGENTS[0], id: 'w', utc: [{ h: 23, m: 0 }], days: [4] }; // 6 PM Thursday
  assert.equal(runsOn(new Date('2026-12-24T15:00:00Z'), [weekly]).length, 1); // Thu Dec 24
  assert.equal(runsOn(new Date('2026-12-23T15:00:00Z'), [weekly]).length, 0); // Wed
});

test('Muse keeps 9 AM on Randy’s clock in winter and summer', () => {
  const w = runsOn(new Date('2026-12-23T15:00:00Z')).find((r) => r.agent.id === 'muse');
  const s = runsOn(new Date('2026-07-01T15:00:00Z')).find((r) => r.agent.id === 'muse');
  assert.equal(w && clockText(w.at), '9:00 AM');
  assert.equal(s && clockText(s.at), '9:00 AM');
});

test('the week runs Monday to Sunday around today', () => {
  const days = weekDays(new Date('2026-12-23T03:40:00Z')); // Tue Dec 22, 10:40 PM in Baltimore
  assert.equal(days.length, 7);
  assert.equal(etDay(days[0]), '2026-12-21');
  assert.equal(etDay(days[6]), '2026-12-27');
});
