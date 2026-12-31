"use client";

/**
 * Outstanding (was "What I owe"), from Randy's 2026-10-22 drawings: every MD ticket in ONE box —
 * collapsed by source (count · sum · sum with the MVA flag fee), each source opens to its tickets
 * (flag · date · amount · amount with flag · plan sign) — out-of-state tickets the same way below it,
 * then part 2 (Randy 2026-12-04): one box in the same collapsible format, groups Debts · Personal · Taxes / Legal.
 * Pay laters and cash advances live only in Outgoing, not here.
 */

import { CashAdvanceAccounts } from "./CashAdvanceAccounts";
import { FinanceLabel } from "./FinanceDrawer";
import { useState, type ReactNode } from "react";
import { openPayLater } from "../../lib/finLinks";
import { Icon } from "../sticker/Icon";
import { Dialog } from "../sticker/Dialog";
import { MoneyExtras, useExtrasBadge } from "./MoneyExtras";
import { type Finding, findingDueKey, findingPaymentDues, findingOf, loadFindings, setFinding, useFindings } from "../../lib/finFindings";
import {
  amountOf,
  parseSheetDate,
  type Cell,
  type MoneyModel,
  type Table,
} from "../../lib/money";
import { fromDayKey, money, type BillDue } from "../../lib/schedule";
import {
  isSettled,
  type DebtFile,
  type DebtItem,
  type DebtMarks,
  RENEWAL_STEP,
} from "../../lib/debtFile";
import { isLedgerPaid } from "../../lib/moneyLedger";
import { payLaterOwed } from "../../lib/payLaterOwed";
import { metaName } from "../../lib/moneyMeta";
import { applyBillEdits, loadBillEdits, advanceLabel } from "../../lib/billEdits";
import { readSaved, writeSaved } from "../../lib/storage";
import {
  isOwedDone,
  setOwedDone,
  useOwedDone,
  type OwedDone,
} from "../../lib/owedComplete";

type CellView = (c: Cell | undefined, placeholder?: string) => ReactNode;

/** MVA administrative flag fee per flagged ticket (the 10/15 MVA letter: 13 × $30). */
export const FLAG_FEE = 30;
const OPEN_KEY = "lifehub-outstanding-open";
/** Past-due accounts Randy keeps as a liability (Debts) instead of Credit › Past due (2026-12-05: Progressive only in Debts;
 * Verizon stays in Credit). */
export const KEEP_AS_LIABILITY = new Set(["progressive-now"]);

const usd = (n?: number | null) =>
  n === undefined || n === null ? "?" : money(n);
const md = (k?: string) =>
  k
    ? fromDayKey(k.slice(0, 10)).toLocaleDateString([], {
        month: "short",
        day: "numeric",
        year:
          k.slice(0, 4) === String(new Date().getFullYear())
            ? undefined
            : "2-digit",
      })
    : "—";
/** A sum with an unknown amount in it: "$310 + ?", or just "? + $30" when the known part is only fees. */
const unk = (n: number, unknown: boolean) =>
  !unknown ? usd(n) : n ? `${usd(n)} + ?` : "?";
const counts = (i: DebtItem, marks: DebtMarks) =>
  !i.unverified && !isSettled(marks[i.id]);
export const isFlagged = (i: DebtItem) =>
  Boolean(i.ticket?.flagged) && !/^not /i.test(i.ticket?.flagged || "");

type Source = {
  id: string;
  label: string;
  items: DebtItem[];
  how?: string;
  plan?: "yes" | "ask";
};

const MD_SOURCES: Array<[string, string]> = [
  ["city", "Baltimore City"],
  ["county", "Baltimore County"],
  ["safezones", "Work zone · SafeZones"],
  ["ccu", "Work zone · CCU"],
  ["mdta", "MDTA (toll flag)"],
  [RENEWAL_STEP, "Registration renewal fee"],
];
const OOS_SOURCES: Array<[string, string]> = [
  ["dc-", "Washington, DC"],
  ["ny-", "New York · New Jersey"],
  ["de-", "Delaware"],
];

export function mdSources(file: DebtFile): Source[] {
  const md = file.items.filter((i) => i.group === "md");
  const steps = file.registration?.steps || [];
  const out: Source[] = MD_SOURCES.map(([id, label]) => {
    const st = steps.find((s) => s.id === id);
    return {
      id,
      label,
      items: md.filter((i) => i.step === id),
      how: st?.where,
      plan:
        st?.plan?.state === "yes" || st?.plan?.state === "ask"
          ? st.plan.state
          : undefined,
    };
  });
  const rest = md.filter((i) => !MD_SOURCES.some(([id]) => id === i.step));
  if (rest.length) out.push({ id: "other", label: "Other MD", items: rest });
  const wv = file.items.filter((i) => i.group === "wv");
  if (wv.length)
    out.push({
      id: "wv",
      label: "Old WV plate (2025)",
      items: wv,
      how: "Not flagged in MD — check whether these were paid.",
    });
  return out.filter((s) => s.items.length);
}

export function oosSources(file: DebtFile): Source[] {
  const oos = file.items.filter((i) => i.group === "oos");
  return OOS_SOURCES.map(([p, label]) => ({
    id: p,
    label,
    items: oos.filter((i) => i.id.startsWith(p)),
  })).filter((s) => s.items.length);
}

/** On top of the ticket: for a flagged MD ticket the city/county flag fee + the $30 MVA flag fee. */
const extraOf = (i: DebtItem, kind: "md" | "oos") =>
  kind === "md" ? 0 : i.maybe || 0;
/** "$40 ticket + $25 city flag fee + $30 MVA flag fee" for a flagged ticket's hover. */
const flagBreakdown = (i: DebtItem) =>
  [
    `${usd(i.amount)} ticket`,
    i.ticket?.flagFee
      ? `${usd(i.ticket.flagFee)} ${/county/i.test(i.ticket.who) ? "county" : "city"} flag fee`
      : "",
    `${usd(FLAG_FEE)} MVA flag fee`,
  ]
    .filter(Boolean)
    .join(" + ");

function sums(items: DebtItem[], marks: DebtMarks, kind: "md" | "oos") {
  const live = items.filter((i) => counts(i, marks));
  // Hand-typed fees (registration renewal) count in the money, not as tickets.
  const tickets = live.filter((i) => !i.id.startsWith("own:")).length;
  const sum = live.reduce((s, i) => s + (i.amount || 0), 0);
  const extra = live.reduce((s, i) => s + extraOf(i, kind), 0);
  return {
    n: tickets,
    sum,
    withExtra: sum + extra,
    unknown: live.some((i) => i.amount === null),
  };
}

/** Totals the header dashboard shows. */
export function ticketTotals(file: DebtFile | null, marks: DebtMarks) {
  if (!file) return { md: 0, mdFlag: 0, oos: 0, oosFee: 0 };
  const m = sums(
    [...file.items.filter((i) => i.group === "md" || i.group === "wv")],
    marks,
    "md",
  );
  const o = sums(
    file.items.filter((i) => i.group === "oos"),
    marks,
    "oos",
  );
  return { md: m.sum, mdFlag: renewCost(file, marks).total, oos: o.sum, oosFee: o.withExtra };
}

function TicketBox({
  title,
  tone,
  kind,
  sources,
  marks,
  onOpen,
  head,
  foot,
}: {
  title: string;
  tone: string;
  kind: "md" | "oos";
  sources: Source[];
  marks: DebtMarks;
  onOpen: (id: string) => void;
  head?: ReactNode;
  foot?: ReactNode;
}) {
  const [open, setOpenState] = useState<Record<string, boolean>>(() =>
    readSaved(OPEN_KEY, {}),
  );
  const toggle = (id: string) => {
    const next = { ...open, [id]: !open[id] };
    setOpenState(next);
    writeSaved(OPEN_KEY, next);
  };
  const all = sums(
    sources.flatMap((s) => s.items),
    marks,
    kind,
  );
  const extraLabel = kind === "md" ? "With flag" : "With fees";
  return (
    <section className={`sk-group tone-${tone} skm-sec ob-box`}>
      <header className="sk-ghead skm-head">
        <div className="skm-titles">
          <h2 className="sk-hl">{title}</h2>
          {head ? <p className="sk-sec">{head}</p> : null}
        </div>
        <div className="skm-fig">
          <b>{usd(all.withExtra)}</b>
          <span className="sk-cap">
            {all.n} tickets · {usd(all.sum)} before{" "}
            {kind === "md" ? "flag fees" : "fees"}
          </span>
        </div>
      </header>
      <div className="sk-gbody skm-body">
        <div className="ob-t" role="table" aria-label={title}>
          <div className="ob-r ob-h" role="row">
            <span>Source</span>
            <span className="num">Tickets</span>
            <span className="num">Sum</span>
            <span className="num">{extraLabel}</span>
          </div>
          {sources.map((s) => {
            const t = sums(s.items, marks, kind);
            const isOpen = Boolean(open[`${kind}:${s.id}`]);
            return (
              <div key={s.id} className={`ob-src${isOpen ? " is-open" : ""}`}>
                <button
                  type="button"
                  className="ob-r ob-srow"
                  role="row"
                  aria-expanded={isOpen}
                  onClick={() => toggle(`${kind}:${s.id}`)}
                >
                  <span className="ob-name">
                    <Icon name="chevron" className="ob-chev" />
                    {s.label}
                    {s.plan ? (
                      <em className={`dbt-plan is-${s.plan}`}>
                        {s.plan === "yes" ? "Plan ✓" : "Plan?"}
                      </em>
                    ) : null}
                  </span>
                  <span className="num">{t.n || "—"}</span>
                  <span className="num">{unk(t.sum, t.unknown)}</span>
                  <span className="num">
                    <b>{unk(t.withExtra, t.unknown)}</b>
                  </span>
                </button>
                {isOpen ? (
                  <div className="ob-tickets">
                    {s.how ? <p className="ob-how">{s.how}</p> : null}
                    {[...s.items]
                      .sort((a, b) =>
                        (a.ticket?.date || "").localeCompare(
                          b.ticket?.date || "",
                        ),
                      )
                      .map((i) => {
                        const settled = isSettled(marks[i.id]);
                        const extra = extraOf(i, kind);
                        return (
                          <button
                            key={i.id}
                            type="button"
                            className={`ob-r ob-tk${settled ? " is-settled" : ""}`}
                            onClick={() => onOpen(i.id)}
                            title={i.sub || i.name}
                          >
                            <span className="ob-name">
                              <i
                                className={`ob-flag${isFlagged(i) ? " is-on" : ""}`}
                                title={i.ticket?.flagged || "no flag"}
                              >
                                {isFlagged(i) ? "⚑" : ""}
                              </i>
                              <b className="ob-date">{md(i.ticket?.date)}</b>
                              <span className="ob-where">
                                {i.name
                                  .replace(/ — (\d+) in a (\d+)/, " · $1/$2")
                                  .replace(/ \((\w{3} \d+[^)]*)\)$/, "")}
                              </span>
                              {i.plan?.state === "yes" ||
                              i.plan?.state === "ask" ? (
                                <em className={`dbt-plan is-${i.plan.state}`}>
                                  {i.plan.state === "yes" ? "Plan ✓" : "Plan?"}
                                </em>
                              ) : null}
                              {marks[i.id] ? (
                                <em
                                  className={`dbt-mark is-${marks[i.id].status}`}
                                >
                                  {marks[i.id].status}
                                </em>
                              ) : null}
                            </span>
                            <span />
                            <span className="num">{usd(i.amount)}</span>
                            <span
                              className="num"
                              title={
                                kind === "md" && isFlagged(i)
                                  ? flagBreakdown(i)
                                  : undefined
                              }
                            >
                              {extra
                                ? `${i.amount === null ? "? + " : ""}${usd((i.amount || 0) + extra)}`
                                : usd(i.amount)}
                            </span>
                          </button>
                        );
                      })}
                  </div>
                ) : null}
              </div>
            );
          })}
          <div className="ob-r ob-foot" role="row">
            <span>Sum</span>
            <span className="num">{all.n}</span>
            <span className="num">{usd(all.sum)}</span>
            <span className="num">
              <b>{usd(all.withExtra)}</b>
            </span>
          </div>
        </div>
        {foot}
      </div>
    </section>
  );
}

/** Needed to renew: every ticket on the MVA flag list, every Baltimore City ticket (the city releases its MVA
 * hold only when all its citations are paid), and the renewal fee. The MVA flag list is the source of truth. */
export const needsRenew = (i: DebtItem) =>
  i.group === "md" && (isFlagged(i) || i.step === RENEWAL_STEP || (i.step === "city" && Boolean(i.blocksRegistration)));

const SRC_LABEL: Record<string, string> = {
  city: "Baltimore City",
  county: "Baltimore County",
  safezones: "SafeZones",
  ccu: "CCU",
  mdta: "MDTA",
};
const SRC_ORDER = ["city", "county", "ccu", "mdta", "safezones"];
const srcRank = (i: DebtItem) => {
  const r = SRC_ORDER.indexOf(i.step || "");
  return r < 0 ? 99 : r;
};

/** What renewing costs: the tickets needed (site balances, any city/county flag fee already in them), $30 per MVA flag, the fee. */
export function renewCost(file: DebtFile, marks: DebtMarks) {
  const live = file.items.filter((i) => counts(i, marks));
  const need = live.filter(needsRenew);
  const tickets = need.filter((i) => i.step !== RENEWAL_STEP);
  const fee = need.filter((i) => i.step === RENEWAL_STEP);
  const flags = live.filter((i) => i.group === "md" && isFlagged(i)).length;
  const sum = (xs: DebtItem[]) => xs.reduce((n, i) => n + (i.amount || 0), 0);
  const rest = live.filter((i) => (i.group === "md" || i.group === "wv") && !needsRenew(i));
  return {
    tickets,
    fee,
    flags,
    mva: flags * FLAG_FEE,
    total: sum(tickets) + flags * FLAG_FEE + sum(fee),
    unknown: need.some((i) => i.amount === null),
    rest,
    restSum: sum(rest),
  };
}

/** Randy 2026-12-04: ONE list. What the renewal needs on top (with how to pay), a line, then everything else. */
function RenewList({
  file,
  marks,
  onOpen,
  letters,
}: {
  file: DebtFile;
  marks: DebtMarks;
  onOpen: (id: string) => void;
  letters: ReactNode;
}) {
  const c = renewCost(file, marks);
  const reg = file.registration;
  const byPlace = (a: DebtItem, b: DebtItem) => srcRank(a) - srcRank(b) || (a.ticket?.date || "").localeCompare(b.ticket?.date || "");
  const flagList = file.items.find((i) => i.ticket?.mvaList)?.ticket?.mvaList;
  const [open, setOpenState] = useState<Record<string, boolean>>(() => readSaved(OPEN_KEY, {}));
  const toggle = (id: string) => {
    const next = { ...open, [id]: !open[id] };
    setOpenState(next);
    writeSaved(OPEN_KEY, next);
  };
  const steps = file.registration?.steps || [];
  /** Group key + label: one collapsible row per source (City, County, CCU, MDTA, SafeZones, Old WV plate). */
  const groupOf = (i: DebtItem): [string, string] =>
    i.group === "wv" ? ["wv", "Old WV plate (2025)"] : [i.step || "other", SRC_LABEL[i.step || ""] || "Other MD"];
  const groups = (xs: DebtItem[], part: string) => {
    const by = new Map<string, { label: string; items: DebtItem[] }>();
    for (const i of [...xs].sort(byPlace)) {
      const [k, label] = groupOf(i);
      if (!by.has(k)) by.set(k, { label, items: [] });
      by.get(k)!.items.push(i);
    }
    return [...by.entries()].map(([k, g]) => {
      const id = `${part}:${k}`;
      const isOpen = Boolean(open[id]);
      const sum = g.items.reduce((n, i) => n + (i.amount || 0), 0);
      const unknown = g.items.some((i) => i.amount === null);
      const how = steps.find((st) => st.id === k)?.where;
      return (
        <div key={id} className={`ob-src${isOpen ? " is-open" : ""}`}>
          <button type="button" className="ob-r ob-srow" role="row" aria-expanded={isOpen} onClick={() => toggle(id)}>
            <span className="ob-name">
              <Icon name="chevron" className="ob-chev" />
              {g.label}
            </span>
            <span className="num">{g.items.length}</span>
            <span className="num">
              <b>{unk(sum, unknown)}</b>
            </span>
          </button>
          {isOpen ? (
            <div className="ob-tickets">
              {how ? <p className="ob-how">{how}</p> : null}
              {g.items.map(row)}
            </div>
          ) : null}
        </div>
      );
    });
  };
  const row = (i: DebtItem) => {
    const settled = isSettled(marks[i.id]);
    return (
      <button
        key={i.id}
        type="button"
        className={`ob-r ob-tk${settled ? " is-settled" : ""}`}
        onClick={() => onOpen(i.id)}
        title={`${i.sub || i.name} · open for links, timeline and scans`}
      >
        <span className="ob-name">
          <i className={`ob-flag${isFlagged(i) ? " is-on" : ""}`} title={i.ticket?.flagged || "no flag"}>
            {isFlagged(i) ? "⚑" : ""}
          </i>
          <b className="ob-date">{i.ticket?.date ? md(i.ticket.date) : ""}</b>
          <span className="ob-where">
            {i.name.replace(/ — (\d+) in a (\d+)/, " · $1/$2").replace(/ \((\w{3} \d+[^)]*)\)$/, "")}
          </span>
          {marks[i.id] ? <em className={`dbt-mark is-${marks[i.id].status}`}>{marks[i.id].status}</em> : null}
        </span>
        <span />
        <span className="num">{i.amount === null ? "?" : usd(i.amount)}</span>
      </button>
    );
  };
  return (
    <section className="sk-group tone-owed skm-sec ob-box ob-renew">
      <header className="sk-ghead skm-head">
        <div className="skm-titles">
          <h2 className="sk-hl">MD tickets · to renew the registration</h2>
          <p className="sk-sec">
            {reg ? `${reg.vehicle} · ` : ""}
            {c.flags} flags on the {flagList ? md(flagList) : "latest"} MVA list · sources checked {md(file.asOf)}
          </p>
        </div>
        <div className="skm-fig">
          <b>{unk(c.total, c.unknown)}</b>
          <span className="sk-cap">to renew</span>
        </div>
      </header>
      <div className="sk-gbody skm-body">
        <ol className="ob-steps" aria-label="How to pay, in order">
          <li><b>Baltimore City</b><a href="https://pay.baltimorecity.gov" target="_blank" rel="noopener noreferrer">pay.baltimorecity.gov</a><span>Search the plate, pay each citation. The city lifts its MVA hold only once every city ticket is paid.</span></li>
          <li><b>Baltimore County</b><a href="https://www.violationinfo.com" target="_blank" rel="noopener noreferrer">ViolationInfo.com</a><span>Moved to Red and Speed – Verra; pay at the Cashier&rsquo;s Office if the basket won&rsquo;t take them.</span></li>
          <li><b>CCU</b><a href="https://ccuportal.md.gov" target="_blank" rel="noopener noreferrer">ccuportal.md.gov</a><span>Both accounts.</span></li>
          <li><b>MDTA</b><a href="https://www.driveezmd.com" target="_blank" rel="noopener noreferrer">DriveEzMD.com</a><span>Plate + ZIP.</span></li>
          <li className="is-wait"><b>Wait</b><span>A few business days: a flag only clears once that agency reports the payment.</span></li>
          <li><b>MVA flag fees</b><span>myMVA › Administrative Flags · {c.flags} fees.</span></li>
          <li className="is-last"><b>Renew</b><span>Registration renewal, last.</span></li>
        </ol>
        <div className="ob-t" role="table" aria-label="Needed to renew">
          <div className="ob-r ob-h" role="row">
            <span>Needed to renew</span>
            <span className="num">Tickets</span>
            <span className="num">Amount</span>
          </div>
          {groups(c.tickets, "renew")}
          <div className="ob-r ob-srow ob-line" role="row">
            <span className="ob-name">MVA flag fees · {c.flags} × {usd(FLAG_FEE)} (after the tickets post)</span>
            <span className="num">{c.flags}</span>
            <span className="num">
              <b>{usd(c.mva)}</b>
            </span>
          </div>
          {c.fee.map((i) => (
            <button key={i.id} type="button" className="ob-r ob-srow ob-line" onClick={() => onOpen(i.id)}>
              <span className="ob-name">Registration renewal fee (last)</span>
              <span className="num">—</span>
              <span className="num">
                <b>{i.amount === null ? "?" : usd(i.amount)}</b>
              </span>
            </button>
          ))}
          <div className="ob-r ob-foot" role="row">
            <span>Total to renew</span>
            <span className="num">{c.tickets.length}</span>
            <span className="num">
              <b>{unk(c.total, c.unknown)}</b>
            </span>
          </div>
          {c.rest.length ? (
            <>
              <div className="ob-r ob-h ob-divide" role="row">
                <span>Not needed to renew · not on the MVA flag list</span>
                <span className="num">{c.rest.length}</span>
                <span className="num">{usd(c.restSum)}</span>
              </div>
              {groups(c.rest, "rest")}
            </>
          ) : null}
        </div>
        {letters}
      </div>
    </section>
  );
}

// ─────────────────────────── part 2 ───────────────────────────

export type OwedLine = {
  recurring?: boolean;
  key: string;
  name: string;
  amount?: number;
  cell?: Cell;
  date?: string;
  note?: string;
  itemId?: string;
  done?: boolean;
  unverified?: boolean;
  /** The old row-only key (marks saved before 2026-11-16); honored only when one line has it. */
  legacyKey?: string;
  /** Always the old row-only key, for links saved before the column was added */
  rowKey?: string;
  /** A pay-later provider line (Klarna…): opens that provider's pop-out */
  provider?: string;
  /** The sheet's own figure when an amount found on Life Hub (a letter) overrides it */
  sheetAmount?: number;
  /** Payments on this line marked paid (ticked in the pop-out or paid in the to-pay list), already taken off `amount` */
  paidOff?: number;
};
/** Sum of a line's own payments marked paid: ticked in its pop-out (`p.paid`) or paid in the ledger / to-pay list. */
export const paidOnFinding = (f: Finding | undefined, paidAt: Record<string, string>) =>
  (f?.payments || []).reduce((s, p) => s + (p.paid || paidAt[findingDueKey(p)] ? Number(p.amount) || 0 : 0), 0);
const rowsOf = (t?: Table | null) =>
  (t?.rows || []).filter((r) => r.some((c) => c.text.trim()));
const lineSum = (xs: OwedLine[]) =>
  xs
    .filter((x) => !x.done && !x.unverified)
    .reduce((s, x) => s + (x.amount || 0), 0);

export function outstandingParts(
  model: MoneyModel | null,
  file: DebtFile | null,
  marks: DebtMarks,
  monthDues: BillDue[],
  paidAt: Record<string, string>,
  owedDone: OwedDone = {},
) {
  const nc = (re: RegExp) =>
    model?.nonCredit.find((t) => re.test(t.title)) || null;
  const item = (i: DebtItem): OwedLine => lessPaid({
    key: i.id,
    name: i.name,
    amount: i.amount ?? undefined,
    itemId: i.id,
    note: i.status,
    date: i.due,
    done: isSettled(marks[i.id]),
    unverified: i.unverified,
  });
  const sheetLine = (
    r: Cell[],
    name: number,
    amt: number,
    note?: number,
    date?: number,
  ): OwedLine => lessPaid(withFound({
    // Tab + row + first column: the sheet keeps tables side by side, so row alone isn't unique.
    key: `${r[0].tab}:${r[0].r}:${r[0].c}`,
    legacyKey: `${r[0].tab}:${r[0].r}`,
    rowKey: `${r[0].tab}:${r[0].r}`,
    name: r[name]?.text.trim() || "",
    cell: r[amt],
    amount: amountOf(r[amt]?.text || ""),
    note: note !== undefined ? r[note]?.text : undefined,
    date:
      date !== undefined && r[date]?.text
        ? parseSheetDate(r[date].text)
        : undefined,
    done:
      r.some((c) => c.struck) ||
      (note !== undefined && /complete|paid/i.test(r[note]?.text || "")),
  }));
  // An amount found on Life Hub (e.g. the letter's balance) wins over the sheet's figure; the sheet isn't touched.
  const found = loadFindings();
  function withFound(l: OwedLine): OwedLine {
    const f = findingOf(found, l.key);
    if (!f || f.amount === undefined || f.amount === null || f.amount === l.amount) return l;
    return { ...l, sheetAmount: l.amount, amount: f.amount, cell: undefined };
  }
  // Owed = that amount minus every payment on the line marked paid (now and going forward).
  function lessPaid(l: OwedLine): OwedLine {
    const off = paidOnFinding(findingOf(found, l.key), paidAt);
    if (!off || l.amount === undefined) return l;
    return { ...l, paidOff: off, amount: Math.max(0, Math.round((l.amount - off) * 100) / 100), cell: undefined };
  }
  const plDues = monthDues
    .filter(
      (d) =>
        d.bill.kind === "paylater" && !isLedgerPaid(d, paidAt) && !d.skipped,
    )
    .sort((a, b) => a.due.localeCompare(b.due));

  // Owed = open Full Ledger payments (the sheet's Sum cells also count paid rows).
  const plOwed = payLaterOwed(model, paidAt);
  const payLater: OwedLine[] = rowsOf(model?.paylaterSums).map((r) => {
    const prov = r[0].text.replace(/\s*sum$/i, "").trim();
    const next = plDues.find((d) =>
      `${d.bill.nameBeforeLabel ?? d.bill.name} ${d.bill.notes || ""}`
        .toLowerCase()
        .includes(prov.toLowerCase()),
    );
    return {
      ...sheetLine(r, 0, 1),
      cell: undefined,
      amount: plOwed.get(metaName(prov)) ?? 0,
      name: prov,
      provider: prov,
      date: next?.due,
      note: next ? `next ${money(next.bill.amount)}` : undefined,
    };
  });
  // A cash advance paid on Life Hub (Ledger / Month view) is done here too, not only when struck in the sheet.
  const moneySlug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "x";
  const cashAdv: OwedLine[] = rowsOf(model?.cashAdvances).map((r) => {
    const l = sheetLine(r, 1, 2, undefined, 0);
    const id = `money:cash:${moneySlug(l.name)}:${l.date || moneySlug(r[0]?.text || "nodate")}`;
    const labelled = { ...l, name: advanceLabel("cash", l.name) || l.name };
    return paidAt[id] ? { ...labelled, done: true } : labelled;
  });
  // Separate draws from the advance log share the same repayment keys as To Pay.
  const loggedDues = applyBillEdits(findingPaymentDues(found, new Set(), new Date(), 365000, 365000, true), loadBillEdits());
  for (const f of Object.values(found)) {
    if (!f || f.gone || !f.cashAdvance || !f.payments?.[0]) continue;
    const key = findingDueKey(f.payments[0]);
    const due = loggedDues.find(d => d.key === key);
    if (due) cashAdv.push({key:f.key, name:f.name || "Advance", amount:due.bill.amount, date:due.due, done:Boolean(paidAt[key])});
  }
  const liab = nc(/non.?car|liabilit/i);
  const advancesAll: OwedLine[] = rowsOf(liab)
    .filter((r) => !/t-?mobile/i.test(r.map((c) => c.text).join(" ")))
    .map((r) => sheetLine(r, 0, 3, 1));
  // Randy 2026-12-31: an old advance past due so long he marked it aged is a debt to fix (Debts), not a cash
  // advance that's late or overdue. The sheet row is untouched; the mark is a finding on the line's key.
  const isAged = (l: OwedLine) => Boolean(findingOf(found, l.key)?.aged) && !l.done;
  const agedLines: OwedLine[] = [...cashAdv, ...advancesAll].filter(isAged).map((l) => ({
    ...l,
    name: /advance/i.test(l.name) ? l.name : `${l.name.trim()} cash advance`,
    note: "Aged · needs fixing",
    date: undefined,
  }));
  const advances = advancesAll.filter((l) => !isAged(l));
  for (let i = cashAdv.length - 1; i >= 0; i--) if (isAged(cashAdv[i])) cashAdv.splice(i, 1);

  const allLiab = (file?.items || []).filter((i) => i.group === "liability");
  // Randy 2026-12-04: unpaid balances he asked to keep as liabilities (overdue Flex rent, past-due Progressive) are Debts,
  // not pay laters.
  const liabItems = allLiab.filter((i) => !i.paylater);
  const taxes: OwedLine[] = [
    ...liabItems.filter((i) => !i.project && !/t-?mobile/i.test(i.name)).map(item),
    ...rowsOf(nc(/regulat/i))
      .filter((r) => !/tax/i.test(r[0].text))
      .map((r) => sheetLine(r, 0, 3, 1)),
  ];
  // Personal = things Randy wants done (repairs, projects). Debts = money owed to someone (T-Mobile, Beacon Repay,
  // overdue Flex, past-due Progressive). The sheet's "Reg Renewal ?" row is dropped: the renewal fee ($120) is in the
  // MD renew list from the debt file.
  const personal: OwedLine[] = [
    ...rowsOf(nc(/repair/i)).map((r) => sheetLine(r, 0, 3, 1)),
    ...liabItems.filter((i) => i.project).map(item),
  ];
  const debts: OwedLine[] = [
    ...agedLines,
    ...liabItems.filter((i) => /t-?mobile/i.test(i.name)).map(item),
    ...allLiab.filter((i) => i.paylater).map(item),
    ...(file?.items || []).filter((i) => i.group === "behind" && KEEP_AS_LIABILITY.has(i.id)).map(item),
    ...rowsOf(model?.outstanding)
      .filter((r) => !/ticket|reg\w*\.?\s*renew/i.test(r[0].text))
      .map((r) => sheetLine(r, 0, 1, 2)),
  ];
  const projects = [...personal, ...debts];
  // Marked complete on Life Hub (recurring pay-later plans only for this month).
  const legacyCount = new Map<string, number>();
  for (const x of [...payLater, ...cashAdv, ...advances, ...taxes, ...projects])
    if (x.legacyKey) legacyCount.set(x.legacyKey, (legacyCount.get(x.legacyKey) || 0) + 1);
  const mark = (xs: OwedLine[], recurring = false) =>
    xs.map((x) => {
      const legacy = x.legacyKey && legacyCount.get(x.legacyKey) === 1 && owedDone[x.key] === undefined ? x.legacyKey : undefined;
      return {
        ...x,
        recurring,
        legacyKey: legacy,
        done: x.done || isOwedDone(owedDone, x.key) || (legacy ? isOwedDone(owedDone, legacy) : false),
      };
    });
  return {
    payLater: mark(payLater, true),
    cashAdv: mark(cashAdv),
    advances: mark(advances),
    aged: mark(agedLines),
    taxes: mark(taxes),
    projects: mark(projects),
    personal: mark(personal),
    debts: mark(debts),
    sum: lineSum,
  };
}

function OwedCol({
  tone,
  title,
  groups,
  cell,
  onOpen,
  paidAt = {},
  embedded = false,
}: {
  tone: string;
  title: string;
  groups: Array<[string, OwedLine[]]>;
  cell: CellView;
  onOpen: (id: string) => void;
  paidAt?: Record<string, string>;
  embedded?: boolean;
}) {
  const total = groups.reduce((s, [, xs]) => s + lineSum(xs), 0);
  const [pop, setPop] = useState<OwedLine | null>(null);
  const line = (x: OwedLine) => (
    <div key={x.key} className={`ob-line${x.done ? " is-settled" : ""}`}>
      {x.itemId ? (
        <button
          type="button"
          className="ob-line-name"
          onClick={() => onOpen(x.itemId!)}
          title={x.note}
        >
          <FinanceLabel id={`debt:${x.itemId}`} name={x.name} />
        </button>
      ) : (
        <button type="button" className="ob-line-name" title={x.provider ? "Open: owed, purchasing power, active plans" : x.note || "Open: amount, payments, letters"} onClick={() => (x.provider ? openPayLater(x.provider) : setPop(x))}>
          {x.name}
          <LineBadge fkey={x.key} paidAt={paidAt} />
        </button>
      )}
      <span className="num">{x.cell ? cell(x.cell, "—") : usd(x.amount)}</span>
      <small>
        {x.unverified
          ? "unverified · not counted"
          : x.date
            ? md(x.date)
            : x.done
              ? "done"
              : x.note && x.note.length < 22
                ? x.note
                : "—"}
      </small>
      {x.itemId ? (
        <span />
      ) : (
        <button
          type="button"
          className="sk-btn is-small ob-check"
          onClick={() => {
            setOwedDone(x.key, !x.done, x.recurring);
            if (x.done && x.legacyKey) setOwedDone(x.legacyKey, false);
          }}
          title={
            x.done
              ? "Put back on the list"
              : x.recurring
                ? "Paid for this month"
                : "Complete — takes it off the list"
          }
          aria-label={`${x.done ? "Reopen" : "Complete"} ${x.name}`}
        >
          {x.done ? "↩" : "✓"}
        </button>
      )}
    </div>
  );
  return (
    <section className={embedded ? "mb-ca-legacy" : `sk-group tone-${tone} skm-sec ob-col`}>
      {embedded ? null : <header className="sk-ghead skm-head">
        <div className="skm-titles">
          <h2 className="sk-hl">{title}</h2>
        </div>
        <div className="skm-fig">
          <b>{usd(total)}</b>
        </div>
      </header>}
      <div className="sk-gbody skm-body">
        {groups.map(([label, xs]) =>
          xs.length ? (
            <div key={label} className="ob-grp">
              {groups.length > 1 ? (
                <h5>
                  {label} <span>{usd(lineSum(xs))}</span>
                </h5>
              ) : null}
              {xs.filter((x) => embedded || !x.done || x.itemId).map((x) => line(x))}
              {!embedded && xs.some((x) => x.done && !x.itemId) ? (
                <details className="ob-done">
                  <summary>
                    Done · {xs.filter((x) => x.done && !x.itemId).length}
                  </summary>
                  {xs.filter((x) => x.done && !x.itemId).map((x) => line(x))}
                </details>
              ) : null}
            </div>
          ) : null,
        )}
      </div>
      {pop ? <LinePop line={pop} paidAt={paidAt} close={() => setPop(null)} /> : null}
    </section>
  );
}

/** 📎 2 · next $75 11/30 — after a line's name when it has files or payments. */
function LineBadge({ fkey, paidAt }: { fkey: string; paidAt: Record<string, string> }) {
  const { files, next } = useExtrasBadge(fkey, paidAt);
  if (!files && !next) return null;
  return (
    <small className="ob-badge">
      {files ? `📎${files > 1 ? ` ${files}` : ""}` : ""}
      {files && next ? " · " : ""}
      {next ? `${usd(next.amount)} by ${md(next.due)}` : ""}
    </small>
  );
}

/** A Current liabilities line's own pop-out: amount (the sheet's or one found on a letter), payments, letters. */
function LinePop({ line, paidAt, close }: { line: OwedLine; paidAt: Record<string, string>; close: () => void }) {
  const store = useFindings();
  const f = findingOf(store, line.key);
  const sheet = line.sheetAmount ?? (f?.amount != null ? undefined : line.amount);
  // Owed = the letter's (or sheet's) amount minus every payment marked paid; recomputed live as payments are ticked.
  const base = f?.amount != null ? f.amount : line.amount === undefined ? undefined : line.amount + (line.paidOff || 0);
  const paid = paidOnFinding(f, paidAt);
  const now = base === undefined ? undefined : Math.max(0, Math.round((base - paid) * 100) / 100);
  const [amt, setAmt] = useState(f?.amount != null ? String(f.amount) : "");
  const saveAmt = () => {
    const n = Number(amt.replace(/[$,\s]/g, ""));
    setFinding(line.key, { label: line.name, amount: amt.trim() && Number.isFinite(n) ? n : undefined, checked: new Date().toLocaleDateString("en-CA") });
  };
  return (
    <Dialog label={line.name} onClose={close} className="sk-subpop ob-pop" backClassName="sk-subpop-back">
      <header className="sk-subpop-head">
        <Icon name="wallet" size={15} />
        <b className="sk-subpop-title">{line.name}</b>
        <button type="button" className="sk-btn is-small is-icon is-quiet" onClick={close} aria-label="Close">
          <Icon name="close" size={16} />
        </button>
      </header>
      <div className="ob-pop-amt">
        <b>{usd(now)}</b>
        <small>
          {line.sheetAmount !== undefined || (f?.amount != null && sheet !== undefined)
            ? `owed · sheet says ${usd(line.sheetAmount ?? sheet)}`
            : "owed · from your sheet"}
          {paid && base !== undefined ? ` · ${usd(base)} − ${usd(paid)} paid` : ""}
          {line.note ? ` · ${line.note}` : ""}
        </small>
      </div>
      <div className="sk-subpop-row">
        <label className="sk-subpop-field">
          <span className="sk-cap">Amount on the letter (blank = use the sheet)</span>
          <input inputMode="decimal" value={amt} onChange={(e) => setAmt(e.target.value)} onBlur={saveAmt} onKeyDown={(e) => e.key === "Enter" && saveAmt()} placeholder={line.sheetAmount !== undefined ? String(line.sheetAmount) : "Same as sheet"} aria-label="Amount found" />
        </label>
      </div>
      {f?.note ? <p className="sk-fd-hint">{f.note}</p> : null}
      <MoneyExtras fkey={line.key} label={line.name} paidAt={paidAt} />
    </Dialog>
  );
}

/**
 * Randy 2026-12-04: Debts · Personal · Taxes / Legal in the same collapsible format as the MD renew list:
 * one group row (chevron · name · count · amount), opening to item rows. Debt-file rows open the debt pop-out
 * (links, timeline, scans); sheet rows open their own pop-out (amount, payments, letters) and keep the ✓ complete.
 */
function OwedBox({
  groups,
  cell,
  onOpen,
  paidAt,
}: {
  groups: Array<[string, string, OwedLine[]]>;
  cell: CellView;
  onOpen: (id: string) => void;
  paidAt: Record<string, string>;
}) {
  const [open, setOpenState] = useState<Record<string, boolean>>(() => readSaved(OPEN_KEY, {}));
  const toggle = (id: string) => {
    const next = { ...open, [id]: !open[id] };
    setOpenState(next);
    writeSaved(OPEN_KEY, next);
  };
  const [pop, setPop] = useState<OwedLine | null>(null);
  const live = (xs: OwedLine[]) => xs.filter((x) => !x.done && !x.unverified);
  const total = groups.reduce((n, [, , xs]) => n + lineSum(xs), 0);
  const count = groups.reduce((n, [, , xs]) => n + live(xs).length, 0);
  const row = (x: OwedLine) => (
    <div key={x.key} className={`ob-r ob-tk ob-owed-row${x.done ? " is-settled" : ""}`} role="row">
      <button
        type="button"
        className="ob-name ob-owed-open"
        onClick={() => (x.itemId ? onOpen(x.itemId) : setPop(x))}
        title={x.itemId ? `${x.note || x.name} · open for links, timeline and scans` : x.note || "Open: amount, payments, letters"}
      >
        <b className="ob-date">{x.date ? md(x.date) : ""}</b>
        <span className="ob-where">{x.itemId ? <FinanceLabel id={`debt:${x.itemId}`} name={x.name} /> : x.name}</span>
        {x.unverified ? <em className="dbt-mark">unverified · not counted</em> : null}
        {x.itemId ? null : <LineBadge fkey={x.key} paidAt={paidAt} />}
      </button>
      {x.itemId ? (
        <span />
      ) : (
        <button
          type="button"
          className="sk-btn is-small ob-check"
          onClick={() => {
            setOwedDone(x.key, !x.done, x.recurring);
            if (x.done && x.legacyKey) setOwedDone(x.legacyKey, false);
          }}
          title={x.done ? "Put back on the list" : "Complete — takes it off the list"}
          aria-label={`${x.done ? "Reopen" : "Complete"} ${x.name}`}
        >
          {x.done ? "↩" : "✓"}
        </button>
      )}
      <span className="num">{x.cell ? cell(x.cell, "—") : usd(x.amount)}</span>
    </div>
  );
  return (
    <section className="sk-group tone-shop skm-sec ob-box ob-renew ob-owed">
      <header className="sk-ghead skm-head">
        <div className="skm-titles">
          <h2 className="sk-hl">Debts, personal and taxes</h2>
          <p className="sk-sec">Pay laters and cash advances are in Outgoing.</p>
        </div>
        <div className="skm-fig">
          <b>{usd(total)}</b>
          <span className="sk-cap">{count} open</span>
        </div>
      </header>
      <div className="sk-gbody skm-body">
        <div className="ob-t" role="table" aria-label="Debts, personal and taxes">
          <div className="ob-r ob-h" role="row">
            <span>Group</span>
            <span className="num">Items</span>
            <span className="num">Amount</span>
          </div>
          {groups.map(([id, label, xs]) => {
            if (!xs.length) return null;
            const gid = `owed:${id}`;
            const isOpen = Boolean(open[gid]);
            const sorted = [...xs].sort((a, b) => Number(Boolean(a.done)) - Number(Boolean(b.done)));
            return (
              <div key={gid} className={`ob-src${isOpen ? " is-open" : ""}`}>
                <button type="button" className="ob-r ob-srow" role="row" aria-expanded={isOpen} onClick={() => toggle(gid)}>
                  <span className="ob-name">
                    <Icon name="chevron" className="ob-chev" />
                    {label}
                  </span>
                  <span className="num">{live(xs).length}</span>
                  <span className="num">
                    <b>{usd(lineSum(xs))}</b>
                  </span>
                </button>
                {isOpen ? <div className="ob-tickets">{sorted.map(row)}</div> : null}
              </div>
            );
          })}
          <div className="ob-r ob-foot" role="row">
            <span>Total</span>
            <span className="num">{count}</span>
            <span className="num">
              <b>{usd(total)}</b>
            </span>
          </div>
        </div>
      </div>
      {pop ? <LinePop line={pop} paidAt={paidAt} close={() => setPop(null)} /> : null}
    </section>
  );
}

export function CashAdvanceSection({cashAdv, advances, aged = [], paidAt, cell, onOpen}: {
  cashAdv: OwedLine[]; advances: OwedLine[]; aged?: OwedLine[]; paidAt: Record<string,string>; cell: CellView; onOpen: (id:string)=>void;
}) {
  const lines=[...cashAdv,...advances].filter(l=>!l.key.startsWith("cash-advance:"));
  return <CashAdvanceAccounts paidAt={paidAt} legacy={lines.map(l=>({key:l.key,name:l.name,amount:l.amount ?? undefined,due:l.date,done:l.done,unverified:l.unverified}))}
    aged={aged.filter(l=>!l.done).map(l=>({key:l.key,name:l.name,amount:l.amount ?? undefined}))}
    renderLegacy={keys=><OwedCol embedded tone="card" title="Existing advances" cell={cell} onOpen={onOpen} paidAt={paidAt} groups={[["Existing advances",lines.filter(l=>keys.includes(l.key))]]}/>} />;
}

export function OutstandingView({
  file,
  marks,
  onOpen,
  onLetter,
  model,
  monthDues,
  paidAt,
  cell,
}: {
  file: DebtFile;
  marks: DebtMarks;
  onOpen: (id: string) => void;
  onLetter: (id: string) => void;
  model: MoneyModel | null;
  monthDues: BillDue[];
  paidAt: Record<string, string>;
  cell: CellView;
}) {
  const owedDone = useOwedDone();
  useFindings(); // re-render when a payment is ticked or a letter amount saved: owed lines read the findings
  const parts = outstandingParts(
    model,
    file,
    marks,
    monthDues,
    paidAt,
    owedDone,
  );
  return (
    <div className="mny-stack">
      <RenewList
        file={file}
        marks={marks}
        onOpen={onOpen}
        letters={
          <>
          {file.letters.length ? (
            <div className="dbt-letters ob-letters">
              <small>Letters:</small>
              {[...file.letters]
                .sort((a, b) => b.date.localeCompare(a.date))
                .map((l) => (
                  <button
                    key={l.id}
                    type="button"
                    className="dbt-letter"
                    onClick={() => onLetter(l.id)}
                  >
                    <b>{md(l.date)}</b>{" "}
                    {l.from
                      .replace("MD Central Collection Unit", "CCU")
                      .replace("MVA Administrative Flag Unit", "MVA")}{" "}
                    <em>{usd(l.total)}</em>
                  </button>
                ))}
            </div>
          ) : null}
          </>
        }
      />
      <TicketBox
        title="Out-of-state tickets"
        tone="sub"
        kind="oos"
        sources={oosSources(file)}
        marks={marks}
        onOpen={onOpen}
        head="None block the MD registration. DC can boot a car with 2+ unpaid."
      />
      <OwedBox
        cell={cell}
        onOpen={onOpen}
        paidAt={paidAt}
        groups={[
          ["debts", "Debts", parts.debts],
          ["personal", "Personal", parts.personal],
          ["taxes", "Taxes / Legal", parts.taxes],
        ]}
      />
    </div>
  );
}
