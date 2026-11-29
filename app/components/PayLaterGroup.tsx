"use client";

import { useEffect, useState } from "react";
import { Dialog } from "../sticker/Dialog";
import { Icon } from "../sticker/Icon";
import { OPEN_PL_GROUP_EVENT, openBillPop, requestPayBill } from "../../lib/finLinks";
import type { BillDue } from "../../lib/schedule";

const usd = (n: number) => `$${n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** The grouped "Pay laters" row's list pop-out (same look as a site list): each pay later, its amount and a mark-paid circle. */
export function PayLaterGroupHost({ bills, paidAt }: { bills: BillDue[]; paidAt: Record<string, string> }) {
  const [open, setOpen] = useState<{ keys: string[]; title: string } | null>(null);
  useEffect(() => {
    const on = (e: Event) => setOpen((e as CustomEvent).detail);
    window.addEventListener(OPEN_PL_GROUP_EVENT, on);
    return () => window.removeEventListener(OPEN_PL_GROUP_EVENT, on);
  }, []);
  if (!open) return null;
  const close = () => setOpen(null);
  const rows = open.keys.map((k) => {
    const due = bills.find((b) => b.key === k);
    return { k, due, paid: Boolean(paidAt[k]) || !due };
  });
  const left = rows.filter((r) => !r.paid);
  const total = left.reduce((t, r) => t + (r.due?.bill.amount || 0), 0);
  const sorted = [...left, ...rows.filter((r) => r.paid)];
  return (
    <Dialog label={open.title} onClose={close} className="sk-listdlg">
      <header className="sk-dialog-head">
        <Icon name="steps" size={18} />
        <h2 className="sk-fd-title">{open.title}</h2>
        <button type="button" className="sk-btn is-small is-icon" onClick={close} aria-label="Close" data-autofocus>
          <Icon name="close" size={16} />
        </button>
      </header>
      <p className="sk-sec">
        {rows.length - left.length} of {rows.length} paid{total ? ` · ${usd(total)} left` : ""}
      </p>
      <ul className="sk-listdlg-tasks">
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
              {due?.bill.name || "Paid pay later"}
              {due && !paid ? <small className="sk-pl-when">{due.days < 0 ? ` · ${-due.days}d overdue` : due.days === 0 ? " · due today" : ""}</small> : null}
            </button>
            <span className="sk-pl-amt">{paid ? "Paid" : due?.bill.amount != null ? usd(due.bill.amount) : ""}</span>
          </li>
        ))}
      </ul>
    </Dialog>
  );
}
