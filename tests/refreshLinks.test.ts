import { test } from 'node:test';
import assert from 'node:assert/strict';
import { coreName, filledColumns, linkPayments, type RefreshTarget } from '../lib/refreshLog';

const t = (label: string, due: string, amount?: number, provider?: string): RefreshTarget => ({ label, due, amount, provider, open: () => {} });
const links = (pieces: ReturnType<typeof linkPayments>) => pieces.filter(p => typeof p !== 'string') as Array<{ text: string; target: RefreshTarget }>;

test('coreName drops amounts, plan words and providers', () => {
  assert.equal(coreName('ALDI ($79 plan)'), 'aldi');
  assert.equal(coreName('Planet Fitness · Klarna 2 of 4'), 'planet fitness');
  assert.equal(coreName('Instacart $57'), 'instacart');
});

test('names in text link to the payment, told apart by amount and moved date', () => {
  const targets = [
    t('ALDI ($79 plan)', '2026-12-26', 19.75),
    t('ALDI ($79 plan)', '2027-01-09', 19.75),
    t('ALDI ($51 plan)', '2027-01-04', 12.75),
    t('Instacart', '2026-12-28', 14.25),
    t('Planet Fitness', '2026-12-30', 11.5),
    t('Groupon', '2026-12-20', 21),
  ];
  const got = links(linkPayments('ALDI $79 → 12/26, Instacart → 12/28, Planet Fitness → 12/30, ALDI $51 → 1/4; Groupon', targets, { today: '2026-12-17' }));
  assert.deepEqual(got.map(x => x.text), ['ALDI $79', 'Instacart', 'Planet Fitness', 'ALDI $51', 'Groupon']);
  assert.equal(got[0].target.due, '2026-12-26');
  assert.equal(got[3].target.due, '2027-01-04');
  assert.equal(got[2].target.due, '2026-12-30');
});

test('no link inside another word, and plain text stays whole', () => {
  const pieces = linkPayments('Galdino paid', [t('ALDI', '2026-12-26')]);
  assert.deepEqual(pieces, ['Galdino paid']);
});

test('empty columns are found', () => {
  const cols = filledColumns([{ name: 'A', next: 'x', bal: '—' }, { name: 'B', due: '$10 by 1/2' }]);
  assert.equal(cols.bal, false);
  assert.equal(cols.due, true);
  assert.equal(cols.status, false);
});
