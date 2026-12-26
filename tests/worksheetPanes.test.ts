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
  assert.equal(zoomStep(1, 1), 1.25);
  assert.equal(zoomStep(1, -1), 0.9);
  assert.equal(zoomStep(0.6, -1), 0.6);
  assert.equal(zoomStep(2.5, 1), 2.5);
  assert.equal(zoomStep(undefined, 1), 1.25);
});
