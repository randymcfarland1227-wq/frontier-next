/** Captures: non-tasks (research / learn / look into / ideas). Never on task boards or Balance until promoted. */

import type { SourceId } from './types';
import type { FocusAreaId } from './focusAreas';
import type { MusicSent } from './sendToMusic';
import { readSaved, writeSaved, STORAGE_KEYS } from './storage';

/** 'voice' = a recording from the voice-memos site (separate repo); never offered in the quick-add form. */
export type CaptureKind = 'research' | 'learn' | 'lookinto' | 'idea' | 'thought' | 'inspiration' | 'reminder' | 'voice';

/** A voice memo's recording, stored on the Worker (/api/files, KV `file:<id>`, backup key). */
export type CaptureAudio = { fileId: string; type: string; seconds: number; size: number };

export type CaptureStatus = 'inbox' | 'parked' | 'promoted' | 'dropped';

export type CaptureLink = { id: string; url: string; label?: string };
export type CaptureStep = { id: string; text: string; done: boolean };

export type Capture = {
  id: string;
  kind: CaptureKind;
  title: string;
  notes?: string;
  url?: string;
  links?: CaptureLink[];
  steps?: CaptureStep[];
  done?: boolean;
  completedAt?: string;
  focusAreaId?: FocusAreaId;
  goalId?: string;
  status: CaptureStatus;
  createdAt: string;
  reviewedAt?: string;
  /** Voice memo recording (kind 'voice'); notes hold the phone's transcript when it made one */
  audio?: CaptureAudio;
  /** Voice memos: the date/time Randy logged it for (may differ from createdAt) */
  loggedAt?: string;
  /** Voice memos: Thought / Idea / To-do / Journal / Meeting / Reminder (free text) */
  memoType?: string;
  /** Sent to Music Hub (lib/sendToMusic.ts): archived here, with where it went */
  sentTo?: MusicSent;
  /** Set when promoted into a real task */
  promotedTo?: { source: SourceId; taskId: string };
  /** Caught from a Why › Being reflection: which one and the day it's about, so the catch can open it again */
  fromReflection?: { id: string; date: string };
};

/** Something outside the Self page added a capture (Why › Being's catch bar): the page reloads its lists. */
export const CAPTURES_EVENT = 'lifehub:captures';

/** All links on a capture (keeps legacy `url` and `links[]` unified without duplicates). */
export function captureLinksOf(c: Pick<Capture, 'url' | 'links'>): CaptureLink[] {
  const out: CaptureLink[] = [];
  const seen = new Set<string>();
  if (c.url) {
    seen.add(c.url);
    out.push({ id: 'legacy-url', url: c.url });
  }
  for (const l of c.links || []) {
    if (!l.url || seen.has(l.url)) continue;
    seen.add(l.url);
    out.push(l);
  }
  return out;
}

export const CAPTURE_KINDS: Array<{ id: CaptureKind; label: string }> = [
  { id: 'inspiration', label: 'Inspiration catch' },
  { id: 'thought', label: 'Thought' },
  { id: 'idea', label: 'Idea' },
  { id: 'reminder', label: 'Reminder' },
  { id: 'research', label: 'Research' },
  { id: 'lookinto', label: 'Look into' },
  { id: 'learn', label: 'Learn' },
];

export function loadCaptures(): Capture[] {
  return readSaved<Capture[]>(STORAGE_KEYS.captures, []);
}

function save(items: Capture[]): Capture[] {
  writeSaved(STORAGE_KEYS.captures, items);
  return items;
}

/** Accept bare domains ("example.com/x") as https links; drop anything that isn't http(s). */
export function normalizeUrl(raw: string): string | undefined {
  const value = raw.trim();
  if (!value) return undefined;
  try {
    const url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(value) ? value : `https://${value}`);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : undefined;
  } catch {
    return undefined;
  }
}

export function addCapture(input: {
  kind: CaptureKind;
  title: string;
  notes?: string;
  url?: string;
  focusAreaId?: FocusAreaId;
  fromReflection?: Capture['fromReflection'];
}): Capture[] {
  const capture: Capture = {
    id: `cap-${Date.now()}`,
    kind: input.kind,
    title: input.title.trim(),
    notes: input.notes?.trim() || undefined,
    url: input.url ? normalizeUrl(input.url) : undefined,
    focusAreaId: input.focusAreaId || undefined,
    ...(input.fromReflection ? { fromReflection: input.fromReflection } : {}),
    status: 'inbox',
    createdAt: new Date().toISOString(),
  };
  return save([capture, ...loadCaptures()]);
}

export function updateCapture(id: string, patch: Partial<Omit<Capture, 'id' | 'createdAt'>>): Capture[] {
  return save(
    loadCaptures().map(c => (c.id === id ? { ...c, ...patch, reviewedAt: new Date().toISOString() } : c)),
  );
}

export function setCaptureStatus(id: string, status: Exclude<CaptureStatus, 'promoted'>): Capture[] {
  return updateCapture(id, { status });
}

export function markPromoted(id: string, promotedTo: { source: SourceId; taskId: string }): Capture[] {
  return updateCapture(id, { status: 'promoted', promotedTo });
}

/** Self's own catch lists: typed captures of these kinds and voice memos sorted into them. */
export type CatchList = 'inspiration' | 'thought' | 'idea' | 'reminder' | 'research' | 'lookinto' | 'learn';
export const CATCH_LISTS: Array<{ id: CatchList; label: string; memo: string }> = [
  { id: 'inspiration', label: 'Inspiration catch', memo: 'Inspiration' },
  { id: 'thought', label: 'Thoughts', memo: 'Thought' },
  { id: 'idea', label: 'Ideas', memo: 'Idea' },
  { id: 'reminder', label: 'Reminders', memo: 'Reminder' },
  { id: 'research', label: 'Research', memo: 'Research' },
  { id: 'lookinto', label: 'Look into', memo: 'Look into' },
  { id: 'learn', label: 'Learn', memo: 'Learn' },
];

/** Which catch list a capture lives in; undefined = a voice memo still to sort (or another kind). */
export function catchListOf(c: Capture): CatchList | undefined {
  if (c.kind !== 'voice') return (CATCH_LISTS.some(l => l.id === c.kind) ? c.kind : undefined) as CatchList | undefined;
  const t = (c.memoType || '').toLowerCase();
  if (t.includes('inspir')) return 'inspiration';
  if (t.includes('thought')) return 'thought';
  if (t.includes('idea')) return 'idea';
  if (t.includes('remind')) return 'reminder';
  if (t.includes('research')) return 'research';
  if (t.includes('look')) return 'lookinto';
  if (t.includes('learn')) return 'learn';
  return undefined;
}
