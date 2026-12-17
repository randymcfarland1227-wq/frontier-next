import assert from 'node:assert/strict';
import { test } from 'node:test';
const memory = new Map<string, string>();
Object.assign(globalThis, {
  window: { dispatchEvent: () => true },
  CustomEvent: class { constructor(public type: string) {} },
  localStorage: { getItem: (key: string) => memory.get(key) ?? null, setItem: (key: string, value: string) => { memory.set(key, value); } },
});
const { BEING_KEY } = await import('../lib/being');
const { blankReflection, feelingPattern, removeReflection, saveReflection } = await import('../lib/reflections');
const store = () => JSON.parse(memory.get(BEING_KEY) || '{}');

test('a reflection saves into the Being map beside the weekly logs and leaves them alone', () => {
  memory.set(BEING_KEY, JSON.stringify({ 'item:a': { kind: 'item', id: 'a', title: 'Next Step Awareness', at: '2026-12-01T00:00:00Z' } }));
  const r = { ...blankReflection(), text: '@Rent has been making me feel heavy', feelings: ['Anxious', 'Tired'], refs: [{ kind: 'bill' as const, id: 'rent', label: 'Rent' }] };
  saveReflection(r);
  const s = store();
  assert.equal(s['item:a'].title, 'Next Step Awareness');
  assert.deepEqual(s[`ref:${r.id}`].feelings, ['Anxious', 'Tired']);
  assert.equal(s[`ref:${r.id}`].refs.length, 1);
});

test('an @ link whose words were deleted from the text is dropped, and doubles are kept once', () => {
  const r = { ...blankReflection(), text: 'Just tired today', refs: [{ kind: 'bill' as const, id: 'rent', label: 'Rent' }] };
  saveReflection(r);
  assert.equal(store()[`ref:${r.id}`].refs.length, 0);
  const twice = { ...blankReflection(), text: '@Gym and @Gym again', refs: [{ kind: 'focus' as const, id: 'g', label: 'Gym' }, { kind: 'focus' as const, id: 'g', label: 'Gym' }] };
  saveReflection(twice);
  assert.equal(store()[`ref:${twice.id}`].refs.length, 1);
});

test('deleting marks the reflection gone so the delete reaches other devices', () => {
  const r = { ...blankReflection(), text: 'gone soon' };
  saveReflection(r);
  removeReflection(r);
  assert.equal(store()[`ref:${r.id}`].gone, true);
});

test('feelings add up by name and by kind over the last 30 days only', () => {
  const today = blankReflection().date;
  const old = { ...blankReflection(), date: '2020-01-01', feelings: ['Angry'] };
  const a = { ...blankReflection(), date: today, feelings: ['Anxious', 'Hopeful'] };
  const b = { ...blankReflection(), date: today, feelings: ['Anxious', 'My own'] };
  const p = feelingPattern([a, b, old], [{ name: 'My own', tone: 'tender' }], 30);
  assert.equal(p.total, 2);
  assert.deepEqual(p.top[0], ['Anxious', 2]);
  assert.equal(p.tones.stormy, 2);
  assert.equal(p.tones.bright, 1);
  assert.equal(p.tones.tender, 1);
  assert.equal(p.days.length, 30);
  assert.equal(p.days[29].tones.length, 4);
});

test('older plain reflections become paragraphs with @ chips, and a title alone counts as content', async () => {
  const { textToHtml, hasContent } = await import('../lib/reflections');
  const html = textToHtml('@Rent <again>\nsecond line', [{ kind: 'bill', id: 'rent', label: 'Rent' }]);
  assert.match(html, /^<p><span class="mr-ref is-bill" contenteditable="false" data-ref-kind="bill" data-ref-id="rent">@Rent<\/span> &lt;again&gt;<\/p>/);
  assert.match(html, /<p>second line<\/p>$/);
  assert.equal(hasContent({ ...blankReflection(), title: 'Just a title' }), true);
});
