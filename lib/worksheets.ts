'use client';

/**
 * Worksheets (Today › Worksheet): scratch documents with a title and rich text, like a quick Google Doc.
 * Stored per id with a timestamp so cloud sync merges them newest-wins (lib/syncState.ts `worksheets`).
 * Deleting leaves a `gone` tombstone so another device doesn't bring it back.
 */

import { useEffect, useState } from 'react';
import { readSaved, writeSaved } from './storage';
import type { SheetData } from './sheetFormula';

export const WORKSHEETS_KEY = 'lifehub-worksheets';
export const WORKSHEETS_EVENT = 'lifehub:worksheets';

export type Worksheet = {
  id: string;
  title: string;
  /** Sanitized HTML from the editor */
  html: string;
  /** Sheet view: grid cells as typed (formulas start with =); missing on older worksheets */
  sheet?: SheetData;
  /** Which side was open last: the notes or the sheet */
  view?: 'notes' | 'sheet';
  created: string;
  at: string;
  gone?: boolean;
};
export type WorksheetStore = Record<string, Worksheet>;

/** Every worksheet linked to a task or project: the first one (`worksheet`, kept for older data) then the rest, no repeats. */
export function linkedWorksheetIds(one?: string, many?: string[]): string[] {
  const out: string[] = [];
  for (const id of [one, ...(many || [])]) if (id && !out.includes(id)) out.push(id);
  return out;
}

/** The fields to save for a list of linked worksheets: `worksheet` = first (older code reads it), `worksheets` = all. */
export function worksheetLinkPatch(ids: string[]): { worksheet: string | undefined; worksheets: string[] | undefined } {
  return { worksheet: ids[0], worksheets: ids.length ? ids : undefined };
}

export const loadWorksheets = (): WorksheetStore => readSaved<WorksheetStore>(WORKSHEETS_KEY, {});

/** Saved grids (lib/worksheetGrids.ts) share this store as `kind: 'grid'` records; worksheet lists skip them. */
export const isGridRecord = (x: unknown): boolean => Boolean(x && typeof x === 'object' && (x as { kind?: unknown }).kind === 'grid');
const sheetsOnly = (s: WorksheetStore): WorksheetStore => {
  const out: WorksheetStore = {};
  for (const [k, v] of Object.entries(s)) if (!isGridRecord(v)) out[k] = v;
  return out;
};

export function putWorksheets(next: WorksheetStore) {
  writeSaved(WORKSHEETS_KEY, next);
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(WORKSHEETS_EVENT));
}

export function newWorksheet(title = ''): string {
  const now = new Date().toISOString();
  const id = `ws-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
  putWorksheets({ ...loadWorksheets(), [id]: { id, title, html: '', created: now, at: now } });
  return id;
}

export function saveWorksheet(id: string, patch: Partial<Pick<Worksheet, 'title' | 'html' | 'sheet' | 'view'>>) {
  const s = loadWorksheets();
  const prev = s[id];
  if (!prev || prev.gone || isGridRecord(prev)) return;
  putWorksheets({ ...s, [id]: { ...prev, ...patch, at: new Date().toISOString() } });
}

export function deleteWorksheet(id: string) {
  const s = loadWorksheets();
  if (!s[id]) return;
  putWorksheets({ ...s, [id]: { ...s[id], html: '', sheet: undefined, gone: true, at: new Date().toISOString() } });
}

/** Worksheet documents only (saved grids left out). */
export function useWorksheets(): WorksheetStore {
  const [store, setStore] = useState<WorksheetStore>(() => sheetsOnly(loadWorksheets()));
  useEffect(() => {
    const on = () => setStore(sheetsOnly(loadWorksheets()));
    window.addEventListener(WORKSHEETS_EVENT, on);
    window.addEventListener('lifehub:synced', on);
    return () => {
      window.removeEventListener(WORKSHEETS_EVENT, on);
      window.removeEventListener('lifehub:synced', on);
    };
  }, []);
  return store;
}

/** Keep formatting tags; drop scripts, embeds, event handlers and javascript: links (pasted HTML can carry them). */
export function cleanHtml(html: string): string {
  if (typeof DOMParser === 'undefined') return html;
  const doc = new DOMParser().parseFromString(`<div>${html}</div>`, 'text/html');
  const root = doc.body.firstElementChild as HTMLElement | null;
  if (!root) return '';
  root.querySelectorAll('script,style,iframe,object,embed,link,meta,form,input,button,textarea,select').forEach((n) => n.remove());
  root.querySelectorAll('*').forEach((el) => {
    for (const a of [...el.attributes]) {
      const n = a.name.toLowerCase();
      if (n.startsWith('on')) el.removeAttribute(a.name);
      else if ((n === 'href' || n === 'src') && /^\s*javascript:/i.test(a.value)) el.removeAttribute(a.name);
    }
  });
  return root.innerHTML;
}

/** Open one worksheet in Home › Worksheet (switches the tab and scrolls to it). */
export const OPEN_WORKSHEET_EVENT = 'lifehub:open-worksheet';
export function openWorksheet(id: string) {
  writeSaved('sk-worksheet-open', id);
  window.dispatchEvent(new CustomEvent(OPEN_WORKSHEET_EVENT, { detail: id }));
  window.dispatchEvent(new CustomEvent('sk:reveal', { detail: 'worksheet' }));
  requestAnimationFrame(() => document.getElementById('sk-brief')?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
}
