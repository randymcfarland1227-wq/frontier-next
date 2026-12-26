import assert from 'node:assert/strict';
import { test } from 'node:test';
import { catchUpPlan, completeOverdueTickTick, dayIn, turnsAfter } from '../lib/ticktickCatchUp';

// Randy, Dec 26 2026 (a Saturday): Daily Work & Income Flow repeats on weekdays and was days behind.
const SAT = '2026-12-26';

test('a daily task 4 days behind: one tick plus 3 skips lands on today', () => {
  assert.deepEqual(catchUpPlan('RRULE:FREQ=DAILY;INTERVAL=1', '2026-12-22', SAT), { next: '2026-12-23', target: SAT, skips: 3 });
});

test('a weekday task ticked on Saturday lands on Friday, the latest weekday turn', () => {
  assert.deepEqual(catchUpPlan('RRULE:FREQ=WEEKLY;INTERVAL=1;BYDAY=MO,TU,WE,TH,FR', '2026-12-22', SAT), { next: '2026-12-23', target: '2026-12-25', skips: 2 });
});

test('a weekday task one turn behind needs nothing past the plain tick', () => {
  assert.equal(catchUpPlan('RRULE:FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR', '2026-12-24', SAT), null);
  assert.deepEqual(turnsAfter('RRULE:FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR', '2026-12-24', SAT), ['2026-12-25']);
});

test('a weekly Monday task three weeks behind lands on this week\'s Monday', () => {
  assert.deepEqual(catchUpPlan('RRULE:FREQ=WEEKLY;BYDAY=MO', '2026-11-30', SAT), { next: '2026-12-07', target: '2026-12-21', skips: 2 });
});

test('every 3 days and every other week count from the due date', () => {
  assert.deepEqual(turnsAfter('RRULE:FREQ=DAILY;INTERVAL=3', '2026-12-17', SAT), ['2026-12-20', '2026-12-23', '2026-12-26']);
  assert.deepEqual(turnsAfter('RRULE:FREQ=WEEKLY;INTERVAL=2;BYDAY=SU', '2026-11-15', SAT), ['2026-11-29', '2026-12-13']);
});

test('monthly: a day of the month, the last day, and the first Monday', () => {
  assert.deepEqual(turnsAfter('RRULE:FREQ=MONTHLY;BYMONTHDAY=1', '2026-10-01', SAT), ['2026-11-01', '2026-12-01']);
  assert.deepEqual(turnsAfter('RRULE:FREQ=MONTHLY;BYMONTHDAY=-1', '2026-09-30', SAT), ['2026-10-31', '2026-11-30']);
  assert.deepEqual(turnsAfter('RRULE:FREQ=MONTHLY;BYDAY=1MO', '2026-10-05', SAT), ['2026-11-02', '2026-12-07']);
});

test('custom dates, skip weekends and an end date', () => {
  assert.deepEqual(turnsAfter('ERULE:NAME=CUSTOM;BYDATE=20261210,20261220,20261230', '2026-12-01', SAT), ['2026-12-10', '2026-12-20']);
  assert.deepEqual(turnsAfter('RRULE:FREQ=DAILY;TT_SKIP=WEEKEND', '2026-12-22', SAT), ['2026-12-23', '2026-12-24', '2026-12-25']);
  assert.deepEqual(turnsAfter('RRULE:FREQ=DAILY;UNTIL=20261224T000000Z', '2026-12-21', SAT), ['2026-12-22', '2026-12-23', '2026-12-24']);
});

test('not overdue, not repeating, or a rule it does not know: no catching up', () => {
  assert.equal(catchUpPlan('RRULE:FREQ=DAILY', SAT, SAT), null);
  assert.equal(catchUpPlan('', '2026-12-20', SAT), null);
  assert.equal(catchUpPlan('RRULE:FREQ=MONTHLY;BYDAY=MO,TU;BYSETPOS=1', '2026-10-01', SAT), null);
  assert.equal(catchUpPlan('RRULE:FREQ=DAILY;TT_SKIP=HOLIDAY', '2026-12-01', SAT), null);
  assert.equal(catchUpPlan('RRULE:FREQ=HOURLY', '2026-12-01', SAT), null);
});

test('a TickTick all-day time is read on its own day in New York', () => {
  assert.equal(dayIn('2026-12-23T00:00:00-0500', 'America/New_York'), '2026-12-23');
  assert.equal(dayIn('2026-12-23T05:00:00.000Z', 'America/New_York'), '2026-12-23');
});

// A fake Worker: the series moves one turn per complete / won't do, from its due date.
function fakeWorker(opts: { rule: string; due: string; moveOnComplete?: (due: string) => string; failWontDoAt?: number }) {
  let due = opts.due;
  const calls: string[] = [];
  let wontdos = 0;
  const step = () => {
    const turns = turnsAfter(opts.rule, due, '2030-01-01') || [];
    due = turns[0];
  };
  const ok = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });
  const f = (async (url: string) => {
    const path = new URL(url).pathname;
    calls.push(path);
    if (path === '/api/flow/ticktick/catalog')
      return ok({ ok: true, records: [{ id: 't1', executionType: 'Task', repeatRule: opts.rule, dueDate: `${due}T00:00:00-0500`, timeZone: 'America/New_York' }] });
    if (path === '/api/ticktick/complete') {
      due = opts.moveOnComplete ? opts.moveOnComplete(due) : (step(), due);
      return ok({ ok: true });
    }
    if (path === '/api/ticktick/open') return ok({ ok: true, tasks: [{ id: 't1', dueAt: `${due}T05:00:00.000Z` }] });
    if (path === '/api/ticktick/wontdo') {
      wontdos++;
      if (opts.failWontDoAt === wontdos) return ok({ ok: false });
      step();
      return ok({ ok: true, repeat: true, marked: true });
    }
    return new Response('{}', { status: 404 });
  }) as unknown as typeof fetch;
  return { f, calls, due: () => due };
}

const today = dayIn(new Date().toISOString(), 'America/New_York')!;
const daysAgo = (n: number) => new Date(Date.parse(`${today}T12:00:00Z`) - n * 86400000).toISOString().slice(0, 10);

test('end to end: a daily task 4 days behind sits on today after one tick', async () => {
  const w = fakeWorker({ rule: 'RRULE:FREQ=DAILY', due: daysAgo(4) });
  globalThis.fetch = w.f;
  const r = await completeOverdueTickTick({ taskId: 't1', projectId: 'p1' }, { fetch: w.f, pause: 0 });
  assert.deepEqual(r, { completed: true, skipped: 3, landedOn: today });
  assert.equal(w.due(), today);
  assert.equal(w.calls.filter(c => c === '/api/ticktick/complete').length, 1);
});

test('a "repeat from completion" task already past its missed turns is left alone', async () => {
  const w = fakeWorker({ rule: 'RRULE:FREQ=DAILY', due: daysAgo(4), moveOnComplete: () => daysAgo(-1) });
  globalThis.fetch = w.f;
  const r = await completeOverdueTickTick({ taskId: 't1', projectId: 'p1' }, { fetch: w.f, pause: 0 });
  assert.equal(r.skipped, 0);
  assert.equal(r.stopped, 'not_where_expected');
  assert.equal(w.calls.includes('/api/ticktick/wontdo'), false);
});

test('a failed skip stops at once; the tick itself still counts', async () => {
  const w = fakeWorker({ rule: 'RRULE:FREQ=DAILY', due: daysAgo(5), failWontDoAt: 2 });
  globalThis.fetch = w.f;
  const r = await completeOverdueTickTick({ taskId: 't1', projectId: 'p1' }, { fetch: w.f, pause: 0 });
  assert.deepEqual(r, { completed: true, skipped: 1, stopped: 'wontdo_failed' });
});
