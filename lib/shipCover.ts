/**
 * Is a Ship Items member already in one of Randy's own lists? (Randy 2026-12-26: his "Items to ship"
 * Action List list held the 3 items, yet All also showed the Ship Items lists, so they counted twice.)
 *
 * A ship task counts as covered when:
 *  - its own pin key is in Doing Now / the Action List (a lane), in one of his Action List lists (a live
 *    mix, also while a project holds it), or in a project's list; or
 *  - a ship row there names the same item: every distinctive word of the shorter name (2 at least) is
 *    in the other. That catches a sale email or a typed "Ship …" row for the same sold item, and leaves
 *    "Nike Air Max 90" apart from "Nike Air Max 95".
 * Read-only: it never changes his lists.
 */
import type { SourceId, SourceSnapshot, TaskItem } from './types';
import { pinKey, type LaneMap } from './priorityPins';
import { readSaved } from './storage';
import { isShippingTask } from './siteLists';

const STOP = new Set(['the', 'and', 'for', 'with', 'size', 'men', 'mens', "men's", 'women', 'womens', 'new', 'nwt', 'ship', 'shipping', 'sold', 'sale', 'end', 'listing', 'item', 'items', 'order', 'you', 'your', 'made', 'from', 'this']);

/** The item's distinctive words, without "Ship", "You made the sale for", "+ end listing" and the like. */
export function shipNameWords(title: string): Set<string> {
  const name = title
    .toLowerCase()
    .replace(/\+\s*end listing.*$/, '')
    .replace(/^\s*(?:ship(?:ping)?:?|end listing:?|you (?:made (?:a|the) sale(?: for| of)?|sold(?: your)?)|sold:?)\s+/, '');
  return new Set(name.split(/[^a-z0-9']+/).filter((w) => w.length > 2 && !STOP.has(w)));
}

/** Same item: the shorter name (2 distinctive words or more) is wholly inside the longer one. */
export function sameShipItem(a: Set<string>, b: Set<string>): boolean {
  const [short, long] = a.size <= b.size ? [a, b] : [b, a];
  return short.size >= 2 && [...short].every((w) => long.has(w));
}

const PROJECT_KEYS = ['lifehub-focus-now2', 'lifehub-focus-weeks2', 'lifehub-focus-ongoing', 'lifehub-focus-nut2', 'lifehub-focus-marvel-goals'];
type Card = { done?: boolean; lists?: Array<{ tasks?: Array<{ pin?: string; done?: boolean }> }> };

/** Pin keys sitting in an open project's (or focus card's) lists. */
export function projectListPins(): Set<string> {
  const out = new Set<string>();
  for (const k of PROJECT_KEYS)
    for (const c of readSaved<{ items?: Card[] }>(k, {}).items || [])
      if (c && !c.done) for (const l of c.lists || []) for (const t of l.tasks || []) if (t?.pin && !t.done) out.add(t.pin);
  return out;
}

export type ShipCover = (site: SourceId, task: TaskItem) => boolean;

export function makeShipCover(lanes: LaneMap, snapshots: Partial<Record<SourceId, SourceSnapshot>>, held: Set<string> = new Set()): ShipCover {
  const liveMix = (id?: string) => Boolean(id && lanes[`mix:${id}`] && !lanes[`mix:${id}`].gone);
  const mine = new Set<string>(held);
  for (const [k, e] of Object.entries(lanes)) if (e && !k.startsWith('mix:') && !e.doneTitle && (e.lane || liveMix(e.mix))) mine.add(k);
  // Titles of everything on the sites, by pin key.
  const info = new Map<string, { title: string; ship: boolean }>();
  for (const [sid, snap] of Object.entries(snapshots) as Array<[SourceId, SourceSnapshot]>) {
    if (!snap) continue;
    const all = [...snap.tasks, ...snap.tasks.flatMap((t) => t.shippingTasks || []), ...(snap.shelves || []).flatMap((s) => s.items)];
    for (const t of all) {
      const key = pinKey(t.homeSite || sid, t.id);
      if (!info.has(key)) info.set(key, { title: t.title, ship: isShippingTask(t) });
    }
    for (const f of snap.featured || []) {
      const key = pinKey(sid, f.id);
      if (!info.has(key)) info.set(key, { title: f.title, ship: f.briefKind === 'shipping' || /^ship/i.test(f.tag || '') });
    }
  }
  // Ship rows in his lists, by their item words (not lists themselves).
  const rows: Array<{ key: string; words: Set<string> }> = [];
  for (const key of mine) {
    if (/^[^:]+:list:/.test(key)) continue;
    const e = lanes[key];
    const title = e?.title || info.get(key)?.title;
    if (!title) continue;
    const mixName = e?.mix ? lanes[`mix:${e.mix}`]?.name || '' : '';
    // Resale's own ship rows match by key only: two of its sold items can share most of a name.
    if (key.startsWith('resale:') && info.get(key)?.ship) continue;
    const ship = info.get(key)?.ship || /\bship|\bsold\b|\bsale\b/i.test(title) || /ship/i.test(mixName);
    if (ship) rows.push({ key, words: shipNameWords(title) });
  }
  return (site, task) => {
    const key = pinKey(task.homeSite || site, task.id);
    if (mine.has(key)) return true;
    const w = shipNameWords(task.title);
    return rows.some((r) => r.key !== key && sameShipItem(w, r.words));
  };
}

/** A Ship Items list row (it carries its open members) whose every open item is already in his lists. */
export const shipListCovered = (site: SourceId, task: TaskItem, cover: ShipCover) =>
  Boolean(task.shippingTasks?.length) && task.shippingTasks!.every((t) => cover(t.homeSite || site, t));
