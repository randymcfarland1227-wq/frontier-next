import assert from 'node:assert/strict';
import { test } from 'node:test';
import { INBOX_KEY, inboxHeadline, loadInbox, markInboxTasked, needsYou, newUpdates, openInbox, replyToInbox, setInboxStatus } from '../lib/routineInbox';
import { addStepToList, eventTargetLists } from '../lib/combineProjects';

const memory = new Map<string, string>();
Object.assign(globalThis, {
  window: { dispatchEvent: () => true },
  CustomEvent: class { constructor(public type: string) {} },
  localStorage: { getItem: (k: string) => memory.get(k) ?? null, setItem: (k: string, v: string) => { memory.set(k, v); } },
});

test('a finding made into a task leaves the list as handled and remembers where it went', () => {
  memory.clear();
  memory.set(INBOX_KEY, JSON.stringify({ a: { id: 'a', group: 'debts', title: 'Dave Advance', at: 'x' }, b: { id: 'b', group: 'sheet', title: 'Other', at: 'x' } }));
  markInboxTasked('a', 'Finances');
  const a = loadInbox().a;
  assert.equal(a.status, 'done');
  assert.equal(a.task?.where, 'Finances');
  assert.deepEqual(openInbox().map(i => i.id), ['b']);
});

test('a step goes into the picked project list with its details in the note', () => {
  memory.clear();
  memory.set('lifehub-focus-now2', JSON.stringify({ scope: '', items: [{ id: 'fin', title: 'Finance', lists: [{ id: 'conf', name: 'Confirmations', tasks: [] }, { id: 'n', name: 'Notes', kind: 'notes', tasks: [] }] }] }));
  assert.deepEqual(eventTargetLists().map(p => [p.title, p.lists.map(l => l.name)]), [['Finance', ['Confirmations']]]);
  assert.equal(addStepToList('fin', 'conf', ' Call Dave ', 'Advance $100 · Dec 22'), true);
  const card = JSON.parse(memory.get('lifehub-focus-now2')!).items[0];
  const row = card.lists[0].tasks[0];
  assert.equal(row.text, 'Call Dave');
  assert.equal(row.note, 'Advance $100 · Dec 22');
  assert.equal(row.done, false);
  assert.equal(addStepToList('fin', 'missing', 'X'), false);
});

test('updates are shown but never counted as something to confirm', () => {
  memory.clear();
  memory.set(INBOX_KEY, JSON.stringify({
    a: { id: 'a', group: 'payments', title: 'Pay Toyota', at: 'x' },
    u: { id: 'u', group: 'payments', kind: 'update', title: 'Four+ added', notes: ['Reminder starts Jan 15'], at: 'x' },
    v: { id: 'v', group: 'payments', kind: 'update', title: 'Fios fixed', status: 'answered', at: 'x' },
  }));
  assert.deepEqual(needsYou(openInbox()).map(i => i.id), ['a']);
  assert.deepEqual(newUpdates(openInbox()).map(i => i.id), ['u', 'v']);
  assert.equal(inboxHeadline(openInbox()), 'Needs you · 1 to confirm · 2 updates');
  setInboxStatus(['a'], 'done');
  assert.equal(inboxHeadline(openInbox()), 'Updates · 2 new');
  replyToInbox('v', 'Due the 12th');
  assert.deepEqual(newUpdates(openInbox()).map(i => i.id), ['u']);
  assert.equal(openInbox().length, 2);
  markInboxTasked('u', 'Finances');
  assert.deepEqual(openInbox().map(i => i.id), ['v']);
  assert.equal(inboxHeadline(openInbox()), 'Needs you · 1 waiting on the daily check');
});
