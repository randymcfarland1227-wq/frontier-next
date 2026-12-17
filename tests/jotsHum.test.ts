import assert from 'node:assert/strict';
import { test } from 'node:test';
const memory = new Map<string, string>();
Object.assign(globalThis, {
  window: { dispatchEvent: () => true, addEventListener: () => {}, removeEventListener: () => {} },
  CustomEvent: class { constructor(public type: string) {} },
  localStorage: { getItem: (k: string) => memory.get(k) ?? null, setItem: (k: string, v: string) => { memory.set(k, v); } },
});
import { HUM_SOURCE, humAudioUrl, pullMusicJots, visibleMusicJots } from '../lib/jots';
import { loadHidden, removeItem, restoreItem } from '../lib/siteMoves';

const clips = [
  { id: 'a', title: 'Verse idea', recordedAt: '2026-12-16T10:00:00Z', seconds: 42, analysis: { key: { tonic: 10, mode: 'major' }, tempo: { bpm: 89.6 } } },
  { id: 'b', title: '', recordedAt: '2026-12-15T10:00:00Z', seconds: 12, analysis: { key: { tonic: null, mode: 'minor' }, tempo: { bpm: null } } },
];
globalThis.fetch = (async (url: string) => {
  const body = String(url).endsWith('hum-clips') ? { clips } : String(url).endsWith('entries') ? { entries: [] } : { ideas: [] };
  return { ok: true, json: async () => body };
}) as typeof fetch;

test('hum clips carry the key and tempo Hummingbird found', async () => {
  const jots = (await pullMusicJots())!;
  const a = jots.find(j => j.id === 'a')!;
  assert.equal(a.kind, 'hum');
  assert.equal(a.key, 'B♭ major');
  assert.equal(a.bpm, 90);
  const b = jots.find(j => j.id === 'b')!;
  assert.equal(b.title, 'Hum clip');
  assert.equal(b.key, undefined);
  assert.equal(b.bpm, undefined);
  assert.match(humAudioUrl('a'), /api\/hum-clips\/a\/audio$/);
});

test('dismissing a hum clip hides it in Life Hub only, and Bring back undoes it', async () => {
  const jots = (await pullMusicJots())!;
  removeItem(HUM_SOURCE, 'a');
  assert.deepEqual(visibleMusicJots(jots, loadHidden()).map(j => j.id), ['b']);
  // A new clip (never dismissed) still shows.
  assert.ok(visibleMusicJots([...jots, { id: 'c', kind: 'hum', title: 'New', at: '2026-12-17T00:00:00Z', url: '' }], loadHidden()).some(j => j.id === 'c'));
  // Only hum clips are dismissed this way: a note with the same id stays.
  assert.equal(visibleMusicJots([{ id: 'a', kind: 'note', title: 'Note', at: '', url: '' }], loadHidden()).length, 1);
  restoreItem(HUM_SOURCE, 'a');
  assert.deepEqual(visibleMusicJots(jots, loadHidden()).map(j => j.id), ['a', 'b']);
});
