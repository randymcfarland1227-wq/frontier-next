"use client";

/**
 * Header readouts that open a glass pop-out, like Direction (Randy, Dec 23; Habits & Tasks added Dec 26): Needs You, Done Today, Open and Habits & Tasks
 * used to scroll the page. Each now opens the same dark glass pop-out Direction uses (shared Dialog, portalled
 * into .sk-app), with one column per chunk (a brief section, or a site). Titles first; tap one to open it.
 * The numbers on the boxes are unchanged; each pop-out lists what that number counts.
 */
import type { CSSProperties, ReactNode } from "react";
import type { BriefSection } from "../../lib/dailyBrief";
import type { CompletionLedger } from "../../lib/completions";
import { isReopened } from "../../lib/completions";
import { sourceById } from "../../lib/sources";
import { openTaskPanel, pinKey } from "../../lib/priorityPins";
import type { SourceId, SpaceId, TaskItem } from "../../lib/types";
import { openMoneyDue } from "../components/MoneyPage";
import { habitTypeLabel, habitTypeOf, habitTypeRank, type HabitTypeId } from "../../lib/habitTypes";
import { useMoneyMeta } from "../../lib/moneyMeta";
import { Dialog } from "./Dialog";
import { Icon, type IconName } from "./Icon";
import "./direction.css";
import "./header-pops.css";

export type PopRow = { id: string; title: string; note?: string; late?: boolean; open?: () => void; check?: () => void; checkLabel?: string };
export type PopCol = { id: string; title: string; tone: string; rows: PopRow[]; count?: number; more?: string; open?: () => void; hint?: string };

/** One shared shell: the Direction pop-out's glass, header and columns. */
function HeadPop({
  label,
  icon,
  summary,
  cols,
  empty,
  onClose,
  footer,
}: {
  label: string;
  icon: IconName;
  summary: string;
  cols: PopCol[];
  empty: string;
  onClose: () => void;
  footer?: ReactNode;
}) {
  return (
    <Dialog label={label} onClose={onClose} className="sk-dir-pop sk-hp-pop" backClassName="sk-dir-back">
      <header className="sk-dir-head">
        <span className="sk-dir-title">
          <Icon name={icon} size={15} />
          {label}
        </span>
        <span className="sk-dir-sum">{summary}</span>
        <button type="button" className="sk-dir-x" onClick={onClose} aria-label="Close">
          <Icon name="close" size={14} />
        </button>
      </header>
      {cols.length ? (
        <div className="sk-dir-cols sk-hp-cols" style={{ "--n": Math.min(cols.length, 5) } as CSSProperties}>
          {cols.map((c, ci) => (
            <section key={c.id} className="sk-dir-col sk-hp-col" style={{ "--i": ci, "--tone": c.tone } as CSSProperties}>
              {c.open ? (
                <button
                  type="button"
                  className="sk-dir-colhead"
                  title={c.hint}
                  onClick={() => {
                    onClose();
                    c.open?.();
                  }}
                >
                  {c.title}
                  <b>{c.count ?? c.rows.length}</b>
                  <Icon name="chevron" size={11} />
                </button>
              ) : (
                <p className="sk-dir-colhead" title={c.hint}>
                  {c.title}
                  <b>{c.count ?? c.rows.length}</b>
                </p>
              )}
              {c.rows.length ? (
                <ul className="sk-hp-rows">
                  {c.rows.map((r) => (
                    <li key={r.id} className={[r.late ? "is-late" : "", r.check ? "has-check" : ""].filter(Boolean).join(" ") || undefined}>
                      {r.check ? (
                        <button type="button" className="sk-hp-check" onClick={r.check} aria-label={`${r.checkLabel || "Done"}: ${r.title}`} title={r.checkLabel || "Done"}>
                          <Icon name="check" size={10} />
                        </button>
                      ) : null}
                      {r.open ? (
                        <button
                          type="button"
                          className="sk-hp-row"
                          title={[r.title, r.note].filter(Boolean).join(" · ")}
                          onClick={() => {
                            onClose();
                            r.open?.();
                          }}
                        >
                          <span>{r.title}</span>
                          {r.note ? <small>{r.note}</small> : null}
                        </button>
                      ) : (
                        <span className="sk-hp-row" title={[r.title, r.note].filter(Boolean).join(" · ")}>
                          <span>{r.title}</span>
                          {r.note ? <small>{r.note}</small> : null}
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="sk-dir-empty">Nothing listed</p>
              )}
              {c.more ? <p className="sk-hp-more">{c.more}</p> : null}
            </section>
          ))}
        </div>
      ) : (
        <p className="sk-hp-empty">{empty}</p>
      )}
      {footer}
    </Dialog>
  );
}

const SECTION_TONE: Record<BriefSection["id"], string> = {
  money: "#ff8fa3",
  tasks: "#ffb86b",
  mail: "#6fc9ff",
  roles: "#a9a2ff",
  sales: "#7de3b5",
};
const SECTION_TITLE: Record<BriefSection["id"], string> = {
  money: "Bills due",
  tasks: "Tasks due",
  mail: "Mail",
  roles: "Role replies",
  sales: "Sales to do",
};

/** Needs You: the Daily Brief's own sections (same rows the number counts), one column each. */
export function NeedsYouPop({
  brief,
  enter,
  openBrief,
  onClose,
}: {
  brief: BriefSection[];
  enter: (id: SpaceId) => void;
  openBrief: () => void;
  onClose: () => void;
}) {
  const total = brief.reduce((n, s) => n + s.rows.length, 0);
  const cols: PopCol[] = brief
    .filter((s) => s.rows.length)
    .map((s) => ({
      id: s.id,
      title: SECTION_TITLE[s.id],
      tone: SECTION_TONE[s.id],
      hint: s.label,
      open: s.id === "money" ? () => enter("money") : undefined,
      rows: s.rows.map((r) => ({
        id: r.id,
        title: r.title,
        note: [r.off, r.note].filter(Boolean).join(" · "),
        late: r.tone === "late",
        open: r.id.startsWith("bill:")
          ? () => openMoneyDue(r.id.slice(5))
          : r.pin
            ? () => openTaskPanel(r.pin!)
            : r.go === "money"
              ? () => enter("money")
              : () => enter(r.go as SpaceId),
      })),
    }));
  return (
    <HeadPop
      label="Needs You"
      icon="bell"
      summary={total ? cols.map((c) => `${c.rows.length} ${c.title.toLowerCase()}`).join(" · ") : "All clear"}
      cols={cols}
      empty="Nothing is waiting on you right now."
      onClose={onClose}
      footer={
        <button
          type="button"
          className="sk-hp-foot"
          onClick={() => {
            onClose();
            openBrief();
          }}
        >
          Open the Daily Brief <Icon name="chevron" size={11} />
        </button>
      }
    />
  );
}

const SITE_TONES = ["#7de3b5", "#6fc9ff", "#ffb86b", "#a9a2ff", "#ff8fa3", "#f5d76e", "#8fe0ff", "#c4a7ff"];
const timeOf = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
const startOfToday = () => {
  const d = new Date();
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
};

/** Done Today: every completion recorded today (the same entries the number counts), by site, newest first. */
export function DoneTodayPop({
  ledger,
  enter,
  openReview,
  onClose,
}: {
  ledger: CompletionLedger;
  enter: (id: SpaceId) => void;
  openReview: () => void;
  onClose: () => void;
}) {
  const from = startOfToday();
  const today = Object.values(ledger.entries)
    .filter((e) => Date.parse(e.completedAt) >= from)
    .sort((a, b) => b.completedAt.localeCompare(a.completedAt));
  const bySite = new Map<SourceId, typeof today>();
  for (const e of today) bySite.set(e.source, [...(bySite.get(e.source) || []), e]);
  const cols: PopCol[] = [...bySite]
    .sort(([, a], [, b]) => b.length - a.length)
    .map(([site, list], i) => ({
      id: site,
      title: sourceById[site]?.shortName || site,
      tone: SITE_TONES[i % SITE_TONES.length],
      hint: `Open ${sourceById[site]?.name || site}`,
      open: () => enter(site),
      rows: list.map((e) => ({
        id: `${e.source}::${e.taskId}::${e.completedAt}`,
        title: e.title || e.task?.title || "Untitled",
        note: [timeOf(e.completedAt), isReopened(e) ? "unchecked since" : ""].filter(Boolean).join(" · "),
      })),
    }));
  return (
    <HeadPop
      label="Done Today"
      icon="checks"
      summary={today.length ? `${today.length} done across ${cols.length} ${cols.length === 1 ? "site" : "sites"}` : "Nothing yet today"}
      cols={cols}
      empty="Nothing finished yet today. The first one shows up here."
      onClose={onClose}
      footer={
        <button
          type="button"
          className="sk-hp-foot"
          onClick={() => {
            onClose();
            openReview();
          }}
        >
          Open Review <Icon name="chevron" size={11} />
        </button>
      }
    />
  );
}

export type OpenSite = { id: SourceId; name: string; count: number; items: TaskItem[] };

/** Open: each site's open to-dos (the same blue number each site card shows), one column per site. */
export function OpenPop({
  sites,
  enter,
  openSites,
  onClose,
}: {
  sites: OpenSite[];
  enter: (id: SpaceId) => void;
  openSites: () => void;
  onClose: () => void;
}) {
  const total = sites.reduce((n, s) => n + s.count, 0);
  const cols: PopCol[] = sites.map((s, i) => {
    const extra = s.count - s.items.length;
    return {
      id: s.id,
      title: s.name,
      tone: SITE_TONES[(i + 2) % SITE_TONES.length],
      count: s.count,
      hint: `Open ${sourceById[s.id]?.name || s.name}`,
      open: () => enter(s.id),
      more: extra > 0 ? `${extra} more on its page` : undefined,
      rows: s.items.map((t) => ({
        id: t.id,
        title: t.title,
        note: t.due ? dueNote(t.due) : undefined,
        late: Boolean(t.due && t.due.slice(0, 10) < todayKey()),
        open: () => openTaskPanel(pinKey(s.id, t.id)),
      })),
    };
  });
  return (
    <HeadPop
      label="Open"
      icon="todo"
      summary={`${total} open across ${sites.length} ${sites.length === 1 ? "site" : "sites"}`}
      cols={cols}
      empty="Nothing open on any site."
      onClose={onClose}
      footer={
        <button
          type="button"
          className="sk-hp-foot"
          onClick={() => {
            onClose();
            openSites();
          }}
        >
          Open the site rows <Icon name="chevron" size={11} />
        </button>
      }
    />
  );
}

function todayKey() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
function dueNote(due: string) {
  const day = due.slice(0, 10);
  const t = todayKey();
  if (day === t) return "due today";
  const [y, m, d] = day.split("-").map(Number);
  if (!y || !m || !d) return undefined;
  const label = new Date(y, m - 1, d).toLocaleDateString([], { month: "short", day: "numeric" });
  return day < t ? `was due ${label}` : `due ${label}`;
}

/** Habits & Tasks (Randy, Dec 26): TickTick today without a jump to the TickTick page. One column for open tasks,
 *  then open habits split by their Life Hub type (Cleaning, Marvel, Grooming…; lib/habitTypes.ts, the same types
 *  Daily Rhythm uses), one column each. No done columns (his call). Each row has a check that logs it, the same
 *  path as Home's other TickTick checks. */
const TYPE_TONE: Record<string, string> = {
  cleaning: "#5ab0ff", marvel: "#ff8fa8", grooming: "#5fd8c8", movement: "#ff8a4c", food: "#8fdc6e",
  checkins: "#a3b1c6", mind: "#b07cff", creative: "#ff6fd8", other: "#a9a2bc",
};
export function HabitsTasksPop({
  openHabits,
  openTasks,
  habitsLogged,
  tasksLogged,
  complete,
  openTickTick,
  onClose,
}: {
  openHabits: TaskItem[];
  openTasks: TaskItem[];
  habitsLogged: number;
  tasksLogged: number;
  complete?: (task: TaskItem) => void;
  openTickTick: () => void;
  onClose: () => void;
}) {
  const { meta } = useMoneyMeta();
  const byType = new Map<HabitTypeId, TaskItem[]>();
  for (const h of openHabits) {
    const t = habitTypeOf(h.id, h.title, meta);
    byType.set(t, [...(byType.get(t) || []), h]);
  }
  const habitCols: PopCol[] = [...byType]
    .sort(([a], [b]) => habitTypeRank(a) - habitTypeRank(b))
    .map(([type, list]) => ({
      id: `habits-${type}`,
      title: habitTypeLabel(type),
      tone: TYPE_TONE[type] || TYPE_TONE.other,
      hint: `Open ${habitTypeLabel(type).toLowerCase()} habits`,
      rows: list.map((h) => ({ id: h.id, title: h.title, check: complete ? () => complete(h) : undefined, checkLabel: "Check in" })),
    }));
  const cols: PopCol[] = [
    {
      id: "tasks",
      title: "Tasks",
      tone: "#6fc9ff",
      rows: openTasks.map((t) => ({
        id: t.id,
        title: t.title,
        note: t.due ? dueNote(t.due) : undefined,
        late: Boolean(t.due && t.due.slice(0, 10) < todayKey()),
        open: () => openTaskPanel(pinKey("ticktick", t.id)),
        check: complete ? () => complete(t) : undefined,
        checkLabel: "Complete",
      })),
    },
    ...habitCols,
  ];
  return (
    <HeadPop
      label="Habits & Tasks"
      icon="repeat"
      summary={`${openTasks.length} ${openTasks.length === 1 ? "task" : "tasks"} and ${openHabits.length} ${openHabits.length === 1 ? "habit" : "habits"} left · ${tasksLogged + habitsLogged} logged today`}
      cols={cols}
      empty="Nothing left from TickTick today."
      onClose={onClose}
      footer={
        <button
          type="button"
          className="sk-hp-foot"
          onClick={() => {
            onClose();
            openTickTick();
          }}
        >
          Open the TickTick page <Icon name="chevron" size={11} />
        </button>
      }
    />
  );
}
