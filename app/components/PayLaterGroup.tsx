"use client";

import { useEffect, useState } from "react";
import { Dialog } from "../sticker/Dialog";
import { Icon } from "../sticker/Icon";
import { OPEN_PL_GROUP_EVENT, openBillPop, requestPayBill } from "../../lib/finLinks";
import type { BillDue } from "../../lib/schedule";

const usd = (n: number) => `$${n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
type View = { keys: string[]; title: string; back?: View };

/**
 * A grouped bill line's list pop-out (same look as a site list): Pay laters, or a day group such as
 * Overdue / Due today. In a day group the pay laters stay one "Pay laters" row that opens their own list.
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
  const rows = view.keys.map((k) => {
    const due = bills.find((b) => b.key === k);
    return { k, due, paid: Boolean(paidAt[k]) || !due };
  });
  const left = rows.filter((r) => !r.paid);
  const total = left.reduce((t, r) => t + (r.due?.bill.amount || 0), 0);
  const isPl = (r: (typeof rows)[number]) => r.due?.bill.kind === "paylater";
  const pls = view.title === "Pay laters" ? [] : rows.filter(isPl);
  const foldPl = pls.length >= 2;
  const shown = foldPl ? rows.filter((r) => !isPl(r)) : rows;
  const sorted = [...shown.filter((r) => !r.paid), ...shown.filter((r) => r.paid)];
  const plLeft = pls.filter((r) => !r.paid);
  const plTotal = plLeft.reduce((t, r) => t + (r.due?.bill.amount || 0), 0);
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
        {foldPl ? (
          <li className={plLeft.length ? "" : "is-done"}>
            <span className={`sk-fin-dot${plLeft.length ? "" : " is-on"}`} />
            <button type="button" className="sk-fd-taskopen" title="Open the pay laters list" onClick={() => setView({ keys: pls.map((r) => r.k), title: "Pay laters", back: view })}>
              Pay laters
              <small className="sk-pl-when"> · {plLeft.length ? `${plLeft.length} left` : "all paid"}</small>
            </button>
            <span className="sk-pl-amt">{plTotal ? usd(plTotal) : "Paid"} ›</span>
          </li>
        ) : null}
        {sorted.map(({ k, due, paid }) => (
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
              {due && !paid ? <small className="sk-pl-when">{due.days < 0 ? ` · ${-due.days}d overdue` : due.days === 0 ? " · due today" : ""}</small> : null}
            </button>
            <span className="sk-pl-amt">{paid ? "Paid" : due?.bill.amount != null ? usd(due.bill.amount) : ""}</span>
          </li>
        ))}
      </ul>
    </Dialog>
  );
}
