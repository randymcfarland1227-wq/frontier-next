"use client";

import { useEffect, useState } from "react";
import { Dialog } from "../sticker/Dialog";
import { Icon } from "../sticker/Icon";
import { OPEN_PL_GROUP_EVENT, openBillPop, requestPayBill } from "../../lib/finLinks";
import type { BillDue } from "../../lib/schedule";
import { BILL_FOLDS } from "../../lib/dailyBrief";

const usd = (n: number) => `$${n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
type View = { keys: string[]; title: string; back?: View };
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
  useEffect(() => {
    const on = (e: Event) => setView((e as CustomEvent).detail);
    window.addEventListener(OPEN_PL_GROUP_EVENT, on);
    return () => window.removeEventListener(OPEN_PL_GROUP_EVENT, on);
  }, []);
  if (!view) return null;
  const close = () => setView(null);
  const rows = view.keys
    .map((k) => {
      const due = bills.find((b) => b.key === k);
      return { k, due, paid: Boolean(paidAt[k]) || !due };
    })
    // Oldest first, so the furthest-overdue one leads (Randy 12-10).
    .sort((a, b) => (a.due?.due || "9999").localeCompare(b.due?.due || "9999"));
  const left = rows.filter((r) => !r.paid);
  const total = left.reduce((t, r) => t + (r.due?.bill.amount || 0), 0);
  type Row = (typeof rows)[number];
  // Pay laters, rent, credit cards, cash advances and subscriptions each stay one row (with its own total) that opens their own list
  // (rent: Randy 12-10; the rest: Randy 12-17).
  const folds = BILL_FOLDS
    .map(([, title, test]) => ({ title, test: (r: Row) => Boolean(r.due && test(r.due)), list: view.title === title ? [] : rows.filter((r) => Boolean(r.due && test(r.due))) }))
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
        {rows.length - left.length} of {rows.length} paid{total ? ` · ${usd(total)} left` : ""}
      </p>
      <ul className="sk-listdlg-tasks">
        {entries.map((e) => {
          if ("fold" in e) {
            const g = e.fold;
            return (
          <li key={g.title} className={g.open.length ? "" : "is-done"}>
            <button type="button" className={`sk-circle${g.open.length ? "" : " is-done"}`} aria-label={`Open the ${g.title.toLowerCase()} list`} title={`Open the ${g.title.toLowerCase()} list to mark each one paid`} onClick={() => setView({ keys: g.list.map((r) => r.k), title: g.title, back: view })}>
              <Icon name="check" size={12} />
            </button>
            <button type="button" className="sk-fd-taskopen" title={`Open the ${g.title.toLowerCase()} list`} onClick={() => setView({ keys: g.list.map((r) => r.k), title: g.title, back: view })}>
              {g.title}
              <small className="sk-pl-when"> · {g.first ? `${when(g.first)} · ${g.open.length} left` : "all paid"}</small>
            </button>
            <span className="sk-pl-amt">{g.total ? usd(g.total) : "Paid"} ›</span>
          </li>);
          }
          const { k, due, paid } = e.row;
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
          </li>);
        })}
      </ul>
    </Dialog>
  );
}
