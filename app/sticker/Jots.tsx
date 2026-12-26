"use client";

/**
 * Home › Sites › Jots: the All tab for things that aren't tasks (see lib/jots.ts).
 * One box per place, packed into columns like the All tab, kinds as small sub-headings. Making (Reseamed's
 * three projects) is a box of plain rows like the rest (Randy 2026-12-23: no separate card style).
 * Music Hub's tasks and research show here, not in All, each marked Task or Research; they keep All's row
 * tools (done circle, drag into Doing Now, task panel, right-click menu).
 * Anything in Doing Now shows there, not here too (same rule as the All tab).
 * Hum clips open a pop-out here (play, dismiss, or go to Hummingbird); dismissing one only hides it
 * in Life Hub, and "N dismissed" under Hum clips brings any back.
 */

import { useState } from "react";
import type { SourceId, TaskItem } from "../../lib/types";
import { CATCH_LISTS, catchListOf, type Capture, type CaptureStatus, type CatchList } from "../../lib/captures";
import type { FocusArea } from "../../lib/focusAreas";
import { openTaskPanel, pinDragProps, pinKey } from "../../lib/priorityPins";
import { openSiteList } from "../../lib/siteLists";
import { bListMove } from "../../lib/bList";
import { useInProgress } from "../../lib/inProgress";
import { MenuRow } from "../components/RowMenu";
import { MUSIC_HUB_URL } from "../../lib/musicHub";
import {
  HUMMINGBIRD_URL,
  HUM_SOURCE,
  MUSIC_JOT_KINDS,
  RESEAMED_URL,
  humAudioUrl,
  setMakingFinished,
  isMusicResearch,
  useMaking,
  useMusicJots,
  visibleMusicJots,
  type MakingState,
  type MusicJot,
} from "../../lib/jots";
import { isHidden, removeItem, restoreItem, useHiddenItems } from "../../lib/siteMoves";
import { Dialog } from "./Dialog";
import { CapturePop, type PromoteFn } from "../components/CatchLists";
import { SendTo, SITE_TARGETS } from "../components/SendTo";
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
/** Due text like the All tab's: "Today", "2 days late" (red) or "Dec 28". */
function dueOf(t: TaskItem): { text: string; late: boolean } {
  if (!t.due) return { text: "", late: false };
  const d = new Date();
  const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const due = t.due.slice(0, 10);
  if (due === today) return { text: "Today", late: false };
  const [y, m, dd] = due.split("-").map(Number);
  const at = new Date(y, m - 1, dd);
  if (due < today) {
    const days = Math.round((new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime() - at.getTime()) / 86400000);
    return { text: `${days} ${days === 1 ? "day" : "days"} late`, late: true };
  }
  return { text: at.toLocaleDateString([], { month: "short", day: "numeric" }), late: false };
}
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

/** Count for the Jots tab: Self captures + Music items, tasks and research + Making projects still going. */
export function useJotsCount(musicTasks: TaskItem[], captures: Capture[] = []): number {
  const music = visibleMusicJots(useMusicJots(), useHiddenItems());
  const making = useMaking();
  return (
    selfJots(captures).reduce((n, g) => n + g.items.length, 0) +
    music.length +
    musicTasks.length +
    making.filter((m) => !m.finished).length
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

/** A Self capture in Jots: All's row look, plus a right-click / long-press menu with Send to (Music Hub or a site). */
function SelfJotRow({
  c,
  icon,
  label,
  self,
  onOpen,
  onSend,
}: {
  c: Capture;
  icon: IconName;
  label: string;
  self?: JotsSelf;
  onOpen: () => void;
  onSend: () => void;
}) {
  const complete = () => self?.onPatch(c.id, { done: true, completedAt: new Date().toISOString(), status: "parked" });
  return (
    <MenuRow
      className="sk-all-row"
      title={c.title}
      items={() =>
        self
          ? [
              { label: "Open details", onSelect: onOpen },
              { label: "Mark complete", onSelect: complete },
              { label: "Send to Music Hub…", onSelect: onSend },
              ...(self.onPromote
                ? [
                    { label: "Make a task (Self)", onSelect: () => self.onPromote?.(c) },
                    {
                      label: "Move to site…",
                      items: SITE_TARGETS.filter(([id]) => id !== "").map(([id, name]) => ({
                        label: name,
                        onSelect: () => self.onPromote?.(c, { home: id }),
                      })),
                    },
                  ]
                : []),
              { label: "Archive", onSelect: () => self.onStatus(c.id, "parked") },
            ]
          : []
      }
    >
      {self ? <Circle onDone={complete} label={`Complete: ${c.title}`} /> : <span className="sk-all-lead" aria-hidden="true" />}
      <button type="button" className="sk-all-main" onClick={onOpen} title={`${c.title} · ${label} · right-click or long-press to send it to Music or a site`}>
        <span className="sk-all-type" aria-label={label} title={label}>
          <Icon name={icon} size={12} />
        </span>
        <span className="sk-all-t">{c.title}</span>
      </button>
      <span className="sk-all-when">{shortDay(c.loggedAt || c.createdAt)}</span>
    </MenuRow>
  );
}

/** One Making project as a plain row: its name, and how far along on the right; opens Reseamed on the next step.
 * Right-click / long-press: Mark finished (leaves Jots on every device), or take that mark off. */
function MakingRow({ m }: { m: MakingState }) {
  const status = m.finished ? "Finished" : m.done.size ? `Step ${m.next + 1} of ${m.total}` : "Not started";
  const next = m.next >= 0 ? `Next: ${m.steps[m.next]}` : "Every step done";
  return (
    <MenuRow
      className={`sk-all-row${m.finished ? " is-done" : ""}`}
      title={m.project.name}
      items={() => [
        m.markedFinished
          ? { label: "Not finished: back in Jots", onSelect: () => setMakingFinished(m.project.id, false) }
          : { label: "Mark finished", hidden: m.next < 0, onSelect: () => setMakingFinished(m.project.id, true) },
        { label: "Open in Reseamed", href: m.url },
      ]}
    >
      {m.markedFinished ? (
        <button type="button" className="sk-hum-back" onClick={() => setMakingFinished(m.project.id, false)} title="Back to Jots as not finished">
          Bring back
        </button>
      ) : m.finished ? (
        <span className="sk-all-lead" aria-hidden="true" />
      ) : (
        <Circle onDone={() => setMakingFinished(m.project.id, true)} label={`Finished: ${m.project.name}`} />
      )}
      <a className="sk-all-main" href={m.url} target="_blank" rel="noreferrer" title={`${m.project.name} · ${status} · ${next} · opens Reseamed`}>
        <span className="sk-all-type" aria-label="Making" title="Making">
          <Icon name="steps" size={12} />
        </span>
        <span className="sk-all-t">{m.project.name}</span>
      </a>
      <span className="sk-all-when">{status}</span>
    </MenuRow>
  );
}

/** Finished Making projects, folded under the box: a quiet "N finished" that opens them. */
function FinishedMaking({ items }: { items: MakingState[] }) {
  const [open, setOpen] = useState(false);
  if (!items.length) return null;
  return (
    <div className="sk-hum-gone">
      <button type="button" className="sk-jots-more" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        {open ? "Hide finished" : `${items.length} finished`}
      </button>
      {open ? items.map((m) => <MakingRow key={m.project.id} m={m} />) : null}
    </div>
  );
}

/** A Music Hub task or research item, with All's row tools and a small Task / Research mark. */
function MusicTaskRow({ t, onDone }: { t: TaskItem; onDone: () => void }) {
  const ip = useInProgress();
  const key = pinKey("music", t.id);
  const research = isMusicResearch(t);
  const isList = t.kind === "list";
  const mark = research ? "Research" : isList ? "List" : "Task";
  const when = dueOf(t);
  const move = bListMove(key);
  return (
    <MenuRow
      className="sk-all-row"
      dragProps={pinDragProps(key)}
      title={t.title}
      items={() => [ip.menuItem(key), { label: "Move to B-list", hidden: !move, onSelect: () => move?.(true) }]}
    >
      {isList ? <span className="sk-all-lead" aria-hidden="true" /> : <Circle onDone={onDone} label={`Done: ${t.title}`} className={ip.checkClass(key)} />}
      <button
        type="button"
        className="sk-all-main"
        onClick={() => (isList ? openSiteList(t.id.slice(5)) : openTaskPanel(key))}
        title={[t.title, mark, when.text].filter(Boolean).join(" · ")}
      >
        <span className="sk-all-type" aria-label={mark} title={mark}>
          <Icon name={research ? "search" : isList ? "steps" : "check"} size={12} />
        </span>
        <span className="sk-all-t">
          <span className={isList ? ip.lineClass(key) : undefined}>{t.title}</span>
        </span>
        <span className={`sk-jot-mark is-${research ? "research" : "task"}`}>{research ? "Research" : "Task"}</span>
      </button>
      {when.text ? <span className={`sk-all-when${when.late ? " is-late" : ""}`}>{when.text}</span> : null}
    </MenuRow>
  );
}

export function Jots({
  musicTasks,
  onCompleteTask,
  self,
}: {
  /** Music Hub's open tasks and research, already filtered like the All tab (Sites.tsx useMusicJotTasks). */
  musicTasks: TaskItem[];
  onCompleteTask: (source: SourceId, task: TaskItem) => void;
  self?: JotsSelf;
}) {
  const allMusic = useMusicJots();
  const hidden = useHiddenItems();
  const music = visibleMusicJots(allMusic, hidden);
  const dismissedHums = allMusic.filter((m) => m.kind === "hum" && isHidden(hidden, HUM_SOURCE, m.id));
  const making = useMaking();
  const [openId, setOpenId] = useState<string | null>(null);
  const [humId, setHumId] = useState<string | null>(null);
  const [sendId, setSendId] = useState<string | null>(null);
  const sending = sendId ? self?.captures.find((c) => c.id === sendId) : undefined;
  const hum = humId ? allMusic.find((m) => m.id === humId) : undefined;

  const selfGroups = selfJots(self?.captures || []);
  const research = musicTasks;
  const musicGroups = MUSIC_JOT_KINDS.map((k) => ({
    ...k,
    items: k.id === "research" ? [] : music.filter((m) => m.kind === k.id),
    research: k.id === "research" ? research : [],
  })).filter((g) => g.items.length || g.research.length || (g.id === "hum" && dismissedHums.length));

  const selfN = selfGroups.reduce((n, g) => n + g.items.length, 0);
  const musicN = music.length + research.length;
  const going = making.filter((m) => !m.finished);
  const open = openId ? self?.captures.find((c) => c.id === openId) : undefined;

  return (
    <Group
      tone="open"
      icon="sparkles"
      className="sk-dense sk-alltasks sk-jots"
      title="Jots"
      meta={`${selfN + musicN} kept · thoughts, ideas, memos, notes and music to-dos`}
    >
      <div className="sk-all-boxes">
          <section className="sk-all-box" data-site="making" aria-label="Making">
            <h4 className="sk-all-boxh">
              <a href={RESEAMED_URL} target="_blank" rel="noreferrer" title="Open Reseamed">
                Making <Icon name="external" size={10} />
              </a>
              <span className="sk-all-n">{going.length ? `${going.length} going` : "all finished"}</span>
            </h4>
            {going.map((m) => (
              <MakingRow key={m.project.id} m={m} />
            ))}
            <FinishedMaking items={making.filter((m) => m.finished)} />
          </section>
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
                      <SelfJotRow
                        key={c.id}
                        c={c}
                        icon={SELF_ICON[g.id]}
                        label={c.kind === "voice" ? `Voice memo${c.audio ? ` · ${clock(c.audio.seconds)}` : ""}` : g.label}
                        self={self}
                        onOpen={() => setOpenId(c.id)}
                        onSend={() => setSendId(c.id)}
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
                          <MusicTaskRow key={t.id} t={t} onDone={() => onCompleteTask("music", t)} />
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

      {hum ? <HumPop key={hum.id} clip={hum} gone={isHidden(hidden, HUM_SOURCE, hum.id)} onClose={() => setHumId(null)} /> : null}

      {sending && self ? (
        <SendTo key={sending.id} capture={sending} onPatch={self.onPatch} onPromote={self.onPromote} startOn="music" onClose={() => setSendId(null)} />
      ) : null}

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
