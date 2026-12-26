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

/** Habits & Tasks (Randy, Dec 26): TickTick today in four columns instead of a jump to the TickTick page.
 *  Open habits and tasks have a check that logs them (same path as Home's other TickTick checks); the
 *  done columns are today's real completions, plus habits marked skipped. */
export function HabitsTasksPop({
  ledger,
  openHabits,
  offHabits,
  openTasks,
  complete,
  openTickTick,
  onClose,
}: {
  ledger: CompletionLedger;
  openHabits: TaskItem[];
  /** Habits marked skipped / not done today (they count as logged). */
  offHabits: TaskItem[];
  openTasks: TaskItem[];
  complete?: (task: TaskItem) => void;
  openTickTick: () => void;
  onClose: () => void;
}) {
  const from = startOfToday();
  const today = Object.values(ledger.entries)
    .filter((e) => e.source === "ticktick" && Date.parse(e.completedAt) >= from)
    .sort((a, b) => b.completedAt.localeCompare(a.completedAt));
  const doneRow = (e: (typeof today)[number]): PopRow => ({
    id: `${e.taskId}::${e.completedAt}`,
    title: e.title || e.task?.title || "Untitled",
    note: [timeOf(e.completedAt), isReopened(e) ? "unchecked since" : ""].filter(Boolean).join(" · "),
  });
  const habitsDone = today.filter((e) => e.taskId.startsWith("habit-")).map(doneRow);
  const tasksDone = today.filter((e) => !e.taskId.startsWith("habit-")).map(doneRow);
  const skipped: PopRow[] = offHabits.map((t) => ({ id: `off:${t.id}`, title: t.title, note: "skipped today" }));
  const cols: PopCol[] = [
    {
      id: "habits-open",
      title: "Habits to do",
      tone: "#5fd8c8",
      rows: openHabits.map((t) => ({
        id: t.id,
        title: t.title,
        check: complete ? () => complete(t) : undefined,
        checkLabel: "Check in",
      })),
    },
    { id: "habits-done", title: "Habits done", tone: "#7de3b5", count: habitsDone.length + skipped.length, rows: [...habitsDone, ...skipped] },
    {
      id: "tasks-open",
      title: "Tasks to do",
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
    { id: "tasks-done", title: "Tasks done", tone: "#a9a2ff", rows: tasksDone },
  ];
  const left = openHabits.length + openTasks.length;
  return (
    <HeadPop
      label="Habits & Tasks"
      icon="repeat"
      summary={`Habits ${habitsDone.length + skipped.length}/${habitsDone.length + skipped.length + openHabits.length} · Tasks ${tasksDone.length}/${tasksDone.length + openTasks.length}${left ? "" : " · all logged"}`}
      cols={cols}
      empty="Nothing from TickTick today."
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
