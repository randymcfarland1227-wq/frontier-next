import assert from 'node:assert/strict';
import { test } from 'node:test';
import { linkedState, rollRounds, type RoundCtx } from '../lib/subRounds';
import type { CompletionLedger } from '../lib/completions';
import type { LaneMap } from '../lib/priorityPins';

// Randy, Dec 30: Weekly Finances Review (TickTick, weekly on Wednesday) was finished Dec 26 for its Dec 23 round.
// Its next round is due Dec 30, yet last round's two ticked card checks were still in it.
const WFR = 'ticktick:69cefe89a8a19102bc8976dc';
const CARD = 'self:self-rep-card-verify-2026-12-22';
const MANUAL = 'self:self-rep-card-verify-manual-2026-12-22';
const DONE_AT = '2026-12-26T09:15:06.000Z';
const before = Date.parse('2026-12-20T12:00:00Z');

const ledger = (extra: Record<string, string> = {}): CompletionLedger => ({
  entries: Object.fromEntries(
    Object.entries({
      'ticktick::69cefe89a8a19102bc8976dc::2026-12-26': DONE_AT,
      'self::self-rep-card-verify-2026-12-22': '2026-12-26T08:00:00.000Z',
      'self::self-rep-card-verify-manual-2026-12-22': '2026-12-26T08:30:00.000Z',
      ...extra,
    }).map(([k, at]) => {
      const [source, taskId] = k.split('::');
      return [k, { source: source as 'self', taskId, completedAt: at, via: 'hub' as const }];
    }),
  ),
});

const ctx = (over: Partial<RoundCtx> = {}): RoundCtx => ({
  ledger: ledger(),
  isOpen: key => key === WFR,
  dueOf: key => (key === WFR ? '2026-12-30' : undefined),
  stepDone: s => s.done,
  newest: rule => ({ key: `self:self-rep-${rule}-2026-12-22`, day: '2026-12-22', done: true }),
  ...over,
});

const lanes = (): LaneMap => ({
  [WFR]: {
    lane: 'now',
    order: 0,
    at: '',
    subs: [
      { id: `s-${before}`, text: 'Credit Card Update', done: false, pin: CARD },
      { id: `s-${before + 1}`, text: 'First Premier + Atlas', done: false, pin: MANUAL },
      { id: `s-${before + 2}`, text: 'Pay Marvel vet', done: true },
      { id: `s-${before + 3}`, text: 'Savings move', done: false },
    ],
  },
});

test('a new round drops finished plain subtasks and keeps open ones', () => {
  const next = rollRounds(lanes(), ctx(), 'now')!;
  const subs = next[WFR].subs!;
  assert.deepEqual(subs.map(s => s.text), ['Credit Card Update', 'First Premier + Atlas', 'Savings move']);
  assert.equal(next[WFR].round, DONE_AT);
});

test('repeating linked tasks stay, unticked, waiting for their next round', () => {
  const c = ctx();
  const subs = rollRounds(lanes(), c, 'now')![WFR].subs!;
  assert.equal(linkedState(subs[0], c), 'next');
  assert.equal(linkedState(subs[1], c), 'next');
});

test('once the next card check is made, the link moves to it and reads open', () => {
  const rolled = rollRounds(lanes(), ctx(), 'now')!;
  const jan5 = ctx({
    isOpen: key => key === WFR || key === 'self:self-rep-card-verify-2027-01-05',
    newest: rule => (rule === 'card-verify' ? { key: 'self:self-rep-card-verify-2027-01-05', day: '2027-01-05', done: false } : undefined),
  });
  const next = rollRounds(rolled, jan5, 'later')!;
  const card = next[WFR].subs![0];
  assert.equal(card.pin, 'self:self-rep-card-verify-2027-01-05');
  assert.equal(card.prevDone, undefined);
  assert.equal(linkedState(card, jan5), 'open');
});

test('it only rolls once per finish, and not before the next round is due', () => {
  const rolled = rollRounds(lanes(), ctx(), 'now')!;
  assert.equal(rollRounds(rolled, ctx(), 'again'), null);
  // TickTick still shows the old round (due Dec 23) right after the tick: wait for the refresh.
  assert.equal(rollRounds(lanes(), ctx({ dueOf: () => '2026-12-23' }), 'now'), null);
});

test('a subtask added after the finish belongs to the new round and is kept, even ticked', () => {
  const map = lanes();
  map[WFR].subs!.push({ id: `s-${Date.parse('2026-12-28T12:00:00Z')}`, text: 'New this week', done: true });
  const subs = rollRounds(map, ctx(), 'now')![WFR].subs!;
  assert.ok(subs.some(s => s.text === 'New this week'));
});

test('a linked one-off task finished last round is dropped; a repeating TickTick one is kept and reads open', () => {
  const map = lanes();
  map[WFR].subs = [
    { id: `s-${before}`, text: 'Call Affirm', done: false, pin: 'self:abc' },
    { id: `s-${before + 1}`, text: 'Water plants', done: false, pin: 'ticktick:water' },
  ];
  const c = ctx({
    ledger: ledger({ 'self::abc': '2026-12-24T10:00:00.000Z', 'ticktick::water::2026-12-24': '2026-12-24T10:00:00.000Z' }),
    isOpen: key => key === WFR || key === 'ticktick:water',
  });
  const subs = rollRounds(map, c, 'now')![WFR].subs!;
  assert.deepEqual(subs.map(s => s.text), ['Water plants']);
  assert.equal(linkedState(subs[0], c), 'open');
});

test('a round finished in TickTick itself (a copy with its own id, same name) also starts the next round', () => {
  const c = ctx({
    ledger: { entries: { 'ticktick::6b2f859a8f08c8eacd65d418::2026-12-26': { source: 'ticktick', taskId: '6b2f859a8f08c8eacd65d418', title: 'Weekly Finances Review', completedAt: DONE_AT, via: 'origin-done' } } },
    titleOf: key => (key === WFR ? 'Weekly Finances Review' : undefined),
  });
  assert.equal(rollRounds(lanes(), c, 'now')![WFR].round, DONE_AT);
});

test('non-repeating parents and parents with no finish are left alone', () => {
  const map = lanes();
  map['self:xyz'] = { ...map[WFR] };
  delete map[WFR];
  assert.equal(rollRounds(map, ctx({ isOpen: () => true }), 'now'), null);
  assert.equal(rollRounds(lanes(), ctx({ ledger: { entries: {} } }), 'now'), null);
});
