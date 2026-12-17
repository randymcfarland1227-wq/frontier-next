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
  /** Optional name Randy gives the entry */
  title?: string;
  /** The words with their formatting (headings, bold, lists, quotes, highlights, @ chips). Cleaned by `cleanHtml`. */
  html?: string;
  /** The same words as plain text, for excerpts, search and catches */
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
export const hasContent = (r: Reflection) => Boolean(r.text.trim() || r.title?.trim() || r.feelings.length || r.catches.length);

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

/* ---------- Formatted words ---------- */

const REF_KINDS: RefKind[] = ['focus', 'task', 'bill', 'list', 'goal'];
const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** The chip an @ link becomes inside the words. */
export function refChipHtml(r: ReflectionRef) {
  return `<span class="mr-ref is-${r.kind}" contenteditable="false" data-ref-kind="${r.kind}" data-ref-id="${esc(r.id)}">@${esc(r.label)}</span>`;
}

/** Reflections written before formatting existed: one paragraph per line, @ links turned into chips. */
export function textToHtml(text: string, refs: ReflectionRef[] = []) {
  const lines = text.split('\n');
  return lines
    .map(line => {
      let out = esc(line);
      for (const r of refs) out = out.split(esc(`@${r.label}`)).join(refChipHtml(r));
      return `<p>${out || '<br>'}</p>`;
    })
    .join('');
}

const KEEP = new Set(['P', 'DIV', 'BR', 'B', 'STRONG', 'I', 'EM', 'U', 'S', 'STRIKE', 'MARK', 'H2', 'H3', 'BLOCKQUOTE', 'UL', 'OL', 'LI', 'HR', 'SPAN']);
const DROP = new Set(['SCRIPT', 'STYLE', 'IFRAME', 'OBJECT', 'EMBED', 'SVG', 'MATH', 'TEMPLATE', 'IMG', 'VIDEO', 'AUDIO', 'LINK', 'META', 'FORM', 'INPUT', 'BUTTON', 'TEXTAREA', 'SELECT']);

/**
 * Only the formatting the editor makes survives: no styles, links, scripts or pasted page markup.
 * Saved words come back through the cloud, so this runs on the way in and on the way out.
 */
export function cleanHtml(html: string): string {
  if (typeof DOMParser === 'undefined') return html;
  const doc = new DOMParser().parseFromString(`<div>${html}</div>`, 'text/html');
  const root = doc.body.firstElementChild as HTMLElement | null;
  if (!root) return '';
  const walk = (el: Element) => {
    for (const child of Array.from(el.childNodes)) {
      if (child.nodeType === 3) continue;
      if (child.nodeType !== 1) {
        child.remove();
        continue;
      }
      const c = child as HTMLElement;
      const tag = c.tagName;
      if (DROP.has(tag)) {
        c.remove();
        continue;
      }
      if (!KEEP.has(tag)) {
        walk(c);
        c.replaceWith(...Array.from(c.childNodes));
        continue;
      }
      const kind = c.getAttribute('data-ref-kind') as RefKind | null;
      const id = c.getAttribute('data-ref-id');
      const caught = c.getAttribute('data-caught');
      for (const a of Array.from(c.attributes)) c.removeAttribute(a.name);
      if (tag === 'SPAN') {
        if (kind && REF_KINDS.includes(kind) && id) {
          const label = (c.textContent || '').replace(/^@/, '');
          c.replaceWith(doc.createRange().createContextualFragment(refChipHtml({ kind, id, label })));
        } else {
          walk(c);
          c.replaceWith(...Array.from(c.childNodes));
        }
        continue;
      }
      if (tag === 'MARK' && caught && /^[a-z]+$/.test(caught)) {
        c.setAttribute('data-caught', caught);
        c.className = 'mr-caught-mark';
      }
      walk(c);
    }
  };
  walk(root);
  return root.innerHTML;
}

/** The @ links still in the words, in the order they appear. */
export function refsInHtml(root: Element): ReflectionRef[] {
  const out: ReflectionRef[] = [];
  root.querySelectorAll<HTMLElement>('[data-ref-kind]').forEach(el => {
    const kind = el.dataset.refKind as RefKind;
    const id = el.dataset.refId || '';
    if (!REF_KINDS.includes(kind) || !id || out.some(r => r.kind === kind && r.id === id)) return;
    out.push({ kind, id, label: (el.textContent || '').replace(/^@/, '') });
  });
  return out;
}
