"use client";

import { payTag } from "../../lib/payTag";
import { FinanceLabel } from "./FinanceDrawer";

/**
 * Money page boards from Randy's 2026-10-22 drawings: the pinned header dashboard, the Week board
 * (week strip + fixed Overdue / Upcoming boxes beside the balancing sheet), Accounts (bank boxes,
 * eBay / Poshmark with item-level sales, compact table), the credit card and loan tables, and the
 * "Pay from" picker. Sheet numbers come from lib/money.ts; what the sheet has no column for (APR, card
 * fees, loan terms, sales, pay-from) lives in lib/moneyMeta.ts.
 */

import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";
import {
  amountOf,
  cardSummaries,
  MONEY_KINDS,
  parseSheetDate,
  type Cell,
  type MoneyModel,
} from "../../lib/money";
import {
  addDays,
  dayKey,
  fromDayKey,
  money,
  startOfDay,
  type BillDue,
} from "../../lib/schedule";
import {
  mondayOf,
  paySrc,
  NO_ACCT,
  updatePick,
  useBalancePicks,
} from "../../lib/balancePicks";
import {
  metaName,
  monthlyCarry,
  removeMeta,
  setMeta,
  useMoneyMeta,
  type MetaEntry,
} from "../../lib/moneyMeta";
import { KNOWN_CARD_LIMITS } from "../../lib/moneyMethods";
import { isOverdue } from "../../lib/billEdits";
import { minOnlyPlan, monthYear } from "./CardPayoff";
import { hubCardPrefix, loadExtraCards, type ExtraCard } from "../../lib/extraCards";
import { loadLifeSubs, updateLifeSub, type LifeSub } from "../../lib/lifeSubs";
import { isLedgerPaid, ledgerMonthRows } from "../../lib/moneyLedger";
import { MenuRow } from "./RowMenu";
import { Icon } from "../sticker/Icon";
import { ListHead } from "../sticker/kit";
import { useFold } from "./Collapsible";
import { readSaved, writeSaved } from "../../lib/storage";

export type CellView = (c: Cell | undefined, placeholder?: string) => ReactNode;
type Get = (key: string) => MetaEntry | undefined;

const num = (c?: Cell) => amountOf(c?.text || "");
const usd = (n?: number) => (n === undefined ? "—" : money(n));
const pct = (n?: number) => (n === undefined ? "—" : `${Math.round(n)}%`);
const md = (k?: string) =>
  k
    ? fromDayKey(k).toLocaleDateString([], { month: "short", day: "numeric" })
    : "—";
const sumOf = (xs: Array<number | undefined>) =>
  xs.reduce<number>((s, x) => s + (x || 0), 0);
/** Loose name match: one name starts with the other (Cap 1 S ↔ Cap 1 Sec), closest length wins. */
export function nearest<T>(
  name: string,
  list: T[],
  nameOf: (x: T) => string,
): T | undefined {
  const k = metaName(name);
  if (!k) return undefined;
  return list
    .filter((x) => {
      const o = metaName(nameOf(x));
      return o && (o === k || o.startsWith(k) || k.startsWith(o));
    })
    .sort(
      (a, b) =>
        Math.abs(metaName(nameOf(a)).length - k.length) -
        Math.abs(metaName(nameOf(b)).length - k.length),
    )[0];
}
const isPaid = (d: BillDue, paidAt: Record<string, string>) =>
  isLedgerPaid(d, paidAt) || Boolean(d.skipped);

// ─────────────────────────── shared bits ───────────────────────────

function Box({
  tone,
  title,
  figure,
  figureLabel,
  hint,
  className = "",
  inline,
  children,
}: {
  tone: string;
  title: ReactNode;
  figure?: ReactNode;
  figureLabel?: string;
  hint?: string;
  className?: string;
  /** One-line head: "Overdue · $680.65 · 4 not paid" (week board). */
  inline?: boolean;
  children: ReactNode;
}) {
  if (inline)
    return (
      <section className={`sk-group tone-${tone} skm-sec is-inline ${className}`}>
        <header className="sk-ghead skm-head skm-head-inline">
          <h2 className="sk-hl">
            {title}
            {figure !== undefined ? <> · <b>{figure}</b></> : null}
            {figureLabel ? <span className="sk-cap"> · {figureLabel}</span> : null}
          </h2>
        </header>
        <div className="sk-gbody skm-body">{children}</div>
      </section>
    );
  return (
    <section className={`sk-group tone-${tone} skm-sec ${className}`}>
      <header className="sk-ghead skm-head">
        <div className="skm-titles">
          <h2 className="sk-hl">{title}</h2>
          {hint ? <p className="sk-sec">{hint}</p> : null}
        </div>
        {figure !== undefined ? (
          <div className="skm-fig">
            <b>{figure}</b>
            {figureLabel ? <span className="sk-cap">{figureLabel}</span> : null}
          </div>
        ) : null}
      </header>
      <div className="sk-gbody skm-body">{children}</div>
    </section>
  );
}

/** A number typed on Life Hub (not the sheet): click to edit, Enter or leave to save, empty clears. */
export function MetaNum({
  id,
  field,
  value,
  placeholder = "add",
  prefix = "",
  suffix = "",
  title,
}: {
  id: string;
  field: "apr" | "fee" | "principal" | "paymentsLeft" | "amount" | "bal";
  value?: number;
  placeholder?: string;
  prefix?: string;
  suffix?: string;
  title?: string;
}) {
  const [edit, setEdit] = useState(false);
  const [text, setText] = useState("");
  if (edit) {
    const done = (keep: boolean) => {
      setEdit(false);
      if (!keep) return;
      const n =
        text.trim() === "" ? undefined : Number(text.replace(/[$,%\s]/g, ""));
      if (n === undefined || Number.isFinite(n)) setMeta(id, { [field]: n });
    };
    return (
      <input
        className="mb-in"
        autoFocus
        inputMode="decimal"
        value={text}
        aria-label={title || field}
        onChange={(e) => setText(e.target.value)}
        onBlur={() => done(true)}
        onKeyDown={(e) => {
          if (e.key === "Enter") done(true);
          if (e.key === "Escape") done(false);
        }}
      />
    );
  }
  return (
    <button
      type="button"
      className={`mb-meta${value === undefined ? " is-empty" : ""}`}
      title={
        title
          ? `${title} — typed on Life Hub, not in the sheet`
          : "Typed on Life Hub, not in the sheet"
      }
      onClick={() => {
        setText(value === undefined ? "" : String(value));
        setEdit(true);
      }}
    >
      {value === undefined
        ? `+ ${placeholder}`
        : `${prefix}${value.toLocaleString("en-US", { maximumFractionDigits: 2 })}${suffix}`}
    </button>
  );
}

function PaidMark({
  d,
  paidAt,
}: {
  d?: BillDue;
  paidAt: Record<string, string>;
}) {
  if (!d) return <span className="mb-dim">—</span>;
  if (isPaid(d, paidAt)) return <span className="mb-ok">✓ paid</span>;
  return (
    <span className={d.days < 0 ? "mb-late" : "mb-dim"}>
      {d.days < 0 ? "not yet · late" : "not yet"}
    </span>
  );
}

// ─────────────────────────── accounts ───────────────────────────

export type BankRow = {
  name: string;
  label: string;
  now?: number;
  pend?: number;
  sav?: number;
  nowCell?: Cell;
  pendCell?: Cell;
  resale?: "ebay" | "posh";
};

/** The balancing list's accounts (Chase, BofA, Ally, eBay, Poshmark…) + Debit Accounts not on it. */
export function bankRows(model: MoneyModel): BankRow[] {
  const t = model.balancing;
  const pendCol = t ? t.header.findIndex((h) => /^pend/i.test(h)) : -1;
  const debit = (model.accounts?.rows || []).filter((r) => r[0]?.text.trim());
  const out: BankRow[] = (t?.rows || [])
    .filter(
      (r) =>
        r[0]?.text.trim() &&
        !/^(cash on hand|balanced cash|total)/i.test(r[0].text),
    )
    .map((r) => {
      const name = r[0].text.trim();
      const d = debit.find((x) => metaName(x[0].text) === metaName(name));
      const resale = /ebay/i.test(name)
        ? "ebay"
        : /posh/i.test(name)
          ? "posh"
          : undefined;
      return {
        name,
        label:
          resale === "ebay"
            ? "eBay"
            : resale === "posh"
              ? "Poshmark"
              : /^bofa$/i.test(name)
                ? "BofA"
                : name.replace(/\s*\(pend\)\s*/i, ""),
        now: num(r[1]),
        nowCell: r[1],
        pend: pendCol >= 0 ? num(r[pendCol]) : undefined,
        pendCell: pendCol >= 0 ? r[pendCol] : undefined,
        sav: d ? num(d[2]) : undefined,
        resale,
      };
    });
  for (const d of debit) {
    if (out.some((o) => metaName(o.name) === metaName(d[0].text))) continue;
    out.push({
      name: d[0].text.trim(),
      label: d[0].text.trim().replace(/\s+/g, " "),
      now: num(d[1]),
      nowCell: d[1],
      sav: num(d[2]),
    });
  }
  return out;
}

/** When Life Hub last saw each balance change (the sheet keeps no per-account date). */
function useBalanceSeen(rows: BankRow[], get: Get) {
  const sig = rows
    .map((r) => `${r.name}:${r.now ?? ""}:${r.pend ?? ""}`)
    .join("|");
  useEffect(() => {
    for (const r of rows) {
      const k = `bal:${metaName(r.name)}`;
      const cur = r.now ?? 0;
      const prev = get(k);
      if (!prev) setMeta(k, { amount: cur, state: "avail", name: "first" });
      else if (prev.amount !== cur)
        setMeta(k, { amount: cur, name: undefined });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig]);
  return (r: BankRow) => {
    const e = get(`bal:${metaName(r.name)}`);
    if (!e) return "";
    return e.name === "first"
      ? "no change seen yet"
      : `changed ${new Date(e.at).toLocaleDateString([], { month: "short", day: "numeric" })}`;
  };
}

/** When Life Hub last saw each card's balance or limit change. */
function useCardSeen(cards: CardRow[], get: Get) {
  const sig = cards.map(c => `${c.name}:${c.bal ?? ''}:${c.avail ?? ''}`).join('|');
  useEffect(() => {
    for (const c of cards) {
      const k = `cbal:${metaName(c.name)}`;
      const cur = c.bal ?? 0;
      const prev = get(k);
      if (!prev) setMeta(k, { amount: cur, state: 'avail', name: 'first' });
      else if (prev.amount !== cur) setMeta(k, { amount: cur, name: undefined });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig]);
}

type Sale = MetaEntry & { id: string };
function useSales(): Sale[] {
  const { meta } = useMoneyMeta();
  return Object.entries(meta)
    .filter(([k, v]) => k.startsWith("sale:") && !v.gone)
    .map(([k, v]) => ({ ...v, id: k }))
    .sort((a, b) =>
      a.state === b.state
        ? (a.availOn || "").localeCompare(b.availOn || "")
        : a.state === "pend"
          ? -1
          : 1,
    );
}

function SaleAdd({ platform }: { platform: "ebay" | "posh" }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [amount, setAmount] = useState("");
  const [state, setState] = useState<"pend" | "avail">("pend");
  const [availOn, setAvailOn] = useState("");
  if (!open) {
    return (
      <button
        type="button"
        className="sk-btn is-small mb-add"
        onClick={() => setOpen(true)}
      >
        + Add a sale
      </button>
    );
  }
  const n = Number(amount.replace(/[$,\s]/g, ""));
  return (
    <form
      className="mb-sale-form"
      onSubmit={(e) => {
        e.preventDefault();
        if (!name.trim() || !Number.isFinite(n)) return;
        setMeta(`sale:${Date.now().toString(36)}`, {
          platform,
          name: name.trim(),
          amount: n,
          state,
          availOn: availOn || undefined,
        });
        setOpen(false);
        setName("");
        setAmount("");
        setAvailOn("");
      }}
    >
      <input
        placeholder="Item (BBC hoodie)"
        value={name}
        onChange={(e) => setName(e.target.value)}
        aria-label="Item"
        autoFocus
      />
      <input
        placeholder="$"
        inputMode="decimal"
        value={amount}
        onChange={(e) => setAmount(e.target.value)}
        aria-label="Amount"
      />
      <select
        value={state}
        onChange={(e) => setState(e.target.value as "pend" | "avail")}
        aria-label="Pending or available"
      >
        <option value="pend">Pending</option>
        <option value="avail">Available</option>
      </select>
      <input
        type="date"
        value={availOn}
        onChange={(e) => setAvailOn(e.target.value)}
        aria-label="Est. available on"
        title="Est. available on"
      />
      <button type="submit" className="sk-btn is-small">
        Add
      </button>
      <button
        type="button"
        className="sk-btn is-small"
        onClick={() => setOpen(false)}
      >
        Cancel
      </button>
    </form>
  );
}

function ResaleBox({ row, sales }: { row: BankRow; sales: Sale[] }) {
  const mine = sales.filter((s) => s.platform === row.resale);
  const itemPend = sumOf(
    mine.filter((s) => s.state === "pend").map((s) => s.amount),
  );
  const itemAvail = sumOf(
    mine.filter((s) => s.state === "avail").map((s) => s.amount),
  );
  return (
    <section
      className={`sk-group skm-acct tone-${row.resale === "ebay" ? "card" : "shop"}`}
    >
      <header className="sk-ghead skm-head">
        <h3 className="sk-hl">{row.label}</h3>
      </header>
      <div className="sk-gbody skm-body">
        <DashSums
          sums={[
            ["Avail", usd(row.now ?? 0)],
            ["Pend", usd(row.pend ?? 0)],
            ["Both", usd((row.now || 0) + (row.pend || 0))],
          ]}
        />
        <ul className="skm-sales">
          {mine.map((s) => (
            <li key={s.id} className={`is-${s.state}`}>
              <span className="skm-sale-name">{s.name}</span>
              <button
                type="button"
                className={`skm-pill is-${s.state}`}
                title="Switch pending / available"
                onClick={() =>
                  setMeta(s.id, {
                    state: s.state === "pend" ? "avail" : "pend",
                  })
                }
              >
                {s.state === "pend" ? "pending" : "available"}
              </button>
              <small>
                {s.state === "pend"
                  ? s.availOn
                    ? `est. avail ${md(s.availOn)}`
                    : "no date"
                  : ""}
              </small>
              <b>{usd(s.amount)}</b>
              <button
                type="button"
                className="mb-x"
                aria-label={`Remove ${s.name}`}
                onClick={() => removeMeta(s.id)}
              >
                ✕
              </button>
            </li>
          ))}
          {!mine.length ? (
            <li className="mb-dim">
              No sales listed yet — add each one to see what’s pending vs
              available.
            </li>
          ) : null}
        </ul>
        {mine.length ? (
          <p className="mb-dim mb-check">
            Items: {usd(itemPend)} pending · {usd(itemAvail)} available
            {row.pend !== undefined && Math.abs(itemPend - row.pend) > 0.5
              ? ` · sheet says ${usd(row.pend)} pending`
              : ""}
          </p>
        ) : null}
        <SaleAdd platform={row.resale as "ebay" | "posh"} />
      </div>
    </section>
  );
}

export function AccountsBoard({
  model,
  cell,
}: {
  model: MoneyModel;
  cell: CellView;
}) {
  const { get } = useMoneyMeta();
  const rows = bankRows(model);
  const seen = useBalanceSeen(rows, get);
  const sales = useSales();
  const banks = rows.filter((r) => !r.resale);
  const resale = rows.filter((r) => r.resale);
  const synced = new Date(model.refreshedAt).toLocaleString([], {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
  const totNow = sumOf(rows.map((r) => r.now));
  const totPend = sumOf(rows.map((r) => r.pend));
  return (
    <div className="mny-stack">
      <div className="skm-acct-row">
        {banks.map((r) => (
          <section key={r.name} className="sk-group skm-acct tone-cash">
            <header className="sk-ghead skm-head">
              <h3 className="sk-hl">{r.label}</h3>
              <span className="skm-now">{cell(r.nowCell, "$0")}</span>
            </header>
            <div className="sk-gbody skm-body">
              <small className="sk-cap">
                {seen(r) || `sheet ${synced}`}
                {r.pend ? ` · ${usd(r.pend)} pending` : ""}
                {r.sav !== undefined ? ` · savings ${usd(r.sav)}` : ""}
              </small>
            </div>
          </section>
        ))}
      </div>
      <div className="skm-acct-row is-two">
        {resale.map((r) => (
          <ResaleBox key={r.name} row={r} sales={sales} />
        ))}
      </div>
      <Box
        tone="cash"
        title="Quick look"
        figure={usd(totNow + totPend)}
        figureLabel="avail + pending"
      >
        <table className="mb-table">
          <thead>
            <tr>
              <th>Account</th>
              <th className="num">Avail</th>
              <th className="num">Pend</th>
              <th className="num">Both</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.name}>
                <td>{r.label}</td>
                <td className="num">{cell(r.nowCell, "$0")}</td>
                <td className="num">
                  {r.pendCell ? cell(r.pendCell, "—") : "—"}
                </td>
                <td className="num">{usd((r.now || 0) + (r.pend || 0))}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <td>Sum</td>
              <td className="num">{usd(totNow)}</td>
              <td className="num">{usd(totPend)}</td>
              <td className="num">{usd(totNow + totPend)}</td>
            </tr>
          </tfoot>
        </table>
      </Box>
    </div>
  );
}

// ─────────────────────────── cards & loans ───────────────────────────

/** Cards whose issuer charges a monthly fee on top of interest (Randy will type the amounts). */
const FEE_CARDS = /milestone|indigo|destiny/i;

export type CardRow = {
  name: string;
  key: string;
  bal?: number;
  avail?: number;
  limit?: number;
  util?: number;
  min?: number;
  due?: BillDue;
  apr?: number;
  fee?: number;
  carry?: number;
  /** Added on Life Hub (not in the sheet) */
  hub?: ExtraCard;
  /** The sheet gives this card no due date (one can be typed on Life Hub) */
  noSheetDue?: boolean;
};

export function cardRows(
  model: MoneyModel,
  monthDues: BillDue[],
  get: Get,
): CardRow[] {
  // This month's card payments, crossed-off ones too (struck in the sheet = paid).
  const cardDues = ledgerMonthRows(monthDues, model.items, new Date()).filter(
    (d) => d.bill.kind === "card",
  );
  const sums = cardSummaries(model);
  // Each payment belongs to the one card its name is closest to (Cap 1 S → Cap 1 Sec, not Cap 1 Savor).
  const hubDue = (name: string) => cardDues.find((d) => d.key.startsWith(hubCardPrefix(name)));
  const sheetDues = cardDues.filter((d) => !d.key.startsWith("money:hubcard:"));
  const ownerOf = (d: BillDue) => nearest(d.bill.nameBeforeLabel ?? d.bill.name, sums, (x) => x.name);
  const sheetNames = new Set(sums.map((c) => metaName(c.name)));
  const extra: CardRow[] = loadExtraCards()
    .filter((c) => !c.removed && !sheetNames.has(metaName(c.name)))
    .map((c) => {
      const key = `card:${metaName(c.name)}`;
      const m = get(key);
      const bal = c.balance;
      return {
        name: c.name,
        key,
        bal,
        avail: c.limit !== undefined ? c.limit - (bal || 0) : undefined,
        limit: c.limit,
        util: c.limit ? ((bal || 0) / c.limit) * 100 : undefined,
        min: c.min,
        due: hubDue(c.name),
        apr: m?.apr,
        fee: c.fee ?? m?.fee,
        carry: monthlyCarry(bal || 0, m?.apr),
        hub: c,
      };
    });
  return [...sums.map((c) => {
    const bal = num(c.balance);
    const avail = num(c.available);
    const knownLimit = num(c.limit) ?? KNOWN_CARD_LIMITS[metaName(c.name)];
    const limit =
      knownLimit !== undefined && knownLimit > 0
        ? knownLimit
        : avail !== undefined && bal !== undefined
          ? bal + avail
          : undefined;
    const key = `card:${metaName(c.name)}`;
    const m = get(key);
    const day = c.minDate?.text ? parseSheetDate(c.minDate.text) : undefined;
    const due =
      sheetDues.find((d) => ownerOf(d) === c) ||
      hubDue(c.name) ||
      (day
        ? sheetDues.find(
            (d) =>
              !ownerOf(d) &&
              (d.orig || d.due) === day &&
              d.bill.amount === num(c.min),
          )
        : undefined);
    return {
      name: c.name.replace(/\s+/g, " "),
      key,
      bal,
      avail,
      limit,
      util: limit ? ((bal || 0) / limit) * 100 : undefined,
      min: num(c.min),
      due,
      apr: m?.apr,
      fee: m?.fee,
      carry: monthlyCarry(bal || 0, m?.apr),
      noSheetDue: !c.minDate?.text?.trim(),
    };
  }), ...extra];
}

function MinPayoff({ row, paid }: { row: CardRow; paid: boolean }) {
  const { get } = useMoneyMeta();
  if (!row.bal || row.bal <= 0) return <span className="mb-dim">—</span>;
  const plan = minOnlyPlan(row, get(row.key), paid);
  if (!plan) return <span className="mb-dim">no minimum</span>;
  if (plan.neverPays && !plan.hit0)
    return (
      <span className="mb-late" title="The minimum doesn't cover interest + fees">
        never
      </span>
    );
  return (
    <span title={plan.hit0 ? `${plan.hit0.n} payments` : undefined}>
      {plan.hit0 ? monthYear(plan.hit0.date) : "—"}
      {row.apr === undefined ? <small className="mb-dim"> (no APR)</small> : null}
    </span>
  );
}

export function CardsTable({
  model,
  monthDues,
  paidAt,
  onOpen,
}: {
  model: MoneyModel;
  monthDues: BillDue[];
  paidAt: Record<string, string>;
  onOpen?: (name: string) => void;
}) {
  const { get } = useMoneyMeta();
  const rows = cardRows(model, monthDues, get);
  const lim = sumOf(rows.filter((r) => r.limit).map((r) => r.limit));
  const balLim = sumOf(rows.filter((r) => r.limit).map((r) => r.bal));
  const carry = sumOf(rows.map((r) => r.carry));
  const fees = sumOf(rows.map((r) => r.fee));
  const noApr = rows.filter((r) => r.bal && r.apr === undefined).length;
  return (
    <div className="mb-scroll">
      <table className="mb-table mb-cards">
        <thead>
          <tr>
            <th>Card</th>
            <th className="num">Balance</th>
            <th className="num col-apr" title="APR % (typed on Life Hub)">
              APR
            </th>
            <th
              className="num col-int"
              title="Interest this month at the APR on the current balance"
            >
              Interest/mo
            </th>
            <th
              className="num col-fee"
              title="Extra monthly fee (Milestone, Indigo, Destiny)"
            >
              Fee
            </th>
            <th
              className="num col-carry"
              title="What the card costs each month right now: interest + fee"
            >
              Carry/mo
            </th>
            <th className="col-payoff" title="Paying only the minimum, no new purchases: when it reaches $0">
              Min-only payoff
            </th>
            <th className="num">Avail</th>
            <th className="num">Util</th>
            <th>Due</th>
            <th>Status</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.key}>
              <td>
                {onOpen ? (
                  <button
                    type="button"
                    className="mny-item-link"
                    onClick={() => onOpen(r.name)}
                    title="Card details"
                  >
                    <FinanceLabel id={r.key} name={r.name} />
                  </button>
                ) : (
                  r.name
                )}
              </td>
              <td className="num">{usd(r.bal)}</td>
              <td className="num col-apr">
                <MetaNum
                  id={r.key}
                  field="apr"
                  value={r.apr}
                  placeholder="APR"
                  suffix="%"
                  title={`${r.name} APR`}
                />
              </td>
              <td className="num col-int">
                {r.carry !== undefined ? (
                  usd(r.carry)
                ) : (
                  <span className="mb-dim">—</span>
                )}
              </td>
              <td className="num col-fee">
                {FEE_CARDS.test(r.name) || r.fee !== undefined ? (
                  <MetaNum
                    id={r.key}
                    field="fee"
                    value={r.fee}
                    placeholder="fee"
                    prefix="$"
                    title={`${r.name} monthly fee`}
                  />
                ) : (
                  <span className="mb-dim">—</span>
                )}
              </td>
              <td className="num col-carry">
                {r.carry !== undefined || r.fee ? (
                  <b>{usd((r.carry || 0) + (r.fee || 0))}</b>
                ) : (
                  <span className="mb-dim">—</span>
                )}
              </td>
              <td className="col-payoff">
                <MinPayoff row={r} paid={!!r.due && isPaid(r.due, paidAt)} />
              </td>
              <td className="num">{usd(r.avail)}</td>
              <td
                className={`num${r.util !== undefined && r.util >= 90 ? " mb-late" : ""}`}
              >
                {pct(r.util)}
              </td>
              <td>
                {r.due ? md(r.due.due) : "—"}
                {r.min ? (
                  <small className="mb-dim"> · {usd(r.min)}</small>
                ) : null}
              </td>
              <td>
                <PaidMark d={r.due} paidAt={paidAt} />
              </td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <td>Totals</td>
            <td className="num">{usd(sumOf(rows.map((r) => r.bal)))}</td>
            <td className="col-apr" />
            <td className="num col-int">
              {noApr === rows.filter((r) => r.bal).length ? "—" : usd(carry)}
            </td>
            <td className="num col-fee">{fees ? usd(fees) : "—"}</td>
            <td className="num col-carry">{carry + fees ? usd(carry + fees) : "—"}</td>
            <td className="col-payoff" />
            <td className="num">{usd(sumOf(rows.map((r) => r.avail)))}</td>
            <td
              className="num"
              title="Balance ÷ limit over cards with a known limit"
            >
              {lim ? pct((balLim / lim) * 100) : "—"}
            </td>
            <td colSpan={2} className="mb-dim">
              {noApr
                ? `${noApr} without an APR yet`
                : `${usd(carry + fees)} a month to carry`}
            </td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

export type LoanRow = {
  name: string;
  what: string;
  key: string;
  balCell?: Cell;
  bal?: number;
  principal?: number;
  paymentsLeft?: number;
  closed?: boolean;
  due?: BillDue;
  payment?: number;
  /** Added on Life Hub (not in the sheet's credit accounts) */
  hub?: LifeSub;
};

export function loanRows(
  model: MoneyModel,
  monthDues: BillDue[],
  get: Get,
): LoanRow[] {
  const bills = ledgerMonthRows(monthDues, model.items, new Date()).filter(
    (d) => (d.bill.kind || "bill") === "bill",
  );
  const sheet = (model.creditAccounts?.rows || []).filter((r) => r[0]?.text.trim());
  const sheetNames = new Set(sheet.map((r) => metaName(r[0].text)));
  const hub: LoanRow[] = loadLifeSubs()
    .filter((x) => !x.removed && x.kind === "loan" && !sheetNames.has(metaName(x.name)))
    .map((x) => {
      const key = `loan:${metaName(x.name)}`;
      const m = get(key);
      return {
        name: x.name,
        what: x.note || "added on Life Hub",
        key,
        bal: m?.bal,
        principal: m?.principal,
        paymentsLeft: m?.paymentsLeft,
        closed: m?.closed,
        due: bills.find((d) => d.key.startsWith(`money:lhsub:${x.id}:`)),
        payment: x.amount,
        hub: x,
      };
    });
  return [...sheet
    .map((r) => {
      const name = r[0].text.trim();
      const key = `loan:${metaName(name)}`;
      const m = get(key);
      const due = nearest(name, bills, (d) => d.bill.nameBeforeLabel ?? d.bill.name);
      return {
        name,
        what: r[1]?.text || "",
        key,
        balCell: r[2],
        bal: num(r[2]),
        principal: m?.principal,
        paymentsLeft: m?.paymentsLeft,
        closed: m?.closed,
        due,
        payment: due?.bill.amount ?? num(r[4]),
      };
    }), ...hub];
}

export function LoansTable({
  model,
  monthDues,
  paidAt,
  cell,
  onOpen,
}: {
  model: MoneyModel;
  monthDues: BillDue[];
  paidAt: Record<string, string>;
  cell: CellView;
  onOpen?: (name: string) => void;
}) {
  const { get } = useMoneyMeta();
  const rows = loanRows(model, monthDues, get);
  const groups: Array<[string, LoanRow[]]> = [
    ["Active", rows.filter((r) => !r.closed)],
    ["Closed", rows.filter((r) => r.closed)],
  ];
  return (
    <div className="mb-scroll">
      <table className="mb-table mb-loans">
        <thead>
          <tr>
            <th>Account</th>
            <th className="num" title="Balance left — the sheet's Bal cell">
              Balance left
            </th>
            <th className="num" title="Original amount (typed on Life Hub)">
              Principal
            </th>
            <th className="num">Payments left</th>
            <th className="num">% paid</th>
            <th>Due</th>
            <th>Paid this month</th>
            <th />
          </tr>
        </thead>
        {groups.map(([label, list]) =>
          list.length ? (
            <tbody key={label}>
              <tr className="mb-grp">
                <td colSpan={8}>
                  {label} · {list.length} · {usd(sumOf(list.map((r) => r.bal)))}
                </td>
              </tr>
              {list.map((r) => (
                <tr key={r.key} className={r.closed ? "is-closed" : ""}>
                  <td>
                    {onOpen ? (
                      <button
                        type="button"
                        className="mny-item-link"
                        onClick={() => onOpen(r.name)}
                        title="Loan details"
                      >
                        <FinanceLabel id={r.key} name={r.name} />
                      </button>
                    ) : (
                      r.name
                    )}{" "}
                    <small className="mb-dim">{r.what}</small>
                  </td>
                  <td className="num">
                    {r.hub ? (
                      <MetaNum id={r.key} field="bal" value={r.bal} placeholder="balance" prefix="$" title={`${r.name} balance left`} />
                    ) : (
                      cell(r.balCell, "add")
                    )}
                  </td>
                  <td className="num">
                    <MetaNum
                      id={r.key}
                      field="principal"
                      value={r.principal}
                      placeholder="principal"
                      prefix="$"
                      title={`${r.name} original amount`}
                    />
                  </td>
                  <td className="num">
                    <MetaNum
                      id={r.key}
                      field="paymentsLeft"
                      value={r.paymentsLeft}
                      placeholder="count"
                      title={`${r.name} payments left`}
                    />
                  </td>
                  <td className="num">
                    {r.principal && r.bal !== undefined ? (
                      pct(((r.principal - r.bal) / r.principal) * 100)
                    ) : (
                      <span className="mb-dim">—</span>
                    )}
                  </td>
                  <td>
                    {r.due ? md(r.due.due) : "—"}
                    {r.payment ? (
                      <small className="mb-dim"> · {usd(r.payment)}</small>
                    ) : null}
                  </td>
                  <td>
                    {r.closed ? (
                      <span className="mb-dim">closed</span>
                    ) : (
                      <PaidMark d={r.due} paidAt={paidAt} />
                    )}
                  </td>
                  <td>
                    <button
                      type="button"
                      className="mb-x is-word"
                      onClick={() => {
                        setMeta(r.key, { closed: r.closed ? undefined : true });
                        if (r.hub) updateLifeSub(r.hub.id, { status: r.closed ? "active" : "cancelled" });
                      }}
                    >
                      {r.closed ? "reopen" : "closed?"}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          ) : null,
        )}
      </table>
    </div>
  );
}

// ─────────────────────────── week ───────────────────────────

function WeekLine({
  d,
  paidAt,
  onPaid,
  onOpen,
  onAdd,
  isAdded,
  cols,
}: {
  d: BillDue;
  paidAt: Record<string, string>;
  onPaid: (d: BillDue) => void;
  onOpen?: (key: string) => void;
  onAdd?: (key: string) => void;
  isAdded?: (key: string) => boolean;
  cols: "late" | "soon";
}) {
  const kind = d.bill.kind || "bill";
  const tag = payTag(d);
  return (
    <MenuRow
      as="li"
      className={`skw-line${d.bill.nonCritical ? " is-noncritical" : ""}${d.bill.priority ? " is-priority" : ""}`}
      style={{ ["--k" as string]: MONEY_KINDS[kind]?.color }}
      title={d.bill.name.trim()}
      items={[
        {
          label: "On the balancing sheet",
          on: true,
          hidden: !isAdded?.(d.key),
        },
        {
          label: "+ Add to balancing sheet",
          onSelect: () => onAdd?.(d.key),
          hidden: !onAdd || isAdded?.(d.key),
        },
        { label: "Details", onSelect: () => onOpen?.(d.key) },
      ]}
    >
      <button
        type="button"
        className="skw-name"
        onClick={() => onOpen?.(d.key)}
        title={MONEY_KINDS[kind]?.label}
      >
        <i className={`mny-kind is-${tag.tone}`}>{tag.label}</i>
        {d.bill.name.trim()}
      </button>
      <b className="num">
        {d.bill.amount !== undefined ? usd(d.bill.amount) : "?"}
      </b>
      <span>
        {cols === "late"
          ? md(d.due)
          : fromDayKey(d.due).toLocaleDateString([], {
              weekday: "short",
              day: "numeric",
            })}
      </span>
      <span className={d.bill.payBy ? "mb-late" : "mb-dim"}>
        {cols === "late"
          ? d.bill.payBy
            ? md(d.bill.payBy)
            : "—"
          : d.days === 0
            ? "today"
            : `${d.days}d`}
      </span>
      <button
        type="button"
        className="sk-btn is-small"
        onClick={() => onPaid(d)}
        disabled={Boolean(paidAt[d.key])}
      >
        Paid
      </button>
    </MenuRow>
  );
}

/** Finance tasks above Overdue on the week board, folded to one line when you want (remembered). */
function WeekTasks({ children }: { children: ReactNode }) {
  const [shut, toggle] = useFold("money-week-tasks");
  return (
    <section className="skw-tasks" aria-label="Finance tasks">
      <ListHead title="Finance tasks" shut={shut} onToggle={toggle} />
      {shut ? null : children}
    </section>
  );
}

export function WeekBoard({
  dues,
  monthDues,
  paidAt,
  onPaid,
  onOpen,
  onAdd,
  isAdded,
  tasks,
  children,
}: {
  /** Finance tasks card, shown first in the left column as a foldable list. */
  tasks?: ReactNode;
  dues: BillDue[];
  monthDues: BillDue[];
  paidAt: Record<string, string>;
  onPaid: (d: BillDue) => void;
  onOpen?: (key: string) => void;
  onAdd?: (key: string) => void;
  isAdded?: (key: string) => boolean;
  children: ReactNode;
}) {
  const today = startOfDay(new Date());
  const mon = mondayOf(today);
  const sunday = addDays(mon, 6);
  const all = [
    ...new Map([...monthDues, ...dues].map((d) => [d.key, d])).values(),
  ].filter((d) => !d.skipped && d.bill.kind !== "plan");
  // Priority first, non critical last, then oldest first.
  const rank = (d: BillDue) => (d.bill.priority ? 0 : d.bill.nonCritical ? 2 : 1);
  const overdue = dues
    .filter((d) => isOverdue(d) && !paidAt[d.key])
    .sort((a, b) => rank(a) - rank(b) || a.due.localeCompare(b.due));
  const open = dues
    .filter(
      (d) =>
        d.days >= 0 && !d.skipped && !paidAt[d.key] && d.bill.kind !== "plan",
    )
    .sort((a, b) => a.due.localeCompare(b.due));
  const thisWeek = open.filter((d) => fromDayKey(d.due) <= sunday);
  const nextWeek = open.filter(
    (d) =>
      fromDayKey(d.due) > sunday && fromDayKey(d.due) <= addDays(sunday, 7),
  );
  const days = Array.from({ length: 7 }, (_, i) => dayKey(addDays(mon, i)));
  const todayK = dayKey(today);
  const lateSum = sumOf(overdue.map((d) => d.bill.amount));
  return (
    <div className="mny-stack skw-wrap">
      <section className="sk-group tone-plan skw-strip-wrap">
        <div
          className="skw-strip"
          role="list"
          aria-label="This week, Monday to Sunday"
        >
          {days.map((k) => {
            const items = all.filter((d) => d.due === k);
            const left = sumOf(
              items.filter((d) => !isPaid(d, paidAt)).map((d) => d.bill.amount),
            );
            return (
              <div
                key={k}
                role="listitem"
                className={`skw-day${k === todayK ? " is-today" : ""}${k < todayK ? " is-past" : ""}`}
              >
                <div className="skw-dayhead">
                  <small>
                    {fromDayKey(k).toLocaleDateString([], { weekday: "short" })}
                  </small>
                  <b>{fromDayKey(k).getDate()}</b>
                </div>
                <ul>
                  {items.map((d) => (
                    <li
                      key={d.key}
                      className={isPaid(d, paidAt) ? "is-paid" : ""}
                      style={{
                        ["--k" as string]:
                          MONEY_KINDS[d.bill.kind || "bill"]?.color,
                      }}
                    >
                      <button type="button" onClick={() => onOpen?.(d.key)}>
                        <span>{d.bill.name.trim()}</span>
                        <b>
                          {d.bill.amount !== undefined
                            ? usd(d.bill.amount)
                            : "?"}
                        </b>
                      </button>
                    </li>
                  ))}
                </ul>
                {left ? (
                  <small className="skw-daysum">{usd(left)} left</small>
                ) : null}
              </div>
            );
          })}
        </div>
      </section>
      <div className="skw-grid">
        <div className="skw-left">
          {tasks ? <WeekTasks>{tasks}</WeekTasks> : null}
          {overdue.length ? (
            <Box
              tone="owed"
              title="Overdue"
              figure={usd(lateSum)}
              figureLabel={`${overdue.length} not paid`}
              className="skw-fixed"
              inline
            >
              <div className="skw-head is-late">
                <span>Bill</span>
                <span className="num">Amount</span>
                <span>Due</span>
                <span>Pay by</span>
                <span />
              </div>
              <ul className="skw-list">
                {overdue.map((d) => (
                  <WeekLine
                    key={d.key}
                    d={d}
                    paidAt={paidAt}
                    onPaid={onPaid}
                    onOpen={onOpen}
                    onAdd={onAdd}
                    isAdded={isAdded}
                    cols="late"
                  />
                ))}
              </ul>
            </Box>
          ) : null}
          <Box
            tone="due"
            title="Upcoming · this week"
            figure={usd(sumOf(thisWeek.map((d) => d.bill.amount)))}
            figureLabel={`${thisWeek.length} through Sun`}
            className="skw-fixed"
            inline
          >
            {onAdd && thisWeek.some((d) => !isAdded?.(d.key)) ? (
              <button
                type="button"
                className="sk-btn is-small"
                onClick={() =>
                  thisWeek
                    .filter((d) => !isAdded?.(d.key))
                    .forEach((d) => onAdd(d.key))
                }
              >
                + Add all to balancing sheet
              </button>
            ) : null}
            <div className="skw-head">
              <span>Bill</span>
              <span className="num">Amount</span>
              <span>Day</span>
              <span>In</span>
              <span />
            </div>
            <ul className="skw-list">
              {thisWeek.map((d) => (
                <WeekLine
                  key={d.key}
                  d={d}
                  paidAt={paidAt}
                  onPaid={onPaid}
                  onOpen={onOpen}
                  onAdd={onAdd}
                  isAdded={isAdded}
                  cols="soon"
                />
              ))}
              {!thisWeek.length ? (
                <li className="mb-dim">Nothing else due this week.</li>
              ) : null}
              {nextWeek.length ? (
                <li className="skw-div">
                  Next week · {usd(sumOf(nextWeek.map((d) => d.bill.amount)))}
                </li>
              ) : null}
              {nextWeek.map((d) => (
                <WeekLine
                  key={d.key}
                  d={d}
                  paidAt={paidAt}
                  onPaid={onPaid}
                  onOpen={onOpen}
                  onAdd={onAdd}
                  isAdded={isAdded}
                  cols="soon"
                />
              ))}
            </ul>
          </Box>
        </div>
        <div className="skw-right">{children}</div>
      </div>
    </div>
  );
}

// ─────────────────────────── pay from ───────────────────────────

const PAY_KINDS: Array<[string, string]> = [
  ["bill", "Bills"],
  ["card", "Card payments"],
  ["paylater", "Pay later"],
  ["cash", "Cash advances"],
  ["sub", "Subscriptions"],
];

/** Which account or card pays each bill, subscription and pay later — and what each one has to cover. */
export function PaySources({
  model,
  dues,
  monthDues,
  paidAt,
}: {
  model: MoneyModel;
  dues: BillDue[];
  monthDues: BillDue[];
  paidAt: Record<string, string>;
}) {
  const { get } = useMoneyMeta();
  const plan = useBalancePicks();
  const banks = bankRows(model).filter((r) => !r.resale);
  const cards = cardSummaries(model).map((c) => c.name.replace(/\s+/g, " "));
  const list = [
    ...new Map(
      [...dues.filter(isOverdue), ...monthDues].map((d) => [d.key, d]),
    ).values(),
  ]
    .filter(
      (d) =>
        !isPaid(d, paidAt) &&
        (d.days >= 0 || isOverdue(d)) &&
        d.bill.kind !== "plan",
    )
    .sort((a, b) => a.due.localeCompare(b.due));
  const fromOf = (d: BillDue) => {
    const src = paySrc(d.bill);
    const own = get(`from:${src}`)?.acct;
    if (own) return own === NO_ACCT ? "" : own;
    return plan.entries[d.key]?.acct || plan.remembered.get(src)?.acct || "";
  };
  const pick = (d: BillDue, acct: string) => {
    const src = paySrc(d.bill);
    setMeta(`from:${src}`, { acct: acct || NO_ACCT });
    // A bank account also becomes the balancing sheet's remembered account; a card leaves the bank alone.
    const bank = banks.find((b) => b.name === acct);
    updatePick(`src:${src}`, {
      mark: null,
      acct: bank ? bank.name : undefined,
    });
  };
  const totals = new Map<string, { n: number; sum: number; late: number }>();
  for (const d of list) {
    const k = fromOf(d) || "";
    const t = totals.get(k) || { n: 0, sum: 0, late: 0 };
    t.n += 1;
    t.sum += d.bill.amount || 0;
    if (d.days < 0) t.late += d.bill.amount || 0;
    totals.set(k, t);
  }
  const known = [...banks.map((b) => b.name), ...cards];
  // Misc (paid from more than one place) and any typed-in account get their own box too.
  const order = [...known, "Misc", ...[...totals.keys()].filter((k) => k && k !== "Misc" && !known.includes(k)), ""];
  const chips = order.filter((k) => totals.has(k));
  const label = (k: string) =>
    k ? banks.find((b) => b.name === k)?.label || k : "Not set";
  return (
    <div className="mny-stack">
      <div className="mb-src-sum">
        {chips.map((k) => {
          const t = totals.get(k)!;
          const bank = banks.find((b) => b.name === k);
          const short = bank && bank.now !== undefined && bank.now < t.sum;
          return (
            <div
              key={k || "none"}
              className={`mb-src-chip${k ? "" : " is-none"}${short ? " is-short" : ""}`}
            >
              <small>{label(k)}</small>
              <b>{usd(t.sum)}</b>
              <small>
                {t.n} due{t.late ? ` · ${usd(t.late)} late` : ""}
                {bank?.now !== undefined ? ` · has ${usd(bank.now)}` : ""}
              </small>
            </div>
          );
        })}
      </div>
      <div className="mb-src-cols">
        {PAY_KINDS.map(([kind, title]) => {
          const xs = list.filter((d) => (d.bill.kind || "bill") === kind);
          if (!xs.length) return null;
          return (
            <Box
              key={kind}
              tone={kind === "sub" ? "sub" : kind === "card" ? "card" : "due"}
              title={title}
              figure={usd(sumOf(xs.map((d) => d.bill.amount)))}
              inline
            >
              <ul className="mb-src-list">
                {xs.map((d) => (
                  <li key={d.key} className={d.days < 0 ? "is-late" : ""}>
                    <span className="mb-src-name">{d.bill.name.trim()}</span>
                    <small>
                      {d.days < 0 ? `late · ${md(d.due)}` : md(d.due)}
                    </small>
                    <b className="num">
                      {d.bill.amount !== undefined ? usd(d.bill.amount) : "?"}
                    </b>
                    <select
                      value={fromOf(d)}
                      onChange={(e) => pick(d, e.target.value)}
                      aria-label={`Pay ${d.bill.name} from`}
                    >
                      <option value="">Pay from…</option>
                      <option value="Misc">Misc (more than one)</option>
                      <optgroup label="Accounts">
                        {banks.map((b) => (
                          <option key={b.name} value={b.name}>
                            {b.label}
                          </option>
                        ))}
                      </optgroup>
                      <optgroup label="Cards">
                        {cards.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </optgroup>
                    </select>
                  </li>
                ))}
              </ul>
            </Box>
          );
        })}
      </div>
      <p className="mb-dim">
        The choice sticks to that bill / subscription for every month. Picking a
        bank account also sets it on the balancing sheet; a card keeps it off
        your bank accounts.
      </p>
    </div>
  );
}

// ─────────────────────────── header dashboard ───────────────────────────

export type DashCredit = {
  scores: Array<{ bureau: string; score?: number; date?: string }>;
  active: { n: number; sum: number };
  collections: { n: number; sum: number };
  closed: { n: number; sum: number };
};
export type DashOwed = Array<{
  label: string;
  sum: number;
  note?: string;
  go: string;
}>;

export function MoneyDash({
  model,
  overdue,
  monthPaid,
  monthCount,
  credit,
  owed,
  onGo,
  onOpenAccount,
  onOpenCard,
  top,
  tabs,
  paneSlot,
}: {
  /** Today pane: the tab line's slot (the dash drops its Money title row and puts its buttons there) */
  paneSlot?: HTMLElement | null;
  model: MoneyModel;
  overdue: BillDue[];
  monthPaid: number;
  monthCount: number;
  credit: DashCredit;
  owed: DashOwed;
  onGo: (where: string) => void;
  /** A row opens its entity's shared panel */
  onOpenAccount: (name: string) => void;
  onOpenCard: (name: string) => void;
  /** Sync line, buttons and save notes */
  top: ReactNode;
  /** The page's tab bar — pinned along with the dashboard so it stays reachable */
  tabs?: ReactNode;
}) {
  const { get } = useMoneyMeta();
  const rows = bankRows(model);
  const cards = cardRows(model, [], get);
  const seen = useBalanceSeen(rows, get);
  void seen;
  useCardSeen(cards, get);
  const [foldedCols, setFoldedCols] = useState<Record<string, boolean>>(() => readSaved<Record<string, boolean>>(DASH_FOLD_KEY, {}));
  const isFolded = (id: string) => Boolean(foldedCols[id]);
  // The whole box row folds to a small "Data" line; each box still folds on its own.
  const [allShut, setAllShut] = useState<boolean>(() => Boolean(readSaved<boolean>(DASH_FOLD_KEY + "-all", false)));
  const toggleAll = () => setAllShut(v => { writeSaved(DASH_FOLD_KEY + "-all", !v); return !v; });
  const fold = (id: string) => {
    setFoldedCols(prev => {
      const next = { ...prev, [id]: !prev[id] };
      writeSaved(DASH_FOLD_KEY, next);
      return next;
    });
  };
  // When the figures last changed on Life Hub's side of the sync (the sheet keeps no per-cell date).
  const stampFmt = (iso?: string) => (iso ? new Date(iso).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '');
  const latest = (keys: string[]) => {
    const ats = keys.map(k => get(k)).filter((e): e is MetaEntry => Boolean(e && e.name !== 'first')).map(e => e.at);
    return ats.length ? ats.reduce((a, b) => (b > a ? b : a)) : undefined;
  };
  const cashStamp = `updated ${stampFmt(latest(rows.map(r => `bal:${metaName(r.name)}`))) || `· sheet ${stampFmt(model.refreshedAt)}`}`;
  const cardStamp = `updated ${stampFmt(latest(cards.map(c => `cbal:${metaName(c.name)}`))) || `· sheet ${stampFmt(model.refreshedAt)}`}`;
  const savT = model.savings;
  const goals = (savT?.rows || [])
    .filter((r) => r[0]?.text.trim())
    .map((r) => r[0].text.replace(/\s*\(.*\)\s*/, "").trim());
  const savAccts = (savT?.header || [])
    .slice(1)
    .map((h, i) => ({ name: h.trim(), col: i + 1 }))
    .filter((a) => a.name);
  const savCell = (gi: number, col: number) =>
    num(savT?.rows.filter((r) => r[0]?.text.trim())[gi]?.[col]);
  // Only goals / accounts holding money get a grid column / row; empty ones are counted in the note.
  const goalIdx = goals
    .map((_, gi) => gi)
    .filter((gi) => savAccts.some((a) => savCell(gi, a.col)));
  const acctList = savAccts.filter((a) =>
    goals.some((_, gi) => savCell(gi, a.col)),
  );
  const emptyGoals = goals.filter((_, gi) => !goalIdx.includes(gi));
  const lateBy = (k: string) =>
    overdue.filter((d) => (d.bill.kind || "bill") === k);
  const lateBoxes: Array<[string, string, string]> = [
    ["bill", "Bills", "bills"],
    ["card", "Cards", "cards"],
    ["sub", "Subs", "subs"],
    ["paylater", "Pay later", "paylater"],
    ["cash", "Advances", "cash"],
  ];
  const monthLabel = new Date().toLocaleDateString([], { month: "long" });
  const colIds = ['cash-accounts', 'card-cards', 'save-savings', 'due-week', 'plan-credit', 'owed-owed'];
  const dashCols = colIds.map(id => (foldedCols[id] ? 'minmax(0, .5fr)' : 'minmax(0, 1fr)')).join(' ');
  const owedSum = sumOf(owed.map(o => o.sum));
  const cardLim = sumOf(cards.filter(c => c.limit).map(c => c.limit));
  const cardBal = sumOf(cards.filter(c => c.limit).map(c => c.bal));
  const paidPct = monthCount ? Math.round((monthPaid / monthCount) * 100) : undefined;
  return (
    <section className="skm-dash" aria-label="Money at a glance">
      {paneSlot === undefined ? (
        <div className="skm-dash-top">
          <h1 className="sk-large">Money</h1>
          {top}
        </div>
      ) : paneSlot ? createPortal(<span className="skm-slot-top">{top}</span>, paneSlot) : null}
      <button type="button" className={`skm-dash-all${allShut ? " is-shut" : ""}`} aria-expanded={!allShut} onClick={toggleAll} title={allShut ? "Show the balance boxes" : "Fold all the balance boxes"}>
        <Icon name={allShut ? "chevron" : "chevronDown"} size={11} />
        Data
      </button>
      {allShut ? null : (
      <div className="skm-dash-cols" style={{ '--dash-cols': dashCols } as CSSProperties}>
        <DashCol id="cash-accounts" title="Cash · pend" stamp={cashStamp} folded={isFolded("cash-accounts")} onFold={() => fold("cash-accounts")} tone="cash" go="accounts" onGo={onGo}>
          <div className="skm-grid is-3">
            <span />
            <small>avail</small>
            <small>pend</small>
            {rows.map((r) => (
              <DashRow
                key={r.name}
                onOpen={() => onOpenAccount(r.name)}
                label={<FinanceLabel id={`account:${metaName(r.name)}`} name={r.label} />}
              >
                <b>{usd(r.now ?? 0)}</b>
                <b className="is-pend">{r.pend ? usd(r.pend) : "·"}</b>
              </DashRow>
            ))}
          </div>
          <DashSums
            sums={[
              ["avail", usd(sumOf(rows.map((r) => r.now)))],
              ["pend", usd(sumOf(rows.map((r) => r.pend)))],
              [
                "both",
                usd(sumOf(rows.map((r) => (r.now || 0) + (r.pend || 0)))),
              ],
            ]}
          />
        </DashCol>
        <DashCol id="card-cards" title="Cards" stamp={cardStamp} folded={isFolded("card-cards")} onFold={() => fold("card-cards")} tone="card" go="cards" onGo={onGo}>
          <div className="skm-grid is-4">
            <span />
            <small>limit</small>
            <small>avail</small>
            <small>util</small>
            {cards.map((c) => (
              <DashRow
                key={c.key}
                onOpen={() => onOpenCard(c.name)}
                label={<FinanceLabel id={c.key} name={c.name.replace(/^cap(ital)?\s*1\s*/i, "C1 ")} />}
                title={c.name}
              >
                <b>{usd(c.limit)}</b>
                <b>{usd(c.avail)}</b>
                <b
                  className={
                    c.util !== undefined && c.util >= 90 ? "is-late" : ""
                  }
                >
                  {pct(c.util)}
                </b>
              </DashRow>
            ))}
          </div>
          <DashSums
            sums={[
              ["limit", usd(cardLim)],
              ["avail", usd(sumOf(cards.map((c) => c.avail)))],
              ["util", cardLim ? pct((cardBal / cardLim) * 100) : "—"],
            ]}
          />
        </DashCol>
        <DashCol id="save-savings" title="Savings" folded={isFolded("save-savings")} onFold={() => fold("save-savings")} tone="save" go="savings" onGo={onGo}>
          <div className="skm-grid" style={{ gridTemplateColumns: `minmax(0, 1fr) repeat(${goalIdx.length + 1}, minmax(0, 1fr))` }}>
            <span />
            {goalIdx.map((gi) => (
              <small key={gi} title={goals[gi]}>
                {goals[gi].replace(/savings?/i, "").trim() || goals[gi]}
              </small>
            ))}
            <small>sum</small>
            {acctList.map((a) => (
              <Frag key={a.name}>
                <span className="skm-gname">{a.name}</span>
                {goalIdx.map((gi) => (
                  <b key={gi}>
                    {savCell(gi, a.col) !== undefined
                      ? usd(savCell(gi, a.col))
                      : "·"}
                  </b>
                ))}
                <b>{usd(sumOf(goals.map((_, gi) => savCell(gi, a.col))))}</b>
              </Frag>
            ))}
          </div>
          {emptyGoals.length ? (
            <small className="skm-dim">Empty: {emptyGoals.join(", ")}</small>
          ) : null}
          <DashSums
            sums={[
              ...goalIdx.map(
                (gi) =>
                  [
                    goals[gi].replace(/savings?/i, "").trim() || goals[gi],
                    usd(sumOf(savAccts.map((a) => savCell(gi, a.col)))),
                  ] as [string, ReactNode],
              ),
              [
                "all",
                usd(
                  sumOf(
                    goals.flatMap((_, gi) =>
                      savAccts.map((a) => savCell(gi, a.col)),
                    ),
                  ),
                ),
              ],
            ]}
          />
        </DashCol>
        <DashCol id="due-week" title="Bills · routine" folded={isFolded("due-week")} onFold={() => fold("due-week")} tone="due" go="week" onGo={onGo}>
          <div className="mb-dc-big">
            <b>{paidPct !== undefined ? `${paidPct}%` : '—'}</b>
            <small>
              of {monthLabel} paid · {monthPaid} of {monthCount}
            </small>
            <i className="skm-bar" aria-hidden="true">
              <i style={{ width: `${paidPct || 0}%` }} />
            </i>
          </div>
          {overdue.length ? (
            <DashSums
              late
              sums={lateBoxes
                .filter(([k]) => lateBy(k).length)
                .map(
                  ([k, label]) =>
                    [
                      `Due ${label.toLowerCase()} · ${lateBy(k).length}`,
                      usd(sumOf(lateBy(k).map((d) => d.bill.amount))),
                    ] as [string, ReactNode],
                )}
            />
          ) : null}
        </DashCol>
        <DashCol id="plan-credit" title="Credit" folded={isFolded("plan-credit")} onFold={() => fold("plan-credit")} tone="plan" go="credit" onGo={onGo}>
          <div className="mb-dc-scores">
            {credit.scores.map(s => (
              <span key={s.bureau} className={`bu-${bureauKey(s.bureau)}`}>
                <small className="skm-bu">{s.bureau}</small>
                <b>{s.score ?? "—"}</b>
                <small>{s.date ? md(s.date) : ""}</small>
              </span>
            ))}
          </div>
          <div className="skm-grid is-cs">
            <span />
            <small>#</small>
            <small>sum</small>
            <span className="skm-gname">Active</span>
            <b>{credit.active.n}</b>
            <b>{usd(credit.active.sum)}</b>
            <span className="skm-gname">Collections</span>
            <b className="is-late">{credit.collections.n}</b>
            <b className="is-late">{usd(credit.collections.sum)}</b>
            <span className="skm-gname">Closed</span>
            <b>{credit.closed.n}</b>
            <b>{usd(credit.closed.sum)}</b>
          </div>
          <DashSums
            sums={[
              ["coll. + closed", credit.collections.n + credit.closed.n],
              ["amount", usd(credit.collections.sum + credit.closed.sum)],
            ]}
          />
        </DashCol>
        <DashCol id="owed-owed" title="Current liabilities" folded={isFolded("owed-owed")} onFold={() => fold("owed-owed")} tone="owed" go="owed" onGo={onGo}>
          <div className="skm-grid is-2">
            {owed.map(o => (
              <Frag key={o.label}>
                <span className="skm-gname" title={o.note}>
                  {o.label}
                </span>
                <b>{usd(o.sum)}</b>
              </Frag>
            ))}
          </div>
          <DashSums sums={[["total", usd(owedSum)]]} />
        </DashCol>
      </div>
      )}
      {tabs}
    </section>
  );
}

/** Bureau → short key ('ex' | 'eq' | 'tu'); the colors live in globals.css as .bu-ex / .bu-eq / .bu-tu. */
export function bureauKey(name: string): "ex" | "eq" | "tu" | "" {
  const n = name.toLowerCase();
  return n.startsWith("ex")
    ? "ex"
    : n.startsWith("eq")
      ? "eq"
      : n.startsWith("t")
        ? "tu"
        : "";
}

/** One dashboard row: name + figures in the parent grid, the whole row clicks through to its panel. */
function DashRow({
  label,
  title,
  onOpen,
  children,
}: {
  label: ReactNode;
  title?: string;
  onOpen: () => void;
  children: ReactNode;
}) {
  return (
    <div
      className="skm-grow"
      onClick={(e) => {
        e.stopPropagation();
        onOpen();
      }}
    >
      <button type="button" className="skm-glink" title={title || (typeof label === "string" ? label : undefined)}>
        {label}
      </button>
      {children}
    </div>
  );
}

/** The sum boxes under a column (the drawing's squares). `late` paints them as overdue. */
function DashSums({
  sums,
  late,
}: {
  sums: Array<[string, ReactNode]>;
  late?: boolean;
}) {
  return (
    <div className={`skm-sums${late ? " is-late" : ""}`}>
      {sums.map(([label, value]) => (
        <span key={label}>
          <small>{label}</small>
          <b>{value}</b>
        </span>
      ))}
    </div>
  );
}

const DASH_FOLD_KEY = 'lifehub-dash-folded';

function DashCol({ id, title, stamp, folded, onFold, tone, go, onGo, children }: { id: string; title: string; stamp?: string; folded: boolean; onFold: () => void; tone: string; go: string; onGo: (where: string) => void; children: ReactNode }) {
  return <div className={`sk-group tone-${tone} skm-dc${folded ? ' is-folded' : ''}`} role="button" tabIndex={0} aria-label={`${title}: open its tab`} onClick={() => onGo(go)} onKeyDown={e => {
    if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); onGo(go); }
  }}>
    <div className="sk-ghead skm-dc-head">
      <h3 className="sk-hl">{title}</h3>
      <button type="button" className="sk-link skm-dc-fold" aria-expanded={!folded} aria-label={`${folded ? 'Open' : 'Fold'} ${title}`} data-col={id} onClick={e => { e.stopPropagation(); onFold(); }}><Icon name="chevronDown" size={12} /></button>
    </div>
    {stamp ? <small className="skm-dc-stamp">{stamp}</small> : null}
    {folded ? null : <div className="sk-gbody skm-dc-body">{children}</div>}
  </div>;
}

function Frag({ children }: { children: ReactNode }) {
  return <>{children}</>;
}
