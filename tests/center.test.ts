import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildCenter, centerSummary, groupChakra, habitGroupOf, habitWeeks, CHAKRA_ORDER, type CenterInput, type Panel } from '../lib/center';
import type { CompletionLedger } from '../lib/completions';
import type { BillDue } from '../lib/schedule';

const NOW = new Date(2026, 11, 15, 12, 0);
const day = (d: number, h = 10) => new Date(2026, 11, d, h, 0).toISOString();
const daily = (id: string, title: string) => ({ id: `habit-${id}`, title, repeatRule: 'RRULE:FREQ=DAILY;INTERVAL=1' });
const checkins = (id: string, days: number[]) =>
  Object.fromEntries(days.map((d) => [`ticktick::habit-${id}::${d}`, { source: 'ticktick', taskId: `habit-${id}`, completedAt: day(d), via: 'origin-done' }]));
const bill = (name: string, days: number, amount = 100): BillDue =>
  ({ bill: { id: `money:${name}`, name, amount }, due: `2026-12-${String(15 + days).padStart(2, '0')}`, days, key: name }) as unknown as BillDue;

const base = (over: Partial<CenterInput> = {}): CenterInput => ({
  ledger: { entries: {} } as CompletionLedger,
  habits: [],
  goals: [],
  focus: [],
  projects: [],
  pursuits: [],
  bills: [],
  cards: [],
  debts: null,
  savings: [],
  incoming: [],
  job: null,
  now: NOW,
  ...over,
});
const panel = (ps: Panel[], id: string) => ps.find((p) => p.id === id)!;
const titles = (p: Panel, label: string) => p.groups.find((g) => g.label === label)?.tiles.map((t) => t.title) || [];

test('one panel per chakra, all seven, sacral included', () => {
  assert.deepEqual(buildCenter(base()).map((x) => x.id), CHAKRA_ORDER);
});

test('the crown shows every goal, and each goal also shows with its part of life', () => {
  const goals = [
    { title: 'Finish an EP', group: 'Music', pct: 40 },
    { title: 'Read 12 books', group: 'Personal', pct: 30 },
    { title: 'Build a rent fund', group: 'Finance', pct: 20 },
  ];
  const ps = buildCenter(base({ goals }));
  assert.deepEqual(titles(panel(ps, 'crown'), 'Every goal').sort(), ['Build a rent fund', 'Finish an EP', 'Read 12 books']);
  assert.deepEqual(titles(panel(ps, 'throat'), 'Music goals & projects'), ['Finish an EP']);
  assert.deepEqual(titles(panel(ps, 'root'), 'Money goals'), ['Build a rent fund']);
  assert.equal(panel(ps, 'crown').stats[0].sub, '30% average');
});

test('goal types and habits land where they belong', () => {
  assert.equal(groupChakra('Music'), 'throat');
  assert.equal(groupChakra('Marvel'), 'heart');
  assert.equal(groupChakra('Fitness'), 'sacral');
  assert.equal(groupChakra('Finance'), 'root');
  assert.equal(groupChakra('Career'), 'eye');
  assert.equal(groupChakra('Personal'), 'crown');
  assert.equal(habitGroupOf('Walk Marvel — Priority'), 'marvel');
  assert.equal(habitGroupOf('Guitar practice'), 'practice');
  assert.equal(habitGroupOf('Wash face'), 'care');
});

test('short-term focus: past-date cards are flagged and counted', () => {
  const ps = buildCenter(base({ focus: [{ title: 'Resume', pct: 70, date: '2026-12-13', now: true }, { title: 'Trip', pct: 50, date: '2026-12-20', now: true }] }));
  const solar = panel(ps, 'solar');
  const late = solar.groups[0].tiles.find((t) => t.title === 'Resume')!;
  assert.equal(late.warn, true);
  assert.match(late.note!, /Was set for Dec 13/);
  assert.equal(solar.groups[0].tiles.find((t) => t.title === 'Trip')!.note, '5 days left');
  assert.ok(solar.stats.some((s) => s.label === 'Past its date' && s.value === '1'));
});

test('root: overdue bills by name and total, card utilization, debts and savings', () => {
  const ps = buildCenter(base({
    bills: [bill('Phone', -3, 60), bill('Electric', -1, 85), bill('Streaming', 2, 15)],
    cards: [{ name: 'Card A', owed: 400, limit: 500 }, { name: 'Card B', owed: 100, limit: 500 }],
    debts: { behind: 300, liability: 700, items: [{ name: 'Old account', owed: 300 }] },
    savings: [{ name: 'Rent fund', amount: 300, target: 1200 }],
  }));
  const root = panel(ps, 'root');
  const stat = (l: string) => root.stats.find((s) => s.label === l)!;
  assert.equal(stat('Overdue').value, '$145');
  assert.equal(stat('Overdue').sub, '2 bills');
  assert.equal(stat('Card utilization').value, '50%');
  assert.equal(stat('Debts & liabilities').value, '$1,000');
  assert.deepEqual(titles(root, 'Bills'), ['Phone', 'Electric', 'Streaming']);
  assert.equal(root.groups.find((g) => g.label === 'Savings')!.tiles[0].pct, 25);
  assert.ok(root.state !== null && root.state <= 1);
});

test('self-care reads as groups, music practice by name', () => {
  const habits = [daily('a', 'Wash face'), daily('b', 'Shower'), daily('c', 'Guitar practice')];
  const ledger = { entries: { ...checkins('a', [9, 10, 11, 12, 13, 14]), ...checkins('b', [9, 10, 11, 12, 13, 14]), ...checkins('c', [14]) } } as unknown as CompletionLedger;
  const ps = buildCenter(base({ habits, ledger }));
  assert.deepEqual(titles(panel(ps, 'sacral'), 'Self-care this week'), ['Grooming']);
  assert.deepEqual(titles(panel(ps, 'throat'), 'Practice this week'), ['Guitar practice']);
  assert.equal(habitWeeks(habits, ledger, NOW).find((w) => w.title === 'Shower')!.done, 6);
});

test('summary names what needs you, or says all is well', () => {
  assert.match(centerSummary(buildCenter(base({ bills: [bill('Phone', -3), bill('Gas', -2)] }))), /Money & stability needs you most/);
  assert.equal(centerSummary(buildCenter(base())), 'Every part of your life is steady or open right now.');
});
