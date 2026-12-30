import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readPaste, readVision } from '../lib/vision';
import { ASKS, LENSES, nextAsk, readSparks, type Spark } from '../lib/visionDream';

const spark = (id: string, p: Partial<Spark> = {}): Spark => ({ kind: 'vision-spark', id, text: `thought ${id}`, created: `2026-12-30T00:00:0${id.length}Z`, at: 'x', ...p });

test('every angle has questions and every question id is unique', () => {
  for (const l of LENSES) assert.ok(ASKS.some((a) => a.lens === l.id), l.id);
  assert.equal(new Set(ASKS.map((a) => a.id)).size, ASKS.length);
});

test('the next question is new, and from a different angle than the last', () => {
  const seen: string[] = [];
  for (let i = 0; i < 30; i++) {
    const a = nextAsk(seen, null, () => (i * 0.37) % 1);
    assert.ok(!seen.includes(a.id), `repeated ${a.id}`);
    const last = ASKS.find((x) => x.id === seen.at(-1));
    if (last) assert.notEqual(a.lens, last.lens);
    seen.push(a.id);
  }
});

test('one angle keeps to that angle, and once it runs out it never repeats the one just shown', () => {
  const play = ASKS.filter((a) => a.lens === 'play').map((a) => a.id);
  const seen = [...play];
  for (let i = 0; i < 10; i++) {
    const a = nextAsk(seen, 'play', () => 0);
    assert.equal(a.lens, 'play');
    assert.notEqual(a.id, seen.at(-1));
    seen.push(a.id);
  }
});

test('sparks read newest first and skip deleted or broken ones', () => {
  const s = {
    'vision:spark:a': spark('a'),
    'vision:spark:bb': spark('bb'),
    'vision:spark:c': spark('c', { gone: true }),
    'vision:spark:d': { ...spark('d'), text: '  ' },
    'vision:spark:wrong': spark('e'),
  };
  assert.deepEqual(readSparks(s).map((x) => x.id), ['bb', 'a']);
  assert.deepEqual(readVision(s).sparks.map((x) => x.id), ['bb', 'a']);
  assert.equal(readVision(s).goals.length, 0);
});

test('copied sparks paste back in with the rest of the vision', () => {
  const text = JSON.stringify({ lifeHubVision: 1, records: { 'vision:spark:a': spark('a'), 'vision:spark:x': { kind: 'vision-spark', id: 'y', text: 'no' } } });
  const got = readPaste(text, {});
  assert.equal(got.total, 1);
  assert.equal(got.fresh[0][0], 'vision:spark:a');
});
