"use client";
import { LATER_SHELF } from "../../lib/scheduled";
import { healHeldMixes } from "../../lib/combineProjects";
import { addSelfProject, openProject } from "../../lib/selfProjects";

import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent, type ReactNode } from "react";
import { Dialog } from "../sticker/Dialog";
import { readSaved, writeSaved } from "../../lib/storage";
import { tagTone } from "../../lib/tagTone";
import type { FeaturedItem, SourceId, SourceSnapshot } from "../../lib/types";
import { SOURCE_IDS, sourceById } from "../../lib/sources";
import {
  DECK,
  PLAN,
  OPEN_TASK_EVENT,
  LINK_PARENT_EVENT,
  linkSubtask,
  linkedChildren,
  openTaskPanel,
  arrangeDeck,
  deckSlotKey,
  openBefore,
  pinKey,
  placePin,
  setDeckSlot,
  updatePinDetails,
  unpin,
  liveMixes,
  groupSteps,
  OPEN_MIX_EVENT,
  createMix,
  addToMix,
  leaveMix,
  autoShipMix,
  doneInMix,
  renameMix,
  endMix,
  orderMix,
  moveWithin,
  usePriorityPins,
  loadLanes,
  saveLanes,
  type Lane,
  type BeforeStep,
  PIN_DRAG_TYPE,
} from "../../lib/priorityPins";
import {
  byLevel,
  criticalKeys,
  useFeaturedLevels,
} from "../../lib/featuredLevels";
import { SiteIcon } from "./SiteIcon";
import { PriorityPanel, type PriorityItem } from "./PriorityPanel";
import { useFinLinker } from "./FocusCards";
import { lockState, useHabitCounts, type LockState } from "../../lib/locks";
import { loadLedger } from "../../lib/completions";
import { taskDone } from "../../lib/locks";
import { SearchPick } from "../sticker/SearchPick";
import { LINKED_SHELF } from "../../lib/linkedSubtasks";
import { DayMenu } from "./DayMenu";
import { isHabitTask, logTickTick } from "../../lib/ticktickLog";
import { REFRESH_EVENT } from "../../lib/syncNow";
import { MenuRow } from "./RowMenu";
import { countdown, fromDayKey, money, type BillDue } from "../../lib/schedule";
import { Circle, Dot, ListHead, Tag } from "../sticker/kit";
import { Icon } from "../sticker/Icon";
import { siteListForTask, openSiteList, useSiteLists } from "../../lib/siteLists";
import { moveSelfTask, removeItem, SELF_HOMES } from "../../lib/siteMoves";
import { loadSelfItems, renameSelfItem } from "../../lib/adapters/self";
import { completeFocusPin, focusCardId, focusPinItems, isFocusPinId } from "../../lib/focusPins";
import { FOCUS_LIST_EVENT } from "../../lib/ongoingGoals";
import { LOG_LABEL, useTickTickOff } from "../../lib/ticktickLog";
import { linkedWorksheetIds, worksheetLinkPatch } from "../../lib/worksheets";
import { useInProgress } from "../../lib/inProgress";
import { linkedState, rollRounds, selfRepeatOf, type RoundCtx } from "../../lib/subRounds";
import { newestRepeat, nextRepeatDay } from "../../lib/selfRepeats";

/** Self's stand-in detail for starred items with no note — not worth a subtext line. */
const FILLER_DETAIL = "Captured in Self inbox";

/** Every open task and featured item across the hub, by pin key — plus bills that are still owed. */
export function buildCatalog(
  snapshots: Record<SourceId, SourceSnapshot>,
  bills: BillDue[] = [],
) {
  const catalog = new Map<string, PriorityItem>();
  // Bills pin as Finances items; checking one off marks that due date paid.
  for (const b of bills) {
    const key = pinKey("radall", b.key);
    const day = fromDayKey(b.due).toLocaleDateString([], {
      weekday: "short",
      month: "short",
      day: "numeric",
    });
    catalog.set(key, {
      id: b.key,
      title: `Pay ${b.bill.name}`,
      detail: [
        money(b.bill.amount),
        `due ${day}`,
        countdown(b.days),
        b.editNote || "",
      ]
        .filter(Boolean)
        .join(" · "),
      meta: "Bill",
      originUrl: b.bill.payUrl,
      completable: true,
      tag: "Bills",
      source: "radall",
      key,
    });
  }
  for (const id of SOURCE_IDS) {
    const snap = snapshots[id];
    if (!snap) continue;
    for (const featured of snap.featured || []) {
      const key = pinKey(id, featured.id);
      catalog.set(key, {
        ...featured,
        detail: featured.detail === FILLER_DETAIL ? "" : featured.detail,
        source: id,
        key,
      });
    }
    for (const task of (snap.tasks || []).flatMap(task => [task, ...(task.shippingTasks || [])])) {
      if (task.status === "done") continue;
      // A Ship Items member from another site keeps its own site's key (a Self "Ship …" task stays `self:…`).
      const home = task.homeSite || id;
      const key = pinKey(home, task.id);
      if (catalog.has(key)) continue;
      catalog.set(key, {
        id: task.id,
        title: task.title,
        detail: task.detail || "",
        meta: task.starred ? "Starred" : task.status || "Task",
        originUrl: task.originUrl,
        completable: !task.siteListId,
        tag: task.tag,
        steps: task.steps,
        source: home,
        key,
      });
    }
  }
  // Short-term focus card lists / tasks sent to Doing Now (lib/focusPins.ts): they live on the card.
  for (const f of focusPinItems()) {
    const key = pinKey("self", f.id);
    catalog.set(key, { ...f, source: "self", key });
  }
  return catalog;
}

const DRAG_TYPE = PIN_DRAG_TYPE;
/** A row dragged inside an Action List list: only that list takes it. */
const MIX_MEMBER_DRAG = "text/lifehub-mix-member";
const hasPin = (e: DragEvent) => Array.from(e.dataTransfer.types).includes(DRAG_TYPE);

/** "Sat, Oct 10" / "Today" / "Tomorrow" for a Priority day. */
function dueChip(day: string) {
  const [y, m, d] = day.split("-").map(Number);
  const date = new Date(y, m - 1, d);
  const diff = Math.round(
    (date.getTime() - new Date(new Date().toDateString()).getTime()) / 86400000,
  );
  if (diff === 0) return "Today";
  if (diff === 1) return "Tomorrow";
  if (diff < 0)
    return `${date.toLocaleDateString(undefined, { month: "short", day: "numeric" })} (past)`;
  return date.toLocaleDateString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
}

/** Everything Doing Now can show, by pin key: buildCatalog plus site-list members and shelved tasks.
 *  Shared by the board and the header line above it, so both count the same items. */
export function useDoingCatalog(snapshots: Record<SourceId, SourceSnapshot>, bills?: BillDue[]) {
  const sl = useSiteLists();
  // Focus cards changed (here, on the card, or merged from the cloud): rebuild their Doing Now rows.
  const [focusVer, setFocusVer] = useState(0);
  useEffect(() => {
    const bump = () => setFocusVer((v) => v + 1);
    window.addEventListener(FOCUS_LIST_EVENT, bump);
    window.addEventListener("lifehub:synced", bump);
    return () => {
      window.removeEventListener(FOCUS_LIST_EVENT, bump);
      window.removeEventListener("lifehub:synced", bump);
    };
  }, []);
  return useMemo(() => {
    const withMembers = { ...snapshots } as Record<SourceId, SourceSnapshot>;
    for (const l of Object.values(sl.store)) {
      if (!l || l.gone) continue;
      const base = sl.snapshots[l.site];
      const cur = withMembers[l.site];
      if (!base || !cur) continue;
      const have = new Set(cur.tasks.map((t) => t.id));
      const extra = base.tasks.filter((t) => l.tasks.includes(t.id) && !have.has(t.id));
      if (extra.length) withMembers[l.site] = { ...cur, tasks: [...cur.tasks, ...extra] };
    }
    // Tasks linked into another task as subtasks sit on a shelf, but keep their panel and can be checked off.
    for (const id of Object.keys(withMembers) as SourceId[]) {
      const cur = withMembers[id];
      // …and so do tasks waiting on the Later shelf for their start day (the pop-out is where the day changes).
      const linked = (cur?.shelves || []).filter((x) => x.id === LINKED_SHELF || x.id === LATER_SHELF.id).flatMap((x) => x.items);
      if (cur && linked.length) withMembers[id] = { ...cur, tasks: [...cur.tasks, ...linked] };
    }
    return buildCatalog(withMembers, bills);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [snapshots, bills, sl.store, sl.snapshots, focusVer]);
}

/** The Doing Now head's numbers, counted exactly like the board below it: stale pins (finished,
 *  moved or gone items) don't count, a list counts once, and critical items count only while open. */
export function useDoingCounts(snapshots: Record<SourceId, SourceSnapshot>, bills?: BillDue[]) {
  const { lanes, pins } = usePriorityPins();
  const { levels } = useFeaturedLevels();
  const catalog = useDoingCatalog(snapshots, bills);
  return useMemo(() => {
    const plan = pins
      .filter((k) => lanes[k]?.lane === PLAN)
      .map((k) => catalog.get(k))
      .filter((i): i is PriorityItem => Boolean(i));
    const inPlan = new Set(plan.map((i) => i.key));
    const criticals = criticalKeys(levels).map(([s, id]) => pinKey(s, id));
    const deck = new Set(
      [...criticals.filter((k) => !pins.includes(k)), ...pins.filter((k) => lanes[k]?.lane !== PLAN)]
        .filter((k) => catalog.has(k) && !inPlan.has(k)),
    );
    return {
      steps: groupSteps(plan, lanes).length,
      deck: deck.size,
      critical: criticals.filter((k) => catalog.has(k)).length,
    };
  }, [pins, lanes, levels, catalog]);
}

/**
 * "Doing now", in two stages. **On deck**: everything pinned, starred-and-pinned or Critical,
 * grouped by site so you can see what's waiting where. **Action list**: what you've decided to do,
 * in the order you'll do it (drag or ▲▼ to reorder). Click any item for its side panel — the full
 * note from its site, your plan, and anything in the way / that has to happen first.
 */
export function PriorityBoard({
  snapshots,
  enter,
  onComplete,
  bills,
  children,
}: {
  /** Rendered at the foot of the box (the site tabs). */
  children?: ReactNode;
  snapshots: Record<SourceId, SourceSnapshot>;
  enter: (id: SourceId) => void;
  onComplete?: (source: SourceId, item: FeaturedItem) => void;
  /** Bills still owed — pinnable like tasks */
  bills?: BillDue[];
}) {
  const { lanes, pins } = usePriorityPins();
  const sl = useSiteLists();
  const { levels, levelOf, cycle, setLevel, isCritical, toggleCritical } =
    useFeaturedLevels();
  const ip = useInProgress();
  const [query, setQuery] = useState("");
  // Action List + On Deck (the planning part) fold away together; the site tabs below stay open (Randy 12-16).
  const [planShut, setPlanShut] = useState(() => readSaved<boolean>("sk-doing-plan-shut", false));
  const togglePlan = () => {
    writeSaved("sk-doing-plan-shut", !planShut);
    setPlanShut(!planShut);
  };
  const [dragging, setDragging] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  // A row dragged in from a site tab hovers the whole box until it drops or is let go.
  const [outside, setOutside] = useState(false);
  useEffect(() => {
    const clear = () => setOutside(false);
    window.addEventListener("dragend", clear);
    window.addEventListener("drop", clear);
    return () => {
      window.removeEventListener("dragend", clear);
      window.removeEventListener("drop", clear);
    };
  }, []);
  const [openKey, setOpenKeyRaw] = useState<string | null>(null);
  const setOpenKey = useCallback((key: string | null) => {
    const list = key ? siteListForTask(sl.store, key.split(':')[0] as SourceId, key.slice(key.indexOf(':') + 1)) : undefined;
    if (list) {
      setOpenKeyRaw(null);
      openSiteList(list.id);
    } else if (key?.startsWith('self:fcard:')) {
      setOpenKeyRaw(null);
      openProject(key.split(':').slice(3).join(':'));
    } else setOpenKeyRaw(key);
  }, [sl.store]);
  useEffect(() => {
    const open = (e: Event) =>
      setOpenKey(String((e as CustomEvent).detail || "") || null);
    window.addEventListener(OPEN_TASK_EVENT, open);
    return () => window.removeEventListener(OPEN_TASK_EVENT, open);
  }, [setOpenKey]);
  // "Make subtask of…" on a row: pick the task it gets linked into.
  const [linkFor, setLinkFor] = useState<string | null>(null);
  useEffect(() => {
    const open = (e: Event) => setLinkFor(String((e as CustomEvent).detail || "") || null);
    window.addEventListener(LINK_PARENT_EVENT, open);
    return () => window.removeEventListener(LINK_PARENT_EVENT, open);
  }, []);
  // Row whose 📅 day line is open
  const [dayFor, setDayFor] = useState<string | null>(null);

  // Locks: re-read the completion log whenever the feeds or the plan change.
  const ledgerNow = useMemo(() => loadLedger(), [snapshots, lanes]); // eslint-disable-line react-hooks/exhaustive-deps
  const fin = useFinLinker(bills);
  const habitLocks = Object.values(lanes).flatMap((e) => (e?.lock?.kind === "habit" ? [{ habitId: e.lock.habitId, from: e.lock.from }] : []));
  const habitCount = useHabitCounts(habitLocks);
  // TickTick items skipped / uncompleted / won't do today read struck through here too.
  const ttOff = useTickTickOff();
  const lockOf = (key: string): LockState | undefined => {
    const l = lanes[key]?.lock;
    return l ? lockState(l, { ledger: ledgerNow, lists: sl.store, count: habitCount }) : undefined;
  };
  // Tasks inside a site list leave the pool but keep their own panel (notes, questions, findings).
  const catalog = useDoingCatalog(snapshots, bills);
  // Repeating tasks (Randy, Dec 30): when a round is finished and the next one comes up, last round's finished
  // subtasks don't come back; a linked repeating task stays and reads unticked until it's done again (lib/subRounds.ts).
  const finRef = useRef(fin);
  useEffect(() => {
    finRef.current = fin;
  });
  const roundCtx = useMemo<RoundCtx>(
    () => ({
      ledger: ledgerNow,
      isOpen: (key) => catalog.has(key),
      titleOf: (key) => catalog.get(key)?.title,
      dueOf: (key) => (key.startsWith("ticktick:") ? snapshots.ticktick?.tasks.find((t) => t.id === key.slice(9) && t.status !== "done")?.due : undefined),
      stepDone: (b) => (b.fin ? finRef.current.status(b.fin).settled : b.done),
      newest: (rule) => newestRepeat(loadSelfItems(), rule),
    }),
    [ledgerNow, catalog, snapshots.ticktick],
  );
  useEffect(() => {
    const next = rollRounds(loadLanes(), roundCtx);
    if (next) saveLanes(next);
  }, [roundCtx]);
  /** A linked subtask in this round: done, open, or a repeating one waiting for its next round (with its day when known). */
  const linkedNow = (b: BeforeStep): { state: "done" | "open" | "next"; nextDay?: string } => {
    const state = linkedState(b, roundCtx);
    const rep = state === "next" ? selfRepeatOf(b.pin!) : null;
    return { state, nextDay: rep ? nextRepeatDay(rep.rule, rep.day) : undefined };
  };
  const criticals = useMemo(
    () => criticalKeys(levels).map(([s, id]) => pinKey(s, id)),
    [levels],
  );

  // Action list: your order. Items that aren't open anywhere any more drop out.
  const plan = useMemo(
    () =>
      pins
        .filter((k) => lanes[k]?.lane === PLAN)
        .map((k) => catalog.get(k))
        .filter((i): i is PriorityItem => Boolean(i)),
    [pins, lanes, catalog],
  );

  // Action List steps: a mix (items from different sites made into one list) takes the place of
  // its first member; the rest of its members fold into it.
  const mixes = useMemo(() => liveMixes(lanes), [lanes]);
  const steps = useMemo(() => groupSteps(plan, lanes), [plan, lanes]);
  // Ship rows fold into one "Items to ship" list (rows taken out on purpose stay single).
  useEffect(() => {
    // A list held by a finished project follows it to its successor or comes back here.
    healHeldMixes((k) => catalog.get(k)?.title || k);
    autoShipMix(plan, lanes);
  }, [plan, lanes, catalog]);
  const [openMix, setOpenMix] = useState<string | null>(null);
  // Reordering inside an open list: drag a row onto another (Mac), or Move up / down in its menu (phone too).
  const [mixDrag, setMixDrag] = useState<{ mix: string; key: string } | null>(null);
  const [mixOver, setMixOver] = useState<string | null>(null);
  const moveMember = (id: string, keys: string[], key: string, to: number) => orderMix(id, moveWithin(keys, key, to));
  const memberDrag = (id: string, keys: string[], key: string) => {
    const end = () => {
      setMixDrag(null);
      setMixOver(null);
    };
    const mine = () => mixDrag?.mix === id && mixDrag.key !== key;
    return {
      draggable: true,
      onDragStart: (e: DragEvent) => {
        // Stays inside this list: the Action List row around it must not pick the drag up.
        e.stopPropagation();
        e.dataTransfer.setData(MIX_MEMBER_DRAG, key);
        e.dataTransfer.effectAllowed = "move" as const;
        setMixDrag({ mix: id, key });
      },
      onDragEnd: (e: DragEvent) => {
        e.stopPropagation();
        end();
      },
      onDragOver: (e: DragEvent) => {
        if (mixDrag?.mix !== id) return;
        e.preventDefault();
        e.stopPropagation();
        setMixOver(key);
      },
      onDrop: (e: DragEvent) => {
        if (mixDrag?.mix !== id) return;
        e.preventDefault();
        e.stopPropagation();
        // The dragged row takes the spot of the row it's dropped on.
        if (mine()) moveMember(id, keys, mixDrag.key, keys.indexOf(key));
        end();
      },
    };
  };
  // The Daily Brief opens a mix in a pop-out: its items, tick them off, open each one's details.
  const [dlgMix, setDlgMix] = useState<string | null>(null);
  useEffect(() => {
    const onOpen = (e: Event) => setDlgMix(String((e as CustomEvent).detail));
    window.addEventListener(OPEN_MIX_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_MIX_EVENT, onOpen);
  }, []);
  const newMix = (item: PriorityItem) => {
    const name = window.prompt("Name the new list (e.g. Digital declutter)")?.trim();
    if (!name) return;
    setOpenMix(createMix(name, [item.key]));
  };
  const nameMix = (id: string, now: string) => {
    const name = window.prompt("Rename this list", now)?.trim();
    if (name && name !== now) renameMix(id, name);
  };
  // One member checked off: it stays in the list, struck through, until the last one is done.
  const finishMember = (id: string, item: PriorityItem, openLeft: number) => {
    if (item.completable === false) return;
    finish(item);
    if (openLeft <= 1) endMix(id);
    else doneInMix(item.key, item.title);
  };
  const reopenMember = (key: string) => {
    const at = key.indexOf(":");
    const rest = key.slice(at + 1);
    if (isFocusPinId(rest)) completeFocusPin(rest, false);
    else sl.reopen?.(key.slice(0, at) as SourceId, rest);
    updatePinDetails(key, { doneTitle: undefined, lane: PLAN });
  };
  const finishMix = (id: string, items: PriorityItem[]) => {
    if (items.some(item => item.completable === false)) return;
    items.forEach(finish);
    endMix(id);
  };

  // On deck: one group per site; critical first, then red/yellow/green, then pin order.
  // Moved this visit but not locked: forgotten on refresh (back to auto sort).
  const [movedSlots, setMovedSlots] = useState<Record<string, number>>({});
  const autoGroups = useMemo(() => {
    const inPlan = new Set(plan.map((i) => i.key));
    const keys = [
      ...criticals.filter((k) => !pins.includes(k)),
      ...pins.filter((k) => lanes[k]?.lane !== PLAN),
    ];
    const bySite = new Map<SourceId, PriorityItem[]>();
    for (const key of keys) {
      const item = catalog.get(key);
      if (!item || inPlan.has(key)) continue;
      const list = bySite.get(item.source) || [];
      if (!list.some((i) => i.key === key)) list.push(item);
      bySite.set(item.source, list);
    }
    return [...bySite.entries()]
      .map(([source, items]) => ({
        source,
        items: byLevel(
          items,
          (i) => levelOf(i.source, i.id),
          (i) => isCritical(i.source, i.id),
        ),
        critical: items.some((i) => isCritical(i.source, i.id)),
      }))
      .sort(
        (a, b) =>
          Number(b.critical) - Number(a.critical) ||
          b.items.length - a.items.length,
      );
  }, [pins, lanes, plan, criticals, catalog, levelOf, isCritical]);
  const lockedSlots = useMemo(() => {
    const out: Record<string, { pos: number; at: string }> = {};
    for (const g of autoGroups) {
      const e = lanes[deckSlotKey(g.source)];
      if (e && !e.lane && e.order > 0)
        out[g.source] = { pos: e.order, at: e.at };
    }
    return out;
  }, [autoGroups, lanes]);
  const groups = useMemo(() => {
    const order = arrangeDeck(
      autoGroups.map((g) => g.source),
      lockedSlots,
      movedSlots,
    );
    return order.map((id) => autoGroups.find((g) => g.source === id)!);
  }, [autoGroups, lockedSlots, movedSlots]);
  const setPosition = (source: SourceId, pos: number) => {
    if (lockedSlots[source]) setDeckSlot(source, pos);
    else setMovedSlots((m) => ({ ...m, [source]: pos }));
  };
  const toggleLock = (source: SourceId, pos: number) => {
    if (lockedSlots[source]) {
      setDeckSlot(source, null);
      setMovedSlots((m) => ({ ...m, [source]: pos }));
    } else setDeckSlot(source, pos);
  };

  const deckCount = groups.reduce((n, g) => n + g.items.length, 0);
  const placed = new Set([
    ...plan.map((i) => i.key),
    ...groups.flatMap((g) => g.items.map((i) => i.key)),
  ]);
  const q = query.trim().toLowerCase();
  const matches = q
    ? [...catalog.values()]
        .filter(
          (i) =>
            !placed.has(i.key) &&
            (i.title.toLowerCase().includes(q) ||
              sourceById[i.source].shortName.toLowerCase().includes(q) ||
              (i.key.startsWith("self:fcard:") && String(i.tag || "").toLowerCase().includes(q))),
        )
        .slice(0, 8)
    : [];

  const finish = (item: PriorityItem) => {
    if (item.completable === false) return;
    // A locked task can't be checked off until its lock opens.
    if (lockOf(item.key)?.open === false) return;
    // A focus card task/list: mark it done on the card itself (same record).
    if (isFocusPinId(item.id)) completeFocusPin(item.id);
    else onComplete?.(item.source, item);
    unpin(item.key);
    if (isCritical(item.source, item.id)) toggleCritical(item.source, item.id);
  };
  const remove = (item: PriorityItem) => {
    unpin(item.key);
    if (isCritical(item.source, item.id)) toggleCritical(item.source, item.id);
  };
  const move = (item: PriorityItem, lane: Lane) => placePin(item.key, lane);
  const onDrop = (lane: Lane, before?: string) => (e: DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const key = e.dataTransfer.getData(DRAG_TYPE) || dragging;
    const mix = key ? lanes[key]?.mix : undefined;
    const group = mix ? plan.filter((i) => lanes[i.key]?.mix === mix).map((i) => i.key) : [];
    if (key && group.length > 1 && lane === PLAN) {
      if (!before || !group.includes(before)) group.forEach((k) => placePin(k, lane, before));
    } else if (key && key !== before) placePin(key, lane, before);
    setDragging(null);
    setOver(null);
  };
  const dragProps = (item: PriorityItem, lane: Lane) => ({
    draggable: true,
    onDragStart: (e: DragEvent) => {
      e.dataTransfer.setData(DRAG_TYPE, item.key);
      e.dataTransfer.effectAllowed = "move" as const;
      setDragging(item.key);
    },
    onDragEnd: () => {
      setDragging(null);
      setOver(null);
    },
    onDragOver: (e: DragEvent) => {
      if (!dragging) return;
      e.preventDefault();
      setOver(item.key);
    },
    onDrop: onDrop(lane, item.key),
  });

  const levelClass = (item: PriorityItem) =>
    `${dragging === item.key ? " is-dragging" : ""}${over === item.key ? " is-over" : ""}${isCritical(item.source, item.id) ? " is-critical" : ""}`;

  /** Title (level dot · title · site) + one compact line for type, waiting, steps and plan note — then the day or Critical on the right. */
  /** A subtask counts as done the way its pop-out shows it (see PriorityPanel stepDone). */
  const subDone = (b: BeforeStep) => (b.pin ? linkedState(b, roundCtx) === "done" : b.fin ? fin.status(b.fin).settled : b.done);
  const rowBody = (item: PriorityItem, showSite: boolean) => {
    const entry = lanes[item.key];
    const blocked = openBefore(entry);
    const lock = lockOf(item.key);
    const critical = isCritical(item.source, item.id);
    const level = levelOf(item.source, item.id);
    // Same count as the task's pop-out (Randy 12-26: the row said 0/3 while the pop-out had 2 done): its site's own
    // steps, then its subtasks, where a linked one is done on its site and a bill one when the bill is cleared.
    const subs = entry?.subs || [];
    const steps = item.steps || [];
    const subTotal = steps.length + subs.length;
    const subsDone = steps.filter((x) => x.done).length + subs.filter(subDone).length;
    const day = entry?.due ? dueChip(entry.due) : "";
    // One compact line under the title, only for facts that aren't already on the title line.
    const hasSub = Boolean(item.tag || blocked || entry?.note || subTotal || lock);
    return (
      <>
        <button
          type="button"
          className="sk-rmain"
          onClick={() =>
            Boolean(siteListForTask(sl.store, item.source, item.id))
              ? openSiteList(item.id.slice(5))
              : setOpenKey(item.key)
          }
          title={[item.title, item.detail, entry?.note]
            .filter(Boolean)
            .join(" — ")}
        >
          {/* Title wraps as far as it needs; the level dot leads it and the site rides on the end ("Wash Clothes · TickTick"). */}
          {item.source === "ticktick" && ttOff[item.id] ? (
            <span className="sk-rt">
              {level ? <Dot tone={level} hint={`Level: ${level}`} /> : null}
              <span className="is-ttoff">{item.title}</span>
              <em className="sk-tt-offtag">{LOG_LABEL[ttOff[item.id]]}</em>
              {showSite ? <span className="sk-rt-site"> · {sourceById[item.source].shortName}</span> : null}
            </span>
          ) : (
            <span className="sk-rt">
              {level ? <Dot tone={level} hint={`Level: ${level}`} /> : null}
              {/* In progress: a yellow highlight on the circle; the yellow line only where there's no circle. */}
              <span className={onComplete && item.completable !== false ? undefined : ip.lineClass(item.key)}>{item.title}</span>
              {showSite ? <span className="sk-rt-site"> · {sourceById[item.source].shortName}</span> : null}
            </span>
          )}
          {hasSub ? (
            <span className="sk-rs sk-facts sk-facts-inline">
              {item.tag ? (
                <span
                  className={`sk-tag kind-${tagTone(item.tag)}`}
                  title={item.tag}
                >
                  {item.tag}
                </span>
              ) : null}
              {blocked ? (
                <span
                  className="sk-fact is-wait"
                  title={`Waiting on ${blocked} thing${blocked === 1 ? "" : "s"} first`}
                >
                  <Icon name="clock" size={12} />
                  Waiting · {blocked}
                </span>
              ) : null}
              {lock && !lock.open ? (
                <span className="sk-fact is-wait" title={lock.text}>
                  <Icon name="clock" size={12} />
                  Locked{lock.progress ? ` · ${lock.progress[0]}/${lock.progress[1]}` : ""}
                </span>
              ) : null}
              {subTotal ? (
                <span className="sk-fact" title="Subtasks done">
                  <Icon name="steps" size={12} />
                  {subsDone}/{subTotal}
                </span>
              ) : null}
              {entry?.note ? (
                <span
                  className="sk-fact"
                  title={entry.note}
                  aria-label="Has a plan note"
                >
                  <Icon name="pencil" size={12} />
                </span>
              ) : null}
            </span>
          ) : null}
        </button>
        <span className="sk-rv">
          {critical ? (
            <Tag tone="alert">Critical</Tag>
          ) : day ? (
            <Tag
              tone={
                day === "Today"
                  ? "needs"
                  : day.endsWith("(past)")
                    ? "alert"
                    : undefined
              }
            >
              {day}
            </Tag>
          ) : null}
        </span>
        <Icon name="chevron" className="sk-rchev" size={14} />
      </>
    );
  };

  const check = (item: PriorityItem) =>
    onComplete && item.completable !== false ? (
      <Circle onDone={() => finish(item)} label={`Done: ${item.title}`} className={ip.checkClass(item.key)} />
    ) : (
      <span />
    );

  // B-list Self tasks are kept off the Self feed (so they aren't counted), so they aren't in the catalog: build their
  // item from the Self store so their pop-out still opens (Randy 12-10).
  const bListItem = (key: string): PriorityItem | undefined => {
    if (!key.startsWith("self:")) return undefined;
    const id = key.slice(5);
    const it = loadSelfItems().find((i) => i.id === id && i.blist);
    return it ? { id, title: it.title, detail: it.detail || "On your B-list", meta: "Self · B-list", completable: !it.done, source: "self", key } : undefined;
  };
  // A finished Self task (say a subtask ticked inside another task) leaves the catalog: build its item from the
  // Self store so its pop-out still opens, with "Not done yet" (Randy 12-26).
  // Its key is `self:<id>`, or `<site>:self:<id>` when the Self task is filed under a site.
  const selfKey = (key: string) => /^(?:([a-z]+):)?self:(.+)$/.exec(key);
  const doneSelfItem = (key: string): PriorityItem | undefined => {
    const m = selfKey(key);
    if (!m || (m[1] && !(m[1] in sourceById))) return undefined;
    const it = loadSelfItems().find((i) => i.id === m[2] && i.done);
    if (!it) return undefined;
    const source = (m[1] || "self") as SourceId;
    return { id: m[1] ? `self:${m[2]}` : m[2], title: it.title, detail: it.detail || "Done", meta: "Self · done", completable: false, source, key };
  };
  const openItem = openKey ? catalog.get(openKey) ?? bListItem(openKey) ?? doneSelfItem(openKey) : undefined;
  /** Uncheck a subtask that was checked off (back to open on its own site). TickTick tasks reopen in TickTick. */
  const canReopen = (key: string) => !key.startsWith("ticktick:");
  const reopenSub = (key: string) => {
    if (!canReopen(key)) return;
    const at = key.indexOf(":");
    const rest = key.slice(at + 1);
    if (isFocusPinId(rest)) completeFocusPin(rest, false);
    else sl.reopen?.(key.slice(0, at) as SourceId, rest);
  };
  // Open on a checked-off Self task (not in the catalog any more, found done in the Self store).
  const openDone = openItem ? !catalog.get(openItem.key) && !bListItem(openItem.key) && Boolean(doneSelfItem(openItem.key)) : false;
  const subLinks = linkedChildren(lanes);
  const titleOfKey = (key: string) => lanes[key]?.title || catalog.get(key)?.title;
  const taskPickOpts = (skip: string) =>
    [...catalog.values()]
      .filter((c) => c.key !== skip && !c.key.startsWith("radall:bill:") && !siteListForTask(sl.store, c.source, c.id))
      .map((c) => ({ key: c.key, label: c.title, sub: sourceById[c.source]?.shortName }));
  const openLane: Lane | null = openKey
    ? ((lanes[openKey]?.lane as Lane | null) ??
      (criticals.includes(openKey) ? DECK : null))
    : null;

  return (
    <div
      className={`sk-group tone-open sk-doing${outside ? " is-outside" : ""}`}
      aria-label="Doing now"
      onDragOver={(e) => {
        if (!dragging && hasPin(e)) {
          e.preventDefault();
          setOutside(true);
        }
      }}
      onDrop={(e) => {
        const key = e.dataTransfer.getData(DRAG_TYPE);
        setOutside(false);
        if (!key) return;
        e.preventDefault();
        placePin(key, PLAN);
      }}
    >
      <div className="sk-gbody">
        <div className={`sk-plan-fold${planShut ? " is-shut" : ""}`}>
          <ListHead
            title="Action List & On Deck"
            meta={`${steps.length} in the Action List · ${deckCount} waiting on deck`}
            shut={planShut}
            onToggle={togglePlan}
          />
        </div>
        {planShut ? null : (<>
        <div className="sk-search">
          <Icon name="search" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Pull in a task, project, focus or goal"
            aria-label="Find a task, project, short-term focus or goal to add to Doing now"
          />
          {matches.length ? (
            <div className="sk-pop" role="listbox">
              {matches.map((m) => (
                <button
                  key={m.key}
                  type="button"
                  role="option"
                  aria-selected={false}
                  className="sk-row"
                  onClick={() => {
                    placePin(m.key, DECK);
                    setQuery("");
                  }}
                >
                  <span className="sk-rlead">
                    <SiteIcon source={m.source} className="sk-siteicon" />
                  </span>
                  <span className="sk-rmain">
                    <span className="sk-rt">{m.title}</span>
                    <span className="sk-rs">
                      {sourceById[m.source].shortName}
                      {m.tag ? ` · ${m.tag}` : ""}
                    </span>
                  </span>
                  <span className="sk-link">
                    <Icon name="plus" size={14} />
                    Add
                  </span>
                  <span />
                </button>
              ))}
            </div>
          ) : q ? (
            <div className="sk-pop">
              <p className="sk-empty">No open task, project or goal matches “{query.trim()}”.</p>
            </div>
          ) : null}
        </div>

        <div className="sk-doing-cols sk-dense">
          <div
            className={`sk-col sk-plan${dragging && !plan.some((i) => i.key === dragging) ? " is-target" : ""}`}
            onDragOver={(e) => {
              if (dragging || hasPin(e)) e.preventDefault();
            }}
            onDrop={onDrop(PLAN)}
          >
            <ListHead
              title="Action List"
              meta={
                plan.length
                  ? `${steps.length} in the order you'll do them`
                  : "In the order you’ll do it"
              }
            />
            {plan.length ? (
              <ol className="sk-list">
                {steps.map((step, i) =>
                  step.kind === "mix" ? (
                    <MenuRow
                      as="li"
                      key={`mix:${step.id}`}
                      title={step.name}
                      items={() => [
                        ip.menuItem(`mix:${step.id}`),
                        { label: "Rename list…", onSelect: () => nameMix(step.id, step.name) },
                        { label: "Split back into single items", onSelect: () => endMix(step.id) },
                        { label: "Back on deck (all)", onSelect: () => endMix(step.id, DECK) },
                        { label: "Take all off the plan", onSelect: () => endMix(step.id, null), danger: true },
                      ]}
                      className={`sk-row is-numbered sk-mix${openMix === step.id ? " is-open" : ""}${step.items.some((x) => x.key === dragging) ? " is-dragging" : ""}${over === step.items[0].key ? " is-over" : ""}`}
                      dragProps={dragProps(step.items[0], PLAN)}
                    >
                      <span className="sk-num" aria-label={`Step ${i + 1}`}>
                        {i + 1}
                      </span>
                      <span className="sk-rlead">
                        {onComplete && step.items.every(item => item.completable !== false) ? (
                          <Circle
                            onDone={() => finishMix(step.id, step.items)}
                            label={`Done: ${step.name} (all ${step.items.length})`}
                            className={ip.checkClass(`mix:${step.id}`)}
                          />
                        ) : (
                          <span />
                        )}
                      </span>
                      <button
                        type="button"
                        className="sk-rmain"
                        aria-expanded={openMix === step.id}
                        onClick={() => setOpenMix(openMix === step.id ? null : step.id)}
                        title={step.items.map((x) => x.title).join(" · ")}
                      >
                        <span className="sk-rt">
                          <Icon name="steps" size={13} /> <span className={onComplete && step.items.every(item => item.completable !== false) ? undefined : ip.lineClass(`mix:${step.id}`)}>{step.name}</span>
                        </span>
                        <span className="sk-rs">
                          {step.done.length
                            ? `${step.done.length} of ${step.done.length + step.items.length} done`
                            : `${step.items.length} item${step.items.length === 1 ? "" : "s"}`}{" "}
                          ·{" "}
                          {[...new Set(step.items.map((x) => sourceById[x.source].shortName))].join(", ")}
                        </span>
                      </button>
                      <span className="sk-rv" />
                      <button
                        type="button"
                        className="sk-rchev sk-mix-toggle"
                        aria-label={openMix === step.id ? `Collapse ${step.name}` : `Expand ${step.name}`}
                        aria-expanded={openMix === step.id}
                        onClick={(e) => {
                          e.stopPropagation();
                          setOpenMix(openMix === step.id ? null : step.id);
                        }}
                      >
                        <Icon name="chevron" size={14} />
                      </button>
                      {openMix === step.id ? (
                        <ul className="sk-list sk-mix-items">
                          {step.items.map((item, at, all) => {
                            const keys = all.map((x) => x.key);
                            const from = mixDrag?.mix === step.id ? keys.indexOf(mixDrag.key) : -1;
                            const overHere = mixOver === item.key && from >= 0 && from !== at;
                            return (
                            <MenuRow
                              as="li"
                              key={item.key}
                              title={item.title}
                              items={() => [
                                { label: "Open", onSelect: () => setOpenKey(item.key) },
                                ip.menuItem(item.key),
                                { label: "Move to top", hidden: at === 0, onSelect: () => moveMember(step.id, keys, item.key, 0) },
                                { label: "Move up", hidden: at < 2, onSelect: () => moveMember(step.id, keys, item.key, at - 1) },
                                { label: "Move down", hidden: at >= keys.length - 2, onSelect: () => moveMember(step.id, keys, item.key, at + 1) },
                                { label: "Move to bottom", hidden: at === keys.length - 1, onSelect: () => moveMember(step.id, keys, item.key, keys.length - 1) },
                                { label: "Remove from this list", onSelect: () => leaveMix(item.key) },
                                { label: "Take off the plan", onSelect: () => { leaveMix(item.key); remove(item); }, danger: true },
                              ]}
                              className={`sk-row${mixDrag?.key === item.key ? " is-dragging" : ""}${overHere ? (from < at ? " is-over-below" : " is-over") : ""}`}
                              dragProps={keys.length > 1 ? memberDrag(step.id, keys, item.key) : undefined}
                            >
                              <span className="sk-rlead">
                                {onComplete && item.completable !== false ? (
                                  <Circle
                                    onDone={() => finishMember(step.id, item, step.items.length)}
                                    label={`Done: ${item.title}`}
                                    className={ip.checkClass(item.key)}
                                  />
                                ) : (
                                  <span />
                                )}
                              </span>
                              {rowBody(item, true)}
                            </MenuRow>
                            );
                          })}
                          {step.done.map((d) => (
                            <li key={d.key} className="sk-row is-done">
                              <span className="sk-rlead">
                                <button
                                  type="button"
                                  className="sk-circle is-done"
                                  aria-label={`Uncheck ${d.title}`}
                                  title={d.key.startsWith("ticktick:") ? "Done in TickTick — reopen it there" : "Uncheck (back on the list)"}
                                  disabled={d.key.startsWith("ticktick:")}
                                  onClick={() => reopenMember(d.key)}
                                >
                                  <Icon name="check" size={12} />
                                </button>
                              </span>
                              <span className="sk-rmain">
                                <span className="sk-rt">{d.title}</span>
                              </span>
                            </li>
                          ))}
                        </ul>
                      ) : null}
                    </MenuRow>
                  ) : (
                  <MenuRow
                    as="li"
                    key={step.item.key}
                    title={step.item.title}
                    items={() => [
                      ip.menuItem(step.item.key),
                      {
                        label: lanes[step.item.key]?.due
                          ? "Change day…"
                          : "Give it a day…",
                        onSelect: () => setDayFor(step.item.key),
                      },
                      {
                        label: "New list with this…",
                        onSelect: () => newMix(step.item),
                      },
                      ...mixes
                        .filter((m) => steps.some((x) => x.kind === "mix" && x.id === m.id))
                        .map((m) => ({
                          label: `Add to “${m.name}”`,
                          onSelect: () => {
                            addToMix(m.id, step.item.key);
                            setOpenMix(m.id);
                          },
                        })),
                      {
                        label: "Back on deck",
                        onSelect: () => move(step.item, DECK),
                      },
                      {
                        label: "Take off the plan",
                        onSelect: () => remove(step.item),
                        danger: true,
                      },
                    ]}
                    className={`sk-row is-numbered${levelClass(step.item)}`}
                    dragProps={dragProps(step.item, PLAN)}
                  >
                    <span className="sk-num" aria-label={`Step ${i + 1}`}>
                      {i + 1}
                    </span>
                    <span className="sk-rlead">{check(step.item)}</span>
                    {rowBody(step.item, true)}
                    {dayFor === step.item.key ? (
                      <DayMenu
                        itemKey={step.item.key}
                        title={step.item.title}
                        onClose={() => setDayFor(null)}
                      />
                    ) : null}
                  </MenuRow>
                  ),
                )}
              </ol>
            ) : (
              <p className="sk-empty">
                Nothing on your list yet. Press and hold (or right-click) a task
                in On Deck and choose Add to action list, or drag it here.
              </p>
            )}
          </div>

          <div className="sk-col sk-deck">
            <ListHead
              title="On Deck"
              meta={
                deckCount
                  ? `${deckCount} waiting · press and hold a task for + List`
                  : undefined
              }
            />
            {groups.length ? (
              // Site columns that grow with the number of sites: 2 → 2 across, 3+ → 3 across.
              <div
                className="sk-deck-grid"
                style={
                  {
                    "--cols": Math.min(groups.length, 3),
                  } as React.CSSProperties
                }
              >
                {groups.map((group, gi) => {
                  const def = sourceById[group.source];
                  const isLocked = Boolean(lockedSlots[group.source]);
                  return (
                    <section
                      key={group.source}
                      className="sk-site"
                      data-site={group.source}
                      aria-label={def.name}
                    >
                      <div className="sk-srch">
                        <SiteIcon
                          source={group.source}
                          className="sk-siteicon"
                        />
                        <button
                          type="button"
                          className="sk-hl sk-srch-name"
                          onClick={() => enter(group.source)}
                          title={`Open ${def.name} page · ${group.items.length} on deck`}
                        >
                          {def.shortName}
                        </button>
                        <span className="sk-count">{group.items.length}</span>
                        <select
                          className="sk-pos"
                          value={gi + 1}
                          onChange={(e) =>
                            setPosition(group.source, Number(e.target.value))
                          }
                          aria-label={`Position of ${def.name}`}
                          title={
                            isLocked
                              ? "Position (locked)"
                              : "Position — lock it to keep it after a refresh"
                          }
                        >
                          {groups.map((_, i) => (
                            <option key={i} value={i + 1}>
                              {i + 1}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          className="sk-lock"
                          aria-pressed={isLocked}
                          onClick={() => toggleLock(group.source, gi + 1)}
                          aria-label={`${isLocked ? "Unlock" : "Lock"} ${def.name} at position ${gi + 1}`}
                          title={
                            isLocked
                              ? "Locked here — click to go back to auto sort"
                              : "Lock it at this position"
                          }
                        >
                          <Icon name={isLocked ? "lock" : "unlock"} size={14} />
                        </button>
                      </div>
                      <ul className="sk-list">
                        {group.items.map((item) => (
                          <MenuRow
                            as="li"
                            key={item.key}
                            title={item.title}
                            items={() => [
                              {
                                label: "Add to action list",
                                onSelect: () => move(item, PLAN),
                              },
                              ip.menuItem(item.key),
                              {
                                label: lanes[item.key]?.due
                                  ? "Change day…"
                                  : "Give it a day…",
                                onSelect: () => setDayFor(item.key),
                              },
                              {
                                label: "Take off the plan",
                                onSelect: () => remove(item),
                                danger: true,
                              },
                            ]}
                            className={`sk-row${levelClass(item)}`}
                            dragProps={dragProps(item, DECK)}
                          >
                            <span className="sk-rlead">{check(item)}</span>
                            {rowBody(item, false)}
                            {dayFor === item.key ? (
                              <DayMenu
                                itemKey={item.key}
                                title={item.title}
                                onClose={() => setDayFor(null)}
                              />
                            ) : null}
                          </MenuRow>
                        ))}
                      </ul>
                    </section>
                  );
                })}
              </div>
            ) : (
              <p className="sk-empty">
                Nothing waiting. Pin items from any card, or search above.
              </p>
            )}
          </div>
        </div>
        </>)}
        {children}
      </div>

      {(() => {
        const st = dlgMix ? steps.find((x) => x.kind === "mix" && x.id === dlgMix) : undefined;
        if (!st || st.kind !== "mix") return null;
        return (
          <Dialog label={st.name} onClose={() => setDlgMix(null)} className="sk-listdlg">
            <header className="sk-dialog-head">
              <Icon name="steps" size={18} />
              <input
                className="sk-fd-title"
                defaultValue={st.name}
                onBlur={(e) => {
                  const n = e.target.value.trim();
                  if (n && n !== st.name) renameMix(st.id, n);
                }}
                aria-label="List name"
                maxLength={60}
              />
              <button type="button" className="sk-btn is-small is-icon" onClick={() => setDlgMix(null)} aria-label="Close">
                <Icon name="close" size={16} />
              </button>
            </header>
            <p className="sk-sec">
              {st.done.length} of {st.items.length + st.done.length} done · across{" "}
              {[...new Set(st.items.map((i) => sourceById[i.source].shortName))].join(", ") || "sites"}
            </p>
            <ul className="sk-listdlg-tasks">
              {st.items.map((item) => (
                <li key={item.key}>
                  {onComplete && item.completable !== false ? (
                    <Circle onDone={() => finishMember(st.id, item, st.items.length)} label={`Done: ${item.title}`} className={ip.checkClass(item.key)} />
                  ) : (
                    <span />
                  )}
                  <button type="button" className="sk-fd-taskopen" title="Open its details" onClick={() => setOpenKey(item.key)}>
                    <span className={onComplete && item.completable !== false ? undefined : ip.lineClass(item.key)}>{item.title}</span>
                    <small> · {sourceById[item.source].shortName}</small>
                  </button>
                  <span />
                </li>
              ))}
              {st.done.map((d) => (
                <li key={d.key} className="is-done">
                  <button
                    type="button"
                    className="sk-circle is-done"
                    aria-label={`Uncheck ${d.title}`}
                    disabled={d.key.startsWith("ticktick:")}
                    title={d.key.startsWith("ticktick:") ? "Done in TickTick — reopen it there" : "Uncheck (back on the list)"}
                    onClick={() => reopenMember(d.key)}
                  >
                    <Icon name="check" size={12} />
                  </button>
                  <button type="button" className="sk-fd-taskopen" onClick={() => openTaskPanel(d.key)}>
                    {d.title}
                  </button>
                  <span />
                </li>
              ))}
              {!st.items.length ? <li className="sk-empty">Everything in this list is done.</li> : null}
            </ul>
          </Dialog>
        );
      })()}
      {openItem ? (
        <PriorityPanel
          // A fresh panel per task: opening a subtask from its parent's pop-out must not carry the parent's note over.
          key={openItem.key}
          item={openItem}
          bills={bills}
          entry={lanes[openItem.key]}
          lock={lockOf(openItem.key)}
          lockOptions={{
            tasks: [...catalog.values()].filter((c) => c.key !== openItem.key).map((c) => ({ key: c.key, label: c.title, sub: sourceById[c.source]?.shortName })),
            lists: Object.values(sl.store).filter((l) => l && !l.gone).map((l) => ({ key: l.id, label: l.name, sub: sourceById[l.site]?.shortName })),
          }}
          links={{
            options: taskPickOpts(openItem.key).filter((o) => !subLinks.has(o.key) && o.key !== subLinks.get(openItem.key)),
            status: (key) => {
              const c = catalog.get(key);
              return { title: c?.title, site: c ? sourceById[c.source]?.shortName : undefined, done: !c || taskDone(ledgerNow, key) };
            },
            finish: (key) => {
              const c = catalog.get(key);
              if (c) finish(c);
            },
            reopen: (key) => (canReopen(key) ? reopenSub(key) : undefined),
            canReopen,
            round: linkedNow,
            ...(subLinks.get(openItem.key)
              ? { parent: { key: subLinks.get(openItem.key)!, title: titleOfKey(subLinks.get(openItem.key)!) || "another task" } }
              : {}),
          }}
          lane={openLane}
          level={levelOf(openItem.source, openItem.id)}
          critical={isCritical(openItem.source, openItem.id)}
          onCycleLevel={() => cycle(openItem.source, openItem.id)}
          onSetLevel={(l) => setLevel(openItem.source, openItem.id, l)}
          onToggleCritical={() => toggleCritical(openItem.source, openItem.id)}
          onMove={(lane) => move(openItem, lane)}
          onDone={
            onComplete && openItem.completable !== false
              ? () => {
                  finish(openItem);
                  setOpenKey(null);
                }
              : undefined
          }
          onReopen={openDone ? () => reopenSub(openItem.key) : undefined}
          onSkip={(() => {
            // A TickTick row: TickTick's own Won't do (tasks) / Skip today (habits), same as the row menu.
            if (openItem.source !== "ticktick") return undefined;
            const tt = snapshots.ticktick?.tasks.find((t) => t.id === openItem.id);
            if (!tt) return undefined;
            const habit = isHabitTask(tt);
            return {
              label: habit ? "Skip today" : "Won't do",
              hint: habit
                ? "TickTick Skip: today doesn't count against the habit"
                : "TickTick Won't do: closes this one without counting it done; a repeating task comes back on its next date",
              run: async () => {
                const ok = await logTickTick(tt, habit ? "skipped" : "wontdo");
                if (ok) {
                  remove(openItem);
                  setOpenKey(null);
                  window.dispatchEvent(new Event(REFRESH_EVENT));
                }
                return ok;
              },
            };
          })()}
          onMakeProject={
            isFocusPinId(openItem.id) || isFocusPinId(openItem.id.replace(/^self:/, "")) || openItem.id.startsWith("mix:")
              ? undefined
              : () => {
                  // The task becomes the project's first step (linked, so checking it there checks it on its site);
                  // its subtasks, plan and worksheet come along, and the project takes its place in Doing Now.
                  const e = lanes[openItem.key];
                  const title = e?.title || openItem.title;
                  const tid = () => crypto.randomUUID();
                  const steps = [
                    { id: tid(), text: title, done: false, pin: openItem.key },
                    ...(e?.subs || []).map((x) => ({ id: tid(), text: x.text, done: x.done, ...(x.fin ? { fin: x.fin } : {}), ...(x.pin ? { pin: x.pin } : {}) })),
                  ];
                  const note = [openItem.detail, e?.note].filter((x) => x && x.trim()).join("\n\n");
                  const id = addSelfProject(title, note, "", openItem.originUrl || "", openItem.source, {
                    kind: "project",
                    lists: [{ id: tid(), name: "Steps", tasks: steps }],
                    ...(e?.worksheet || e?.worksheets?.length ? worksheetLinkPatch(linkedWorksheetIds(e.worksheet, e.worksheets)) : {}),
                  });
                  placePin(`self:${focusCardId("n", id)}`, e?.lane || DECK);
                  remove(openItem);
                  setOpenKey(null);
                }
          }
          onMoveSite={(() => {
            // Only Self tasks (on Self, or filed under another site) can change site: their home is Life Hub's own.
            // Focus card pins, Action List lists and other sites' own rows (Gmail, TickTick, a sheet row…) can't.
            const from = openItem.source === "self" ? "self" : openItem.id.startsWith("self:") ? openItem.source : null;
            const selfId = openItem.source === "self" ? openItem.id : openItem.id.slice(5);
            if (!from || isFocusPinId(selfId) || selfId.startsWith("mix:")) return undefined;
            const it = loadSelfItems().find((i) => i.id === selfId);
            if (!it || it.done || it.home?.startsWith("project:")) return undefined;
            return {
              sites: SELF_HOMES.filter(([id]) => id !== from),
              run: (to: string) => setOpenKey(moveSelfTask(selfId, from, to)),
            };
          })()}
          onRemove={() => {
            remove(openItem);
            setOpenKey(null);
          }}
          onRename={
            Boolean(siteListForTask(sl.store, openItem.source, openItem.id))
              ? undefined
              : (title) => {
                  if (openItem.source === "self") renameSelfItem(openItem.id, title);
                  else if (openItem.id.startsWith("self:")) renameSelfItem(openItem.id.slice(5), title);
                  else updatePinDetails(openItem.key, { title });
                }
          }
          onDelete={
            // Focus card / list / task pins live on their card: Doing Now can only take them off, never delete.
            Boolean(siteListForTask(sl.store, openItem.source, openItem.id)) || isFocusPinId(openItem.id) || isFocusPinId(openItem.id.replace(/^self:/, ""))
              ? undefined
              : () => {
                  if (openItem.id.startsWith("self:")) removeItem("self", openItem.id.slice(5));
                  else removeItem(openItem.source, openItem.id);
                  if (lanes[openItem.key]?.mix) leaveMix(openItem.key);
                  remove(openItem);
                  setOpenKey(null);
                }
          }
          enter={(id) => {
            setOpenKey(null);
            enter(id);
          }}
          close={() => setOpenKey(null)}
        />
      ) : null}
      {linkFor ? (
        <Dialog label="Make it a subtask" onClose={() => setLinkFor(null)} className="sk-listdlg sk-linkdlg">
          <header className="sk-dialog-head">
            <Icon name="steps" size={18} />
            <h3 className="sk-fd-title">Make “{titleOfKey(linkFor) || "this task"}” a subtask of…</h3>
            <button type="button" className="sk-btn is-small is-icon" onClick={() => setLinkFor(null)} aria-label="Close">
              <Icon name="close" size={14} />
            </button>
          </header>
          <SearchPick
            options={taskPickOpts(linkFor).filter((o) => subLinks.get(o.key) !== linkFor)}
            label="Pick the main task"
            placeholder="Search tasks on every site…"
            onPick={(o) => {
              linkSubtask(o.key, linkFor, titleOfKey(linkFor) || linkFor);
              setLinkFor(null);
            }}
          />
          <p className="sk-fd-hint">It stays on its site, marked “Linked to”, and only the main task counts.</p>
        </Dialog>
      ) : null}
    </div>
  );
}
