import test from 'node:test';
import assert from 'node:assert/strict';
import { paidOnFinding, registrationCost } from '../app/components/OutstandingView';
import type { DebtFile, DebtItem } from '../lib/debtFile';

const t = (id: string, amount: number | null, extra: Partial<DebtItem> = {}): DebtItem =>
  ({ id, name: id, group: 'md', amount, timeline: [], owners: [], offers: [], ...extra } as unknown as DebtItem);
const flag = (who: string, flagFee?: number) => ({ ticket: { who, date: '', where: '', speed: '', flagged: 'flagged at MVA', flagFee, mvaList: '2026-11-20' } });

test('registration total = flags (ticket + fees) + renewal + late + upcoming; unknown flags named, not summed', () => {
  const file = { items: [
    t('a', 40, { sub: 'Baltimore City · 1', ...flag('Baltimore City', 25) }),
    t('b', 70, { sub: 'Baltimore County · 2', ...flag('Baltimore County', 15) }),
    t('c', null, { sub: 'MDTA · 3', ...flag('MD Transportation Authority') }),
    t('own:renew', 120, { blocksRegistration: true }),
    t('late', 120, { due: '2026-11-25', blocksRegistration: true, ticket: { who: 'x', date: '', where: '', speed: '', flagged: 'not flagged yet' } }),
    t('soon', 40, { due: '2026-12-20', blocksRegistration: true }),
    t('toll', 6, { due: '2026-12-10' }),
  ] } as unknown as DebtFile;
  const c = registrationCost(file, {}, '2026-12-04');
  assert.equal(c.n, 3);
  assert.equal(c.flagSum, 95 + 115);
  assert.deepEqual(c.missing.map((i) => i.id), ['c']);
  assert.deepEqual([c.fees.length, c.late.length, c.soon.length], [1, 1, 1]);
  assert.equal(c.total, 210 + 120 + 120 + 40);
});

test('paid payments come off a line: ticked in the pop-out or paid in the ledger', () => {
  const f = { key: 'k', at: '', amount: 1290, payments: [
    { id: 'p1', amount: 75, due: '2026-11-30' },
    { id: 'p2', amount: 75, due: '2026-12-30', paid: true },
    { id: 'p3', amount: 75, due: '2027-01-30' },
  ] };
  assert.equal(paidOnFinding(f, { 'money:find:p1:2026-11-30': '2026-11-30' }), 150);
  assert.equal(paidOnFinding(undefined, {}), 0);
});
