/**
 * Why › Being: reflections that come round on an interval (weekly "Next Step Awareness Review", etc.).
 * One synced map, newest wins per key (lib/syncState.ts `being`):
 *   item:<id>   – a reflection: title, how often, its questions
 *   entry:<id>  – one sitting: which item, the date, the questions as they were asked, the answers
 * Removing something writes `gone: true` so the delete reaches other devices.
 */
import { useEffect, useState } from 'react';
import { readSaved, writeSaved } from './storage';

export const BEING_KEY = 'lifehub-being';
export const BEING_EVENT = 'lifehub:being';

export type BeingEvery = 'daily' | 'weekly' | 'biweekly' | 'monthly' | 'quarterly' | 'yearly' | 'any';
export const EVERY_LABEL: Record<BeingEvery, string> = {
  daily: 'Daily',
  weekly: 'Weekly',
  biweekly: 'Every 2 weeks',
  monthly: 'Monthly',
  quarterly: 'Quarterly',
  yearly: 'Yearly',
  any: 'Whenever',
};
const EVERY_DAYS: Record<BeingEvery, number> = { daily: 1, weekly: 7, biweekly: 14, monthly: 30, quarterly: 91, yearly: 365, any: 0 };

export type BeingItem = { kind: 'item'; id: string; title: string; every: BeingEvery; questions: string[]; note?: string; created: string; at: string; gone?: boolean };
export type BeingEntry = { kind: 'entry'; id: string; item: string; date: string; questions: string[]; answers: string[]; at: string; gone?: boolean };
/** Why › Logs "Overview": a big step-back (a long talk with an agent, a deep think) — the write-up plus the findings it landed on. */
export type BeingOverview = { kind: 'overview'; id: string; title: string; date: string; text: string; findings: string[]; questions?: string[]; transcript?: string; source?: string; at: string; gone?: boolean };
type Store = Record<string, (BeingItem | BeingEntry | BeingOverview) & { at: string }>;

function load(): Store {
  const s = readSaved<Store>(BEING_KEY, {});
  return s && typeof s === 'object' ? s : {};
}

function put(key: string, value: BeingItem | BeingEntry | BeingOverview) {
  const s = load();
  s[key] = { ...value, at: new Date().toISOString() };
  writeSaved(BEING_KEY, s);
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(BEING_EVENT));
}

export const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
export const todayIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export function useBeing() {
  const [s, set] = useState<Store>(() => load());
  useEffect(() => {
    const reload = () => set(load());
    window.addEventListener(BEING_EVENT, reload);
    window.addEventListener('lifehub:synced', reload);
    return () => {
      window.removeEventListener(BEING_EVENT, reload);
      window.removeEventListener('lifehub:synced', reload);
    };
  }, []);
  const all = Object.values(s).filter((v) => v && !v.gone);
  const items = all.filter((v): v is BeingItem => v.kind === 'item').sort((a, b) => a.created.localeCompare(b.created));
  const entries = all.filter((v): v is BeingEntry => v.kind === 'entry').sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
  const overviews = all.filter((v): v is BeingOverview => v.kind === 'overview').sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
  return { items, entries, overviews };
}

export function newOverview(date = todayIso()): BeingOverview {
  return { kind: 'overview', id: newId(), title: '', date, text: '', findings: [], at: '' };
}

export function saveOverview(o: BeingOverview) {
  put(`overview:${o.id}`, o);
}

export function removeOverview(o: BeingOverview) {
  put(`overview:${o.id}`, { ...o, gone: true });
}

export function saveItem(item: Omit<BeingItem, 'kind' | 'at' | 'id' | 'created'> & { id?: string; created?: string }): string {
  const id = item.id || newId();
  put(`item:${id}`, { ...item, kind: 'item', id, created: item.created || new Date().toISOString(), at: '' });
  return id;
}

export function removeItem(item: BeingItem, entries: BeingEntry[]) {
  for (const e of entries) if (e.item === item.id) put(`entry:${e.id}`, { ...e, gone: true });
  put(`item:${item.id}`, { ...item, gone: true });
}

export function startEntry(item: BeingItem, date = todayIso()): string {
  const id = newId();
  put(`entry:${id}`, { kind: 'entry', id, item: item.id, date, questions: [...item.questions], answers: item.questions.map(() => ''), at: '' });
  return id;
}

export function saveEntry(entry: BeingEntry) {
  put(`entry:${entry.id}`, entry);
}

export function removeEntry(entry: BeingEntry) {
  put(`entry:${entry.id}`, { ...entry, gone: true });
}

/** "Due" when the last sitting is at least one interval old (or there's never been one). */
export function dueState(item: BeingItem, last?: BeingEntry): 'due' | 'done' | 'free' {
  const days = EVERY_DAYS[item.every];
  if (!days) return 'free';
  if (!last) return 'due';
  const gap = (Date.parse(todayIso()) - Date.parse(last.date)) / 86400000;
  return gap >= days ? 'due' : 'done';
}

export function prettyDate(iso: string) {
  const d = new Date(`${iso}T12:00:00`);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
}

/** A question that starts with "## " is a section heading: shown as a title, no answer box. */
export const HEADING = '## ';
export const isHeading = (q: string) => q.startsWith(HEADING);
export const headingText = (q: string) => q.slice(HEADING.length);
export const questionCount = (qs: string[]) => qs.filter((q) => !isHeading(q)).length;

/** Starting points taken from Randy's TickTick reviews. */
export const STARTERS: Pick<BeingItem, 'title' | 'every' | 'questions' | 'note'>[] = [
  {
    title: 'Next Step Awareness',
    every: 'weekly',
    note: 'Open the next-step guide, choose one active outcome, and identify one concrete physical move.',
    questions: [
      'Which active outcome am I choosing this week?',
      'What is one concrete physical move toward it?',
      'Is that move (and only that move) in Next Step Actions? What got in the way, if anything?',
    ],
  },
  {
    title: 'Life Path & Active Project Direction',
    every: 'weekly',
    note: 'Keep outcomes here or in Routine Hub. Schedule only the next physical action.',
    questions: [
      '## Short term',
      'What do I want?',
      'What immediate problem does it solve?',
      'What method or milestone gets me there?',
      'Why am I doing it?',
      '## Growth strategy',
      'Choose one pattern or habit to change.',
      'Identify its trigger.',
      'Define one replacement response and its next physical action.',
      '## Long term',
      'Spiritual fulfillment and alignment through concrete actions',
      'Move beyond stabilization toward fulfillment-based actions',
      'Define what lasting stability looks like and choose the next milestone',
    ],
  },
];
