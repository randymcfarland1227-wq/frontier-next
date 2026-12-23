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
  month: null,
  now: NOW,
  ...over,
});
const panel = (ps: Panel[], id: string) => ps.find((p) => p.id === id)!;
const titles = (p: Panel) => p.tiles.map((t) => t.title);

test('one panel per chakra, all seven, sacral included', () => {
  assert.deepEqual(buildCenter(base()).map((x) => x.id), CHAKRA_ORDER);
});

test('each goal shows once, in the panel for its part of life', () => {
  const goals = [
    { title: 'Finish an EP', group: 'Music', pct: 40 },
    { title: 'Read 12 books', group: 'Personal', pct: 30 },
    { title: 'Build a rent fund', group: 'Finance', pct: 20 },
    { title: 'Land a role', group: 'Career', pct: 50 },
  ];
  const ps = buildCenter(base({ goals }));
  assert.deepEqual(titles(panel(ps, 'crown')), ['Read 12 books']);
  assert.deepEqual(titles(panel(ps, 'throat')), ['Finish an EP']);
  assert.deepEqual(titles(panel(ps, 'root')), ['Build a rent fund']);
  assert.deepEqual(titles(panel(ps, 'eye')), ['Land a role']);
  const seen = ps.flatMap((p) => titles(p));
  assert.equal(seen.length, new Set(seen).size);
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
  const late = solar.tiles.find((t) => t.title === 'Resume')!;
  assert.equal(late.warn, true);
  assert.match(late.note!, /Was set for Dec 13/);
  assert.equal(solar.tiles.find((t) => t.title === 'Trip')!.note, '5 days left');
  assert.ok(solar.stats.some((s) => s.label === 'past its date' && s.value === '1'));
});

test('root: the month as gauges, overdue bills by name and total', () => {
  const ps = buildCenter(base({
    bills: [bill('Phone', -3, 60), bill('Electric', -1, 85), bill('Streaming', 2, 15)],
    cards: [{ name: 'Card A', owed: 400, limit: 500 }, { name: 'Card B', owed: 100, limit: 500 }],
    debts: { behind: 300, liability: 700, items: [{ name: 'Old account', owed: 300 }] },
    savings: [{ name: 'Rent fund', amount: 300, target: 1200 }],
    month: { bills: { paid: 6, total: 8 }, subs: { paid: 3, total: 4 } },
  }));
  const root = panel(ps, 'root');
  const g = (l: string) => root.gauges!.find((x) => x.label === l)!;
  assert.equal(g('Bills paid this month').pct, 75);
  assert.equal(g('Subscriptions paid').value, '3 of 4');
  assert.equal(g('Card utilization').pct, 50);
  assert.equal(g('Debts & liabilities').value, '$1,000');
  assert.equal(g('Rent fund').pct, 25);
  assert.equal(root.stats[0].value, '2 · $145');
  assert.deepEqual(titles(root), ['Phone', 'Electric']);
  assert.ok(root.state !== null && root.state <= 1);
});

test('root keeps a short list: three overdue bills, the rest counted', () => {
  const ps = buildCenter(base({ bills: [1, 2, 3, 4, 5].map((n) => bill(`Bill ${n}`, -n)) }));
  const root = panel(ps, 'root');
  assert.equal(root.tiles.length, 3);
  assert.equal(root.more, '+2 more');
});

test('self-care reads as groups, music practice by name', () => {
  const habits = [daily('a', 'Wash face'), daily('b', 'Shower'), daily('c', 'Guitar practice')];
  const ledger = { entries: { ...checkins('a', [9, 10, 11, 12, 13, 14]), ...checkins('b', [9, 10, 11, 12, 13, 14]), ...checkins('c', [14]) } } as unknown as CompletionLedger;
  const ps = buildCenter(base({ habits, ledger }));
  assert.deepEqual(titles(panel(ps, 'sacral')), ['Grooming']);
  assert.deepEqual(titles(panel(ps, 'throat')), ['Guitar practice']);
  assert.equal(habitWeeks(habits, ledger, NOW).find((w) => w.title === 'Shower')!.done, 6);
});

test('summary names what needs you, or says all is well', () => {
  assert.match(centerSummary(buildCenter(base({ bills: [bill('Phone', -3), bill('Gas', -2)] }))), /Money & stability needs you most/);
  assert.equal(centerSummary(buildCenter(base())), 'Every part of your life is steady or open right now.');
});
