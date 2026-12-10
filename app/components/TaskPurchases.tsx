"use client";

import { useState } from "react";
import { addOwnItem, ownItems, removeFinding, setFinding, useFindings, type Finding } from "../../lib/finFindings";
import { useRowMenu, type RowMenuItem } from "./RowMenu";
import { openResearch } from "../../lib/research";

const usd = (n?: number | null) =>
  typeof n === "number" ? `$${n.toLocaleString(undefined, { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 })}` : "";

/**
 * Money › Spend › Purchases › Task-based: things bought for one task or focus (a repair kit for the
 * Power Beats fix…), not wants, needs or restock. Made from a sub-task's 🛒 in the focus / task pop-out;
 * ticking Bought here checks it off there too (same item), and the reverse.
 */
export function useTaskPurchases() {
  const store = useFindings();
  const all = ownItems(store).filter((f) => f.buy && !f.wish);
  return { open: all.filter((f) => !f.paid), bought: all.filter((f) => f.paid) };
}

/** Which Life Hub list a kept purchase sits on: To buy (the middle lane), Needs or Wants (the right lane). */
export type WishKind = NonNullable<Finding["wish"]>;
const WISH_NAME: Record<WishKind, string> = { buy: "To buy", need: "Needs", want: "Wants" };

/** Purchases kept on Life Hub (own: items with `wish`): To buy, Needs, Wants. */
export function useWishItems() {
  const store = useFindings();
  const all = ownItems(store).filter((f) => f.wish);
  return { buy: all.filter((f) => f.wish === "buy"), need: all.filter((f) => f.wish === "need"), want: all.filter((f) => f.wish === "want") };
}

/**
 * Purchases kept on Life Hub, one list: To buy, Needs or Wants. Same rows as the sheet's lists
 * (circle · item · cost · ⋯). ⋯ moves an item to To buy, or to the other of Needs / Wants.
 */
export function WishList({ kind, items, hideInput = false, onOpenItem }: { kind: WishKind; items: Finding[]; hideInput?: boolean; onOpenItem?: (f: Finding) => void }) {
  const [name, setName] = useState("");
  const open = items.filter((f) => !f.paid);
  const bought = items.filter((f) => f.paid);
  const moveTo = (f: Finding, k: WishKind): RowMenuItem => ({ label: `Move to ${WISH_NAME[k]}`, onSelect: () => setFinding(f.key, { wish: k }) });
  const other: WishKind = kind === "need" ? "want" : "need";
  const move = (f: Finding): RowMenuItem[] => (kind === "buy" ? [moveTo(f, "need"), moveTo(f, "want")] : [moveTo(f, "buy"), moveTo(f, other)]);
  const add = () => {
    if (!name.trim()) return;
    addOwnItem(name, { buy: true, wish: kind });
    setName("");
  };
  if (hideInput && !open.length && !bought.length) return null;
  return (
    <div className="tp tp-wish">
      {open.length ? <ul className="shop-list">{open.map((f) => <LhShopRow key={f.key} f={f} extra={move(f)} onOpenItem={onOpenItem} />)}</ul> : null}
      {hideInput ? null : (
        <form className="tp-add" onSubmit={(e) => { e.preventDefault(); add(); }}>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder={`＋ Add to ${WISH_NAME[kind]} (on Life Hub)`} aria-label={`Add to ${WISH_NAME[kind]}`} />
          {name.trim() ? <button type="submit" className="sk-btn is-small">Add</button> : null}
        </form>
      )}
      {bought.length ? (
        <details className="tp-done">
          <summary>{bought.length} bought</summary>
          <ul className="shop-list">{bought.map((f) => <LhShopRow key={f.key} f={f} onOpenItem={onOpenItem} />)}</ul>
        </details>
      ) : null}
    </div>
  );
}

/**
 * A Life Hub need / want / task purchase, laid out exactly like the sheet's shopping rows:
 * Bought circle · item (+ where / task) · cost · ⋯ (details, cost & where, move, delete). Right-click / long-press too.
 */
export function LhShopRow({ f, extra = [], onOpenItem }: { f: Finding; extra?: RowMenuItem[]; onOpenItem?: (f: Finding) => void }) {
  const [editing, setEditing] = useState(false);
  const [amt, setAmt] = useState(f.amount != null ? String(f.amount) : "");
  const [where, setWhere] = useState(f.where || "");
  const name = f.name || "Untitled";
  const sub = f.wish ? `Money › Shopping › ${WISH_NAME[f.wish]}` : `Task purchase${f.task ? ` · ${f.task}` : ""}`;
  const toggle = () => setFinding(f.key, { paid: !f.paid });
  const research = () => openResearch(f.rkey || f.key, name, sub);
  const openEdit = () => (onOpenItem ? onOpenItem(f) : setEditing((v) => !v));
  const { bind, menu, open } = useRowMenu(() => [
    { label: f.paid ? "Not bought — undo" : "Bought — tick it off", onSelect: toggle },
    { label: "Edit details…", onSelect: openEdit },
    { label: "Notes & price research", onSelect: research },
    ...extra,
    { label: "Delete", danger: true, onSelect: () => { if (window.confirm(`Delete ${name}?`)) removeFinding(f.key); } },
  ], name);
  const saveAmt = () => {
    const n = Number(amt.replace(/[^0-9.]/g, ""));
    setFinding(f.key, { amount: amt.trim() && Number.isFinite(n) ? n : null });
  };
  const fullTitle = f.where ? `${name} — ${f.where}` : name;
  return (
    <li className={`shop-row${f.paid ? " is-struck" : ""}`} {...bind}>
      <button type="button" className="shop-check" role="checkbox" aria-checked={Boolean(f.paid)} aria-label={`Bought: ${name}`} title={f.paid ? "Bought — tap to undo" : "Mark bought"} onClick={toggle} />
      <div className="shop-main" title={fullTitle}>
        <button type="button" className="shop-name shop-name-btn" title={fullTitle} onClick={onOpenItem ? () => onOpenItem(f) : research}>{name}</button>
        {f.where ? <span className="shop-sub">{f.where}</span> : null}
      </div>
      {f.amount != null ? <span className="shop-amt">{usd(f.amount)}</span> : <button type="button" className="shop-amt is-rough shop-amt-add" onClick={openEdit}>+ cost</button>}
      <button type="button" className="shop-more" aria-haspopup="menu" aria-label={`More for ${name}`} title="More (or right-click / long-press the row)" onClick={(e) => open(e.currentTarget)}>⋯</button>
      {editing ? (
        <div className="shop-edit" onContextMenu={(e) => e.stopPropagation()}>
          <label><span>Cost</span><input inputMode="decimal" placeholder="$" value={amt} onChange={(e) => setAmt(e.target.value)} onBlur={saveAmt} aria-label={`Cost of ${name}`} /></label>
          <label><span>Where</span><input placeholder="Store / link" value={where} onChange={(e) => setWhere(e.target.value)} onBlur={() => setFinding(f.key, { where: where.trim() || undefined })} aria-label={`Where to buy ${name}`} /></label>
          <button type="button" className="sk-btn is-small" onClick={() => { saveAmt(); setEditing(false); }}>Done</button>
        </div>
      ) : null}
      {menu}
    </li>
  );
}

export function TaskPurchaseList({ items }: { items: Finding[] }) {
  const groups = new Map<string, Finding[]>();
  for (const f of items) {
    const k = f.task || "Other tasks";
    groups.set(k, [...(groups.get(k) || []), f]);
  }
  if (!items.length) return <p className="mny-empty">Nothing yet. In a task or focus pop-out, tap 🛒 on a sub-task to add it here.</p>;
  return (
    <div className="tp">
      {[...groups].map(([task, list]) => (
        <div key={task} className="tp-group">
          <div className="tp-task">
            <span>🛒 {task}</span>
            <b>{usd(list.reduce((s, f) => s + (f.amount || 0), 0))}</b>
          </div>
          <ul className="shop-list">
            {list.map((f) => (
              <LhShopRow key={f.key} f={f} />
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}
