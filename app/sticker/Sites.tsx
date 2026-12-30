"use client";

import {
  useContext,
  useMemo,
  useEffect,
  useState,
  type CSSProperties,
  type DragEvent,
  type ReactNode,
} from "react";
import type {
  FeaturedItem,
  SourceDefinition,
  SourceId,
  SourceSnapshot,
  SpaceId,
  TaskItem,
} from "../../lib/types";
import { sourceById, isMusicTask, MUSIC_HUB_URL } from "../../lib/sources";
import { isConnectorSource } from "../../lib/connectors";
import { inFocusPlan, useFocusLinks } from "../../lib/focusLinks";
import { shownMetric } from "../../lib/actionable";
import { metricValue } from "../../lib/protocol";
import {
  openTaskPanel,
  updatePinDetails,
  pinKey,
  pinDragProps,
  PIN_DRAG_TYPE,
  usePriorityPins,
  PLAN,
  SHIP_MIX,
  type LaneEntry,
} from "../../lib/priorityPins";
import { loadLedger, type CompletionLedger } from "../../lib/completions";
import { lockNow, taskDone } from "../../lib/locks";
import { byLevel, useFeaturedLevels } from "../../lib/featuredLevels";
import { readSaved, writeSaved, STORAGE_KEYS } from "../../lib/storage";
import { isProject, openProject } from "../../lib/selfProjects";
import { cardInDoingNow, focusCardPinKey } from "../../lib/focusPins";
import { FOCUS_LIST_EVENT } from "../../lib/ongoingGoals";
import { tagTone } from "../../lib/tagTone";
import { setTaskTag, TAG_SUGGESTIONS, TAGGABLE } from "../../lib/taskTags";
import { loadSelfItems, setSelfDue, SELF_ITEMS_EVENT } from "../../lib/adapters/self";
import { LATER_SHELF, shortDay } from "../../lib/scheduled";
import { moveItem, moveSelfTask, removeItem } from "../../lib/siteMoves";
import { setRoleActive, shelfOf } from "../../lib/roleShelves";
import { bListMove } from "../../lib/bList";
import { DayMenu, shortDue } from "../components/DayMenu";
import { MenuRow, useRowGesture, useRowMenu } from "../components/RowMenu";
import { focusCardProgressKey, useInProgress } from "../../lib/inProgress";
import { ReviewDot } from "../components/HabitReview";
import { SiteIcon } from "../components/SiteIcon";
import { Circle, FoldGroup, Group, ListHead, PaneToolSlotContext, Section, type Tone } from "./kit";
import { createPortal } from "react-dom";
import { SegTabs } from "./SegTabs";
import {
  addToSiteList,
  createSiteList,
  openSiteList,
  useSiteListStore,
} from "../../lib/siteLists";
import { Icon, type IconName } from "./Icon";
import { Jots, useJotsCount, type JotsSelf } from "./Jots";
import { isJotTask } from "../../lib/jots";
import { useShipCover } from "../components/useShipCover";
import { shipListCovered } from "../../lib/shipCover";

/** The three site rows. Their fold keys (`section:row-…`) are the ones the classic rows saved. */
export const SITE_ROWS: {
  ids: SourceId[];
  title: string;
  tone: Tone;
  icon: IconName;
}[] = [
  {
    ids: ["ticktick", "radall", "self", "gmail", "outlook", "repair"],
    title: "Daily Ops",
    tone: "ops",
    icon: "grid",
  },
  {
    ids: ["role", "move"],
    title: "Role · Move",
    tone: "role",
    icon: "briefcase",
  },
  {
    ids: ["income", "resale", "candle", "music"],
    title: "Ventures",
    tone: "vent",
    icon: "rocket",
  },
];

/** Rows per list before "N more". */
const PREVIEW = 6;
const STAR_PREVIEW = 4;

const plural = (n: number, one: string, many = `${one}s`) =>
  `${n} ${n === 1 ? one : many}`;

function isHabit(task: TaskItem) {
  return task.kind === "habit" || task.id.startsWith("habit-");
}

function todayKey() {
  const t = new Date();
  return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}-${String(t.getDate()).padStart(2, "0")}`;
}

/** Right-hand value: "2 days late" / "Today" / "Nov 2" / "Done". */
function whenOf(task: TaskItem): { text: string; late: boolean } {
  if (task.status === "done") return { text: "Done", late: false };
  if (!task.due) return { text: "", late: false };
  const due = task.due.slice(0, 10);
  const today = todayKey();
  if (due === today) return { text: "Today", late: false };
  const [y, m, d] = due.split("-").map(Number);
  const date = new Date(y, m - 1, d);
  if (due < today) {
    const [ty, tm, td] = today.split("-").map(Number);
    const days = Math.round(
      (new Date(ty, tm - 1, td).getTime() - date.getTime()) / 86400000,
    );
    return { text: `${plural(days, "day")} late`, late: true };
  }
  return {
    text: date.toLocaleDateString([], { month: "short", day: "numeric" }),
    late: false,
  };
}

const isLate = (task: TaskItem) =>
  task.status !== "done" &&
  Boolean(task.due) &&
  task.due!.slice(0, 10) < todayKey();

/** "● live · 9:12 PM" when fresh, otherwise "synced Sep 25, 4:22 AM". */
function syncText(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const time = d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  if (Date.now() - d.getTime() < 20 * 60 * 1000) return `● live · ${time}`;
  return `synced ${d.toLocaleDateString([], { month: "short", day: "numeric" })}, ${time}`;
}

function MusicLink() {
  return (
    <a
      className="sk-ricon"
      href={MUSIC_HUB_URL}
      target="_blank"
      rel="noopener noreferrer"
      title="Open Music Hub"
      aria-label="Open Music Hub"
    >
      <Icon name="music" size={14} />
    </a>
  );
}


const dragFrom = pinDragProps;
/** A project (focus card) drags into Doing Now as its card pin, `self:fcard:<code>:<card id>`, the same
 *  key its own "Send to Doing Now" uses. The key is looked up when the drag starts, since the card may
 *  have moved between lists. */
const dragProject = (cardId: string) => ({
  draggable: true as const,
  onDragStart: (e: DragEvent) => {
    const key = focusCardPinKey(cardId);
    if (!key) return e.preventDefault();
    e.dataTransfer.setData(PIN_DRAG_TYPE, key);
    e.dataTransfer.effectAllowed = "copyMove";
  },
});

/** One open task: circle = done, title opens the task panel, right-click / long-press opens the day menu. */
function TaskRow({
  sourceId,
  task,
  starred,
  showHabit,
  due,
  menuOpen,
  setMenu,
  onComplete,
  onStar,
  select,
}: {
  sourceId: SourceId;
  task: TaskItem;
  starred: boolean;
  showHabit: boolean;
  due?: string;
  menuOpen: boolean;
  setMenu: (id: string | null) => void;
  onComplete?: (task: TaskItem) => void;
  onStar?: (task: TaskItem) => void;
  /** Picking tasks to group into a list */
  select?: { picked: boolean; toggle: () => void };
}) {
  const isList = Boolean(task.siteListId);
  const key = pinKey(sourceId, task.id);
  // Self keeps a star button; everywhere else right-click / long-press opens the star + day menu.
  const dayMenus = sourceId !== "self";
  const ip = useInProgress();
  // Rows with no star + day menu (Self) still get a small menu: Mark as in progress.
  const plainMenu = useRowMenu(() => [ip.menuItem(key, task.status === "done")], task.title);
  const bind = useRowGesture((x, y) =>
    dayMenus && onStar ? setMenu(task.id) : plainMenu.openAt(x, y),
  );
  const when = whenOf(task);
  const habit = showHabit && isHabit(task);
  // Side-by-side columns are narrow: the due text joins the subtitle instead of the right edge.
  const narrow = !showHabit;
  // Focus cards / ongoing goals this task or list is linked into.
  const goals = useFocusLinks().get(key) || [];
  const facts = habit || task.tag || due || (narrow && when.text) || goals.length;
  return (
    <div
      className={`sk-row${task.status === "done" ? " is-done" : ""}${select?.picked ? " is-picked" : ""}${isList ? " is-list" : ""}`}
      {...bind}
      {...(task.status === "done" || select ? {} : dragFrom(key))}
    >
      <span className="sk-rlead">
        {select ? (
          <button
            type="button"
            className={`sk-circle${select.picked ? " is-on" : ""}`}
            aria-pressed={select.picked}
            aria-label={`${select.picked ? "Leave out" : "Add"} ${task.title}`}
            onClick={select.toggle}
          >
            <Icon name="check" size={12} />
          </button>
        ) : isList ? (
          <button
            type="button"
            className="sk-listglyph"
            aria-label={`Open the list ${task.title}`}
            title="Open this list"
            onClick={() => openSiteList(task.id.slice(5))}
          >
            <Icon name="steps" size={14} />
          </button>
        ) : onComplete && task.status !== "done" ? (
          <Circle
            onDone={() => onComplete(task)}
            label={`Done: ${task.title}`}
            className={ip.checkClass(key)}
          />
        ) : null}
      </span>
      <button
        type="button"
        className="sk-rmain"
        onClick={() =>
          select
            ? select.toggle()
            : isList
              ? openSiteList(task.id.slice(5))
              : openTaskPanel(key)
        }
        title={[
          task.title,
          when.text,
          task.detail,
          "Open details, subtasks and plan",
        ]
          .filter(Boolean)
          .join(" — ")}
      >
        {/* The star rides on the title line (right of the name), not on a line of its own. */}
        <span className="sk-rt">
          {/* In progress: a yellow highlight on the circle; the yellow line only where there's no circle. */}
          <span className={select || isList || !onComplete ? ip.lineClass(key, task.status === "done") : undefined}>{task.title}</span>
          {sourceId === "ticktick" && isHabit(task) ? <ReviewDot id={task.id} title={task.title} /> : null}
          {starred ? (
            <span className="sk-fact sk-starred sk-rt-star" title="Starred" aria-label="Starred">
              <Icon name="star" size={12} />
            </span>
          ) : null}
        </span>
        {facts ? (
          <span className="sk-rs sk-facts">
            {narrow && when.text ? (
              <span className={when.late ? "sk-fact is-wait" : "sk-fact"}>
                {when.text}
              </span>
            ) : null}
            {habit ? <span className="sk-fact">Habit</span> : null}
            {goals.map((g) => (
              <span
                key={g.title}
                className={`sk-goalchip${g.ongoing ? " is-ongoing" : ""}`}
                title={`In your ${g.ongoing ? "ongoing goal" : "short-term focus"}: ${g.title}`}
              >
                ◎ {g.title}
              </span>
            ))}
            {task.tag ? (
              <span className={`sk-tag kind-${tagTone(task.tag)}`}>
                {task.tag}
              </span>
            ) : null}
            {due ? (
              <span className="sk-fact" title="Day you gave it">
                <Icon name="calendar" size={12} />
                {shortDue(due)}
              </span>
            ) : null}
          </span>
        ) : null}
      </button>
      <span className={`sk-rv sk-rvs${when.late && !narrow ? " is-late" : ""}`}>
        {isMusicTask(task.title) ? <MusicLink /> : null}
        {onStar && !dayMenus ? (
          <button
            type="button"
            className="sk-ricon"
            aria-pressed={Boolean(task.starred)}
            onClick={() => onStar(task)}
            aria-label={`Star: ${task.title}`}
            title="Toggle star"
          >
            <Icon name="star" size={14} />
          </button>
        ) : null}
        {narrow ? null : when.text}
      </span>
      <Icon name="chevron" className="sk-rchev" size={14} />
      {plainMenu.menu}
      {menuOpen && onStar ? (
        <DayMenu
          itemKey={key}
          title={task.title}
          toggle={{
            label: task.starred ? "★ Starred" : "☆ Star",
            on: Boolean(task.starred),
            onClick: () => onStar(task),
          }}
          tag={
            TAGGABLE.includes(sourceId)
              ? {
                  value: task.tag || "",
                  suggestions: TAG_SUGGESTIONS[sourceId] || [],
                  onChange: (t) => setTaskTag(sourceId, task.id, t),
                }
              : undefined
          }
          backToSelf={
            task.id.startsWith("self:")
              ? () => moveSelfTask(task.id.slice(5), sourceId, "self")
              : undefined
          }
          move={
            sourceId !== "self"
              ? { from: sourceId, onMove: (to) => moveItem(sourceId, task, to) }
              : undefined
          }
          onRemove={
            sourceId !== "self"
              ? () => removeItem(sourceId, task.id)
              : undefined
          }
          shelf={
            shelfOf(task.id)
              ? {
                  label: shelfOf(task.id)!.one,
                  onClick: () => setRoleActive(task.id, false),
                }
              : undefined
          }
          onClose={() => setMenu(null)}
        />
      ) : null}
    </div>
  );
}

/** A site's open tasks (TickTick: Tasks | Habits side by side). Same rules as the classic TaskList card view. */
function SiteTasks({
  sourceId,
  snapshot,
  onComplete,
  onStar,
  split,
  exclude,
  starred,
  pick,
}: {
  sourceId: SourceId;
  snapshot: SourceSnapshot;
  onComplete?: (task: TaskItem) => void;
  onStar?: (task: TaskItem) => void;
  split?: boolean;
  exclude?: Set<string>;
  starred?: Set<string>;
  /** Picking tasks to group into a list (lists and habits can't be picked) */
  pick?: { picked: Set<string>; toggle: (id: string) => void };
}) {
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);
  const { lanes } = usePriorityPins();

  const openTasks = snapshot.tasks.filter(
    (t) =>
      t.status !== "done" &&
      !exclude?.has(t.id) &&
      !lanes[pinKey(sourceId, t.id)]?.lane,
  );
  const starFirst = (list: TaskItem[]) =>
    starred?.size
      ? [
          ...list.filter((t) => starred.has(t.id)),
          ...list.filter((t) => !starred.has(t.id)),
        ]
      : list;
  const habits = starFirst(openTasks.filter(isHabit));
  const tasks = starFirst(openTasks.filter((t) => !isHabit(t)));
  const allOpen = snapshot.tasks.filter((t) => t.status !== "done");
  const taskTotal = allOpen.filter((t) => !isHabit(t)).length;
  const habitTotal = allOpen.filter(isHabit).length;
  const starredNote = (shown: number, total: number) =>
    total > shown ? ` · ${total - shown} in Starred above` : "";
  const done = snapshot.tasks.filter((t) => t.status === "done");

  const visible = useMemo(
    () =>
      showAll
        ? [...tasks, ...habits, ...done]
        : [...tasks, ...habits].slice(0, PREVIEW),
    [showAll, tasks, habits, done],
  );
  const habitHidden = Math.max(
    0,
    habits.length - (showAll ? habits.length : Math.min(habits.length, 8)),
  );
  const moreCount = split
    ? Math.max(0, tasks.length - PREVIEW, habits.length - PREVIEW)
    : Math.max(Math.max(0, openTasks.length - PREVIEW), habitHidden);

  const row = (task: TaskItem) => {
    const key = pinKey(sourceId, task.id);
    return (
      <TaskRow
        key={task.id}
        sourceId={sourceId}
        task={task}
        starred={Boolean(starred?.has(task.id))}
        showHabit={!split}
        due={lanes[key]?.lane ? lanes[key]?.due : undefined}
        menuOpen={menuFor === task.id}
        setMenu={setMenuFor}
        onComplete={onComplete}
        onStar={onStar}
        select={
          pick && task.kind !== "list" && !isHabit(task)
            ? { picked: pick.picked.has(task.id), toggle: () => pick.toggle(task.id) }
            : undefined
        }
      />
    );
  };

  const more =
    moreCount > 0 ? (
      <button
        type="button"
        className="sk-link sk-more"
        onClick={() => setShowAll((v) => !v)}
      >
        {showAll ? "Show less" : `${moreCount} more`}
        <Icon name={showAll ? "chevronDown" : "chevron"} />
      </button>
    ) : null;

  if (split && habitTotal) {
    return (
      <>
        <div
          className="sk-cols sk-src-split"
          style={{ "--cols": 2 } as CSSProperties}
        >
          <div className="sk-col">
            <ListHead
              title="Tasks"
              meta={`${taskTotal}${starredNote(tasks.length, taskTotal)}`}
            />
            {tasks.length ? (
              (showAll ? tasks : tasks.slice(0, PREVIEW)).map(row)
            ) : (
              <p className="sk-empty">
                {taskTotal ? "All in Starred above." : "No tasks due."}
              </p>
            )}
          </div>
          <div className="sk-col">
            <ListHead
              title="Habits"
              meta={`${habitTotal}${starredNote(habits.length, habitTotal)}`}
            />
            {habits.length ? (
              (showAll ? habits : habits.slice(0, PREVIEW)).map(row)
            ) : (
              <p className="sk-empty">
                {habitTotal ? "All in Starred above." : "No habits left today."}
              </p>
            )}
          </div>
        </div>
        {more}
      </>
    );
  }
  return (
    <>
      {visible.length ? (
        visible.map(row)
      ) : // Everything open is already in Starred above — say nothing rather than "nothing open".
      exclude?.size && allOpen.length ? null : (
        <p className="sk-empty">Nothing open right now.</p>
      )}
      {more}
    </>
  );
}

/** A starred item: circle = done, level dot cycles, right-click / long-press opens pin + day menu. */
function StarredRow({
  sourceId,
  item,
  compactMeta,
  onComplete,
}: {
  sourceId: SourceId;
  item: FeaturedItem;
  compactMeta: boolean;
  onComplete?: (item: FeaturedItem) => void;
}) {
  const [menu, setMenu] = useState(false);
  const { levelOf, cycle, isCritical, toggleCritical } = useFeaturedLevels();
  const { addPin, removePin, isPinned, lanes } = usePriorityPins();
  const bind = useRowGesture(() => setMenu(true));
  const key = pinKey(sourceId, item.id);
  const ip = useInProgress();
  const pinned = isPinned(sourceId, item.id);
  const critical = isCritical(sourceId, item.id);
  const level = levelOf(sourceId, item.id);
  const due = lanes[key]?.lane ? lanes[key]?.due : undefined;
  const meta = item.meta
    ? compactMeta
      ? item.meta.replace(/^From /, "")
      : item.meta
    : "";
  return (
    <div
      className={`sk-row${critical ? " is-critical" : ""}`}
      {...bind}
      {...dragFrom(key)}
    >
      <span className="sk-rlead">
        {onComplete ? (
          <Circle
            onDone={() => onComplete(item)}
            label={`Done: ${item.title}`}
            className={ip.checkClass(key)}
          />
        ) : null}
      </span>
      <button
        type="button"
        className="sk-rmain"
        onClick={() => openTaskPanel(key)}
        title={[
          item.title,
          item.detail,
          item.meta,
          "Open details, subtasks and plan",
        ]
          .filter(Boolean)
          .join(" — ")}
      >
        <span className="sk-rt"><span className={onComplete ? undefined : ip.lineClass(key)}>{item.title}</span></span>
        {item.tag || due || meta || pinned ? (
          <span className="sk-rs sk-facts">
            {pinned ? (
              <span className="sk-fact" title="On your Priority list">
                <Icon name="pin" size={12} />
                Pinned
              </span>
            ) : null}
            {item.tag ? (
              <span className={`sk-tag kind-${tagTone(item.tag)}`}>
                {item.tag}
              </span>
            ) : null}
            {due ? (
              <span className="sk-fact" title="Day you gave it">
                <Icon name="calendar" size={12} />
                {shortDue(due)}
              </span>
            ) : null}
            {meta ? <span>{meta}</span> : null}
          </span>
        ) : null}
      </button>
      <span className="sk-rv sk-rvs">
        {isMusicTask(item.title) ? <MusicLink /> : null}
        {critical ? (
          <button
            type="button"
            className="sk-tag tone-alert sk-tagbtn"
            onClick={() => toggleCritical(sourceId, item.id)}
            title="Critical — tap to clear"
            aria-label={`Clear Critical: ${item.title}`}
          >
            Critical
          </button>
        ) : null}
        <button
          type="button"
          className="sk-ricon"
          onClick={() => cycle(sourceId, item.id)}
          aria-label={`Level ${level || "not set"} — change: ${item.title}`}
          title={`Level: ${level || "not set"} · tap to change`}
        >
          <span className={`sk-dot ${level ? `tone-${level}` : "is-none"}`} />
        </button>
      </span>
      <Icon name="chevron" className="sk-rchev" size={14} />
      {menu ? (
        <DayMenu
          itemKey={key}
          title={item.title}
          toggle={{
            label: pinned ? "✓ In Doing Now" : "＋ Add to Doing Now",
            on: pinned,
            onClick: () =>
              pinned ? removePin(sourceId, item.id) : addPin(sourceId, item.id, PLAN),
          }}
          tag={
            TAGGABLE.includes(sourceId)
              ? {
                  value: item.tag || "",
                  suggestions: TAG_SUGGESTIONS[sourceId] || [],
                  onChange: (t) => setTaskTag(sourceId, item.id, t),
                }
              : undefined
          }
          backToSelf={
            item.id.startsWith("self:")
              ? () => moveSelfTask(item.id.slice(5), sourceId, "self")
              : undefined
          }
          critical={{
            on: critical,
            onClick: () => toggleCritical(sourceId, item.id),
          }}
          move={
            sourceId !== "self"
              ? { from: sourceId, onMove: (to) => moveItem(sourceId, item, to) }
              : undefined
          }
          onRemove={
            sourceId !== "self"
              ? () => removeItem(sourceId, item.id)
              : undefined
          }
          shelf={
            shelfOf(item.id)
              ? {
                  label: shelfOf(item.id)!.one,
                  onClick: () => setRoleActive(item.id, false),
                }
              : undefined
          }
          onClose={() => setMenu(false)}
        />
      ) : null}
    </div>
  );
}

/** The site's starred list: folds to its heading (remembered per site), critical then red / yellow / green first. */
function SiteStarred({
  sourceId,
  snapshot,
  onComplete,
}: {
  sourceId: SourceId;
  snapshot: SourceSnapshot;
  onComplete?: (item: FeaturedItem) => void;
}) {
  const copy = sourceById[sourceId];
  const { levelOf, isCritical } = useFeaturedLevels();
  const { lanes } = usePriorityPins();
  const sorted = byLevel(
    snapshot.featured.filter((f) => !lanes[pinKey(sourceId, f.id)]?.lane),
    (f) => levelOf(sourceId, f.id),
    (f) => isCritical(sourceId, f.id),
  );
  const [showAll, setShowAll] = useState(false);
  const items = showAll ? sorted : sorted.slice(0, STAR_PREVIEW);
  const [folded, setFolded] = useState(() =>
    readSaved<string[]>(STORAGE_KEYS.collapsedFeatured, []).includes(sourceId),
  );
  const toggleFolded = () => {
    const next = !folded;
    const saved = readSaved<string[]>(
      STORAGE_KEYS.collapsedFeatured,
      [],
    ).filter((id) => id !== sourceId);
    writeSaved(
      STORAGE_KEYS.collapsedFeatured,
      next ? [...saved, sourceId] : saved,
    );
    setFolded(next);
  };
  return (
    <div className="sk-src-starred">
      <button
        type="button"
        className={`sk-listh sk-starh${folded ? "" : " is-open"}`}
        aria-expanded={!folded}
        onClick={toggleFolded}
        title={folded ? "Show starred items" : "Collapse starred items"}
      >
        <span className="sk-hl">
          <Icon name="star" size={14} />
          {copy.feature}
        </span>
        <span className="sk-sec">{snapshot.featured.length}</span>
        <Icon name="chevronDown" className="sk-fchev" size={14} />
      </button>
      {folded ? null : items.length ? (
        items.map((item) => (
          <StarredRow
            key={item.id}
            sourceId={sourceId}
            item={item}
            compactMeta
            onComplete={onComplete}
          />
        ))
      ) : (
        <p className="sk-empty">
          {copy.placeholder || snapshot.refreshedAt
            ? copy.empty
            : "Connecting to the source…"}
        </p>
      )}
      {!folded && snapshot.featured.length > STAR_PREVIEW ? (
        <button
          type="button"
          className="sk-link sk-more"
          onClick={() => setShowAll((v) => !v)}
        >
          {showAll
            ? "Show fewer"
            : `${snapshot.featured.length - STAR_PREVIEW} more starred`}
          <Icon name={showAll ? "chevronDown" : "chevron"} />
        </button>
      ) : null}
    </div>
  );
}

/**
 * Lists kept apart from a site's open tasks (Role Hub: Certs to get, Portfolio to add; Resale:
 * Decisions to make, Waiting on offers). Active moves a Role one into the open tasks.
 */
function SiteShelves({ snapshot }: { snapshot: SourceSnapshot }) {
  const shelves = (snapshot.shelves || []).filter((s) => s.items.length);
  if (!shelves.length) return null;
  return (
    <>
      {shelves.map((s) => (
        <details key={s.id} className="sk-shelf">
          <summary className="sk-listh">
            <span className="sk-hl">{s.label}</span>
            <span className="sk-sec">{s.items.length}</span>
            <Icon name="chevronDown" className="sk-fchev" size={14} />
          </summary>
          <ul className="sk-list">
            {s.items.map((t) => {
              const hint = [t.title, t.detail].filter(Boolean).join(" — ");
              return (
                <li key={t.id} className="sk-row">
                  <span className="sk-rlead" />
                  <span className="sk-rmain">
                    {t.siteListId ? (
                      <button
                        type="button"
                        className="sk-rt sk-shelf-link"
                        onClick={() => openSiteList(t.siteListId!)}
                        title={`${hint} · open this list`}
                      >
                        {t.title}
                      </button>
                    ) : t.originUrl ? (
                      <a
                        className="sk-rt sk-shelf-link"
                        href={t.originUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        title={hint}
                      >
                        {t.title}
                      </a>
                    ) : s.id === LATER_SHELF.id ? (
                      <button
                        type="button"
                        className="sk-rt sk-shelf-link"
                        onClick={() => openTaskPanel(pinKey(snapshot.source as SourceId, t.id))}
                        title={`${hint} · shows on ${shortDay(t.startsOn!)} · open to change its day`}
                      >
                        {t.title}
                      </button>
                    ) : (
                      <span className="sk-rt" title={hint}>
                        {t.title}
                      </span>
                    )}
                    {t.linkedTo ? (
                      <button
                        type="button"
                        className="sk-facts sk-linkedto"
                        onClick={() => openTaskPanel(pinKey(snapshot.source as SourceId, t.id))}
                        title="Counted under that task, not here. Click to see the link or unlink it."
                      >
                        ↳ Linked to: {t.linkedTo}
                      </button>
                    ) : null}
                  </span>
                  <span className="sk-rv">
                    {shelfOf(t.id) ? (
                      <button
                        type="button"
                        className="sk-btn is-small"
                        onClick={() => setRoleActive(t.id, true)}
                        title="Start working on it — moves it to the open tasks"
                        aria-label={`Make ${t.title} active`}
                      >
                        Active
                      </button>
                    ) : s.id === LATER_SHELF.id && t.startsOn ? (
                      <span className="sk-later-day" title={`Back on the open list ${shortDay(t.startsOn)}`}>
                        {shortDay(t.startsOn)}
                      </span>
                    ) : s.id === "blist" ? (
                      <button
                        type="button"
                        className="sk-btn is-small"
                        onClick={() => bListMove(pinKey(snapshot.source as SourceId, t.id))?.(false)}
                        title="Back to this site's main tasks"
                        aria-label={`Move ${t.title} back to the main tasks`}
                      >
                        Back
                      </button>
                    ) : null}
                  </span>
                  <span />
                </li>
              );
            })}
          </ul>
        </details>
      ))}
    </>
  );
}

/** One site inside a Sites group: icon + name (open its page), open count, ↗ site, fold; then its lists. */
/** The bar above a site's tasks while you pick tasks to group: make a new list, or add to one you have. */
function ListMaker({
  site,
  picked,
  done,
}: {
  site: SourceId;
  picked: string[];
  done: () => void;
}) {
  const store = useSiteListStore();
  const mine = Object.values(store).filter((l) => l && !l.gone && l.site === site);
  const [name, setName] = useState("");
  const [into, setInto] = useState("");
  const n = picked.length;
  const go = () => {
    if (!n) return;
    if (into) addToSiteList(into, picked);
    else createSiteList(site, name, picked);
    done();
  };
  return (
    <div className="sk-listmaker" role="group" aria-label="Group tasks into a list">
      <span className="sk-cap">
        {n ? `${n} picked — they leave the pool and live in the list` : "Tap the circles of the tasks to group"}
      </span>
      <div>
        {mine.length ? (
          <select value={into} onChange={(e) => setInto(e.target.value)} aria-label="Add to an existing list">
            <option value="">New list…</option>
            {mine.map((l) => (
              <option key={l.id} value={l.id}>
                Add to “{l.name}”
              </option>
            ))}
          </select>
        ) : null}
        {into ? null : (
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Name the list — e.g. Storefront"
            aria-label="List name"
            maxLength={60}
          />
        )}
        <button type="button" className="sk-btn is-small" disabled={!n || (!into && !name.trim())} onClick={go}>
          {into ? "Add to list" : "Make list"}
        </button>
        <button type="button" className="sk-btn is-small is-quiet" onClick={done}>
          Cancel
        </button>
      </div>
    </div>
  );
}

function SiteBlock({
  source,
  snapshot,
  onEnter,
  onOpen,
  onCompleteFeatured,
  onCompleteTask,
  onStarTask,
  extra,
  tabbed,
}: {
  source: SourceDefinition;
  snapshot: SourceSnapshot;
  onEnter: () => void;
  onOpen: () => void;
  onCompleteFeatured?: (item: FeaturedItem) => void;
  onCompleteTask?: (task: TaskItem) => void;
  onStarTask?: (task: TaskItem) => void;
  extra?: ReactNode;
  /** In the site tabs the card always opens (the tab is the choice); folding it isn't remembered. */
  tabbed?: boolean;
}) {
  const showSync =
    isConnectorSource(source.id) && Boolean(snapshot.refreshedAt);
  // TickTick: starred items sit at the top of their own Tasks / Habits column; only starred items
  // that aren't among the open tasks stay in the starred list above.
  const inline = source.id === "ticktick";
  const featuredAbove = inline
    ? snapshot.featured.filter(
        (f) =>
          !snapshot.tasks.some((t) => t.id === f.id && t.status !== "done"),
      )
    : snapshot.featured;
  const [collapsed, setCollapsed] = useState(
    () =>
      !tabbed &&
      readSaved<string[]>(STORAGE_KEYS.collapsedCards, []).includes(source.id),
  );
  const toggleCollapsed = () => {
    const next = !collapsed;
    if (tabbed) return setCollapsed(next);
    const saved = readSaved<string[]>(STORAGE_KEYS.collapsedCards, []).filter(
      (id) => id !== source.id,
    );
    writeSaved(
      STORAGE_KEYS.collapsedCards,
      next ? [...saved, source.id] : saved,
    );
    setCollapsed(next);
  };
  const links = source.relatedLinks || [];
  // Grouping tasks into a list (the middle rung: task → list → goal).
  const [grouping, setGrouping] = useState(false);
  const [picked, setPicked] = useState<Set<string>>(() => new Set());
  const togglePick = (id: string) =>
    setPicked((p) => {
      const n = new Set(p);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const stopGrouping = () => {
    setGrouping(false);
    setPicked(new Set());
  };

  const { lanes } = usePriorityPins();
  const focusLinks = useFocusLinks();
  const shipCover = useShipCover();
  const { base, deduct, value } = shownMetric(source.id, snapshot, lanes, (k, t) => inFocusPlan(focusLinks, k, t), shipCover);
  const mainLabel = deduct
    ? `${base.label} · ${deduct} in Doing now`
    : base.label;
  const consumed = new Set(base.consumes || [base.key]);
  // Only stats that have a value — a row of "— applied today" placeholders is noise.
  const stats = source.metrics
    .filter(
      (m) =>
        !consumed.has(m.key) &&
        !["—", "0"].includes(String(metricValue(snapshot.metrics, m.key))),
    )
    .slice(0, source.id === "role" || source.id === "resale" ? 4 : 2);
  const sub = [
    ...stats.map(
      (m) => `${metricValue(snapshot.metrics, m.key)} ${m.label.toLowerCase()}`,
    ),
    source.label,
    showSync ? syncText(snapshot.refreshedAt) : "",
  ].filter(Boolean);

  return (
    <section
      className={`sk-src${source.placeholder ? " is-placeholder" : ""}`}
      data-site={source.id}
      aria-label={source.name}
    >
      <div className="sk-srch">
        <button
          type="button"
          className="sk-ricon"
          onClick={onEnter}
          title={`Open ${source.name} page`}
          aria-label={`Open ${source.name} page`}
        >
          <SiteIcon source={source.id} className="sk-siteicon" />
        </button>
        <button
          type="button"
          className="sk-hl sk-srch-name"
          onClick={onEnter}
          title={source.action}
        >
          {source.name}
        </button>
        <span
          className={`sk-count${value ? "" : " is-zero"}`}
          title={`${Number.isFinite(value) ? value : "—"} ${mainLabel.toLowerCase()}`}
        >
          {Number.isFinite(value) ? value.toLocaleString() : "—"}
        </span>
        {source.url ? (
          <button
            type="button"
            className="sk-ricon"
            onClick={onOpen}
            title={`Open ${source.shortName} site`}
            aria-label={`Open ${source.shortName} site`}
          >
            <Icon name="external" size={14} />
          </button>
        ) : null}
        {source.id !== "self" ? (
          <button
            type="button"
            className="sk-ricon"
            aria-pressed={grouping}
            onClick={() => (grouping ? stopGrouping() : setGrouping(true))}
            title="Group tasks into a list"
            aria-label={`Group ${source.shortName} tasks into a list`}
          >
            <Icon name="steps" size={14} />
          </button>
        ) : null}
        <button
          type="button"
          className={`sk-ricon sk-srcfold${collapsed ? "" : " is-open"}`}
          aria-expanded={!collapsed}
          aria-label={`${collapsed ? "Expand" : "Collapse"} ${source.name}`}
          title={collapsed ? "Expand" : "Collapse to header"}
          onClick={toggleCollapsed}
        >
          <Icon name="chevronDown" size={14} />
        </button>
      </div>
      {sub.length || links.length ? (
        <p className="sk-sec sk-srcsub">
          {sub.join(" · ")}
          {links.map((link) => (
            <a
              key={link.url}
              className="sk-link"
              href={link.url}
              target="_blank"
              rel="noopener noreferrer"
            >
              {link.label}
            </a>
          ))}
        </p>
      ) : null}
      {collapsed ? null : (
        <div className="sk-srcbody">
          {/* Self's body is the Self tool itself; other sites' extras (Radall's money due) go below the tasks */}
          {source.id === "self" ? extra : null}
          {extra && source.id === "self" ? null : (
            <div className={source.id === "ticktick" ? "sk-tt-split" : "sk-srcbody-tasks"}>
              {/* TickTick: habits (rings + its focus) on the left, tasks on the right. */}
              {source.id === "ticktick" && extra ? <div className="sk-tt-split-l">{extra}</div> : null}
              <div className="sk-tt-split-r">
              {featuredAbove.length ? (
                <SiteStarred
                  sourceId={source.id}
                  snapshot={{ ...snapshot, featured: featuredAbove }}
                  onComplete={onCompleteFeatured}
                />
              ) : null}
              {grouping ? (
                <ListMaker
                  site={source.id}
                  picked={[...picked]}
                  done={stopGrouping}
                />
              ) : null}
              <SiteTasks
                sourceId={source.id}
                snapshot={snapshot}
                pick={grouping ? { picked, toggle: togglePick } : undefined}
                exclude={
                  inline
                    ? undefined
                    : new Set(snapshot.featured.map((f) => f.id))
                }
                starred={
                  inline
                    ? new Set(snapshot.featured.map((f) => f.id))
                    : undefined
                }
                onComplete={onCompleteTask}
                onStar={onStarTask}
                split={inline}
              />
              </div>
            </div>
          )}
          {source.id === "self" || source.id === "ticktick" ? null : extra}
          <SiteShelves snapshot={snapshot} />
        </div>
      )}
    </section>
  );
}

const openOf = (snapshot: SourceSnapshot) =>
  snapshot.tasks.filter(isLate).length;

/** "14 to do · 2 overdue · TickTick 7, Radall 3" — the folded group still says where the work is. */
function rowMeta(
  ids: SourceId[],
  counts: Record<string, number>,
  snapshots: Record<SourceId, SourceSnapshot>,
) {
  const total = ids.reduce((sum, id) => sum + counts[id], 0);
  const late = ids.reduce((sum, id) => sum + openOf(snapshots[id]), 0);
  const bySite = ids
    .filter((id) => counts[id])
    .map((id) => `${sourceById[id].shortName} ${counts[id]}`);
  return [`${total} to do`, late ? `${late} overdue` : "", bySite.join(", ")]
    .filter(Boolean)
    .join(" · ");
}

/**
 * "Show it now" for a Later task: clears the day Life Hub set (task pop-out Day, or a Self task's own day).
 * A day that came from its site (Role Hub's "Do on") can only change there, so there's nothing to clear here.
 */
function clearStartDay(sid: SourceId, t: TaskItem, lanes: ReturnType<typeof usePriorityPins>["lanes"]): (() => void) | undefined {
  const key = pinKey(sid, t.id);
  if (lanes[key]?.due) return () => updatePinDetails(key, { due: undefined });
  const selfId = sid === "self" ? t.id : t.id.startsWith("self:") ? t.id.slice(5) : undefined;
  if (selfId && loadSelfItems().some((i) => i.id === selfId && i.due)) return () => { setSelfDue(selfId, undefined); window.dispatchEvent(new Event(SELF_ITEMS_EVENT)); };
  return undefined;
}

export function SitesSection({
  snapshots,
  enter,
  openSource,
  onCompleteFeatured,
  onCompleteTask,
  onStarTask,
  extra,
}: {
  snapshots: Record<SourceId, SourceSnapshot>;
  enter: (id: SpaceId) => void;
  openSource: (id: SourceId) => void;
  onCompleteFeatured: (source: SourceId, item: FeaturedItem) => void;
  onCompleteTask: (source: SourceId, task: TaskItem) => void;
  onStarTask: (source: SourceId, task: TaskItem) => void;
  /** Per-site panels: Self's Captures tool, Radall's money due */
  extra?: Partial<Record<SourceId, ReactNode>>;
}) {
  const { lanes } = usePriorityPins();
  const focusLinks = useFocusLinks();
  const shipCover = useShipCover();
  const all = SITE_ROWS.flatMap((r) => r.ids);
  const counts = Object.fromEntries(
    all.map((id) => [id, shownMetric(id, snapshots[id], lanes, (k, t) => inFocusPlan(focusLinks, k, t), shipCover).value || 0]),
  ) as Record<string, number>;
  const total = all.reduce((sum, id) => sum + counts[id], 0);
  const sites = all.filter((id) => counts[id]).length;
  const late = all.reduce((sum, id) => sum + openOf(snapshots[id]), 0);
  const summary = [
    `${total} open across ${plural(sites, "site")}`,
    late ? `${late} overdue` : "",
  ]
    .filter(Boolean)
    .join(" · ");

  const block = (id: SourceId) => (
    <SiteBlock
      key={id}
      source={sourceById[id]}
      snapshot={snapshots[id]}
      onEnter={() => enter(id)}
      onOpen={() => openSource(id)}
      onCompleteFeatured={(item) => onCompleteFeatured(id, item)}
      onCompleteTask={(task) => onCompleteTask(id, task)}
      onStarTask={(task) => onStarTask(id, task)}
      extra={extra?.[id]}
    />
  );

  const [ops, role, vent] = SITE_ROWS;
  return (
    <Section id="sites" title="Sites" summary={summary}>
      <FoldGroup
        id={`row-${ops.ids.join("-")}`}
        tone={ops.tone}
        icon={ops.icon}
        title={ops.title}
        meta={rowMeta(ops.ids, counts, snapshots)}
      >
        {/* TickTick (wide, tasks | habits) over Radall; Self over Gmail; Outlook over Repair. */}
        <div className="sk-ops-grid">
          <div className="sk-col">
            {block("ticktick")}
            {block("radall")}
          </div>
          <div className="sk-col">
            {block("self")}
            {block("gmail")}
          </div>
          <div className="sk-col">
            {block("outlook")}
            {block("repair")}
          </div>
        </div>
      </FoldGroup>
      {[role, vent].map((r) => (
        <FoldGroup
          key={r.title}
          id={`row-${r.ids.join("-")}`}
          tone={r.tone}
          icon={r.icon}
          title={r.title}
          meta={rowMeta(r.ids, counts, snapshots)}
        >
          <div
            className="sk-cols"
            style={{ "--cols": r.ids.length } as CSSProperties}
          >
            {r.ids.map((id) => (
              <div key={id} className="sk-col">
                {block(id)}
              </div>
            ))}
          </div>
        </FoldGroup>
      ))}
    </Section>
  );
}

/** What kind of item a row is, shown as one small symbol instead of an extra line. */
function typeOf(sid: SourceId, t: TaskItem): { icon: IconName; label: string } {
  if (t.kind === "list" || t.kind === "mix") return { icon: "steps", label: "List" };
  if (t.kind === "project") return { icon: "folder", label: "Project" };
  if (t.kind === "mail" || sid === "gmail" || sid === "outlook") return { icon: "mail", label: "Email" };
  if (sid === "role") return { icon: "briefcase", label: "Role" };
  if (sid === "resale") return { icon: "tag", label: "Listing" };
  return { icon: "check", label: "Task" };
}

/** Self B-list: open B-list tasks and lists, for the All tab's Self box. */
function useSelfBList(): Array<{ id: string; title: string; list?: boolean }> {
  const store = useSiteListStore();
  const [items, setItems] = useState(() => loadSelfItems());
  useEffect(() => {
    const on = () => setItems(loadSelfItems());
    window.addEventListener("storage", on);
    window.addEventListener("lifehub:local-write", on);
    return () => {
      window.removeEventListener("storage", on);
      window.removeEventListener("lifehub:local-write", on);
    };
  }, []);
  const tasks = items.filter((i) => i.blist && !i.done && !i.home).map((i) => ({ id: i.id, title: i.title }));
  const lists = Object.values(store)
    .filter((l) => l.site === "self" && l.blist && !l.gone)
    .map((l) => ({ id: l.id, title: l.name, list: true }));
  return [...lists, ...tasks];
}

/** Open projects by site (shared focus record), kept fresh when a project changes anywhere. */
type AllShow = "tasks" | "projects" | "both";
const ALL_SHOW_KEY = "lifehub-all-show";
type ProjectRow = { id: string; title: string; site?: string; kind?: string; done?: boolean; venture?: string; siteLists?: string[] };
function useOpenProjects(): Record<string, ProjectRow[]> {
  const read = () =>
    ["lifehub-focus-now2", "lifehub-focus-weeks2", "lifehub-focus-ongoing"].flatMap(
      (k) => readSaved<{ items?: ProjectRow[] }>(k, { items: [] }).items || [],
    );
  const [items, setItems] = useState<ProjectRow[]>(read);
  useEffect(() => {
    const on = () => setItems(read());
    window.addEventListener(FOCUS_LIST_EVENT, on);
    window.addEventListener("storage", on);
    window.addEventListener("lifehub:local-write", on);
    return () => {
      window.removeEventListener(FOCUS_LIST_EVENT, on);
      window.removeEventListener("storage", on);
      window.removeEventListener("lifehub:local-write", on);
    };
  }, []);
  const out: Record<string, ProjectRow[]> = {};
  // Venture Lab pursuit cards live only under Active Pursuits (below Short-term focus), never here.
  for (const p of items) if (p && !p.done && !p.venture && isProject(p) && p.title) (out[p.site || "self"] ||= []).push(p);
  return out;
}

/** Site lists held by an open project: they show inside the project, not as their own rows in the All tab. */
function projectListIds(projects: Record<string, ProjectRow[]>): Set<string> {
  return new Set(Object.values(projects).flatMap((ps) => ps.flatMap((p) => p.siteLists || [])));
}

/** A task kept out of the All tab: its lock hasn't opened, or a subtask marked "locks this task" is still open. */
function lockedOut(
  key: string,
  lanes: Record<string, LaneEntry | undefined>,
  snapshots: Record<SourceId, SourceSnapshot>,
  ledger: CompletionLedger,
  selfDone: Set<string>,
): boolean {
  const e = lanes[key];
  if (!e) return false;
  if (e.lock) {
    const i = key.indexOf(":");
    if (lockNow(key.slice(0, i) as SourceId, key.slice(i + 1))?.open === false) return true;
  }
  return (e.subs || []).some((b) => {
    if (!b.locks) return false;
    if (!b.pin) return !b.done;
    if (taskDone(ledger, b.pin)) return false;
    const i = b.pin.indexOf(":");
    const site = b.pin.slice(0, i) as SourceId;
    const id = b.pin.slice(i + 1);
    if (site === "self" && selfDone.has(id)) return false;
    const t = snapshots[site]?.tasks.find((x) => x.id === id);
    return !t || t.status !== "done";
  });
}

/** Music Hub's open tasks and research: they show in Jots (marked Task or Research), not All (Randy 2026-12-23).
 * Same rules as the All tab: not habits, not in Doing Now, not held by a project, not locked. Soonest first. */
function useMusicJotTasks(snapshots: Record<SourceId, SourceSnapshot>): TaskItem[] {
  const { lanes } = usePriorityPins();
  const heldLists = projectListIds(useOpenProjects());
  const ledger = loadLedger();
  const selfDone = new Set(loadSelfItems().filter((i) => i.done).map((i) => i.id));
  return (snapshots.music?.tasks || [])
    .filter(
      (t) =>
        t.status !== "done" &&
        !isHabit(t) &&
        !lanes[pinKey("music", t.id)]?.lane &&
        !(t.kind === "list" && heldLists.has(t.id.slice(5))) &&
        !lockedOut(pinKey("music", t.id), lanes, snapshots, ledger, selfDone),
    )
    .sort((a, b) => (a.due ? a.due.slice(0, 10) : "9999").localeCompare(b.due ? b.due.slice(0, 10) : "9999"));
}

/** The "All" tab: every open task from every site in one list, soonest first; drag any row into Doing Now.
 * One box per site (in site order), small one-line rows inside, boxes packed into columns. */
function AllTasks({
  snapshots,
  onCompleteTask,
  onOpenSite,
}: {
  snapshots: Record<SourceId, SourceSnapshot>;
  onCompleteTask: (source: SourceId, task: TaskItem) => void;
  /** B-list tasks aren't in the task panel: they open their site's page, where its B-list lives. */
  onOpenSite?: (id: SourceId) => void;
}) {
  const { lanes } = usePriorityPins();
  const shipCover = useShipCover();
  const projects = useOpenProjects();
  const bList = useSelfBList();
  const ip = useInProgress();
  const heldLists = projectListIds(projects);
  const ledger = loadLedger();
  const selfDone = new Set(loadSelfItems().filter((i) => i.done).map((i) => i.id));
  // Which sites' B-list folds are open in All (folded to start).
  const [bOpen, setBOpen] = useState<Set<string>>(() => new Set());
  const toggleB = (sid: string) =>
    setBOpen((was) => {
      const next = new Set(was);
      if (next.has(sid)) next.delete(sid);
      else next.add(sid);
      return next;
    });
  // The Action List's Ship Items (or a project holding it) already stands for every site's Ship Items list.
  const shipMixLive = Object.entries(lanes).some(
    ([k, e]) => k.startsWith("mix:") && e && !e.gone && e.auto === SHIP_MIX.auto,
  );
  // Show filter: tasks only, projects only, or both (remembered on this device).
  const [show, setShowRaw] = useState<AllShow>(() => {
    try {
      const v = localStorage.getItem(ALL_SHOW_KEY);
      return v === "tasks" || v === "projects" ? v : "both";
    } catch {
      return "both";
    }
  });
  const setShow = (v: AllShow) => {
    setShowRaw(v);
    try {
      localStorage.setItem(ALL_SHOW_KEY, v);
    } catch {
      /* private mode */
    }
  };
  const ids = SITE_ROWS.flatMap((r) => r.ids);
  const byDue = (a: TaskItem, b: TaskItem) =>
    (a.due ? a.due.slice(0, 10) : "9999").localeCompare(b.due ? b.due.slice(0, 10) : "9999");
  // One box per site, in the sites' order; items inside soonest first.
  const boxes = ids
    .map((sid) => ({
      sid,
      tasks:
        show === "projects"
          ? []
          : (snapshots[sid]?.tasks || [])
              .filter(
                (t) =>
                  t.status !== "done" &&
                  !isHabit(t) &&
                  !isJotTask(sid) &&
                  !lanes[pinKey(sid, t.id)]?.lane &&
                  !(shipMixLive && t.id.startsWith("list:shipping:")) &&
                  // A Ship Items list whose items are all in his own lists already would count them twice (Randy 2026-12-26).
                  !shipListCovered(sid, t, shipCover) &&
                  !(t.kind === "list" && heldLists.has(t.id.slice(5))) &&
                  !lockedOut(pinKey(sid, t.id), lanes, snapshots, ledger, selfDone),
              )
              .sort(byDue),
      // A project in Doing Now (on its own or inside an Action List list) shows there, not here too.
      projects: show === "tasks" ? [] : (projects[sid] || []).filter((p) => !cardInDoingNow(lanes, p.id)),
    }))
    .map((b) => ({
      ...b,
      // Each site's B-list, folded under its box: Self's comes from the Self page's B-list, the rest from the site's B-list shelf.
      blist: (show === "projects"
        ? []
        : b.sid === "self"
          ? bList.map((x) => ({ ...x, key: pinKey("self", x.list ? `list:${x.id}` : x.id) }))
          : (snapshots[b.sid]?.shelves?.find((x) => x.id === "blist")?.items || []).map((t) => ({
              id: t.siteListId || t.id,
              title: t.title,
              list: Boolean(t.siteListId),
              key: pinKey(b.sid, t.id),
            }))
      ).filter((x) => !lanes[x.key]?.lane),
      // Tasks with a start day still ahead (lib/scheduled.ts): off the count, folded under the box until that day.
      later: show === "projects" ? [] : snapshots[b.sid]?.shelves?.find((x) => x.id === LATER_SHELF.id)?.items || [],
    }))
    .filter((b) => b.tasks.length || b.projects.length || b.blist.length || b.later.length);
  const total = boxes.reduce(
    (n, b) => n + b.tasks.length + b.projects.length,
    0,
  );
  const bListItem = (key: string, on: boolean) => {
    const move = bListMove(key);
    return {
      label: on ? "Move to B-list" : "Back to main tasks",
      hidden: !move,
      onSelect: () => move?.(on),
    };
  };
  const row = (sid: SourceId, t: TaskItem, extra = "") => {
    const key = pinKey(sid, t.id);
    const when = whenOf(t);
    const type = typeOf(sid, t);
    const isList = t.kind === "list";
    const open = () => (isList ? openSiteList(t.id.slice(5)) : openTaskPanel(key));
    return (
      <MenuRow key={key} className={`sk-all-row${extra}`} dragProps={dragFrom(key)} title={t.title} items={() => [ip.menuItem(key), bListItem(key, true)]}>
        {isList ? (
          <span className="sk-all-lead" aria-hidden="true" />
        ) : (
          <Circle onDone={() => onCompleteTask(sid, t)} label={`Done: ${t.title}`} className={ip.checkClass(key)} />
        )}
        <button
          type="button"
          className="sk-all-main"
          onClick={open}
          title={[t.title, type.label, when.text].filter(Boolean).join(" · ")}
        >
          <span className="sk-all-type" aria-label={type.label} title={type.label}>
            <Icon name={type.icon} size={12} />
          </span>
          <span className="sk-all-t"><span className={isList ? ip.lineClass(key) : undefined}>{t.title}</span></span>
        </button>
        {when.text ? <span className={`sk-all-when${when.late ? " is-late" : ""}`}>{when.text}</span> : null}
      </MenuRow>
    );
  };
  // A task on the Later shelf: same row, its start day on the right; the menu can bring it back now.
  const laterRow = (sid: SourceId, t: TaskItem) => {
    const key = pinKey(sid, t.id);
    const clear = clearStartDay(sid, t, lanes);
    return (
      <MenuRow
        key={`later-${key}`}
        className="sk-all-row is-later"
        title={t.title}
        items={() => [ip.menuItem(key), { label: "Show it now (clear its day)", hidden: !clear, onSelect: () => clear?.() }]}
      >
        <Circle onDone={() => onCompleteTask(sid, t)} label={`Done: ${t.title}`} className={ip.checkClass(key)} />
        <button
          type="button"
          className="sk-all-main"
          onClick={() => openTaskPanel(key)}
          title={`${t.title} · shows on ${shortDay(t.startsOn!)} · open to change its day`}
        >
          <span className="sk-all-type" aria-label="Later" title="Later">
            <Icon name="clock" size={12} />
          </span>
          <span className="sk-all-t"><span>{t.title}</span></span>
        </button>
        <span className="sk-all-when is-later">{shortDay(t.startsOn!)}</span>
      </MenuRow>
    );
  };
  return (
    <Group
      tone="open"
      icon="todo"
      className="sk-dense sk-alltasks"
      title="All tasks"
      meta={`${total} open across ${plural(boxes.length, "site")} · habits stay in TickTick`}
      actions={
        <div className="sk-seg sk-all-show" role="group" aria-label="Show">
          {(
            [
              ["tasks", "Tasks"],
              ["projects", "Projects"],
              ["both", "Projects & tasks"],
            ] as const
          ).map(([id, label]) => (
            <button key={id} type="button" aria-pressed={show === id} onClick={() => setShow(id)}>
              {label}
            </button>
          ))}
        </div>
      }
    >
      {boxes.length ? (
        <div className="sk-all-boxes">
          {boxes.map(({ sid, tasks, projects: projs, blist, later }) => (
            <section key={sid} className="sk-all-box" data-site={sid}>
              <h4 className="sk-all-boxh">
                <span>{sourceById[sid].shortName}</span>
                <span className="sk-all-n">{tasks.length + projs.length}</span>
              </h4>
              {projs.map((p) => (
                <MenuRow key={`p-${p.id}`} className="sk-all-row is-project" dragProps={dragProject(p.id)} title={p.title} items={() => [ip.menuItem(focusCardProgressKey(p.id))]}>
                  <span className="sk-all-lead" aria-hidden="true" />
                  <button type="button" className="sk-all-main" onClick={() => openProject(p.id)} title={`${p.title} · Project`}>
                    <span className="sk-all-type" aria-label="Project" title="Project">
                      <Icon name="folder" size={12} />
                    </span>
                    <span className="sk-all-t"><span className={ip.lineClass(focusCardProgressKey(p.id))}>{p.title}</span></span>
                  </button>
                </MenuRow>
              ))}
              {tasks.map((t) => row(sid, t))}
              {later.length ? (
                <>
                  <button
                    type="button"
                    className="sk-all-subh"
                    aria-expanded={bOpen.has(`later:${sid}`)}
                    onClick={() => toggleB(`later:${sid}`)}
                    title={bOpen.has(`later:${sid}`) ? "Fold Later" : "Show Later: tasks with a start day still ahead, not counted until then"}
                  >
                    <Icon name="chevron" size={9} className={bOpen.has(`later:${sid}`) ? "is-open" : ""} />
                    Later <span className="sk-all-n">{later.length}</span>
                  </button>
                  {bOpen.has(`later:${sid}`) && later.map((t) => laterRow(sid, t))}
                </>
              ) : null}
              {blist.length ? (
                <>
                  <button
                    type="button"
                    className="sk-all-subh"
                    aria-expanded={bOpen.has(sid)}
                    onClick={() => toggleB(sid)}
                    title={bOpen.has(sid) ? "Fold the B-list" : "Show the B-list: not a priority, not counted"}
                  >
                    <Icon name="chevron" size={9} className={bOpen.has(sid) ? "is-open" : ""} />
                    B-list <span className="sk-all-n">{blist.length}</span>
                  </button>
                  {bOpen.has(sid) &&
                    blist.map((b) => (
                      <MenuRow
                        key={`bl-${b.key}`}
                        className="sk-all-row"
                        title={b.title}
                        items={() => [ip.menuItem(b.key), bListItem(b.key, false)]}
                      >
                        <span className="sk-all-lead" aria-hidden="true" />
                        <button
                          type="button"
                          className="sk-all-main"
                          onClick={() => (b.list ? openSiteList(b.id) : onOpenSite?.(sid))}
                          title={`${b.title} · B-list ${b.list ? "list" : `task · opens ${sourceById[sid].shortName}`}`}
                        >
                          <span className="sk-all-type" aria-label={b.list ? "List" : "Task"} title={b.list ? "List" : "Task"}>
                            <Icon name={b.list ? "steps" : "check"} size={12} />
                          </span>
                          <span className="sk-all-t"><span className={ip.lineClass(b.key)}>{b.title}</span></span>
                        </button>
                      </MenuRow>
                    ))}
                </>
              ) : null}
            </section>
          ))}
        </div>
      ) : (
        <p className="sk-empty">Nothing open on any site.</p>
      )}
    </Group>
  );
}

/**
 * Sites as tabs under Doing Now: the tab you pick stays put while Doing Now stays on top, so a
 * task (or TickTick habit) can be dragged straight up into it. Same site order as the rows.
 */
/** The All tab's count (also shown in the Doing Now & Sites head). Same rule as each site's count:
 *  what's in Doing Now or organized into a focus isn't counted again. */
export function useAllCount(snapshots: Record<SourceId, SourceSnapshot>) {
  const { lanes } = usePriorityPins();
  const focusLinks = useFocusLinks();
  const shipCover = useShipCover();
  return SITE_ROWS.flatMap((r) => r.ids)
    .flatMap((sid) => (snapshots[sid]?.tasks || []).map((t) => ({ sid, t })))
    .filter(
      ({ sid, t }) =>
        t.status !== "done" &&
        !isHabit(t) &&
        !isJotTask(sid) &&
        !lanes[pinKey(sid, t.id)]?.lane &&
        !inFocusPlan(focusLinks, pinKey(sid, t.id), t.title) &&
        !shipListCovered(sid, t, shipCover),
    ).length;
}

export function SitesTabs({
  snapshots,
  enter,
  openSource,
  onCompleteFeatured,
  onCompleteTask,
  onStarTask,
  extra,
  jots,
}: {
  snapshots: Record<SourceId, SourceSnapshot>;
  enter: (id: SpaceId) => void;
  openSource: (id: SourceId) => void;
  onCompleteFeatured: (source: SourceId, item: FeaturedItem) => void;
  onCompleteTask: (source: SourceId, task: TaskItem) => void;
  onStarTask: (source: SourceId, task: TaskItem) => void;
  extra?: Partial<Record<SourceId, ReactNode>>;
  /** Self captures for the Jots tab (thoughts, ideas, voice memos). */
  jots?: JotsSelf;
}) {
  const { lanes } = usePriorityPins();
  const focusLinks = useFocusLinks();
  const shipCover = useShipCover();
  const all = SITE_ROWS.flatMap((r) => r.ids);
  const [saved, setSaved] = useState(() =>
    readSaved<string>("sk-sites-tab", "all"),
  );
  const id: SourceId | "all" | "jots" = saved === "jots"
    ? "jots"
    : (all as string[]).includes(saved)
      ? (saved as SourceId)
      : "all";
  const allCount = useAllCount(snapshots);
  const musicTasks = useMusicJotTasks(snapshots);
  const jotsCount = useJotsCount(musicTasks, jots?.captures);
  // Fold just the open site away (Doing Now above stays); picking a tab opens it again.
  const [shut, setShut] = useState(() => readSaved<boolean>("sk-sites-shut", false));
  const setShutSaved = (v: boolean) => {
    setShut(v);
    writeSaved("sk-sites-shut", v);
  };
  const pick = (next: SourceId | "all" | "jots") => {
    setSaved(next);
    writeSaved("sk-sites-tab", next);
    if (shut) setShutSaved(false);
  };
  return (
    <div className="sk-sitetabs">
      <div className="sk-sitetabs-bar">
      <SegTabs<SourceId | "all" | "jots">
        label="Sites"
        value={id}
        onPick={pick}
        items={[
          // All and Jots read as a pair: each its own glowing text colour, set apart from the site tabs.
          { id: "all", label: "All", count: allCount, className: "sk-tab-all" },
          { id: "jots", label: "Jots", count: jotsCount, className: "sk-tab-jots" },
          ...all.map((sid) => ({
            id: sid as SourceId | "all" | "jots",
            label: sourceById[sid].shortName,
            count: shownMetric(sid, snapshots[sid], lanes, (k, t) => inFocusPlan(focusLinks, k, t), shipCover).value || 0,
            className: `sk-tab-${sid}`,
          })),
        ]}
      />
      <button
        type="button"
        className="sk-ricon sk-sitefold"
        aria-expanded={!shut}
        aria-label={shut ? "Show the site below" : "Hide the site below"}
        title={shut ? "Show the site" : "Hide the site (Doing Now stays)"}
        onClick={() => setShutSaved(!shut)}
      >
        <Icon name="chevronDown" size={14} />
      </button>
      </div>
      {shut ? null : <div className="sk-pane" key={id}>
        {id === "all" ? (
          <AllTasks snapshots={snapshots} onCompleteTask={onCompleteTask} onOpenSite={openSource} />
        ) : id === "jots" ? (
          <Jots musicTasks={musicTasks} onCompleteTask={onCompleteTask} self={jots} />
        ) : (
          <SiteBlock
            tabbed
            source={sourceById[id]}
            snapshot={snapshots[id]}
            onEnter={() => enter(id)}
            onOpen={() => openSource(id)}
            onCompleteFeatured={(item) => onCompleteFeatured(id, item)}
            onCompleteTask={(task) => onCompleteTask(id, task)}
            onStarTask={(task) => onStarTask(id, task)}
            extra={extra?.[id]}
          />
        )}
      </div>}
    </div>
  );
}

/** Today › Sites: a list of every site grouped like the sidebar; picking one opens that site right here. */
const DOING_NOW = "doing-now";
const ALL_SITES = "all";
const JOTS = "jots";

export function SitePicker({
  snapshots,
  enter,
  openSource,
  onCompleteFeatured,
  onCompleteTask,
  onStarTask,
  extra,
  storeKey = "sk-today-site",
  doingNow,
  jots,
}: {
  snapshots: Record<SourceId, SourceSnapshot>;
  enter: (id: SpaceId) => void;
  openSource: (id: SourceId) => void;
  onCompleteFeatured: (source: SourceId, item: FeaturedItem) => void;
  onCompleteTask: (source: SourceId, task: TaskItem) => void;
  onStarTask: (source: SourceId, task: TaskItem) => void;
  /** Per-site body extras, same as Home's site tabs (Self = its captures + focus tasks). */
  extra?: Partial<Record<SourceId, ReactNode>>;
  /** Saved pick: each Split pane has its own, so the two panes don't mirror each other. */
  storeKey?: string;
  /** The Doing Now board (Action List + On Deck): first choice in the dropdown. */
  doingNow?: ReactNode;
  /** Self captures for the Jots choice. */
  jots?: JotsSelf;
}) {
  const { lanes } = usePriorityPins();
  const focusLinks = useFocusLinks();
  const shipCover = useShipCover();
  const all = SITE_ROWS.flatMap((r) => r.ids) as string[];
  const [saved, setSaved] = useState(() => readSaved<string>(storeKey, ""));
  const id = all.includes(saved) ? (saved as SourceId) : null;
  const showDoing = Boolean(doingNow) && saved === DOING_NOW;
  const showAll = saved === ALL_SITES;
  const showJots = saved === JOTS;
  const musicTasks = useMusicJotTasks(snapshots);
  const pick = (next: string) => {
    setSaved(next);
    writeSaved(storeKey, next);
  };
  // Same count as Home's site tabs: what's in Doing Now or organized into a focus isn't counted again.
  const countOf = (sid: SourceId) => shownMetric(sid, snapshots[sid], lanes, (k, t) => inFocusPlan(focusLinks, k, t), shipCover).value || 0;
  // In a Today pane the selector sits on the tab line beside the − % + size control (same size), not on its own row.
  const paneHead = useContext(PaneToolSlotContext);
  const bar = (
      <div className={`sk-sitepick-bar${paneHead ? " is-inbar" : ""}`}>
        {id || showDoing || showAll || showJots ? (
          <button type="button" className="sk-sitepick-back" onClick={() => pick("")} aria-label="Back to all sites" title="Back to all sites">
            <Icon name="chevron" size={12} />
            <span>All sites</span>
          </button>
        ) : null}
        <span>Site</span>
        <select value={showDoing ? DOING_NOW : showAll ? ALL_SITES : showJots ? JOTS : id || ""} onChange={(e) => pick(e.target.value)} aria-label="Pick a site">
          <option value="">Choose a site…</option>
          {doingNow ? <option value={DOING_NOW}>Doing Now</option> : null}
          <option value={ALL_SITES}>All (every open item)</option>
          <option value={JOTS}>Jots (thoughts, ideas, memos, Making)</option>
          {SITE_ROWS.map((r) => (
            <optgroup key={r.title} label={r.title}>
              {r.ids.map((sid) => (
                <option key={sid} value={sid}>{sourceById[sid].name}</option>
              ))}
            </optgroup>
          ))}
        </select>
      </div>
  );
  return (
    <div className="sk-sitepick">
      {paneHead ? createPortal(bar, paneHead) : paneHead === undefined ? bar : null}
      {showDoing ? (
        <div className="sk-pane" key={DOING_NOW}>{doingNow}</div>
      ) : showAll ? (
        <div className="sk-pane" key={ALL_SITES}>
          <AllTasks snapshots={snapshots} onCompleteTask={onCompleteTask} onOpenSite={openSource} />
        </div>
      ) : showJots ? (
        <div className="sk-pane" key={JOTS}>
          <Jots musicTasks={musicTasks} onCompleteTask={onCompleteTask} self={jots} />
        </div>
      ) : id ? (
        <div className="sk-pane" key={id}>
          <SiteBlock
            tabbed
            source={sourceById[id]}
            snapshot={snapshots[id]}
            onEnter={() => enter(id)}
            onOpen={() => openSource(id)}
            onCompleteFeatured={(item) => onCompleteFeatured(id, item)}
            onCompleteTask={(task) => onCompleteTask(id, task)}
            onStarTask={(task) => onStarTask(id, task)}
            extra={extra?.[id]}
          />
        </div>
      ) : (
        <div className="sk-sitepick-grid">
          {SITE_ROWS.map((r) => (
            <section key={r.title}>
              <h4>{r.title}</h4>
              <div>
                {r.ids.map((sid) => (
                  <button key={sid} type="button" className="sk-sitepick-btn" onClick={() => pick(sid)}>
                    {sourceById[sid].name}
                    {countOf(sid) ? <span className="sk-sitepick-count" aria-label={`${countOf(sid)} open`}>{countOf(sid)}</span> : null}
                  </button>
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
