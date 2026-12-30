import assert from 'node:assert/strict';
import { test } from 'node:test';
import { placeIn, relayout, tintOf, zoomStep, NIGHT_TINTS, type PanesState } from '../lib/worksheetPanes';

const state = (over: Partial<PanesState> = {}): PanesState => ({ layout: 4, more: ['b', 'c', 'd'], tints: [{}, { night: 'purple' }, {}, {}], active: 0, ...over });

test('a worksheet goes into the chosen square', () => {
  assert.deepEqual(placeIn(['a', '', '', ''], 1, 'x', 2), ['a', 'x', '', '']);
});

test('a worksheet already showing in another square trades places instead of showing twice', () => {
  assert.deepEqual(placeIn(['a', 'b', 'c', 'd'], 0, 'c', 4), ['c', 'b', 'a', 'd']);
});

test('a worksheet in a hidden square moves in and leaves that square empty', () => {
  assert.deepEqual(placeIn(['a', 'b', 'c', 'd'], 0, 'c', 2), ['c', 'b', '', 'd']);
});

test('going down to fewer squares keeps the active square on screen, with its colour', () => {
  const { ids, state: s } = relayout(['a', 'b', 'c', 'd'], state({ active: 3 }), 1);
  assert.deepEqual(ids, ['d', 'b', 'c', 'a']);
  assert.equal(s.active, 0);
  assert.equal(s.layout, 1);
});

test('a missing or unknown colour is the current black', () => {
  assert.equal(tintOf(NIGHT_TINTS, undefined).name, 'Black (current)');
  assert.equal(tintOf(NIGHT_TINTS, 'nope').name, 'Black (current)');
  assert.equal(tintOf(NIGHT_TINTS, 'brown').name, 'Brown');
});

test('zoom steps up and down and stops at the ends', () => {
  assert.equal(zoomStep(1, 1), 1.15);
  assert.equal(zoomStep(1, -1), 0.9);
  assert.equal(zoomStep(0.6, -1), 0.6);
  assert.equal(zoomStep(2, 1), 2);
  assert.equal(zoomStep(undefined, 1), 1.15);
});

test('back to one: an empty square you are on gives way to the one square that still has a worksheet', () => {
  // Squares 1, 2 and 4 cleared, you are on square 1 (clearing moves you there); square 3 has the worksheet.
  const a = relayout(['', '', 'c', ''], state({ active: 0 }), 1);
  assert.deepEqual(a.ids.slice(0, 1), ['c']);
  assert.equal(a.state.active, 0);
  // You are on an empty square 4.
  const b = relayout(['', 'b', '', ''], state({ active: 3 }), 1);
  assert.equal(b.ids[0], 'b');
  // A deleted worksheet doesn't count as content.
  const c = relayout(['gone', '', 'c', ''], state({ active: 0 }), 1, (id) => id !== '' && id !== 'gone');
  assert.equal(c.ids[0], 'c');
  // Every square empty: nothing moves.
  assert.deepEqual(relayout(['', '', '', ''], state({ active: 2 }), 1).ids, ['', '', '', '']);
});

test('four to two keeps a filled square on screen when you are on an empty one', () => {
  const r = relayout(['', '', '', 'd'], state({ active: 1 }), 2);
  assert.equal(r.ids[0], 'd');
  assert.equal(r.state.layout, 2);
});
