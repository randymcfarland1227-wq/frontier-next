import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SheetQueue, previewEdits, withConfirmedExpect, SHEET_SAVE_FAILED, type SaveResult } from '../lib/sheetQueue';
import type { CellEdit, MoneySnapshot } from '../lib/money';

const snap = (at: string, patch: Partial<Record<string, string[][]>> = {}): MoneySnapshot => ({
  source: 'money',
  refreshedAt: at,
  tabs: {
    'Restock/Purchases': {
      v: patch.tab || [
        [' ', 'Needed Re-Occurring/Restock'],
        [' ', 'Needed?', 'Focus item', 'Amount', 'Purchase Link', 'Item Category'],
        ['No', 'Razors', '$14.49', 'Amazon', 'Self Care'],
        ['Yes', 'Body Soap', ' $2.99 ', 'Dollar Tree', 'Self Care'],
        ['No', 'Floss Picks', '$3.24', '', 'Self Care'],
      ],
      s: [[2, 1]],
      f: [[3, 2]],
    },
  },
});
const tab = (s: MoneySnapshot | null) => s!.tabs['Restock/Purchases'];

/** A sheet that answers when the test says so, remembering what it was asked. */
function fakeSheet() {
  const sent: CellEdit[][] = [];
  const waiting: Array<(r: SaveResult) => void> = [];
  const send = (edits: CellEdit[]) => {
    sent.push(edits);
    return new Promise<SaveResult>(resolve => waiting.push(resolve));
  };
  return { sent, send, answer: (i = 0, patch: Partial<SaveResult> = {}) => waiting[i]({ ok: true, results: [{ ok: true }], ...patch }) };
}

test('a typed cell shows at once, with the $ a column of amounts gets', () => {
  const base = snap('2026-12-10T05:00:00.000Z');
  const next = previewEdits(base, [{ tab: 'Restock/Purchases', r: 2, c: 2, expect: '$14.49', value: '9.5' }]);
  assert.equal(tab(next).v[2][2], '$9.50');
  assert.equal(tab(base).v[2][2], '$14.49', 'the snapshot handed in is never touched');
  assert.equal(tab(next).f?.some(([r, c]) => r === 3 && c === 2), true, 'other formulas stay listed');
  const text = previewEdits(base, [{ tab: 'Restock/Purchases', r: 2, c: 3, expect: 'Amazon', value: 'Target' }]);
  assert.equal(tab(text).v[2][3], 'Target');
  assert.equal(previewEdits(base, [{ tab: 'Restock/Purchases', r: 2, c: 3, expect: 'Amazon', value: 'Amazon' }]), base, 'no change, same snapshot');
});

test('a cross-out is drawn on the cells that have something in them, and taken off again', () => {
  const base = snap('2026-12-10T05:00:00.000Z');
  const on = previewEdits(base, [{ tab: 'Restock/Purchases', r: 3, c1: 1, c2: 4, expect: 'Body Soap', strike: true }]);
  assert.deepEqual(tab(on).s, [[2, 1], [3, 1], [3, 2], [3, 3], [3, 4]]);
  const off = previewEdits(on, [{ tab: 'Restock/Purchases', r: 2, c1: 1, c2: 4, expect: 'Razors', strike: false }]);
  assert.deepEqual(tab(off).s, [[3, 1], [3, 2], [3, 3], [3, 4]]);
});

test('a moved row leaves its old list', () => {
  const base = snap('2026-12-10T05:00:00.000Z');
  const next = previewEdits(base, [{ tab: 'Restock/Purchases', r: 2, c: 1, c1: 1, c2: 4, expect: 'Razors', moveAfter: 4 }]);
  assert.deepEqual(tab(next).v[2], ['No', '', '', '', '']);
  assert.deepEqual(tab(next).s, []);
});

test('expect comes from what the sheet last said the cell shows, spaces included', () => {
  const edits: CellEdit[] = [
    { tab: 'Restock/Purchases', r: 3, c: 2, expect: '$2.99', value: '3.49' },
    { tab: 'Restock/Purchases', r: 3, c1: 1, c2: 4, expect: 'Body Soap', strike: true },
    { tab: 'Restock/Purchases', addRows: true, title: 'Wants', width: 7, rows: [['-', 'Tattoo', '', '', '', '', '']] },
  ];
  const out = withConfirmedExpect(snap('2026-12-10T05:00:00.000Z'), edits);
  assert.equal((out[0] as { expect: string }).expect, ' $2.99 ');
  assert.equal((out[1] as { expect: string }).expect, 'Body Soap');
  assert.equal(out[2], edits[2], 'a row added by title has nothing to expect');
  assert.deepEqual(withConfirmedExpect(null, edits), edits);
});

test('a change shows at once, goes out once with the sheet\'s own expect, and the answer replaces it', async () => {
  const sheet = fakeSheet();
  const q = new SheetQueue(snap('2026-12-10T05:00:00.000Z'), sheet.send);
  let drawn = 0;
  q.subscribe(() => { drawn += 1; });
  const res = await q.save([{ tab: 'Restock/Purchases', r: 4, c: 2, expect: 'old', value: '3.49' }]);
  assert.equal(res.optimistic, true);
  assert.equal(tab(q.snap).v[4][2], '$3.49', 'the new price is on the page before the sheet answers');
  assert.equal(drawn, 1);
  assert.equal(sheet.sent.length, 1);
  assert.equal((sheet.sent[0][0] as { expect: string }).expect, '$3.24', 'sent with what the sheet shows, not the trimmed text');
  assert.equal(q.saving, 1);
  const fresh = snap('2026-12-10T05:00:05.000Z', { tab: tab(q.snap).v });
  sheet.answer(0, { snapshot: fresh });
  await Promise.resolve();
  assert.equal(q.confirmed, fresh);
  assert.equal(q.saving, 0);
  assert.equal(drawn, 1, 'the sheet agreeing with what is on screen is not drawn again');
});

test('changes leave one at a time, oldest first, and the page keeps the ones still waiting', async () => {
  const sheet = fakeSheet();
  const q = new SheetQueue(snap('2026-12-10T05:00:00.000Z'), sheet.send);
  void q.save([{ tab: 'Restock/Purchases', r: 2, c: 3, expect: 'Amazon', value: 'Target' }]);
  void q.save([{ tab: 'Restock/Purchases', r: 3, c: 0, expect: 'Yes', value: 'No' }]);
  assert.equal(sheet.sent.length, 1, 'the second waits for the first');
  assert.equal(tab(q.snap).v[3][0], 'No', 'but both are on the page');
  const base = snap('2026-12-10T05:00:00.000Z');
  sheet.answer(0, { snapshot: snap('2026-12-10T05:00:03.000Z', { tab: tab(base).v.map((row, i) => (i === 2 ? [...row.slice(0, 3), 'Target', ...row.slice(4)] : row)) }) });
  await Promise.resolve();
  assert.equal(sheet.sent.length, 2, 'the second goes out once the first landed');
  assert.equal((sheet.sent[1][0] as { expect: string }).expect, 'Yes', 'with what the sheet shows now');
  assert.equal(tab(q.snap).v[3][0], 'No', 'still on the page on top of the sheet\'s answer');
});

test('an added row locks the rows under it until the sheet says where everything sits', async () => {
  const sheet = fakeSheet();
  const q = new SheetQueue(snap('2026-12-10T05:00:00.000Z'), sheet.send);
  const vals = ['No', 'Shampoo', '$6', 'Amazon', 'Self Care'];
  const added = await q.save([{ tab: 'Restock/Purchases', addRows: true, title: 'Needed Re-Occurring/Restock', width: 5, rows: [vals] }], {
    shift: { tab: 'Restock/Purchases', row: 5 },
    pending: { list: 'restock', vals },
  });
  assert.equal(added.optimistic, true, 'the provisional row stands in for it, so adding answers at once');
  assert.equal(q.pendingRows.length, 1);
  assert.equal(q.isLocked('Restock/Purchases', 5), true);
  assert.equal(q.isLocked('Restock/Purchases', 2), false, 'rows above it can still be edited');
  assert.equal(q.isLocked('Randy', 9), false, 'other tabs are not held');
  const refused = await q.save([{ tab: 'Restock/Purchases', r: 6, c: 1, expect: 'x', value: 'y' }]);
  assert.deepEqual([refused.ok, refused.error, q.saving], [false, 'locked', 1], 'a write that could hit the wrong row never leaves');
  sheet.answer(0, { snapshot: snap('2026-12-10T05:00:04.000Z') });
  await Promise.resolve();
  assert.deepEqual([q.pendingRows.length, q.isLocked('Restock/Purchases', 5)], [0, false]);
});

test('a change the sheet refuses drops off the page and is reported', async () => {
  const fired: unknown[] = [];
  (globalThis as { window?: unknown }).window = { dispatchEvent: (e: { detail: unknown }) => fired.push(e.detail) };
  const g = globalThis as { CustomEvent?: unknown };
  g.CustomEvent = g.CustomEvent || class { type: string; detail: unknown; constructor(type: string, init: { detail: unknown }) { this.type = type; this.detail = init.detail; } };
  const sheet = fakeSheet();
  const q = new SheetQueue(snap('2026-12-10T05:00:00.000Z'), sheet.send);
  await q.save([{ tab: 'Restock/Purchases', r: 2, c: 0, expect: 'No', value: 'Yes' }], { what: 'the item', item: 'Razors' });
  assert.equal(tab(q.snap).v[2][0], 'Yes');
  sheet.answer(0, { ok: false, results: [{ ok: false, error: 'changed', now: 'Ordered' }] });
  await Promise.resolve();
  assert.equal(tab(q.snap).v[2][0], 'No', 'back to what the sheet has');
  assert.deepEqual(fired, [{ what: 'the item', error: 'changed', item: 'Razors' }]);
});

test('a change the page can\'t draw answers only when the sheet does, and holds its tab meanwhile', async () => {
  const sheet = fakeSheet();
  const q = new SheetQueue(snap('2026-12-10T05:00:00.000Z'), sheet.send);
  let answered = false;
  const p = q.save([{ tab: 'Restock/Purchases', insertBalancing: true, r: 2, startCol: 1, expectRow: ['No'], values: ['Yes'] }]).then(r => { answered = true; return r; });
  await Promise.resolve();
  assert.equal(answered, false, 'nothing to show yet, so the caller waits as before');
  assert.equal(q.isLocked('Restock/Purchases', 1), true);
  sheet.answer(0);
  assert.equal((await p).ok, true);
  assert.equal(q.isLocked('Restock/Purchases', 1), false);
});

test('wait: on the page at once, but the caller still gets the sheet\'s real answer', async () => {
  const sheet = fakeSheet();
  const q = new SheetQueue(snap('2026-12-10T05:00:00.000Z'), sheet.send);
  const p = q.save([{ tab: 'Restock/Purchases', r: 2, c: 0, expect: 'No', value: 'Ordered' }], { wait: true });
  assert.equal(tab(q.snap).v[2][0], 'Ordered');
  sheet.answer(0, { ok: false, results: [], error: 'fetch failed' });
  assert.deepEqual(await p, { ok: false, results: [], error: 'fetch failed' });
});

test('an older read of the sheet never replaces a newer one', async () => {
  const sheet = fakeSheet();
  const q = new SheetQueue(snap('2026-12-10T05:00:09.000Z'), sheet.send);
  q.adopt(snap('2026-12-10T05:00:01.000Z'));
  assert.equal(q.confirmed?.refreshedAt, '2026-12-10T05:00:09.000Z');
  q.adopt(snap('2026-12-10T05:00:11.000Z'));
  assert.equal(q.confirmed?.refreshedAt, '2026-12-10T05:00:11.000Z');
  void q.save([{ tab: 'Restock/Purchases', r: 2, c: 0, expect: 'No', value: 'Ordered' }]);
  const landed = snap('2026-12-10T05:00:12.000Z', { tab: tab(q.snap)!.v });
  sheet.answer(0, { snapshot: landed });
  await Promise.resolve();
  assert.equal(q.confirmed?.refreshedAt, '2026-12-10T05:00:12.000Z');
  q.adopt(snap('2026-12-10T05:00:10.000Z'));
  assert.equal(q.confirmed?.refreshedAt, '2026-12-10T05:00:12.000Z');
  assert.equal(tab(q.snap).v[2][0], 'Ordered', 'a slow, older read arriving late does not undo it');
});

test('nothing to save is fine, and an unknown tab is left alone', async () => {
  const sheet = fakeSheet();
  const q = new SheetQueue(snap('2026-12-10T05:00:00.000Z'), sheet.send);
  assert.deepEqual(await q.save([]), { ok: true, results: [] });
  const base = snap('2026-12-10T05:00:00.000Z');
  assert.equal(previewEdits(base, [{ tab: 'Nope', r: 0, c: 0, expect: '', value: 'x' }]), base);
  assert.equal(SHEET_SAVE_FAILED, 'lifehub:sheet-save-failed');
});
