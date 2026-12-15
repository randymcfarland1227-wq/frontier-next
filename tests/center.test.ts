import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildCenter, centerSummary, lastDaysDone, purposeReading, CENTER_PLACES, CHAKRA_ORDER, PURPOSE_ID } from '../lib/center';
import type { Goal } from '../lib/goals';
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

test('every area has a place in the chakra that matches what it is', () => {
  for (const id of IDS) assert.ok(CENTER_PLACES[id], id);
  const at = (id: string) => CENTER_PLACES[id].chakra;
  // Root: safety and the body's needs. Solar plexus: will and ambition. Heart: love and care.
  // Throat: voice. Third eye: a clear mind. Crown: purpose.
  assert.deepEqual(['money', 'home', 'body'].map(at), ['root', 'root', 'root']);
  assert.deepEqual(['work', 'venture'].map(at), ['solar', 'solar']);
  assert.deepEqual(['connection', 'marvel'].map(at), ['heart', 'heart']);
  assert.equal(at('creative'), 'throat');
  assert.equal(at('self'), 'eye');
  assert.equal(at(PURPOSE_ID), 'crown');
});

test('each column runs head to spine base, so threads never cross', () => {
  for (const side of ['l', 'r'] as const) {
    const ys = Object.values(CENTER_PLACES)
      .filter(p => p.side === side)
      .map(p => CHAKRA_ORDER.indexOf(p.chakra) * 10 + p.dy * 100);
    assert.deepEqual(ys, [...ys].sort((a, b) => a - b), side);
  }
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
    goals: [],
    overdue,
    suggestions: { creative: [{ title: 'Vocal warm-up', source: 'ticktick', why: 'habit' }] },
  });
  const by = Object.fromEntries(out.map(a => [a.id, a]));
  assert.equal(by.money.fact, '2 bills overdue · $148');
  assert.equal(by.money.warn, true);
  assert.equal(by.creative.fact, 'Next: Vocal warm-up');
  assert.equal(by.creative.status, 'Charge');
  assert.equal(by.home.fact, 'Nothing on its plate');
  assert.equal(centerSummary(out, 'last7'), '8 of your 9 areas are bright over 7 days. Your throat needs you most: Music.');
  // Purpose comes first (crown), Home last (root).
  assert.equal(out[0].id, PURPOSE_ID);
  assert.equal(out[out.length - 1].id, 'home');
});

test('Purpose (crown) reads the goal reviews', () => {
  const g = (id: string, momentum?: string): Goal => ({
    id, title: id, why: '', status: 'active', categoryId: 'x',
    review: momentum ? { momentum, date: '2026-12-01' } : undefined,
  });
  const p = purposeReading([g('Sleep', 'On Track'), g('Credit', 'Slipping'), g('Guitar', 'On Track'), g('Savings', 'Stalled'), g('Reading')]);
  assert.equal(p.fact, '2 of 4 goals on track');
  assert.equal(p.note, 'Slipping: Credit and Savings');
  assert.equal(p.status, 'In-Line');
  assert.equal(purposeReading([g('Sleep')]).fact, '1 goal, none reviewed yet');
  assert.equal(purposeReading([]).fact, 'No goals set on the Why page');
});
