/**
 * Combine (2026-11-28): fold projects, Action List lists (e.g. Items to ship), single tasks from any site
 * and site lists into one new project. What was on the Action List leaves it and the new project takes
 * its place there.
 *
 * Deleting a project never loses open work (dissolveProject): lists that came in from another project
 * go back to it, linked tasks go back to the lane they came from, a held Action List list returns to the
 * Action List, and the project's own open tasks become Self tasks.
 */
import { readSaved, writeSaved } from './storage';
import { FOCUS_LIST_EVENT } from './ongoingGoals';
import { stampChanges } from './focusSync';
import { FOCUS_PIN_LISTS, focusCardId } from './focusPins';
import { DECK, PLAN, loadLanes, mixKey, placePin, saveLanes, type Lane } from './priorityPins';
import { addSelfItem } from './adapters/self';
import { addSelfProject } from './selfProjects';
import { linkedWorksheetIds, worksheetLinkPatch } from './worksheets';
import type { Entry, SubList, SubTask } from '../app/components/FocusSection';

type Saved = { scope: string; items: Entry[] };
const load = (key: string) => readSaved<Saved>(key, { scope: '', items: [] });
function save(key: string, next: Entry[]) {
  const saved = load(key);
  writeSaved(key, { ...saved, items: stampChanges(key, saved.items || [], next) });
  window.dispatchEvent(new CustomEvent(FOCUS_LIST_EVENT, { detail: key }));
}
const uid = () => crypto.randomUUID().slice(0, 12);

/** A focus card / project by id, in whichever focus list holds it. */
export function findCard(id: string): { code: string; key: string; card: Entry } | null {
  for (const { code, key } of FOCUS_PIN_LISTS) {
    const card = (load(key).items || []).find((c) => c?.id === id);
    if (card) return { code, key, card };
  }
  return null;
}
function patchCard(id: string, fn: (c: Entry) => Entry) {
  const hit = findCard(id);
  if (!hit) return;
  save(hit.key, (load(hit.key).items || []).map((c) => (c.id === id ? fn(c) : c)));
}
/** Doing Now keys a whole card may be pinned under. */
const cardKeys = (id: string) => FOCUS_PIN_LISTS.map(({ code }) => `self:${focusCardId(code, id)}`);

export type CombinePick =
  | { type: 'card'; id: string }
  | { type: 'pin'; key: string; title: string }
  | { type: 'mix'; id: string; name: string }
  | { type: 'sitelist'; id: string };

/** Make the combined project; returns its id. `title(key)` names a pinned task for its row. */
export function combineIntoProject(name: string, baseId: string, picks: CombinePick[], title: (key: string) => string): string {
  const lanes = loadLanes();
  const cardIds = [baseId, ...picks.flatMap((p) => (p.type === 'card' && p.id !== baseId ? [p.id] : []))];
  const cards = cardIds.map(findCard).filter((x): x is NonNullable<ReturnType<typeof findCard>> => Boolean(x));
  const base = cards[0]?.card;
  // Everything that leaves Doing Now, so the new project can take the first one's place.
  const moved: string[] = [];
  const lists: SubList[] = [];
  const names = new Set<string>();
  const ids = new Set<string>();
  const addList = (l: SubList, prefix: string) => {
    // Keep list ids (so Doing Now pins of its steps can follow it), unless two projects share one.
    if (ids.has(l.id)) l = { ...l, id: uid() };
    ids.add(l.id);
    const nm = names.has(l.name.trim().toLowerCase()) ? `${prefix} · ${l.name}` : l.name;
    names.add(nm.trim().toLowerCase());
    lists.push({ ...l, name: nm });
  };
  const siteLists = new Set<string>();
  const siteTasks = new Set<string>();
  const fin: NonNullable<Entry['fin']> = [];
  const refs: NonNullable<Entry['refs']> = [];
  const notes: string[] = [];
  const worksheetIds: string[] = [];
  for (const { code, card } of cards) {
    for (const l of card.lists || []) addList({ ...l, from: l.from || { code, card: card.id, title: card.title } }, card.title);
    (card.siteLists || []).forEach((x) => siteLists.add(x));
    (card.siteTasks || []).forEach((x) => siteTasks.add(x));
    for (const f of card.fin || []) if (!fin.some((x) => x.key === f.key)) fin.push(f);
    refs.push(...(card.refs || []));
    if (card.note?.trim()) notes.push(cards.length > 1 ? `${card.title}: ${card.note.trim()}` : card.note.trim());
    for (const w of linkedWorksheetIds(card.worksheet, card.worksheets)) if (!worksheetIds.includes(w)) worksheetIds.push(w);
    for (const k of cardKeys(card.id)) if (lanes[k]?.lane) moved.push(k);
  }
  const steps: SubTask[] = [];
  for (const p of picks) {
    if (p.type === 'pin') {
      const lane = lanes[p.key]?.lane || undefined;
      if (lane) moved.push(p.key);
      steps.push({ id: uid(), text: lanes[p.key]?.title || p.title, done: false, pin: p.key, ...(lane === PLAN || lane === DECK ? { wasLane: lane as 'now' | 'next' } : {}) });
    } else if (p.type === 'mix') {
      const members = Object.entries(lanes).filter(([, e]) => e?.mix === p.id);
      members.forEach(([k, e]) => { if (e.lane) moved.push(k); });
      addList({ id: uid(), name: p.name, kind: 'tasks', mix: p.id, tasks: members.map(([k, e]) => ({ id: uid(), text: e.doneTitle || e.title || title(k), done: Boolean(e.doneTitle), pin: k })) }, 'Action List');
    } else if (p.type === 'sitelist') siteLists.add(p.id);
  }
  if (steps.length) addList({ id: uid(), name: 'Tasks', kind: 'tasks', tasks: steps }, 'Combined');

  // Where the new project goes: the Action List if anything came off it (at the first one's spot), else On Deck.
  const order = (k: string) => lanes[k]?.order ?? 0;
  const inPlan = moved.filter((k) => lanes[k]?.lane === PLAN).sort((a, b) => order(a) - order(b));
  const lane: Lane | null = inPlan.length ? PLAN : moved.some((k) => lanes[k]?.lane === DECK) ? DECK : null;
  const gone = new Set(moved);
  const after = inPlan.length
    ? Object.entries(lanes).filter(([k, e]) => e?.lane === PLAN && !gone.has(k) && e.order > order(inPlan[0])).sort(([, a], [, b]) => a.order - b.order)[0]?.[0]
    : undefined;

  const id = addSelfProject(name, notes.join('\n\n'), base?.why || '', '', base?.site || 'self', {
    kind: 'project', lists, siteLists: [...siteLists], siteTasks: [...siteTasks], fin, refs, ...worksheetLinkPatch(worksheetIds),
    combinedFrom: cards.map((c) => c.card.id),
  });

  // The old projects are emptied and marked done (continued as the new one); their lists can come back on delete.
  for (const { card } of cards) {
    const was = cardKeys(card.id).map((k) => lanes[k]?.lane).find(Boolean);
    patchCard(card.id, (c) => ({ ...c, lists: [], siteLists: [], siteTasks: [], fin: [], refs: [], done: true, continuedAs: id, combinedLane: was === PLAN || was === DECK ? (was as 'now' | 'next') : undefined }));
  }

  const map = loadLanes();
  const at = new Date().toISOString();
  for (const k of moved) if (map[k]) map[k] = { ...map[k], lane: null, at };
  // Steps / lists of the old projects pinned on Doing Now follow them into the new project.
  remapFocusPins(map, new Map(cards.map(({ code, card }) => [`${code}:${card.id}`, `n:${id}`])), new Set(lists.map((l) => l.id)), at);
  for (const p of picks) if (p.type === 'mix' && map[mixKey(p.id)]) map[mixKey(p.id)] = { ...map[mixKey(p.id)], heldBy: id, at };
  saveLanes(map);
  if (lane) placePin(`self:${focusCardId('n', id)}`, lane, after);
  return id;
}

/** Move `self:flist|ftask:<code>:<card>:<list>…` pins from one card to another (lists in `keep` only). */
function remapFocusPins(map: ReturnType<typeof loadLanes>, cards: Map<string, string>, keep: Set<string>, at: string) {
  for (const [k, e] of Object.entries(map)) {
    const m = /^self:(flist|ftask):([nwo]):([^:]+):([^:]+)(.*)$/.exec(k);
    const to = m && cards.get(`${m[2]}:${m[3]}`);
    if (!m || !to || !keep.has(m[4]) || !e?.lane) continue;
    const nk = `self:${m[1]}:${to}:${m[4]}${m[5]}`;
    map[nk] = { ...e, at };
    map[k] = { ...e, lane: null, at };
  }
}

/**
 * A held Action List list (e.g. Items to ship) must always have a home. If its project was carried
 * forward (continuedAs), it follows to the open successor and shows there as a list; if the project is
 * finished or gone, it goes back to the Action List. Safe to run often: saves only when something moved.
 */
export function healHeldMixes(title: (key: string) => string = (k) => k) {
  const map = loadLanes();
  const at = new Date().toISOString();
  let changed = false;
  const back: string[] = [];
  for (const [mk, mix] of Object.entries(map)) {
    if (!mk.startsWith('mix:') || !mix?.heldBy || mix.gone) continue;
    const id = mk.slice(4);
    let hit = findCard(mix.heldBy);
    for (let hops = 0; hit && hit.card.done && hit.card.continuedAs && hops < 10; hops++) hit = findCard(hit.card.continuedAs);
    if (hit && !hit.card.done) {
      const holder = hit.card;
      if (holder.id === mix.heldBy && (holder.lists || []).some((l) => l.mix === id)) continue;
      map[mk] = { ...mix, heldBy: holder.id, at };
      changed = true;
      if (!(holder.lists || []).some((l) => l.mix === id)) {
        const members = Object.entries(map).filter(([, e]) => e?.mix === id);
        for (const [k, e] of members) if (e.lane) map[k] = { ...e, lane: null, at };
        const list: SubList = { id: uid(), name: mix.name || 'Items to ship', kind: 'tasks', mix: id, tasks: members.map(([k, e]) => ({ id: uid(), text: e.doneTitle || e.title || title(k), done: Boolean(e.doneTitle), pin: k })) };
        patchCard(holder.id, (c) => ({ ...c, lists: [...(c.lists || []), list] }));
      }
      continue;
    }
    // No open project holds it any more: back on the Action List.
    map[mk] = { ...mix, heldBy: undefined, at };
    changed = true;
    for (const [k, e] of Object.entries(map)) if (e?.mix === id && !e.doneTitle && !e.lane) back.push(k);
  }
  if (!changed) return;
  saveLanes(map);
  for (const k of back) placePin(k, PLAN);
}

/** A held Action List list goes back to the Action List (project done or deleted). */
export function releaseMixes(lists: SubList[] | undefined) {
  const ids = (lists || []).flatMap((l) => (l.mix ? [l.mix] : []));
  if (!ids.length) return;
  const map = loadLanes();
  const at = new Date().toISOString();
  const back: string[] = [];
  for (const id of ids) {
    if (map[mixKey(id)]) map[mixKey(id)] = { ...map[mixKey(id)], heldBy: undefined, at };
    for (const [k, e] of Object.entries(map)) if (e?.mix === id && !e.doneTitle && !e.lane) back.push(k);
  }
  saveLanes(map);
  for (const k of back) placePin(k, PLAN);
}

/**
 * Run after a project is deleted: nothing open is lost. Lists from a combined project go back to it
 * (reopened), held lists back to the Action List, linked tasks back to their lane, and the rest of its
 * open tasks (and any notes) become Self tasks. Returns how many Self tasks it made.
 */
export function dissolveProject(item: Entry): number {
  releaseMixes(item.lists);
  const homeless: Array<{ l: SubList; t: SubTask }> = [];
  const notes: string[] = [];
  const back = new Map<string, SubList[]>();
  for (const l of item.lists || []) {
    if (l.mix) continue;
    if (l.from && findCard(l.from.card)) {
      back.set(l.from.card, [...(back.get(l.from.card) || []), { ...l, from: undefined }]);
      continue;
    }
    if (l.kind === 'habits') continue;
    if (l.kind === 'notes') { notes.push(...l.tasks.map((t) => t.text).filter(Boolean)); continue; }
    for (const t of l.tasks) {
      if (t.done || t.fin) continue;
      if (t.pin) { if (t.wasLane) placePin(t.pin, t.wasLane); continue; }
      homeless.push({ l, t });
    }
  }
  const hereCode = findCard(item.id)?.code || 'n';
  for (const [cardId, lists] of back) {
    const home = findCard(cardId);
    if (home) {
      const map = loadLanes();
      remapFocusPins(map, new Map([[`${hereCode}:${item.id}`, `${home.code}:${cardId}`]]), new Set(lists.map((l) => l.id)), new Date().toISOString());
      saveLanes(map);
    }
    patchCard(cardId, (c) => ({ ...c, lists: [...(c.lists || []), ...lists] }));
  }
  // Projects folded into this one reopen, back in the Doing Now lane they had (if any).
  for (const id of new Set([...(item.combinedFrom || []), ...back.keys()])) {
    const hit = findCard(id);
    if (!hit || hit.card.continuedAs !== item.id) continue;
    const was = hit.card.combinedLane;
    patchCard(id, (c) => ({ ...c, done: false, continuedAs: undefined, combinedLane: undefined }));
    if (was) placePin(`self:${focusCardId(hit.code, id)}`, was);
  }
  for (const { l, t } of homeless) {
    addSelfItem(t.text, [t.note, `From the project “${item.title}” · ${l.name}`].filter(Boolean).join('\n'), t.due ? { due: t.due } : undefined);
  }
  if (notes.length) addSelfItem(`Notes from “${item.title}”`, notes.join('\n'));
  return homeless.length + (notes.length ? 1 : 0);
}

/**
 * Link into an existing project (2026-11-28): whatever goes into a project leaves the Action List / On Deck.
 * It only goes back there if it is added back by hand (or the project is deleted, see dissolveProject).
 */

/** Take one Doing Now key off its lane; returns the lane it was in (for the task's `wasLane`). */
export function takeOffActionList(key: string): 'now' | 'next' | undefined {
  const map = loadLanes();
  const was = map[key]?.lane;
  if (!was) return undefined;
  map[key] = { ...map[key], lane: null, at: new Date().toISOString() };
  saveLanes(map);
  return was === PLAN || was === DECK ? (was as 'now' | 'next') : undefined;
}

/** Lists in other open projects that can be moved into `exceptId`. */
export function projectLists(exceptId: string): Array<{ card: string; code: string; title: string; list: SubList }> {
  const out: Array<{ card: string; code: string; title: string; list: SubList }> = [];
  for (const { code, key } of FOCUS_PIN_LISTS) {
    for (const c of load(key).items || []) {
      if (!c || c.id === exceptId || c.done) continue;
      for (const l of c.lists || []) if (l.kind !== 'habits') out.push({ card: c.id, code, title: c.title, list: l });
    }
  }
  return out;
}

/** An Action List list (e.g. Items to ship) becomes a list in project `targetId`; its rows leave the lanes. */
export function mixIntoProject(targetId: string, mixId: string, name: string, title: (key: string) => string): SubList {
  const map = loadLanes();
  const at = new Date().toISOString();
  const members = Object.entries(map).filter(([, e]) => e?.mix === mixId);
  for (const [k, e] of members) if (e.lane) map[k] = { ...e, lane: null, at };
  if (map[mixKey(mixId)]) map[mixKey(mixId)] = { ...map[mixKey(mixId)], heldBy: targetId, at };
  saveLanes(map);
  return { id: uid(), name, kind: 'tasks', mix: mixId, tasks: members.map(([k, e]) => ({ id: uid(), text: e.doneTitle || e.title || title(k), done: Boolean(e.doneTitle), pin: k })) };
}

/**
 * Move one list out of another project (it can go back there if the target is deleted). Save the target
 * first, then call `finish()`: both projects can sit in the same saved list, so the order matters.
 */
export function moveListIntoProject(fromCard: string, listId: string): { list: SubList; finish: () => void } | null {
  const src = findCard(fromCard);
  const l = src?.card.lists?.find((x) => x.id === listId);
  if (!src || !l) return null;
  const finish = () => {
    patchCard(fromCard, (c) => ({ ...c, lists: (c.lists || []).filter((x) => x.id !== listId) }));
    // Its Doing Now pins (the list or its steps) come off the lanes.
    const map = loadLanes();
    const at = new Date().toISOString();
    const pre = [`self:flist:${src.code}:${fromCard}:${listId}`, `self:ftask:${src.code}:${fromCard}:${listId}:`];
    for (const [k, e] of Object.entries(map)) if (e?.lane && (k === pre[0] || k.startsWith(pre[1]))) map[k] = { ...e, lane: null, at };
    saveLanes(map);
  };
  return { list: { ...l, from: l.from || { code: src.code, card: fromCard, title: src.card.title } }, finish };
}

/** Open projects a list can be moved to (not `exceptId`). */
export function openProjects(exceptId: string): Array<{ id: string; code: string; title: string }> {
  const out: Array<{ id: string; code: string; title: string }> = [];
  for (const { code, key } of FOCUS_PIN_LISTS) {
    for (const c of load(key).items || []) if (c && c.id !== exceptId && !c.done && c.title) out.push({ id: c.id, code, title: c.title });
  }
  return out;
}

/**
 * Move a list to another project, or to a new one (`to` null + `name`). Take it off the source project
 * first (the caller saves that), then call this. Doing Now pins of the list and its steps follow it.
 * Returns the project it landed in.
 */
export function sendListToProject(fromId: string, fromCode: string, list: SubList, to: string | null, name = ''): string | null {
  let target = to ? findCard(to) : null;
  if (to && !target) return null;
  const moved: SubList = { ...list, from: undefined };
  let id = to || '';
  if (target) patchCard(target.card.id, (c) => ({ ...c, lists: [...(c.lists || []), moved] }));
  else {
    id = addSelfProject(name.trim() || list.name, '', '', '', 'self', { kind: 'project', lists: [moved] });
    target = findCard(id);
  }
  const map = loadLanes();
  remapFocusPins(map, new Map([[`${fromCode}:${fromId}`, `${target?.code || 'n'}:${id}`]]), new Set([list.id]), new Date().toISOString());
  saveLanes(map);
  return id;
}

/** Open projects and their task lists, for picking where a calendar event goes. */
export function eventTargetLists(): Array<{ id: string; title: string; lists: Array<{ id: string; name: string }> }> {
  const out: Array<{ id: string; title: string; lists: Array<{ id: string; name: string }> }> = [];
  for (const { key } of FOCUS_PIN_LISTS) {
    for (const c of load(key).items || []) {
      if (!c || c.done || !c.title) continue;
      const lists = (c.lists || []).filter((l) => l.kind !== 'notes' && l.kind !== 'habits' && !l.auto).map((l) => ({ id: l.id, name: l.name }));
      if (lists.length) out.push({ id: c.id, title: c.title, lists });
    }
  }
  return out;
}

/** Where a calendar event is linked: "Project › List" for each list holding it. */
export function eventListLinks(eventId: string): Array<{ card: string; list: string; label: string }> {
  const out: Array<{ card: string; list: string; label: string }> = [];
  for (const { key } of FOCUS_PIN_LISTS) {
    for (const c of load(key).items || []) {
      for (const l of c?.lists || []) if (l.tasks?.some((t) => t.cal?.id === eventId)) out.push({ card: c.id, list: l.id, label: `${c.title} › ${l.name}` });
    }
  }
  return out;
}

/** Put a calendar event into a project's list as a step (dated the event's day). Already there: no change. */
export function linkEventToList(cardId: string, listId: string, ev: { id: string; title: string; start: string; allDay?: boolean }): boolean {
  const hit = findCard(cardId);
  const list = hit?.card.lists?.find((l) => l.id === listId);
  if (!hit || !list || list.tasks.some((t) => t.cal?.id === ev.id)) return false;
  const row: SubTask = { id: uid(), text: ev.title, done: false, due: ev.start.slice(0, 10), cal: { id: ev.id, start: ev.start, ...(ev.allDay ? { allDay: true } : {}) } };
  patchCard(cardId, (c) => ({ ...c, lists: (c.lists || []).map((l) => (l.id === listId ? { ...l, tasks: [...l.tasks, row] } : l)) }));
  return true;
}

/** Put a new step in a project's list (e.g. a Needs-you finding made into a task). Its details go in the step's pop-out note. */
export function addStepToList(cardId: string, listId: string, text: string, note?: string): boolean {
  const hit = findCard(cardId);
  const list = hit?.card.lists?.find((l) => l.id === listId);
  if (!hit || !list || !text.trim()) return false;
  const row: SubTask = { id: uid(), text: text.trim(), done: false, ...(note?.trim() ? { note: note.trim() } : {}) };
  patchCard(cardId, (c) => ({ ...c, lists: (c.lists || []).map((l) => (l.id === listId ? { ...l, tasks: [...l.tasks, row] } : l)) }));
  return true;
}

/** Take a calendar event back out of one list. */
export function unlinkEventFromList(cardId: string, listId: string, eventId: string) {
  patchCard(cardId, (c) => ({ ...c, lists: (c.lists || []).map((l) => (l.id === listId ? { ...l, tasks: l.tasks.filter((t) => t.cal?.id !== eventId) } : l)) }));
}
