import assert from 'node:assert/strict';
import { test } from 'node:test';
import { withoutActionListRows, type BucketRow } from '../lib/dailyBrief';

const task = (id: string): BucketRow => ({ id, title: id, tag: 'task', pins: [`self:${id}`], ids: [id] });

test('all brief item types leave the bucket on the Action List and return when removed', () => {
  const rows = (['task', 'reply', 'appt', 'focus', 'mail', 'ship', '$'] as const).map(tag => ({ ...task(tag), tag }));
  const pinned = new Set(rows.map(row => row.pins[0]));
  assert.deepEqual(withoutActionListRows(rows, key => pinned.has(key)), []);
  pinned.delete('self:reply');
  assert.deepEqual(withoutActionListRows(rows, key => pinned.has(key)).map(row => row.id), ['reply']);
  assert.equal(rows.length, 7, 'filtering does not change source records');
  assert.equal(withoutActionListRows([{ ...task('no-pin'), pins: [] }], () => true).length, 1);
});

test('partially pinned bill groups show remaining members, names and total only', () => {
  const a = { ...task('toyota'), tag: '$' as const, amount: 330 };
  const b = { ...task('capital'), tag: '$' as const, amount: 25 };
  const c = { ...task('destiny'), tag: '$' as const, amount: 51 };
  const group: BucketRow = { id: 'g:late', title: '3 overdue', tag: '$', children: [a,b,c], pins: [a,b,c].flatMap(row => row.pins), ids: [a,b,c].map(row => row.id) };
  const [remaining] = withoutActionListRows([group], key => key === a.pins[0]);
  assert.equal(remaining.title, '2 overdue');
  assert.equal(remaining.amount, 76);
  assert.deepEqual(remaining.pins, [b.pins[0],c.pins[0]]);
  assert.ok(!remaining.note!.includes('toyota'));
  assert.equal(group.children!.length, 3);
  assert.deepEqual(withoutActionListRows([group], () => true), []);
  assert.equal(withoutActionListRows([group], () => false)[0], group);
});

test('TickTick tasks due today fold into one list row; a sent member leaves it', async () => {
  const { briefBuckets } = await import('../lib/dailyBrief');
  const t = (id: string, note: string) => ({ id: `task:ticktick:${id}`, title: id, note, go: 'ticktick' as const, pin: `ticktick:${id}` });
  const sections = [{ id: 'tasks' as const, label: '', rows: [t('a', 'TickTick · today'), t('b', 'TickTick · 2d overdue'), { id: 'task:self:c', title: 'c', note: 'Self · today', go: 'self' as const, pin: 'self:c' }] }];
  const [today] = briefBuckets(sections as never, [], [], [], []);
  const tick = today.rows.find(r => r.id === 'g:tick')!;
  assert.equal(tick.title, 'TickTick · 2 today');
  assert.equal(tick.tone, 'late');
  assert.deepEqual(tick.pins, ['ticktick:a', 'ticktick:b']);
  assert.ok(today.rows.some(r => r.id === 'task:self:c'), 'other sites stay single');
  const [left] = withoutActionListRows([tick], k => k === 'ticktick:a');
  assert.equal(left.title, 'TickTick · 1 today');
  assert.equal(left.pinTitle, 'TickTick today');
});

test('clearing one TickTick task from today keeps the list with the rest (Dec 17)', async () => {
  const { briefBuckets } = await import('../lib/dailyBrief');
  const t = (id: string) => ({ id: `task:ticktick:${id}`, title: id, note: 'TickTick · today', go: 'ticktick' as const, pin: `ticktick:${id}` });
  const rows = [t('music'), t('google')];
  // useBrief drops cleared ids before the buckets are built, the same as for every other brief row.
  const cleared = new Set(['task:ticktick:google']);
  const [today] = briefBuckets([{ id: 'tasks', label: '', rows: rows.filter(r => !cleared.has(r.id)) }] as never, [], [], [], []);
  const tick = today.rows.find(r => r.id === 'g:tick')!;
  assert.equal(tick.title, 'TickTick · 1 today');
  assert.deepEqual(tick.children!.map(c => c.id), ['task:ticktick:music']);
  assert.equal(tick.note, 'music');
  cleared.add('task:ticktick:music');
  const [none] = briefBuckets([{ id: 'tasks', label: '', rows: rows.filter(r => !cleared.has(r.id)) }] as never, [], [], [], []);
  assert.equal(none.rows.some(r => r.id === 'g:tick'), false);
});
