"use client";

/**
 * The reminder that pops up the moment a bill with follow-ups is marked paid (Randy, Dec 23: "upon marking
 * complete, a pop up reminder for me to send the draft appears"). lib/billFollowUps.ts fires it after it
 * has turned the pay task's open subtasks into their own Doing now tasks, so closing it loses nothing.
 */
import { useEffect, useState } from "react";
import { Dialog } from "../sticker/Dialog";
import { BILL_FOLLOWUPS_EVENT, type BillFollowUpNotice } from "../../lib/billFollowUps";
import { openTaskPanel } from "../../lib/priorityPins";

/** A plan note can carry the draft itself under a "Draft letter:" line: shown as a Copy button, not as text. */
const DRAFT_MARK = /^\s*draft letter:\s*$/im;
function splitDraft(note?: string): { text?: string; draft?: string } {
  if (!note) return {};
  const m = DRAFT_MARK.exec(note);
  if (!m) return { text: note };
  return { text: note.slice(0, m.index).trim() || undefined, draft: note.slice(m.index + m[0].length).trim() || undefined };
}
import "./bill-followups.css";

export function BillFollowUpPop() {
  // Several bills paid in a row queue up; one pop-out at a time.
  const [queue, setQueue] = useState<BillFollowUpNotice[]>([]);
  useEffect(() => {
    const on = (e: Event) => {
      const n = (e as CustomEvent<BillFollowUpNotice>).detail;
      if (n?.items?.length) setQueue((q) => [...q, n]);
    };
    window.addEventListener(BILL_FOLLOWUPS_EVENT, on);
    return () => window.removeEventListener(BILL_FOLLOWUPS_EVENT, on);
  }, []);
  const [copied, setCopied] = useState<string | null>(null);
  const cur = queue[0];
  if (!cur) return null;
  const close = () => {
    setCopied(null);
    setQueue((q) => q.slice(1));
  };
  const copy = (key: string, draft: string) => {
    void navigator.clipboard?.writeText(draft).then(() => setCopied(key), () => setCopied(null));
  };
  const open = (key: string) => {
    close();
    openTaskPanel(key);
  };
  return (
    <Dialog label={`${cur.bill} paid: next step`} onClose={close} className="sk-bfu-pop" backClassName="sk-bfu-back">
      <p className="sk-bfu-kicker">
        <span className="sk-bfu-tick" aria-hidden="true">✓</span> {cur.bill} marked paid
      </p>
      <h2 className="sk-bfu-title">Now that it’s paid</h2>
      <ul className="sk-bfu-list">
        {cur.items.map((it) => {
          const { text, draft } = splitDraft(it.note);
          return (
            <li key={it.key} className="sk-bfu-item">
              <b>{it.title}</b>
              {text ? <p className="sk-bfu-note">{text}</p> : null}
              <span className="sk-bfu-acts">
                {draft ? (
                  <button type="button" className="sk-bfu-open is-draft" onClick={() => copy(it.key, draft)}>
                    {copied === it.key ? "Copied ✓" : "Copy the draft letter"}
                  </button>
                ) : null}
                <button type="button" className="sk-bfu-open" onClick={() => open(it.key)}>
                  Open it
                </button>
              </span>
            </li>
          );
        })}
      </ul>
      <p className="sk-bfu-foot">It’s waiting on deck in Doing now too.</p>
      <button type="button" className="sk-bfu-ok" onClick={close} data-autofocus>
        Got it
      </button>
    </Dialog>
  );
}
