import assert from 'node:assert/strict';
import { test } from 'node:test';
import { decideIcs, decideKey, decisionsDue, nextRenewal, remindOn } from '../lib/subDeciding';
import type { BillDue } from '../lib/schedule';
import type { MoneyMeta } from '../lib/moneyMeta';

const due = (name: string, date: string, amount?: number, extra: Partial<BillDue['bill']> = {}): BillDue => ({
  bill: { id: `money:sub:${name}:${date}`, name, amount, kind: 'sub', ...extra },
  due: date,
  days: 0,
  key: `money:sub:${name}:${date}`,
});
const dues: BillDue[] = [
  due('Netflix', '2026-12-10', 15.49),
  due('Netflix', '2027-01-10', 15.49),
  due('Spotify', '2026-12-20', 11.99),
  due('Hulu (ad free)', '2026-12-21', 18.99, { origName: 'Hulu Subscription' }),
  { ...due('Spotify', '2026-12-18', 11.99), bill: { id: 'x', name: 'Spotify', kind: 'bill' as const } },
];
const at = '2026-12-16T12:00:00.000Z';
const meta: MoneyMeta = {
  [decideKey('Netflix')]: { at, decide: 'open', name: 'Netflix' },
  [decideKey('Spotify')]: { at, decide: 'open', name: 'Spotify' },
  [decideKey('Hulu Subscription')]: { at, decide: 'open', name: 'Hulu Subscription' },
  [decideKey('Max')]: { at, decide: 'kept', name: 'Max' },
};
const today = new Date(2026, 11, 16, 10, 0);

test('the next renewal skips a charge that already happened and anything that is not a subscription', () => {
  assert.equal(nextRenewal('Netflix', dues, today)?.due, '2027-01-10');
  assert.equal(nextRenewal('Spotify', dues, today)?.due, '2026-12-20');
  // "Hulu Subscription" in the sheet is the same as "Hulu (ad free)" on the list
  assert.equal(nextRenewal('Hulu Subscription', dues, today)?.due, '2026-12-21');
});

test('only marked subscriptions renewing within 5 days are due, soonest first', () => {
  const list = decisionsDue(meta, dues, today);
  assert.deepEqual(list.map(d => [d.name, d.days]), [['Spotify', 4], ['Hulu Subscription', 5]]);
  // Six days out: not yet (Dec 15: Spotify is 5 days out, Hulu 6)
  assert.deepEqual(decisionsDue(meta, dues, new Date(2026, 11, 14)).map(d => d.name), []);
  assert.deepEqual(decisionsDue(meta, dues, new Date(2026, 11, 15)).map(d => d.name), ['Spotify']);
  // Renewal day itself still asks
  assert.deepEqual(decisionsDue(meta, dues, new Date(2026, 11, 20, 18)).map(d => d.name), ['Spotify', 'Hulu Subscription']);
});

test('a kept or cancelled one never asks again', () => {
  const answered: MoneyMeta = { ...meta, [decideKey('Spotify')]: { at, decide: 'kept', name: 'Spotify' }, [decideKey('Hulu Subscription')]: { at, decide: 'cancelled', name: 'Hulu Subscription' } };
  assert.equal(decisionsDue(answered, dues, today).length, 0);
});

test('the phone calendar file alerts at 9 AM five days before, and is skipped once that day has come', () => {
  assert.equal(remindOn('2027-01-10'), '2027-01-05');
  const ics = decideIcs('Netflix', dues[1], today)!;
  assert.match(ics, /DTSTART:20270105T090000/);
  assert.match(ics, /SUMMARY:Keep or cancel Netflix\?/);
  assert.match(ics, /BEGIN:VALARM/);
  assert.equal(decideIcs('Spotify', dues[2], today), null);
});
