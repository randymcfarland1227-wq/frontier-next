import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildCenter, centerSummary, lastDaysDone, CENTER_PLACES } from '../lib/center';
import type { EnergyReport, AreaEnergy } from '../lib/energy';
import type { FocusAreaConfig } from '../lib/focusAreas';
import type { CompletionLedger } from '../lib/completions';
import type { BillDue } from '../lib/schedule';

const IDS = ['self', 'money', 'body', 'work', 'venture', 'marvel', 'home', 'creative', 'connection'];
const config = { version: 1, areas: IDS.map(id => ({ id, name: id, weight: 0.1, sourceMap: [] })) } as unknown as FocusAreaConfig;
const area = (id: string, over: Partial<AreaEnergy> = {}): AreaEnergy => ({
  id, name: id, done: 4, goal: 4, available: 4, ratio: 1, progress: 'inline', share: 0.1, fairShare: 0.1, fairCount: 4,
  focus: 'balanced', toInLine: 0, toBalanced: 0, overBy: 0, idle: false, ...over,
});
const report = (areas: AreaEnergy[]): EnergyReport => ({ window: 'last7', days: 7, totalDone: 20, areas, estimated: false });
const NOW = new Date(2026, 11, 15, 12, 0);
const at = (d: number) => new Date(2026, 11, d, 10, 0).toISOString();
const ledger: CompletionLedger = {
  entries: {
    a: { source: 'self', taskId: '1', completedAt: at(15), via: 'hub', focusAreaId: 'self' },
    b: { source: 'self', taskId: '2', completedAt: at(13), via: 'hub', focusAreaId: 'self' },
    c: { source: 'self', taskId: '3', completedAt: at(1), via: 'hub', focusAreaId: 'self' },
    d: { source: 'ticktick', taskId: '4', completedAt: at(14), via: 'origin-snapshot', focusAreaId: 'body' },
  },
} as unknown as CompletionLedger;

test('every area has a place in a chakra', () => {
  for (const id of IDS) assert.ok(CENTER_PLACES[id], id);
});

test('last 7 days marks only real completions inside the window', () => {
  const days = lastDaysDone(ledger, config, NOW);
  assert.deepEqual(days.self, [false, false, false, false, true, false, true]);
  // A "disappeared" snapshot entry is not a real completion.
  assert.deepEqual(days.body, [false, false, false, false, false, false, false]);
});

test('Money shows overdue bills with their total; Charge areas show what would lift them', () => {
  const overdue = [
    { bill: { id: 'x', name: 'Phone', amount: 60 }, due: '2026-12-01', days: -14, key: 'x' },
    { bill: { id: 'y', name: 'Card', amount: 88 }, due: '2026-12-05', days: -10, key: 'y' },
  ] as BillDue[];
  const out = buildCenter({
    report: report(IDS.map(id => (id === 'creative' ? area(id, { progress: 'charge', ratio: 0.3, toInLine: 2 }) : id === 'home' ? area(id, { idle: true, done: 0, goal: 0, ratio: 0 }) : area(id)))),
    ledger, config, now: NOW,
    goals: [{ id: 'g', title: 'Analyst role', why: '', status: 'active', categoryId: 'x', focusAreaId: 'work', horizon: 'now' }],
    overdue,
    suggestions: { creative: [{ title: 'Vocal warm-up', source: 'ticktick', why: 'habit' }] },
  });
  const by = Object.fromEntries(out.map(a => [a.id, a]));
  assert.equal(by.money.fact, '2 bills overdue · $148');
  assert.equal(by.money.warn, true);
  assert.equal(by.creative.fact, 'Next: Vocal warm-up');
  assert.equal(by.creative.status, 'Charge');
  assert.equal(by.work.goal, 'Analyst role');
  assert.equal(by.self.goal, null);
  assert.equal(by.home.fact, 'Nothing on its plate');
  assert.equal(centerSummary(out, 'last7'), '8 of your 9 areas are bright over 7 days. Music needs you most.');
});
