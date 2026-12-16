import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildCenter, centerSummary, chakraState, habitGroupOf, habitWeeks, CHAKRA_ORDER, type CenterInput } from '../lib/center';
import type { Goal } from '../lib/goals';
import type { CompletionLedger } from '../lib/completions';
import type { BillDue } from '../lib/schedule';

const NOW = new Date(2026, 11, 15, 12, 0);
const day = (d: number, h = 10) => new Date(2026, 11, d, h, 0).toISOString();
const daily = (id: string, title: string) => ({ id: `habit-${id}`, title, repeatRule: 'RRULE:FREQ=DAILY;INTERVAL=1' });
const checkins = (id: string, days: number[]) =>
  Object.fromEntries(days.map((d) => [`ticktick::habit-${id}::${d}`, { source: 'ticktick', taskId: `habit-${id}`, completedAt: day(d), via: 'origin-done' }]));
const goal = (title: string, categoryId: string, momentum?: string, date = '2026-12-08'): Goal =>
  ({ id: title, title, why: '', status: 'active', categoryId, review: momentum ? { momentum, date } : undefined }) as Goal;
const bill = (name: string, days: number, amount = 100): BillDue =>
  ({ bill: { id: `money:${name}`, name, amount }, due: `2026-12-${String(15 + days).padStart(2, '0')}`, days, key: name }) as unknown as BillDue;

const base = (over: Partial<CenterInput> = {}): CenterInput => ({
  ledger: { entries: {} } as CompletionLedger,
  habits: [],
  goals: [],
  overdue: [],
  bills: [],
  focus: [],
  pursuits: [],
  reflections: { total: 0, due: [] },
  now: NOW,
  ...over,
});

test('one reading per chakra, all seven, sacral included', () => {
  const r = buildCenter(base());
  assert.deepEqual(r.map((x) => x.id), CHAKRA_ORDER);
  // Columns alternate so the threads never cross.
  assert.deepEqual(r.map((x) => x.side), ['l', 'r', 'l', 'r', 'l', 'r', 'l']);
});

test('habits land in the chakra that matches what they are for', () => {
  assert.equal(habitGroupOf('Walk Marvel — Priority'), 'marvel');
  assert.equal(habitGroupOf('Vacuum Brush Marvel'), 'marvel');
  assert.equal(habitGroupOf('Vocal Training / Warm-Ups'), 'practice');
  assert.equal(habitGroupOf('Healthy Minds Session — Purpose'), 'mind');
  assert.equal(habitGroupOf('Read (Even 3 Pages)'), 'mind');
  assert.equal(habitGroupOf('Clean Room Reset'), 'home');
  assert.equal(habitGroupOf('Teeth Brushing — Night Routine'), 'care');
  assert.equal(habitGroupOf('Drink 5 Bottles of Water'), 'fuel');
  assert.equal(habitGroupOf('Recovery: TENS/Massage Gun/Dry Brush/Chair/Stretch-Yoga/Relax'), 'fuel');
  assert.equal(habitGroupOf('Full Gym Session — Complete Flow'), 'move');
  assert.equal(habitGroupOf('Put out Gym Clothes'), 'move');
});

test('habit week: today counts only once done', () => {
  const ledger = { entries: { ...checkins('a', [9, 10, 15]) } } as unknown as CompletionLedger;
  const [w] = habitWeeks([daily('a', 'Vacuum Room')], ledger, NOW);
  // Due Dec 9–14 (6 days) + today done = 7; done 3.
  assert.deepEqual({ due: w.due, done: w.done }, { due: 7, done: 3 });
  const [w2] = habitWeeks([daily('a', 'Vacuum Room')], { entries: checkins('a', [9]) } as unknown as CompletionLedger, NOW);
  assert.deepEqual({ due: w2.due, done: w2.done }, { due: 6, done: 1 });
});

test('overdue bills block the root, each bill by name', () => {
  const r = buildCenter(
    base({
      overdue: [bill('Phone', -9, 80), bill('Card', -3, 40)],
      habits: [daily('h', 'Vacuum Room')],
      ledger: { entries: checkins('h', [9, 10, 11, 12, 13, 14]) } as unknown as CompletionLedger,
    }),
  );
  const root = r.find((x) => x.id === 'root')!;
  const bills = root.parts[0];
  assert.equal(bills.text, '2 overdue · $120');
  assert.equal(bills.level, 0);
  assert.deepEqual(bills.items!.map((i) => [i.title, i.note]), [['Phone', '$80 · was due Dec 6'], ['Card', '$40 · was due Dec 12']]);
  assert.equal(root.parts[1].text, 'Keeping up'); // home upkeep, as a group, no counts
  assert.equal(root.state, 1); // 0 and 3 average to 1.5, and a blocked part holds it at Low anyway
  assert.match(root.todo, /Phone/);
  assert.equal(centerSummary(r), 'Root needs you most. Bills: 2 overdue · $120.');
});

test('no overdue bills, one due in 2 days: steady, and named', () => {
  const r = buildCenter(base({ bills: [bill('Rent', 2, 1200)] }));
  const s = r.find((x) => x.id === 'root')!.parts[0];
  assert.equal(s.level, 2);
  assert.equal(s.text, 'Nothing overdue');
  assert.equal(s.items![0].title, 'Rent');
});

test('goals read per chakra by name; crown names the ones that need you', () => {
  const goals = [goal('Guitar', 'spiritual', 'Slipping'), goal('Vocal', 'spiritual', 'On Track'), goal('Credit', 'financial', 'On Track'), goal('Journaling', 'mental')];
  const r = buildCenter(base({ goals }));
  const throat = r.find((x) => x.id === 'throat')!;
  const g = throat.parts.find((s) => s.label === 'Goals')!;
  assert.equal(g.text, '1 needs attention');
  assert.equal(g.level, 2);
  assert.deepEqual(g.items!.map((i) => [i.title, i.note]), [['Guitar', 'Slipping'], ['Vocal', 'On track']]);
  assert.match(throat.todo, /Guitar/);
  const eye = r.find((x) => x.id === 'eye')!.parts.find((s) => s.label === 'Goals')!;
  assert.equal(eye.level, null);
  const crown = r.find((x) => x.id === 'crown')!;
  assert.equal(crown.parts[0].label, 'Long-term goals');
  assert.deepEqual(crown.parts[0].items!.map((i) => i.title), ['Guitar', 'Journaling']);
  assert.equal(crown.parts[0].more, '2 more on track');
  assert.equal(crown.parts[1].level, 3); // reviewed Dec 8, a week ago
});

test('a chakra reads Open only when nearly every part is open', () => {
  const sig = (...l: Array<0 | 1 | 2 | 3>) => l.map((level) => ({ level }));
  assert.equal(chakraState(sig(3, 2)), 2);
  assert.equal(chakraState(sig(3, 3, 3, 2)), 3);
  assert.equal(chakraState(sig(2, 2, 1)), 1);
  assert.equal(chakraState(sig(3, 3, 0)), 1);
});

test('nothing to read stays unread, not counted as bad', () => {
  assert.equal(chakraState([{ level: null }]), null);
  const r = buildCenter(base());
  assert.equal(r.find((x) => x.id === 'heart')!.state, null);
});

test('short-term focus and active pursuits, by name', () => {
  const focus = [
    { title: 'Ship the site', date: '2026-12-10', at: day(14), now: true },
    { title: 'Taxes', at: day(1), now: true },
    { title: 'Trip', date: '2026-12-27', now: false },
  ];
  const pursuits = [{ title: 'Resale shop', status: 'Building', touched: day(14) }, { title: 'Sewing site', touched: day(1) }];
  const r = buildCenter(base({ focus, pursuits }));
  const solar = r.find((x) => x.id === 'solar')!;
  const f = solar.parts[0];
  assert.equal(f.label, 'Short-term focus');
  assert.equal(f.text, '1 past its date');
  assert.deepEqual(f.items!.map((i) => i.title), ['Ship the site', 'Taxes', 'Trip']);
  assert.equal(f.items![1].note, 'untouched 14 days');
  const p = solar.parts[1];
  assert.equal(p.label, 'Active pursuits');
  assert.equal(p.text, '1 sitting still');
  assert.deepEqual(p.items!.map((i) => [i.title, i.note]), [['Sewing site', 'untouched 14 days'], ['Resale shop', 'Building']]);
  assert.match(solar.todo, /Ship the site/);
});

test('reflections due feed the third eye, by name', () => {
  const r = buildCenter(base({ reflections: { total: 4, due: ['Weekly check-in'] } }));
  const s = r.find((x) => x.id === 'eye')!.parts.find((x) => x.label === 'Reflections')!;
  assert.deepEqual([s.text, s.level, s.items![0].title], ['1 due', 2, 'Weekly check-in']);
});
