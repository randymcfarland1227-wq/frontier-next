import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildBrief } from '../lib/dailyBrief';
import { openResponses, replyByLabel, responseWho, waitingLabel, withoutResponses } from '../lib/responses';
import type { SourceSnapshot } from '../lib/types';

const role: SourceSnapshot = {
  source: 'role', metrics: { applied: 10, open: 4 }, refreshedAt: '2026-12-22T00:00:00Z',
  featured: [{ id: 'hubtask:a', title: 'Schedule the interview', detail: '', meta: '' }],
  tasks: [
    { id: 'hubtask:b', title: 'Complete the assessment', status: 'open', due: '2026-12-24', received: '2026-12-22', taskType: 'response' },
    { id: 'hubtask:a', title: 'Schedule the interview', status: 'open', due: '2026-12-23', received: '2026-12-18', taskType: 'response' },
    { id: 'hubtask:c', title: 'Prep for the interview', status: 'open', due: '2026-12-23' },
    { id: 'hubtask:d', title: 'Reply to the recruiter', status: 'done', taskType: 'response' },
  ],
};

test('open responses come out soonest reply-by first, without done ones', () => {
  assert.deepEqual(openResponses(role).map(t => t.id), ['hubtask:a', 'hubtask:b']);
  assert.deepEqual(openResponses(undefined), []);
});

test('lists, counts and the brief no longer hold them; regular tasks stay', () => {
  const rest = withoutResponses(role);
  assert.deepEqual(rest.tasks.map(t => t.id), ['hubtask:c', 'hubtask:d']);
  assert.equal(rest.featured.length, 0);
  assert.equal(rest.metrics.open, 2);
  const titles = buildBrief({ role: rest } as never, [], new Date('2026-12-23T09:00:00')).flatMap(s => s.rows.map(r => r.title));
  assert.deepEqual([...new Set(titles)], ['Prep for the interview']);
});

test('company and role are read from the detail line', () => {
  assert.deepEqual(responseWho('Response required · Acme — Analyst - Growth (Remote) · due 2026-12-23'), { company: 'Acme', role: 'Analyst - Growth (Remote)' });
  assert.deepEqual(responseWho('Response required · Acme Financial · due 2026-12-23'), { company: 'Acme Financial', role: '' });
});

test('waiting and reply-by wording', () => {
  assert.equal(waitingLabel('2026-12-22', '2026-12-22'), 'Came in today');
  assert.equal(waitingLabel('2026-12-21', '2026-12-22'), 'Waiting 1 day');
  assert.equal(waitingLabel('2026-12-30', '2027-01-03'), 'Waiting 4 days');
  assert.equal(waitingLabel(undefined, '2026-12-22'), '');
  assert.deepEqual(replyByLabel('2026-12-20', '2026-12-22'), { text: 'Reply was due Sun, Dec 20', late: true });
  assert.deepEqual(replyByLabel('2026-12-22', '2026-12-22'), { text: 'Reply by today', late: true });
  assert.equal(replyByLabel('2026-12-23', '2026-12-22')?.text, 'Reply by tomorrow');
  assert.equal(replyByLabel(undefined, '2026-12-22'), null);
});
