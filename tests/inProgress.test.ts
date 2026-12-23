import assert from 'node:assert/strict';
import { test } from 'node:test';
const memory = new Map<string, string>();
Object.assign(globalThis, {
  window: { dispatchEvent: () => true, addEventListener: () => {}, removeEventListener: () => {} },
  CustomEvent: class { constructor(public type: string) {} },
  localStorage: { getItem: (k: string) => memory.get(k) ?? null, setItem: (k: string, v: string) => { memory.set(k, v); } },
});
import { focusTaskProgressKey, isInProgress, progressId, setInProgress } from '../lib/inProgress';
import { criticalKeys, type LevelMap } from '../lib/featuredLevels';
import { STORAGE_KEYS } from '../lib/storage';
const levels = (): LevelMap => JSON.parse(memory.get(STORAGE_KEYS.featuredLevels) || '{}');

test('a project step reads the same on its card and in Doing Now, even after moving lists', () => {
  assert.equal(progressId('self:ftask:abc:card1:listA:t9'), focusTaskProgressKey('card1', 't9'));
  assert.equal(progressId('self:ftask:abc:card1:listB:t9'), focusTaskProgressKey('card1', 't9'));
  assert.equal(progressId('self:fcard:abc:card1'), 'focus:card:card1');
  assert.equal(progressId('self:flist:abc:card1:listA'), 'focus:list:card1:listA');
  assert.equal(progressId('self:abc123'), 'self:abc123');
});

test('marking and clearing in progress', () => {
  setInProgress('self:ftask:abc:card1:listA:t9', true);
  assert.equal(isInProgress(levels(), focusTaskProgressKey('card1', 't9')), true);
  assert.equal(isInProgress(levels(), 'self:other'), false);
  setInProgress('self:ftask:abc:card1:listA:t9', false);
  assert.equal(isInProgress(levels(), focusTaskProgressKey('card1', 't9')), false);
});

test('in progress marks never show up as Critical', () => {
  setInProgress('self:abc123', true);
  assert.deepEqual(criticalKeys(levels()), []);
});
