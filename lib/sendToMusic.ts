/**
 * Send a Self capture (a thought, idea, inspiration catch, voice memo…) to Music Hub (Randy 2026-12-26:
 * "there's no way for me to move items in Self to music", e.g. a thought called "vocal inspos").
 *
 * It lands in Music Hub as the kind of thing it is, not as a task:
 *  - Lyric idea / Rhythm idea → POST /api/ideas. A voice memo's recording goes with it: Life Hub fetches it
 *    from the backup (same as its Play button) and sends it as multipart, like the Voice Memos app does.
 *  - Note / Reference / Question / Research / Task → POST /api/entries in the area Randy picks.
 *    Entries can't hold audio, so a voice memo sent this way keeps its recording in Life Hub only.
 * Both use a stable id (`lh-<capture id>`), so sending twice can't make two copies.
 * Only once Music Hub has saved it does the capture leave Self: it's archived with `sentTo`, so Archive
 * shows where it went and Restore brings it back to Self (the Music Hub copy stays).
 */

import type { Capture, CaptureKind } from './captures';
import { captureLinksOf } from './captures';
import { MUSIC_CHANGED_EVENT, MUSIC_HUB_URL, musicApi } from './musicHub';
import { WORKER_BASE, syncKeyHeader } from './cloudSync';

export type MusicSendKind = 'lyric' | 'rhythm' | 'note' | 'reference' | 'question' | 'research' | 'task';
export type MusicArea = 'home' | 'guitar' | 'songwriting' | 'production';

/** Grouped for the pop-out: ideas keep a recording, the rest are Music Hub entries. */
export const MUSIC_SEND_GROUPS: Array<{ id: 'ideas' | 'entries'; label: string; note: string; kinds: Array<{ id: MusicSendKind; label: string }> }> = [
  {
    id: 'ideas',
    label: 'Ideas',
    note: 'Goes to Ideas. A voice memo keeps its recording.',
    kinds: [
      { id: 'lyric', label: 'Lyric idea' },
      { id: 'rhythm', label: 'Rhythm idea' },
    ],
  },
  {
    id: 'entries',
    label: 'Notes & to-dos',
    note: 'Goes into the area you pick.',
    kinds: [
      { id: 'note', label: 'Note' },
      { id: 'reference', label: 'Reference' },
      { id: 'question', label: 'Question' },
      { id: 'research', label: 'Research' },
      { id: 'task', label: 'Task' },
    ],
  },
];

export const MUSIC_AREAS: Array<{ id: MusicArea; label: string }> = [
  { id: 'songwriting', label: 'Songwriting & Vocals' },
  { id: 'production', label: 'Production' },
  { id: 'guitar', label: 'Guitar' },
  { id: 'home', label: 'Unsorted' },
];

const AREA_PATH: Record<MusicArea, string> = { home: '', guitar: 'guitar', songwriting: 'songwriting', production: 'production' };

export const isIdeaKind = (k: MusicSendKind) => k === 'lyric' || k === 'rhythm';

export const musicKindLabel = (k: MusicSendKind) =>
  MUSIC_SEND_GROUPS.flatMap((g) => g.kinds).find((x) => x.id === k)?.label || 'Note';

/** A first guess at what it becomes, from what it is in Self. */
export function defaultMusicKind(c: Pick<Capture, 'kind' | 'audio'>): MusicSendKind {
  if (c.kind === 'voice') return c.audio ? 'lyric' : 'note';
  const by: Partial<Record<CaptureKind, MusicSendKind>> = {
    inspiration: 'reference',
    research: 'research',
    lookinto: 'research',
    learn: 'research',
    reminder: 'task',
  };
  return by[c.kind] || 'note';
}

/** Everything the capture holds, as plain text: details, links, then its next steps. */
export function captureBody(c: Capture): string {
  const links = captureLinksOf(c).map((l) => (l.label ? `${l.label}: ${l.url}` : l.url));
  const steps = (c.steps || []).map((s) => `${s.done ? '[x]' : '[ ]'} ${s.text}`);
  return [c.notes || '', links.join('\n'), steps.length ? `Next steps:\n${steps.join('\n')}` : '']
    .map((s) => s.trim())
    .filter(Boolean)
    .join('\n\n');
}

export type MusicSent = { site: 'music'; kind: MusicSendKind; area?: MusicArea; id: string; url: string; at: string };

const stableId = (c: Capture) => `lh-${c.id}`.replace(/[^\w-]/g, '-').slice(0, 64);

async function recordingOf(c: Capture): Promise<Blob> {
  const res = await fetch(`${WORKER_BASE.replace(/\/$/, '')}/api/files/${c.audio!.fileId}`, { headers: syncKeyHeader(), cache: 'no-store' });
  if (!res.ok) {
    throw new Error(
      res.status === 401
        ? 'This device isn’t linked to your backup, so the recording couldn’t be read.'
        : res.status === 404
          ? 'The recording is gone from the backup.'
          : `Couldn’t read the recording (${res.status}).`,
    );
  }
  const blob = await res.blob();
  return new Blob([blob], { type: c.audio!.type || blob.type || 'audio/mp4' });
}

/** Save it in Music Hub. Resolves with where it went; throws with a plain reason if Music Hub didn't save it. */
export async function sendCaptureToMusic(c: Capture, kind: MusicSendKind, area: MusicArea = 'home'): Promise<MusicSent> {
  const id = stableId(c);
  const title = c.title.trim().slice(0, 500) || 'Untitled';
  const body = captureBody(c).slice(0, 20000);
  let res: Response | null;
  if (isIdeaKind(kind)) {
    const meta = {
      id,
      kind,
      title,
      notes: body,
      recordedAt: c.loggedAt || c.createdAt,
      seconds: c.audio?.seconds || 0,
      source: 'life-hub',
    };
    if (c.audio) {
      const form = new FormData();
      form.append('meta', JSON.stringify(meta));
      const audio = await recordingOf(c);
      const ext = /webm/.test(audio.type) ? 'webm' : /ogg/.test(audio.type) ? 'ogg' : /wav/.test(audio.type) ? 'wav' : 'm4a';
      form.append('audio', audio, `${id}.${ext}`);
      res = await fetch(musicApi('ideas'), { method: 'POST', body: form }).catch(() => null);
    } else {
      res = await fetch(musicApi('ideas'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(meta) }).catch(() => null);
    }
  } else {
    res = await fetch(musicApi('entries'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, area, kind, title, body }),
    }).catch(() => null);
    // Sent before (same id): it's already there, so that counts as saved.
    if (res && !res.ok && res.status >= 500) {
      const check = await fetch(musicApi('entries'), { cache: 'no-store' }).catch(() => null);
      const list = check?.ok ? ((await check.json().catch(() => ({}))) as { entries?: Array<{ id: string }> }).entries : undefined;
      if (list?.some((e) => e.id === id)) res = check;
    }
  }
  if (!res) throw new Error('Couldn’t reach Music Hub. Try again in a moment.');
  if (!res.ok) {
    const why = ((await res.json().catch(() => ({}))) as { error?: string }).error;
    throw new Error(why ? `Music Hub said: ${why}` : `Music Hub didn’t save it (${res.status}).`);
  }
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(MUSIC_CHANGED_EVENT));
  return {
    site: 'music',
    kind,
    ...(isIdeaKind(kind) ? {} : { area }),
    id,
    url: isIdeaKind(kind) ? `${MUSIC_HUB_URL}ideas` : `${MUSIC_HUB_URL}${AREA_PATH[area]}`,
    at: new Date().toISOString(),
  };
}

/** One line for Archive: "Sent to Music Hub · Lyric idea". */
export const sentLabel = (s: MusicSent) =>
  `Sent to Music Hub · ${musicKindLabel(s.kind)}${s.area ? ` in ${MUSIC_AREAS.find((a) => a.id === s.area)?.label}` : ''}`;
