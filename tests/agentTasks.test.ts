import assert from 'node:assert/strict';
import { test } from 'node:test';
import { agentPrompt, agentTaskOf, parsePasted, resultOf, sheetResult } from '../lib/agentTasks';
import type { MoneySnapshot } from '../lib/money';

test('only the card and pay later checks get Run agent, not the by-hand First Premier + Atlas one', () => {
  assert.deepEqual(agentTaskOf('self:self-rep-card-verify-2026-12-22'), { kind: 'card-verify', id: 'self-rep-card-verify-2026-12-22', day: '2026-12-22' });
  assert.equal(agentTaskOf('finances:self:self-rep-paylater-verify-2026-12-18')?.kind, 'paylater-verify');
  assert.equal(agentTaskOf('self:self-rep-card-verify-manual-2026-12-22'), null);
  assert.equal(agentTaskOf('self:abc'), null);
});

test('the prompt names the task id, the cards, the sheet tab, and says to only look', () => {
  const p = agentPrompt('card-verify', 'self-rep-card-verify-2026-12-22', '2026-12-22', ['Indigo', 'Milestone']);
  assert.match(p, /Task id: self-rep-card-verify-2026-12-22/);
  assert.match(p, /Indigo, Milestone/);
  assert.match(p, /"Agent results" tab/);
  assert.match(p, /Do not make payments/);
  assert.match(p, /LIFE HUB RESULTS/);
});

const snap = (v: string[][]): MoneySnapshot => ({ source: 'money', refreshedAt: '2026-12-23T00:00:00Z', tabs: { 'Agent results': { v } } });
const HEAD = ['Task', 'Ran', 'Account', 'Balance', 'Limit', 'Next payment', 'Due', 'Status', 'Next step'];

test('sheet results: newest run for this week only, Summary row pulled out', () => {
  const s = snap([
    HEAD,
    ['self-rep-card-verify-2026-12-08', 'Dec 9 1:00 PM', 'Indigo', '$300', '$500', '$40', '12/20', 'paid', ''],
    ['self-rep-card-verify-2026-12-22', 'Dec 23 4:00 PM', 'Indigo', '$310', '$500', '$40', '1/6', 'due', ''],
    ['self-rep-card-verify-2026-12-22', 'Dec 23 5:10 PM', 'Indigo', '$290', '$500', '$40', '1/6', 'due', 'Nothing to do'],
    ['self-rep-card-verify-2026-12-22', 'Dec 23 5:10 PM', 'Milestone', '$120', '$300', '$25', '1/2', 'overdue', 'Pay by 1/2'],
    ['self-rep-card-verify-2026-12-22', 'Dec 23 5:10 PM', 'Summary', '', '', '', '', '', 'Milestone is late.'],
  ]);
  const r = sheetResult(s, 'self-rep-card-verify-2026-12-22')!;
  assert.equal(r.ran, 'Dec 23 5:10 PM');
  assert.deepEqual(r.rows.map(x => `${x.account} ${x.balance}`), ['Indigo $290', 'Milestone $120']);
  assert.equal(r.summary, 'Milestone is late.');
  assert.equal(sheetResult(s, 'self-rep-paylater-verify-2026-12-18'), null);
  assert.equal(sheetResult(null, 'x'), null);
});

test('pasted block: with or without the header line, Task and Ran optional', () => {
  const withHead = parsePasted(['LIFE HUB RESULTS', HEAD.join(' | '), '|---|---|', 'self-rep-x | Dec 23 | Affirm · ALDI | $79 |  | $26.33 | 12/26 | due | Moved to 12/26', 'self-rep-x | Dec 23 | Summary | | | | | | One due Friday.'].join('\n'))!;
  assert.equal(withHead.rows[0].account, 'Affirm · ALDI');
  assert.equal(withHead.rows[0].next, '$26.33');
  assert.equal(withHead.ran, 'Dec 23');
  assert.equal(withHead.summary, 'One due Friday.');
  const short = parsePasted('Account | Next payment | Due\nKlarna · Target | $20 | 1/3')!;
  assert.deepEqual(short.rows, [{ account: 'Klarna · Target', balance: undefined, limit: undefined, next: '$20', due: '1/3', status: undefined, step: undefined }]);
  assert.equal(parsePasted('nothing here'), null);
});

test('the sheet result wins over a pasted one', () => {
  const pasted = { ran: 'a', rows: [{ account: 'x' }], via: 'paste' as const };
  const sheet = { ran: 'b', rows: [{ account: 'y' }], via: 'sheet' as const };
  assert.equal(resultOf(sheet, { pasted })?.ran, 'b');
  assert.equal(resultOf(null, { pasted })?.ran, 'a');
  assert.equal(resultOf(null, {}), null);
});
