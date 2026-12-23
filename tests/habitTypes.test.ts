import assert from 'node:assert/strict';
import { test } from 'node:test';
import { habitTypeOf, habitTypeRank } from '../lib/habitTypes';

test('starting types: current habits by id, new habits by name, else Other', () => {
  assert.equal(habitTypeOf('habit-69cef0cab8fe5102bc89607c', 'Vacuum Room', {}), 'cleaning');
  assert.equal(habitTypeOf('habit-6a939bc28f08defd95911956', 'Daily Marvel Care', {}), 'marvel');
  assert.equal(habitTypeOf('habit-new1', 'Floss teeth', {}), 'grooming');
  assert.equal(habitTypeOf('habit-new2', 'Call Grandma', {}), 'other');
});

test("Randy's pick wins, and a removed pick goes back to the starting type", () => {
  const at = '2026-12-23T00:00:00Z';
  assert.equal(habitTypeOf('habit-69cef0cab8fe5102bc89607c', 'Vacuum Room', { 'habit-type:69cef0cab8fe5102bc89607c': { at, habitType: 'marvel' } }), 'marvel');
  assert.equal(habitTypeOf('habit-69cef0cab8fe5102bc89607c', 'Vacuum Room', { 'habit-type:69cef0cab8fe5102bc89607c': { at, gone: true } }), 'cleaning');
  assert.equal(habitTypeOf('habit-69cef0cab8fe5102bc89607c', 'Vacuum Room', { 'habit-type:69cef0cab8fe5102bc89607c': { at, habitType: 'nonsense' } }), 'cleaning');
});

test('types sort in a fixed order', () => {
  assert.ok(habitTypeRank('cleaning') < habitTypeRank('marvel'));
  assert.ok(habitTypeRank('creative') < habitTypeRank('other'));
});
