/**
 * Why › Being (Dec 2026 rework): freeform reflections — a mirror, not an action plan.
 * Kept in the same synced map as the old prompted logs (`lifehub-being`, lib/being.ts), newest wins per key:
 *   ref:<id>          – one reflection: its day, the words, the feelings picked, @ links and catches
 *   feelings:custom   – feelings Randy added to the picker himself
 * The prompted weekly logs (item:/entry: keys) now open in the Flow site (Flow › Logs) and stay in this map.
 * Feelings are stored as plain names on each reflection so patterns over time can be read straight from the map.
 */
import { useEffect, useState } from 'react';
import { readSaved, writeSaved } from './storage';
import { BEING_EVENT, BEING_KEY, todayIso } from './being';
import type { CaptureKind } from './captures';

/** What an @ link points at. The pop-out it opens is decided by its kind (BeingView `openRef`). */
export type RefKind = 'focus' | 'task' | 'bill' | 'list' | 'goal';
export type ReflectionRef = { kind: RefKind; id: string; label: string };
/** A piece of a reflection sent to Self: a catch-list item (capture) or a Self task. */
export type CatchTo = Exclude<CaptureKind, 'voice'> | 'task';
export type ReflectionCatch = { id: string; to: CatchTo; text: string; at: string };
export type Reflection = {
  kind: 'reflection';
  id: string;
  /** Day it's about (YYYY-MM-DD) */
  date: string;
  created: string;
  text: string;
  feelings: string[];
  refs: ReflectionRef[];
  catches: ReflectionCatch[];
  at: string;
  gone?: boolean;
};

export type Tone = 'bright' | 'calm' | 'tender' | 'stormy';
export const TONE_LABEL: Record<Tone, string> = { bright: 'Lit up', calm: 'Settled', tender: 'Heavy', stormy: 'Wound up' };
/** Starting feelings, grouped by tone so the picker and the patterns can colour them. Randy can add his own. */
export const FEELINGS: Array<{ name: string; tone: Tone }> = [
  { name: 'Hopeful', tone: 'bright' },
  { name: 'Grateful', tone: 'bright' },
  { name: 'Proud', tone: 'bright' },
  { name: 'Excited', tone: 'bright' },
  { name: 'Inspired', tone: 'bright' },
  { name: 'Confident', tone: 'bright' },
  { name: 'Loved', tone: 'bright' },
  { name: 'Calm', tone: 'calm' },
  { name: 'Content', tone: 'calm' },
  { name: 'Grounded', tone: 'calm' },
  { name: 'Relieved', tone: 'calm' },
  { name: 'Focused', tone: 'calm' },
  { name: 'Curious', tone: 'calm' },
  { name: 'Tired', tone: 'tender' },
  { name: 'Drained', tone: 'tender' },
  { name: 'Sad', tone: 'tender' },
  { name: 'Lonely', tone: 'tender' },
  { name: 'Disappointed', tone: 'tender' },
  { name: 'Numb', tone: 'tender' },
  { name: 'Unsure', tone: 'tender' },
  { name: 'Anxious', tone: 'stormy' },
  { name: 'Stressed', tone: 'stormy' },
  { name: 'Overwhelmed', tone: 'stormy' },
  { name: 'Frustrated', tone: 'stormy' },
  { name: 'Restless', tone: 'stormy' },
  { name: 'Angry', tone: 'stormy' },
  { name: 'Scared', tone: 'stormy' },
];

type CustomFeelings = { kind: 'feelings'; list: Array<{ name: string; tone: Tone }>; at: string };
type Store = Record<string, { at: string; kind?: string } & Record<string, unknown>>;

const load = (): Store => {
  const s = readSaved<Store>(BEING_KEY, {});
  return s && typeof s === 'object' ? s : {};
};
function put(key: string, value: object) {
  const s = load();
  s[key] = { ...value, at: new Date().toISOString() } as Store[string];
  writeSaved(BEING_KEY, s);
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(BEING_EVENT));
}

export const newReflectionId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

export function blankReflection(): Reflection {
  const now = new Date().toISOString();
  return { kind: 'reflection', id: newReflectionId(), date: todayIso(), created: now, text: '', feelings: [], refs: [], catches: [], at: now };
}

/** A reflection is saved once it holds something; links whose @ text was deleted are dropped. */
export function saveReflection(r: Reflection) {
  const refs = r.refs.filter((x, i, all) => r.text.includes(`@${x.label}`) && all.findIndex(y => y.kind === x.kind && y.id === x.id) === i);
  put(`ref:${r.id}`, { ...r, refs });
}
export const hasContent = (r: Reflection) => Boolean(r.text.trim() || r.feelings.length || r.catches.length);

export function removeReflection(r: Reflection) {
  put(`ref:${r.id}`, { ...r, gone: true });
}

export function saveCustomFeelings(list: CustomFeelings['list']) {
  put('feelings:custom', { kind: 'feelings', list });
}

export function useReflections() {
  const [s, set] = useState<Store>(() => load());
  useEffect(() => {
    const reload = () => set(load());
    const onStorage = (e: StorageEvent) => e.key === BEING_KEY && reload();
    window.addEventListener(BEING_EVENT, reload);
    window.addEventListener('lifehub:synced', reload);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(BEING_EVENT, reload);
      window.removeEventListener('lifehub:synced', reload);
      window.removeEventListener('storage', onStorage);
    };
  }, []);
  const reflections = Object.values(s)
    .filter((v): v is Reflection & Store[string] => Boolean(v && v.kind === 'reflection' && !v.gone))
    .map(v => ({ ...v, feelings: v.feelings || [], refs: v.refs || [], catches: v.catches || [] }) as Reflection)
    .sort((a, b) => b.date.localeCompare(a.date) || b.created.localeCompare(a.created));
  const custom = (s['feelings:custom'] as unknown as CustomFeelings | undefined)?.list || [];
  const logs = Object.values(s).filter(v => v && (v.kind === 'item' || v.kind === 'entry') && !v.gone).length;
  return { reflections, custom, hasLogs: logs > 0 };
}

export function toneOf(name: string, custom: CustomFeelings['list']): Tone {
  return (FEELINGS.find(f => f.name === name) || custom.find(f => f.name === name))?.tone || 'calm';
}

/** Feelings across reflections from the last `days` days: count per feeling and per tone, plus one row per day. */
export function feelingPattern(reflections: Reflection[], custom: CustomFeelings['list'], days = 30) {
  const from = new Date();
  from.setDate(from.getDate() - (days - 1));
  const fromIso = `${from.getFullYear()}-${String(from.getMonth() + 1).padStart(2, '0')}-${String(from.getDate()).padStart(2, '0')}`;
  const inRange = reflections.filter(r => r.date >= fromIso);
  const counts = new Map<string, number>();
  const tones: Record<Tone, number> = { bright: 0, calm: 0, tender: 0, stormy: 0 };
  const byDay = new Map<string, Tone[]>();
  for (const r of inRange)
    for (const f of r.feelings) {
      counts.set(f, (counts.get(f) || 0) + 1);
      const t = toneOf(f, custom);
      tones[t]++;
      byDay.set(r.date, [...(byDay.get(r.date) || []), t]);
    }
  const top = [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 6);
  const dayList: Array<{ day: string; tones: Tone[] }> = [];
  for (let i = 0; i < days; i++) {
    const d = new Date(from);
    d.setDate(from.getDate() + i);
    const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    dayList.push({ day: iso, tones: byDay.get(iso) || [] });
  }
  return { top, tones, days: dayList, total: inRange.length };
}

/** Self's catch item or task opened its "From a reflection" link: Why › Being opens on that reflection. */
export const OPEN_REFLECTION_EVENT = 'lifehub:open-reflection';
export const OPEN_REFLECTION_KEY = 'lifehub-being-open';
export function openReflection(id: string) {
  writeSaved('lifehub-why-tab', 'being');
  writeSaved(OPEN_REFLECTION_KEY, { reflection: id });
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(OPEN_REFLECTION_EVENT, { detail: id }));
}
