"use client";

/**
 * Home › Sites › Jots: the All tab for things that aren't tasks (see lib/jots.ts).
 * Making (Reseamed's three projects) runs across the top as cards with a stitch line of steps;
 * under it one box per place, packed into columns like the All tab, kinds as small sub-headings.
 * Anything in Doing Now shows there, not here too (same rule as the All tab).
 * Hum clips open a pop-out here (play, dismiss, or go to Hummingbird); dismissing one only hides it
 * in Life Hub, and "N dismissed" under Hum clips brings any back.
 */

import { useState } from "react";
import type { SourceId, SourceSnapshot, TaskItem } from "../../lib/types";
import { CATCH_LISTS, catchListOf, type Capture, type CaptureStatus, type CatchList } from "../../lib/captures";
import type { FocusArea } from "../../lib/focusAreas";
import { pinKey, usePriorityPins } from "../../lib/priorityPins";
import { MUSIC_HUB_URL } from "../../lib/musicHub";
import {
  HUMMINGBIRD_URL,
  HUM_SOURCE,
  MUSIC_JOT_KINDS,
  RESEAMED_URL,
  humAudioUrl,
  isJotTask,
  useMaking,
  useMusicJots,
  visibleMusicJots,
  type MakingState,
  type MusicJot,
} from "../../lib/jots";
import { isHidden, removeItem, restoreItem, useHiddenItems } from "../../lib/siteMoves";
import { Dialog } from "./Dialog";
import { CapturePop, type PromoteFn } from "../components/CatchLists";
import { Circle, Group } from "./kit";
import { Icon, type IconName } from "./Icon";

/** What Jots needs from the page to open and change Self captures (same handlers as Self's catch lists). */
export type JotsSelf = {
  captures: Capture[];
  areas: FocusArea[];
  onStatus: (id: string, status: Exclude<CaptureStatus, "promoted">) => void;
  onPatch: (id: string, patch: Partial<Capture>) => void;
  onPromote?: PromoteFn;
};

/** Rows shown per kind before "N more". */
const SHOW = 5;

const SELF_ICON: Record<CatchList | "voice", IconName> = {
  voice: "mic",
  inspiration: "sparkles",
  thought: "pencil",
  idea: "star",
  reminder: "bell",
  research: "search",
  lookinto: "eye",
  learn: "sprout",
};
const MUSIC_ICON: Record<string, IconName> = {
  research: "search",
  question: "compass",
  lyric: "pencil",
  rhythm: "repeat",
  hum: "mic",
  note: "file",
  reference: "link",
};

const shortDay = (iso?: string) => {
  if (!iso) return "";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleDateString([], { month: "short", day: "numeric" });
};
const clock = (s?: number) => (s ? `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}` : "");

/** Open Self captures, in the order of Self's catch lists; voice memos still to sort come first. */
export function selfJots(captures: Capture[]) {
  const live = captures.filter((c) => c.status === "inbox" && !c.done);
  const groups: Array<{ id: CatchList | "voice"; label: string; items: Capture[] }> = [
    { id: "voice", label: "Voice memos to sort", items: live.filter((c) => c.kind === "voice" && !catchListOf(c)) },
    ...CATCH_LISTS.map((l) => ({ id: l.id, label: l.label, items: live.filter((c) => catchListOf(c) === l.id) })),
  ];
  for (const g of groups) g.items.sort((a, b) => (b.loggedAt || b.createdAt).localeCompare(a.loggedAt || a.createdAt));
  return groups.filter((g) => g.items.length);
}

/** Count for the Jots tab: Self captures + Music non-task items + Making projects still going. */
export function useJotsCount(snapshots: Record<SourceId, SourceSnapshot>, captures: Capture[] = []): number {
  const { lanes } = usePriorityPins();
  const music = visibleMusicJots(useMusicJots(), useHiddenItems());
  const making = useMaking();
  const research = (snapshots.music?.tasks || []).filter(
    (t) => t.status !== "done" && isJotTask("music", t) && !lanes[pinKey("music", t.id)]?.lane,
  ).length;
  return (
    selfJots(captures).reduce((n, g) => n + g.items.length, 0) +
    music.length +
    research +
    making.filter((m) => m.next >= 0).length
  );
}

function Kind({
  id,
  label,
  count,
  children,
  footer,
}: {
  id: string;
  label: string;
  count: number;
  children: (shown: number) => React.ReactNode;
  /** Extra line under the rows (Hum clips: the dismissed ones) */
  footer?: React.ReactNode;
}) {
  const [all, setAll] = useState(false);
  return (
    <div className="sk-jots-kind" data-kind={id}>
      <div className="sk-all-subh">
        {label} <span className="sk-all-n">{count}</span>
      </div>
      {children(all ? count : SHOW)}
      {count > SHOW ? (
        <button type="button" className="sk-jots-more" onClick={() => setAll((v) => !v)}>
          {all ? "Show fewer" : `${count - SHOW} more`}
        </button>
      ) : null}
      {footer}
    </div>
  );
}

/** Hum clips Randy dismissed in Life Hub: a quiet "N dismissed" that opens them, each with Bring back. */
function DismissedHums({ items, onOpen }: { items: MusicJot[]; onOpen: (id: string) => void }) {
  const [open, setOpen] = useState(false);
  if (!items.length) return null;
  return (
    <div className="sk-hum-gone">
      <button type="button" className="sk-jots-more" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        {open ? "Hide dismissed" : `${items.length} dismissed`}
      </button>
      {open
        ? items.map((m) => (
            <div key={m.id} className="sk-all-row is-gone">
              <button type="button" className="sk-hum-back" onClick={() => restoreItem(HUM_SOURCE, m.id)} title="Bring back to Jots">
                Bring back
              </button>
              <button type="button" className="sk-all-main" onClick={() => onOpen(m.id)} title={`${m.title} · Hum clip`}>
                <span className="sk-all-type" aria-hidden="true">
                  <Icon name="mic" size={12} />
                </span>
                <span className="sk-all-t">{m.title}</span>
              </button>
              <span className="sk-all-when">{shortDay(m.at)}</span>
            </div>
          ))
        : null}
    </div>
  );
}

/** A hum clip, opened in Life Hub: listen, dismiss it here, or go to Hummingbird. */
function HumPop({ clip, gone, onClose }: { clip: MusicJot; gone: boolean; onClose: () => void }) {
  const [play, setPlay] = useState(false);
  const facts = [shortDay(clip.at), clock(clip.seconds), clip.key, clip.bpm ? `${clip.bpm} BPM` : ""].filter(Boolean);
  return (
    <Dialog label={clip.title} onClose={onClose} className="sk-hum-pop" dataSite="music">
      <div className="sk-hum-glow" aria-hidden="true">
        {Array.from({ length: 28 }, (_, i) => (
          <i key={i} style={{ "--i": i } as React.CSSProperties} />
        ))}
      </div>
      <header className="sk-hum-head">
        <span className="sk-hum-kind">
          <Icon name="mic" size={12} /> Hum clip
        </span>
        <button type="button" className="sk-hum-close" onClick={onClose} aria-label="Close">
          <Icon name="close" size={14} />
        </button>
      </header>
      <h3 className="sk-hum-title">{clip.title}</h3>
      {facts.length ? (
        <p className="sk-hum-facts">
          {facts.map((f) => (
            <span key={f}>{f}</span>
          ))}
        </p>
      ) : null}

      {play ? (
        <audio className="sk-hum-audio" src={humAudioUrl(clip.id)} controls autoPlay preload="auto" />
      ) : (
        <button type="button" className="sk-hum-play" onClick={() => setPlay(true)}>
          <span aria-hidden="true">▶</span> Listen{clip.seconds ? ` · ${clock(clip.seconds)}` : ""}
        </button>
      )}

      <div className="sk-hum-acts">
        {gone ? (
          <button
            type="button"
            className="sk-hum-main"
            data-autofocus
            onClick={() => {
              restoreItem(HUM_SOURCE, clip.id);
              onClose();
            }}
          >
            Bring back to Jots
          </button>
        ) : (
          <button
            type="button"
            className="sk-hum-main"
            data-autofocus
            onClick={() => {
              removeItem(HUM_SOURCE, clip.id);
              onClose();
            }}
          >
            Dismiss from Life Hub
          </button>
        )}
        <a className="sk-hum-out" href={HUMMINGBIRD_URL} target="_blank" rel="noreferrer">
          Open in Hummingbird <Icon name="external" size={10} />
        </a>
      </div>
      <p className="sk-hum-note">{gone ? "Dismissed here only. It's still in Hummingbird and Music Hub." : "Only hides it here. It stays in Hummingbird and Music Hub."}</p>
    </Dialog>
  );
}

function Row({
  icon,
  label,
  title,
  when,
  lead,
  onOpen,
  href,
}: {
  icon: IconName;
  label: string;
  title: string;
  when?: string;
  lead?: React.ReactNode;
  onOpen?: () => void;
  href?: string;
}) {
  const inner = (
    <>
      <span className="sk-all-type" aria-label={label} title={label}>
        <Icon name={icon} size={12} />
      </span>
      <span className="sk-all-t">{title}</span>
    </>
  );
  return (
    <div className="sk-all-row">
      {lead ?? <span className="sk-all-lead" aria-hidden="true" />}
      {href ? (
        <a className="sk-all-main" href={href} target="_blank" rel="noreferrer" title={`${title} · ${label} · opens in a new tab`}>
          {inner}
        </a>
      ) : (
        <button type="button" className="sk-all-main" onClick={onOpen} title={`${title} · ${label}`}>
          {inner}
        </button>
      )}
      {when ? <span className="sk-all-when">{when}</span> : null}
    </div>
  );
}

/** One Making project: its picture, how far along, the stitch line of steps, and the next step. */
function MakingCard({ m }: { m: MakingState }) {
  const steps = m.steps;
  const pct = Math.round((m.done.size / m.total) * 100);
  const status = m.next < 0 ? "Finished" : m.done.size ? `Step ${m.next + 1} of ${m.total}` : "Not started";
  return (
    <a className={`sk-make${m.next < 0 ? " is-done" : ""}`} href={m.url} target="_blank" rel="noreferrer" title={`Open ${m.project.name} on Reseamed`}>
      <span className="sk-make-art" aria-hidden="true">{ART[m.project.id]}</span>
      <span className="sk-make-body">
        <span className="sk-make-top">
          <b>{m.project.name}</b>
          <span className="sk-make-pct">{pct}%</span>
        </span>
        <span className="sk-make-what">{m.pathLabel || m.project.what}</span>
        <span className="sk-make-stitch" role="img" aria-label={`${m.done.size} of ${m.total} steps done`}>
          {steps.map((s, i) => (
            <i key={i} className={`${m.done.has(i) ? "d" : ""}${i === m.next ? " at" : ""}`} title={`Step ${i + 1}: ${s}`} />
          ))}
        </span>
        <span className="sk-make-next">
          <span className="sk-make-state">{status}</span>
          {m.next >= 0 ? <span className="sk-make-step">{steps[m.next]}</span> : null}
        </span>
      </span>
    </a>
  );
}

export function Jots({
  snapshots,
  onCompleteTask,
  self,
}: {
  snapshots: Record<SourceId, SourceSnapshot>;
  onCompleteTask: (source: SourceId, task: TaskItem) => void;
  self?: JotsSelf;
}) {
  const { lanes } = usePriorityPins();
  const allMusic = useMusicJots();
  const hidden = useHiddenItems();
  const music = visibleMusicJots(allMusic, hidden);
  const dismissedHums = allMusic.filter((m) => m.kind === "hum" && isHidden(hidden, HUM_SOURCE, m.id));
  const making = useMaking();
  const [openId, setOpenId] = useState<string | null>(null);
  const [humId, setHumId] = useState<string | null>(null);
  const hum = humId ? allMusic.find((m) => m.id === humId) : undefined;

  const selfGroups = selfJots(self?.captures || []);
  const research = (snapshots.music?.tasks || []).filter(
    (t) => t.status !== "done" && isJotTask("music", t) && !lanes[pinKey("music", t.id)]?.lane,
  );
  const musicGroups = MUSIC_JOT_KINDS.map((k) => ({
    ...k,
    items: k.id === "research" ? [] : music.filter((m) => m.kind === k.id),
    research: k.id === "research" ? research : [],
  })).filter((g) => g.items.length || g.research.length || (g.id === "hum" && dismissedHums.length));

  const selfN = selfGroups.reduce((n, g) => n + g.items.length, 0);
  const musicN = music.length + research.length;
  const going = making.filter((m) => m.next >= 0).length;
  const open = openId ? self?.captures.find((c) => c.id === openId) : undefined;

  return (
    <Group
      tone="open"
      icon="sparkles"
      className="sk-dense sk-alltasks sk-jots"
      title="Jots"
      meta={`${selfN + musicN} kept · thoughts, ideas, memos and notes, not tasks`}
    >
      <section className="sk-jots-making" data-site="making" aria-label="Making">
        <h4 className="sk-all-boxh">
          <a href={RESEAMED_URL} target="_blank" rel="noreferrer" title="Open Reseamed">
            Making <Icon name="external" size={10} />
          </a>
          <span className="sk-all-n">{going ? `${going} going` : "all finished"}</span>
        </h4>
        <div className="sk-make-row">
          {making.map((m) => (
            <MakingCard key={m.project.id} m={m} />
          ))}
        </div>
      </section>

      {selfN || musicN || dismissedHums.length ? (
        <div className="sk-all-boxes">
          {selfN ? (
            <section className="sk-all-box" data-site="self">
              <h4 className="sk-all-boxh">
                <span>Self</span>
                <span className="sk-all-n">{selfN}</span>
              </h4>
              {selfGroups.map((g) => (
                <Kind key={g.id} id={g.id} label={g.label} count={g.items.length}>
                  {(n) =>
                    g.items.slice(0, n).map((c) => (
                      <Row
                        key={c.id}
                        icon={SELF_ICON[g.id]}
                        label={c.kind === "voice" ? `Voice memo${c.audio ? ` · ${clock(c.audio.seconds)}` : ""}` : g.label}
                        title={c.title}
                        when={shortDay(c.loggedAt || c.createdAt)}
                        lead={
                          self ? (
                            <Circle
                              onDone={() => self.onPatch(c.id, { done: true, completedAt: new Date().toISOString(), status: "parked" })}
                              label={`Complete: ${c.title}`}
                            />
                          ) : undefined
                        }
                        onOpen={() => setOpenId(c.id)}
                      />
                    ))
                  }
                </Kind>
              ))}
            </section>
          ) : null}
          {musicN || dismissedHums.length ? (
            <section className="sk-all-box" data-site="music">
              <h4 className="sk-all-boxh">
                <a href={MUSIC_HUB_URL} target="_blank" rel="noreferrer" title="Open Music Hub">
                  Music <Icon name="external" size={10} />
                </a>
                <span className="sk-all-n">{musicN}</span>
              </h4>
              {musicGroups.map((g) => (
                <Kind
                  key={g.id}
                  id={g.id}
                  label={g.label}
                  count={g.items.length + g.research.length}
                  footer={g.id === "hum" ? <DismissedHums items={dismissedHums} onOpen={setHumId} /> : undefined}
                >
                  {(n) =>
                    g.id === "research"
                      ? g.research.slice(0, n).map((t) => (
                          <Row
                            key={t.id}
                            icon="search"
                            label="Research · Music Hub"
                            title={t.title}
                            when={shortDay(t.due)}
                            lead={<Circle onDone={() => onCompleteTask("music", t)} label={`Done: ${t.title}`} />}
                            href={t.originUrl}
                          />
                        ))
                      : g.items.slice(0, n).map((m: MusicJot) =>
                          m.kind === "hum" ? (
                            <Row
                              key={m.id}
                              icon="mic"
                              label={`Hum clip${m.seconds ? ` · ${clock(m.seconds)}` : ""}${m.key ? ` · ${m.key}` : ""}`}
                              title={m.title}
                              when={shortDay(m.at)}
                              lead={
                                <button
                                  type="button"
                                  className="sk-circle sk-hum-x"
                                  onClick={() => removeItem(HUM_SOURCE, m.id)}
                                  aria-label={`Dismiss from Life Hub: ${m.title}`}
                                  title="Dismiss from Life Hub (stays in Hummingbird)"
                                >
                                  <Icon name="close" size={9} />
                                </button>
                              }
                              onOpen={() => setHumId(m.id)}
                            />
                          ) : (
                            <Row
                              key={m.id}
                              icon={MUSIC_ICON[m.kind] || "music"}
                              label={`${g.label.replace(/s$/, "")}${m.seconds ? ` · ${clock(m.seconds)}` : ""} · Music Hub`}
                              title={m.title}
                              when={shortDay(m.at)}
                              href={m.url}
                            />
                          ),
                        )
                  }
                </Kind>
              ))}
            </section>
          ) : null}
        </div>
      ) : (
        <p className="sk-empty">No thoughts, ideas or memos waiting.</p>
      )}

      {hum ? <HumPop key={hum.id} clip={hum} gone={isHidden(hidden, HUM_SOURCE, hum.id)} onClose={() => setHumId(null)} /> : null}

      {open && self ? (
        <CapturePop
          key={open.id}
          capture={open}
          listId={catchListOf(open)}
          areas={self.areas}
          onPatch={self.onPatch}
          onStatus={self.onStatus}
          onPromote={self.onPromote}
          onClose={() => setOpenId(null)}
        />
      ) : null}
    </Group>
  );
}

/** Reseamed's own project pictures (from its app.js), so the cards match the site. */
const ART: Record<MakingState["project"]["id"], React.ReactNode> = {
  tote: (
    <svg viewBox="0 0 64 64">
      <path d="M14 24h36l-3 30H17z" fill="#dfe6f0" stroke="#23395d" strokeWidth="2.5" strokeLinejoin="round" />
      <path d="M24 24c0-12 16-12 16 0" fill="none" stroke="#23395d" strokeWidth="2.5" />
      <path d="M32 26v26" stroke="#a8740f" strokeWidth="1.5" strokeDasharray="3 2" />
    </svg>
  ),
  hoodie: (
    <svg viewBox="0 0 64 64">
      <path d="M22 14c2-6 18-6 20 0l10 8 6 16-7 3-4-9v26H17V32l-4 9-7-3 6-16z" fill="#f6e7c4" stroke="#a8740f" strokeWidth="2.5" strokeLinejoin="round" />
      <path d="M24 44h16M32 20v38M17 30h30" stroke="#a8740f" strokeWidth="1.2" opacity=".6" />
    </svg>
  ),
  quilt: (
    <svg viewBox="0 0 64 64">
      <rect x="8" y="8" width="48" height="48" rx="3" fill="#fbf8f2" stroke="#23395d" strokeWidth="2.5" />
      <g fill="#dfe6f0" stroke="#23395d" strokeWidth="1">
        <rect x="13" y="13" width="17" height="17" />
        <rect x="34" y="13" width="17" height="17" />
        <rect x="13" y="34" width="17" height="17" />
        <rect x="34" y="34" width="17" height="17" />
      </g>
      <circle cx="21.5" cy="21.5" r="4" fill="#a8740f" />
      <rect x="38" y="38" width="9" height="9" fill="#a8740f" />
    </svg>
  ),
};
