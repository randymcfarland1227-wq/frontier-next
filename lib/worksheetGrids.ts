'use client';

/**
 * Saved worksheet grids (Randy, Dec 30): a split or square view is its own item. Saving one keeps its layout
 * (2 or 4), the worksheet in each square and each square's colours, so reopening it brings the same notes back.
 * Once saved, changes on screen keep saving into it, the way worksheets save as you type.
 *
 * Grids live in the worksheets store (`lifehub-worksheets`) as records with `kind: 'grid'`, so the cloud backup
 * already merges them newest-wins per id with no Worker change. Everything that lists worksheets skips them
 * (useWorksheets in lib/worksheets.ts filters them out).
 */

import { useEffect, useState } from 'react';
import { isGridRecord, loadWorksheets, putWorksheets, WORKSHEETS_EVENT } from './worksheets';
import type { PaneTint } from './worksheetPanes';

export type WorksheetGrid = {
  id: string;
  kind: 'grid';
  title: string;
  /** Older code reads every record as a worksheet; an empty body keeps it harmless there. */
  html: '';
  layout: 2 | 4;
  /** Worksheet ids for squares 1–4 ('' = empty square). With layout 2, squares 3 and 4 are kept but hidden. */
  ids: [string, string, string, string];
  tints: [PaneTint, PaneTint, PaneTint, PaneTint];
  created: string;
  at: string;
  gone?: boolean;
};

const four = <T>(arr: unknown, fill: (v: unknown) => T): [T, T, T, T] => [0, 1, 2, 3].map((i) => fill(Array.isArray(arr) ? arr[i] : undefined)) as [T, T, T, T];
const cleanTint = (t: unknown): PaneTint => {
  if (!t || typeof t !== 'object') return {};
  const o = t as PaneTint;
  return { night: typeof o.night === 'string' && o.night ? o.night : undefined, day: typeof o.day === 'string' && o.day ? o.day : undefined };
};

/** Every saved grid that isn't deleted, newest change first. Bad or hand-edited values fall back safely. */
export function loadGrids(): WorksheetGrid[] {
  return Object.values(loadWorksheets() as Record<string, unknown>)
    .filter(isGridRecord)
    .map((raw) => {
      const g = raw as Partial<WorksheetGrid> & { id: string; at: string };
      return {
        id: g.id,
        kind: 'grid' as const,
        title: typeof g.title === 'string' ? g.title : '',
        html: '' as const,
        layout: g.layout === 2 ? (2 as const) : (4 as const),
        ids: four(g.ids, (v) => (typeof v === 'string' ? v : '')),
        tints: four(g.tints, cleanTint),
        created: typeof g.created === 'string' ? g.created : g.at,
        at: g.at,
        gone: g.gone,
      };
    })
    .filter((g) => !g.gone)
    .sort((a, b) => b.at.localeCompare(a.at));
}

export function newGrid(title: string, layout: 2 | 4, ids: string[], tints: PaneTint[]): string {
  const now = new Date().toISOString();
  const id = `wsg-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
  const grid: WorksheetGrid = {
    id, kind: 'grid', title, html: '', layout,
    ids: four(ids, (v) => (typeof v === 'string' ? v : '')),
    tints: four(tints, cleanTint),
    created: now, at: now,
  };
  putWorksheets({ ...loadWorksheets(), [id]: grid as never });
  return id;
}

/** The parts of a grid that the screen can change. */
export type GridShape = Pick<WorksheetGrid, 'layout' | 'ids' | 'tints'>;
const shapeKey = (s: GridShape) => JSON.stringify([s.layout, s.ids, s.tints.map((t) => [t.night || '', t.day || ''])]);

/** Save a grid's new title or new squares. Does nothing for a deleted grid, or when nothing changed. */
export function saveGrid(id: string, patch: Partial<Pick<WorksheetGrid, 'title'> & GridShape>) {
  const all = loadWorksheets() as Record<string, unknown>;
  const prev = all[id] as WorksheetGrid | undefined;
  if (!prev || !isGridRecord(prev) || prev.gone) return;
  const cur = loadGrids().find((g) => g.id === id);
  if (!cur) return;
  const next = { ...cur, ...patch };
  if (next.title === cur.title && shapeKey(next) === shapeKey(cur)) return;
  putWorksheets({ ...all, [id]: { ...next, at: new Date().toISOString() } } as never);
}

/** Delete a grid. Its worksheets stay saved. A `gone` marker keeps another device from bringing it back. */
export function deleteGrid(id: string) {
  const all = loadWorksheets() as Record<string, unknown>;
  const prev = all[id] as WorksheetGrid | undefined;
  if (!prev || !isGridRecord(prev)) return;
  putWorksheets({ ...all, [id]: { ...prev, gone: true, at: new Date().toISOString() } } as never);
}

/** A suggested name: the first worksheet titles in it, or the date. */
export function gridName(titles: string[]): string {
  const named = titles.map((t) => t.trim()).filter(Boolean);
  if (named.length) return named.slice(0, 2).join(' + ') + (named.length > 2 ? ` + ${named.length - 2} more` : '');
  return `Grid · ${new Date().toLocaleDateString([], { month: 'short', day: 'numeric' })}`;
}

export function useWorksheetGrids(): WorksheetGrid[] {
  const [grids, setGrids] = useState<WorksheetGrid[]>(() => loadGrids());
  useEffect(() => {
    const on = () => setGrids(loadGrids());
    window.addEventListener(WORKSHEETS_EVENT, on);
    window.addEventListener('lifehub:synced', on);
    return () => {
      window.removeEventListener(WORKSHEETS_EVENT, on);
      window.removeEventListener('lifehub:synced', on);
    };
  }, []);
  return grids;
}
