/**
 * Starred Gmail, pushed every ~10 min by the "Life Hub Mail Sync" Apps Script, plus a quick
 * check (one Gmail search) when Life Hub opens or comes back into view.
 */

import type { SourceSnapshot } from './types';
import { syncKeyHeader } from './cloudSync';

const WORKER_BASE =
  (import.meta as ImportMeta & { env?: { VITE_WORKER_URL?: string } }).env?.VITE_WORKER_URL ||
  'https://frontier-work-room.randymcfarland1227.workers.dev';

export async function pullGmailSnapshot(): Promise<SourceSnapshot | null> {
  try {
    const res = await fetch(`${WORKER_BASE}/api/gmail/snapshot`, { headers: syncKeyHeader(), cache: 'no-store' });
    if (!res.ok) return null;
    const s = ((await res.json()) as { snapshot?: SourceSnapshot | null }).snapshot;
    if (!s || !Array.isArray(s.tasks) || typeof s.refreshedAt !== 'string') return null;
    return { source: 'gmail', metrics: s.metrics || {}, featured: s.featured || [], tasks: s.tasks, refreshedAt: s.refreshedAt };
  } catch {
    return null;
  }
}

/** Quick checks are spaced at least this far apart (per open Life Hub page). */
const CHECK_GAP_MS = 20_000;
let lastCheck = 0;
let checking: Promise<SourceSnapshot | null> | null = null;

/**
 * Ask Gmail (through the Worker and Mail Sync) whether the starred list changed. Returns the new
 * snapshot when it did, null when it didn't, when one ran in the last 20 s, or when the quick
 * check isn't set up yet (then the 10-minute push still applies).
 */
export function checkGmailStars(): Promise<SourceSnapshot | null> {
  if (checking) return checking;
  if (Date.now() - lastCheck < CHECK_GAP_MS || !syncKeyHeader()['X-Sync-Key']) return Promise.resolve(null);
  lastCheck = Date.now();
  checking = (async () => {
    try {
      const res = await fetch(`${WORKER_BASE}/api/gmail/check`, { method: 'POST', headers: syncKeyHeader(), cache: 'no-store' });
      if (!res.ok) return null;
      const body = (await res.json()) as { changed?: boolean; snapshot?: SourceSnapshot | null };
      const s = body.changed ? body.snapshot : null;
      if (!s || !Array.isArray(s.tasks) || typeof s.refreshedAt !== 'string') return null;
      return { source: 'gmail', metrics: s.metrics || {}, featured: s.featured || [], tasks: s.tasks, refreshedAt: s.refreshedAt };
    } catch {
      return null;
    } finally {
      checking = null;
    }
  })();
  return checking;
}

/** Done on a starred email: unstar it in Gmail on the next quick check or 10-minute run. */
export function unstarGmail(id: string) {
  void fetch(`${WORKER_BASE}/api/gmail/unstar`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...syncKeyHeader() },
    body: JSON.stringify({ id }),
  }).catch(() => undefined);
}
