'use client';

/**
 * Today › Worksheet squares (Randy, Dec 26): show 1, 2 (clean left/right split) or 4 (clean 2×2 square)
 * worksheets at once (− / + zoom scales the text inside the same boxes; the boxes never change size). Each square holds a new or saved worksheet and has its own background, picked
 * separately for night and for day. Square 1 is the worksheet in `sk-worksheet-open` (what tasks' "Open ↗"
 * sets); squares 2–4, the layout and the colours are this device's (`sk-worksheet-panes`).
 */

import { readSaved, writeSaved } from './storage';

export type PaneLayout = 1 | 2 | 4;
/** A square's background: one tint id for night, one for day. Missing = the current look. */
export type PaneTint = { night?: string; day?: string };
export type PanesState = {
  layout: PaneLayout;
  /** Worksheet ids for squares 2, 3 and 4 ('' = empty). Square 1 lives in `sk-worksheet-open`. */
  more: [string, string, string];
  tints: [PaneTint, PaneTint, PaneTint, PaneTint];
  /** The square the toolbar, the list and "New worksheet" act on (0–3). */
  active: number;
  /** Split / square zoom: text size inside the squares (1 = normal). The squares themselves never change size. */
  zoom?: number;
  /** The saved grid on screen (lib/worksheetGrids.ts), if any. Unset = an unsaved grid, kept only on this device. */
  grid?: string;
};

/** Zoom steps for the split and square views (− / +). */
export const ZOOMS = [0.6, 0.7, 0.8, 0.9, 1, 1.15, 1.3, 1.5, 1.75, 2];
export const zoomStep = (z: number | undefined, dir: -1 | 1): number => {
  const i = ZOOMS.indexOf(ZOOMS.includes(z ?? 1) ? (z ?? 1) : 1);
  return ZOOMS[Math.max(0, Math.min(ZOOMS.length - 1, i + dir))];
};

export type Tint = { id: string; name: string; color: string; ink?: string };

/** Night backgrounds. "Black" is the editor's own colour today, so it's stored as no tint. */
export const NIGHT_TINTS: Tint[] = [
  { id: '', name: 'Black (current)', color: '#110e1b' },
  { id: 'purple', name: 'Deep purple', color: '#241338' },
  { id: 'brown', name: 'Brown', color: '#2b1d15' },
  { id: 'navy', name: 'Midnight blue', color: '#0f1a33' },
  { id: 'forest', name: 'Forest', color: '#10241b' },
  { id: 'wine', name: 'Wine', color: '#30121e' },
  { id: 'plum', name: 'Plum', color: '#2a1430' },
  { id: 'slate', name: 'Slate', color: '#1b222b' },
];

/** Day backgrounds. "Paper" is the editor's own colour today. */
export const DAY_TINTS: Tint[] = [
  { id: '', name: 'Paper (current)', color: '#fbf8f1' },
  { id: 'cream', name: 'Cream', color: '#fbf1dc' },
  { id: 'blush', name: 'Blush', color: '#fbe6ea' },
  { id: 'mint', name: 'Mint', color: '#e3f4ea' },
  { id: 'sky', name: 'Sky', color: '#e2eefb' },
  { id: 'lavender', name: 'Lavender', color: '#ece7fb' },
  { id: 'sand', name: 'Sand', color: '#f1e8da' },
  { id: 'stone', name: 'Stone', color: '#eaecef' },
];

export const tintOf = (list: Tint[], id?: string): Tint => list.find((t) => t.id === (id || '')) || list[0];

const EMPTY: PanesState = { layout: 1, more: ['', '', ''], tints: [{}, {}, {}, {}], active: 0 };

/** Read and repair the saved state (older or hand-edited values fall back to the defaults). */
export function readPanes(): PanesState {
  const s = readSaved<Partial<PanesState>>('sk-worksheet-panes', {});
  const layout: PaneLayout = s.layout === 2 || s.layout === 4 ? s.layout : 1;
  const more = [0, 1, 2].map((i) => (typeof s.more?.[i] === 'string' ? s.more[i] : '')) as PanesState['more'];
  const tints = [0, 1, 2, 3].map((i) => {
    const t = s.tints?.[i];
    return t && typeof t === 'object' ? { night: t.night || undefined, day: t.day || undefined } : {};
  }) as PanesState['tints'];
  const active = typeof s.active === 'number' && s.active >= 0 && s.active < layout ? s.active : 0;
  const zoom = typeof s.zoom === 'number' && ZOOMS.includes(s.zoom) ? s.zoom : 1;
  const grid = layout > 1 && typeof s.grid === 'string' && s.grid ? s.grid : undefined;
  return { ...EMPTY, layout, more, tints, active, zoom, grid };
}

export const savePanes = (s: PanesState) => writeSaved('sk-worksheet-panes', s);

/** All four squares' worksheet ids, square 1 first. */
export const paneIds = (first: string, s: PanesState): string[] => [first, ...s.more];

/**
 * Put a worksheet in a square. If it's already showing in another visible square, the two squares
 * trade places, and a hidden square holding it lets it go (one worksheet never sits in two squares, where
 * two editors would overwrite each other).
 * Returns the new ids, square 1 first.
 */
export function placeIn(ids: string[], square: number, id: string, layout: PaneLayout): string[] {
  const out = [...ids];
  const at = out.findIndex((x, i) => x === id && i < layout);
  if (at === square) return out;
  if (at >= 0) out[at] = out[square];
  // A hidden square holding the same worksheet lets it go, so switching back to four never shows it twice.
  out.forEach((x, i) => { if (x === id && i !== at && i >= layout) out[i] = ''; });
  out[square] = id;
  return out;
}

/**
 * Going from one worksheet to a split or square starts a fresh, unsaved grid (Randy, Dec 30): the worksheet on
 * screen goes in square 1 and the other squares start empty, instead of bringing back the last grid's worksheets.
 * Saved grids reopen from the Grids list.
 */
export function freshGrid(first: string, s: PanesState, layout: PaneLayout): { ids: string[]; state: PanesState } {
  return { ids: [first, '', '', ''], state: { ...s, layout, active: 0, more: ['', '', ''], grid: undefined } };
}

/**
 * Changing the layout keeps the square you're on. If that square is empty and another showing square has a
 * worksheet, that worksheet is kept instead (Randy, Dec 30: clear every square but one, go back to one, and that
 * one stays). A kept square that would be hidden moves into square 1, with its colour. `filled` says whether an id
 * is a live worksheet (default: any id).
 */
export function relayout(ids: string[], s: PanesState, layout: PaneLayout, filled: (id: string) => boolean = Boolean): { ids: string[]; state: PanesState } {
  const shown = ids.slice(0, s.layout);
  const keep = filled(ids[s.active] || '') ? s.active : Math.max(0, shown.findIndex((id) => filled(id || '')));
  const at = shown.some((id) => filled(id || '')) ? keep : s.active;
  if (at < layout) return { ids, state: { ...s, layout, active: at } };
  const out = [...ids];
  [out[0], out[at]] = [out[at], out[0]];
  const tints = [...s.tints] as PanesState['tints'];
  [tints[0], tints[at]] = [tints[at], tints[0]];
  return { ids: out, state: { ...s, layout, active: 0, tints } };
}
