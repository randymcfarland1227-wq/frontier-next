import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildLogRows, dueText, docLink } from '../lib/intervalLogs';
import type { BeingEntry, BeingItem } from '../lib/being';
import type { CompletionLedger } from '../lib/completions';

const TODAY = '2026-12-30'; // a Wednesday
const ledger = (rows: Array<[string, string]>): CompletionLedger => ({
  entries: Object.fromEntries(rows.map(([title, at], i) => [`ticktick::t${i}`, { source: 'ticktick', taskId: `t${i}`, completedAt: at, title, via: 'origin-done' }])),
});
const byTitle = (rows: ReturnType<typeof buildLogRows>, t: string) => rows.find((r) => r.title === t)!;

test('every TickTick interval log shows, plus the step back, even with nothing saved', () => {
  const rows = buildLogRows([], [], [], null, null, TODAY);
  const titles = rows.map((r) => r.title);
  for (const t of ['Next Step Awareness', 'Life Path & Active Project Direction', 'Personal Check In', 'Weekly Finances Review', 'Venture Sweep', 'Goal Review', 'Music Month Review', 'Marvel Review', 'Step back'])
    assert.ok(titles.includes(t), t);
  assert.equal(byTitle(rows, 'Step back').kind, 'overview');
  // Jan 2 2027: every log has its own questions now, the monthly reviews included.
  for (const t of ['Goal Review', 'Music Month Review', 'Marvel Review']) {
    assert.equal(byTitle(rows, t).kind, 'here', t);
    assert.ok(byTitle(rows, t).questions.filter((q) => !q.startsWith('##')).length >= 4, t);
  }
});

test('next due comes from the open TickTick task; last done from TickTick check-offs', () => {
  const rows = buildLogRows([], [], [], ledger([['Life Path & Active Project Direction', '2026-12-28T00:20:00.000Z']]), [
    { id: 'a', title: 'Life Path & Active Project Direction', dueAt: '2027-01-03T05:00:00.000Z', allDay: true },
  ], TODAY);
  const r = byTitle(rows, 'Life Path & Active Project Direction');
  assert.equal(r.next, '2027-01-03');
  assert.equal(r.nextFrom, 'ticktick');
  assert.equal(r.ticked.length, 1);
  assert.equal(r.state, 'done');
});

test('an overdue TickTick date reads as late', () => {
  const rows = buildLogRows([], [], [], null, [{ id: 'm', title: 'Music Month Review', dueAt: '2026-12-28T05:00:00.000Z', detail: '[Monthly Music Review](https://docs.google.com/document/d/abcDEF123_-x/edit?tab=t.0)' }], TODAY);
  const r = byTitle(rows, 'Music Month Review');
  assert.equal(r.state, 'late');
  assert.equal(dueText(r, TODAY), '2 days late');
  assert.equal(docLink(r.ttDetail), 'https://docs.google.com/document/d/abcDEF123_-x/edit');
});

test('his saved log (matched by name) brings its questions and rounds; a round logged here moves the next date on', () => {
  const item: BeingItem = { kind: 'item', id: 'i1', title: 'Next Step Awareness', every: 'weekly', questions: ['Q1'], created: '2026-12-01', at: '' };
  const e: BeingEntry = { kind: 'entry', id: 'e1', item: 'i1', date: '2026-12-30', questions: ['Q1'], answers: ['done it'], at: '' };
  const blank: BeingEntry = { kind: 'entry', id: 'e2', item: 'i1', date: '2026-12-29', questions: ['Q1'], answers: [''], at: '' };
  const rows = buildLogRows([item], [e, blank], [], null, [{ id: 'n', title: 'Next Step Awareness Review', dueAt: '2026-12-27T05:00:00.000Z' }], TODAY);
  const r = byTitle(rows, 'Next Step Awareness');
  assert.equal(r.item?.id, 'i1');
  assert.deepEqual(r.questions, ['Q1']);
  assert.equal(r.cycles.length, 1);
  assert.equal(r.last, '2026-12-30');
  assert.equal(r.next, '2027-01-03');
  assert.equal(r.state, 'done');
  assert.equal(rows.filter((x) => x.item?.id === 'i1').length, 1);
});

test('a log he made himself shows on its own; never logged = due now', () => {
  const item: BeingItem = { kind: 'item', id: 'mine', title: 'Sleep check', every: 'monthly', questions: ['How was sleep?'], created: '2026-12-01', at: '' };
  const r = byTitle(buildLogRows([item], [], [], null, null, TODAY), 'Sleep check');
  assert.equal(r.key, 'item:mine');
  assert.equal(r.state, 'late');
  assert.equal(dueText(r, TODAY), 'Never logged · due now');
});
