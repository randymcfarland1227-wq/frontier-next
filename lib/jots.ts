/**
 * Jots (2026-12-16): the "All" tab for things that aren't tasks. Three places feed it:
 *  - Self: captures (voice memos, thoughts, ideas, inspiration, reminders, research, look into, learn).
 *    Read straight from `lifehub-captures`; promoted captures are tasks now, so they stay in All.
 *  - Music Hub: its open tasks and research items (already in the Music snapshot, so Done works there;
 *    each marked Task or Research, Randy 2026-12-23), plus open
 *    questions, notes and references from /api/entries, lyric and rhythm ideas from /api/ideas, and
 *    Hummingbird hum clips from /api/hum-clips. Read-only here; each row opens Music Hub, except hum clips,
 *    which open a pop-out in Life Hub where they can be played and dismissed (Randy 2026-12-17).
 *    A dismissal is Life Hub only: it's a `hum::<clip id>` mark in the cloud-synced hidden list
 *    (lib/siteMoves.ts), so the clip stays in Hummingbird and Music Hub and new clips still show.
 *  - Making: the Reseamed sewing site's three projects, as plain rows like the rest (Randy 2026-12-23). Reseamed runs on the same github.io origin,
 *    so its step progress (`reseamed:done2:<id>[:<path>]`) is readable from this browser's storage.
 */

import { useEffect, useMemo, useState } from 'react';
import type { SourceId, TaskItem } from './types';
import { MUSIC_CHANGED_EVENT, MUSIC_HUB_URL, musicApi } from './musicHub';
import { readSaved, writeSaved } from './storage';
import { isHidden, removeItem, restoreItem, useHiddenItems, type HiddenItems } from './siteMoves';

/** Music Hub's tasks and research live in Jots, not the All tab (Randy 2026-12-23; research alone moved 2026-12-16).
 * Jots marks each one Task or Research (`isMusicResearch`). */
export function isJotTask(sid: SourceId): boolean {
  return sid === 'music';
}

/** A Music Hub item that's something to look up (its tag starts with Research), not something to do. */
export function isMusicResearch(t: Pick<TaskItem, 'tag'>): boolean {
  return /^Research\b/.test(t.tag || '');
}

// ---------- Music Hub (non-task items) ----------

export type MusicJotKind = 'question' | 'note' | 'reference' | 'lyric' | 'rhythm' | 'hum';
export type MusicJot = {
  id: string;
  kind: MusicJotKind;
  title: string;
  detail?: string;
  at: string;
  url: string;
  seconds?: number;
  /** Hum clips: the key and tempo Hummingbird found ("D major", 90) */
  key?: string;
  bpm?: number;
};

export const MUSIC_JOT_KINDS: Array<{ id: MusicJotKind | 'research'; label: string }> = [
  { id: 'research', label: 'To do & research' },
  { id: 'question', label: 'Questions' },
  { id: 'lyric', label: 'Lyric ideas' },
  { id: 'rhythm', label: 'Rhythm ideas' },
  { id: 'hum', label: 'Hum clips' },
  { id: 'note', label: 'Notes' },
  { id: 'reference', label: 'References' },
];

const MUSIC_JOTS_KEY = 'lifehub-music-jots';
const AREA_PATH: Record<string, string> = { home: '', guitar: 'guitar', songwriting: 'songwriting', production: 'production' };
export const HUMMINGBIRD_URL = 'https://randymcfarland1227-wq.github.io/hummingbird/';

type EntryIn = { id: string; area: string; kind: string; title: string; body: string; status: string; topicId: string | null; createdAt: number };
type IdeaIn = { id: string; kind: string; title: string; notes: string; recordedAt: number; audio: { seconds: number } | null };
type ClipIn = {
  id: string;
  title: string;
  recordedAt: string;
  seconds: number;
  analysis?: { key?: { tonic?: number | null; mode?: string } | null; tempo?: { bpm?: number | null } | null } | null;
};

// Hummingbird's key names (its analysis.js keyName), so a clip reads the same in both places.
const SHARPS = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
const FLATS = ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'G♭', 'G', 'A♭', 'A', 'B♭', 'B'];
const FLAT_MAJOR = new Set([5, 10, 3, 8, 1]);
const FLAT_MINOR = new Set([2, 7, 0, 5, 10, 3]);
function clipKey(k: { tonic?: number | null; mode?: string } | null | undefined): string | undefined {
  if (!k || k.tonic == null || !Number.isInteger(k.tonic) || k.tonic < 0 || k.tonic > 11) return undefined;
  const major = k.mode === 'major';
  const names = (major ? FLAT_MAJOR : FLAT_MINOR).has(k.tonic) ? FLATS : SHARPS;
  return `${names[k.tonic]} ${major ? 'major' : 'minor'}`;
}

/** A hum clip's recording, served by Music Hub (same address Hummingbird plays from). */
export const humAudioUrl = (id: string) => musicApi(`hum-clips/${encodeURIComponent(id)}/audio`);

/** Hidden-list source for hum clips dismissed in Life Hub. */
export const HUM_SOURCE = 'hum';

async function getJson<T>(path: string): Promise<T | null> {
  try {
    const res = await fetch(musicApi(path), { cache: 'no-store' });
    return res.ok ? ((await res.json()) as T) : null;
  } catch {
    return null;
  }
}

/** Questions, notes, references, lyric/rhythm ideas and hum clips. Null when Music Hub can't be reached. */
export async function pullMusicJots(): Promise<MusicJot[] | null> {
  const [e, i, h] = await Promise.all([
    getJson<{ entries?: EntryIn[] }>('entries'),
    getJson<{ ideas?: IdeaIn[] }>('ideas'),
    getJson<{ clips?: ClipIn[] }>('hum-clips'),
  ]);
  if (!e && !i && !h) return null;
  const out: MusicJot[] = [];
  for (const x of e?.entries || []) {
    // An answered question is done; notes and references stay (Music Hub keeps them open too).
    if (x.kind === 'question' ? x.status === 'done' : x.kind !== 'note' && x.kind !== 'reference') continue;
    out.push({
      id: x.id,
      kind: x.kind as MusicJotKind,
      title: x.title,
      detail: x.body || undefined,
      at: new Date(x.createdAt).toISOString(),
      url: x.topicId ? `${MUSIC_HUB_URL}t/${x.topicId}` : `${MUSIC_HUB_URL}${AREA_PATH[x.area] ?? ''}`,
    });
  }
  for (const x of i?.ideas || []) {
    out.push({
      id: x.id,
      kind: x.kind === 'rhythm' ? 'rhythm' : 'lyric',
      title: x.title,
      detail: x.notes || undefined,
      at: new Date(x.recordedAt).toISOString(),
      url: `${MUSIC_HUB_URL}ideas`,
      seconds: x.audio?.seconds,
    });
  }
  for (const x of h?.clips || []) {
    out.push({
      id: x.id,
      kind: 'hum',
      title: x.title || 'Hum clip',
      at: x.recordedAt,
      url: HUMMINGBIRD_URL,
      seconds: x.seconds,
      key: clipKey(x.analysis?.key),
      bpm: x.analysis?.tempo?.bpm ? Math.round(x.analysis.tempo.bpm) : undefined,
    });
  }
  return out.sort((a, b) => b.at.localeCompare(a.at));
}

/** Music jots still showing in Life Hub: hum clips dismissed here drop out (they stay in Hummingbird). */
export function visibleMusicJots(items: MusicJot[], hidden: HiddenItems): MusicJot[] {
  return items.filter((m) => m.kind !== 'hum' || !isHidden(hidden, HUM_SOURCE, m.id));
}

/** Last good read (shown at once, refreshed on open). */
export function useMusicJots(): MusicJot[] {
  const [items, setItems] = useState<MusicJot[]>(() => readSaved<MusicJot[]>(MUSIC_JOTS_KEY, []));
  useEffect(() => {
    let live = true;
    const pull = () =>
      void pullMusicJots().then((next) => {
        if (!live || !next) return;
        setItems(next);
        writeSaved(MUSIC_JOTS_KEY, next);
      });
    pull();
    // Something was just sent to Music Hub (Send to…): show it there at once.
    window.addEventListener(MUSIC_CHANGED_EVENT, pull);
    return () => {
      live = false;
      window.removeEventListener(MUSIC_CHANGED_EVENT, pull);
    };
  }, []);
  return items;
}

// ---------- Making (Reseamed) ----------

export const RESEAMED_URL = 'https://randymcfarland1227-wq.github.io/reseamed/';

export type MakingProject = {
  id: 'tote' | 'hoodie' | 'quilt';
  name: string;
  /** What it is, in a few words */
  what: string;
  /** Step titles per path ('' = the only path); copied from Reseamed's projects.js (16 / 17+12 / 16 steps) */
  steps: Record<string, string[]>;
};

export const MAKING: MakingProject[] = [
  {
    id: 'tote',
    name: 'Pant-Leg Tote',
    what: 'Two pairs of pants into a lined tote',
    steps: {
      '': [
        'Print and tape the patterns', 'Wash, dry and iron both pairs of pants', 'Cut the legs open into flat pieces',
        'Cut the four outer strips', 'Cut the lining, straps and inner pocket', 'Set up the machine for denim',
        'Sew the strips into a front and a back', 'Make the two straps', 'Sew the outer bag together', 'Box the corners',
        'Sew the lining, with the pocket inside', 'Attach the straps', 'Sew the lining to the outer bag',
        'Turn it right side out and close the gap', 'Iron and topstitch the top edge', 'Give it a final press',
      ],
    },
  },
  {
    id: 'hoodie',
    name: 'Flannel Hoodie',
    what: 'Flannel shirts or a blanket into a zip hoodie',
    steps: {
      make: [
        'Print the pocket pattern', 'Prewash the flannel twice', 'Trace your favorite hoodie', 'Add room for flannel',
        'Check the hood fits the neckline', 'Cut a test version from an old sheet', 'Set up the machine',
        'Sew the test version and try it on', 'Using shirts? Sew them into big pieces first', 'Cut the pieces, matching the plaid',
        'Make the pocket and sew it on', 'Sew the shoulders', 'Make the hood and sew it on', 'Sew the sleeves on while it’s flat',
        'Close the sides', 'Add the cuffs and waistband', 'Put in the zipper',
      ],
      upgrade: [
        'Print the pocket and patch templates', 'Prewash the flannel', 'Take off the old pocket', 'Trace the hood',
        'Cut the flannel pieces', 'Set up the machine for knit', 'Sew the lining pieces together', 'Sew the lining into the hood',
        'Make the flannel pocket', 'Sew the pocket on', 'Make the patchwork panel', 'Sew the panel onto the back',
      ],
    },
  },
  {
    id: 'quilt',
    name: 'Memory Quilt',
    what: 'Old tees and polos into one quilt',
    steps: {
      '': [
        'Print the square templates', 'Wash the shirts and your fabric', 'Cut the shirts open', 'Iron interfacing onto the backs',
        'Cut the squares', 'Cut your fabric into strips', 'Set up the machine', 'Join the polo squares into fours', 'Lay it out',
        'Sew the rows', 'Join the rows', 'Add the border', 'Make the quilt sandwich', 'Quilt it', 'Trim the edges straight', 'Bind the edges',
      ],
    },
  },
];

/** Hidden-list source for Making projects Randy marked finished in Life Hub (`making::<project id>`). */
export const MAKING_SOURCE = 'making';

export type MakingState = {
  project: MakingProject;
  /** Hoodie: 'Make a new one' or 'Add flannel to one I have' */
  pathLabel?: string;
  /** Step titles for the path being followed */
  steps: string[];
  total: number;
  done: Set<number>;
  /** First step not ticked yet (index), or -1 when every step is done */
  next: number;
  /** Opens Reseamed on the next step (or the project page when done / not started) */
  url: string;
  /** Every step ticked on Reseamed, or marked finished in Life Hub (which syncs across devices) */
  finished: boolean;
  /** Marked finished in Life Hub (Reseamed's ticks only live in the browser they were made in) */
  markedFinished: boolean;
};

/** Reseamed stores JSON under `reseamed:<key>`; read-only here. */
function reseamed<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(`reseamed:${key}`);
    return raw == null ? fallback : (JSON.parse(raw) as T);
  } catch {
    return fallback;
  }
}

export function makingState(p: MakingProject, hidden: HiddenItems = {}): MakingState {
  const path = p.steps[''] ? '' : reseamed<string>(`path:${p.id}`, 'make');
  const steps = p.steps[path] || p.steps.make;
  const total = steps.length;
  const done = new Set(reseamed<number[]>(`done2:${p.id}${path ? `:${path}` : ''}`, []).filter((i) => Number.isInteger(i) && i >= 0 && i < total));
  let next = -1;
  for (let i = 0; i < total; i++) if (!done.has(i)) { next = i; break; }
  const markedFinished = isHidden(hidden, MAKING_SOURCE, p.id);
  return {
    finished: next < 0 || markedFinished,
    markedFinished,
    project: p,
    pathLabel: path === 'upgrade' ? 'Adding flannel to one you have' : path === 'make' ? 'Making a new one' : undefined,
    steps,
    total,
    done,
    next,
    url: `${RESEAMED_URL}#${p.id}${next >= 0 && done.size ? `/${next + 1}` : ''}`,
  };
}

/** Re-read when Randy comes back from Reseamed (another tab writes the same storage). Finished ones leave Jots
 * (Randy 2026-12-26): every step ticked, or "Mark finished" in Life Hub. */
export function useMaking(): MakingState[] {
  const hidden = useHiddenItems();
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const on = () => setTick((n) => n + 1);
    window.addEventListener('storage', on);
    window.addEventListener('focus', on);
    return () => {
      window.removeEventListener('storage', on);
      window.removeEventListener('focus', on);
    };
  }, []);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => MAKING.map((p) => makingState(p, hidden)), [hidden, tick]);
}

/** Mark a Making project finished in Life Hub (or take the mark off). Reseamed itself is untouched. */
export function setMakingFinished(id: MakingProject['id'], on: boolean) {
  if (on) removeItem(MAKING_SOURCE, id);
  else restoreItem(MAKING_SOURCE, id);
}
