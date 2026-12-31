"use client";

import { useEffect, useState } from "react";
import { Dialog } from "../sticker/Dialog";
import { Icon } from "../sticker/Icon";
import { ListHead } from "../sticker/kit";
import { OPEN_PL_GROUP_EVENT, openBillPop, requestPayBill, type PayLaterGroupOpts } from "../../lib/finLinks";
import type { BillDue } from "../../lib/schedule";
import { BILL_FOLDS } from "../../lib/dailyBrief";
import { useHiddenItems } from "../../lib/siteMoves";
import { bringBack, isSetAside, setAside } from "../../lib/overdueSetAside";
import { readSaved, writeSaved } from "../../lib/storage";
import "./overdue-aside.css";

/** Device key: the "Set aside" fold in the overdue list is open. */
const ASIDE_OPEN_KEY = "lifehub-overdue-aside-open";

const usd = (n: number) => `$${n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
type View = { keys: string[]; title: string; back?: View } & PayLaterGroupOpts;
/** "Sun · 4 days away · Dec 13" for an upcoming payment (Randy 12-10). */
const whenAhead = (d: BillDue) => {
  const day = new Date(`${d.due}T12:00:00`);
  return [d.days === 1 ? "Tomorrow" : day.toLocaleDateString([], { weekday: "short" }), d.days === 1 ? "" : `${d.days} days away`, day.toLocaleDateString([], { month: "short", day: "numeric" })].filter(Boolean).join(" · ");
};

/**
 * A grouped bill line's list pop-out (same look as a site list): Pay laters, or a day group such as
 * Overdue / Due today. In a day group the pay laters (and rent) stay one row each that opens their own list.
 */
export function PayLaterGroupHost({ bills, paidAt }: { bills: BillDue[]; paidAt: Record<string, string> }) {
  const [view, setView] = useState<View | null>(null);
  const hidden = useHiddenItems();
  const [asideOpen, setAsideOpen] = useState(() => readSaved<boolean>(ASIDE_OPEN_KEY, false));
  // The one just set aside, for an 8 second Undo (a mis-tap isn't lost).
  const [undo, setUndo] = useState<{ k: string; name: string } | null>(null);
  useEffect(() => {
    const on = (e: Event) => {
      const v = (e as CustomEvent).detail as View;
      setView(v);
      setUndo(null);
      if (v.showAside) setAsideOpen(true);
    };
    window.addEventListener(OPEN_PL_GROUP_EVENT, on);
    return () => window.removeEventListener(OPEN_PL_GROUP_EVENT, on);
  }, []);
  useEffect(() => {
    if (!undo) return;
    const t = window.setTimeout(() => setUndo(null), 8000);
    return () => window.clearTimeout(t);
  }, [undo]);
  if (!view) return null;
  const close = () => setView(null);
  const overdue = view.scope === "overdue";
  const all = view.keys
    .map((k) => {
      const due = bills.find((b) => b.key === k);
      return { k, due, paid: Boolean(paidAt[k]) || !due };
    })
    // Oldest first, so the furthest-overdue one leads (Randy 12-10).
    .sort((a, b) => (a.due?.due || "9999").localeCompare(b.due?.due || "9999"));
  // Overdue list only: bills Randy set aside with the ✕ leave the list, its counts and total, and wait in the
  // "Set aside" fold at the bottom (Randy 12-31). Nothing changes in Money; a paid one is just paid.
  const isAside = (r: (typeof all)[number]) => overdue && !r.paid && isSetAside(hidden, r.k);
  const asideRows = all.filter(isAside);
  const rows = all.filter((r) => !isAside(r));
  const left = rows.filter((r) => !r.paid);
  const total = left.reduce((t, r) => t + (r.due?.bill.amount || 0), 0);
  type Row = (typeof rows)[number];
  const toggleAside = () => {
    writeSaved(ASIDE_OPEN_KEY, !asideOpen);
    setAsideOpen(!asideOpen);
  };
  // Pay laters, rent, credit cards, cash advances and subscriptions each stay one row (with its own total) that opens their own list
  // (rent: Randy 12-10; the rest: Randy 12-17). Its list keeps the set-aside ones too, so they can be brought back from inside it.
  const folds = BILL_FOLDS
    .map(([, title, test]) => ({ title, test: (r: Row) => Boolean(r.due && test(r.due)), list: view.title === title ? [] : rows.filter((r) => Boolean(r.due && test(r.due))), keys: all.filter((r) => Boolean(r.due && test(r.due))).map((r) => r.k) }))
    .filter((g) => g.list.length >= 2)
    .map((g) => {
      const open = g.list.filter((r) => !r.paid);
      return { ...g, open, total: open.reduce((t, r) => t + (r.due?.bill.amount || 0), 0), first: open[0]?.due };
    });
  type Fold = (typeof folds)[number];
  const shown = rows.filter((r) => !folds.some((g) => g.test(r)));
  // One list in date order: a folded group sits where its oldest open bill would, and reads that bill's days.
  const when = (d: BillDue) => (d.days < 0 ? `${-d.days}d overdue` : d.days === 0 ? "due today" : whenAhead(d));
  const entries: ({ fold: Fold; at: string; paid: boolean } | { row: Row; at: string; paid: boolean })[] = [
    ...folds.map((fold) => ({ fold, at: fold.first?.due || "9999", paid: !fold.open.length })),
    ...shown.map((row) => ({ row, at: row.due?.due || "9999", paid: row.paid })),
  ].sort((a, b) => Number(a.paid) - Number(b.paid) || a.at.localeCompare(b.at));
  return (
    <Dialog label={view.title} onClose={close} className="sk-listdlg">
      <header className="sk-dialog-head">
        {view.back ? (
          <button type="button" className="sk-btn is-small is-icon" onClick={() => setView(view.back!)} aria-label={`Back to ${view.back.title}`} title={`Back to ${view.back.title}`}>
            <Icon name="chevron" size={14} className="sk-pl-back" />
          </button>
        ) : <Icon name="steps" size={18} />}
        <h2 className="sk-fd-title">{view.title}</h2>
        <button type="button" className="sk-btn is-small is-icon" onClick={close} aria-label="Close" data-autofocus>
          <Icon name="close" size={16} />
        </button>
      </header>
      <p className="sk-sec">
        {rows.length - left.length} of {rows.length} paid{total ? ` · ${usd(total)} left` : ""}{asideRows.length ? ` · ${asideRows.length} set aside` : ""}
      </p>
      {undo ? (
        <p className="sk-sec sk-pl-undo" role="status">
          {undo.name} is set aside.
          <button type="button" className="sk-link" onClick={() => { bringBack(undo.k); setUndo(null); }}>Undo</button>
        </p>
      ) : null}
      <ul className={`sk-listdlg-tasks${overdue ? " is-overdue" : ""}`}>
        {entries.map((e) => {
          if ("fold" in e) {
            const g = e.fold;
            return (
          <li key={g.title} className={g.open.length ? "" : "is-done"}>
            <button type="button" className={`sk-circle${g.open.length ? "" : " is-done"}`} aria-label={`Open the ${g.title.toLowerCase()} list`} title={`Open the ${g.title.toLowerCase()} list to mark each one paid`} onClick={() => setView({ keys: g.keys, title: g.title, back: view, scope: view.scope })}>
              <Icon name="check" size={12} />
            </button>
            <button type="button" className="sk-fd-taskopen" title={`Open the ${g.title.toLowerCase()} list`} onClick={() => setView({ keys: g.keys, title: g.title, back: view, scope: view.scope })}>
              {g.title}
              <small className="sk-pl-when"> · {g.first ? `${when(g.first)} · ${g.open.length} left` : "all paid"}</small>
            </button>
            <span className="sk-pl-amt">{g.total ? usd(g.total) : "Paid"} ›</span>
            {overdue ? <span className="sk-pl-aside-gap" aria-hidden="true" /> : null}
          </li>);
          }
          const { k, due, paid } = e.row;
          const canAside = overdue && !paid && Boolean(due);
          return (
          <li key={k} className={paid ? "is-done" : ""}>
            <button
              type="button"
              className={`sk-circle${paid ? " is-done" : ""}`}
              disabled={paid || !due}
              aria-label={paid ? `${due?.bill.name || k} is paid` : `Mark ${due?.bill.name} paid`}
              title={paid ? "Paid" : "Marks it paid in Money too (crosses it off the sheet)"}
              onClick={() => {
                if (!due) return;
                const amt = due.bill.amount != null ? ` (${usd(due.bill.amount)})` : "";
                if (window.confirm(`Mark ${due.bill.name}${amt} paid? It's crossed off in Money too.`)) requestPayBill(due.key);
              }}
            >
              <Icon name="check" size={12} />
            </button>
            <button type="button" className="sk-fd-taskopen" title="Open it in Money" onClick={() => openBillPop(k)}>
              {due?.bill.name || "Paid"}
              {/* Tiny source tag (Klarna, Affirm …) so a pay later shows where it's from; none when the sheet has no provider (Randy 12-17). */}
              {due?.bill.provider ? <span className="sk-pl-src" title={`Pay later through ${due.bill.provider}`}>{due.bill.provider}</span> : null}
              {due && !paid ? <small className="sk-pl-when"> · {when(due)}</small> : null}
            </button>
            <span className="sk-pl-amt">{paid ? "Paid" : due?.bill.amount != null ? usd(due.bill.amount) : ""}</span>
            {canAside ? (
              <button
                type="button"
                className="sk-btn is-small is-icon is-quiet sk-pl-aside"
                aria-label={`Set ${due!.bill.name} aside`}
                title="Take it out of this overdue list for now. It stays unpaid in Money; bring it back any time from Set aside below."
                onClick={() => { setAside(k); setUndo({ k, name: due!.bill.name }); }}
              >
                <Icon name="close" size={12} />
              </button>
            ) : overdue ? <span className="sk-pl-aside-gap" aria-hidden="true" /> : null}
          </li>);
        })}
      </ul>
      {asideRows.length ? (
        <div className="sk-pl-asidebox">
          <ListHead title="Set aside" meta={asideRows.length} shut={!asideOpen} onToggle={toggleAside} />
          {asideOpen ? (
            <ul className="sk-listdlg-tasks sk-pl-asidelist">
              {asideRows.map(({ k, due }) => (
                <li key={k} className="is-aside">
                  <button type="button" className="sk-fd-taskopen" title="Open it in Money" onClick={() => openBillPop(k)}>
                    {due!.bill.name}
                    {due!.bill.provider ? <span className="sk-pl-src" title={`Pay later through ${due!.bill.provider}`}>{due!.bill.provider}</span> : null}
                    <small className="sk-pl-when"> · {when(due!)}</small>
                  </button>
                  <span className="sk-pl-amt">{due!.bill.amount != null ? usd(due!.bill.amount) : ""}</span>
                  <button type="button" className="sk-btn is-small" onClick={() => bringBack(k)} title="Put it back in the overdue list">
                    Bring back
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
    </Dialog>
  );
}
