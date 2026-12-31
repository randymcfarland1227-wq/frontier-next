import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseMoneyWatch } from '../lib/moneyWatch';
import { checkedWhen, latestStatus, parseStatusRow } from '../lib/statusRows';

// Made-up rows in the shapes the daily status check writes into the Feed tab (no real details: this repo is public).
const raw = {
  rows: [
    { id: 'ins-1', emailAt: '2026-12-30T13:04:00.000Z', company: 'Acme Insurance', event: 'shutoff', what: 'Pay by the date' },
    { id: 'status:car-plan:2026-12-30', found: '2026-12-30T13:00:00.000Z', emailAt: '2026-12-30T13:00:00.000Z', company: 'Car plan', event: 'status-none', what: 'Nothing new', note: 'Searched all mail' },
    { id: 'status:car-plan:2026-12-31', found: '2026-12-31T13:00:00.000Z', emailAt: '2026-12-31T13:00:00.000Z', company: 'Car plan', event: 'status-new', what: 'The lender confirmed the change', date: '2026-12-31', subject: 'Your request', link: 'https://mail.google.com/mail/u/0/#all/abc' },
    { id: 'status:letter-reply:2026-12-31', emailAt: '2026-12-31T13:01:00.000Z', company: 'Letter reply', event: 'status-none', what: '', link: 'https://evil.example/x' },
    { id: 'status:old-thing:2026-12-01', emailAt: '2026-12-01T13:01:00.000Z', company: 'Old thing', event: 'status-done', what: 'Settled' },
    { id: 'status:', emailAt: '2026-12-31T13:01:00.000Z', company: 'No item' },
  ],
};

test('status rows leave the money feed and keep their own fields', () => {
  const snap = parseMoneyWatch(raw)!;
  assert.deepEqual(snap.rows.map((r) => r.id), ['ins-1']);
  assert.equal(snap.status!.length, 4);
  const news = snap.status!.find((r) => r.id === 'status:car-plan:2026-12-31')!;
  assert.equal(news.item, 'car-plan');
  assert.equal(news.name, 'Car plan');
  assert.equal(news.state, 'new');
  assert.equal(news.newsDay, '2026-12-31');
  assert.ok(news.link?.startsWith('https://mail.google.com/'));
  const quiet = snap.status!.find((r) => r.item === 'letter-reply')!;
  assert.equal(quiet.finding, 'Nothing new');
  assert.equal(quiet.link, undefined);
});

test('a saved snapshot parses the same again', () => {
  const once = parseMoneyWatch(raw)!;
  const twice = parseMoneyWatch(JSON.parse(JSON.stringify(once)))!;
  assert.deepEqual(twice, once);
});

test('newest check per item, earlier ones kept, old items drop off', () => {
  const status = parseMoneyWatch(raw)!.status!;
  const lines = latestStatus(status, new Date('2026-12-31T15:00:00Z'));
  assert.deepEqual(lines.map((l) => l.row.item), ['car-plan', 'letter-reply']);
  assert.equal(lines[0].row.id, 'status:car-plan:2026-12-31');
  assert.deepEqual(lines[0].earlier.map((r) => r.id), ['status:car-plan:2026-12-30']);
});

test('state words and when it was checked', () => {
  assert.equal(parseStatusRow({ id: 'status:a:2026-12-31', emailAt: '2026-12-31T10:00:00', event: 'Status - settled' })!.state, 'done');
  assert.equal(parseStatusRow({ id: 'not-status', emailAt: '2026-12-31T10:00:00' }), null);
  const now = new Date('2026-12-31T18:00:00');
  assert.match(checkedWhen('2026-12-31T08:40:00', now), /^today 8:40/);
  assert.match(checkedWhen('2026-12-30T08:40:00', now), /^yesterday/);
  assert.equal(checkedWhen('2026-12-28T08:40:00', now), 'Dec 28');
});
