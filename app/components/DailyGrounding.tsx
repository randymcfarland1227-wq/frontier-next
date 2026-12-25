"use client";

import { useEffect, useState } from "react";
import type { Goal, GoalsData } from "../../lib/goals";
import type { SourceSnapshot, SpaceId } from "../../lib/types";
import type { CompletionLedger } from "../../lib/completions";
import type { AlignmentItem } from "../../lib/alignment";
import { localDayKey, useDayKey } from "../../lib/dayKey";
import { LOCAL_WRITE_EVENT, readSaved, writeSaved } from "../../lib/storage";
import {
  modeOf,
  routinesFor,
  setGoalMode,
  useGoalModes,
  type GoalModes,
} from "../../lib/goalModes";
import { Group, Row, Tag } from "../sticker/kit";
import { Icon } from "../sticker/Icon";
import { Dialog } from "../sticker/Dialog";
import "./rhythm-polish.css";

const AFFIRMATIONS_KEY = "lifehub-grounding-affirmations";
const dayKey = localDayKey;
type Affirmations = { day: string; entries: Record<string, string> };
const emptyAffirmations: Affirmations = { day: "", entries: {} };

/** Affirmations are daily reflections, separate from the task completion ledger. */
function useAffirmations() {
  const day = useDayKey();
  const [saved, setSaved] = useState(() =>
    readSaved<Affirmations>(AFFIRMATIONS_KEY, emptyAffirmations),
  );
  useEffect(() => {
    const refresh = () => {
      setSaved(readSaved<Affirmations>(AFFIRMATIONS_KEY, emptyAffirmations));
    };
    const interval = window.setInterval(refresh, 30_000);
    window.addEventListener("focus", refresh);
    window.addEventListener("storage", refresh);
    window.addEventListener(LOCAL_WRITE_EVENT, refresh);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener("focus", refresh);
      window.removeEventListener("storage", refresh);
      window.removeEventListener(LOCAL_WRITE_EVENT, refresh);
    };
  }, []);
  const submit = (id: string, text: string): boolean => {
    const affirmation = text.trim();
    if (!affirmation) return false;
    const currentDay = dayKey();
    if (day !== currentDay) return false;
    const current = readSaved<Affirmations>(
      AFFIRMATIONS_KEY,
      emptyAffirmations,
    );
    const next = {
      day,
      entries: {
        ...(current?.day === day ? current.entries : {}),
        [id]: affirmation,
      },
    };
    try {
      window.localStorage.setItem(AFFIRMATIONS_KEY, JSON.stringify(next));
    } catch {
      return false;
    }
    setSaved(next);
    window.dispatchEvent(
      new CustomEvent(LOCAL_WRITE_EVENT, { detail: AFFIRMATIONS_KEY }),
    );
    return true;
  };
  return {
    day,
    entries: saved?.day === day ? saved.entries || {} : {},
    submit,
  };
}

/** The affirmation for one reminder: trace it in your own words over the faint guide, press Enter. Required daily to count as reviewed. */
function AffirmationForm({
  guide,
  reviewed,
  submit,
}: {
  guide: AlignmentItem;
  reviewed?: string;
  submit: (id: string, text: string) => boolean;
}) {
  const [draft, setDraft] = useState(reviewed || "");
  const [error, setError] = useState("");
  return (
    <form
      className="sk-aff-form"
      aria-label={`${guide.title} affirmation`}
      onSubmit={(event) => {
        event.preventDefault();
        if (!draft.trim()) {
          setError("Write an affirmation in your own words first.");
          return;
        }
        if (submit(guide.id, draft)) {
          setDraft(draft.trim());
          setError("");
        } else
          setError("Your affirmation couldn’t be saved. Please try again.");
      }}
    >
      <label className="sk-cap" htmlFor={`affirmation-${guide.id}`}>
        {reviewed ? (
          <>
            <Icon name="check" size={14} /> Affirmed today
          </>
        ) : (
          "In your own words"
        )}
      </label>
      <span className="sk-trace">
        {guide.ghost && guide.ghost.toLowerCase().startsWith(draft.toLowerCase()) && draft.length < guide.ghost.length ? (
          <span className="sk-ghost" aria-hidden="true">
            <span style={{ visibility: "hidden" }}>{guide.ghost.slice(0, draft.length)}</span>
            {guide.ghost.slice(draft.length)}
          </span>
        ) : null}
        <textarea
          id={`affirmation-${guide.id}`}
          rows={3}
          value={draft}
          maxLength={1000}
          autoComplete="off"
          aria-invalid={!!error}
          aria-describedby={error ? `affirmation-error-${guide.id}` : undefined}
          onChange={(event) => {
            setDraft(event.target.value);
            setError("");
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.shiftKey) {
              event.preventDefault();
              event.currentTarget.form?.requestSubmit();
            }
          }}
        />
      </span>
      <button
        type="submit"
        className="sk-btn is-small"
        disabled={!draft.trim() || draft.trim() === reviewed}
      >
        {reviewed ? "Update" : "Affirm"}
      </button>
      {error ? (
        <p
          id={`affirmation-error-${guide.id}`}
          className="sk-aff-error"
          role="alert"
        >
          {error}
        </p>
      ) : null}
    </form>
  );
}

/**
 * One affirmation per area. The area ids come from the goals file; `legacy` is the older Alignment
 * card whose words it carries on, so today's earlier entry still counts.
 */
const AREA_GUIDES: Record<string, { ghost: string; legacy?: string }> = {
  mental: {
    ghost:
      "Today I practice patience, reconnect with my purpose, and act with self-assurance.",
    legacy: "align-lens",
  },
  connection: {
    ghost: "Today I show up for the people who matter and let myself be known.",
  },
  financial: {
    ghost:
      "Today I make one clear move toward steady income and a calmer money picture.",
  },
  spiritual: {
    ghost:
      "Today I build a life I can feel and live fully, and make space for love.",
    legacy: "align-why",
  },
  upkeep: {
    ghost:
      "Today I protect my sleep and rest so I can heal, stay regulated, and follow through.",
    legacy: "align-sleep",
  },
};
/** Physical lives in the Fitness focus now, so it isn't a column here. */
const GROUND_AREAS = ["mental", "connection", "financial", "spiritual", "upkeep"];
const areaGuide = (id: string, label: string, icon: string): AlignmentItem => ({
  id: `area-${id}`,
  title: label,
  icon,
  tone: "lens",
  lines: [],
  ghost: AREA_GUIDES[id]?.ghost || `Today I tend to my ${label.toLowerCase()}.`,
  linked: /$^/,
});

/** Section head summary: how many areas are affirmed today. */
export function GroundingSummary() {
  const { entries } = useAffirmations();
  const done = GROUND_AREAS.filter(
    (id) => (entries[`area-${id}`] || entries[AREA_GUIDES[id]?.legacy || ""] || "").trim(),
  ).length;
  return (
    <>
      {done} of {GROUND_AREAS.length} affirmed today
    </>
  );
}

const MODE_LABEL = {
  active: "Active",
  passive: "Passive",
  none: "No routine yet",
} as const;
const MODE_TONE = { active: "done", passive: "open", none: "paper" } as const;

/**
 * Daily grounding: the long-term areas left to right, each with its goals and one affirmation to type
 * today. (These are directions to keep living, not things to catch up on — those are Short-term focus.)
 */
export function DailyGrounding({
  goals,
  enter,
}: {
  move?: SourceSnapshot;
  goals: GoalsData | null;
  enter: (space: SpaceId) => void;
  ticktick?: SourceSnapshot;
  ledger?: CompletionLedger;
}) {
  const { day, entries, submit } = useAffirmations();
  const modes = useGoalModes();
  const [selectedGoal, selectGoal] = useState<string | null>(null);
  const currentGoals = (goals?.goals || []).filter(
    (g) => g.status === "active",
  );
  const areas = (goals?.categories || []).filter((c) =>
    GROUND_AREAS.includes(c.id),
  );
  const reviewedOf = (id: string) =>
    entries[`area-${id}`] || entries[AREA_GUIDES[id]?.legacy || ""];
  const affirmed = areas.filter((c) => reviewedOf(c.id)?.trim()).length;
  const selected = currentGoals.find((g) => g.id === selectedGoal) || null;
  const [openCat, setOpenCat] = useState<string | null>(null);
  const openCategory = goals?.categories.find((c) => c.id === openCat) || null;
  const popGoals = currentGoals.filter((g) => g.categoryId === openCat);
  const openFlow = () => {
    writeSaved("lifehub-why-tab", "flow");
    enter("why");
  };

  return (
    <>
      <Group
        tone="ground"
        icon="sprout"
        title="Grounding"
        meta={
          <span
            className="sk-aff-meter"
            aria-live="polite"
            aria-label={`${affirmed} of ${areas.length} affirmed today`}
          >
            {areas.map((c) => (
              <i
                key={c.id}
                className={reviewedOf(c.id)?.trim() ? "is-done" : ""}
              />
            ))}
            One affirmation a day for each area, in your own words
          </span>
        }
        actions={
          <button type="button" className="sk-link" onClick={openFlow}>
            Open Flow
            <Icon name="chevron" size={14} />
          </button>
        }
      >
        {goals === null ? (
          <p className="sk-empty">Loading goals…</p>
        ) : (
          <div className="sk-gcols" style={{ "--cols": areas.length } as React.CSSProperties}>
            {areas.map((c) => {
              const list = currentGoals.filter((g) => g.categoryId === c.id);
              const guide = areaGuide(c.id, c.label, c.icon);
              const reviewed = reviewedOf(c.id);
              return (
                <article
                  key={c.id}
                  className={`sk-gcol${reviewed?.trim() ? " is-done" : ""}`}
                  aria-label={c.label}
                >
                  <h4 className="sk-hl">
                    <span aria-hidden="true">{c.icon}</span> {c.label}
                  </h4>
                  {list.length ? (
                    <ul className="sk-ggoals">
                      {list.map((g) => {
                        const mode = modeOf(g.id, modes).mode || "none";
                        return (
                          <li key={g.id}>
                            <button
                              type="button"
                              onClick={() => {
                                setOpenCat(c.id);
                                selectGoal(g.id);
                              }}
                              title="This goal’s why and practices"
                            >
                              <span>{g.title}</span>
                              <Tag tone={MODE_TONE[mode]}>{MODE_LABEL[mode]}</Tag>
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  ) : (
                    <p className="sk-empty">No goals here yet.</p>
                  )}
                  <AffirmationForm
                    key={`${day}:${guide.id}`}
                    guide={guide}
                    reviewed={reviewed}
                    submit={submit}
                  />
                </article>
              );
            })}
          </div>
        )}
      </Group>

      {openCategory ? (
        <Dialog label={openCategory.label} onClose={() => setOpenCat(null)}>
                <header className="sk-dialog-head">
            <span aria-hidden="true">{openCategory.icon}</span>
            <h3 className="sk-title">{openCategory.label}</h3>
            <button
              type="button"
              className="sk-btn is-icon is-small"
              aria-label="Close"
              onClick={() => setOpenCat(null)}
            >
              <Icon name="close" size={16} />
            </button>
          </header>
          <div className="sk-list">
            {popGoals.map((g) => {
              const mode = modeOf(g.id, modes).mode || "none";
              const open = selectedGoal === g.id;
              return (
                <div key={g.id}>
                  <Row
                    title={g.title}
                    value={
                      <Tag tone={MODE_TONE[mode]}>{MODE_LABEL[mode]}</Tag>
                    }
                    highlight={open}
                    onOpen={() => selectGoal(open ? null : g.id)}
                  />
                  {open && selected ? (
                    <GoalDetail
                      goal={selected}
                      modes={modes}
                      close={() => selectGoal(null)}
                      openFlow={openFlow}
                    />
                  ) : null}
                </div>
              );
            })}
          </div>
        </Dialog>
      ) : null}
    </>
  );
}

/**
 * Grounding inside Daily Rhythm (Randy, Dec 25, a trial): he rarely opened the Grounding tab, and the
 * affirmations are a daily thing, so they now sit at the top of Daily Rhythm as one slim glass strip.
 * Each area is a pill (done = green check); tapping one opens a pop-out with today's affirmation and
 * that area's goals. Same saved affirmations as the old tab, so today's entries still count.
 */
export function RhythmGrounding({
  goals,
  enter,
}: {
  goals: GoalsData | null;
  enter: (space: SpaceId) => void;
}) {
  const { day, entries, submit } = useAffirmations();
  const modes = useGoalModes();
  const [openId, setOpenId] = useState<string | null>(null);
  const [goalId, setGoalId] = useState<string | null>(null);
  const areas = (goals?.categories || []).filter((c) => GROUND_AREAS.includes(c.id));
  const activeGoals = (goals?.goals || []).filter((g) => g.status === "active");
  const reviewedOf = (id: string) =>
    entries[`area-${id}`] || entries[AREA_GUIDES[id]?.legacy || ""];
  const isDone = (id: string) => Boolean(reviewedOf(id)?.trim());
  const doneCount = areas.filter((c) => isDone(c.id)).length;
  const allDone = areas.length > 0 && doneCount === areas.length;
  const open = areas.find((c) => c.id === openId) || null;
  const openArea = (id: string | null) => {
    setOpenId(id);
    setGoalId(null);
  };
  const nextLeft = open
    ? areas.slice(areas.indexOf(open) + 1).concat(areas.slice(0, areas.indexOf(open))).find((c) => !isDone(c.id))
    : undefined;
  const openFlow = () => {
    writeSaved("lifehub-why-tab", "flow");
    enter("why");
  };
  if (goals === null || !areas.length) return null;
  const areaGoals = open ? activeGoals.filter((g) => g.categoryId === open.id) : [];
  const picked = areaGoals.find((g) => g.id === goalId) || null;
  return (
    <section className={`sk-gr-strip${allDone ? " is-all" : ""}`} aria-label="Grounding: daily affirmations">
      <div className="sk-gr-head">
        <span className="sk-gr-badge" aria-hidden="true">
          <Icon name="sprout" size={16} />
        </span>
        <span className="sk-gr-words">
          <b>Grounding</b>
          <small>{allDone ? "All affirmed today" : `Daily affirmations · ${doneCount} of ${areas.length}`}</small>
        </span>
      </div>
      <div className="sk-gr-pills" role="group" aria-label="Areas to affirm today">
        {areas.map((c) => {
          const done = isDone(c.id);
          return (
            <button
              key={c.id}
              type="button"
              className={`sk-gr-pill${done ? " is-done" : ""}`}
              onClick={() => openArea(c.id)}
              title={done ? `${c.label}: affirmed today. Open to read or change it.` : `${c.label}: write today's affirmation`}
            >
              <span className="sk-gr-emo" aria-hidden="true">{c.icon}</span>
              <span className="sk-gr-name">{c.label}</span>
              <span className="sk-gr-mark" aria-label={done ? "affirmed" : "not yet"}>
                {done ? <Icon name="check" size={11} /> : null}
              </span>
            </button>
          );
        })}
      </div>

      {open ? (
        <Dialog label={`${open.label} affirmation`} onClose={() => openArea(null)} className="sk-gr-pop">
          <header className="sk-gr-pophead">
            <span className="sk-gr-popemo" aria-hidden="true">{open.icon}</span>
            <span className="sk-gr-poptitle">
              <small>Grounding · today&rsquo;s affirmation</small>
              <b>{open.label}</b>
            </span>
            <button type="button" className="sk-btn is-icon is-small" aria-label="Close" onClick={() => openArea(null)}>
              <Icon name="close" size={16} />
            </button>
          </header>
          <AffirmationForm
            key={`${day}:${open.id}`}
            guide={areaGuide(open.id, open.label, open.icon)}
            reviewed={reviewedOf(open.id)}
            submit={submit}
          />
          {areaGoals.length ? (
            <div className="sk-gr-goals">
              <span className="sk-gr-goalscap">Goals in {open.label.toLowerCase()}</span>
              <ul>
                {areaGoals.map((g) => {
                  const mode = modeOf(g.id, modes).mode || "none";
                  return (
                    <li key={g.id}>
                      <button type="button" aria-expanded={goalId === g.id} onClick={() => setGoalId(goalId === g.id ? null : g.id)}>
                        <span>{g.title}</span>
                        <Tag tone={MODE_TONE[mode]}>{MODE_LABEL[mode]}</Tag>
                      </button>
                      {picked?.id === g.id ? (
                        <GoalDetail goal={picked} modes={modes} close={() => setGoalId(null)} openFlow={openFlow} />
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            </div>
          ) : null}
          <footer className="sk-gr-popfoot">
            {nextLeft ? (
              <button type="button" className="sk-gr-next" onClick={() => openArea(nextLeft.id)}>
                Next: {nextLeft.label}
                <Icon name="chevron" size={14} />
              </button>
            ) : (
              <span className="sk-gr-alldone">
                <Icon name="check" size={13} />
                {isDone(open.id) ? "Every area is affirmed today" : "This is the last one left"}
              </span>
            )}
          </footer>
        </Dialog>
      ) : null}
    </section>
  );
}

const TIER_LABEL: Record<string, string> = {
  drive: "Drives it",
  enable: "Makes it easier",
  upkeep: "Keeps it up",
};

/** The opened goal, under its row: your why and how, active or passive, and the Flow routines behind it. */
function GoalDetail({
  goal,
  modes,
  close,
  openFlow,
}: {
  goal: Goal;
  modes: GoalModes;
  close: () => void;
  openFlow: () => void;
}) {
  const { mode, mine } = modeOf(goal.id, modes);
  const routines = routinesFor(goal.id);
  const tiers = ["drive", "enable", "upkeep"]
    .map((t) => ({ t, list: routines.filter((r) => r.tier === t) }))
    .filter((x) => x.list.length);
  return (
    <div className="sk-goal">
      <div className="sk-goal-head">
        <span
          className="sk-seg"
          role="group"
          aria-label={`${goal.title}: active or passive`}
        >
          {(["active", "passive"] as const).map((m) => (
            <button
              key={m}
              type="button"
              aria-pressed={mode === m}
              onClick={() => setGoalMode(goal.id, m)}
            >
              {m === "active" ? "Active" : "Passive"}
            </button>
          ))}
        </span>
        <span className="sk-cap">
          {mine
            ? "Your call"
            : mode
              ? "From Flow"
              : "No routine yet — pick one"}
        </span>
        {mine ? (
          <button
            type="button"
            className="sk-link"
            onClick={() => setGoalMode(goal.id, null)}
          >
            Use Flow’s
          </button>
        ) : null}
        <button
          type="button"
          className="sk-link sk-goal-close"
          onClick={close}
          aria-label={`Close ${goal.title}`}
        >
          <Icon name="close" size={14} />
        </button>
      </div>
      {goal.why ? <p className="sk-goal-why">{goal.why}</p> : null}
      {goal.how ? (
        <p className="sk-goal-how">
          <b>How:</b> {goal.how}
        </p>
      ) : null}
      {tiers.length ? (
        <dl className="sk-goal-tiers">
          {tiers.map(({ t, list }) => (
            <div key={t}>
              <dt className="sk-cap">{TIER_LABEL[t] || t}</dt>
              <dd>
                {list.map((r) => (
                  <Tag key={r.id} tone="habit" hint={r.when}>
                    {r.title}
                  </Tag>
                ))}
              </dd>
            </div>
          ))}
        </dl>
      ) : (
        <p className="sk-goal-how">
          Nothing in Flow drives this yet.{" "}
          <button type="button" className="sk-link" onClick={openFlow}>
            Link a routine in Flow
          </button>
        </p>
      )}
    </div>
  );
}
