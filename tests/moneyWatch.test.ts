import assert from 'node:assert/strict';
import { test } from 'node:test';
import { feedInboxItem, moneyAlerts, parseMoneyWatch, withFeed, type MoneyFeedRow } from '../lib/moneyWatch';

// Made-up rows in the shapes the hourly check writes (no real bills or amounts: this repo is public).
const raw = {
  rows: [
    { id: 'ins-1', emailAt: '2026-12-30T13:04:00.000Z', company: 'Acme Insurance', event: 'shutoff', what: 'Retry failed; pay by the date to avoid cancellation', amount: '', date: '2027-01-05', dateIs: 'shutoff', subject: 'Action needed: make your payment', link: 'https://mail.google.com/mail/u/0/#all/abc' },
    { id: 'car-1', emailAt: '2026-12-29T20:02:00.000Z', company: 'Sample Auto Loans', event: 'past_due', what: 'Last payment not received', amount: '$400.10', date: '2026-11-26', dateIs: 'due' },
    { id: 'pl-1', emailAt: '2026-12-28T21:42:00.000Z', company: 'PayLaterCo · Grocer', event: 'failed', what: 'Payment failed', amount: 12.5 },
    { id: 'shop-1', emailAt: '2026-12-30T01:27:00.000Z', company: 'Big Shop', event: 'failed', what: 'Payment failed on an order', sure: 'no' },
    { id: 'pl-2', emailAt: '2026-12-30T14:33:00.000Z', company: 'SplitPay', event: 'autopay', what: 'AutoPay set', amount: '20', date: '2027-01-02', dateIs: 'autopay' },
    { id: 'adv-1', emailAt: '2026-12-30T07:07:00.000Z', company: 'AdvanceApp', event: 'paid', what: 'Cash advance repaid' },
    { id: 'bad-no-company', emailAt: '2026-12-30T07:07:00.000Z', event: 'paid' },
    { id: 'ins-1', emailAt: '2026-12-30T13:04:00.000Z', company: 'dupe', event: 'other' },
    { id: 'weird', emailAt: '2026-12-30T07:07:00.000Z', company: 'Store Plan', event: 'oops-not-a-kind', what: 'Purchase did not go through', link: 'https://evil.example/x' },
  ],
};
const rows = parseMoneyWatch(raw)!.rows;
const now = new Date('2026-12-31T10:00:00');

test('rows are cleaned: bad and duplicate rows dropped, amounts read, unknown kinds become other, only Gmail links kept', () => {
  assert.equal(rows.length, 7);
  assert.equal(rows.find((r) => r.id === 'car-1')!.amount, 400.10);
  assert.equal(rows.find((r) => r.id === 'ins-1')!.amount, undefined);
  const zip = rows.find((r) => r.id === 'weird')!;
  assert.equal(zip.event, 'other');
  assert.equal(zip.link, undefined);
  assert.equal(rows.find((r) => r.id === 'shop-1')!.sure, false);
});

test('the three urgent kinds: shutoff within 5 days first, then failed payments; past due and autopay are not alerts', () => {
  const a = moneyAlerts(rows, now);
  assert.deepEqual(a.map((x) => [x.kind, x.row.id]), [['shutoff', 'ins-1'], ['failed', 'shop-1'], ['failed', 'pl-1']]);
  assert.equal(a[0].title, 'Pay Acme Insurance');
  assert.equal(a[0].mark, 'Stops in 5 days');
  assert.equal(a[2].title, 'Fix PayLaterCo · Grocer payment');
});

test('newest email decides: a later paid email for the same bill clears its alert', () => {
  const paid: MoneyFeedRow = { id: 'pl-paid', emailAt: '2026-12-31T09:00:00.000Z', company: 'PayLaterCo  Grocer', event: 'paid', what: 'Paid', sure: true };
  assert.ok(!moneyAlerts([...rows, paid], now).some((x) => x.row.id === 'pl-1'));
});

test('due today with no paid email is an alert; a shutoff 6 days out is not; handled ones leave', () => {
  const today: MoneyFeedRow = { id: 'phone-1', emailAt: '2026-12-30T12:00:00.000Z', company: 'Phone Co', event: 'due', what: 'Bill due', date: '2026-12-31', dateIs: 'due', sure: true };
  const far: MoneyFeedRow = { id: 'far', emailAt: '2026-12-30T12:00:00.000Z', company: 'Power Co', event: 'shutoff', what: 'Shutoff notice', date: '2027-01-06', dateIs: 'shutoff', sure: true };
  const a = moneyAlerts([today, far], now);
  assert.deepEqual(a.map((x) => x.kind), ['today']);
  assert.equal(moneyAlerts([today], now, (id) => id === 'mw:phone-1').length, 0);
});

test('feed rows become Updates whose title is the verb and the company; a saved status wins', () => {
  const ins = feedInboxItem(rows[0]);
  assert.equal(ins.title, 'Shutoff: Acme Insurance');
  assert.equal(ins.kind, 'update');
  assert.equal(ins.run, '2026-12-30');
  const store = withFeed({ 'mw:ins-1': { ...ins, status: 'done', at: '2026-12-31T00:00:00.000Z' } }, rows);
  assert.equal(store['mw:ins-1'].status, 'done');
  assert.equal(Object.keys(store).length, rows.length);
});
