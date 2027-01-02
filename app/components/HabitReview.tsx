"use client";

import { useEffect, useState } from "react";
import { Dialog } from "../sticker/Dialog";
import { Icon } from "../sticker/Icon";
import {
  OPEN_HABIT_REVIEW_EVENT,
  REVIEW_DOT_CLASS,
  clearHabitReview,
  markHabitForReview,
  openHabitReview,
  reviewsForLog,
  useHabitReview,
  type HabitReview,
} from "../../lib/habitReview";
import { LOG_DEFS, type LogDef } from "../../lib/intervalLogs";
import "./habit-review.css";

/** The small yellow dot on a habit's title line while it's marked for review (nothing shows otherwise). */
export function ReviewDot({ id, title }: { id?: string; title?: string }) {
  const r = useHabitReview().get(id);
  if (!r) return null;
  return <i className={REVIEW_DOT_CLASS} role="img" aria-label="Marked for review" title={r.note ? `For review: ${r.note}` : `${title || r.title}: marked for review`} />;
}

/** Quick starts for the note: tap one to add it, then type the rest. */
const QUICK = ["Change interval", "Change title", "Change time of day", "Still worth keeping?"];

/** Mounted once: the note pop-out for whichever habit asked (openHabitReview). */
export function HabitReviewHost() {
  const [open, setOpen] = useState<{ id: string; title: string } | null>(null);
  useEffect(() => {
    const on = (e: Event) => setOpen((e as CustomEvent).detail);
    window.addEventListener(OPEN_HABIT_REVIEW_EVENT, on);
    return () => window.removeEventListener(OPEN_HABIT_REVIEW_EVENT, on);
  }, []);
  if (!open) return null;
  return <ReviewDialog key={open.id} id={open.id} title={open.title} close={() => setOpen(null)} />;
}

const logTitle = (id: string) => LOG_DEFS.find((d) => d.id === id)?.title || "Personal Check In";
const RHYTHM_CHUNKS: Array<{ id: LogDef["every"]; label: string }> = [
  { id: "weekly", label: "Weekly" },
  { id: "biweekly", label: "Every 2 weeks" },
  { id: "monthly", label: "Monthly" },
];

/** "Reviewed in": the log the mark waits in. Closed it's one line; open, the logs show in chunks by how often they come. */
function LogPick({ value, auto, onPick }: { value: string; auto: string; onPick: (id: string) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="hr-logpick">
      <button type="button" className="hr-logpick-now" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span>Reviewed in</span>
        <b>{logTitle(value)}</b>
        <Icon name={open ? "chevronDown" : "chevron"} size={12} />
      </button>
      {open ? (
        <div className="hr-logpick-chunks" role="group" aria-label="Pick the log it's reviewed in">
          {RHYTHM_CHUNKS.map((c) => {
            const logs = LOG_DEFS.filter((d) => d.every === c.id);
            if (!logs.length) return null;
            return (
              <div key={c.id} className="hr-logpick-chunk">
                <small>{c.label}</small>
                {logs.map((d) => (
                  <button
                    key={d.id}
                    type="button"
                    className={`hr-chip${d.id === value ? " is-on" : ""}`}
                    aria-pressed={d.id === value}
                    onClick={() => {
                      onPick(d.id === auto ? "" : d.id);
                      setOpen(false);
                    }}
                  >
                    {d.title}
                    {d.id === auto ? <em> · its usual log</em> : null}
                  </button>
                ))}
              </div>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}

function ReviewDialog({ id, title, close }: { id: string; title: string; close: () => void }) {
  const { get, logFor } = useHabitReview();
  const existing = get(id);
  const auto = logFor(id, existing?.title || title);
  const [picked, setPicked] = useState(existing?.logPicked ? existing.log : "");
  const [note, setNote] = useState(existing?.note || "");
  const add = (q: string) => setNote((n) => (n.trim() ? `${n.trim().replace(/[.,;]$/, "")}, ${q.toLowerCase()}` : q));
  const save = () => {
    markHabitForReview(id, existing?.title || title, note, existing?.markedOn, picked);
    close();
  };
  return (
    <Dialog label={`Mark for review: ${title}`} onClose={close} className="hr-dialog" backClassName="hr-back">
      <header className="sk-dialog-head">
        <i className={`${REVIEW_DOT_CLASS} hr-dialog-dot`} aria-hidden="true" />
        <div className="hr-dialog-title">
          <b>{title}</b>
          <small>{existing ? `Marked for review ${prettyDay(existing.markedOn)}` : `Waits in the next round of ${logTitle(picked || auto)}`}</small>
        </div>
        <button type="button" className="sk-btn is-small is-icon" onClick={close} aria-label="Close">
          <Icon name="close" size={16} />
        </button>
      </header>
      <label className="sk-field">
        <span>What needs a look?</span>
        <textarea
          className="hr-note"
          rows={3}
          value={note}
          placeholder="e.g. needs to change interval or title"
          onChange={(e) => setNote(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) save();
          }}
          data-autofocus
        />
      </label>
      <LogPick value={picked || auto} auto={auto} onPick={setPicked} />
      <div className="hr-quick" role="group" aria-label="Quick notes">
        {QUICK.map((q) => (
          <button key={q} type="button" className="hr-chip" onClick={() => add(q)}>
            + {q}
          </button>
        ))}
      </div>
      <footer className="hr-foot">
        {existing ? (
          <button
            type="button"
            className="sk-btn is-small hr-clear"
            onClick={() => {
              clearHabitReview(id);
              close();
            }}
          >
            Clear mark
          </button>
        ) : null}
        <button type="button" className="sk-btn is-small" onClick={close}>
          Cancel
        </button>
        <button type="button" className="sk-btn is-small is-prominent hr-save" onClick={save}>
          {existing ? "Save note" : "Mark for review"}
        </button>
      </footer>
    </Dialog>
  );
}

function prettyDay(iso: string) {
  if (!iso) return "";
  const d = new Date(`${iso}T12:00:00`);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
}

/** How many show before "Show N more" (Randy's rule: no giant lists). */
const PREVIEW = 4;

/**
 * Why › Logs: the habits waiting for the weekly review, each with its note. Shown on the Logs page and at the top of
 * any weekly guided log. Reviewed takes the mark (and the dot) off. Nothing here changes the habit in TickTick.
 */
export function WeeklyReviewHabits({ compact = false, log }: { compact?: boolean; log?: string }) {
  const { all: every } = useHabitReview();
  // Inside a log's round: only the marks that go to that log. On the Logs page (no compact): all of them.
  const all = compact ? reviewsForLog(every, log) : every;
  const [more, setMore] = useState(false);
  if (!all.length) return null;
  const shown = more ? all : all.slice(0, PREVIEW);
  return (
    <section className={`lg-group hr-group${compact ? " is-compact" : ""}`} aria-label="Habits marked for review">
      <div className="lg-group-head">
        <h3>
          Habits to review <span className="hr-count">{all.length}</span>
        </h3>
        <span>{compact ? "Marked from a habit’s right-click menu for this log. Change them in TickTick, then tap Reviewed." : "Marked from a habit’s right-click menu. Each one waits in its log’s next round."}</span>
      </div>
      <div className="hr-list">
        {shown.map((r, i) => (
          <ReviewCard key={r.key} r={r} i={i} showLog={!compact} />
        ))}
      </div>
      {all.length > PREVIEW ? (
        <button type="button" className="lg-add" onClick={() => setMore(!more)}>
          {more ? "Show fewer" : `Show ${all.length - PREVIEW} more`}
        </button>
      ) : null}
    </section>
  );
}

function ReviewCard({ r, i, showLog }: { r: HabitReview; i: number; showLog?: boolean }) {
  const [leaving, setLeaving] = useState(false);
  return (
    <div className={`hr-card${leaving ? " is-leaving" : ""}`} style={{ animationDelay: `${i * 60}ms` }}>
      <i className={`${REVIEW_DOT_CLASS} hr-card-dot`} aria-hidden="true" />
      <div className="hr-card-main">
        <p className="lg-card-title">{r.title}</p>
        <p className={`hr-card-note${r.note ? "" : " is-empty"}`}>{r.note || "No note"}</p>
        <p className="lg-card-sub">
          Marked {prettyDay(r.markedOn)}
          {showLog ? ` · in ${logTitle(r.log)}` : ""}
        </p>
      </div>
      <button type="button" className="lg-icon-btn" onClick={() => openHabitReview(r.habitId, r.title)} title="Edit the note" aria-label={`Edit the note for ${r.title}`}>
        ✎
      </button>
      <button
        type="button"
        className="mr-pill hr-done"
        onClick={() => {
          setLeaving(true);
          window.setTimeout(() => clearHabitReview(r.habitId), 320);
        }}
      >
        <Icon name="check" size={14} /> Reviewed
      </button>
    </div>
  );
}
