/**
 * My Music Hub (Cloudflare Worker, D1 table `entries`) as a Life Hub site.
 *  - Read: GET /api/entries → open `task` and `research` entries become the Music site's tasks.
 *  - Done on Life Hub: PATCH /api/entries/<id> { status: 'done' }.
 *  - Move to Music: POST /api/entries { area: 'home', kind: 'task', title, body } → lands in the
 *    hub's Unsorted inbox on Home. The caller only drops the Life Hub copy once this resolves.
 * The hub has no auth; it allows the Life Hub origins through CORS.
 */

import type { SourceSnapshot, TaskItem } from './types';

export const MUSIC_HUB_URL = 'https://my-music-hub.randymcfarland1227.workers.dev/';
// VITE_MUSIC_HUB_API points a local preview at a local hub (wrangler dev) instead of the live one.
const API_BASE = (import.meta as ImportMeta & { env?: { VITE_MUSIC_HUB_API?: string } }).env?.VITE_MUSIC_HUB_API || MUSIC_HUB_URL;
/** A Music Hub API address (`api/ideas`, …), honoring the local-preview override. */
export const musicApi = (path: string) => `${API_BASE.replace(/\/?$/, '/')}api/${path}`;
const API = musicApi('entries');

type Entry = {
  id: string;
  area: 'home' | 'guitar' | 'songwriting' | 'production';
  kind: string;
  title: string;
  body: string;
  url: string;
  status: 'open' | 'done';
  topicId: string | null;
  goalId: string | null;
  createdAt: number;
  doneAt: number | null;
};

const AREA_NAME: Record<Entry['area'], string> = {
  home: 'Unsorted',
  guitar: 'Guitar',
  songwriting: 'Songwriting & Vocals',
  production: 'Production',
};
const AREA_PATH: Record<Entry['area'], string> = { home: '', guitar: 'guitar', songwriting: 'songwriting', production: 'production' };

/** Which hub entries count as Music tasks on Life Hub. */
const TASK_KINDS = new Set(['task', 'research']);

const day = (ms: number) => new Date(ms).toISOString();

export async function pullMusicSnapshot(): Promise<SourceSnapshot | null> {
  try {
    const res = await fetch(API, { cache: 'no-store' });
    if (!res.ok) return null;
    const { entries } = (await res.json()) as { entries?: Entry[] };
    if (!Array.isArray(entries)) return null;
    const topics = new Map(entries.filter((e) => e.kind === 'topic' || e.kind === 'plugin').map((e) => [e.id, e.title]));
    const tasks: TaskItem[] = entries
      .filter((e) => TASK_KINDS.has(e.kind))
      .map((e) => ({
        id: e.id,
        title: e.title,
        detail: e.body || undefined,
        status: e.status === 'done' ? 'done' : 'open',
        kind: 'task',
        tag: [e.kind === 'research' ? 'Research' : '', AREA_NAME[e.area], e.topicId ? topics.get(e.topicId) : ''].filter(Boolean).join(' · ') || undefined,
        originUrl: e.topicId ? `${MUSIC_HUB_URL}t/${e.topicId}` : `${MUSIC_HUB_URL}${AREA_PATH[e.area]}`,
        completedAt: e.doneAt ? day(e.doneAt) : undefined,
      }));
    const open = tasks.filter((t) => t.status !== 'done');
    return {
      source: 'music',
      metrics: {
        open: open.length,
        questions: entries.filter((e) => e.kind === 'question' && e.status !== 'done').length,
        goals: entries.filter((e) => e.kind === 'goal' && e.status !== 'done').length,
      },
      featured: [],
      tasks,
      refreshedAt: new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

/** Done (or reopened) on Life Hub → the hub's own entry. */
export async function setMusicTaskDone(id: string, done = true): Promise<boolean> {
  try {
    const res = await fetch(`${API}/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: done ? 'done' : 'open' }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

/** Create tasks in the hub's Unsorted inbox. Resolves to how many were saved; throws if none were. */
export async function addMusicTasks(items: Array<{ title: string; detail?: string }>): Promise<number> {
  let saved = 0;
  for (const it of items) {
    const title = it.title.trim().slice(0, 500);
    if (!title) continue;
    const res = await fetch(API, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ area: 'home', kind: 'task', title, body: it.detail || '' }),
    }).catch(() => null);
    if (res?.ok) saved++;
    else break;
  }
  if (!saved && items.length) throw new Error('Music Hub did not save it.');
  window.dispatchEvent(new CustomEvent(MUSIC_CHANGED_EVENT));
  return saved;
}

/** Fired after a move into the hub so the Music tab re-reads at once. */
export const MUSIC_CHANGED_EVENT = 'lifehub:music-changed';
