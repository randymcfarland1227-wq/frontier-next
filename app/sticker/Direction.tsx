"use client";

/**
 * Header "Direction" readout (took Short-term Focus's spot, same size): open short-term focus /
 * goals / projects as one split figure. Clicking it opens a glass pop-out of titles only, in side-by-side
 * columns: Short-term focus · Goals (by type) · Projects (no site, made in Self) · Site projects (by site).
 * Same records as Short-term focus, the Goals page and the project cards, so the counts always agree.
 */
import { Dsky } from "./LiftoffBits";
import { useMemo, useState } from "react";
import type { useShortTermFocus, Entry } from "../components/FocusSection";
import { isProject } from "../../lib/selfProjects";
import { goalGroupOf } from "../../lib/goalTypes";
import { sourceById } from "../../lib/sources";
import type { SourceId } from "../../lib/types";
import { Dialog } from "./Dialog";
import { Icon } from "./Icon";
import "./direction.css";

type Focus = ReturnType<typeof useShortTermFocus>;
type Group = { label?: string; items: Entry[] };
type Column = { id: string; title: string; hint: string; groups: Group[]; empty: string; open?: () => void };

const byTitle = (a: Entry, b: Entry) => a.title.localeCompare(b.title);
const groupBy = (items: Entry[], key: (e: Entry) => string): Group[] => {
  const map = new Map<string, Entry[]>();
  for (const e of items) map.set(key(e), [...(map.get(key(e)) || []), e]);
  return [...map]
    .sort(([a], [b]) => (a === "Other" ? 1 : b === "Other" ? -1 : a.localeCompare(b)))
    .map(([label, list]) => ({ label, items: list.sort(byTitle) }));
};
const unique = (items: Entry[]) => [...new Map(items.map((e) => [e.id, e])).values()];

export function useDirection(focus: Focus) {
  const [now] = focus.now;
  const [weeks] = focus.weeks;
  const [ongoing] = focus.ongoing;
  return useMemo(() => {
    // Short-term focus: exactly what its own count uses (right now, next few weeks, goals promoted into focus).
    const shortTerm = [...now, ...weeks, ...ongoing.filter((i) => i.inFocus)].filter((i) => !i.done && !isProject(i));
    // Goals: the Goals page's list, in the Goals page's groups.
    const goals = ongoing.filter((i) => !i.done && !isProject(i) && i.title);
    // Projects: open project cards (Venture Lab pursuits stay under Active Pursuits). No site = made in Self.
    const projects = unique([...now, ...weeks, ...ongoing].filter((i) => isProject(i) && !i.done && !i.venture && i.title));
    const plain = projects.filter((p) => !p.site || p.site === "self");
    const onSites = projects.filter((p) => p.site && p.site !== "self");
    return { shortTerm, goals, plain, onSites };
  }, [now, weeks, ongoing]);
}

export function DirectionReadout({
  focus,
  openFocus,
  openGoals,
}: {
  focus: Focus;
  openFocus: () => void;
  openGoals: () => void;
}) {
  const [open, setOpen] = useState(false);
  const d = useDirection(focus);
  const projects = d.plain.length + d.onSites.length;
  const parts = [
    { n: d.shortTerm.length, label: "focus" },
    { n: d.goals.length, label: "goals" },
    { n: projects, label: "projects" },
  ];
  const columns: Column[] = [
    { id: "focus", title: "Short-term focus", hint: "Open the Short-term focus tab", groups: [{ items: [...d.shortTerm].sort(byTitle) }], empty: "Nothing typed in yet", open: openFocus },
    { id: "goals", title: "Goals", hint: "Open the Goals tab", groups: groupBy(d.goals, goalGroupOf), empty: "No open goals", open: openGoals },
    { id: "plain", title: "Projects", hint: "Projects with no site", groups: [{ items: [...d.plain].sort(byTitle) }], empty: "No open projects" },
    {
      id: "sites",
      title: "Site projects",
      hint: "Projects that live in a site",
      groups: groupBy(d.onSites, (p) => sourceById[p.site as SourceId]?.name || "Other"),
      empty: "No site projects",
    },
  ];
  const count = (c: Column) => c.groups.reduce((n, g) => n + g.items.length, 0);
  const close = () => setOpen(false);
  return (
    <>
      <button
        type="button"
        className="sk-ro tone-focus sk-dir-ro"
        onClick={() => setOpen(true)}
        title="Where you're headed: open short-term focus, goals and projects — opens a quick view of their titles"
      >
        <span className="sk-ro-top">
          <span>
            <Icon name="compass" />
            Direction
          </span>
          <Icon name="chevron" className="sk-ro-chev" />
        </span>
        <b className="sk-figure sk-dir-split" aria-label={parts.map((p) => `${p.n} ${p.label}`).join(", ")}>
          {parts.map((p, i) => (
            <span key={p.label}>
              {i ? <i aria-hidden="true">/</i> : null}
              <Dsky>{String(p.n)}</Dsky>
            </span>
          ))}
        </b>
        <span className="sk-ro-note">{parts.map((p) => p.label).join(" · ")}</span>
        {/* Invisible copy of the old Short-term Focus box's widest lines: keeps this box exactly that size. */}
        <span className="sk-dir-ghost" aria-hidden="true">
          <span className="sk-ro-top">
            <span>
              <Icon name="target" />
              Short-term Focus
            </span>
            <Icon name="chevron" className="sk-ro-chev" />
          </span>
          <span className="sk-ro-note">things to focus on now</span>
        </span>
      </button>
      {open ? (
        <Dialog label="Direction" onClose={close} className="sk-dir-pop" backClassName="sk-dir-back">
          <header className="sk-dir-head">
            <span className="sk-dir-title">
              <Icon name="compass" size={15} />
              Direction
            </span>
            <span className="sk-dir-sum">
              {d.shortTerm.length} focus · {d.goals.length} goals · {projects} projects
            </span>
            <button type="button" className="sk-dir-x" onClick={close} aria-label="Close">
              <Icon name="close" size={14} />
            </button>
          </header>
          <div className="sk-dir-cols">
            {columns.map((c, ci) => (
              <section key={c.id} className={`sk-dir-col is-${c.id}`} style={{ "--i": ci } as React.CSSProperties}>
                {c.open ? (
                  <button
                    type="button"
                    className="sk-dir-colhead"
                    title={c.hint}
                    onClick={() => {
                      close();
                      c.open?.();
                    }}
                  >
                    {c.title}
                    <b>{count(c)}</b>
                    <Icon name="chevron" size={11} />
                  </button>
                ) : (
                  <p className="sk-dir-colhead" title={c.hint}>
                    {c.title}
                    <b>{count(c)}</b>
                  </p>
                )}
                {count(c) ? (
                  c.groups.map((g) => (
                    <div key={g.label || c.id} className="sk-dir-group">
                      {g.label ? <p className="sk-dir-sub">{g.label}</p> : null}
                      <ul>
                        {g.items.map((e) => (
                          <li key={e.id} title={e.title}>
                            {e.title}
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))
                ) : (
                  <p className="sk-dir-empty">{c.empty}</p>
                )}
              </section>
            ))}
          </div>
        </Dialog>
      ) : null}
    </>
  );
}
