import assert from 'node:assert/strict';
import { test } from 'node:test';

const store = new Map<string, string>();
const g = globalThis as unknown as Record<string, unknown>;
g.window = globalThis;
g.localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) };
g.CustomEvent ??= class extends Event { detail: unknown; constructor(t: string, o?: { detail?: unknown }) { super(t); this.detail = o?.detail; } };
g.dispatchEvent ??= () => true;

test('a project in Doing Now (alone or inside an Action List list) is found under any list code', async () => {
  const { cardInDoingNow } = await import('../lib/focusPins');
  const at = '2026-12-16T00:00:00.000Z';
  const lanes = {
    // Inside an Action List list (a mix), pinned from the Ongoing list
    'self:fcard:o:unemployment': { lane: 'next', order: 1, at, mix: 'fin' },
    // On Deck, pinned from Right now
    'self:fcard:n:birthday': { lane: 'now', order: 2, at },
    // Taken off Doing Now
    'self:fcard:w:old': { lane: null, order: 3, at },
  };
  assert.equal(cardInDoingNow(lanes, 'unemployment'), true);
  assert.equal(cardInDoingNow(lanes, 'birthday'), true);
  assert.equal(cardInDoingNow(lanes, 'old'), false);
  assert.equal(cardInDoingNow(lanes, 'never-pinned'), false);
});
