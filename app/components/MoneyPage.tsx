'use client';

import { hasSyncKey } from '../../lib/cloudSync';
import { LinkDevicePrompt } from './LinkDevicePrompt';
import { FinanceDrawer as Modal, FinanceLabel, FinanceName, FinanceType, useFinanceLabel } from './FinanceDrawer';
import { MoneyZoom } from './MoneyZoom';
import { TaskPurchaseList, WishList, useTaskPurchases, useWishItems, type WishKind } from './TaskPurchases';
import { addOwnItem, removeFinding, setFinding, type Finding } from '../../lib/finFindings';
import { SHEET_SAVE_FAILED, type PendingRow, type QueuedRow, type Save, type SaveOpts, type SheetQueue, type SheetSaveFailure } from '../../lib/sheetQueue';
import { GroceryNeedsBlock } from './GroceryNeeds';
import { openResearch, sheetBuyKey } from '../../lib/research';
import { useRowMenu, type RowMenuItem } from './RowMenu';
import { createPortal } from 'react-dom';
import { foldLabel, isFoldShut, saveFold, useMoneyFolds } from './moneyFolds';
import { createContext, Fragment, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { PayPlanner } from './PayPlanner';
import { debtOptions, purchaseAddEdits, purchaseDeleteEdits } from '../../lib/money';
import { PayLaterAdd } from './MoneyAddRows';
import { OPEN_PAYLATER_EVENT, openPayLater, requestOpenDebt, requestUnpayBill } from '../../lib/finLinks';
import { MoneySelector } from './MoneySelector';
import { isLedgerPaid, ledgerMonthRows } from '../../lib/moneyLedger';
import { DebtFile } from './DebtFile';
import { CardPayoff } from './CardPayoff';
import { billHistory } from '../../lib/billHistory';
import { AccountsBoard, CardsTable, LoansTable, MoneyDash, PaySources, WeekBoard, cardRows, loanRows, nearest, type CardRow, type CellView, type DashCredit } from './MoneyBoards';
import { cardSig, figsKey, freshLabel, freshPatches } from '../../lib/cardFresh';
import { CashAdvanceSection, outstandingParts, ticketTotals } from './OutstandingView';
import { AssetBlock, AssetPanel, AssetsBoard } from './AssetsBoard';
import { ASSETS, assetKey, loanSeenKey, type AssetId } from '../../lib/assets';
import { useOwedDone } from '../../lib/owedComplete';
import { metaName, setMeta, useMoneyMeta, type MetaEntry, type WantGroup } from '../../lib/moneyMeta';
import { payLaterOwed, payLaterOwedTotal } from '../../lib/payLaterOwed';
import { isSettled, owedOf } from '../../lib/debtFile';
import { bankRows, type LoanRow } from './MoneyBoards';
import { loanLog, loanLogKey, loanPayoff, requestLoanAdjust } from '../../lib/loanLog';
import type { LoanLogEntry } from '../../lib/moneyMeta';
import { UpdateFiguresButton } from './UpdateFigures';
import { BrandLogo, BrandMark } from './BrandLogo';
import { Icon } from '../sticker/Icon';
import { FetchRefreshLog, RefreshLinksCtx, type RefreshLinks } from './FetchRefreshLog';
import { DailyUpdatesLog } from './DailyUpdatesLog';
import { PaymentStatusControls } from './PaymentUpdates';
import { ListHead, PaneHeadContext } from '../sticker/kit';
import { useFold } from './Collapsible';
import { useDebtFile } from '../../lib/debtFile';
import { loggedScores, mergeScores } from '../../lib/creditScores';
import { CreditScoreChart } from './CreditScores';
import {
  amountOf,
  balanceTwin,
  cardSummaries,
  cardUtilization,
  MONEY_KINDS,
  parseSheetDate,
  sheetLink,
  type Cell,
  type CellEdit,
  type MoneyItem,
  type MoneyModel,
  type Table,
} from '../../lib/money';
import { Forecaster } from './Forecaster';
import { forecastCfg, useForecast } from '../../lib/forecaster';
import { addDays, dayKey, dayName, daysBetween, fromDayKey, money, startOfDay, startOfWeek, type BillDue } from '../../lib/schedule';
import { readSaved, writeSaved, STORAGE_KEYS } from '../../lib/storage';
import { billDisplayName, setBillDisplayName, billRuleKey, holdForPayBy, isEnded, loadBillDays, setBillEnd, isOverdue, loadBillEdits, useBillEdits } from '../../lib/billEdits';
import { deleteForGood, BillChangeForm, BillFlagsFields, BillPinButton, FlagBadges, billChangeText } from './BillControls';
import { addExtraCard, updateExtraCard, useExtraCards, type ExtraCard } from '../../lib/extraCards';
import { addLifeSub, loadLifeSubs, updateLifeSub, type LifeSub } from '../../lib/lifeSubs';
import { cancelSub, decideIcs, decisionOf, keepSub, markDeciding, nextRenewal } from '../../lib/subDeciding';
import { ArchivedSubs, DecideBanner, DecidingChip, saveDecideReminder } from './Deciding';
import { applyMoneyMethods, last4Of, withLast4 } from '../../lib/moneyMethods';
import { addCustomItem, METHOD_LABEL, mondayOf, setBalancePicks, setPickLanded, srcKey, paySrc, NO_ACCT, updatePick, useBalancePicks, type BalancePlan, type CustomItem, type PayMethod } from '../../lib/balancePicks';
import { addIncoming, incomingDues, updateIncoming, useIncoming, type Incoming, type IncomingDue } from '../../lib/incoming';
import { CoverRail, DueDeck, FigureTiles, MoneyDesignSwitch, MoneyGlance, NewAnswer, NewChips, NewMoneyTabs, NEW_TAB_IDS, coverText, dueBuckets, useMoneyDesign, type NewTabId } from './MoneyNew';
import { tint } from '../../lib/themeTint';

const ERRORS: Record<string, string> = {
  changed: 'That cell changed in the sheet since Life Hub last read it — showing the latest now. Try again if it still needs changing.',
  formula: 'That cell is a formula in the sheet, so Life Hub leaves it alone.',
  busy: 'Google was in the middle of a sync — try again in a few seconds.',
  locked: 'the change above it is still saving. Try again in a moment.',
  wrong_key: 'This browser isn’t linked to the backup yet, so it can’t save to the sheet.',
  not_configured: 'Saving to the sheet isn’t set up on the Worker yet.',
  'bad cell': 'The sheet connection needs its Balancing update before new line items can be saved.',
};

// ---------------------------------------------------------------------------
// Editable cell: click → input → Enter saves to the sheet (Esc cancels). Formulas are read-only.
// ---------------------------------------------------------------------------

/** onOpen: a double click opens the details instead (one click still edits). */
function EditCell({ cell, onSave, className = '', placeholder = '—', onOpen }: { cell?: Cell; onSave: Save; className?: string; placeholder?: string; onOpen?: () => void }) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const clickTimer = useRef<number | undefined>(undefined);
  useEffect(() => {
    if (editing) input.current?.select();
  }, [editing]);
  if (!cell) return <span className={`mcell is-empty ${className}`} />;
  const label = cell.text || placeholder;
  if (cell.formula) {
    return (
      <span
        className={`mcell is-formula${cell.struck ? ' is-struck' : ''}${onOpen ? ' is-open' : ''} ${className}`}
        title={onOpen ? 'Worked out by a formula in the sheet · double-click for details' : 'Worked out by a formula in the sheet'}
        onDoubleClick={onOpen}
      >
        {label}
      </span>
    );
  }
  if (editing) {
    const commit = async () => {
      const next = value.trim();
      if (next === cell.text) return setEditing(false);
      setBusy(true);
      await onSave([{ tab: cell.tab, r: cell.r, c: cell.c, expect: cell.text, value: next }]);
      setBusy(false);
      setEditing(false);
    };
    return (
      <input
        ref={input}
        className={`mcell-input ${className}`}
        value={value}
        disabled={busy}
        aria-label={`Edit ${cell.text || 'cell'}`}
        onChange={e => setValue(e.target.value)}
        onBlur={() => void commit()}
        onKeyDown={e => {
          if (e.key === 'Enter') void commit();
          if (e.key === 'Escape') setEditing(false);
        }}
      />
    );
  }
  return (
    <button
      type="button"
      className={`mcell is-edit${cell.text ? '' : ' is-blank'}${cell.struck ? ' is-struck' : ''} ${className}`}
      onClick={() => {
        const start = () => {
          setValue(cell.text);
          setEditing(true);
        };
        if (!onOpen) return start();
        // Wait a moment: a second click means "open the details", not "edit".
        window.clearTimeout(clickTimer.current);
        clickTimer.current = window.setTimeout(start, 240);
      }}
      onDoubleClick={() => {
        if (!onOpen) return;
        window.clearTimeout(clickTimer.current);
        onOpen();
      }}
      title={onOpen ? 'Click to change it in the sheet · double-click for details' : 'Click to change it in the sheet'}
    >
      {label}
    </button>
  );
}

// ---------------------------------------------------------------------------
// A sheet block as a table
// ---------------------------------------------------------------------------

type TableOpts = {
  /** Trailing button that crosses the row out in the sheet (Skip / Unskip) */
  strike?: { on: string; off: string };
  /** Leading checkbox that crosses the row out (e.g. "Bought") */
  check?: string;
  /** Extra trailing buttons per row (e.g. "→ Wants") */
  actions?: (row: Cell[]) => ReactNode;
  /** A column shown as a dropdown that writes the chosen value */
  select?: { col: number; options: string[] };
  limit?: number;
  rowClass?: (row: Cell[]) => string;
  /** Columns to leave out (indexes) */
  hide?: number[];
  numeric?: number[];
  /** Add a computed Total row summing numeric columns over rows whose label doesn't match this */
  sumExcept?: RegExp;
};

const strikeEdit = (row: Cell[], strike: boolean): CellEdit => ({
  tab: row[0].tab,
  r: row[0].r,
  c1: row[0].c,
  c2: row[row.length - 1].c,
  expect: row[0].text,
  strike,
});

/** Dropdown for a cell (Needed? = Yes / Y Low / No / Ordered); keeps any value already there. */
function SelectCell({ cell, options, onSave }: { cell: Cell; options: string[]; onSave: Save }) {
  const [busy, setBusy] = useState(false);
  const opts = options.includes(cell.text) || !cell.text ? options : [cell.text, ...options];
  return (
    <select
      className={`mselect is-${(cell.text || 'none').toLowerCase().replace(/\s+/g, '-')}`}
      value={cell.text}
      disabled={busy || cell.formula}
      aria-label="Needed?"
      onChange={async e => {
        setBusy(true);
        await onSave([{ tab: cell.tab, r: cell.r, c: cell.c, expect: cell.text, value: e.target.value }]);
        setBusy(false);
      }}
    >
      {!cell.text ? <option value="">—</option> : null}
      {opts.map(o => (
        <option key={o} value={o}>
          {o}
        </option>
      ))}
    </select>
  );
}

function BalancingAdd({ table, onSave }: { table: Table; onSave: Save }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [amount, setAmount] = useState('');
  const [pending, setPending] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  // Inserting inside the existing list keeps the sheet’s total ranges inclusive.
  const items = table.rows.filter(row => !row.some(cell => cell.formula) && !/^(cash on hand|balanced cash)/i.test(row[0]?.text || ''));
  const anchor = items.length > 1 ? items[items.length - 1] : table.firstRow;
  if (!anchor) return null;
  if (!open) return <button type="button" className="sk-btn is-small" onClick={() => setOpen(true)}>+ Add an account</button>;
  const cancel = () => {
    if (busy) return;
    setOpen(false);
    setName(''); setAmount(''); setPending(''); setError('');
  };
  return (
    <form className="sub-form" onKeyDown={e => { if (e.key === 'Escape') cancel(); }} onSubmit={async e => {
      e.preventDefault();
      if (busy) return;
      if (!name.trim() || /^[=+@]/.test(name.trim())) return setError('Enter an account or line item name.');
      if ([amount, pending].some(v => v.trim() && amountOf(v) === undefined)) return setError('Enter a valid amount, such as 12.50.');
      const values = anchor.map(() => '');
      values[0] = name.trim();
      values[1] = String(amountOf(amount) ?? 0);
      const pendingCol = table.header.findIndex(h => /^pend/i.test(h));
      if (pendingCol >= 0) values[pendingCol] = pending.trim() ? String(amountOf(pending)) : '';
      setBusy(true); setError('');
      try {
        const result = await onSave([{ tab: table.tab, insertBalancing: true, r: anchor[0].r, startCol: anchor[0].c, expectRow: anchor.map(c => c.text), values }]);
        const failed = result.results.find(r => !r.ok);
        if (!result.ok || failed || result.results.length !== 1) setError(ERRORS[failed?.error || result.error || ''] || 'Couldn’t add the line item. Your entries are kept here so you can try again.');
        else { setOpen(false); setName(''); setAmount(''); setPending(''); }
      } catch { setError('Couldn’t add the line item. Try again.'); }
      finally { setBusy(false); }
    }}>
      <label className="sub-form-wide"><span>Account / line item</span><input autoFocus required maxLength={200} disabled={busy} value={name} onChange={e => setName(e.target.value)} placeholder="e.g. Cash or marketplace payout" /></label>
      <label><span>Amount</span><input inputMode="decimal" disabled={busy} value={amount} onChange={e => setAmount(e.target.value)} placeholder="0.00" /></label>
      {table.header.some(h => /^pend/i.test(h)) ? <label><span>Pending amount</span><input inputMode="decimal" disabled={busy} value={pending} onChange={e => setPending(e.target.value)} placeholder="Optional" /></label> : null}
      {error ? <p role="alert" className="sub-form-wide">{error}</p> : null}
      <div className="sub-form-actions"><button type="submit" className="sk-btn is-small" disabled={busy}>{busy ? 'Adding…' : 'Add line item'}</button><button type="button" className="sk-btn is-small" disabled={busy} onClick={cancel}>Cancel</button></div>
    </form>
  );
}

/** Add an item to the sheet's re-occurring list. It lands under the last item, above the "Sum of Yes and Low" row. */
const recurringAddEdit = (table: Table, vals: string[]): CellEdit => ({ tab: table.tab, addRows: true, title: 'Needed Re-Occurring/Restock', width: 7, moveWidth: 8, rows: [vals] });
const RESTOCK_CATS_KEY = 'shop:restock-cats';
/** Sub-labels inside a Restock category (Self Care › Haircare), kept on Life Hub by item name */
const RESTOCK_SUBS_KEY = 'shop:restock-subs';

function mergedRestockCategories(table: Table | null, custom: string[] = []): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  const push = (raw?: string) => {
    const t = (raw || '').trim();
    if (!t || /^everything else$/i.test(t)) return;
    const k = t.toLowerCase();
    if (seen.has(k)) return;
    seen.add(k);
    out.push(t);
  };
  (table?.rows || []).forEach((r, i) => {
    push(r[6]?.text);
    push(table?.groups?.[i]);
  });
  custom.forEach(push);
  return out;
}

// ---------------------------------------------------------------------------
// Shopping (Money › Outgoing › Shopping): Restock → To buy → Wants → Bought.
// Consistent 1-line headers, 1-line pop-out triggers, and full Restock category control.
// ---------------------------------------------------------------------------

type ShopCols = { name: number; amt: number; subs: number[]; edit: number[] };

type ShopDialogState =
  | { mode: 'add-restock'; category?: string; item?: string }
  | { mode: 'edit-restock'; row: Cell[] }
  | { mode: 'new-category' }
  | { mode: 'add-buy'; kind: WishKind; item?: string }
  | { mode: 'edit-sheet-buy'; row: Cell[]; table: Table; cols: ShopCols; list: string }
  | { mode: 'edit-lh-buy'; finding: Finding };

/** Which column is the item, which is the amount, and which make up the small detail line. */
function shopCols(table: Table, hide: number[]): ShopCols {
  const h = table.header;
  const idx = h.map((_, i) => i);
  const has = (i: number) => table.rows.some(r => r[i]?.text);
  const name = idx.find(i => !hide.includes(i) && /item|focus|name/i.test(h[i] || '')) ?? idx.find(i => !hide.includes(i) && has(i)) ?? 0;
  const amt = idx.find(i => i !== name && !hide.includes(i) && /cost|amount|price/i.test(h[i] || '')) ?? -1;
  const subs = idx.filter(i => i !== name && i !== amt && !hide.includes(i) && has(i));
  const edit = idx.filter(i => !hide.includes(i) && (Boolean(h[i]) || has(i)));
  return { name, amt, subs, edit };
}

const isUrl = (t?: string) => /^https?:\/\//i.test((t || '').trim());
/** Every web link in a row's cells (a Link cell can hold several, separated by spaces), in order, no repeats. */
const rowLinks = (row: Cell[]) => [...new Set(row.flatMap(c => (c.text || '').match(/https?:\/\/[^\s|,]+/gi) || []))];
const STORE_NAMES: [RegExp, string][] = [[/amazon\.|amzn\./i, 'Amazon'], [/walmart\./i, 'Walmart'], [/bestbuy\./i, 'Best Buy'], [/bhphotovideo\./i, 'B&H'], [/newegg/i, 'Newegg'], [/target\./i, 'Target'], [/ebay\./i, 'eBay'], [/adorama\./i, 'Adorama']];
/** Short store name for a link button ("Amazon", "Walmart"), else the site's host. */
const storeOf = (url: string) => STORE_NAMES.find(([re]) => re.test(url))?.[1] ?? (() => { try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return 'Link'; } })();
const shopAmount = (row: Cell[], col: number) => (col >= 0 ? amountOf(row[col]?.text || '') || 0 : 0);

/** Turn an onSave result into an error line (or null when every edit landed). */
async function sheetResult(p: ReturnType<Save>, what: string) {
  const res = await p;
  const bad = res.results.find(x => !x.ok);
  return !res.ok || bad ? `The sheet didn’t take ${what} (${bad?.error || res.error || 'error'}). Refresh and check the sheet.` : null;
}

/** Rows the sheet hasn't confirmed yet, and which sheet rows wait on a change that moves rows (lib/sheetQueue.ts). */
const SheetQueueCtx = createContext<{ pendingRows: QueuedRow[]; isLocked: (tab: string, r: number) => boolean }>({ pendingRows: [], isLocked: () => false });
const useSheetQueue = () => useContext(SheetQueueCtx);

/** A row added or moved on Life Hub, shaped like the other rows of its list (negative row number, `pending`). */
function pendingCells(p: QueuedRow, i: number, tab: string, c1: number): Cell[] {
  return p.vals.map((text, k) => ({ tab, r: -(p.op * 64 + i) - 1, c: c1 + k, text, formula: false, struck: false, pending: true }));
}
/** First column of a list in its tab (where a new row's cells start). */
const firstCol = (t: Table) => t.rows[0]?.[0]?.c ?? t.firstRow?.[0]?.c ?? 0;

/** The "Sheet ↗" link, which reads "Saving…" while a change is still waiting on the sheet. It watches the queue itself. */
function SheetLink({ queue, href }: { queue: SheetQueue; href: string | undefined }) {
  const [saving, setSaving] = useState(queue.saving);
  useEffect(() => queue.subscribe(() => setSaving(queue.saving)), [queue]);
  return (
    <a
      className={`sk-btn is-small shop-sheet${saving ? ' is-saving' : ''}`}
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      title={saving ? `Saving ${saving === 1 ? 'a change' : `${saving} changes`} to the sheet — rows waiting on it are dimmed until it lands` : 'Open Restock/Purchases in the sheet'}
      aria-live="polite"
    >
      {saving ? `Saving ${saving === 1 ? '' : saving}…` : 'Sheet ↗'}
    </a>
  );
}

/** One sheet shopping row: Bought circle · clickable item title + detail line · amount · ⋯ menu. */
function ShopRow({
  row,
  cols,
  onSave,
  list,
  onEdit,
  extra = [],
}: {
  row: Cell[];
  cols: ShopCols;
  onSave: Save;
  list: string;
  onEdit?: () => void;
  extra?: RowMenuItem[];
}) {
  const { isLocked } = useSheetQueue();
  const struck = row.some(c => c.struck);
  // A row the sheet hasn't confirmed yet only shows; one under a change that moves rows waits for it.
  const pending = row.some(c => c.pending);
  const held = !pending && isLocked(row[0]?.tab || '', row[0]?.r || 0);
  const name = row[cols.name]?.text || row.find(c => c.text && amountOf(c.text) === undefined)?.text || '—';
  const sub = cols.subs.map(i => row[i]?.text?.trim()).filter(t => t && !isUrl(t)).join(' · ');
  const links = rowLinks(row);
  const amt = cols.amt >= 0 ? row[cols.amt]?.text || '' : '';
  const toggle = () => void onSave([strikeEdit(row, !struck)]);
  const { bind, menu, open } = useRowMenu(() => [
    { label: struck ? 'Not bought — un-cross it' : 'Bought — cross it out', onSelect: toggle, hidden: pending },
    { label: 'Edit details…', hidden: !onEdit || pending || held, onSelect: () => onEdit?.() },
    { label: 'Notes & price research', onSelect: () => openResearch(sheetBuyKey(name), name, `Money › Purchases › ${list}`) },
    ...links.map(u => ({ label: `Open on ${storeOf(u)} ↗`, href: u })),
    ...extra,
  ], name);
  const fullTip = [name, sub].filter(Boolean).join(' — ');
  return (
    <li className={`shop-row${struck ? ' is-struck' : ''}${pending ? ' is-pending' : ''}${held ? ' is-held' : ''}`} {...bind}>
      {pending ? (
        <span className="shop-check is-saving" role="status" aria-label="Saving to the sheet" title="Saving to the sheet…" />
      ) : (
        <button type="button" className="shop-check" role="checkbox" aria-checked={struck} aria-label={`Bought: ${name}`} title={struck ? 'Un-cross it in the sheet' : 'Bought — crosses it out in the sheet'} onClick={toggle} disabled={held} />
      )}
      <div className="shop-main" title={fullTip}>
        {onEdit && !held ? (
          <button type="button" className="shop-name shop-name-btn" onClick={onEdit} title={fullTip || 'Edit item details'}>
            {name}
          </button>
        ) : (
          <span className="shop-name">{name}</span>
        )}
        {links.length ? (
          <span className="shop-links">
            {links.map(u => (
              <a key={u} className="shop-link" href={u} target="_blank" rel="noopener noreferrer" title={`Open ${name} on ${storeOf(u)}`} onClick={e => e.stopPropagation()}>
                {storeOf(u)} ↗
              </a>
            ))}
          </span>
        ) : null}
      </div>
      {amt ? <span className={`shop-amt${amountOf(amt) === undefined ? ' is-rough' : ''}`}>{amountOf(amt) === undefined ? amt : money(amountOf(amt))}</span> : <span />}
      {pending ? (
        <span className="shop-more" aria-hidden="true">…</span>
      ) : (
        <button type="button" className="shop-more" aria-haspopup="menu" aria-label={`More for ${name}`} title="More (or right-click / long-press the row)" onClick={e => open(e.currentTarget)}>⋯</button>
      )}
      {menu}
    </li>
  );
}

const needSlug = (t: string) => (t.trim() || 'none').toLowerCase().replace(/\s+/g, '-');
const DOLLAR_TREE = 'Dollar Tree';
const isDollarTree = (t?: string) => /dollar\s*tree/i.test(t || '');

/**
 * A re-occurring item as a list row: Needed? dropdown first, clickable item name (opens details/category
 * pop-out), amount, ⋯ menu.
 */
function RestockRow({
  row,
  onSave,
  categories,
  subOf,
  subLabels,
  onSub,
  onEdit,
  extra = [],
}: {
  row: Cell[];
  onSave: Save;
  categories: string[];
  /** This item's sub-label inside its category (Self Care › Haircare), or '' */
  subOf: (r: Cell[]) => string;
  /** Sub-labels already used in this item's category */
  subLabels: string[];
  onSub: (r: Cell[], label: string) => void;
  onEdit: () => void;
  extra?: RowMenuItem[];
}) {
  const { isLocked } = useSheetQueue();
  const [saving, setSaving] = useState(false);
  const cell = row[0];
  // A row the sheet hasn't confirmed yet only shows; one under a change that moves rows waits for it.
  const pending = Boolean(cell?.pending);
  const held = !pending && isLocked(cell?.tab || '', cell?.r || 0);
  const busy = saving || pending || held;
  const need = (cell?.text || '').trim();
  const name = row[1]?.text || '—';
  const curCat = (row[6]?.text || '').trim();
  const blank = (t?: string) => (t && !/^[-–—]$|^n\/?a$/i.test(t) ? t : undefined);
  const use = blank(row[2]?.text?.trim());
  const where = blank(row[5]?.text?.trim());
  const amt = row[4]?.text?.trim() || '';
  const n = amountOf(amt);
  const options = NEEDED_OPTIONS.includes(cell?.text || '') || !cell?.text ? NEEDED_OPTIONS : [cell.text, ...NEEDED_OPTIONS];
  const setNeed = async (v: string) => {
    if (!cell || cell.formula || busy || v === cell.text) return;
    setSaving(true);
    await onSave([{ tab: cell.tab, r: cell.r, c: cell.c, expect: cell.text, value: v }]);
    setSaving(false);
  };
  const setCategory = async (cat: string) => {
    if (!cell || cell.formula || busy || cat === curCat) return;
    setSaving(true);
    await onSave([{ tab: cell.tab, r: cell.r, c: cell.c + 6, expect: row[6]?.text ?? '', value: cat }]);
    setSaving(false);
  };
  // Where to buy it: the store column. "Buy at Dollar Tree" is what puts an item on the Dollar Tree list.
  const setWhere = async (v: string) => {
    if (!cell || cell.formula || busy || v === (row[5]?.text || '')) return;
    setSaving(true);
    await onSave([{ tab: cell.tab, r: cell.r, c: cell.c + 5, expect: row[5]?.text ?? '', value: v }]);
    setSaving(false);
  };
  const offSheet = pending || held;
  const catMoves: RowMenuItem[] = categories
    .filter(c => c.toLowerCase() !== curCat.toLowerCase())
    .slice(0, 6)
    .map(c => ({ label: `Category → ${c}`, onSelect: () => void setCategory(c), hidden: offSheet }));
  const mine = subOf(row);
  const typeSub = () => {
    const t = window.prompt('Sub-label (e.g. Haircare)', mine)?.trim();
    if (t) onSub(row, t);
  };
  const pickSub = (label: string) => onSub(row, label.toLowerCase() === mine.toLowerCase() ? '' : label);
  const subItem: RowMenuItem = subLabels.length
    ? {
      label: mine ? `Sub-label › ${mine}` : 'Sub-label…',
      items: [
        ...subLabels.map(l => ({ label: l, on: l.toLowerCase() === mine.toLowerCase(), onSelect: () => pickSub(l) })),
        { label: 'Type one…', onSelect: typeSub },
      ],
    }
    : { label: mine ? `Sub-label › ${mine}` : 'Sub-label…', onSelect: typeSub };
  const fromTree = isDollarTree(where);
  const { bind, menu, open } = useRowMenu(() => [
    { label: 'Edit item & category…', onSelect: onEdit, hidden: offSheet },
    subItem,
    ...catMoves,
    { label: `Buy at ${DOLLAR_TREE}`, onSelect: () => void setWhere(DOLLAR_TREE), hidden: offSheet || fromTree },
    { label: `Not from ${DOLLAR_TREE}`, onSelect: () => void setWhere(''), hidden: offSheet || !fromTree },
    { label: 'Notes & price research', onSelect: () => openResearch(sheetBuyKey(name), name, 'Money › Restock') },
    { label: 'Open link ↗', href: isUrl(where) ? where : undefined, hidden: !isUrl(where) },
    ...extra,
  ], name);
  const whereLabel = where && !isUrl(where) ? where : undefined;
  const fullTip = [name, use, whereLabel].filter(Boolean).join(' · ');
  return (
    <li className={`shop-row rs-row is-${needSlug(need)}${busy ? ' is-busy' : ''}${pending ? ' is-pending' : ''}`} {...bind}>
      {pending ? (
        <span className="rs-status is-saving" role="status" title="Saving to the sheet…">{need}</span>
      ) : (
        <select className={`rs-status is-${needSlug(need)}`} value={cell?.text || ''} disabled={busy || !cell || cell.formula} aria-label={`Needed? ${name}`} title="Needed? — saves to the sheet" onChange={e => void setNeed(e.target.value)}>
          {!cell?.text ? <option value="">—</option> : null}
          {options.map(o => <option key={o} value={o}>{o}</option>)}
        </select>
      )}
      <div className="shop-main" title={fullTip}>
        <button type="button" className="shop-name shop-name-btn" onClick={onEdit} disabled={held || undefined} title={fullTip || 'Edit item, category, brand or price'}>
          {name}
        </button>
      </div>
      {amt ? <span className={`shop-amt${n === undefined ? ' is-rough' : ''}`}>{n === undefined ? amt : money(n)}</span> : <span />}
      {pending ? (
        <span className="shop-more" aria-hidden="true">…</span>
      ) : (
        <button type="button" className="shop-more" aria-haspopup="menu" aria-label={`More for ${name}`} title="More (or right-click / long-press the row)" onClick={e => open(e.currentTarget)}>⋯</button>
      )}
      {menu}
    </li>
  );
}

/**
 * Restock lane body: Needed now on top with its Dollar Tree list, then every category (custom empty ones too,
 * each with a 1-click "+ Add"). Inside a category, items with a sub-label sit under it (A → Z); the rest keep
 * the sheet's order on top.
 */
function RestockBoard({
  table,
  categories,
  customCats,
  subOf,
  onSub,
  onSave,
  onAddInCategory,
  onEditRow,
  onRemoveCategory,
  extra,
}: {
  table: Table;
  categories: string[];
  customCats: string[];
  /** This item's sub-label inside its category (Self Care › Haircare), or '' */
  subOf: (r: Cell[]) => string;
  onSub: (r: Cell[], label: string) => void;
  onSave: Save;
  onAddInCategory: (cat: string) => void;
  onEditRow: (r: Cell[]) => void;
  onRemoveCategory: (cat: string) => void;
  extra?: (r: Cell[]) => RowMenuItem[];
}) {
  const lit = (r: Cell[]) => /^(yes|y\s*low|ordered)$/i.test(r[0]?.text.trim() || '');
  const now = table.rows.filter(lit).sort((a, b) => NEEDED_OPTIONS.indexOf(a[0].text.trim()) - NEEDED_OPTIONS.indexOf(b[0].text.trim()));
  // The Dollar Tree run: the items needed now that are marked for Dollar Tree. They show only there,
  // not again under Needed now (Randy 12-10).
  const tree = now.filter(r => isDollarTree(r[5]?.text));
  const nowOther = now.filter(r => !isDollarTree(r[5]?.text));
  const groups = new Map<string, Cell[][]>();
  for (const c of categories) groups.set(c, []);
  const catOf = (r: Cell[]) => {
    const i = table.rows.indexOf(r);
    const raw = r[6]?.text.trim() || table.groups?.[i]?.trim() || 'Everything else';
    return [...groups.keys()].find(k => k.toLowerCase() === raw.toLowerCase()) || raw;
  };
  table.rows.forEach((r, i) => {
    if (lit(r)) return;
    const raw = r[6]?.text.trim() || table.groups?.[i]?.trim() || 'Everything else';
    const match = [...groups.keys()].find(k => k.toLowerCase() === raw.toLowerCase()) || raw;
    groups.set(match, [...(groups.get(match) || []), r]);
  });
  const order = [...groups].sort((a, b) => Number(a[0] === 'Everything else') - Number(b[0] === 'Everything else'));
  const customSet = new Set(customCats.map(c => c.toLowerCase()));
  // Sub-labels already used in each category, in the order they come up.
  const labelsIn = (rows: Cell[][]) => [...new Set(rows.map(subOf).filter(Boolean))];
  const labelOptions = new Map<string, string[]>([...groups].map(([g, rows]): [string, string[]] => [g.toLowerCase(), labelsIn(rows)]));
  const rowProps = (r: Cell[]) => ({ subOf, onSub, subLabels: labelOptions.get(catOf(r).toLowerCase()) || [] });
  // Items with a sub-label sit under it (A → Z); the rest keep their sheet order on top.
  const split = (rows: Cell[][]) => {
    const plain: Cell[][] = [];
    const labelled = new Map<string, { label: string; rows: Cell[][] }>();
    for (const r of rows) {
      const label = subOf(r);
      if (!label) {
        plain.push(r);
        continue;
      }
      const k = label.toLowerCase();
      if (!labelled.has(k)) labelled.set(k, { label, rows: [] });
      labelled.get(k)!.rows.push(r);
    }
    return { plain, labelled: [...labelled.values()].sort((a, b) => a.label.localeCompare(b.label, undefined, { sensitivity: 'base', numeric: true })) };
  };
  return (
    <div className="rs-board">
      <div className="rs-now">
        <div className="shop-subhead">
          <b>Needed now</b>
          <span>{nowOther.length ? `${nowOther.length}` : tree.length ? `Only ${DOLLAR_TREE} items, below` : 'None marked Yes / Y Low'}</span>
        </div>
        {nowOther.length ? (
          <ul className="shop-list rs-list">
            {nowOther.map(r => (
              <RestockRow key={r[0].r} row={r} onSave={onSave} categories={categories} onEdit={() => onEditRow(r)} extra={extra?.(r)} {...rowProps(r)} />
            ))}
          </ul>
        ) : null}
        <div className="rs-tree">
          <div className="shop-subhead">
            <b>{DOLLAR_TREE}</b>
            <span>{tree.length ? `${tree.length} · ${money(tree.reduce((s, r) => s + shopAmount(r, 4), 0))}` : 'nothing needed'}</span>
          </div>
          {tree.length ? (
            <ul className="shop-list rs-list">
              {tree.map(r => (
                <RestockRow key={r[0].r} row={r} onSave={onSave} categories={categories} onEdit={() => onEditRow(r)} extra={extra?.(r)} {...rowProps(r)} />
              ))}
            </ul>
          ) : (
            <p className="rs-tree-empty">Items marked “Buy at {DOLLAR_TREE}” (in ⋯) collect here when they’re needed.</p>
          )}
        </div>
      </div>
      {order.map(([g, rows]) => {
        const isEmptyCustom = rows.length === 0 && customSet.has(g.toLowerCase());
        const parts = split(rows);
        const labels = labelsIn(rows);
        const rowEl = (r: Cell[]) => (
          <RestockRow key={r[0].r} row={r} onSave={onSave} categories={categories} onEdit={() => onEditRow(r)} extra={extra?.(r)} subOf={subOf} onSub={onSub} subLabels={labels} />
        );
        return (
          <div key={g} className="rs-group">
            <div className="shop-subhead rs-cat-head">
              <b>{g}</b>
              <span>{rows.length}</span>
              <span className="rs-cat-actions">
                {g !== 'Everything else' ? (
                  <button type="button" className="rs-cat-add" onClick={() => onAddInCategory(g)} title={`Add an item to ${g}`}>
                    + Add
                  </button>
                ) : null}
                {isEmptyCustom ? (
                  <button type="button" className="rs-cat-del" onClick={() => onRemoveCategory(g)} aria-label={`Remove empty category ${g}`} title="Remove empty category">
                    ×
                  </button>
                ) : null}
              </span>
            </div>
            {rows.length ? (
              <ul className="shop-list rs-list">
                {parts.plain.map(rowEl)}
                {parts.labelled.map(s => (
                  <li key={s.label} className="rs-sub">
                    <div className="rs-subhead">
                      <b>{g} › {s.label}</b>
                      <span>{s.rows.length}</span>
                    </div>
                    <ul className="shop-list rs-list">{s.rows.map(rowEl)}</ul>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mny-empty rs-cat-empty">No items yet — type one above to put it in {g}.</p>
            )}
          </div>
        );
      })}
    </div>
  );
}

/** The inline "+ Add …" of To buy, Wants and Needs: type a name, press Enter. Price, store and why are in "Details". */
function BuyQuick({ placeholder, label, onAdd, onDetails }: { placeholder: string; label: string; onAdd: (item: string) => boolean; onDetails: (typed: string) => void }) {
  const [item, setItem] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const add = () => {
    const name = item.trim();
    if (!name || !onAdd(name)) return;
    setItem('');
    input.current?.focus();
  };
  return (
    <form className="shop-quick" onSubmit={e => { e.preventDefault(); add(); }}>
      <input ref={input} aria-label={label} placeholder={placeholder} maxLength={200} value={item} onChange={e => setItem(e.target.value)} />
      <button type="submit" className="sk-btn is-small is-prominent" disabled={!item.trim()}>Add</button>
      <button type="button" className="sk-btn is-small" onClick={() => onDetails(item.trim())} title="Price, store, why, priority — the full form">Details</button>
    </form>
  );
}

// Wants groups (Randy 2026-12-08): several related wants (e.g. the Handycam cords) show as ONE row that opens a
// pop-out with the short list and a plain note on what they're for. Saved in money meta (cloud-synced); items match
// by metaName(item title), so moving rows in the sheet doesn't break a group.
const WANT_GROUPS_KEY = 'shop:want-groups';
const DEFAULT_WANT_GROUPS: WantGroup[] = [
  {
    id: 'g-handycam',
    name: 'Handycam cords',
    items: ['4-pin FireWire (i.LINK) cable', 'Sony Handycam 3.5 mm A/V to RCA cable', 'Powered RCA-to-HDMI converter', 'Mac-compatible USB composite capture device'].map(metaName),
    note:
      'For getting the old Sony Handycam (Digital8) tapes onto your Mac. You don’t need all four. Easiest Mac setup = 2 items: the Sony A/V-to-RCA cable + the USB capture device. The RCA-to-HDMI converter is only for watching on a TV. The FireWire cable gives the best copy but needs extra adapters on a new Mac. No prices yet: tap an item to add one.',
  },
];
const wantGroupsOf = (entry: MetaEntry | undefined) => entry?.wantGroups ?? DEFAULT_WANT_GROUPS;
const saveWantGroups = (groups: WantGroup[]) => setMeta(WANT_GROUPS_KEY, { wantGroups: groups });

/** The one row a group shows in Wants: count badge · name + "N items · what it's for" · total · ›. */
function WantGroupRow({ group, count, total, priced, onOpen }: { group: WantGroup; count: number; total: number; priced: number; onOpen: () => void }) {
  const cost = total ? `${money(total)}${priced < count ? '+' : ''}` : '';
  return (
    <li className="shop-row shop-group-row">
      <span className="shop-group-n" aria-hidden="true">{count}</span>
      <button type="button" className="shop-main shop-group-open" onClick={onOpen} title={`${group.name} · ${count} item${count === 1 ? '' : 's'}${group.note ? ` — ${group.note}` : ''}`}>
        <span className="shop-name">{group.name}</span>
      </button>
      {cost ? <span className="shop-amt">{cost}</span> : <span className="shop-amt is-rough" title="No prices yet">—</span>}
      <button type="button" className="shop-more" aria-label={`Open ${group.name}`} onClick={onOpen}>›</button>
    </li>
  );
}

/** Pop-out for one Wants group: name, what it's for (editable), and its items as normal Wants rows. */
function WantGroupPop({
  group,
  groups,
  rows,
  cols,
  onSave,
  onEditRow,
  rowExtra,
  onClose,
}: {
  group: WantGroup;
  groups: WantGroup[];
  rows: Cell[][];
  cols: ShopCols;
  onSave: Save;
  onEditRow: (r: Cell[]) => void;
  rowExtra: (r: Cell[]) => RowMenuItem[];
  onClose: () => void;
}) {
  const [name, setName] = useState(group.name);
  const [note, setNote] = useState(group.note || '');
  const put = (patch: Partial<WantGroup>) => saveWantGroups(groups.map(g => (g.id === group.id ? { ...g, ...patch } : g)));
  const total = rows.reduce((s, r) => s + shopAmount(r, cols.amt), 0);
  const priced = rows.filter(r => shopAmount(r, cols.amt) > 0).length;
  return (
    <Modal label={group.name} onClose={onClose}>
      <div className="bal-drw-head">
        <div className="finance-name-title"><h3>{group.name}</h3></div>
        <p className="shop-group-meta">
          {rows.length} item{rows.length === 1 ? '' : 's'} · {total ? `${money(total)}${priced < rows.length ? ' so far' : ''}` : 'no prices yet'}
        </p>
      </div>
      <div className="shop-modal-form shop-group-pop">
        <label className="is-wide">
          <span>What these are for</span>
          <textarea rows={4} value={note} onChange={e => setNote(e.target.value)} onBlur={() => note.trim() !== (group.note || '') && put({ note: note.trim() })} />
        </label>
        <ul className="shop-list is-wide">
          {rows.map(r => (
            <ShopRow key={`wg${r[0].r}`} row={r} cols={cols} onSave={onSave} list={`Wants › ${group.name}`} onEdit={() => onEditRow(r)} extra={rowExtra(r)} />
          ))}
        </ul>
        {!rows.length ? <p className="mny-empty is-wide">Nothing left in this group.</p> : null}
        <label className="is-wide">
          <span>Group name</span>
          <input value={name} onChange={e => setName(e.target.value)} onBlur={() => name.trim() && name.trim() !== group.name && put({ name: name.trim() })} />
        </label>
        <div className="bal-dlg-actions is-wide">
          <button type="button" className="sk-btn is-small is-prominent" onClick={onClose}>Done</button>
          <button
            type="button"
            className="sk-btn is-small"
            onClick={() => {
              if (!window.confirm(`Ungroup ${group.name}? Its items go back to the Wants list. Nothing is deleted.`)) return;
              saveWantGroups(groups.filter(g => g.id !== group.id));
              onClose();
            }}
          >
            Ungroup
          </button>
        </div>
      </div>
    </Modal>
  );
}

const WISH_LIST_NAME: Record<WishKind, string> = { buy: 'To buy', need: 'Needs', want: 'Wants' };

/** Unified slide-over pop-out for adding/editing Restock items, Restock categories, To buy items, Needs and Wants. */
function ShopPopOut({
  state,
  model,
  categories,
  subLabels,
  onAddCategory,
  onAddToSheet,
  subOf,
  onSub,
  onSave,
  onClose,
}: {
  state: ShopDialogState;
  model: MoneyModel;
  categories: string[];
  /** Sub-labels already in use anywhere in Restock (suggestions) */
  subLabels: string[];
  onAddCategory: (cat: string) => void;
  /** Add a row to a sheet list; false when the sheet has no such list */
  onAddToSheet: (kind: 'buy' | 'want', v: { item: string; note: string; why: string; cost: string; priority: string }) => boolean;
  subOf: (r: Cell[]) => string;
  onSub: (r: Cell[], label: string) => void;
  onSave: Save;
  onClose: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  // Restock add / edit state
  const editRow = state.mode === 'edit-restock' ? state.row : null;
  const initCat = state.mode === 'add-restock' ? state.category || '' : editRow ? (editRow[6]?.text || '').trim() : '';
  const [rNeeded, setRNeeded] = useState(() => (editRow ? (editRow[0]?.text || 'No').trim() || 'No' : 'No'));
  const [rItem, setRItem] = useState(() => (editRow ? (editRow[1]?.text || '').trim() : state.mode === 'add-restock' ? state.item || '' : ''));
  const [rUse, setRUse] = useState(() => (editRow ? (editRow[2]?.text || '').trim() : ''));
  const [rRoutine, setRRoutine] = useState(() => (editRow ? (editRow[3]?.text || '').trim() : ''));
  const [rAmt, setRAmt] = useState(() => (editRow ? (editRow[4]?.text || '').trim() : ''));
  const [rWhere, setRWhere] = useState(() => (editRow ? (editRow[5]?.text || '').trim() : ''));
  const [rCat, setRCat] = useState(() => (initCat && categories.some(c => c.toLowerCase() === initCat.toLowerCase()) ? categories.find(c => c.toLowerCase() === initCat.toLowerCase())! : initCat));
  const [rNewCat, setRNewCat] = useState('');
  const [rSub, setRSub] = useState(() => (editRow ? subOf(editRow) : ''));
  // "Add + another" keeps the pop-out open with the same category and Needed?, ready for the next name.
  const [rAgain, setRAgain] = useState(false);
  const [rAdded, setRAdded] = useState<string[]>([]);
  const rItemRef = useRef<HTMLInputElement>(null);

  // New category state
  const [catName, setCatName] = useState('');
  const [catFirstItem, setCatFirstItem] = useState('');
  const [catFirstAmt, setCatFirstAmt] = useState('');
  const [catFirstNeeded, setCatFirstNeeded] = useState('No');

  // To buy / Wants add state
  const [bKind, setBKind] = useState<WishKind>(state.mode === 'add-buy' ? state.kind : 'buy');
  const [bItem, setBItem] = useState(() => (state.mode === 'add-buy' ? state.item || '' : ''));
  const [bCost, setBCost] = useState('');
  const [bWhere, setBWhere] = useState('');
  const [bWhy, setBWhy] = useState('');
  const [bPriority, setBPriority] = useState('');
  const [bDest, setBDest] = useState<'sheet' | 'hub'>(() => (model.toPurchase || model.restockNeeded || model.wants ? 'sheet' : 'hub'));

  // Sheet buy / want edit state
  const sheetEdit = state.mode === 'edit-sheet-buy' ? state : null;
  const [sVals, setSVals] = useState<Record<number, string>>(() => {
    if (!sheetEdit) return {};
    const m: Record<number, string> = {};
    sheetEdit.cols.edit.forEach(i => { m[i] = sheetEdit.row[i]?.text || ''; });
    return m;
  });

  // Life Hub buy / want edit state
  const lhEdit = state.mode === 'edit-lh-buy' ? state.finding : null;
  const [lhName, setLhName] = useState(() => lhEdit?.name || '');
  const [lhAmt, setLhAmt] = useState(() => (lhEdit?.amount != null ? String(lhEdit.amount) : ''));
  const [lhWhere, setLhWhere] = useState(() => lhEdit?.where || '');
  const [lhKind, setLhKind] = useState<WishKind>(() => lhEdit?.wish || 'need');

  // A new restock row shows at once in its category; rows under where it lands wait for the sheet to confirm.
  const addRestockOpts = (t: Table, vals: string[]): SaveOpts => ({
    shift: { tab: t.tab, row: (t.rows.length ? t.rows[t.rows.length - 1][0].r : -1) + 1 },
    pending: { list: 'restock', vals },
    what: 'the item',
    item: vals[1],
  });

  if (state.mode === 'new-category') {
    return (
      <Modal label="New restock category" onClose={onClose}>
        <div className="bal-drw-head">
          <FinanceType>Restock category</FinanceType>
          <div className="finance-name-title"><h3>Create a category</h3></div>
        </div>
        <form
          className="shop-modal-form"
          onSubmit={async e => {
            e.preventDefault();
            const cleanCat = catName.trim();
            if (!cleanCat || busy) return;
            if (/^[=+@]/.test(cleanCat) || /^[=+@]/.test(catFirstItem.trim())) return setErr('Entries cannot start with =, + or @.');
            onAddCategory(cleanCat);
            if (catFirstItem.trim() && model.recurring) {
              let cleanAmt = catFirstAmt.trim();
              if (cleanAmt) {
                const n = amountOf(cleanAmt);
                if (n === undefined) return setErr('Enter a valid price, such as 6.99.');
                cleanAmt = String(n);
              }
              setBusy(true); setErr('');
              const first = [catFirstNeeded, catFirstItem.trim(), '', '', cleanAmt, '', cleanCat];
              const bad = await sheetResult(onSave([recurringAddEdit(model.recurring, first)], addRestockOpts(model.recurring, first)), 'the item');
              setBusy(false);
              if (bad) return setErr(bad);
            }
            onClose();
          }}
        >
          <label className="is-wide">
            <span>Category name</span>
            <input autoFocus required maxLength={120} value={catName} onChange={e => setCatName(e.target.value)} placeholder="e.g. Cleaning Supplies" />
          </label>
          <div className="shop-modal-divider">Optional: add a first item right away</div>
          <label className="is-wide">
            <span>First item (optional)</span>
            <input maxLength={200} value={catFirstItem} onChange={e => setCatFirstItem(e.target.value)} placeholder="e.g. Dish Soap, Paper Towels…" />
          </label>
          <label>
            <span>Price</span>
            <input inputMode="decimal" value={catFirstAmt} onChange={e => setCatFirstAmt(e.target.value)} placeholder="$" />
          </label>
          <label>
            <span>Needed now?</span>
            <select value={catFirstNeeded} onChange={e => setCatFirstNeeded(e.target.value)}>
              {NEEDED_OPTIONS.map(o => <option key={o} value={o}>{o}</option>)}
            </select>
          </label>
          {err ? <p role="alert" className="shop-modal-err">{err}</p> : null}
          <div className="bal-dlg-actions">
            <button type="submit" className="sk-btn is-small is-prominent" disabled={busy || !catName.trim()}>
              {busy ? 'Saving…' : catFirstItem.trim() ? 'Create category & add item' : 'Create category'}
            </button>
            <button type="button" className="sk-btn is-small" onClick={onClose} disabled={busy}>Cancel</button>
          </div>
        </form>
      </Modal>
    );
  }

  if (state.mode === 'add-restock' || state.mode === 'edit-restock') {
    const table = model.recurring;
    const isEdit = state.mode === 'edit-restock';
    return (
      <Modal label={isEdit ? `Edit ${rItem || 'restock item'}` : 'Add restock item'} onClose={onClose}>
        <div className="bal-drw-head">
          <FinanceType>Restock</FinanceType>
          <div className="finance-name-title"><h3>{isEdit ? rItem || 'Edit item' : 'Add restock item'}</h3></div>
        </div>
        <form
          className="shop-modal-form"
          onSubmit={async e => {
            e.preventDefault();
            if (!table || busy) return;
            const finalCat = (rCat === '__new__' ? rNewCat : rCat).trim();
            const vals = [rNeeded, rItem, rUse, rRoutine, rAmt, rWhere, finalCat].map(v => v.trim());
            if (!vals[1]) return setErr('Enter the item name.');
            if (vals.some(v => /^[=+@]/.test(v))) return setErr('Entries cannot start with =, + or @.');
            if (vals[4] && !isEdit) {
              const n = amountOf(vals[4]);
              if (n === undefined) return setErr('Enter a valid amount, such as 4.99.');
              vals[4] = String(n);
            }
            if (finalCat) onAddCategory(finalCat);
            setBusy(true); setErr('');
            if (!isEdit) {
              const bad = await sheetResult(onSave([recurringAddEdit(table, vals)], addRestockOpts(table, vals)), 'the item');
              setBusy(false);
              if (bad) return setErr(bad);
              // The sub-label is kept on Life Hub by item name, so the new row can take it straight away.
              if (rSub.trim()) onSub(vals.map((text, c) => ({ tab: table.tab, r: -1, c, text, formula: false, struck: false })), rSub.trim());
              if (!rAgain) { onClose(); return; }
              setRAdded(a => [...a, vals[1]]);
              setRItem(''); setRAmt(''); setRUse(''); setRRoutine(''); setRWhere('');
              if (rCat === '__new__') { setRCat(finalCat); setRNewCat(''); }
              rItemRef.current?.focus();
              return;
            }
            const row = editRow!;
            const base = row[0];
            const edits: CellEdit[] = [];
            vals.forEach((val, idx) => {
              const prev = row[idx]?.text ?? '';
              if (prev !== val && !row[idx]?.formula) {
                edits.push({ tab: base.tab, r: base.r, c: base.c + idx, expect: prev, value: val });
              }
            });
            if (!edits.length) { setBusy(false); onClose(); return; }
            const bad = await sheetResult(onSave(edits), 'your changes');
            setBusy(false);
            if (bad) return setErr(bad);
            if (editRow && rSub.trim() !== subOf(editRow)) onSub(editRow, rSub.trim());
            onClose();
          }}
        >
          <label className="is-wide">
            <span>Item</span>
            <input ref={rItemRef} autoFocus required maxLength={200} value={rItem} onChange={e => setRItem(e.target.value)} placeholder="e.g. Whitening Strips" />
          </label>
          <label>
            <span>Category</span>
            <select value={rCat} onChange={e => setRCat(e.target.value)}>
              <option value="">Uncategorized</option>
              {categories.map(c => <option key={c} value={c}>{c}</option>)}
              <option value="__new__">+ New category…</option>
            </select>
          </label>
          <label>
            <span>Sub-label</span>
            <input list="rs-sub-labels" maxLength={40} value={rSub} onChange={e => setRSub(e.target.value)} placeholder="e.g. Haircare" />
          </label>
          <datalist id="rs-sub-labels">
            {subLabels.map(l => <option key={l} value={l} />)}
          </datalist>
          <label>
            <span>Needed now?</span>
            <select value={rNeeded} onChange={e => setRNeeded(e.target.value)}>
              {NEEDED_OPTIONS.map(o => <option key={o} value={o}>{o}</option>)}
            </select>
          </label>
          {rCat === '__new__' ? (
            <label className="is-wide">
              <span>New category name</span>
              <input required maxLength={120} value={rNewCat} onChange={e => setRNewCat(e.target.value)} placeholder="e.g. Cleaning Supplies" />
            </label>
          ) : null}
          <label>
            <span>Amount / price</span>
            <input inputMode="decimal" value={rAmt} onChange={e => setRAmt(e.target.value)} placeholder="$" />
          </label>
          <label>
            <span>Where / link</span>
            <input list="rs-stores" maxLength={200} value={rWhere} onChange={e => setRWhere(e.target.value)} placeholder="e.g. Dollar Tree, Amazon" />
          </label>
          <datalist id="rs-stores">
            {[DOLLAR_TREE, 'Amazon', 'Target', 'Walmart', 'CVS'].map(l => <option key={l} value={l} />)}
          </datalist>
          <label className="is-wide">
            <span>Brand / what I use</span>
            <input maxLength={200} value={rUse} onChange={e => setRUse(e.target.value)} placeholder="Optional — e.g. Crest 3D White" />
          </label>
          <label className="is-wide">
            <span>Routine / why</span>
            <input maxLength={200} value={rRoutine} onChange={e => setRRoutine(e.target.value)} placeholder="Optional" />
          </label>
          {rAdded.length ? <p className="shop-modal-note" role="status">Added: {rAdded.join(', ')}</p> : null}
          {err ? <p role="alert" className="shop-modal-err">{err}</p> : null}
          <div className="bal-dlg-actions">
            <button type="submit" className="sk-btn is-small is-prominent" disabled={busy || !rItem.trim()} onClick={() => setRAgain(false)}>
              {busy ? 'Saving…' : isEdit ? 'Save changes' : 'Add to Restock'}
            </button>
            {!isEdit ? (
              <button type="submit" className="sk-btn is-small" disabled={busy || !rItem.trim()} onClick={() => setRAgain(true)} title="Add this one and keep the pop-out open for the next item">
                Add + another
              </button>
            ) : null}
            {isEdit ? (
              <button type="button" className="sk-btn is-small" onClick={() => { onClose(); openResearch(sheetBuyKey(rItem || 'Item'), rItem || 'Item', 'Money › Restock'); }}>
                Notes &amp; research
              </button>
            ) : null}
            <button type="button" className="sk-btn is-small" onClick={onClose} disabled={busy}>Cancel</button>
          </div>
        </form>
      </Modal>
    );
  }

  if (state.mode === 'add-buy') {
    const title = bKind === 'buy' ? 'Add item to buy' : bKind === 'need' ? 'Add need' : 'Add want';
    return (
      <Modal label={title} onClose={onClose}>
        <div className="bal-drw-head">
          <FinanceType>{WISH_LIST_NAME[bKind]}</FinanceType>
          <div className="finance-name-title"><h3>{title}</h3></div>
        </div>
        <form
          className="shop-modal-form"
          onSubmit={e => {
            e.preventDefault();
            const item = bItem.trim();
            if (!item || busy) return;
            if ([item, bCost, bWhere, bWhy, bPriority].some(v => /^[=+@]/.test(v.trim()))) return setErr('Entries cannot start with =, + or @.');
            const parsed = Number(bCost.replace(/[^0-9.]/g, ''));
            const keepOnHub = () =>
              addOwnItem(item, {
                buy: true,
                wish: bKind,
                amount: bCost.trim() && Number.isFinite(parsed) ? parsed : null,
                where: [bWhere.trim(), bWhy.trim()].filter(Boolean).join(' · ') || undefined,
              });
            // Needs lives on Life Hub only. To buy and Wants go to the sheet's list when it has one.
            if (bDest === 'hub' || bKind === 'need') {
              keepOnHub();
              onClose();
              return;
            }
            const row = { item, note: bWhere.trim(), why: bWhy.trim(), cost: bCost.trim(), priority: bPriority.trim() };
            if (bKind === 'want') {
              if (!onAddToSheet('want', row)) keepOnHub();
            } else {
              // To buy: the sheet's "To purchase" list when it has one, else its Needed Purchases list, else Life Hub.
              const toPurchase = model.toPurchase ? purchaseAddEdits(model.toPurchase, { item, why: row.why, cost: row.cost, where: row.note, priority: row.priority }) : [];
              if (toPurchase.length) void onSave(toPurchase, { what: 'the item', item });
              else if (!onAddToSheet('buy', row)) keepOnHub();
            }
            onClose();
          }}
        >
          <label>
            <span>List</span>
            <select value={bKind} onChange={e => setBKind(e.target.value as WishKind)}>
              <option value="buy">To buy</option>
              <option value="need">Needs</option>
              <option value="want">Wants</option>
            </select>
          </label>
          {bKind === 'need' ? null : (
            <label>
              <span>Save in</span>
              <select value={bDest} onChange={e => setBDest(e.target.value as 'sheet' | 'hub')}>
                <option value="sheet">Radall Sheet</option>
                <option value="hub">Life Hub only</option>
              </select>
            </label>
          )}
          <label className="is-wide">
            <span>Item</span>
            <input autoFocus required maxLength={200} value={bItem} onChange={e => setBItem(e.target.value)} placeholder={bKind === 'need' ? 'e.g. Work boots' : bKind === 'buy' ? 'e.g. Drill bits, Sun Glasses Case' : 'e.g. Studio Headphones'} />
          </label>
          <label>
            <span>Estimated cost</span>
            <input inputMode="decimal" value={bCost} onChange={e => setBCost(e.target.value)} placeholder="$" />
          </label>
          <label>
            <span>Where / note</span>
            <input maxLength={200} value={bWhere} onChange={e => setBWhere(e.target.value)} placeholder="e.g. Amazon, Goodwill" />
          </label>
          <label>
            <span>Why / justification</span>
            <input maxLength={200} value={bWhy} onChange={e => setBWhy(e.target.value)} placeholder="Optional" />
          </label>
          <label>
            <span>Priority</span>
            <input maxLength={40} value={bPriority} onChange={e => setBPriority(e.target.value)} placeholder="Optional (1–5)" />
          </label>
          {bKind === 'need' ? <div className="shop-modal-divider">Needs stay on Life Hub and sync to your phone — the sheet has no Needs list.</div> : null}
          {err ? <p role="alert" className="shop-modal-err">{err}</p> : null}
          <div className="bal-dlg-actions">
            <button type="submit" className="sk-btn is-small is-prominent" disabled={busy || !bItem.trim()}>
              {busy ? 'Adding…' : bKind === 'buy' ? 'Add to To buy' : bKind === 'need' ? 'Add to Needs' : 'Add to Wants'}
            </button>
            <button type="button" className="sk-btn is-small" onClick={onClose} disabled={busy}>Cancel</button>
          </div>
        </form>
      </Modal>
    );
  }

  if (sheetEdit) {
    const { row, table, cols, list } = sheetEdit;
    const itemTitle = row[cols.name]?.text || 'Shopping item';
    return (
      <Modal label={`Edit ${itemTitle}`} onClose={onClose}>
        <div className="bal-drw-head">
          <FinanceType>{list}</FinanceType>
          <div className="finance-name-title"><h3>{itemTitle}</h3></div>
        </div>
        <form
          className="shop-modal-form"
          onSubmit={async e => {
            e.preventDefault();
            if (busy) return;
            const edits: CellEdit[] = [];
            for (const idx of cols.edit) {
              const cell = row[idx];
              const next = (sVals[idx] ?? '').trim();
              if (!cell || cell.formula || cell.text === next) continue;
              if (/^[=+@]/.test(next)) return setErr('Entries cannot start with =, + or @.');
              edits.push({ tab: cell.tab, r: cell.r, c: cell.c, expect: cell.text, value: next });
            }
            if (!edits.length) { onClose(); return; }
            setBusy(true); setErr('');
            const bad = await sheetResult(onSave(edits), 'your changes');
            setBusy(false);
            if (bad) return setErr(bad);
            onClose();
          }}
        >
          {cols.edit.map(idx => (
            <label key={idx} className={idx === cols.name ? 'is-wide' : undefined}>
              <span>{table.header[idx] || `Field ${idx + 1}`}</span>
              <input
                value={sVals[idx] ?? ''}
                disabled={Boolean(row[idx]?.formula)}
                onChange={e => setSVals(cur => ({ ...cur, [idx]: e.target.value }))}
              />
            </label>
          ))}
          {err ? <p role="alert" className="shop-modal-err">{err}</p> : null}
          <div className="bal-dlg-actions">
            <button type="submit" className="sk-btn is-small is-prominent" disabled={busy}>{busy ? 'Saving…' : 'Save changes'}</button>
            <button type="button" className="sk-btn is-small" onClick={() => { onClose(); openResearch(sheetBuyKey(itemTitle), itemTitle, `Money › Purchases › ${list}`); }}>
              Notes &amp; research
            </button>
            <button type="button" className="sk-btn is-small" onClick={onClose} disabled={busy}>Cancel</button>
          </div>
        </form>
      </Modal>
    );
  }

  return (
    <Modal label={`Edit ${lhEdit?.name || 'item'}`} onClose={onClose}>
      <div className="bal-drw-head">
        <FinanceType>{WISH_LIST_NAME[lhKind]} · Life Hub</FinanceType>
        <div className="finance-name-title"><h3>{lhEdit?.name || 'Edit item'}</h3></div>
      </div>
      <form
        className="shop-modal-form"
        onSubmit={e => {
          e.preventDefault();
          if (!lhEdit || !lhName.trim()) return;
          const n = Number(lhAmt.replace(/[^0-9.]/g, ''));
          setFinding(lhEdit.key, {
            name: lhName.trim(),
            wish: lhKind,
            amount: lhAmt.trim() && Number.isFinite(n) ? n : null,
            where: lhWhere.trim() || undefined,
          });
          onClose();
        }}
      >
        <label className="is-wide">
          <span>Item</span>
          <input autoFocus required value={lhName} onChange={e => setLhName(e.target.value)} />
        </label>
        <label>
          <span>List</span>
          <select value={lhKind} onChange={e => setLhKind(e.target.value as WishKind)}>
            <option value="buy">To buy</option>
            <option value="need">Needs</option>
            <option value="want">Wants</option>
          </select>
        </label>
        <label>
          <span>Estimated cost</span>
          <input inputMode="decimal" value={lhAmt} onChange={e => setLhAmt(e.target.value)} placeholder="$" />
        </label>
        <label className="is-wide">
          <span>Where / note</span>
          <input value={lhWhere} onChange={e => setLhWhere(e.target.value)} placeholder="Store, link or note" />
        </label>
        <div className="bal-dlg-actions">
          <button type="submit" className="sk-btn is-small is-prominent">Save changes</button>
          {lhEdit ? (
            <button type="button" className="sk-btn is-small" onClick={() => { onClose(); openResearch(lhEdit.rkey || lhEdit.key, lhName || 'Item', `Money › Purchases`); }}>
              Notes &amp; research
            </button>
          ) : null}
          {lhEdit ? (
            <button type="button" className="sk-btn is-small is-danger" onClick={() => { if (window.confirm(`Delete ${lhEdit.name || 'this item'}?`)) { removeFinding(lhEdit.key); onClose(); } }}>
              Delete
            </button>
          ) : null}
        </div>
      </form>
    </Modal>
  );
}

function SheetTable({ table, onSave, opts = {} }: { table: Table; onSave: Save; opts?: TableOpts }) {
  const width = table.header.length;
  const cols = Array.from({ length: width }, (_, i) => i).filter(
    // Columns empty in every row are left out (the header alone doesn't keep one).
    i => !opts.hide?.includes(i) && (!table.rows.length ? Boolean(table.header[i]) : table.rows.some(r => r[i]?.text) || Boolean(table.total?.[i]?.text)),
  );
  const rows = opts.limit ? table.rows.slice(0, opts.limit) : table.rows;
  const numeric = new Set(
    opts.numeric ?? cols.filter(i => table.rows.filter(r => r[i]?.text).every(r => amountOf(r[i].text) !== undefined || /%$/.test(r[i].text))),
  );
  const trailing = Boolean(opts.strike || opts.actions);
  const span = cols.length + (trailing ? 1 : 0) + (opts.check ? 1 : 0);
  return (
    <div className="mtable-wrap">
      <table className="mtable">
        <thead>
          <tr>
            {opts.check ? <th className="mtable-check">{opts.check}</th> : null}
            {cols.map(i => (
              <th key={i} className={numeric.has(i) ? 'is-num' : ''}>
                {table.header[i]}
              </th>
            ))}
            {trailing ? <th aria-label="Actions" /> : null}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, ri) => {
            const group = table.groups?.[ri] || '';
            const showGroup = group && group !== (table.groups?.[ri - 1] || '');
            const struck = row.some(c => c.struck);
            const name = row.find(c => c.text && amountOf(c.text) === undefined)?.text || 'this row';
            return (
              <Fragment key={`${row[0].r}`}>
                {showGroup ? (
                  <tr className="mtable-group">
                    <td colSpan={span}>{group}</td>
                  </tr>
                ) : null}
                <tr className={`${struck ? 'is-struck' : ''} ${opts.rowClass?.(row) || ''}`}>
                  {opts.check ? (
                    <td className="mtable-check">
                      <input
                        type="checkbox"
                        checked={struck}
                        onChange={() => void onSave([strikeEdit(row, !struck)])}
                        aria-label={`${opts.check}: ${name}`}
                        title={struck ? 'Un-cross it in the sheet' : `${opts.check} — crosses it out in the sheet`}
                      />
                    </td>
                  ) : null}
                  {cols.map(i => (
                    <td key={i} className={numeric.has(i) ? 'is-num' : ''}>
                      {opts.select?.col === i && row[i] ? (
                        <SelectCell cell={row[i]} options={opts.select.options} onSave={onSave} />
                      ) : (
                        <EditCell cell={row[i]} onSave={onSave} placeholder="" />
                      )}
                    </td>
                  ))}
                  {trailing ? (
                    <td className="mtable-act">
                      {opts.actions?.(row)}
                      {opts.strike ? (
                        <button
                          type="button"
                          className="row-action ghost"
                          onClick={() => void onSave([strikeEdit(row, !struck)])}
                          title={struck ? 'Un-cross it in the sheet' : 'Cross it out in the sheet'}
                        >
                          {struck ? opts.strike.off : opts.strike.on}
                        </button>
                      ) : null}
                    </td>
                  ) : null}
                </tr>
              </Fragment>
            );
          })}
          {opts.limit && table.rows.length > opts.limit ? (
            <tr className="mtable-more">
              <td colSpan={span}>+{table.rows.length - opts.limit} more in the sheet</td>
            </tr>
          ) : null}
        </tbody>
        {table.total && table.total.some(c => c.text) ? (
          <tfoot>
            <tr>
              {opts.check ? <td /> : null}
              {cols.map(i => (
                <td key={i} className={numeric.has(i) ? 'is-num' : ''}>
                  <EditCell cell={table.total![i]} onSave={onSave} placeholder="" />
                </td>
              ))}
              {trailing ? <td /> : null}
            </tr>
          </tfoot>
        ) : null}
        {opts.sumExcept ? (
          <tfoot className="mtable-sum">
            <tr>
              {opts.check ? <td /> : null}
              {cols.map((i, ci) => {
                const items = rows.filter(row => !opts.sumExcept!.test(row[0]?.text || ''));
                const vals = items.map(row => amountOf(row[i]?.text || '')).filter((v): v is number => v !== undefined);
                return (
                  <td key={i} className={numeric.has(i) ? 'is-num' : ''}>
                    {ci === 0 ? 'Total' : numeric.has(i) && vals.length ? money(vals.reduce((a, b) => a + b, 0)) : ''}
                  </td>
                );
              })}
              {trailing ? <td /> : null}
            </tr>
          </tfoot>
        ) : null}
      </table>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Layout pieces, three levels: Section (a card with a colored header) → Fold (a row that opens)
// → the table or list inside it. Every Section belongs to one money "tone" (cash, due, owed,
// plan, shop, save), and the color means the same thing everywhere on the page.
// ---------------------------------------------------------------------------

type Tone = 'cash' | 'due' | 'owed' | 'plan' | 'shop' | 'save' | 'card' | 'sub' | 'credit';
/** New look: the open tab, so a Section's fold is remembered per tab (moneyFolds NEW_FOLDS_KEY). Classic: null, nothing saved. */
const FoldScopeCtx = createContext<string | null>(null);

function Section({
  tone,
  title,
  figure,
  figureLabel,
  hint,
  href,
  className = '',
  children,
}: {
  tone: Tone;
  title: string;
  /** The one number this section is about */
  figure?: ReactNode;
  figureLabel?: string;
  hint?: string;
  href?: string;
  className?: string;
  children: ReactNode;
}) {
  // The one Money group (same frame as the Outstanding groups): tab-colour rail, a fold head
  // ▸ Title … figure, then the body. The hint sits as one quiet line at the top of the body.
  const scope = useContext(FoldScopeCtx);
  const foldKey = scope ? `${scope}|${foldLabel(title)}` : '';
  const [open, setOpenState] = useState(() => !(foldKey && isFoldShut(foldKey)));
  const setOpen = (v: boolean) => {
    setOpenState(v);
    if (foldKey) saveFold(foldKey, !v);
  };
  const [about, setAbout] = useState(false);
  return (
    <section className={`sk-group tone-${tone} skm-sec mg${open ? ' is-open' : ''} ${className}`} aria-label={title}>
      <header className="sk-ghead skm-head mg-head">
        <button type="button" className="mg-toggle" aria-expanded={open} onClick={() => setOpen(!open)} title={hint || undefined}>
          <Icon name="chevron" className="mg-chev" />
          <h2 className="sk-hl mg-title">{title}</h2>
        </button>
        {hint ? (
          <button type="button" className={`mg-info${about ? ' is-on' : ''}`} aria-label={`About ${title}`} aria-expanded={about} title={hint} onClick={() => { setAbout(!about); setOpen(true); }}>i</button>
        ) : null}
        {figure !== undefined ? (
          <div className="skm-fig mg-fig">
            <b>{figure}</b>
            {figureLabel ? <span className="sk-cap">{figureLabel}</span> : null}
          </div>
        ) : null}
        {href ? (
          <a className="mg-link" href={href} target="_blank" rel="noopener noreferrer" title="Open this part of the sheet">
            Sheet ↗
          </a>
        ) : null}
      </header>
      {open ? (
        <div className="sk-gbody skm-body mg-body">
          {hint && about ? <p className="sk-sec mg-hint">{hint}</p> : null}
          {children}
        </div>
      ) : null}
    </section>
  );
}

function Fold({
  title,
  meta,
  total,
  open = false,
  children,
}: {
  title: string;
  meta?: ReactNode;
  total?: ReactNode;
  open?: boolean;
  children: ReactNode;
}) {
  // A row that opens inside a Section: chevron · title · meta · total on the right.
  return (
    <details className="skm-fold mg mg-fold" open={open}>
      <summary className="mg-head">
        <Icon name="chevron" className="skm-fchev mg-chev" />
        <span className="skm-ftitle">{title}</span>
        {meta ? <span className="sk-sec skm-fmeta">{meta}</span> : null}
        {total ? <b className="skm-ftotal">{total}</b> : null}
      </summary>
      <div className="skm-fbody">{children}</div>
    </details>
  );
}

// ---------------------------------------------------------------------------
// Due list: dated money items grouped by day (this week) or by week (the next five)
// ---------------------------------------------------------------------------

/** One payment: compact row with BrandMark · name + inline meta · amount · one primary Paid button + ⋯ menu. */
function DueRow({ d, onPaid, showDay }: { d: BillDue; onPaid: (d: BillDue) => void; showDay: boolean }) {
  const [changing, setChanging] = useState(false);
  const panels = useMoneyPanels();
  const from = usePayFrom()(d);
  const kind = d.bill.kind;
  const [, provider, installment] = (d.bill.notes || '').split(' · ');
  const changed = billChangeText(d);
  const kindText = d.skipped ? 'Skipped' : kind === 'paylater' ? provider || 'Pay later' : kind ? MONEY_KINDS[kind].label : 'Bill';
  const metaParts = [
    showDay ? fromDayKey(d.due).toLocaleDateString([], { month: 'short', day: 'numeric' }) : '',
    d.days < 0 && !d.skipped ? `${-d.days}d late` : d.days === 0 ? 'Today' : '',
    kindText,
    installment || '',
    from ? withLast4(from) : '',
    changed || '',
  ].filter(Boolean);
  const { bind, menu, open } = useRowMenu(() => [
    { label: 'Details & history', onSelect: () => panels.openDue(d.key) },
    { label: changing ? 'Close quick edit' : 'Edit amount, date or skip', onSelect: () => setChanging(v => !v) },
    { label: 'Mark paid', onSelect: () => onPaid(d), hidden: Boolean(d.skipped) },
  ], d.bill.name);
  return (
    <>
      <li className={`mny-compact-row${d.skipped ? ' is-skipped' : d.days < 0 ? ` is-overdue${d.bill.nonCritical ? ' is-noncritical' : ''}${d.bill.priority ? ' is-priority' : ''}` : ''}`} style={{ '--ev': tint(kind ? MONEY_KINDS[kind].color : '#a8632a') } as React.CSSProperties} {...bind}>
        <BrandMark name={`${d.bill.name} ${d.bill.notes || ''}`} size={18} />
        <span className="mny-due-name">
          <ItemName id={d.key}>{d.bill.name}</ItemName>
          <FlagBadges d={d} />
          {metaParts.length ? <small className="mny-row-sub">{metaParts.join(' · ')}</small> : null}
        </span>
        <span className="mny-due-amt">{money(d.bill.amount) || '?'}</span>
        <span className="mny-due-tools">
          {d.skipped ? null : (
            <button type="button" className="sk-btn is-small mny-pay-btn" onClick={() => onPaid(d)} aria-label={`Mark ${d.bill.name} paid`} title="Mark paid on Life Hub">
              Paid
            </button>
          )}
          {d.skipped ? null : <BillPinButton due={d} className="sk-btn is-small mny-pin-btn" />}
          <button type="button" className="shop-more" aria-haspopup="menu" aria-label={`More for ${d.bill.name}`} title="More (or right-click / long-press)" onClick={e => open(e.currentTarget)}>⋯</button>
        </span>
        {menu}
      </li>
      {changing ? (
        <li className="mny-due-edit">
          <BillChangeForm due={d} onDone={() => setChanging(false)} />
        </li>
      ) : null}
    </>
  );
}

/** Days folded in the 7-day list, remembered on this device (past days drop out). */
function useFoldedDays(): [Set<string>, (day: string) => void] {
  const [folded, setFolded] = useState<string[]>(() => readSaved<string[]>(STORAGE_KEYS.moneyFoldedDays, []));
  const toggle = (day: string) => {
    const today = dayKey(new Date());
    setFolded(cur => {
      const next = (cur.includes(day) ? cur.filter(k => k !== day) : [...cur, day]).filter(k => k >= today);
      writeSaved(STORAGE_KEYS.moneyFoldedDays, next);
      return next;
    });
  };
  return [new Set(folded), toggle];
}

function IncomingRow({ d, showDay }: { d: IncomingDue; showDay: boolean }) {
  return (
    <li className="is-incoming" style={{ '--ev': tint('#14b8a6') } as React.CSSProperties}>
      {showDay ? <span className="mny-due-day">{fromDayKey(d.due).toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' })}</span> : null}
      <span className="mny-due-kind">Incoming</span>
      <span className="mny-due-name">
        <FinanceLabel id={`incoming:${d.item.id}`} name={d.item.source} />
        {d.item.cycle !== 'once' ? <small> · {d.item.cycle}</small> : null}
      </span>
      <span className="mny-due-amt is-in">+{money(d.item.amount) || '?'}</span>
      <span className="mny-due-tools" />
    </li>
  );
}

function DueList({
  dues,
  onPaid,
  by,
  days,
  overdue = [],
  incoming = [],
}: {
  dues: BillDue[];
  onPaid: (d: BillDue) => void;
  by: 'day' | 'week';
  days: number;
  /** Shown first, as its own "Overdue" group */
  overdue?: BillDue[];
  incoming?: IncomingDue[];
}) {
  const today = startOfDay(new Date());
  const [folded, toggleFold] = useFoldedDays();
  const upcoming = dues.filter(d => d.days >= 0 && d.days <= days);
  const inUpcoming = incoming.filter(d => d.days >= 0 && d.days <= days);
  const groupKey = (due: string) => (by === 'day' ? due : dayKey(startOfWeek(fromDayKey(due))));
  const groups = new Map<string, { out: BillDue[]; in: IncomingDue[] }>();
  const slot = (k: string) => groups.get(k) || (groups.set(k, { out: [], in: [] }), groups.get(k)!);
  for (const d of upcoming) slot(groupKey(d.due)).out.push(d);
  for (const d of inUpcoming) slot(groupKey(d.due)).in.push(d);
  const keys = [...groups.keys()].sort();
  const label = (k: string) => {
    if (by === 'day') return dayName(fromDayKey(k));
    const weeksOut = Math.round((fromDayKey(k).getTime() - startOfWeek(today).getTime()) / (7 * 86_400_000));
    return weeksOut === 0 ? 'This week' : weeksOut === 1 ? 'Next week' : `Week of ${fromDayKey(k).toLocaleDateString([], { month: 'short', day: 'numeric' })}`;
  };
  if (!keys.length && !overdue.length) return <p className="mny-empty">Nothing due{by === 'day' ? ' in the next 7 days' : ''}. Nice.</p>;
  const sumOut = (list: BillDue[]) => money(list.filter(d => !d.skipped).reduce((s, d) => s + (d.bill.amount || 0), 0));
  const dayGroup = (k: string, title: string, out: BillDue[], inc: IncomingDue[], extra = '') => {
    const isFolded = folded.has(k);
    const n = out.length + inc.length;
    return (
      <div key={k} className={`mny-due-group${isFolded ? ' is-folded' : ''}${extra}`}>
        <h3>
          <button type="button" className="mny-due-fold" aria-expanded={!isFolded} onClick={() => toggleFold(k)}>
            <span className="mny-fold-chev" aria-hidden="true" />
            <span>{title}</span>
            {isFolded ? <small>{n} {n === 1 ? 'item' : 'items'}</small> : null}
          </button>
          <b>{out.length ? sumOut(out) : ''}</b>
        </h3>
        {isFolded ? null : (
          <ul>
            {out.map(d => (
              <DueRow key={d.key} d={d} onPaid={onPaid} showDay={extra !== '' || by === 'week'} />
            ))}
            {inc.map(d => (
              <IncomingRow key={d.key} d={d} showDay={by === 'week'} />
            ))}
          </ul>
        )}
      </div>
    );
  };
  return (
    <div className="mny-due">
      {overdue.length ? dayGroup('overdue', 'Overdue', overdue, [], ' is-overdue-group') : null}
      {keys.map((k, gi) => {
        const g = groups.get(k)!;
        if (by === 'week') {
          return (
            <Fold key={k} title={label(k)} meta={`${g.out.length} payments${g.in.length ? ` · ${g.in.length} incoming` : ''}`} total={sumOut(g.out)} open={gi === 0}>
              <ul>
                {g.out.map(d => (
                  <DueRow key={d.key} d={d} onPaid={onPaid} showDay />
                ))}
                {g.in.map(d => (
                  <IncomingRow key={d.key} d={d} showDay />
                ))}
              </ul>
            </Fold>
          );
        }
        return dayGroup(k, label(k), g.out, g.in);
      })}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Accounts + cards
// ---------------------------------------------------------------------------

/** An account amount: one click edits, a double click opens the account. */
function AcctCell({ cell, name, onSave }: { cell?: Cell; name: string; onSave: Save }) {
  const panels = useMoneyPanels();
  return <EditCell cell={cell} onSave={onSave} className="is-num" placeholder="—" onOpen={() => panels.openAccount(name)} />;
}

/** An account name that opens its panel (Accounts & cards, balancing sheet). */
function AccountName({ name }: { name: string }) {
  const panels = useMoneyPanels();
  return (
    <button type="button" className="mny-accts-name mny-item-link" onClick={() => panels.openAccount(name)} title="Account details">
      <FinanceLabel id={`account:${metaName(name)}`} name={name} />
    </button>
  );
}

function AccountsList({ model, onSave, only }: { model: MoneyModel; onSave: Save; only?: 1 | 2 }) {
  const accts = model.accounts;
  if (!accts) return null;
  const show = (i: 1 | 2) => !only || only === i;
  return (
    <ul className={`mny-accts${only ? ' is-single' : ''}`}>
      <li className="mny-accts-head">
        <span>Account</span>
        {show(1) ? <span>Checking</span> : null}
        {show(2) ? <span>Savings</span> : null}
      </li>
      {accts.rows.map(r => (
        <li key={r[0].r}>
          <AccountName name={r[0].text} />
          {show(1) ? <AcctCell cell={r[1]} name={r[0].text} onSave={onSave} /> : null}
          {show(2) ? <AcctCell cell={r[2]} name={r[0].text} onSave={onSave} /> : null}
        </li>
      ))}
      {accts.total ? (
        <li className="mny-accts-total">
          <span>All accounts</span>
          {show(1) ? <EditCell cell={accts.total[1]} onSave={onSave} className="is-num" placeholder="" /> : null}
          {show(2) ? <EditCell cell={accts.total[2]} onSave={onSave} className="is-num" placeholder="" /> : null}
        </li>
      ) : null}
    </ul>
  );
}

// ---------------------------------------------------------------------------
// This month: every payment this month — paid ✓, charged, skipped, still to pay — like the sheet
// ---------------------------------------------------------------------------

/** Kinds that take themselves out (subscriptions, pay later, planned transfers). */
const shortDate = (k: string) => fromDayKey(k).toLocaleDateString([], { month: 'short', day: 'numeric' });

type MonthState = 'paid' | 'crossed' | 'charged' | 'skipped' | 'late' | 'today' | 'soon' | 'later';

/** Rows crossed out in the sheet — that's how the sheet marks a payment handled. */
const CROSSED = 'crossed:';

function monthState(d: BillDue, paidAt: Record<string, string>): MonthState {
  if (d.bill.id.startsWith(CROSSED)) return 'crossed';
  if (d.skipped) return 'skipped';
  if (paidAt[d.key]) return 'paid';
  // Past its day and not marked: overdue. Nothing is ever assumed charged — only a Paid click or the sheet's cross-off counts.
  if (d.days < 0) return 'late';
  if (d.days === 0) return 'today';
  return d.days <= 7 ? 'soon' : 'later';
}

const STATE_TEXT: Record<MonthState, (d: BillDue, paidAt: Record<string, string>) => string> = {
  paid: (d, p) => `Paid ${new Date(p[d.key]).toLocaleDateString([], { month: 'short', day: 'numeric' })}`,
  crossed: () => 'Crossed off',
  charged: () => 'Charged',
  skipped: () => 'Skipped',
  late: () => 'Overdue · not marked paid',
  today: () => 'Today',
  soon: d => (d.days === 1 ? 'Tomorrow' : `In ${d.days} days`),
  later: d => `In ${d.days} days`,
};

const payByText = (k: string) => fromDayKey(k).toLocaleDateString([], { month: 'short', day: 'numeric' });

function kindLabel(d: BillDue): string {
  const k = d.bill.kind;
  if (k === 'paylater') return (d.bill.notes || '').split(' · ')[1] || 'Pay later';
  return k ? MONEY_KINDS[k].label : 'Bill';
}

function MonthRow({ d, paidAt, onPaid, fullDate = false }: { d: BillDue; paidAt: Record<string, string>; onPaid: (d: BillDue) => void; fullDate?: boolean }) {
  const panels = useMoneyPanels();
  const state = monthState(d, paidAt);
  const day = fromDayKey(d.due);
  const done = state === 'paid' || state === 'crossed' || state === 'charged' || state === 'skipped';
  const installment = d.bill.kind === 'paylater' ? (d.bill.notes || '').split(' · ')[2] : '';
  const from = usePayFrom()(d);
  const canUndo = state === 'paid' || state === 'crossed';
  const subParts = [
    kindLabel(d),
    installment || '',
    from ? withLast4(from) : '',
    billChangeText(d) || '',
    state === 'late' ? `${-d.days}d late` : state === 'today' ? 'Due today' : done ? STATE_TEXT[state](d, paidAt) : '',
  ].filter(Boolean);
  const { bind, menu, open } = useRowMenu(() => [
    { label: 'Details & edit', onSelect: () => panels.openDue(d.key) },
    { label: 'Mark paid', onSelect: () => onPaid(d), hidden: done },
    { label: 'Undo paid', onSelect: () => requestUnpayBill(d.key), hidden: !canUndo },
  ], d.bill.name);
  return (
    <li className={`mm-row is-${state}${d.bill.nonCritical ? ' is-noncritical' : ''}${d.bill.priority ? ' is-priority' : ''}`} style={{ '--ev': tint(d.bill.kind ? MONEY_KINDS[d.bill.kind].color : '#a8632a') } as React.CSSProperties} {...bind}>
      <span className="mm-day" aria-label={day.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' })}>
        <b>{day.getDate()}</b>
        <small>{day.toLocaleDateString([], fullDate ? { month: 'short' } : { weekday: 'short' })}</small>
      </span>
      <BrandMark name={`${d.bill.name} ${d.bill.notes || ''}`} size={18} />
      <span className="mm-name">
        <span className="mm-title-line">
          <ItemName id={d.key}>{d.bill.name}</ItemName>
          <FlagBadges d={d} />
        </span>
        {subParts.length ? <small className="mm-sub">{subParts.join(' · ')}</small> : null}
      </span>
      <span className="mm-amt">{money(d.bill.amount) || '?'}</span>
      <span className="mm-tools">
        {done ? (
          canUndo ? (
            <button type="button" className="mny-paid-pill" onClick={() => requestUnpayBill(d.key)} aria-label={`Undo paid for ${d.bill.name}`} title="Paid — click to undo">
              ✓ Paid
            </button>
          ) : (
            <span className="mny-paid-pill is-static">✓</span>
          )
        ) : (
          <button type="button" className={`sk-btn is-small mny-pay-btn${state === 'late' ? ' is-late' : ''}`} onClick={() => onPaid(d)} aria-label={`Mark ${d.bill.name} paid`}>
            Paid
          </button>
        )}
        <button type="button" className="shop-more" aria-haspopup="menu" aria-label={`More for ${d.bill.name}`} title="More (or right-click / long-press)" onClick={e => open(e.currentTarget)}>⋯</button>
      </span>
      {menu}
    </li>
  );
}

function MonthView({
  dues: allDues,
  paidAt,
  model,
  onPaid,
  kinds,
  hidePaid = false,
  foldPaid = false,
  carry = [],
}: {
  dues: BillDue[];
  /** Unpaid payments from earlier months: kept in the Still to pay list so nothing drops off at month end */
  carry?: BillDue[];
  paidAt: Record<string, string>;
  model: MoneyModel;
  onPaid: (d: BillDue) => void;
  /** Only these kinds (the Bills tab shows just bills) */
  kinds?: string[];
  hidePaid?: boolean;
  /** Paid / crossed-off rows leave the week lists and sit in a folded "Paid this month" list at the bottom */
  foldPaid?: boolean;
}) {
  const today = startOfDay(new Date());
  const [flat, setFlat] = useState(() => readSaved<boolean>('lifehub-money-still-to-pay', false));
  const pickView = (v: boolean) => {
    setFlat(v);
    writeSaved('lifehub-money-still-to-pay', v);
  };
  const dues = kinds ? allDues.filter(d => kinds.includes(d.bill.kind || 'bill')) : allDues;
  const all = ledgerMonthRows(dues, model.items.filter(i => !kinds || kinds.includes(i.kind)), today);
  const counted = all.filter(d => !d.skipped);
  const total = counted.reduce((s, d) => s + (d.bill.amount || 0), 0);
  const doneList = counted.filter(d => ['paid', 'crossed', 'charged'].includes(monthState(d, paidAt)));
  const done = doneList.reduce((s, d) => s + (d.bill.amount || 0), 0);
  const late = counted.filter(d => monthState(d, paidAt) === 'late');
  const left = total - done;
  const pct = total ? Math.round((done / total) * 100) : 0;
  const byKind = (['bill', 'card', 'paylater', 'cash', 'sub', 'plan'] as const)
    .map(k => ({ k, sum: counted.filter(d => d.bill.kind === k).reduce((s, d) => s + (d.bill.amount || 0), 0) }))
    .filter(x => x.sum > 0);
  // Weeks of the month: 1–7, 8–14, 15–21, 22–28, 29–end.
  const weeks = new Map<number, BillDue[]>();
  for (const d of all) {
    const w = Math.floor((fromDayKey(d.due).getDate() - 1) / 7);
    weeks.set(w, [...(weeks.get(w) || []), d]);
  }
  // Not paid, not crossed off, not skipped: overdue first, then by date — no weeks.
  const monthKeys = new Set(all.map(d => d.key));
  const carried = carry.filter(d => !monthKeys.has(d.key) && !d.skipped && (!kinds || kinds.includes(d.bill.kind || 'bill')));
  const stillToPay = [...counted, ...carried]
    .filter(d => !['paid', 'crossed', 'charged'].includes(monthState(d, paidAt)))
    .sort((a, b) => Number(monthState(b, paidAt) === 'late') - Number(monthState(a, paidAt) === 'late') || a.due.localeCompare(b.due));
  const monthName = today.toLocaleDateString([], { month: 'long' });
  const lastDay = new Date(today.getFullYear(), today.getMonth() + 1, 0).getDate();
  const thisWeek = Math.floor((today.getDate() - 1) / 7);
  const firstWeek = Math.min(...weeks.keys());
  const lateIn = (list: BillDue[]) => list.filter(d => monthState(d, paidAt) === 'late').length;
  if (!all.length) return <p className="mny-empty">Nothing in {monthName} yet.</p>;
  return (
    <div className="mm">
      <div className="mm-top">
        <div className="mm-progress">
          <div className="mm-progress-figs">
            <span>
              <b>{money(done)}</b> paid
            </span>
            <span>
              <b>{money(left)}</b> left of {money(total)}
            </span>
          </div>
          <div className="mm-bar" role="img" aria-label={`${pct}% of ${monthName}'s payments done`}>
            {byKind.map(x => (
              <i key={x.k} style={{ width: `${(x.sum / (total || 1)) * 100}%`, background: tint(MONEY_KINDS[x.k].color) }} />
            ))}
            <em style={{ width: `${pct}%` }} />
          </div>
          <div className="mm-legend">
            {byKind.map(x => (
              <span key={x.k}>
                <i style={{ background: tint(MONEY_KINDS[x.k].color) }} />
                {MONEY_KINDS[x.k].plural} {money(x.sum)}
              </span>
            ))}
          </div>
        </div>
        <div className="mm-counts">
          <span className="is-paid">
            <b>{doneList.length}</b> done
          </span>
          <span>
            <b>{counted.length - doneList.length - late.length}</b> to go
          </span>
          {late.length ? (
            <span className="is-late">
              <b>{late.length}</b> not marked
            </span>
          ) : null}
        </div>
      </div>
      <div className="mm-views" role="group" aria-label="How to list payments">
        <button type="button" className={`mny-btn${flat ? '' : ' is-on'}`} aria-pressed={!flat} onClick={() => pickView(false)}>By week</button>
        <button type="button" className={`mny-btn${flat ? ' is-on' : ''}`} aria-pressed={flat} onClick={() => pickView(true)}>Still to pay</button>
      </div>
      {flat ? (
        <ul className="mm-flat">
          {stillToPay.length ? (
            <li className="mm-flat-sum">
              <b>{stillToPay.length}</b> to pay · <b>{money(stillToPay.reduce((t, d) => t + (d.bill.amount || 0), 0))}</b>
              {stillToPay.some(d => monthState(d, paidAt) === 'late') ? ` · ${stillToPay.filter(d => monthState(d, paidAt) === 'late').length} overdue first` : ''}
            </li>
          ) : null}
          {stillToPay.length ? stillToPay.map(d => <MonthRow key={d.key} d={d} paidAt={paidAt} onPaid={onPaid} fullDate />) : <li className="mny-empty">Everything is paid. 🎉</li>}
        </ul>
      ) : null}
      {flat ? null : [...weeks.entries()].map(([w, list]) => {
        const from = w * 7 + 1;
        const to = Math.min(from + 6, lastDay);
        // Live: what's still unpaid this week (Paid on Life Hub or crossed off in the sheet drops out)
        const owedAll = list.filter(d => !d.skipped);
        const sum = owedAll.filter(d => !['paid', 'crossed', 'charged'].includes(monthState(d, paidAt))).reduce((s, d) => s + (d.bill.amount || 0), 0);
        const weekTotal = owedAll.reduce((s, d) => s + (d.bill.amount || 0), 0);
        const allDone = list.every(d => ['paid', 'crossed', 'charged', 'skipped'].includes(monthState(d, paidAt)));
        return (
          <details key={w} className={`mm-week${w === thisWeek ? ' is-now' : ''}${allDone ? ' is-done' : ''}`} open={w === thisWeek || (!weeks.has(thisWeek) && w === firstWeek)}>
            <summary>
              <span className="mny-fold-chev" aria-hidden="true" />
              <span className="mm-week-name">
                {today.toLocaleDateString([], { month: 'short' })} {from}–{to}
              </span>
              {w === thisWeek ? <span className="mm-now">This week</span> : allDone ? <span className="mm-donechip">✓ All done</span> : null}
              {lateIn(list) ? <span className="mg-late" title={`${lateIn(list)} overdue in this week`}>{lateIn(list)}</span> : null}
              <span className="mm-week-sum" title={`${money(weekTotal)} total this week`}>
                {money(sum)} <small>left</small>
              </span>
            </summary>
            <ul>
              {hidePaid && list.every(d => isLedgerPaid(d, paidAt)) ? <li className="mny-empty">Paid items hidden.</li> : null}
              {foldPaid && list.every(d => isLedgerPaid(d, paidAt)) ? <li className="mny-empty">All paid — see Paid this month below.</li> : null}
              {list.filter(d => !(hidePaid || foldPaid) || !isLedgerPaid(d, paidAt)).map(d => (
                <MonthRow key={d.key} d={d} paidAt={paidAt} onPaid={onPaid} />
              ))}
            </ul>
          </details>
        );
      })}
      {foldPaid && all.some(d => isLedgerPaid(d, paidAt)) ? (
        <details className="mm-week is-done mm-paidfold">
          <summary>
            <span className="mny-fold-chev" aria-hidden="true" />
            <span className="mm-week-name">Paid this month</span>
            <span className="mm-donechip">✓ {all.filter(d => isLedgerPaid(d, paidAt)).length}</span>
            <span className="mm-week-sum">{money(all.filter(d => isLedgerPaid(d, paidAt)).reduce((t, d) => t + (d.bill.amount || 0), 0))}</span>
          </summary>
          <ul>
            {all.filter(d => isLedgerPaid(d, paidAt)).sort((a, b) => a.due.localeCompare(b.due)).map(d => (
              <MonthRow key={d.key} d={d} paidAt={paidAt} onPaid={onPaid} fullDate />
            ))}
          </ul>
        </details>
      ) : null}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Credit cards: one tile per card — balance, how much of the limit is used, this month's minimum
// ---------------------------------------------------------------------------

function nextMonth(key: string): string {
  const d = fromDayKey(key);
  const n = new Date(d.getFullYear(), d.getMonth() + 1, 1);
  return dayKey(new Date(n.getFullYear(), n.getMonth(), Math.min(d.getDate(), new Date(n.getFullYear(), n.getMonth() + 1, 0).getDate())));
}

function CardTiles({ model, dues, paidAt, onPaid, onSave }: { model: MoneyModel; dues: BillDue[]; paidAt: Record<string, string>; onPaid: (d: BillDue) => void; onSave: Save }) {
  const cards = cardSummaries(model);
  const panels = useMoneyPanels();
  const [open, setOpen] = useState<string | null>(null);
  const today = startOfDay(new Date());
  return (
    <ul className="cc-grid">
      {cards.map(c => {
        const bal = amountOf(c.balance?.text || '') || 0;
        const avail = amountOf(c.available?.text || '');
        const limit = amountOf(c.limit?.text || '') ?? (avail !== undefined ? bal + avail : undefined);
        const used = limit ? Math.min(100, Math.round((bal / limit) * 100)) : undefined;
        const level = used === undefined ? '' : used <= 10 ? 'is-great' : used <= 30 ? 'is-ok' : 'is-high';
        // This month's minimum, as a payment occurrence (so Paid here is the same Paid everywhere).
        const item = c.min ? model.items.find(i => i.kind === 'card' && i.cells.amount && i.cells.amount.r === c.min!.r && i.cells.amount.c === c.min!.c) : undefined;
        const due = item ? dues.find(d => d.key === item.id) : undefined;
        const paid = item ? paidAt[item.id] : undefined;
        const minAmt = item?.amount;
        let status: { text: string; tone: string; sub?: string };
        if (!item || !minAmt) status = { text: bal > 0 ? 'No minimum listed' : 'Nothing owed', tone: 'is-quiet' };
        else if (paid)
          status = {
            text: `✓ Paid ${new Date(paid).toLocaleDateString([], { month: 'short', day: 'numeric' })}`,
            tone: 'is-paid',
            sub: item.date ? `Next about ${shortDate(nextMonth(item.date))}` : undefined,
          };
        else if (item.skipped)
          status = { text: '✓ Crossed off', tone: 'is-paid', sub: item.date ? `Next about ${shortDate(nextMonth(item.date))}` : undefined };
        else if (item.date) {
          const days = Math.round((fromDayKey(item.date).getTime() - today.getTime()) / 86_400_000);
          status =
            days < 0
              ? { text: `Was due ${shortDate(item.date)}`, tone: 'is-late', sub: 'Not marked paid' }
              : { text: days === 0 ? 'Due today' : days === 1 ? 'Due tomorrow' : `Due ${shortDate(item.date)}`, tone: days <= 3 ? 'is-soon' : '', sub: days > 1 ? `in ${days} days` : undefined };
        } else status = { text: 'Minimum due', tone: '' };
        const isOpen = open === c.name;
        return (
          <li key={c.name} className={`cc-tile ${level}`}>
            <div className="cc-head">
              <button type="button" className="mny-item-link" onClick={() => panels.openCard(c.name.replace(/\s+/g, ' '))} title="Card details"><strong><FinanceLabel id={`card:${metaName(c.name)}`} name={c.name} /></strong>{last4Of(c.name) ? <small className="cc-l4"> •{last4Of(c.name)}</small> : null}</button>
              {used !== undefined ? <span className="cc-used">{used}% used</span> : <span className="cc-used" title="Type its limit in More Cards (Randy tab, Limit column) to include it in % used">Limit unknown</span>}
            </div>
            <div className="cc-bal">
              <b>{c.balance?.text || '$0'}</b>
              <span>{limit ? `of ${money(limit)}` : c.available?.text ? `${c.available.text} free` : ''}</span>
            </div>
            <div className="cc-bar" aria-hidden="true">
              <i style={{ width: `${used ?? 0}%` }} />
              <em />
            </div>
            <div className={`cc-min ${status.tone}`}>
              <span className="cc-min-amt">{minAmt ? `${money(minAmt)} min` : ''}</span>
              <span className="cc-min-status">
                {status.text}
                {status.sub ? <small>{status.sub}</small> : null}
              </span>
            </div>
            <div className="cc-tools">
              {due && !paid && !due.skipped ? (
                <>
                  <button type="button" className="sk-btn is-small is-prominent" onClick={() => onPaid(due)}>
                    Paid
                  </button>
                  <BillPinButton due={due} className="sk-btn is-small" />
                </>
              ) : null}
              <button type="button" className="sk-btn is-small" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : c.name)}>
                {isOpen ? 'Close' : 'Edit'}
              </button>
            </div>
            {isOpen ? (
              <div className="mny-card-detail">
                <label>
                  <span>Balance</span>
                  <EditCell cell={c.balance} onSave={onSave} />
                </label>
                <label>
                  <span>Available</span>
                  <EditCell cell={c.available} onSave={onSave} />
                </label>
                {c.min ? (
                  <label>
                    <span>Minimum</span>
                    <EditCell cell={c.min} onSave={onSave} />
                  </label>
                ) : null}
                {c.minDate ? (
                  <label>
                    <span>Min due</span>
                    <EditCell cell={c.minDate} onSave={onSave} />
                  </label>
                ) : null}
              </div>
            ) : null}
          </li>
        );
      })}
      <ExtraCardTiles sheetNames={cards.map(c => c.name)} />
    </ul>
  );
}

/** Cards that live on Life Hub only (not in the sheet): placeholders until the real figures arrive. */
function ExtraCardTile({ card }: { card: ExtraCard }) {
  const fields: Array<['limit' | 'balance' | 'fee', string]> = [['limit', 'Limit'], ['balance', 'Balance'], ['fee', 'Monthly fee']];
  const bal = card.balance ?? 0;
  const used = card.limit ? Math.min(100, Math.round((bal / card.limit) * 100)) : undefined;
  return (
    <li className="cc-tile">
      <div className="cc-head">
        <strong>{card.name}</strong>{last4Of(card.name) ? <small className="cc-l4"> •{last4Of(card.name)}</small> : null}
        <span className="cc-used">{card.limit === undefined && card.balance === undefined && card.fee === undefined ? 'Placeholder' : used !== undefined ? `${used}% used` : 'Added here'}</span>
      </div>
      <div className="cc-bal">
        <b>{card.balance !== undefined ? money(card.balance) : '—'}</b>
        <span>{card.limit !== undefined ? `of ${money(card.limit)}` : 'limit not set'}</span>
      </div>
      <div className="cc-bar" aria-hidden="true">
        <i style={{ width: `${used ?? 0}%` }} />
        <em />
      </div>
      <div className="mny-card-detail">
        {fields.map(([k, label]) => (
          <label key={k}>
            <span>{label}</span>
            <input
              inputMode="decimal"
              defaultValue={card[k] ?? ''}
              placeholder="—"
              onBlur={e => {
                const raw = e.target.value.replace(/[$,\s]/g, '');
                const n = raw === '' ? undefined : Number(raw);
                if (n === undefined || !Number.isNaN(n)) updateExtraCard(card.id, { [k]: n });
              }}
            />
          </label>
        ))}
        <label>
          <span>Note</span>
          <input defaultValue={card.note || ''} placeholder="—" onBlur={e => updateExtraCard(card.id, { note: e.target.value.trim() || undefined })} />
        </label>
      </div>
    </li>
  );
}

/** Placeholder cards added on Life Hub; one that's now in the sheet (e.g. Atlas under "More Cards") shows once, from the sheet. */
function ExtraCardTiles({ sheetNames = [] }: { sheetNames?: string[] }) {
  const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
  const cards = useExtraCards().filter(c => !sheetNames.some(n => norm(n) === norm(c.name)));
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  return (
    <>
      {cards.map(c => (
        <ExtraCardTile key={c.id} card={c} />
      ))}
      <li className="cc-tile">
        {adding ? (
          <form
            onSubmit={e => {
              e.preventDefault();
              if (!name.trim()) return;
              addExtraCard({ name });
              setName('');
              setAdding(false);
            }}
          >
            <input value={name} onChange={e => setName(e.target.value)} placeholder="Card name" aria-label="Card name" autoFocus />
            <button type="submit" className="sk-btn is-small is-prominent">Add</button>
          </form>
        ) : (
          <button type="button" className="sk-btn is-small" onClick={() => setAdding(true)}>+ Add a card</button>
        )}
      </li>
    </>
  );
}

// ---------------------------------------------------------------------------
// Subscriptions: everything that charges you on its own — the sheet's list plus ones added here
// ---------------------------------------------------------------------------

type SubRow = {
  key: string;
  name: string;
  amount?: number;
  /** Day of the month it charges */
  day?: number;
  date?: string;
  status: 'active' | 'trial' | 'paused' | 'skipped' | 'cancelled';
  from: 'sheet' | 'hub';
  row?: Cell[];
  sub?: LifeSub;
};

function SubAdd({ onDone, kind = 'sub' }: { onDone: () => void; kind?: 'sub' | 'bill' | 'loan' }) {
  const noun = kind === 'loan' ? 'loan' : kind === 'bill' ? 'bill' : 'subscription';
  const [name, setName] = useState('');
  const [amount, setAmount] = useState('');
  const [day, setDay] = useState(String(new Date().getDate()));
  const [status, setStatus] = useState<'active' | 'trial'>('active');
  const [cycle, setCycle] = useState<'monthly' | 'yearly'>('monthly');
  const [month, setMonth] = useState(new Date().getMonth());
  const [note, setNote] = useState('');
  // Bills only: routine (every month) or non-routine (one time / a set number of monthly payments).
  const [repeat, setRepeat] = useState<'routine' | 'once' | 'months'>('routine');
  const [first, setFirst] = useState(() => dayKey(new Date()));
  const [times, setTimes] = useState('2');
  const oneOff = kind === 'bill' && repeat !== 'routine';
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const amt = amountOf(amount);
    if (oneOff) {
      const n = repeat === 'once' ? 1 : Math.round(Number(times));
      if (!name.trim() || !/^\d{4}-\d{2}-\d{2}$/.test(first) || !(n >= 1 && n <= 36)) return;
      setBillEnd(billRuleKey({ name: name.trim(), kind: 'bill' }), null);
      addLifeSub({ name, kind: 'bill', amount: amt, day: Number(first.slice(8)), cycle: 'monthly', start: first, times: n, status: 'active', note: note.trim() || undefined });
      onDone();
      return;
    }
    const d = Number(day);
    if (!name.trim() || !(d >= 1 && d <= 31)) return;
    setBillEnd(billRuleKey({ name: name.trim(), kind: kind === 'sub' ? 'sub' : 'bill' }), null);
    addLifeSub({ name, kind: kind === 'sub' ? undefined : kind, amount: amt, day: d, cycle, month: cycle === 'yearly' ? month : undefined, status, note: note.trim() || undefined });
    onDone();
  };
  return (
    <form className="sub-form" onSubmit={submit} onKeyDown={e => e.key === 'Escape' && onDone()}>
      <label className="sub-form-wide">
        <span>{kind === 'sub' ? 'Subscription' : kind === 'loan' ? 'Loan' : 'Bill'}</span>
        <input autoFocus value={name} onChange={e => setName(e.target.value)} placeholder={kind === 'sub' ? 'e.g. Netflix' : kind === 'loan' ? 'e.g. Car loan' : 'e.g. Water bill'} required />
      </label>
      <label>
        <span>Amount</span>
        <input inputMode="decimal" value={amount} onChange={e => setAmount(e.target.value)} placeholder="$9.99" />
      </label>
      {kind === 'bill' ? (
        <label>
          <span>How often</span>
          <select value={repeat} onChange={e => setRepeat(e.target.value as 'routine' | 'once' | 'months')}>
            <option value="routine">Every month (routine)</option>
            <option value="once">Just once</option>
            <option value="months">A few months, then done</option>
          </select>
        </label>
      ) : null}
      {oneOff ? (
        <>
          <label>
            <span>{repeat === 'once' ? 'Due on' : 'First payment'}</span>
            <input type="date" value={first} onChange={e => setFirst(e.target.value)} required />
          </label>
          {repeat === 'months' ? (
            <label>
              <span>Payments</span>
              <input type="number" min={2} max={36} value={times} onChange={e => setTimes(e.target.value)} required />
            </label>
          ) : null}
        </>
      ) : (
      <>
      <label>
        <span>Charges on day</span>
        <input type="number" min={1} max={31} value={day} onChange={e => setDay(e.target.value)} required />
      </label>
      <label>
        <span>Every</span>
        <select value={cycle} onChange={e => setCycle(e.target.value as 'monthly' | 'yearly')}>
          <option value="monthly">Month</option>
          <option value="yearly">Year</option>
        </select>
      </label>
      {cycle === 'yearly' ? (
        <label>
          <span>In</span>
          <select value={month} onChange={e => setMonth(Number(e.target.value))}>
            {Array.from({ length: 12 }, (_, i) => (
              <option key={i} value={i}>
                {new Date(2026, i, 1).toLocaleDateString([], { month: 'long' })}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      </>
      )}
      {kind === 'sub' ? (
      <label>
        <span>Status</span>
        <select value={status} onChange={e => setStatus(e.target.value as 'active' | 'trial')}>
          <option value="active">Active</option>
          <option value="trial">Free trial</option>
        </select>
      </label>
      ) : null}
      <label className="sub-form-wide">
        <span>Note</span>
        <input value={note} onChange={e => setNote(e.target.value)} placeholder={kind === 'sub' ? 'Optional — e.g. cancel before the trial ends' : 'Optional'} />
      </label>
      <div className="sub-form-actions">
        <button type="submit" className="sk-btn is-small is-prominent">
          Add {noun}
        </button>
        <button type="button" className="sk-btn is-small" onClick={onDone}>
          Cancel
        </button>
      </div>
    </form>
  );
}

const numIn = (v: string) => (v.trim() === '' ? undefined : Number(v.replace(/[$,%\s]/g, '')));

/** A loan added on Life Hub: a row in the Loans table with its balance, rate and payments, and a monthly payment on every list. */
function LoanAdd({ onDone }: { onDone: () => void }) {
  const [f, setF] = useState({ name: '', what: '', bal: '', principal: '', apr: '', payment: '', day: '', left: '' });
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const day = Number(f.day);
    if (!f.name.trim() || !(day >= 1 && day <= 31)) return;
    setBillEnd(billRuleKey({ name: f.name.trim(), kind: 'bill' }), null);
    addLifeSub({ name: f.name, kind: 'loan', amount: numIn(f.payment), day, cycle: 'monthly', status: 'active', note: f.what.trim() || undefined });
    setMeta(`loan:${metaName(f.name)}`, { bal: numIn(f.bal), principal: numIn(f.principal), apr: numIn(f.apr), paymentsLeft: numIn(f.left) });
    onDone();
  };
  return (
    <form className="sub-form" onSubmit={submit} onKeyDown={e => e.key === 'Escape' && onDone()}>
      <label className="sub-form-wide"><span>Loan</span><input autoFocus value={f.name} onChange={set('name')} placeholder="e.g. Car loan" required /></label>
      <label className="sub-form-wide"><span>Lender / what it’s for</span><input value={f.what} onChange={set('what')} placeholder="Optional" /></label>
      <label><span>Balance left</span><input inputMode="decimal" value={f.bal} onChange={set('bal')} placeholder="$" /></label>
      <label><span>Principal</span><input inputMode="decimal" value={f.principal} onChange={set('principal')} placeholder="$ original" /></label>
      <label><span>Rate (APR %)</span><input inputMode="decimal" value={f.apr} onChange={set('apr')} placeholder="%" /></label>
      <label><span>Monthly payment</span><input inputMode="decimal" value={f.payment} onChange={set('payment')} placeholder="$" /></label>
      <label><span>Due day</span><input type="number" min={1} max={31} value={f.day} onChange={set('day')} required /></label>
      <label><span>Payments left</span><input type="number" min={0} value={f.left} onChange={set('left')} /></label>
      <div className="sub-form-actions">
        <button type="submit" className="sk-btn is-small is-prominent">Add loan</button>
        <button type="button" className="sk-btn is-small" onClick={onDone}>Cancel</button>
      </div>
    </form>
  );
}

/** A card added on Life Hub: a row in the card list with balance / limit / APR, and its payment on its due day each month. */
function CardAdd({ onDone }: { onDone: () => void }) {
  const [f, setF] = useState({ name: '', bal: '', limit: '', apr: '', min: '', day: '' });
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const day = numIn(f.day);
    if (!f.name.trim() || (day !== undefined && !(day >= 1 && day <= 31))) return;
    setBillEnd(billRuleKey({ name: f.name.trim(), kind: 'card' }), null);
    addExtraCard({ name: f.name, balance: numIn(f.bal), limit: numIn(f.limit), min: numIn(f.min), dueDay: day });
    if (numIn(f.apr) !== undefined) setMeta(`card:${metaName(f.name)}`, { apr: numIn(f.apr) });
    onDone();
  };
  return (
    <form className="sub-form" onSubmit={submit} onKeyDown={e => e.key === 'Escape' && onDone()}>
      <label className="sub-form-wide"><span>Card</span><input autoFocus value={f.name} onChange={set('name')} placeholder="e.g. Discover It" required /></label>
      <label><span>Balance</span><input inputMode="decimal" value={f.bal} onChange={set('bal')} placeholder="$" /></label>
      <label><span>Limit</span><input inputMode="decimal" value={f.limit} onChange={set('limit')} placeholder="$" /></label>
      <label><span>APR %</span><input inputMode="decimal" value={f.apr} onChange={set('apr')} placeholder="%" /></label>
      <label><span>Minimum payment</span><input inputMode="decimal" value={f.min} onChange={set('min')} placeholder="$" /></label>
      <label><span>Due day</span><input type="number" min={1} max={31} value={f.day} onChange={set('day')} placeholder="1–31" /></label>
      <div className="sub-form-actions">
        <button type="submit" className="sk-btn is-small is-prominent">Add card</button>
        <button type="button" className="sk-btn is-small" onClick={onDone}>Cancel</button>
      </div>
    </form>
  );
}

/** "+ Add bill / loan / card": a small button under each list, bottom right. */
function AddBar({ kind }: { kind: 'bill' | 'loan' | 'card' }) {
  const [open, setOpen] = useState(false);
  const done = () => setOpen(false);
  return (
    <div className="subs-top">
      {!open ? (
        <button type="button" className="sk-btn is-small is-prominent" onClick={() => setOpen(true)}>+ Add {kind}</button>
      ) : kind === 'card' ? (
        <CardAdd onDone={done} />
      ) : kind === 'loan' ? (
        <LoanAdd onDone={done} />
      ) : (
        <SubAdd kind="bill" onDone={done} />
      )}
    </div>
  );
}

function SubRowItem({
  r,
  displayName,
  st,
  charged,
  due,
  onPaid,
  onSave,
  onOpen,
  onDeleteSheet,
  deciding,
  renewal,
}: {
  r: SubRow;
  displayName: string;
  st: { text: string; tone: string };
  charged: boolean;
  due?: BillDue;
  onPaid: (d: BillDue) => void;
  onSave: Save;
  onOpen: () => void;
  onDeleteSheet: () => void;
  /** Marked Deciding: remind him five days before it renews (lib/subDeciding.ts) */
  deciding?: boolean;
  /** Its next charge still to come */
  renewal?: BillDue;
}) {
  const from = usePayFrom();
  const payAcct = due ? from(due) : '';
  const dayLabel = r.day
    ? `${ordinal(r.day)}${r.sub?.cycle === 'yearly' ? ` ${new Date(2026, r.sub.month ?? 0, 1).toLocaleDateString([], { month: 'short' })}` : ''}`
    : '';
  const subParts = [
    dayLabel ? `Due ${dayLabel}` : '',
    payAcct ? withLast4(payAcct) : '',
    r.sub?.note ? r.sub.note : '',
  ].filter(Boolean);
  const togglePaid = () => {
    if (charged) {
      if (due && !due.bill.id.startsWith(CROSSED)) requestUnpayBill(due.key);
      else if (r.from === 'sheet' && r.row) void onSave([strikeEdit(r.row, false)]);
      return;
    }
    if (due) onPaid(due);
    else if (r.from === 'sheet' && r.row) void onSave([strikeEdit(r.row, true)]);
  };
  const { bind, menu, open } = useRowMenu(() => [
    { label: 'Details, paid-from & history', onSelect: onOpen },
    { label: charged ? 'Mark not paid this month' : 'Mark paid this month', onSelect: togglePaid, hidden: !(due || (r.from === 'sheet' && r.row)) },
    { label: 'Mark as Deciding (remind me 5 days before it renews)', onSelect: () => markDeciding(r.name, r.sub?.id), hidden: deciding || r.status === 'paused' || r.status === 'cancelled' },
    { label: 'Keep it (take the Deciding mark off)', onSelect: () => keepSub(r.name), hidden: !deciding },
    { label: 'Cancel it (moves to Archived)', onSelect: () => cancelSub(r.name, renewal), hidden: !deciding },
    { label: 'Add the reminder to my phone calendar', onSelect: () => renewal && saveDecideReminder(displayName, renewal), hidden: !deciding || !renewal || !decideIcs(displayName, renewal) },
    ...(r.sub
      ? (['active', 'trial', 'paused', 'cancelled'] as const)
          .filter(s => s !== r.sub!.status)
          .map(s => ({
            label: `Status → ${s.charAt(0).toUpperCase() + s.slice(1)}`,
            onSelect: () => updateLifeSub(r.sub!.id, { status: s }),
          }))
      : []),
    {
      label: 'Delete subscription',
      danger: true,
      onSelect: () => {
        if (r.sub) {
          if (window.confirm(`Remove ${displayName} from Life Hub?`)) updateLifeSub(r.sub.id, { removed: true });
        } else {
          onDeleteSheet();
        }
      },
    },
  ], displayName);

  return (
    <li className={`subs-row is-${r.status}${charged ? ' is-charged' : ''}`} {...bind}>
      <BrandMark name={displayName} size={18} />
      <span className="subs-name">
        <button type="button" className="mny-item-link subs-title" onClick={onOpen} title="Subscription details">
          {displayName}
        </button>
        {deciding ? <DecidingChip renewal={renewal} /> : null}
        {subParts.length ? <small className="subs-meta">{subParts.join(' · ')}</small> : null}
      </span>
      <span className={`subs-state ${st.tone}`}>{st.text}</span>
      <span className="subs-amt">
        {money(r.amount) || '?'}
        <small>{r.sub?.cycle === 'yearly' ? '/yr' : '/mo'}</small>
      </span>
      <span className="subs-tools">
        {due || (r.from === 'sheet' && r.row) ? (
          charged ? (
            <button type="button" className="mny-paid-pill" onClick={togglePaid} title="Paid this month — click to undo">
              ✓ Paid
            </button>
          ) : (
            <button type="button" className="sk-btn is-small mny-pay-btn" onClick={togglePaid}>
              Paid
            </button>
          )
        ) : (
          <span className="subs-status-pill">{r.status}</span>
        )}
        <button type="button" className="shop-more" aria-haspopup="menu" aria-label={`More for ${displayName}`} title="More (or right-click / long-press)" onClick={e => open(e.currentTarget)}>⋯</button>
      </span>
      {menu}
    </li>
  );
}

function SubsView({ model, lifeSubs: allLifeSubs, paidAt, dues, ahead, onPaid, onSave, sheetHref }: { model: MoneyModel; lifeSubs: LifeSub[]; paidAt: Record<string, string>; dues: BillDue[]; ahead: BillDue[]; onPaid: (d: BillDue) => void; onSave: Save; sheetHref?: string }) {
  const [adding, setAdding] = useState(false);
  // Deciding marks; ones cancelled from a reminder leave the list for Archived (bottom).
  const { meta: decideMeta } = useMoneyMeta();
  const archived = (name: string) => decisionOf(decideMeta, name)?.decide === 'cancelled';
  const panels = useMoneyPanels();
  const lifeSubs = allLifeSubs.filter(x => !x.kind || x.kind === 'sub');
  const today = startOfDay(new Date());
  const [, bump] = useState(0);
  const endRules = loadBillDays();
  const deleted = Object.entries(endRules).filter(([k, v]) => k.startsWith('sub:') && v.endFrom && !archived(v.endName || k.slice(4)));
  const findSheetDue = (rawName: string) =>
    dues.find(d => d.bill.kind === 'sub' && !d.key.startsWith('money:lhsub:') && [d.bill.origName, d.bill.nameBeforeLabel ?? d.bill.name].some(n => n?.trim().toLowerCase() === rawName.toLowerCase()) && fromDayKey(d.due).getMonth() === today.getMonth() && fromDayKey(d.due).getFullYear() === today.getFullYear());
  const sheetRows: SubRow[] = (model.subs?.rows || [])
    .filter(r => r[1]?.text && !isEnded(dayKey(today), endRules[billRuleKey({ name: r[1].text.trim(), kind: 'sub' })]))
    .map(r => {
      const rawName = r[1].text.trim();
      const due = findSheetDue(rawName);
      const date = due?.due || parseSheetDate(r[0]?.text || '', today);
      return {
        key: `sheet:${r[1].r}`,
        name: rawName,
        amount: due?.bill.amount ?? amountOf(r[2]?.text || ''),
        date,
        day: date ? fromDayKey(date).getDate() : undefined,
        status: r.some(c => c.struck) ? 'skipped' : 'active',
        from: 'sheet' as const,
        row: r,
      };
    });
  const otherRows: SubRow[] = model.subsOther.filter(r => !isEnded(dayKey(today), endRules[billRuleKey({ name: r[1].text.trim(), kind: 'sub' })])).map(r => ({
    key: `other:${r[1].r}`,
    name: r[1].text.trim(),
    amount: amountOf(r[2]?.text || ''),
    status: /trial/i.test(r[0].text) ? 'trial' : 'paused',
    from: 'sheet' as const,
  }));
  const subNormKey = (n: string) => metaName(n.replace(/\s*sub(scription)?$/i, ''));
  const sheetSubNames = new Set([...sheetRows, ...otherRows].map(r => subNormKey(r.name)));
  const hubRows: SubRow[] = [...lifeSubs]
    .sort((a, b) => (a.status === 'active' ? 0 : 1) - (b.status === 'active' ? 0 : 1) || b.name.length - a.name.length)
    .filter(s => {
      const k = subNormKey(s.name);
      if (!k || sheetSubNames.has(k)) return false;
      sheetSubNames.add(k);
      return true;
    })
    .map(s => {
      const due = dues.find(d => d.key.startsWith(`money:lhsub:${s.id}:`) && fromDayKey(d.due).getMonth() === today.getMonth() && fromDayKey(d.due).getFullYear() === today.getFullYear());
      return {
        key: `hub:${s.id}`,
        name: s.name,
        amount: due?.bill.amount ?? s.amount,
        day: due ? fromDayKey(due.due).getDate() : s.day,
        date: due?.due,
        status: s.status,
        from: 'hub' as const,
        sub: s,
      };
    });
  const all = [...sheetRows, ...hubRows, ...otherRows].filter(r => !archived(r.name));
  const isDeciding = (r: SubRow) => decisionOf(decideMeta, r.name)?.decide === 'open' && r.status !== 'paused' && r.status !== 'cancelled';
  const decidingCount = all.filter(isDeciding).length;
  const live = (r: SubRow) => r.status === 'active' || r.status === 'skipped';
  const charging = all.filter(r => live(r) || r.status === 'trial');
  const monthly = all
    .filter(r => live(r) && (r.from === 'sheet' || r.sub?.cycle !== 'yearly'))
    .reduce((s, r) => s + (r.amount || 0), 0);
  const yearlyOnly = lifeSubs.filter(s => s.status === 'active' && s.cycle === 'yearly').reduce((s, x) => s + (x.amount || 0), 0);
  const matchesSub = (d: BillDue, r: SubRow) => d.bill.kind === 'sub' && (
    r.sub ? d.key.startsWith(`money:lhsub:${r.sub.id}:`) :
      [d.bill.origName, d.bill.nameBeforeLabel ?? d.bill.name].some(name => name?.trim().toLowerCase() === r.name.toLowerCase())
  );
  const monthDueOf = (r: SubRow) =>
    dues.find(d => matchesSub(d, r) && fromDayKey(d.due).getMonth() === today.getMonth() && fromDayKey(d.due).getFullYear() === today.getFullYear());
  const paidKeyOf = (r: SubRow) => (r.from === 'hub' ? (r.date ? `money:lhsub:${r.sub!.id}:${r.date}` : undefined) : monthDueOf(r)?.key);
  const isCharged = (r: SubRow) => r.status === 'skipped' || monthDueOf(r)?.bill.id.startsWith(CROSSED) || Boolean(paidKeyOf(r) && paidAt[paidKeyOf(r)!]);
  const chargedSoFar = all.filter(r => live(r) && isCharged(r)).reduce((s, r) => s + (r.amount || 0), 0);
  const leftThisMonth = Math.max(0, monthly - chargedSoFar);
  const order = (r: SubRow) => (live(r) ? 0 : r.status === 'trial' ? 1 : 2);
  const sorted = [...all].sort((a, b) => order(a) - order(b) || (a.day ?? 99) - (b.day ?? 99) || a.name.localeCompare(b.name));
  const stateOf = (r: SubRow) => {
    if (r.status === 'paused') return { text: 'Paused', tone: 'is-quiet' };
    if (r.status === 'cancelled') return { text: 'Cancelled', tone: 'is-quiet' };
    if (isCharged(r)) {
      const pk = paidKeyOf(r);
      const paidIso = pk ? paidAt[pk] : undefined;
      return { text: paidIso ? `Paid ${shortDate(dayKey(new Date(paidIso)))}` : 'Paid', tone: 'is-paid' };
    }
    if (!r.date) return { text: r.status === 'trial' ? 'Trial' : '—', tone: r.status === 'trial' ? 'is-trial' : '' };
    const when = monthDueOf(r)?.due || r.date;
    const days = Math.round((fromDayKey(when).getTime() - today.getTime()) / 86_400_000);
    if (days < 0) return { text: `${-days}d late · ${shortDate(when)}`, tone: 'is-late' };
    if (days === 0) return { text: 'Today', tone: 'is-soon' };
    return { text: shortDate(when), tone: days <= 3 ? 'is-soon' : '' };
  };
  return (
    <div className="subs">
      <DecideBanner dues={ahead} />
      <div className="subs-bar">
        <div className="subs-stats">
          <span><b>{money(monthly)}</b>/mo</span>
          <span className="subs-sep">·</span>
          <span><b>{money(monthly * 12 + yearlyOnly)}</b>/yr</span>
          <span className="subs-sep">·</span>
          <span><b>{charging.length}</b> active</span>
          {decidingCount ? (
            <>
              <span className="subs-sep">·</span>
              <span><b>{decidingCount}</b> deciding</span>
            </>
          ) : null}
          <span className="subs-sep">·</span>
          <span className="is-paid"><b>{money(chargedSoFar)}</b> paid</span>
          {leftThisMonth > 0.009 ? (
            <>
              <span className="subs-sep">·</span>
              <span><b>{money(leftThisMonth)}</b> left</span>
            </>
          ) : null}
        </div>
        <div className="subs-bar-actions">
          {sheetHref ? (
            <a className="sk-btn is-small" href={sheetHref} target="_blank" rel="noopener noreferrer">
              Sheet ↗
            </a>
          ) : null}
          <button type="button" className="sk-btn is-small is-prominent subs-add" onClick={() => setAdding(v => !v)} aria-expanded={adding}>
            {adding ? 'Close' : '+ Add'}
          </button>
        </div>
      </div>
      {adding ? <SubAdd onDone={() => setAdding(false)} /> : null}
      <ul className="subs-list">
        {sorted.map(r => {
          const st = stateOf(r);
          const charged = live(r) && isCharged(r);
          const due = monthDueOf(r);
          const displayName = due?.bill.name ?? billDisplayName({ kind: 'sub', name: r.name }, endRules);
          return (
            <SubRowItem
              key={r.key}
              r={r}
              displayName={displayName}
              st={st}
              charged={charged}
              due={due}
              onPaid={onPaid}
              onSave={onSave}
              onOpen={() => panels.openSub(r.name)}
              deciding={isDeciding(r)}
              renewal={isDeciding(r) ? nextRenewal(r.name, ahead) : undefined}
              onDeleteSheet={() => {
                if (window.confirm(`Delete ${r.name} for good? It comes off Life Hub (the sheet isn't changed).`)) {
                  deleteForGood({ name: r.name, kind: 'sub' }, dayKey(today).slice(0, 7));
                  bump(n => n + 1);
                }
              }}
            />
          );
        })}
      </ul>
      {deleted.length ? (
        <p className="mb-dim subs-deleted">
          Hidden:{' '}
          {deleted.map(([k, v]) => (
            <button key={k} type="button" className="sk-btn is-small" onClick={() => { setBillEnd(k, null); bump(n => n + 1); }} title="Bring it back">
              {v.endName || k.slice(4)} · restore
            </button>
          ))}
        </p>
      ) : null}
      <ArchivedSubs />
    </div>
  );
}

const ordinal = (n: number) => `${n}${n % 10 === 1 && n !== 11 ? 'st' : n % 10 === 2 && n !== 12 ? 'nd' : n % 10 === 3 && n !== 13 ? 'rd' : 'th'}`;

// ---------------------------------------------------------------------------
// Incoming funds — logged on Life Hub (cloud-synced), shown in Week / Month
// ---------------------------------------------------------------------------

function IncomeSection({ list, upcoming }: { list: Incoming[]; upcoming: IncomingDue[] }) {
  const [adding, setAdding] = useState(false);
  const [source, setSource] = useState('');
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(() => dayKey(new Date()));
  const [cycle, setCycle] = useState<Incoming['cycle']>('weekly');
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!source.trim() || !date) return;
    addIncoming({ source, amount: amountOf(amount), date, cycle });
    setSource('');
    setAmount('');
    setAdding(false);
  };
  const next30 = upcoming.filter(d => d.days >= 0 && d.days <= 30);
  const nextOf = (it: Incoming) => upcoming.find(d => d.item.id === it.id && d.days >= 0)?.due;
  return (
    <div className="mny-income">
      <div className="mny-income-top">
        <span>
          <b>{money(next30.reduce((s, d) => s + (d.item.amount || 0), 0))}</b> coming in the next 30 days
        </span>
        <button type="button" className="sk-btn is-small is-prominent" onClick={() => setAdding(v => !v)} aria-expanded={adding}>
          + Log income
        </button>
      </div>
      {adding ? (
        <form className="mny-income-form" onSubmit={submit}>
          <label>
            <span>Source</span>
            <input value={source} onChange={e => setSource(e.target.value)} placeholder="Unemployment" required />
          </label>
          <label>
            <span>Amount</span>
            <input inputMode="decimal" value={amount} onChange={e => setAmount(e.target.value)} placeholder="300" />
          </label>
          <label>
            <span>{cycle === 'once' ? 'Date' : 'First date'}</span>
            <input type="date" value={date} onChange={e => setDate(e.target.value)} required />
          </label>
          <label>
            <span>Repeats</span>
            <select value={cycle} onChange={e => setCycle(e.target.value as Incoming['cycle'])}>
              <option value="weekly">Every week</option>
              <option value="biweekly">Every 2 weeks</option>
              <option value="monthly">Every month</option>
              <option value="once">Just once</option>
            </select>
          </label>
          <button type="submit" className="sk-btn is-small is-prominent">Save</button>
        </form>
      ) : null}
      {list.length ? (
        <ul className="mny-income-list">
          {list.map(it => {
            const nx = nextOf(it);
            return (
              <li key={it.id}>
                <span className="mny-due-name"><FinanceLabel id={`incoming:${it.id}`} name={it.source} /></span>
                <span className="mny-income-when">
                  {it.cycle === 'once' ? shortDate(it.date) : `${it.cycle === 'weekly' ? 'Every' : it.cycle === 'biweekly' ? 'Every other' : 'Monthly ·'} ${it.cycle === 'monthly' ? ordinal(fromDayKey(it.date).getDate()) : fromDayKey(it.date).toLocaleDateString([], { weekday: 'long' })}`}
                  {nx ? ` · next ${shortDate(nx)}` : ''}
                </span>
                <span className="mny-due-amt is-in">+{money(it.amount) || '?'}</span>
                <button
                  type="button"
                  className="sk-btn is-small"
                  aria-label={`Remove ${it.source}`}
                  onClick={() => window.confirm(`Remove ${it.source} from incoming funds?`) && updateIncoming(it.id, { removed: true })}
                >
                  ✕
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="mny-empty">Nothing logged yet. Add unemployment, paychecks or transfers in.</p>
      )}
    </div>
  );
}

function SubTabs<T extends string>({ value, options, onChange, label }: { value: T; options: Array<[T, string, string?]>; onChange: (v: T) => void; label: string }) {
  return (
    <div className="skm-subtabs" role="tablist" aria-label={label}>
      {options.map(([id, text, fig]) => (
        <button key={id} type="button" role="tab" aria-selected={value === id} className={`skm-subtab${value === id ? ' is-on' : ''}`} onClick={() => onChange(id)}>
          <span className="skm-subtab-l">{text}</span>
          {fig ? <small className="skm-subtab-f">{fig}</small> : null}
        </button>
      ))}
    </div>
  );
}

function useSavedChoice<T extends string>(key: string, ids: readonly T[], fallback: T, legacy?: T): [T, (v: T) => void] {
  const [v, setV] = useState<T>(() => {
    const saved = readSaved<string>(key, '');
    return ids.includes(saved as T) ? (saved as T) : legacy || fallback;
  });
  return [v, (n: T) => (setV(n), writeSaved(key, n))];
}

// ---------------------------------------------------------------------------
// The page
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// The money "book": every bill, deposit and account as its own item with its own panel, shared by
// the balancing sheet, Upcoming, the bill lists and Accounts & cards. The balancing sheet is the
// worksheet: put items on it, then decide which account each comes out of (or goes into), how, and
// on what day — and see each account's balance line by line, week by week.
// ---------------------------------------------------------------------------

type BalanceLine = {
  key: string;
  kind: 'pay' | 'in';
  due: string;
  name: string;
  amount?: number;
  tag: string;
  group: string;
  color: string;
  /** Past its day and still unpaid */
  overdue?: boolean;
  /** Non Critical: overdue shows orange, not red */
  nonCritical?: boolean;
  priority?: boolean;
  /** Pay by (grace day after the due date) */
  payBy?: string;
  /** Counts toward this month's sheet (unpaid future, or overdue) */
  open: boolean;
  /** Paid on Life Hub / in the sheet (only for this month's list) */
  paid?: string;
  /** Typed in by Randy */
  custom?: boolean;
  incomingId?: string;
  /** Remember key for this bill / source */
  src: string;
};
/** "By type" groups on the Upcoming side, in this order. */
const OFFER_GROUPS: Array<[string, string]> = [
  ['in', 'Coming in'],
  ['bill', 'Bills'],
  ['card', 'Credit cards'],
  ['paylater', 'Pay later'],
  ['cash', 'Cash advances'],
  ['sub', 'Subscriptions'],
  ['plan', 'Planned'],
  ['custom', 'Added by you'],
];
const OFFER_VIEW_KEY = 'lifehub-balance-offer-view';
/** Upcoming "By type" groups left open (closed by default) */
const OPEN_GROUPS_KEY = 'lifehub-balance-open-groups';
const DRAG_KEY = 'text/lifehub-balance';
const shortDay = (k: string) => fromDayKey(k).toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' });
const dayNum = (k: string) => `${fromDayKey(k).toLocaleDateString([], { weekday: 'short' })} ${fromDayKey(k).getDate()}`;
/** How a balance is typed into the sheet: $12.50 / -$48.00 */
const cellMoney = (n: number) => (n < 0 ? `-$${(-n).toFixed(2)}` : `$${n.toFixed(2)}`);
const signed = (n: number) => (n < 0 ? `−${money(-n)}` : money(n));
const normName = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');

function payLine(d: BillDue, paidAt: Record<string, string>): BalanceLine {
  return {
    key: d.key,
    kind: 'pay',
    due: d.due,
    name: d.bill.name.trim(),
    amount: d.bill.amount,
    tag: kindLabel(d),
    group: d.bill.kind || 'bill',
    color: d.bill.kind ? MONEY_KINDS[d.bill.kind].color : '#a8632a',
    overdue: d.days < 0 && !paidAt[d.key],
    nonCritical: d.bill.nonCritical,
    priority: d.bill.priority,
    payBy: d.bill.payBy,
    open: !d.skipped && !paidAt[d.key] && (d.days >= 0 || isOverdue(d)),
    paid: paidAt[d.key],
    src: paySrc(d.bill),
  };
}
function inLine(d: IncomingDue): BalanceLine {
  return { key: d.key, kind: 'in', due: d.due, name: d.item.source, incomingId: d.item.id, amount: d.item.amount, tag: 'Coming in', group: 'in', color: '#0f766e', open: true, src: srcKey('in', d.item.source) };
}
function customLine(key: string, it: CustomItem): BalanceLine {
  return { key, kind: it.kind, due: it.due, name: it.name, amount: it.amount, tag: 'Added by you', group: 'custom', color: it.kind === 'in' ? '#0f766e' : '#7c3aed', open: true, custom: true, src: `custom:${key}` };
}

type WeekSpan = { i: number; mon: Date; sun: Date; key: string; label: string };

/** This week and every later week that starts in this month (Monday–Sunday; later weeks stop at month end). */
function monthWeeks(today: Date): WeekSpan[] {
  const monthEnd = new Date(today.getFullYear(), today.getMonth() + 1, 0);
  const out: WeekSpan[] = [];
  for (let mon = mondayOf(today), i = 0; mon <= monthEnd; mon = addDays(mon, 7), i++) {
    const sun = i === 0 || addDays(mon, 6) <= monthEnd ? addDays(mon, 6) : monthEnd;
    out.push({ i, mon, sun, key: dayKey(mon), label: `${shortDay(dayKey(mon)).replace(/^\w+, /, '')} – ${shortDay(dayKey(sun)).replace(/^\w+, /, '')}` });
  }
  return out;
}

/** The cell an account's balance is typed in: its Balancing amount, or the Checking cell a formula there points at. */
function balanceCellOf(model: MoneyModel, row: Cell[]): Cell | undefined {
  return row[1]?.formula ? balanceTwin(model, row[1]) : row[1];
}

/** One account: its Balancing row (if any), checking + savings cells (Debit Accounts), pending. */
type BookAcct = { name: string; bal?: Cell[]; chk?: Cell; sav?: Cell; pend?: Cell; note?: string; linked: boolean };
type RegLine = BalanceLine & { acct: string; week: number; when: string; method?: PayMethod; pot: 'chk' | 'sav'; landed?: string; before: number; after: number };
type Reg = { start: number; startChk: number; startSav: number; pend: number; lines: RegLine[]; end: number; endChk: number; endSav: number };

type Book = {
  today: Date;
  todayKey: string;
  weeks: WeekSpan[];
  accounts: BookAcct[];
  acct: (name: string) => BookAcct | undefined;
  /** Account names, then '' (not chosen yet) */
  keys: string[];
  universe: BalanceLine[];
  line: (key: string) => BalanceLine | undefined;
  /** The payment behind a line (for marking it paid) */
  due: (key: string) => BillDue | undefined;
  plan: BalancePlan;
  acctOf: (l: BalanceLine) => string;
  methodOf: (l: BalanceLine) => PayMethod | undefined;
  payOnOf: (l: BalanceLine) => string | undefined;
  /** The day it moves money: its planned pay day, else its due day */
  whenOf: (l: BalanceLine) => string;
  /** Week index on this month's sheet (0 for anything earlier), −1 past the month */
  weekOf: (k: string) => number;
  /** Lines this month can hold (unpaid; overdue count as this week) */
  month: BalanceLine[];
  regs: Array<Record<string, Reg>>;
  regLine: (key: string) => RegLine | undefined;
  /** Merge of every week (the month) for one account */
  monthReg: (a: string) => Reg;
};

function useBalanceBook(model: MoneyModel | null, dues: BillDue[], monthDues: BillDue[], incoming: IncomingDue[], paidAt: Record<string, string>): Book {
  const plan = useBalancePicks();
  const today = startOfDay(new Date());
  const todayKey = dayKey(today);
  const weeks = monthWeeks(today);
  const last = weeks[weeks.length - 1];

  // Accounts: the Balancing list first, then Debit Accounts that aren't on it.
  const t = model?.balancing || null;
  const pendCol = t ? t.header.findIndex(h => /^pend/i.test(h)) : -1;
  const noteCol = t ? t.header.findIndex(h => /^note/i.test(h)) : -1;
  const balRows = (t?.rows || []).filter(r => r[0]?.text && !/^(cash on hand|balanced cash|total)/i.test(r[0].text));
  const debitRows = (model?.accounts?.rows || []).filter(r => r[0]?.text.trim());
  const accounts: BookAcct[] = balRows.map(r => {
    const d = debitRows.find(x => normName(x[0].text) === normName(r[0].text));
    return {
      name: r[0].text.trim(),
      bal: r,
      chk: model ? balanceCellOf(model, r) || r[1] : r[1],
      sav: d?.[2],
      pend: pendCol >= 0 ? r[pendCol] : undefined,
      note: noteCol >= 0 ? r[noteCol]?.text : undefined,
      linked: !!r[1]?.formula || !!d,
    };
  });
  for (const d of debitRows) {
    if (accounts.some(a => normName(a.name) === normName(d[0].text))) continue;
    accounts.push({ name: d[0].text.replace(/\s+/g, ' ').trim(), chk: d[1], sav: d[2], linked: true });
  }
  const acct = (name: string) => accounts.find(a => a.name === name) || accounts.find(a => normName(a.name) === normName(name));
  const keys = [...accounts.map(a => a.name), ''];

  // Every item: unpaid payments (any date), this month's paid ones, deposits, and Randy's own items.
  const seen = new Set<string>();
  const universe: BalanceLine[] = [];
  const push = (l: BalanceLine) => {
    if (seen.has(l.key)) return;
    seen.add(l.key);
    universe.push(l);
  };
  dues.forEach(d => push(payLine(d, paidAt)));
  monthDues.forEach(d => push(payLine(d, paidAt)));
  incoming.forEach(d => push(inLine(d)));
  for (const [k, v] of Object.entries(plan.entries)) if (k.startsWith('custom:') && v.item && v.mark === 'in') push(customLine(k, v.item));
  const line = (key: string) => universe.find(l => l.key === key);
  const due = (key: string) => dues.find(d => d.key === key) || monthDues.find(d => d.key === key);

  const acctOf = (l: BalanceLine) => {
    const a = plan.entries[l.key]?.acct || plan.remembered.get(l.src)?.acct || '';
    return a && acct(a) ? acct(a)!.name : '';
  };
  const methodOf = (l: BalanceLine) => plan.entries[l.key]?.method || plan.remembered.get(l.src)?.method;
  const payOnOf = (l: BalanceLine) => (l.kind === 'pay' ? plan.entries[l.key]?.payOn : undefined);
  const whenOf = (l: BalanceLine) => payOnOf(l) || l.due;
  const weekOf = (k: string) => {
    const d = fromDayKey(k);
    if (d < weeks[0].mon) return 0;
    if (d > last.sun) return -1;
    return weeks.findIndex(w => d >= w.mon && d <= w.sun);
  };
  const month = universe
    .filter(l => !l.paid && weekOf(whenOf(l)) >= 0 && (l.kind === 'in' ? fromDayKey(l.due) >= weeks[0].mon : l.open || !!payOnOf(l)))
    .sort((a, b) => whenOf(a).localeCompare(whenOf(b)) || (a.kind === b.kind ? 0 : a.kind === 'in' ? -1 : 1) || a.name.localeCompare(b.name));
  const onSheet = month.filter(l => plan.picks.has(l.key));

  const amt = (c?: Cell) => amountOf(c?.text || '') || 0;
  const regs: Array<Record<string, Reg>> = [];
  weeks.forEach((w, wi) => {
    const rec: Record<string, Reg> = {};
    for (const a of keys) {
      const ac = a ? acct(a) : undefined;
      const prev = wi ? regs[wi - 1][a] : undefined;
      let chk = prev ? prev.endChk : amt(ac?.chk);
      let sav = prev ? prev.endSav : amt(ac?.sav);
      const startChk = chk;
      const startSav = sav;
      const lines = onSheet
        .filter(l => weekOf(whenOf(l)) === wi && acctOf(l) === a)
        .map(l => {
          const method = methodOf(l);
          const pot: 'chk' | 'sav' = method === 'savings' && ac?.sav ? 'sav' : 'chk';
          const landed = l.kind === 'in' ? plan.landed.get(l.key) : undefined;
          const before = chk + sav;
          if (!landed) {
            const delta = (l.kind === 'in' ? 1 : -1) * (l.amount || 0);
            if (pot === 'sav') sav += delta;
            else chk += delta;
          }
          return { ...l, acct: a, week: wi, when: whenOf(l), method, pot, landed, before, after: chk + sav };
        });
      rec[a] = { start: startChk + startSav, startChk, startSav, pend: amt(ac?.pend), lines, end: chk + sav, endChk: chk, endSav: sav };
    }
    regs.push(rec);
  });
  const regLine = (key: string) => {
    for (const r of regs) for (const a of keys) {
      const hit = r[a].lines.find(l => l.key === key);
      if (hit) return hit;
    }
    return undefined;
  };
  const monthReg = (a: string): Reg => {
    const f = regs[0][a];
    const e = regs[regs.length - 1][a];
    return { ...f, lines: regs.flatMap(r => r[a].lines), end: e.end, endChk: e.endChk, endSav: e.endSav };
  };
  return { today, todayKey, weeks, accounts, acct, keys, universe, line, due, plan, acctOf, methodOf, payOnOf, whenOf, weekOf, month, regs, regLine, monthReg };
}

/**
 * On (or after) its day, incoming money on the balancing sheet is added to its account in the sheet —
 * once: it's marked landed first (synced), and the mark is cleared again if the write fails.
 */
function useIncomingLanding(model: MoneyModel | null, book: Book, save: Save) {
  const tried = useRef(new Set<string>());
  const busy = useRef(false);
  useEffect(() => {
    if (!model?.balancing || busy.current) return;
    const ready = book.universe.find(l => {
      if (l.kind !== 'in' || l.custom || l.due > book.todayKey || !l.amount) return false;
      if (!book.plan.picks.has(l.key) || book.plan.landed.has(l.key) || tried.current.has(l.key)) return false;
      const ac = book.acct(book.acctOf(l));
      const cell = book.methodOf(l) === 'savings' && ac?.sav ? ac.sav : ac?.chk;
      return !!cell && !cell.formula;
    });
    if (!ready) return;
    const ac = book.acct(book.acctOf(ready))!;
    const cell = (book.methodOf(ready) === 'savings' && ac.sav ? ac.sav : ac.chk)!;
    const next = (amountOf(cell.text) || 0) + (ready.amount || 0);
    tried.current.add(ready.key);
    busy.current = true;
    setPickLanded(ready.key, book.todayKey);
    void save([{ tab: cell.tab, r: cell.r, c: cell.c, expect: cell.text, value: cellMoney(next) }])
      .then(res => {
        if (!res.ok || !res.results[0]?.ok) setPickLanded(ready.key, null);
      })
      .finally(() => {
        busy.current = false;
      });
  }, [model, book, save]);
}

/** Open any item's panel from anywhere on the Money page. */
type PanelState = { type: 'line' | 'acct' | 'card' | 'item' | 'loan' | 'sub' | 'asset' | 'paylater'; id: string; back?: PanelState };
const MoneyPanelCtx = createContext<{ openLine: (key: string) => void; openAccount: (name: string) => void; openCard: (name: string) => void; openItem: (key: string) => void; openLoan: (name: string) => void; openAsset: (id: string) => void; openSub: (name: string) => void; openDue: (key: string) => void; has: (key: string) => boolean }>({
  openLine: () => {},
  openAccount: () => {},
  openCard: () => {},
  openItem: () => {},
  openLoan: () => {},
  openAsset: () => {},
  openSub: () => {},
  openDue: () => {},
  has: () => false,
});
const useMoneyPanels = () => useContext(MoneyPanelCtx);

/** A bill / deposit name that opens its panel (plain text where there's no panel for it). */
/** Which account or card pays a bill: the pick typed in Life Hub, else the balancing sheet's, else the remembered one. */
function usePayFrom() {
  const { get } = useMoneyMeta();
  const plan = useBalancePicks();
  return (d: BillDue) => {
    const src = paySrc(d.bill);
    const own = get(`from:${src}`)?.acct;
    if (own) return own === NO_ACCT ? '' : own;
    return plan.entries[d.key]?.acct || plan.remembered.get(src)?.acct || '';
  };
}

/** Gmail-sourced pay-by dates, applied to unpaid bill rows whose name matches and that have no pay-by yet. */
function withPayBy(list: BillDue[], rules?: Array<{ match: string; kinds?: string[]; date: string; why: string }>, edits: Record<string, { payBy?: string }> = {}): BillDue[] {
  if (!rules?.length) return list;
  return list.map(d => {
    if (d.bill.payBy) return d;
    // A pay-by you set or cleared on Life Hub is final for that payment.
    if (edits[d.key]?.payBy !== undefined) return d;
    // A notice's pay-by belongs to the one payment it follows (due on or just before it), never later months.
    const r = rules.find(x => normName(d.bill.nameBeforeLabel ?? d.bill.name).includes(normName(x.match)) && (!x.kinds || x.kinds.includes(d.bill.kind || 'bill'))
      && d.due <= x.date && daysBetween(fromDayKey(d.due), fromDayKey(x.date)) <= 45);
    return r ? holdForPayBy({ ...d, bill: { ...d.bill, payBy: r.date, notes: [d.bill.notes, r.why].filter(Boolean).join(' · ') } }) : d;
  });
}

function ItemName({ id, children }: { id: string; children: ReactNode }) {
  const panels = useMoneyPanels();
  // Paid / crossed-off ones have no balancing line: they open the plain item panel.
  return (
    <button type="button" className="mny-item-link" onClick={() => panels.openDue(id)} title="Details">
      {children}
    </button>
  );
}

/** An item Randy types in himself: money out or in, name, amount, day, account (optional). */
function NewItemForm({ book, onDone }: { book: Book; onDone: () => void }) {
  const [kind, setKind] = useState<'pay' | 'in'>('pay');
  const [name, setName] = useState('');
  const [amount, setAmount] = useState('');
  const [due, setDue] = useState(book.todayKey);
  const [acct, setAcct] = useState('');
  const n = amountOf(amount);
  const ok = name.trim() && n && due;
  return (
    <form
      className="bal-new"
      onSubmit={e => {
        e.preventDefault();
        if (!ok) return;
        addCustomItem({ name: name.trim(), amount: Math.abs(n!), kind, due }, acct || undefined);
        onDone();
      }}
    >
      <span className="bal-toggle" role="group" aria-label="Money out or in">
        <button type="button" className={kind === 'pay' ? 'is-on' : ''} aria-pressed={kind === 'pay'} onClick={() => setKind('pay')}>
          − Going out
        </button>
        <button type="button" className={kind === 'in' ? 'is-on' : ''} aria-pressed={kind === 'in'} onClick={() => setKind('in')}>
          + Coming in
        </button>
      </span>
      <input aria-label="What it is" placeholder={kind === 'pay' ? 'e.g. Car repair' : 'e.g. Sold jacket'} value={name} onChange={e => setName(e.target.value)} autoFocus />
      <input aria-label="Amount" inputMode="decimal" placeholder="$0.00" value={amount} onChange={e => setAmount(e.target.value)} />
      <input aria-label="Day" type="date" value={due} onChange={e => setDue(e.target.value)} />
      <select aria-label="Account" value={acct} onChange={e => setAcct(e.target.value)}>
        <option value="">Account later…</option>
        {book.accounts.map(a => (
          <option key={a.name} value={a.name}>
            {a.name}
          </option>
        ))}
      </select>
      <button type="submit" className="bal-btn is-primary" disabled={!ok}>
        Add
      </button>
      <button type="button" className="bal-btn" onClick={onDone}>
        Cancel
      </button>
    </form>
  );
}

/**
 * The balancing sheet (worksheet): an inbox of items not given an account yet, then one register per
 * account — its Now (checking + savings), then each payment / deposit line by line with the balance
 * after it. Incoming money is grey (still counted) until its day, when it's added to the account in
 * the sheet and crossed out. Pending stays pending until moved into Now. Weeks carry forward; the
 * month is every week in one register with a line between weeks.
 */
/** Week ledger side: cards that still have credit to spend (none = hidden), so an overdue bill can go on one. */
function CardCredit({ model }: { model: MoneyModel }) {
  const panels = useMoneyPanels();
  const { get } = useMoneyMeta();
  const rows = cardRows(model, [], get)
    .filter(r => (r.avail ?? 0) > 0.009)
    .sort((a, b) => (b.avail || 0) - (a.avail || 0));
  const [shut, toggle] = useFold('money-week-credit');
  if (!rows.length) return null;
  const total = rows.reduce((t, r) => t + (r.avail || 0), 0);
  return (
    <section className="bal-credit" aria-label="Available credit">
      <ListHead title="Available credit" meta={`${money(total)} across ${rows.length} card${rows.length === 1 ? '' : 's'}`} shut={shut} onToggle={toggle} />
      {shut ? null : <ul>
        {rows.map(r => (
          <li key={r.key}>
            <button type="button" className="mny-item-link" onClick={() => panels.openCard(r.name)} title="Card details"><FinanceLabel id={r.key} name={r.name} /></button>
            <b>{money(r.avail || 0)}</b>
            <small>
              {r.limit ? `of ${money(r.limit)} · ${Math.round(r.util ?? 0)}% used` : 'limit not set'}
              {r.apr !== undefined ? ` · ${r.apr}% APR` : ''}
            </small>
          </li>
        ))}
      </ul>}
    </section>
  );
}

function BalancingSheet({ period, book, model, onSave, tasks }: { period: 'week' | 'month'; book: Book; model: MoneyModel; onSave: Save; tasks?: ReactNode }) {
  const panels = useMoneyPanels();
  const { weeks, regs, keys } = book;
  const [dropping, setDropping] = useState(false);
  const [adding, setAdding] = useState(false);
  const [weekIdx, setWeekIdx] = useState(0);
  const [offerView, setOfferViewState] = useState<'date' | 'type'>(() => (readSaved<string>(OFFER_VIEW_KEY, 'date') === 'type' ? 'type' : 'date'));
  const setOfferView = (v: 'date' | 'type') => {
    setOfferViewState(v);
    writeSaved(OFFER_VIEW_KEY, v);
  };
  const week = weeks[Math.min(weekIdx, weeks.length - 1)];
  const last = weeks[weeks.length - 1];
  const next = weeks[week.i + 1];
  const firstWeek = period === 'month' || week.i === 0;
  const inScope = (l: BalanceLine) => (period === 'month' ? true : book.weekOf(book.whenOf(l)) === week.i);
  // Incoming whose day has passed isn't offered: the bank balance likely has it already.
  // The month register's Upcoming (the week view's lives on the Week board, rows add from their menu).
  const offerMonth = period === 'month';
  const offered = book.month.filter(l => !book.plan.picks.has(l.key) && (offerMonth || inScope(l)) && !(l.kind === 'in' && l.due < book.todayKey));
  const [openGroups, setOpenGroups] = useState<string[]>(() => readSaved<string[]>(OPEN_GROUPS_KEY, []));
  const toggleGroup = (g: string) =>
    setOpenGroups(cur => {
      const next = cur.includes(g) ? cur.filter(x => x !== g) : [...cur, g];
      writeSaved(OPEN_GROUPS_KEY, next);
      return next;
    });
  const view = (a: string): Reg => (period === 'week' ? regs[week.i][a] : book.monthReg(a));
  const tot = keys.reduce((s, a) => ({ start: s.start + view(a).start, pend: s.pend + view(a).pend, end: s.end + view(a).end }), { start: 0, pend: 0, end: 0 });
  const shown = keys.flatMap(a => view(a).lines);
  const add = (ks: string[]) => setBalancePicks(ks, true);

  const amountCell = (ac: BookAcct, v: Reg) => {
    if (!firstWeek)
      return (
        <button type="button" className="bal-num is-now bal-open" onClick={() => panels.openAccount(ac.name)} title="Details">
          {signed(v.start)}
        </button>
      );
    if (!ac.sav?.text.trim()) return <EditCell cell={ac.chk} onSave={onSave} className="bal-num is-now" onOpen={() => panels.openAccount(ac.name)} />;
    return (
      <span className="bal-num is-now bal-split">
        <EditCell cell={ac.chk} onSave={onSave} className="is-now" onOpen={() => panels.openAccount(ac.name)} />
        <small>
          + sav <EditCell cell={ac.sav} onSave={onSave} className="is-now" onOpen={() => panels.openAccount(ac.name)} />
        </small>
      </span>
    );
  };

  return (
    <div className={`bal${period === 'week' && !tasks ? ' is-solo' : ''}`}>
      <section
        className={`bal-sheet${dropping ? ' is-drop' : ''}`}
        aria-label="Balancing sheet"
        onDragOver={e => {
          if (!e.dataTransfer.types.includes(DRAG_KEY)) return;
          e.preventDefault();
          setDropping(true);
        }}
        onDragLeave={() => setDropping(false)}
        onDrop={e => {
          const key = e.dataTransfer.getData(DRAG_KEY);
          setDropping(false);
          if (key) add([key]);
        }}
      >
        <header className="bal-head">
          <h3>Balancing sheet</h3>
          {period === 'week' ? (
            <span className="bal-weeknav" role="group" aria-label="Week">
              <button type="button" disabled={week.i === 0} onClick={() => setWeekIdx(week.i - 1)} aria-label="Previous week">
                ‹
              </button>
              <b>{week.label}</b>
              {week.i === 0 ? <i>This week</i> : <i>Week {week.i + 1} of {weeks.length}</i>}
              <button type="button" disabled={!next} onClick={() => setWeekIdx(week.i + 1)} aria-label="Next week">
                ›
              </button>
            </span>
          ) : (
            <span>
              {weeks.length} weeks · {weeks[0].label.split(' – ')[0]} – {last.label.split(' – ')[1]}
            </span>
          )}
          {model.sheetUrl ? (
            <a className="bal-link" href={sheetLink(model, 'Randy')} target="_blank" rel="noopener noreferrer">
              Sheet ↗
            </a>
          ) : null}
        </header>
        <p className="bal-group-name bal-sheet-hint">
          {firstWeek ? 'Click an amount to change it · double-click it, or click any item, for its details' : 'Each account starts where last week ended · pending stays pending until you move it into Now'}
        </p>

        {(() => {
          // A plain balance sheet: credits (each account's Now + Pending on one row, then money coming in,
          // grey but counted), then outgoing as negative lines, then credits − outgoing = balanced.
          const byWhen = (a: RegLine, b: RegLine) => a.when.localeCompare(b.when) || a.name.localeCompare(b.name);
          const ins = shown.filter(l => l.kind === 'in').sort(byWhen);
          const outs = shown.filter(l => l.kind === 'pay').sort(byWhen);
          const credits = book.accounts.filter(ac => ac.bal || view(ac.name).start);
          const itemRow = (l: RegLine) => (
            <button
              key={l.key}
              type="button"
              className={`bal-led-row is-item is-${l.kind}${l.kind === 'in' && !l.landed ? ' is-coming' : ''}${l.landed ? ' is-landed' : ''}${l.overdue ? ` is-overdue${l.nonCritical ? ' is-noncritical' : ''}` : ''}${l.priority ? ' is-priority' : ''}`}
              style={{ '--ev': tint(l.color) } as React.CSSProperties}
              onClick={() => panels.openLine(l.key)}
              title="Details"
            >
              <span className="bal-led-name">
                {l.incomingId ? <FinanceLabel id={`incoming:${l.incomingId}`} name={l.name} /> : l.name}
                <small>
                  {l.overdue && !book.payOnOf(l) ? <b className="bal-late">Late</b> : null}
                  {l.tag}
                  {l.payBy ? <i className="mny-flag is-payby">Pay by {payByText(l.payBy)}</i> : null}
                  {l.acct ? (
                    <>
                      {' · '}
                      {l.kind === 'in' ? 'into' : 'from'} {l.acct}
                    </>
                  ) : (
                    <em className="bal-need">Choose account</em>
                  )}
                </small>
              </span>
              <span className={`bal-led-amt ${l.kind === 'in' ? 'is-inc' : 'is-out'}`}>{l.amount === undefined ? '?' : `${l.kind === 'in' ? '+' : '−'}${money(l.amount)}`}</span>
              <span />
            </button>
          );
          return (
            <div className="bal-led">
              <div className="bal-led-row is-head">
                <span>Checking &amp; money sources</span>
                <span className="is-num">{firstWeek ? 'Now' : 'Start'}</span>
                <span className="is-num">Pending</span>
              </div>
              {credits.map(ac => {
                const v = view(ac.name);
                return (
                  <div key={ac.name} className="bal-led-row is-acct">
                    <span className="bal-led-name bal-acct">
                      <button type="button" className="bal-acct-name" onClick={() => panels.openAccount(ac.name)} title="Its outgoing, incoming and end of week">
                        <FinanceLabel id={`account:${metaName(ac.name)}`} name={ac.name} />
                        {ac.note ? <small>{ac.note}</small> : null}
                      </button>
                      {ac.bal && firstWeek && !ac.bal.some(c => c.formula) ? (
                        <button
                          type="button"
                          className="bal-del"
                          title="Remove this line from the sheet"
                          aria-label={`Remove ${ac.name} from the balancing sheet`}
                          onClick={() => {
                            const row = ac.bal!;
                            if (!window.confirm(`Remove “${ac.name}” from the Balancing list in your sheet?\n\nOnly this line goes; the rest moves up and the totals update.`)) return;
                            void onSave([{ tab: row[0].tab, deleteBalancing: true, r: row[0].r, startCol: row[0].c, expectRow: row.map(c => c.text) }]);
                          }}
                        >
                          ✕
                        </button>
                      ) : null}
                    </span>
                    {amountCell(ac, v)}
                    {firstWeek && ac.pend ? (
                      <EditCell cell={ac.pend} onSave={onSave} className="bal-num is-pend" placeholder="" onOpen={() => panels.openAccount(ac.name)} />
                    ) : (
                      <span className="bal-num is-pend">{v.pend ? money(v.pend) : ''}</span>
                    )}
                  </div>
                );
              })}
              {ins.map(itemRow)}
              {outs.map(itemRow)}
              <div className={`bal-led-row is-balanced${tot.end < 0 ? ' is-short' : ''}`}>
                <span>
                  Balanced
                  <small>money sources + coming in − outgoing{period === 'week' && next ? ` · carries into ${next.label}` : ''}</small>
                </span>
                <span className={`bal-num${tot.end < 0 ? ' is-neg' : ''}`}>{signed(tot.end)}</span>
                <span className="bal-num is-pend">
                  {tot.pend ? (
                    <>
                      {signed(tot.end + tot.pend)}
                      <small>with pending</small>
                    </>
                  ) : null}
                </span>
              </div>
            </div>
          );
        })()}
        <div className="bal-adds">
          {adding ? (
            <NewItemForm book={book} onDone={() => setAdding(false)} />
          ) : (
            <button type="button" className="sk-btn is-small" onClick={() => setAdding(true)}>
              + New item (not in Upcoming)
            </button>
          )}
          {firstWeek && model.balancing && !adding ? <BalancingAdd table={model.balancing} onSave={onSave} /> : null}
        </div>
        {/* Week: available credit folds under the ledger (tasks moved above Overdue), so the ledger gets the full width. */}
        {period === 'week' ? <CardCredit model={model} /> : null}
      </section>

      {period === 'week' && !tasks ? null : <div className="bal-side">
      {tasks ? <section className="mny-tasks" aria-label="Finance tasks">{tasks}</section> : null}
      {period === 'week' ? null : (
      <aside className="bal-offer" aria-label="Upcoming — add to the sheet">
        <header className="bal-head">
          <h3>Upcoming</h3>
          <span>through the month · unpaid</span>
          <span className="bal-toggle" role="group" aria-label="Sort upcoming">
            {(['date', 'type'] as const).map(v => (
              <button key={v} type="button" className={offerView === v ? 'is-on' : ''} aria-pressed={offerView === v} onClick={() => setOfferView(v)}>
                {v === 'date' ? 'By date' : 'By type'}
              </button>
            ))}
          </span>
          {offered.length && !offerMonth ? (
            <button type="button" className="bal-link" onClick={() => add(offered.map(l => l.key))}>
              Add all
            </button>
          ) : null}
        </header>
        {(() => {
          const offerRow = (l: BalanceLine) => (
            <li
              key={l.key}
              className={`bal-line is-${l.kind}${l.overdue ? ` is-overdue${l.nonCritical ? ' is-noncritical' : ''}` : ''}${l.priority ? ' is-priority' : ''}`}
              style={{ '--ev': tint(l.color) } as React.CSSProperties}
              draggable
              onDragStart={e => {
                e.dataTransfer.setData(DRAG_KEY, l.key);
                e.dataTransfer.effectAllowed = 'copy';
              }}
            >
              <span className="bal-day">{l.overdue ? 'Late' : shortDay(l.due).replace(/,.*/, '')}</span>
              <button type="button" className="bal-name bal-name-btn" onClick={() => panels.openLine(l.key)} title="Details">
                {l.incomingId ? <FinanceLabel id={`incoming:${l.incomingId}`} name={l.name} /> : l.name}
                <small>
                  {l.tag}
                  {l.overdue ? ` · was due ${shortDay(l.due)}` : ` · ${shortDay(l.due)}`}
                  {l.payBy ? <i className="mny-flag is-payby">Pay by {payByText(l.payBy)}</i> : null}
                </small>
              </button>
              <span className={`bal-amt${l.kind === 'in' ? ' is-in' : ''}`}>{l.amount === undefined ? '?' : `${l.kind === 'in' ? '+' : '−'}${money(l.amount)}`}</span>
              <button type="button" className="bal-add" onClick={() => add([l.key])} aria-label={`Add ${l.name} to the balancing sheet`}>
                + Add
              </button>
            </li>
          );
          if (!offered.length) return <p className="mny-empty">Everything {offerMonth ? 'this month' : 'this week'} is on the sheet or paid.</p>;
          if (offerView === 'type')
            return (
              <div className="bal-types">
                {OFFER_GROUPS.map(([g, label]) => {
                  const list = offered.filter(l => l.group === g);
                  if (!list.length) return null;
                  const total = list.reduce((sum, l) => sum + (l.amount || 0), 0);
                  const isOpen = openGroups.includes(g);
                  return (
                    <div key={g} className={`bal-type${isOpen ? ' is-open' : ''}`}>
                      <p className="bal-type-head">
                        <button type="button" className="bal-type-toggle" aria-expanded={isOpen} onClick={() => toggleGroup(g)}>
                          <i aria-hidden="true">{isOpen ? '▾' : '▸'}</i>
                          <b>{label}</b> <span>{list.length}</span>
                          <em>
                            {g === 'in' ? '+' : '−'}
                            {money(total)}
                          </em>
                        </button>
                        <button type="button" className="bal-link" onClick={() => add(list.map(l => l.key))}>
                          Add all
                        </button>
                      </p>
                      {isOpen ? <ul className="bal-lines">{list.map(offerRow)}</ul> : null}
                    </div>
                  );
                })}
              </div>
            );
          if (!offerMonth) return <ul className="bal-lines">{offered.map(offerRow)}</ul>;
          return (
            <ul className="bal-lines">
              {weeks.map(w => {
                const items = offered.filter(l => book.weekOf(book.whenOf(l)) === w.i);
                if (!items.length) return null;
                return (
                  <Fragment key={w.key}>
                    <li className="bal-wk">
                      <span>{w.i === 0 ? 'This week' : w.label}</span>
                    </li>
                    {items.map(offerRow)}
                  </Fragment>
                );
              })}
            </ul>
          );
        })()}
      </aside>
      )}
      </div>}
    </div>
  );
}

const daysText = (days: number, kind: 'pay' | 'in') =>
  days === 0 ? 'Today' : days > 0 ? `${days} day${days === 1 ? '' : 's'}` : `${-days} day${days === -1 ? '' : 's'} ${kind === 'in' ? 'ago' : 'late'}`;

/**
 * One bill / deposit as its own item: amount, due day, days to go, the day you plan to pay it, the
 * account and how — plus its effect on that account and its other dates.
 */
function LinePanel({
  id,
  book,
  model,
  due,
  onSave,
  onPaid,
  onBack,
  onClose,
  allDues,
  paidAt,
}: {
  id: string;
  due?: BillDue;
  /** Every payment Life Hub knows (for the history) */
  allDues?: BillDue[];
  paidAt?: Record<string, string>;
  book: Book;
  model: MoneyModel;
  onSave: Save;
  onPaid: (d: BillDue) => void;
  onBack?: () => void;
  onClose: () => void;
}) {
  const panels = useMoneyPanels();
  const [paying, setPaying] = useState(false);
  const l = book.line(id);
  const title = useFinanceLabel(`incoming:${l?.incomingId ?? id}`, l?.name ?? '');
  const accountName = l ? book.acctOf(l) : '';
  const accountLabel = useFinanceLabel(`account:${metaName(accountName)}`, accountName).name;
  if (!l)
    return (
      <Modal label="Item" onClose={onClose} onBack={onBack}>
        <h3>Not found</h3>
        <p className="mny-empty">This item isn’t in Life Hub’s list any more (paid, removed or past its window).</p>
      </Modal>
    );
  const isIn = l.kind === 'in';
  const payment = book.due(l.key);
  const custom = book.plan.entries[l.key]?.item;
  const rename = payment ? (name: string) => setBillDisplayName(payment.bill, name)
    : custom ? (name: string) => updatePick(l.key, { item: { ...custom, name } })
    : l.incomingId ? title.onRename : undefined;
  const displayName = l.incomingId ? title.name : l.name;
  const pick = book.plan.entries[l.key];
  const onSheet = book.plan.picks.has(l.key);
  const acctName = accountName;
  const ac = acctName ? book.acct(acctName) : undefined;
  const method = book.methodOf(l);
  const payOn = book.payOnOf(l);
  const reg = book.regLine(l.key);
  const days = daysBetween(book.today, fromDayKey(l.due));
  const payDays = payOn ? daysBetween(book.today, fromDayKey(payOn)) : undefined;
  const planned = onSheet && !!acctName && (isIn || !!payOn);
  const set = (patch: Parameters<typeof updatePick>[1]) => updatePick(l.key, { mark: 'in', ...patch }, l.custom ? undefined : l.src);
  const others = book.universe
    .filter(x => x.src === l.src && x.key !== l.key && !x.paid && x.due >= book.todayKey)
    .sort((a, b) => a.due.localeCompare(b.due))
    .slice(0, 4);
  // Pay (or receive) it now: the account's balance changes in the sheet, it's marked paid everywhere
  // on Life Hub, and it leaves the balancing sheet.
  const potCell = ac ? (method === 'savings' && ac.sav ? ac.sav : ac.chk) : undefined;
  const canWrite = !!potCell && !potCell.formula && l.amount !== undefined;
  const nowAmt = amountOf(potCell?.text || '') || 0;
  const afterAmt = nowAmt + (isIn ? 1 : -1) * (l.amount || 0);
  const pay = async () => {
    const what = isIn ? `Mark ${l.name} received` : `Pay ${l.name}`;
    const msg = canWrite
      ? `${what}${l.amount !== undefined ? ` (${money(l.amount)})` : ''}?\n\n${accountLabel}${method === 'savings' ? ' savings' : ''} goes ${money(nowAmt)} → ${signed(afterAmt)} in your sheet, ${isIn ? 'it' : 'it’s marked paid everywhere on Life Hub and'} comes off the balancing sheet.`
      : `${what}?\n\nNo account${acctName ? ' amount Life Hub can change' : ' chosen'}, so no balance changes — ${isIn ? 'it' : 'it’s marked paid everywhere on Life Hub and'} comes off the balancing sheet.`;
    if (!window.confirm(msg)) return;
    setPaying(true);
    if (canWrite) {
      const res = await onSave([{ tab: potCell!.tab, r: potCell!.r, c: potCell!.c, expect: potCell!.text, value: cellMoney(afterAmt) }]);
      if (!res.ok || !res.results[0]?.ok) {
        setPaying(false);
        return;
      }
    }
    if (isIn) setPickLanded(l.key, book.todayKey);
    else {
      const d = book.due(l.key);
      if (d) onPaid(d);
    }
    setBalancePicks([l.key], false);
    setPaying(false);
    onClose();
  };
  const methods: PayMethod[] = isIn ? ['ach', ...(ac?.sav ? (['savings'] as const) : [])] : ['debit', 'ach', ...(ac?.sav ? (['savings'] as const) : [])];
  return (
    <Modal label={`${displayName} details`} onClose={onClose} onBack={onBack}>
      <div className="bal-drw-head">
        <FinanceType>{isIn ? 'Money coming in' : l.tag}</FinanceType>
        <FinanceName name={displayName} onRename={rename} />
      </div>

      <div className="finance-summary-grid">
        <div className="finance-summary-facts">
      <div className="finance-overview">
        <b className="finance-amount">{l.amount === undefined ? '?' : `${isIn ? '+' : '−'}${money(l.amount)}`}</b>
        <span>{isIn ? 'Paid on' : 'Due'} <strong>{shortDay(l.due)}</strong></span>
        <span className={l.overdue ? (l.nonCritical ? 'finance-caution' : 'mb-late') : ''}>
          {days > 0 ? `${daysText(days, l.kind)} left` : daysText(days, l.kind)}
        </span>
      </div>
      <p className="finance-status">
        {l.paid ? 'Paid ✓' : planned ? 'Planned' : onSheet ? (acctName ? 'Needs a pay day' : 'Needs an account') : 'Not planned'}
        {l.overdue && l.nonCritical ? ' · Non critical' : ''}
        {reg?.landed ? ` · Added to ${accountLabel} ✓` : ''}
        {onSheet ? ' · On the balancing sheet' : ''}
      </p>
      {due ? <ChangeThisOne due={due} /> : null}
        </div>
        <div className="finance-summary-priority">
        {!isIn && payment ? (
          <section className="bal-drw-sec">
            <h4>Priority</h4>
            <BillFlagsFields due={payment} fields="level" />
          </section>
        ) : null}
        </div>
      </div>


      <div className="finance-plan">
        <section className="bal-drw-sec">
          <h4>Payment plan</h4>
          <div className="bal-form">
            {!isIn ? (
              <div className="finance-dates">
              <label>
                <span>Pay on</span>
                <span className="bal-form-row">
                  <input type="date" value={payOn || ''} onChange={e => set({ payOn: e.target.value || undefined })} />
                  {payOn !== l.due ? (
                    <button type="button" className="bal-btn" onClick={() => set({ payOn: l.due })}>
                      Due day
                    </button>
                  ) : null}
                  {payOn ? (
                    <button type="button" className="bal-btn" onClick={() => updatePick(l.key, { payOn: undefined })}>
                      Clear
                    </button>
                  ) : null}
                </span>
              </label>
              {payment ? <BillFlagsFields due={payment} fields="date" /> : null}
              </div>
            ) : null}
            <label>
              <span>{isIn ? 'Paid into' : 'Paid from'}</span>
              <select className={`bal-from${acctName ? '' : ' is-unset'}`} value={acctName} onChange={e => set({ acct: e.target.value || undefined })}>
                <option value="">Choose an account…</option>
                {book.accounts.map(a => (
                  <option key={a.name} value={a.name}>
                    <FinanceLabel id={`account:${metaName(a.name)}`} name={a.name} />
                  </option>
                ))}
              </select>
            </label>
            {acctName ? (
              <label>
                <span>How</span>
                <select className={`bal-from${method ? '' : ' is-unset'}`} value={method || ''} onChange={e => set({ method: (e.target.value || undefined) as PayMethod | undefined })}>
                  <option value="">Not set</option>
                  {methods.map(m => (
                    <option key={m} value={m}>
                      {isIn ? (m === 'savings' ? 'Into savings' : 'Into checking') : m === 'debit' ? 'Debit card — leaves right away' : m === 'ach' ? 'From checking — 1–3 days to clear' : 'From savings'}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}
            <p className="bal-form-note">
              {payOn ? <>Planned {daysText(payDays!, 'pay').toLowerCase()} · </> : null}
              {method ? <>{METHOD_LABEL[method]} · </> : null}
              {l.custom ? 'Added by you.' : `The account and how are remembered for ${l.name}’s other dates.`}
              {method === 'ach' && !isIn ? ' Checking transfers take 1–3 days, so your bank balance can still show this money after you pay.' : ''}
              {isIn && !reg?.landed && acctName ? ` On ${shortDay(l.due)}, Life Hub adds ${l.amount ? money(l.amount) : 'it'} to ${accountLabel} in your sheet once and crosses it out.` : ''}
            </p>
          </div>

        </section>


      </div>

      {!l.paid && !reg?.landed ? (
        <div className="bal-pay">
          <button type="button" className="bal-btn is-pay" disabled={paying} onClick={() => void pay()}>
            {paying ? 'Saving…' : isIn ? `Mark received${acctName ? ` into ${accountLabel}` : ''}` : `Pay${l.amount !== undefined ? ` ${money(l.amount)}` : ''}${acctName ? ` from ${accountLabel}` : ''}`}
          </button>
          <small>
            {canWrite
              ? `${accountLabel}${method === 'savings' ? ' savings' : ''} ${money(nowAmt)} → ${signed(afterAmt)} in your sheet · ${isIn ? 'comes off the sheet' : 'marked paid everywhere'}`
              : acctName
                ? 'Marks it paid; this account’s amount isn’t one Life Hub can change'
                : 'No account chosen — marks it paid without changing a balance'}
          </small>
        </div>
      ) : null}


      {reg && reg.acct ? (
        <section className="bal-drw-sec finance-effect">
          <h4>Effect on {accountLabel}</h4>
          <p className="bal-drw-effect">
            {reg.landed ? (
              <>Already in its Now amount (added {shortDay(reg.landed)}).</>
            ) : (
              <>
                {signed(reg.before)} → <b className={reg.after < 0 ? 'is-neg' : ''}>{signed(reg.after)}</b> on {shortDay(reg.when)}
                {reg.pot === 'sav' ? ' · from savings' : ''} · week of {book.weeks[reg.week].label}
              </>
            )}
          </p>
          <button type="button" className="bal-link" onClick={() => panels.openAccount(reg.acct)}>
            Open {accountLabel} ›
          </button>
        </section>
      ) : null}

      {others.length ? (
        <section className="bal-drw-sec">
          <h4>Other dates</h4>
          <ul className="bal-drw-others">
            {others.map(o => {
              const oPlanned = book.plan.picks.has(o.key) && book.acctOf(o) && (o.kind === 'in' || book.payOnOf(o));
              return (
                <li key={o.key}>
                  <button type="button" onClick={() => panels.openLine(o.key)}>
                    <span>{shortDay(o.due)}</span>
                    <b>{o.amount === undefined ? '?' : money(o.amount)}</b>
                    <em className={oPlanned ? 'is-ok' : book.plan.picks.has(o.key) ? 'is-pend' : ''}>{oPlanned ? 'Planned' : book.plan.picks.has(o.key) ? 'On the sheet' : 'Not planned'}</em>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}

      {due ? <PaidHistory list={allDues || [due]} paidAt={paidAt || {}} model={model} current={due} /> : null}

      <div className="bal-dlg-actions">
          <div className="bal-form-row">
            {onSheet ? (
              <button type="button" className="bal-btn is-quiet" onClick={() => setBalancePicks([l.key], false)}>
                {l.custom ? 'Delete this item' : 'Take off the balancing sheet'}
              </button>
            ) : (
              <button type="button" className="bal-btn is-primary" onClick={() => setBalancePicks([l.key], true)}>
                Add to the balancing sheet
              </button>
            )}
          </div>
        {model.sheetUrl && !l.custom ? (
          <a className="bal-btn is-quiet-link" href={sheetLink(model, 'Randy')} target="_blank" rel="noopener noreferrer">
            Open in sheet ↗
          </a>
        ) : null}
        <button type="button" className="bal-btn is-primary" onClick={onClose}>
          Done
        </button>
      </div>
      {pick?.at ? <p className="bal-form-note">Plan last changed {new Date(pick.at).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</p> : null}
    </Modal>
  );
}

/**
 * One account as its own item: checking + savings (or Now), pending, and its sub-ledger — what's
 * planned to come out of it and go into it — for a week or the whole month.
 */
/** Which shared entity (card / subscription / loan) a payment belongs to, if any. */
function entityOfDue(d: BillDue, model: MoneyModel, monthDues: BillDue[], get: (key: string) => MetaEntry | undefined): { type: 'card' | 'sub' | 'loan'; id: string } | undefined {
  const kind = d.bill.kind || 'bill';
  if (kind === 'card') {
    const row = cardRows(model, monthDues, get).find(r => r.due?.key === d.key) || nearest(d.bill.nameBeforeLabel ?? d.bill.name, cardRows(model, monthDues, get), r => r.name);
    return row ? { type: 'card', id: row.name } : undefined;
  }
  if (kind === 'sub') return { type: 'sub', id: (d.bill.origName ?? d.bill.name).trim() };
  if (kind === 'bill') {
    const loan = loanRows(model, monthDues, get).find(r => r.due && r.due.bill.name === d.bill.name);
    return loan ? { type: 'loan', id: loan.name } : undefined;
  }
  return undefined;
}

const longDate = (iso: string) => fromDayKey(iso).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' });
/** "2 yr 3 mo" since a YYYY-MM-DD day. */
function heldFor(since: string): string {
  const a = fromDayKey(since);
  const n = new Date();
  let months = (n.getFullYear() - a.getFullYear()) * 12 + n.getMonth() - a.getMonth();
  if (n.getDate() < a.getDate()) months -= 1;
  if (months < 0) return '';
  const y = Math.floor(months / 12);
  const m = months % 12;
  return y ? `${y} yr${m ? ` ${m} mo` : ''}` : m ? `${m} mo` : 'under a month';
}

/** How long he's had it: typed once on the entity, shared by every place it shows. */
function SinceField({ metaKey, label }: { metaKey: string; label: string }) {
  const { get } = useMoneyMeta();
  const since = get(metaKey)?.since;
  return (
    <div className="mb-cp-edit">
      <label className="is-wide">
        {label}
        <input type="date" defaultValue={since || ''} onChange={e => setMeta(metaKey, { since: e.target.value || undefined })} />
      </label>
      <p className="mb-dim">{since ? `Held ${heldFor(since) || '—'} (since ${longDate(since)}).` : 'How long you’ve had it isn’t known yet — type a start date above.'}</p>
    </div>
  );
}

/**
 * Payment history for one bill: last paid (when + how much), the usual amount, whether this one is
 * more, then every payment folded — this month's and later from the schedule, earlier months from the
 * sheet's rows (struck = paid) and every Mark paid tap (amounts recorded from Nov 4, 2026 on).
 */
function PaidHistory({ list, paidAt, model, current }: { list: BillDue[]; paidAt: Record<string, string>; model?: MoneyModel; current?: BillDue }) {
  const { meta } = useMoneyMeta();
  const [range, setRange] = useState<3 | 12>(3);
  const base = current || list[0];
  if (!base) return null;
  const h = billHistory(base.bill, list, model?.items || [], paidAt, meta);
  if (!h.rows.length) return null;
  const day = (iso: string) => fromDayKey(iso.slice(0, 10)).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' });
  const now = current?.bill.amount;
  const diff = now !== undefined && h.usual !== undefined ? now - h.usual : 0;
  const cutoff = (() => { const c = new Date(); c.setMonth(c.getMonth() - range); return dayKey(c); })();
  const shown = h.rows.filter(r => r.due >= cutoff);
  const paidShown = shown.filter(r => r.state === 'paid' || r.state === 'crossed');
  const paidTotal = paidShown.reduce((t, r) => t + (r.amount ?? 0), 0);
  const stateText = (r: (typeof h.rows)[number]) =>
    r.state === 'paid' ? `paid ${r.paidOn ? day(r.paidOn) : ''}` : r.state === 'crossed' ? 'crossed off in the sheet' : r.state === 'skipped' ? 'skipped' : r.due < dayKey(new Date()) ? 'not paid' : 'coming up';
  return (
    <details className="finance-history">
      <summary>
        <strong>Payment history</strong>
        <span>{h.lastPaid ? `Last paid ${h.lastPaid.amount === undefined ? '?' : money(h.lastPaid.amount)} · ${day(h.lastPaid.paidOn || h.lastPaid.due)}` : 'No payment marked yet'}</span>
      </summary>
      <div className="finance-history-body">
        <div className="mb-cp-figs">
          <span><small>last paid</small><b>{h.lastPaid ? (h.lastPaid.amount !== undefined ? money(h.lastPaid.amount) : '?') : '—'}</b><small>{h.lastPaid ? (h.lastPaid.paidOn ? `on ${day(h.lastPaid.paidOn)}` : `${day(h.lastPaid.due)} bill`) : 'no payment marked yet'}</small></span>
          <span><small>usual amount</small><b>{h.usual !== undefined ? money(h.usual) : '—'}</b></span>
          {current && now !== undefined ? (
            <span><small>this one</small><b className={diff > 0 ? 'mb-late' : diff < 0 ? 'mb-ok' : ''}>{money(now)}</b><small>{diff > 0 ? `${money(diff)} more than usual` : diff < 0 ? `${money(-diff)} less than usual` : 'same as usual'}</small></span>
          ) : null}
        </div>
        <div className="mb-hist-range" role="tablist" aria-label="History range">
          {([[3, 'Past 3 months'], [12, 'Past year']] as const).map(([n, label]) => (
            <button key={n} type="button" role="tab" aria-selected={range === n} className={`sk-btn is-small${range === n ? ' is-on' : ''}`} onClick={() => setRange(n)}>{label}</button>
          ))}
          <span className="mb-dim">{paidShown.length} paid · {money(paidTotal) || '$0'} total</span>
        </div>
        {shown.length ? (
          <ul className="mb-cp-list">
            {shown.map(r => (
              <li key={r.key}>
                <span>{day(r.due)}</span>
                <b className={h.usual !== undefined && r.amount !== undefined && r.amount > h.usual ? 'mb-late' : ''}>{r.amount !== undefined ? money(r.amount) : '?'}</b>
                <small>{stateText(r)}</small>
              </li>
            ))}
          </ul>
        ) : <p className="mb-dim">Nothing recorded in the past {range === 3 ? '3 months' : 'year'}.</p>}
      </div>
    </details>
  );
}

const PAID_STATES = ['paid', 'crossed', 'charged', 'skipped'];

/** Edit just this one payment (amount, new due day, skip, note); the next cycle stays as it was. */
function ChangeThisOne({ due, onGone }: { due: BillDue; onGone?: () => void }) {
  const [open, setOpen] = useState(false);
  const [said, setSaid] = useState('');
  const edit = loadBillEdits()[due.key];
  const changed = Boolean(edit && (edit.skip || edit.moveTo || edit.amount !== undefined || edit.note));
  return (
    <div className="mb-cp-change">
      {changed && !open ? <p className="mb-dim">Changed for this one: {billChangeText(due) || 'edited'}{due.editNote ? ` · ${due.editNote}` : ''}</p> : null}
      {open ? (
        <BillChangeForm due={due} onDone={() => setOpen(false)} onGone={onGone} hideFlags onSaved={setSaid} />
      ) : (
        <button type="button" className="sk-btn is-small" onClick={() => { setSaid(''); setOpen(true); }}>
          {changed ? 'Edit change' : 'Edit amount, date or note'}
          {changed ? null : <span className="finance-screen-reader">, or sheet name</span>}
        </button>
      )}
      {said && !open ? <p className="mb-saved" role="status">{said}</p> : null}
      {open ? null : <PaymentStatusControls due={due} />}
    </div>
  );
}

/** A loan's shared panel: the Credit tab's figures, whichever row you came from (Bills or Credit). */
function LoanPanel({ name, model, dues, monthDues, paidAt, onPaid, onBack, onClose }: { name: string; model: MoneyModel; dues: BillDue[]; monthDues: BillDue[]; paidAt: Record<string, string>; onPaid: (d: BillDue) => void; onBack?: () => void; onClose: () => void }) {
  const { get } = useMoneyMeta();
  const title = useFinanceLabel(`loan:${metaName(name)}`, name);
  const l = loanRows(model, monthDues, get).find(x => metaName(x.name) === metaName(name));
  if (!l)
    return (
      <Modal label="Loan" onClose={onClose} onBack={onBack}>
        <h3>{name}</h3>
        <p className="mny-empty">This loan isn’t in the sheet’s credit accounts or the loans added here.</p>
      </Modal>
    );
  const m = get(l.key);
  const num = (v: string) => (v.trim() === '' ? undefined : Number(v));
  const history = dues.filter(d => (d.bill.kind || 'bill') === 'bill' && l.due && d.bill.name === l.due.bill.name);
  const asset = ASSETS.find(x => x.loan && metaName(x.loan) === metaName(l.name));
  const state = l.due ? monthState(l.due, paidAt) : undefined;
  return (
    <Modal label={title.name} onClose={onClose} onBack={onBack}>
      <div className="bal-drw-head">
        <FinanceType>Loan{l.closed ? ' · closed' : ''}</FinanceType>
        <FinanceName {...title} />
        {l.what ? <p className="mb-dim">{l.what}</p> : null}
        {l.due && state ? <p className="bal-drw-chips"><span className={PAID_STATES.includes(state) ? 'is-ok' : state === 'late' ? 'is-short' : ''}>{STATE_TEXT[state](l.due, paidAt)}</span></p> : null}
      </div>
      <div className="finance-summary-grid">
        <div className="finance-summary-facts">
      <div className="mb-cp-figs">
        {asset ? null : (
          <>
            <span><small>balance left</small><b>{l.bal !== undefined ? money(l.bal) : '—'}</b></span>
            <span><small>principal</small><b>{l.principal ? money(l.principal) : '—'}</b></span>
            <span><small>payments left</small><b>{l.paymentsLeft ?? '—'}</b></span>
          </>
        )}
        {asset && l.principal ? <span><small>principal</small><b>{money(l.principal)}</b></span> : null}
        <span><small>rate</small><b>{m?.apr !== undefined ? `${m.apr}%` : '—'}</b></span>
        <span><small>payment</small><b>{l.payment ? money(l.payment) : '—'}</b></span>
        <span><small>due</small><b>{l.due ? fromDayKey(l.due.due).toLocaleDateString([], { month: 'short', day: 'numeric' }) : '—'}</b></span>
        {asset ? null : <span><small>% paid</small><b>{l.principal && l.bal !== undefined ? `${Math.round(((l.principal - l.bal) / l.principal) * 100)}%` : '—'}</b></span>}
      </div>
      {l.due ? <ChangeThisOne due={l.due} onGone={onClose} /> : null}
        </div>
        <section className="bal-drw-sec finance-summary-priority">
          <h4>Priority</h4>
      {l.due ? <BillFlagsFields due={l.due} dueKeys={history.map(x => x.key)} fields="level" /> : null}
        </section>
      </div>
      {l.due ? <BillFlagsFields due={l.due} dueKeys={history.map(x => x.key)} fields="date" /> : null}
      {asset ? (
        <section className="bal-drw-sec skm-as-inloan">
          <h4>{asset.name} · {asset.what}</h4>
          <AssetBlock id={asset.id} model={model} dues={dues} monthDues={monthDues} paidAt={paidAt} />
        </section>
      ) : null}
      <h4 className="mb-cp-h">Loan terms</h4>
      <div className="mb-cp-edit">
        <label>Principal $<input type="number" step="0.01" defaultValue={m?.principal ?? ''} onBlur={e => setMeta(l.key, { principal: num(e.target.value) })} /></label>
        <label>Payments left<input type="number" step="1" defaultValue={m?.paymentsLeft ?? ''} onBlur={e => { const v = num(e.target.value); if (v === m?.paymentsLeft) return; setMeta(l.key, { paymentsLeft: v }); if (asset) setMeta(assetKey(asset.id), { asOf: new Date().toLocaleDateString('en-CA') }); }} /></label>
        <label>Rate (APR %)<input type="number" step="0.01" defaultValue={m?.apr ?? ''} onBlur={e => setMeta(l.key, { apr: num(e.target.value) })} /></label>
      </div>
      {l.hub ? (
        <div className="mb-cp-edit">
          <label>Balance left $<input type="number" step="0.01" defaultValue={m?.bal ?? ''} onBlur={e => setMeta(l.key, { bal: num(e.target.value) })} /></label>
          <label>Monthly payment $<input type="number" step="0.01" defaultValue={l.hub.amount ?? ''} onBlur={e => updateLifeSub(l.hub!.id, { amount: num(e.target.value) })} /></label>
          <label>Due day each month<input type="number" min={1} max={31} defaultValue={l.hub.day} onBlur={e => { const n = Number(e.target.value); if (n >= 1 && n <= 31) updateLifeSub(l.hub!.id, { day: n }); }} /></label>
          <label className="is-wide">Lender / what it’s for<input type="text" defaultValue={l.hub.note || ''} onBlur={e => updateLifeSub(l.hub!.id, { note: e.target.value.trim() || undefined })} /></label>
        </div>
      ) : null}
      {asset ? null : <LoanPlan l={l} apr={m?.apr} paidThisMonth={Boolean(state && PAID_STATES.includes(state))} />}
      <SinceField metaKey={l.key} label="Loan started" />
      <PaidHistory list={history} paidAt={paidAt} model={model} current={l.due} />
      <div className="bal-dlg-actions">
        <button type="button" className="sk-btn is-small" onClick={() => { setMeta(l.key, { closed: l.closed ? undefined : true }); if (l.hub) updateLifeSub(l.hub.id, { status: l.closed ? 'active' : 'cancelled' }); }}>{l.closed ? 'Reopen' : 'Mark closed'}</button>
        {l.hub ? (
          <button type="button" className="sk-btn is-small is-danger" onClick={() => { if (window.confirm(`Delete ${l.name}? It comes off the Loans table and every list.`)) { updateLifeSub(l.hub!.id, { removed: true }); onClose(); } }}>Delete loan</button>
        ) : null}
        {l.due && state && !PAID_STATES.includes(state) ? <button type="button" className="sk-btn is-small is-prominent" onClick={() => { onPaid(l.due!); onClose(); }}>Mark paid</button> : null}
      </div>
    </Modal>
  );
}

/**
 * A loan's payoff and balance log (Fortiva, Nelnet): when it's paid off at the payment due now or at a
 * typed one, interest or none, and every payment / credit that moved the balance. Logging a credit writes
 * the new balance into the sheet's Bal cell (life-hub.tsx moveLoan); a loan added on Life Hub keeps it here.
 */
function LoanPlan({ l, apr, paidThisMonth }: { l: LoanRow; apr?: number; paidThisMonth: boolean }) {
  const { get } = useMoneyMeta();
  const log: LoanLogEntry[] = (get(loanLogKey(l.name))?.log as LoanLogEntry[] | undefined) || [];
  const [what, setWhat] = useState('');
  const [amt, setAmt] = useState('');
  const [day, setDay] = useState(dayKey(new Date()));
  const [note, setNote] = useState('');
  const bal = l.bal;
  const rate = apr && apr > 0 ? apr : 0;
  const now = new Date();
  // First payment the projection counts: this month's if it isn't paid yet, else next month's.
  const first = l.due && !paidThisMonth ? fromDayKey(l.due.due) : new Date(now.getFullYear(), now.getMonth() + 1, l.due ? fromDayKey(l.due.due).getDate() : 1);
  const pay = l.payment;
  const base = bal !== undefined && pay ? loanPayoff(bal, pay, rate, first) : null;
  const altN = Number(what.replace(/[$,\s]/g, ''));
  const alt = bal !== undefined && what.trim() && altN > 0 ? loanPayoff(bal, altN, rate, first) : undefined;
  const monthYear = (d: Date) => d.toLocaleDateString([], { month: 'short', year: 'numeric' });
  const line = (p: ReturnType<typeof loanPayoff>, at: number) =>
    p ? `${money(at)}/mo → paid off ${monthYear(p.date)} · ${p.months} payment${p.months === 1 ? '' : 's'}${rate ? ` · ${money(p.interest)} interest` : ''}` : `${money(at)}/mo never catches up with the interest`;
  const submit = () => {
    const n = Number(amt.replace(/[$,\s]/g, ''));
    if (!(n > 0)) return;
    if (l.hub) {
      // Added on Life Hub: no sheet cell, so the balance and the log live here.
      const before = l.bal ?? 0;
      const after = Math.max(0, Math.round((before - n) * 100) / 100);
      setMeta(l.key, { bal: after });
      setMeta(loanLogKey(l.name), { log: [...loanLog(l.name), { id: `credit:${Date.now().toString(36)}`, date: day, kind: 'credit', amount: n, note: note.trim() || undefined, before, after }] });
    } else requestLoanAdjust({ loan: l.name, amount: n, date: day, note: note.trim() || undefined });
    setAmt('');
    setNote('');
  };
  return (
    <section className="bal-drw-sec mb-loanplan">
      <h4>Payoff</h4>
      <p className="mb-dim">{rate ? `${rate}% APR: interest is added each month, so part of every payment goes to interest.` : 'No interest: the balance only goes down, by what you pay or are credited.'}</p>
      {bal === undefined ? (
        <p className="mny-empty">No balance yet{l.hub ? '. Type it under Loan terms.' : ' in the sheet’s Bal cell.'}</p>
      ) : !pay ? (
        <p className="mny-empty">No monthly payment found to project from.</p>
      ) : (
        <p className="mb-loanplan-now"><b>{line(base, pay)}</b>{paidThisMonth ? <small> · this month’s payment is done</small> : null}</p>
      )}
      {bal !== undefined ? (
        <label className="mb-loanplan-what">
          What if I pay $<input inputMode="decimal" value={what} onChange={e => setWhat(e.target.value)} placeholder={pay ? String(pay) : 'amount'} aria-label="Monthly amount to try" />/mo
          {alt !== undefined ? <span>{line(alt, altN)}</span> : null}
        </label>
      ) : null}
      <h4>Balance log</h4>
      {log.length ? (
        <ul className="mb-loanlog">
          {[...log].sort((a, b) => b.date.localeCompare(a.date)).map(e => (
            <li key={e.id}>
              <span>{fromDayKey(e.date).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' })}</span>
              <b>{e.kind === 'payment' ? 'Payment' : 'Credit'}{e.note ? ` · ${e.note}` : ''}</b>
              <span className="num">−{money(e.amount)}</span>
              <small>{e.sheet === false ? 'sheet not updated: change the Bal cell by hand' : e.after !== undefined ? `balance ${money(e.after)}` : ''}</small>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mny-empty">Nothing logged yet. Payments you mark Paid from now on, and credits you add below, show here and move the balance{l.hub ? '' : ' in the sheet'}.</p>
      )}
      <form className="mb-cp-edit mb-loanlog-add" onSubmit={e => { e.preventDefault(); submit(); }}>
        <label>Credit / adjustment $<input inputMode="decimal" value={amt} onChange={e => setAmt(e.target.value)} placeholder="30" required /></label>
        <label>Day<input type="date" value={day} onChange={e => setDay(e.target.value)} /></label>
        <label className="is-wide">Why<input type="text" value={note} onChange={e => setNote(e.target.value)} placeholder="e.g. account credit, fee refund" /></label>
        <button type="submit" className="sk-btn is-small">Log it (takes it off the balance)</button>
      </form>
    </section>
  );
}

// Pay later providers (Klarna, Afterpay, Affirm, Zip): one card each on Money › Outgoing › Pay Later, and the provider pop-out.
const PL_PROVIDERS = ['Klarna', 'Afterpay', 'Affirm', 'Zip'];
const PL_TINT: Record<string, string> = { klarna: '#ffc2d4', afterpay: '#b6f5df', affirm: '#cdd0ff', zip: '#e2cdff' };
/** Spending power is typed by Randy on Life Hub (it changes often): money meta `plpower:<provider>` { amount }, cloud-synced. The sheet's Available cell is the fallback. */
const plPowerKey = (provider: string) => `plpower:${metaName(provider)}`;
const plNum = (t?: string) => {
  const n = Number(String(t || '').replace(/[^0-9.-]/g, ''));
  return t && /\d/.test(t) && Number.isFinite(n) ? n : undefined;
};
const plShort = (d?: string) => (d ? fromDayKey(d).toLocaleDateString([], { month: 'short', day: 'numeric' }) : 'no date');

type PlPlan = { key: string; name: string; rows: MoneyItem[]; open: MoneyItem[]; count?: number; each: number; total: number; left: number; paid: number; next?: MoneyItem };
type PlView = { provider: string; plans: PlPlan[]; done: PlPlan[]; balance: number; balanceFrom: 'sheet' | 'ledger'; power?: number; powerFrom?: 'hub' | 'sheet'; powerAt?: string; next?: MoneyItem; late: MoneyItem[] };

function payLaterView(provider: string, model: MoneyModel, paidAt: Record<string, string>, get: (key: string) => MetaEntry | undefined, today: string): PlView {
  const k = metaName(provider);
  const sum = (model.paylaterSums?.rows || []).find(r => metaName(r[0]?.text.replace(/\s*sum$/i, '') || '') === k);
  const isOpen = (i: MoneyItem) => !i.skipped && !paidAt[i.id];
  const groups = new Map<string, MoneyItem[]>();
  for (const i of model.items) {
    if (i.kind !== 'paylater' || i.projected || metaName(i.provider || '') !== k) continue;
    const n = /\bof\s*(\d+)/i.exec(i.installment || '')?.[1] || '';
    const key = `${metaName(i.name)}|${n}|${(i.amount || 0).toFixed(2)}`;
    groups.set(key, [...(groups.get(key) || []), i]);
  }
  const all: PlPlan[] = [...groups].map(([key, rows]) => {
    rows.sort((a, b) => (a.date || '').localeCompare(b.date || ''));
    const open = rows.filter(isOpen);
    const count = Number(key.split('|')[1]) || undefined;
    const each = rows[0].amount || 0;
    const left = open.reduce((s, i) => s + (i.amount || 0), 0);
    const total = count ? each * count : rows.reduce((s, i) => s + (i.amount || 0), 0);
    return { key, name: rows[0].name, rows, open, count, each, total, left, paid: Math.max(0, total - left), next: open[0] };
  });
  const plans = all.filter(p => p.open.length).sort((a, b) => (a.next?.date || '').localeCompare(b.next?.date || ''));
  const done = all.filter(p => !p.open.length).sort((a, b) => (b.rows[b.rows.length - 1].date || '').localeCompare(a.rows[a.rows.length - 1].date || ''));
  const open = plans.flatMap(p => p.open);
  const m = get(plPowerKey(provider));
  const sheetPower = plNum(sum?.[3]?.text);
  return {
    provider,
    plans,
    done,
    // Open ledger payments, not the sheet's Sum cell (that one also counts paid rows).
    balance: Math.round(open.reduce((s, i) => s + (i.amount || 0), 0) * 100) / 100,
    balanceFrom: 'ledger',
    power: m?.amount ?? sheetPower,
    powerFrom: m?.amount !== undefined ? 'hub' : sheetPower !== undefined ? 'sheet' : undefined,
    powerAt: m?.amount !== undefined ? m.at : undefined,
    next: [...open].sort((a, b) => (a.date || '').localeCompare(b.date || ''))[0],
    late: open.filter(i => i.date && i.date < today),
  };
}

/** Sheet cells that are not provider names: a date ("Aug 22", "9/11"), a checkbox (TRUE/FALSE), a bare number or blank. */
function isJunkProvider(p: string) {
  const s = p.trim();
  return !s || /^(true|false|yes|no|x|✓)$/i.test(s) || /^[$\d.,\s/-]+$/.test(s) || /^(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?\s+\d{1,2}(,?\s*\d{2,4})?$/i.test(s);
}

function usePayLaterViews(model: MoneyModel, paidAt: Record<string, string>) {
  const { meta, get } = useMoneyMeta();
  const today = dayKey(new Date());
  return useMemo(() => {
    const names = new Map<string, string>();
    for (const p of PL_PROVIDERS) names.set(metaName(p), p);
    for (const r of model.paylaterSums?.rows || []) {
      const p = r[0]?.text.replace(/\s*sum$/i, '').trim();
      if (p && !/^(grand\s+)?totals?$/i.test(p) && !names.has(metaName(p))) names.set(metaName(p), p);
    }
    for (const i of model.items) if (i.kind === 'paylater' && i.provider && !names.has(metaName(i.provider))) names.set(metaName(i.provider), i.provider.trim());
    return [...names.values()].map(p => payLaterView(p, model, paidAt, get, today));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [model, paidAt, meta, today]);
}

/** Used share of a provider's limit: balance ÷ (balance + spending power). */
function PlMeter({ v }: { v: PlView }) {
  if (v.power === undefined) return <span className="pl-meter is-unknown" aria-hidden="true" />;
  const room = v.balance + v.power;
  const pct = room > 0 ? Math.round((v.balance / room) * 100) : 0;
  return (
    <span className="pl-meter" role="img" aria-label={`${pct}% of the limit in use`}>
      <i style={{ width: `${pct}%` }} />
    </span>
  );
}

/** One card per provider, above + Add pay later. Busy providers come first and big; clear ones sit small at the end. */
function PayLaterCards({ model, paidAt }: { model: MoneyModel; paidAt: Record<string, string> }) {
  // A junk name (date, TRUE, number) with nothing owed is a stray sheet cell, not a provider: no tile for it.
  const views = usePayLaterViews(model, paidAt).filter(v => !(isJunkProvider(v.provider) && !v.plans.length && v.balance <= 0));
  const busy = views.filter(v => v.plans.length || v.balance > 0).sort((a, b) => b.balance - a.balance);
  const clear = views.filter(v => !busy.includes(v));
  const card = (v: PlView) => {
    const isBusy = busy.includes(v);
    return (
      <button
        key={v.provider}
        type="button"
        role="listitem"
        className={`pl-card${isBusy ? '' : ' is-clear'}${v.late.length ? ' is-late' : ''}`}
        style={{ ['--pl-tint' as string]: tint(PL_TINT[metaName(v.provider)] || '#e6e1d4') }}
        onClick={() => openPayLater(v.provider)}
        title={`Open ${v.provider}: balance, spending power, plans and purchases`}
      >
        <span className="pl-card-top">
          <BrandLogo name={v.provider} size={18} />
          <b>{v.provider}</b>
          {v.late.length ? <em>{v.late.length} past due</em> : null}
        </span>
        {isBusy ? (
          <>
            <span className="pl-card-bal">
              <strong>{money(v.balance)}</strong>
              <small>balance</small>
            </span>
            <PlMeter v={v} />
            <span className="pl-card-power">{v.power !== undefined ? <><b>{money(v.power)}</b> spending power</> : <span className="pl-card-unset">Set spending power</span>}</span>
            <span className="pl-card-foot">
              {v.plans.length} plan{v.plans.length === 1 ? '' : 's'}
              {v.next ? ` · next ${plShort(v.next.date)} ${money(v.next.amount || 0)}` : ''}
            </span>
          </>
        ) : (
          <span className="pl-card-power">{v.power !== undefined ? <><b>{money(v.power)}</b> to spend · nothing owed</> : 'Nothing owed'}</span>
        )}
      </button>
    );
  };
  return (
    <div className="pl-cards" role="list" aria-label="Pay later providers">
      {busy.map(card)}
      {clear.map(card)}
    </div>
  );
}

/** Spending power, typed on Life Hub. Blank = go back to the sheet's Available figure. */
function PlPowerField({ v }: { v: PlView }) {
  const commit = (raw: string) => {
    const t = raw.trim();
    const n = t ? plNum(t) : undefined;
    if (t && n === undefined) return;
    if (n === (v.powerFrom === 'hub' ? v.power : undefined)) return;
    setMeta(plPowerKey(v.provider), { amount: n });
  };
  return (
    <label className="pl-power">
      <small>spending power</small>
      <span className="pl-power-in">
        $
        <input
          key={`${v.power ?? ''}-${v.powerAt ?? ''}`}
          inputMode="decimal"
          defaultValue={v.powerFrom === 'hub' && v.power !== undefined ? String(v.power) : ''}
          placeholder={v.powerFrom === 'sheet' && v.power !== undefined ? `${v.power} (sheet)` : 'type it'}
          aria-label={`${v.provider} spending power`}
          onBlur={e => commit(e.target.value)}
          onKeyDown={e => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
        />
      </span>
      <em>{v.powerFrom === 'hub' && v.powerAt ? `you set it ${plShort(dayKey(new Date(v.powerAt)))}` : v.powerFrom === 'sheet' ? 'from the sheet · type to change' : 'check the app, then type it'}</em>
    </label>
  );
}

/** A pay-later provider's hub: balance, editable spending power, each open plan (its installments) and the purchases behind them. */
function PayLaterPanel({ provider, model, paidAt, onBack, onClose }: { provider: string; model: MoneyModel; paidAt: Record<string, string>; onBack?: () => void; onClose: () => void }) {
  const views = usePayLaterViews(model, paidAt);
  const v = views.find(x => metaName(x.provider) === metaName(provider)) || views[0];
  const today = dayKey(new Date());
  const [showDone, setShowDone] = useState(false);
  if (!v) return null;
  const purchases = [...v.plans, ...(showDone ? v.done : [])];
  return (
    <Modal label={provider} onClose={onClose} onBack={onBack}>
      <div className="bal-drw-head pl-head" style={{ ['--pl-tint' as string]: tint(PL_TINT[metaName(v.provider)] || '#e6e1d4') }}>
        <FinanceType>Pay later</FinanceType>
        <h3>
          <BrandLogo name={v.provider} size={22} /> {v.provider}
        </h3>
        {v.late.length ? <p className="bal-drw-chips"><span className="is-short">{v.late.length} past due · {money(v.late.reduce((s, i) => s + (i.amount || 0), 0))}</span></p> : null}
      </div>
      <div className="pl-hero">
        <div className="pl-hero-bal">
          <small>current balance</small>
          <strong>{money(v.balance)}</strong>
          <em>{v.balanceFrom === 'sheet' ? 'sheet total' : 'open payments in the ledger'}</em>
        </div>
        <PlPowerField v={v} />
        <div className="pl-hero-next">
          <small>next payment</small>
          <strong>{v.next ? money(v.next.amount || 0) : '—'}</strong>
          <em>{v.next ? `${plShort(v.next.date)} · ${v.next.name}` : 'nothing due'}</em>
        </div>
      </div>
      <PlMeter v={v} />
      <section className="bal-drw-sec">
        <h4>Payment plans · {v.plans.length}</h4>
        {v.plans.length ? (
          <ul className="pl-plans">
            {v.plans.map(p => {
              const n = Math.max(p.count || 0, p.rows.length);
              const firstOpen = n - p.open.length;
              return (
                <li key={p.key} className={p.next?.date && p.next.date < today ? 'is-late' : ''}>
                  <div className="pl-plan-top">
                    <b>{p.name}</b>
                    <span>
                      {money(p.total)} <small>purchase</small>
                    </span>
                  </div>
                  <ol className="pl-dots" aria-label={`${firstOpen} of ${n} paid`}>
                    {Array.from({ length: n }, (_, i) => {
                      const row = i >= firstOpen ? p.open[i - firstOpen] : undefined;
                      const late = row?.date && row.date < today;
                      return (
                        <li key={i} className={row ? (late ? 'is-late' : 'is-open') : 'is-paid'} title={row ? `${i + 1} of ${n} · ${plShort(row.date)} · ${money(row.amount || 0)}` : `${i + 1} of ${n} · paid`}>
                          <i />
                          <small>{row ? plShort(row.date) : 'paid'}</small>
                        </li>
                      );
                    })}
                  </ol>
                  <p className="pl-plan-foot">
                    next {plShort(p.next?.date)} · {money(p.next?.amount || 0)} · <b>{money(p.paid)}</b> paid · <b>{money(p.left)}</b> left
                  </p>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="mny-empty">No open payments for {v.provider} in the sheet’s Full Ledger.</p>
        )}
      </section>
      {v.plans.length || v.done.length ? (
        <section className="bal-drw-sec">
          <h4>Purchases</h4>
          <table className="pl-buys">
            <thead>
              <tr><th>Purchase</th><th>Amount</th><th>Plan</th><th>Left</th></tr>
            </thead>
            <tbody>
              {purchases.map(p => (
                <tr key={p.key} className={p.open.length ? '' : 'is-done'}>
                  <td>{p.name}<small>from {plShort(p.rows[0].date)}</small></td>
                  <td>{money(p.total)}</td>
                  <td>{p.count ? `${p.count} × ${money(p.each)}` : `${p.rows.length} payments`}</td>
                  <td>{p.open.length ? money(p.left) : 'paid off'}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {v.done.length ? (
            <button type="button" className="sk-btn is-small" onClick={() => setShowDone(x => !x)}>
              {showDone ? 'Hide paid-off purchases' : `Show ${v.done.length} paid-off purchase${v.done.length === 1 ? '' : 's'}`}
            </button>
          ) : null}
        </section>
      ) : null}
      <p className="mb-dim">Balance from the sheet’s Pay later sums; plans and purchases from the Full Ledger (purchase = each payment × number of payments). Spending power is what you type here; it syncs to your other devices.</p>
    </Modal>
  );
}

/** Paid-from picker: bank accounts and cards with their last 4; a typed account that isn't in either list (Current Debit, a Zip card) still shows. */
function PayFromSelect({ value, onPick, banks, cards, label }: { value: string; onPick: (acct: string) => void; banks: Array<{ name: string; label: string }>; cards: string[]; label: string }) {
  const { meta } = useMoneyMeta();
  const known = value === '' || value === 'Misc' || banks.some(b => b.name === value) || cards.includes(value);
  return (
    <select className="mb-cp-sel" value={value} onChange={e => onPick(e.target.value)} aria-label={label}>
      <option value="">Not set</option>
      <option value="Misc">Misc (more than one)</option>
      {!known ? <option value={value}>{withLast4(value, meta)}</option> : null}
      <optgroup label="Accounts">{banks.map(b => <option key={b.name} value={b.name}>{last4Of(b.name, meta) && !b.label.includes(last4Of(b.name, meta)) ? `${b.label} •${last4Of(b.name, meta)}` : b.label}</option>)}</optgroup>
      <optgroup label="Cards">{cards.map(c => <option key={c} value={c}>{withLast4(c, meta)}</option>)}</optgroup>
    </select>
  );
}

/** Randy's note on a bill / sub / pay later (other saved cards, balance left). Hub subs keep it on the sub itself. */
function NotesField({ src, hubSub }: { src: string; hubSub?: LifeSub }) {
  const { get } = useMoneyMeta();
  const val = hubSub ? hubSub.note || '' : get(`note:${src}`)?.note || '';
  return (
    <>
      <h4 className="mb-cp-h">Notes</h4>
      <textarea
        key={`${src}:${val}`}
        className="mb-cp-note"
        rows={2}
        defaultValue={val}
        placeholder="Other saved cards, balance left…"
        aria-label="Notes"
        onBlur={e => {
          const v = e.target.value.trim();
          if (v === val) return;
          if (hubSub) updateLifeSub(hubSub.id, { note: v || undefined });
          else setMeta(`note:${src}`, { note: v || undefined });
        }}
      />
    </>
  );
}

/** A subscription's shared panel: how long, this month's charge, next charge, where it's paid from. */
/** A subscription's payments, soonest first, and the one its pop-out shows (this month's, else the first). */
function subPayments(name: string, dues: BillDue[]) {
  const list = dues.filter(d => d.bill.kind === 'sub' && [d.bill.origName, d.bill.nameBeforeLabel ?? d.bill.name].some(label => label?.trim().toLowerCase() === name.trim().toLowerCase()));
  const cur = [...list].sort((a, b) => a.due.localeCompare(b.due));
  const thisMonth = new Date().toISOString().slice(0, 7);
  return { list, cur, thisMonth, mine: cur.find(d => d.due.startsWith(thisMonth)) || cur[0] };
}

function SubPanel({ name, model, dues, paidAt, onPaid, onBack, onClose }: { name: string; model: MoneyModel; dues: BillDue[]; paidAt: Record<string, string>; onPaid: (d: BillDue) => void; onBack?: () => void; onClose: () => void }) {
  const fromOf = usePayFrom();
  const { list, cur, thisMonth, mine } = subPayments(name, dues);
  const banks = bankRows(model).filter(r => !r.resale);
  const cards = cardSummaries(model).map(c => c.name.replace(/\s+/g, ' '));
  const open = cur.find(d => !PAID_STATES.includes(monthState(d, paidAt)));
  const state = mine ? monthState(mine, paidAt) : undefined;
  // Renamed on Life Hub: the hub sub and pay-from stay under the sheet / original name.
  const orig = (mine?.bill.origName ?? name).trim();
  const ruleBill = mine?.bill ?? { kind: 'sub', name: orig };
  const title = billDisplayName(ruleBill, loadBillDays());
  const hubSub = loadLifeSubs().find(x => !x.removed && x.name.trim().toLowerCase() === orig.toLowerCase());
  const src = srcKey('pay', orig);
  const pick = (acct: string) => {
    setMeta(`from:${src}`, { acct: acct || NO_ACCT });
    const bank = banks.find(b => b.name === acct);
    updatePick(`src:${src}`, { mark: null, acct: bank ? bank.name : undefined });
  };
  return (
    <Modal label={`${title} details`} onClose={onClose} onBack={onBack}>
      <div className="bal-drw-head">
        <FinanceType>Subscription</FinanceType>
        <FinanceName name={title} onRename={next => setBillDisplayName(ruleBill, next)} />
        {mine && state ? <p className="bal-drw-chips"><span className={PAID_STATES.includes(state) ? 'is-ok' : state === 'late' ? 'is-short' : ''}>{PAID_STATES.includes(state) ? 'Paid this month' : 'Not paid yet this month'} · {STATE_TEXT[state](mine, paidAt)}</span></p> : null}
      </div>
      <div className="finance-summary-grid">
        <div className="finance-summary-facts">
      <div className="mb-cp-figs">
        <span><small>amount</small><b>{mine ? money(mine.bill.amount) || '?' : '—'}</b></span>
        <span><small>next charge</small><b>{open ? fromDayKey(open.due).toLocaleDateString([], { month: 'short', day: 'numeric' }) : '—'}</b></span>
      </div>
      {mine ? <ChangeThisOne due={mine} onGone={onClose} /> : null}
        </div>
        <section className="bal-drw-sec finance-summary-priority">
          <h4>Priority</h4>
      {mine ? <BillFlagsFields due={mine} dueKeys={list.map(x => x.key)} fields="level" /> : null}
        </section>
      </div>
      {mine ? <BillFlagsFields due={mine} dueKeys={list.map(x => x.key)} fields="date" /> : null}
      <SinceField metaKey={`sub:${metaName(name)}`} label="Subscribed since" />
      <h4 className="mb-cp-h">Paid from</h4>
      <PayFromSelect value={mine ? fromOf(mine) : ''} onPick={pick} banks={banks} cards={cards} label={`Pay ${name} from`} />
      <NotesField src={src} hubSub={hubSub} />
      <PaidHistory list={list} paidAt={paidAt} model={model} current={mine} />
      {hubSub ? (
        <>
          <h4 className="mb-cp-h">Yours to edit</h4>
          <div className="mb-cp-edit">
            <label>Amount $<input type="number" step="0.01" defaultValue={hubSub.amount ?? ''} onBlur={e => updateLifeSub(hubSub.id, { amount: e.target.value.trim() === '' ? undefined : Number(e.target.value) })} /></label>
            <label>Charges on day<input type="number" min={1} max={31} defaultValue={hubSub.day} onBlur={e => { const n = Number(e.target.value); if (n >= 1 && n <= 31) updateLifeSub(hubSub.id, { day: n }); }} /></label>
            <label>Status
              <select defaultValue={hubSub.status} onChange={e => updateLifeSub(hubSub.id, { status: e.target.value as LifeSub['status'] })}>
                <option value="active">Active</option><option value="trial">Trial</option><option value="paused">Paused</option><option value="cancelled">Cancelled</option>
              </select>
            </label>
          </div>
          <p className="mb-dim">These apply to every charge from now on.</p>
        </>
      ) : null}
      <div className="bal-dlg-actions">
        {mine && state && !PAID_STATES.includes(state) ? <button type="button" className="sk-btn is-small is-prominent" onClick={() => { onPaid(mine); onClose(); }}>Mark paid</button> : null}
        <button
          type="button"
          className="sk-btn is-small is-danger"
          onClick={() => {
            if (!window.confirm(`Delete ${name.trim()} for good? Every charge from now on comes off Life Hub (a cancelled trial, say). The sheet isn't changed.`)) return;
            deleteForGood({ name: orig, kind: 'sub', id: mine?.bill.id }, (open?.due || thisMonth).slice(0, 7) < thisMonth ? thisMonth : (open?.due || thisMonth).slice(0, 7));
            onClose();
          }}
        >
          Delete subscription
        </button>
      </div>
    </Modal>
  );
}

/** A credit card's shared panel: figures, this month's payments, and the APR / fee / pay-off rule Life Hub keeps. */
/** "Figures updated today 7:12 AM · 2 h ago": when this card's balance / limit / minimum last changed. */
function CardFreshness({ c, readAt }: { c: CardRow; readAt: string }) {
  const { get } = useMoneyMeta();
  const f = c.hub ? { seenAt: c.hub.updatedAt, first: false } : get(figsKey(c.name));
  if (!f?.seenAt) return null;
  const l = freshLabel(f.seenAt);
  const read = freshLabel(readAt);
  return (
    <p className={`mb-cp-fresh${l.stale ? ' is-stale' : ''}`} title={c.hub ? 'Typed on Life Hub' : `Sheet last read ${read.when}`}>
      <Icon name="clock" size={12} />
      {c.hub ? 'Figures typed here ' : f.first ? 'Figures unchanged since at least ' : 'Figures updated '}
      <b>{l.when}</b> <span>· {l.ago}</span>
      {c.hub ? null : <span className="mb-cp-fresh-read"> · sheet read {read.when}</span>}
    </p>
  );
}

function CardPanel({ name, model, dues, monthDues, paidAt, onPaid, onBack, onClose }: { name: string; model: MoneyModel; dues: BillDue[]; monthDues: BillDue[]; paidAt: Record<string, string>; onPaid: (d: BillDue) => void; onBack?: () => void; onClose: () => void }) {
  const panels = useMoneyPanels();
  const { get } = useMoneyMeta();
  const title = useFinanceLabel(`card:${metaName(name)}`, name);
  const c = cardRows(model, monthDues, get).find(x => metaName(x.name) === metaName(name));
  if (!c)
    return (
      <Modal label="Card" onClose={onClose} onBack={onBack}>
        <h3>{name}</h3>
        <p className="mny-empty">This card isn’t in the sheet’s credit card list.</p>
      </Modal>
    );
  const m = get(c.key);
  const rule = (m as { rule?: string } | undefined)?.rule || '';
  const keep = (patch: Partial<Omit<MetaEntry, 'at'>>) => setMeta(c.key, patch);
  const num = (v: string) => (v.trim() === '' ? undefined : Number(v));
  return (
    <Modal label={title.name} onClose={onClose} onBack={onBack} wide>
      <div className="bal-drw-head">
        <FinanceType>Credit card</FinanceType>
        <FinanceName {...title} suffix={last4Of(c.name) ? <small className="cc-l4"> •{last4Of(c.name)}</small> : null} />
      </div>
      <CardFreshness c={c} readAt={model.refreshedAt} />
      <div className="mb-cp-figs">
        <span><small>balance</small><b>{money(c.bal || 0)}</b></span>
        <span><small>limit</small><b>{c.limit ? money(c.limit) : '—'}</b></span>
        <span><small>available</small><b>{c.avail !== undefined ? money(c.avail) : '—'}</b></span>
        <span><small>used</small><b className={c.util !== undefined && c.util >= 90 ? 'mb-late' : ''}>{c.util !== undefined ? `${Math.round(c.util)}%` : '—'}</b></span>
        <span><small>minimum</small><b>{c.min !== undefined ? money(c.min) : '—'}</b></span>
      </div>
      <h4 className="mb-cp-h">Upcoming &amp; this month</h4>
      {c.due ? (
        <>
          <button type="button" className="mb-cp-due" onClick={() => panels.openLine(c.due!.key)}>
            <span>{title.name}</span>
            <b>{money(c.due.bill.amount || 0)}</b>
            <small>due {longDate(c.due.due)} · {STATE_TEXT[monthState(c.due, paidAt)](c.due, paidAt)}</small>
          </button>
          <ChangeThisOne due={c.due} onGone={onClose} />
          <BillFlagsFields due={c.due} />
          {PAID_STATES.includes(monthState(c.due, paidAt)) ? null : <button type="button" className="sk-btn is-small is-prominent" onClick={() => { onPaid(c.due!); onClose(); }}>Mark paid</button>}
        </>
      ) : (
        <p className="mny-empty">No payment on the schedule this month.</p>
      )}
      <h4 className="mb-cp-h">Card terms &amp; rule</h4>
      <div className="mb-cp-edit">
        <label>APR %<input type="number" step="0.01" defaultValue={m?.apr ?? ''} onBlur={e => keep({ apr: num(e.target.value) })} /></label>
        <label>Monthly fee<input type="number" step="0.01" defaultValue={m?.fee ?? ''} onBlur={e => keep({ fee: num(e.target.value) })} /></label>
        <label className="is-wide">Pay-off rule<input type="text" placeholder="e.g. pay in full every 1st; never above 30%" defaultValue={rule} onBlur={e => keep({ rule: e.target.value.trim() || undefined })} /></label>
      </div>
      <CardPayoff key={c.key} c={c} m={m} paid={!!c.due && PAID_STATES.includes(monthState(c.due, paidAt))} />
      {c.hub ? (
        <>
          <h4 className="mb-cp-h">Card details</h4>
          <div className="mb-cp-edit">
            <label>Balance $<input type="number" step="0.01" defaultValue={c.hub.balance ?? ''} onBlur={e => updateExtraCard(c.hub!.id, { balance: num(e.target.value) })} /></label>
            <label>Limit $<input type="number" step="0.01" defaultValue={c.hub.limit ?? ''} onBlur={e => updateExtraCard(c.hub!.id, { limit: num(e.target.value) })} /></label>
            <label>Minimum payment $<input type="number" step="0.01" defaultValue={c.hub.min ?? ''} onBlur={e => updateExtraCard(c.hub!.id, { min: num(e.target.value) })} /></label>
            <label>Due day each month<input type="number" min={1} max={31} defaultValue={c.hub.dueDay ?? ''} onBlur={e => { const n = num(e.target.value); if (n === undefined || (n >= 1 && n <= 31)) updateExtraCard(c.hub!.id, { dueDay: n }); }} /></label>
          </div>
        </>
      ) : c.noSheetDue ? (
        <>
          <h4 className="mb-cp-h">Due date</h4>
          <p className="mb-dim">The sheet has no due date for this card — set one here and it shows every month.</p>
          <div className="mb-cp-edit">
            <label>Due day each month<input type="number" min={1} max={31} defaultValue={m?.dueDay ?? ''} onBlur={e => { const n = num(e.target.value); if (n === undefined || (n >= 1 && n <= 31)) keep({ dueDay: n }); }} /></label>
            <label>Minimum payment $<input type="number" step="0.01" defaultValue={m?.min ?? c.min ?? ''} onBlur={e => keep({ min: num(e.target.value) })} /></label>
          </div>
        </>
      ) : null}
      <SinceField metaKey={c.key} label="Opened" />
      <PaidHistory list={dues.filter(d => d.bill.kind === 'card' && nearest(d.bill.nameBeforeLabel ?? d.bill.name, cardRows(model, monthDues, get), r => r.name)?.key === c.key)} paidAt={paidAt} model={model} current={c.due} />
      {c.hub ? (
        <div className="bal-dlg-actions">
          <button type="button" className="sk-btn is-small is-danger" onClick={() => { if (window.confirm(`Delete ${c.name}? It comes off the card list and its payments stop.`)) { updateExtraCard(c.hub!.id, { removed: true }); onClose(); } }}>Delete card</button>
        </div>
      ) : null}
    </Modal>
  );
}

/** Any bill / subscription / pay-later occurrence, paid or not: figures, where it's paid from (editable), this month's other payments. */
function ItemPanel({ id, dues, model, paidAt, onPaid, onBack, onClose }: { id: string; dues: BillDue[]; model: MoneyModel; paidAt: Record<string, string>; onPaid: (d: BillDue) => void; onBack?: () => void; onClose: () => void }) {
  const fromOf = usePayFrom();
  const d = dues.find(x => x.key === id);
  const banks = bankRows(model).filter(r => !r.resale);
  const cards = cardSummaries(model).map(c => c.name.replace(/\s+/g, ' '));
  if (!d)
    return (
      <Modal label="Item" onClose={onClose} onBack={onBack}>
        <p className="mny-empty">This item isn’t in the schedule any more.</p>
      </Modal>
    );
  const src = paySrc(d.bill);
  const same = dues.filter(x => (x.bill.nameBeforeLabel ?? x.bill.name) === (d.bill.nameBeforeLabel ?? d.bill.name) && x.key !== d.key).sort((a, b) => b.due.localeCompare(a.due)).slice(0, 6);
  const state = monthState(d, paidAt);
  const pick = (acct: string) => {
    setMeta(`from:${src}`, { acct: acct || NO_ACCT });
    const bank = banks.find(b => b.name === acct);
    updatePick(`src:${src}`, { mark: null, acct: bank ? bank.name : undefined });
  };
  return (
    <Modal label={`${d.bill.name} details`} onClose={onClose} onBack={onBack}>
      <div className="bal-drw-head">
        <FinanceType>{kindLabel(d)}</FinanceType>
        <FinanceName name={d.bill.name.trim()} onRename={name => setBillDisplayName(d.bill, name)} />
      </div>
      <div className="finance-summary-grid">
        <div className="finance-summary-facts">
      <div className="finance-overview">
        <b className="finance-amount">{money(d.bill.amount) || '?'}</b>
        <span>Due <strong>{fromDayKey(d.due).toLocaleDateString([], { month: 'short', day: 'numeric' })}</strong></span>
      </div>
      <p className={`finance-status${state === 'late' ? ' mb-late' : ''}`}>{STATE_TEXT[state](d, paidAt)}</p>
      <ChangeThisOne due={d} onGone={onClose} />
        </div>
        <div className="finance-summary-priority">
        <section className="bal-drw-sec">
          <h4>Priority</h4>
          <BillFlagsFields due={d} dueKeys={same.map(x => x.key)} fields="level" />
        </section>
        </div>
      </div>
      <BillFlagsFields due={d} fields="date" />
      <div className="finance-plan">
        <section className="bal-drw-sec">
          <h4>Paid from</h4>
          <PayFromSelect value={fromOf(d)} onPick={pick} banks={banks} cards={cards} label={`Pay ${d.bill.name} from`} />
        </section>

      </div>
      {PAID_STATES.includes(state) ? null : (
        <button type="button" className="sk-btn is-small is-prominent finance-item-pay" onClick={() => { onPaid(d); onClose(); }}>Mark paid</button>
      )}
          <NotesField src={src} hubSub={d.bill.kind === 'sub' ? loadLifeSubs().find(x => !x.removed && x.name.trim().toLowerCase() === (d.bill.origName ?? d.bill.name).trim().toLowerCase()) : undefined} />
      <PaidHistory list={dues} paidAt={paidAt} model={model} current={d} />
    </Modal>
  );
}

function AccountPanel({ name, book, model, onSave, onBack, onClose }: { name: string; book: Book; model: MoneyModel; onSave: Save; onBack?: () => void; onClose: () => void }) {
  const panels = useMoneyPanels();
  const [wi, setWi] = useState<number | 'month'>(0);
  const ac = book.acct(name);
  const title = useFinanceLabel(`account:${metaName(ac?.name ?? name)}`, ac?.name ?? name);
  if (!ac)
    return (
      <Modal label="Account" onClose={onClose} onBack={onBack}>
        <h3>{name}</h3>
        <p className="mny-empty">This account isn’t in the sheet’s Balancing list or Debit Accounts.</p>
      </Modal>
    );
  const r = wi === 'month' ? book.monthReg(ac.name) : book.regs[wi][ac.name];
  const outs = r.lines.filter(l => l.kind === 'pay');
  const ins = r.lines.filter(l => l.kind === 'in');
  const out = outs.reduce((s, l) => s + (l.amount || 0), 0);
  const inn = ins.filter(l => !l.landed).reduce((s, l) => s + (l.amount || 0), 0);
  const first = wi === 0 || wi === 'month';
  const hasSav = !!ac.sav;
  const pend = amountOf(ac.pend?.text || '') || 0;
  const canMove = !!(ac.chk && ac.pend && !ac.chk.formula && !ac.pend.formula && pend > 0);
  const label = wi === 'month' ? 'this month' : wi === 0 ? 'this week' : book.weeks[wi].label;
  const lineRow = (l: RegLine) => (
    <li key={l.key}>
      <button type="button" className={`bal-rl is-${l.kind}${l.kind === 'in' && !l.landed ? ' is-coming' : ''}${l.landed ? ' is-landed' : ''}${l.overdue ? ` is-overdue${l.nonCritical ? ' is-noncritical' : ''}` : ''}${l.priority ? ' is-priority' : ''}`} style={{ '--ev': tint(l.color) } as React.CSSProperties} onClick={() => panels.openLine(l.key)}>
        <span className="bal-day">{dayNum(l.when)}</span>
        <span className="bal-name">
          {l.incomingId ? <FinanceLabel id={`incoming:${l.incomingId}`} name={l.name} /> : l.name}
          <small>
            {l.tag}
            {l.method ? ` · ${METHOD_LABEL[l.method]}` : ''}
          </small>
        </span>
        <span className={`bal-amt${l.kind === 'in' ? ' is-in' : ''}`}>{l.amount === undefined ? '?' : `${l.kind === 'in' ? '+' : '−'}${money(l.amount)}`}</span>
        <span className={`bal-after${l.after < 0 ? ' is-neg' : ''}`}>{l.landed ? 'in Now ✓' : signed(l.after)}</span>
      </button>
    </li>
  );
  return (
    <Modal label={`${title.name} details`} onClose={onClose} onBack={onBack}>
      <div className="bal-drw-head">
        <FinanceType>Account</FinanceType>
        <FinanceName {...title} />
        <p>
          {ac.note ? `${ac.note} · ` : ''}
          {ac.bal ? 'On the balancing sheet' : 'In Debit Accounts'}
          {ac.linked ? ' · same numbers as Accounts & cards → Checking' : ''}
        </p>
        <p className="bal-drw-chips">
          <span className={r.end < 0 ? 'is-short' : 'is-ok'}>{r.end < 0 ? 'Short' : 'On track'}</span>
          {pend ? <span className="is-pend">{money(pend)} pending</span> : null}
          <span>
            {outs.length} out · {ins.length} in
          </span>
        </p>
      </div>

      <div className="bal-drw-weeks" role="group" aria-label="Period">
        {book.weeks.map(w => (
          <button key={w.key} type="button" className={wi === w.i ? 'is-on' : ''} aria-pressed={wi === w.i} onClick={() => setWi(w.i)}>
            {w.i === 0 ? 'This week' : w.label}
          </button>
        ))}
        <button type="button" className={wi === 'month' ? 'is-on' : ''} aria-pressed={wi === 'month'} onClick={() => setWi('month')}>
          Month
        </button>
      </div>

      <div className="bal-drw-tiles">
        {hasSav ? (
          <>
            <div className="is-now">
              <span>{first ? 'Checking' : 'Checking start'}</span>
              {first && ac.chk ? <EditCell cell={ac.chk} onSave={onSave} className="bal-drw-num" /> : <b>{signed(r.startChk)}</b>}
            </div>
            <div className="is-now">
              <span>{first ? 'Savings' : 'Savings start'}</span>
              {first && ac.sav ? <EditCell cell={ac.sav} onSave={onSave} className="bal-drw-num" placeholder="$0" /> : <b>{signed(r.startSav)}</b>}
            </div>
          </>
        ) : (
          <div className="is-now">
            <span>{first ? 'Now' : 'Start'}</span>
            {first && ac.chk ? <EditCell cell={ac.chk} onSave={onSave} className="bal-drw-num" /> : <b>{signed(r.start)}</b>}
          </div>
        )}
        <div className="is-pend">
          <span>Pending</span>
          {first && ac.pend ? <EditCell cell={ac.pend} onSave={onSave} className="bal-drw-num" placeholder="—" /> : <b>{pend ? money(pend) : '—'}</b>}
          <small>not counted</small>
        </div>
        <div className="is-out">
          <span>Out</span>
          <b>{out ? `−${money(out)}` : '—'}</b>
        </div>
        <div className="is-in">
          <span>In</span>
          <b>{inn ? `+${money(inn)}` : '—'}</b>
        </div>
        <div className={`is-end${r.end < 0 ? ' is-neg' : ''}`}>
          <span>{wi === 'month' ? 'End of month' : 'End of week'}</span>
          <b>{signed(r.end)}</b>
          {hasSav ? (
            <small>
              chk {signed(r.endChk)} · sav {signed(r.endSav)}
            </small>
          ) : null}
        </div>
      </div>

      <section className="bal-drw-sec">
        <h4>
          Going out · {label} <em>{out ? `−${money(out)}` : ''}</em>
        </h4>
        {outs.length ? <ol className="bal-drw-lines">{outs.map(lineRow)}</ol> : <p className="mny-empty">Nothing planned to come out of {ac.name} {label}.</p>}
      </section>
      <section className="bal-drw-sec">
        <h4>
          Coming in · {label} <em>{inn ? `+${money(inn)}` : ''}</em>
        </h4>
        {ins.length ? <ol className="bal-drw-lines">{ins.map(lineRow)}</ol> : <p className="mny-empty">Nothing planned to go into {ac.name} {label}.</p>}
      </section>

      {canMove ? (
        <section className="bal-drw-sec">
          <h4>Pending landed?</h4>
          <div className="bal-drw-move">
            <p>
              Move the {money(pend)} pending into Now: {signed(amountOf(ac.chk!.text) || 0)} → <b>{signed((amountOf(ac.chk!.text) || 0) + pend)}</b>
            </p>
            <button
              type="button"
              className="bal-btn is-primary"
              onClick={() => {
                const next = (amountOf(ac.chk!.text) || 0) + pend;
                if (!window.confirm(`Move ${money(pend)} from Pending into Now for ${ac.name}?\n\nNow becomes ${money(next)} and Pending is cleared, in your sheet.`)) return;
                void onSave([
                  { tab: ac.chk!.tab, r: ac.chk!.r, c: ac.chk!.c, expect: ac.chk!.text, value: cellMoney(next) },
                  { tab: ac.pend!.tab, r: ac.pend!.r, c: ac.pend!.c, expect: ac.pend!.text, value: '' },
                ]);
              }}
            >
              Move into Now
            </button>
          </div>
        </section>
      ) : null}

      <section className="bal-drw-sec">
        <h4>Week by week</h4>
        <table className="bal-drw-table">
          <thead>
            <tr>
              <th>Week</th>
              <th>Start</th>
              <th>In</th>
              <th>Out</th>
              <th>End</th>
            </tr>
          </thead>
          <tbody>
            {[...book.weeks.map(w => ({ id: w.i as number | 'month', label: w.i === 0 ? 'This week' : w.label, x: book.regs[w.i][ac.name] })), { id: 'month' as const, label: 'Month', x: book.monthReg(ac.name) }].map(({ id, label: lb, x }) => {
              const o = x.lines.filter(l => l.kind === 'pay').reduce((s, l) => s + (l.amount || 0), 0);
              const n = x.lines.filter(l => l.kind === 'in' && !l.landed).reduce((s, l) => s + (l.amount || 0), 0);
              return (
                <tr key={String(id)} className={`${wi === id ? 'is-on' : ''}${id === 'month' ? ' is-month' : ''}`} onClick={() => setWi(id)}>
                  <td>{lb}</td>
                  <td>{signed(x.start)}</td>
                  <td className="is-in">{n ? `+${money(n)}` : ''}</td>
                  <td className="is-out">{o ? `−${money(o)}` : ''}</td>
                  <td className={x.end < 0 ? 'is-neg' : ''}>
                    <b>{signed(x.end)}</b>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>

      <div className="bal-dlg-actions">
        {model.sheetUrl ? (
          <a className="bal-btn is-quiet-link" href={sheetLink(model, 'Randy')} target="_blank" rel="noopener noreferrer">
            Open in sheet ↗
          </a>
        ) : null}
        <button type="button" className="bal-btn is-primary" onClick={onClose}>
          Done
        </button>
      </div>
    </Modal>
  );
}

// ---------------------------------------------------------------------------
// Ledger by category: Bills · Credit cards · Pay later · Subscriptions — is everything paid?
// ---------------------------------------------------------------------------

const LEDGER_KINDS: Array<[string, string]> = [
  ['bill', 'Bills'],
  ['card', 'Credit card payments'],
  ['paylater', 'Pay later'],
  ['cash', 'Cash advances'],
  ['sub', 'Subscriptions'],
];

function LedgerByCategory({ dues, paidAt, model, onPaid, hidePaid, month, strike = false }: { dues: BillDue[]; paidAt: Record<string, string>; model: MoneyModel; onPaid: (d: BillDue) => void; hidePaid: boolean; month?: Date; strike?: boolean }) {
  const today = month || startOfDay(new Date());
  const all = ledgerMonthRows(dues, model.items, today);
  return (
    <div className="ledger-cats">
      {LEDGER_KINDS.map(([kind, label]) => {
        const list = all.filter(d => (d.bill.kind || 'bill') === kind && !d.skipped).sort((a, b) => a.due.localeCompare(b.due));
        const done = list.filter(d => ['paid', 'crossed', 'charged'].includes(monthState(d, paidAt)));
        const leftAmt = list.filter(d => !done.includes(d)).reduce((s, d) => s + (d.bill.amount || 0), 0);
        const all_done = list.length > 0 && done.length === list.length;
        return (
          <section key={kind} className={`ledger-cat${all_done ? ' is-done' : ''}`} style={{ '--ev': tint(MONEY_KINDS[kind as keyof typeof MONEY_KINDS].color) } as React.CSSProperties}>
            <header>
              <h3>{label}</h3>
              <span className="ledger-cat-count">
                {all_done ? '✓ All paid' : `${done.length} of ${list.length} paid`}
              </span>
              {!all_done && leftAmt ? <span className="ledger-cat-left">{money(leftAmt)} left</span> : null}
            </header>
            <div className="ledger-cat-bar" aria-hidden="true">
              <i style={{ width: `${list.length ? (done.length / list.length) * 100 : 0}%` }} />
            </div>
            {list.length ? (
              <ul>
                {hidePaid && list.every(d => isLedgerPaid(d, paidAt)) ? <li className="mny-empty">Paid items hidden.</li> : null}
                {list.filter(d => !hidePaid || !isLedgerPaid(d, paidAt)).map(d => {
                  const st = monthState(d, paidAt);
                  const isDone = ['paid', 'crossed', 'charged'].includes(st);
                  return (
                    <li key={d.key} className={`ledger-row is-${st}${strike && isDone ? ' is-struck' : ''}${d.bill.nonCritical ? ' is-noncritical' : ''}${d.bill.priority ? ' is-priority' : ''}`}>
                      <span className="ledger-day">{fromDayKey(d.due).getDate()}</span>
                      <span className="ledger-name"><BrandLogo name={d.bill.name} /><ItemName id={d.key}>{d.bill.name}</ItemName><FlagBadges d={d} /></span>
                      <span className="ledger-amt">{money(d.bill.amount) || '?'}</span>
                      {isDone && (st === 'paid' || st === 'crossed') ? (
                        <button type="button" className="ledger-paid is-undo" onClick={() => requestUnpayBill(d.key)} title={`${STATE_TEXT[st](d, paidAt)} — tap to undo${d.days < 0 ? ' (back to Overdue)' : ''}`} aria-label={`Undo paid for ${d.bill.name}`}>
                          <span className="is-check">✓</span><span className="is-word">Undo</span>
                        </button>
                      ) : isDone ? (
                        <span className="ledger-state" title={STATE_TEXT[st](d, paidAt)}>✓</span>
                      ) : st === 'late' ? (
                        <button type="button" className="ledger-paid is-late" onClick={() => onPaid(d)} title="Past its day — mark paid">
                          Paid
                        </button>
                      ) : kind === 'sub' || kind === 'paylater' ? (
                        <span className="ledger-state is-soon">{STATE_TEXT[st](d, paidAt).replace(/^In /, '')}</span>
                      ) : (
                        <button type="button" className="ledger-paid" onClick={() => onPaid(d)}>
                          Paid
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="mny-empty">None this month.</p>
            )}
          </section>
        );
      })}
    </div>
  );
}

/** Overview's month at a glance: one box per kind, every row shown, paid ones struck through in green. */
function MonthBoard({ duesFor, thisMonth, paidAt, model, onPaid }: { duesFor?: (month: Date) => BillDue[]; thisMonth: BillDue[]; paidAt: Record<string, string>; model: MoneyModel; onPaid: (d: BillDue) => void }) {
  const now = new Date();
  const [offset, setOffset] = useState(0);
  const month = new Date(now.getFullYear(), now.getMonth() + offset, 1);
  const list = useMemo(() => (offset === 0 || !duesFor ? thisMonth : duesFor(month)), [offset, duesFor, thisMonth]); // eslint-disable-line react-hooks/exhaustive-deps
  const rows = ledgerMonthRows(list, model.items, month).filter(d => !d.skipped);
  const paidN = rows.filter(d => isLedgerPaid(d, paidAt)).length;
  const left = rows.filter(d => !isLedgerPaid(d, paidAt)).reduce((s, d) => s + (d.bill.amount || 0), 0);
  const label = month.toLocaleDateString([], { month: 'long', year: month.getFullYear() === now.getFullYear() ? undefined : 'numeric' });
  return (
    <div className="mny-monthboard">
      <div className="mny-monthnav">
        <button type="button" className="sk-btn is-small" onClick={() => setOffset(o => o - 1)} aria-label="Previous month">‹</button>
        <b>{label}</b>
        <button type="button" className="sk-btn is-small" onClick={() => setOffset(o => o + 1)} aria-label="Next month" disabled={!duesFor}>›</button>
        {offset !== 0 ? <button type="button" className="sk-btn is-small" onClick={() => setOffset(0)}>This month</button> : null}
        <span className="mny-monthnav-sum">{paidN} of {rows.length} paid{left ? ` · ${money(left)} left` : ''}</span>
      </div>
      {offset < 0 ? <p className="mb-dim mny-monthnav-note">Past months count what was marked Paid on Life Hub; sheet cross-offs only exist for the months the sheet still holds.</p> : null}
      <LedgerByCategory dues={list} paidAt={paidAt} model={model} onPaid={onPaid} hidePaid={false} month={month} strike />
    </div>
  );
}

const NEEDED_OPTIONS = ['Yes', 'Y Low', 'No', 'Ordered'];
/** 'x-due' and 'x-monthly' exist only in the new look (Due, Owed › Monthly payments); classic never saves them. */
type TabId = 'plan' | 'overview' | 'flow' | 'accounts' | 'spend' | 'owed' | 'debts' | 'save' | 'x-due' | 'x-monthly';
const TAB_IDS: TabId[] = ['overview', 'flow', 'accounts', 'spend', 'debts', 'owed', 'save'];
/** Old saved tabs → the merged container they now live in */
const LEGACY_TAB: Record<string, TabId> = { week: 'flow', month: 'flow', due: 'flow', cards: 'accounts', bills: 'spend', subs: 'spend', shop: 'spend' };
const FLOW_IDS = ['week', 'month', 'ledger'] as const;
const LEDGER_IDS = ['date', 'category', 'selector', 'forecast'] as const;
const ACCT_IDS = ['checking', 'cards', 'assets'] as const;
const SPEND_IDS = ['out', 'bills', 'from', 'paylater', 'cash', 'subs', 'shop'] as const;
const TAB_KEY = 'lifehub-money-tab';
// The new look (MoneyNew.tsx): each new tab and chip opens one classic view, so no list is drawn twice.
const PLAN_IDS = ['week', 'month', 'forecast', 'extra', 'from'] as const;
const ACCT_NEW_IDS = ['checking', 'cards', 'savings', 'assets'] as const;
const OWED_IDS = ['monthly', 'paylater', 'payoff', 'cash', 'report'] as const;
const SPEND_NEW_IDS = ['subs', 'shop'] as const;
type Mapped = { tab: TabId; flow?: (typeof FLOW_IDS)[number]; ledger?: (typeof LEDGER_IDS)[number]; acct?: (typeof ACCT_IDS)[number]; spend?: (typeof SPEND_IDS)[number] };
const PLAN_MAP: Record<(typeof PLAN_IDS)[number], Mapped> = {
  week: { tab: 'flow', flow: 'week' },
  month: { tab: 'flow', flow: 'month' },
  forecast: { tab: 'flow', flow: 'ledger', ledger: 'forecast' },
  extra: { tab: 'plan' },
  from: { tab: 'spend', spend: 'from' },
};
const OWED_MAP: Record<(typeof OWED_IDS)[number], Mapped> = {
  monthly: { tab: 'x-monthly' },
  paylater: { tab: 'spend', spend: 'paylater' },
  payoff: { tab: 'owed' },
  cash: { tab: 'spend', spend: 'cash' },
  report: { tab: 'debts' },
};

export function MoneyPage({
  model,
  dues: duesIn,
  monthDues: monthDuesIn,
  duesForMonth,
  paidAt,
  lifeSubs,
  onPaid,
  onSave,
  sheetQueue,
  onRefresh,
  syncing,
  financeTasks,
}: {
  model: MoneyModel | null;
  dues: BillDue[];
  /** Every payment this month, paid ones included */
  monthDues: BillDue[];
  /** Every payment in any month (Overview's month view) */
  duesForMonth?: (month: Date) => BillDue[];
  /** Payment key → when it was marked paid */
  paidAt: Record<string, string>;
  lifeSubs: LifeSub[];
  onPaid: (d: BillDue) => void;
  /** Saves to the sheet; a change the page can draw shows at once (lib/sheetQueue.ts) */
  onSave: Save;
  /** Saves waiting on the sheet: rows to show as provisional, and which rows wait on a change that moves rows */
  sheetQueue: SheetQueue;
  onRefresh: () => void;
  syncing: boolean;
  /** The Radall Finances task card (same Done / priority / chips as on Home) */
  financeTasks?: ReactNode;
}) {
  const debtFile = useDebtFile();
  const { meta: scoreMeta } = useMoneyMeta();
  const billEditsNow = useBillEdits();
  // Inside a Today pane the tab line is the header (same as the other tabs); undefined on the Money page itself.
  const paneSlot = useContext(PaneHeadContext);
  // Pay-by dates read from Gmail notices (e.g. Verizon's suspension date) fill in where the sheet / Life Hub has none.
  const dues = useMemo(() => withPayBy(duesIn, debtFile.file?.payby, billEditsNow), [duesIn, debtFile.file?.payby, billEditsNow]);
  // Randy's Nov 8 list: pay-from + notes for subs and pay laters that have none yet (lib/moneyMethods.ts)
  useEffect(() => { if (dues.length) applyMoneyMethods(dues); }, [dues]);
  const monthDues = useMemo(() => withPayBy(monthDuesIn, debtFile.file?.payby, billEditsNow), [monthDuesIn, debtFile.file?.payby, billEditsNow]);
  // Unpaid from before this month (the month lists only show this month's rows)
  const carryDues = useMemo(() => {
    const now = new Date();
    const first = dayKey(new Date(now.getFullYear(), now.getMonth(), 1));
    return dues.filter(d => d.due < first && d.days < 0 && !d.skipped);
  }, [dues]);
  const [note, setNote] = useState<{ text: string; tone: 'ok' | 'bad' } | null>(null);
  const [provider, setProvider] = useState('All');
  const [legacyTab] = useState(() => readSaved<string>(TAB_KEY, 'overview'));
  const [classicTab, setTabState] = useState<TabId>(() => (TAB_IDS.includes(legacyTab as TabId) ? (legacyTab as TabId) : LEGACY_TAB[legacyTab] || 'overview'));
  const [flowViewC, setFlowView] = useSavedChoice('lifehub-money-flow', FLOW_IDS, 'week', legacyTab === 'month' || legacyTab === 'due' ? 'month' : undefined);
  const [hidePaid, setHidePaid] = useState(() => readSaved<boolean>('lifehub-money-ledger-hide-paid', false));
  const [ledgerViewC, setLedgerView] = useSavedChoice('lifehub-money-ledger', LEDGER_IDS, 'date');
  const [acctViewC, setAcctView] = useSavedChoice('lifehub-money-accounts', ACCT_IDS, 'checking', legacyTab === 'cards' ? 'cards' : undefined);
  const [spendViewC, setSpendView] = useSavedChoice('lifehub-money-spend', SPEND_IDS, 'out', legacyTab === 'subs' ? 'subs' : legacyTab === 'shop' ? 'shop' : undefined);
  const [overviewView, setOverviewView] = useState<'overview' | 'summary'>('overview');
  // Classic or New look (Randy, Dec 26): New maps its tab + chip onto the classic view it shows.
  const [design, setDesign] = useMoneyDesign();
  const isNew = design === 'new';
  const [newTab, setNewTab] = useSavedChoice<NewTabId>('lifehub-money-new-tab', NEW_TAB_IDS, 'due');
  const [planView, setPlanView] = useSavedChoice('lifehub-money-new-plan', PLAN_IDS, 'week');
  const [acctNew, setAcctNew] = useSavedChoice('lifehub-money-new-accounts', ACCT_NEW_IDS, 'checking');
  const [owedView, setOwedView] = useSavedChoice('lifehub-money-new-owed', OWED_IDS, 'monthly');
  const [spendNew, setSpendNew] = useSavedChoice('lifehub-money-new-spend', SPEND_NEW_IDS, 'subs');
  // "Money at a glance" pops up each time the Money page itself opens in the new look (not inside a Today pane).
  const [glance, setGlance] = useState(() => paneSlot === undefined);
  const mapped: Mapped | null = !isNew
    ? null
    : newTab === 'due'
      ? { tab: 'x-due' }
      : newTab === 'plan'
        ? PLAN_MAP[planView]
        : newTab === 'accounts'
          ? acctNew === 'savings' ? { tab: 'save' } : { tab: 'accounts', acct: acctNew }
          : newTab === 'owed'
            ? OWED_MAP[owedView]
            : { tab: 'spend', spend: spendNew };
  const tab: TabId = mapped ? mapped.tab : classicTab;
  const flowView = mapped?.flow ?? flowViewC;
  const ledgerView = mapped?.ledger ?? ledgerViewC;
  const acctView = mapped?.acct ?? acctViewC;
  const spendView = mapped?.spend ?? spendViewC;
  // Forecaster: every payment across its chosen range (this month's lists + each later month projected).
  const fcStore = useForecast();
  const fcDues = useMemo(() => {
    if (ledgerView !== 'forecast') return [];
    const cfg = forecastCfg(fcStore);
    const out = [...dues, ...monthDues];
    const now = new Date();
    const end = fromDayKey(cfg.to);
    const start = fromDayKey(cfg.from);
    for (let m = new Date(start.getFullYear(), start.getMonth(), 1); m <= end && out.length < 5000; m = new Date(m.getFullYear(), m.getMonth() + 1, 1)) {
      if (m.getFullYear() === now.getFullYear() && m.getMonth() === now.getMonth()) continue;
      if (duesForMonth) out.push(...withPayBy(duesForMonth(m), debtFile.file?.payby, billEditsNow));
    }
    return out;
  }, [ledgerView, fcStore, dues, monthDues, duesForMonth, debtFile.file?.payby, billEditsNow]);
  // switching a tab or sub-tab eases the new view in instead of snapping (skipped when motion is reduced)
  const panelRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = panelRef.current;
    if (!el || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    el.animate([{ opacity: 0.35, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], { duration: 180, easing: 'cubic-bezier(.2,.7,.3,1)' });
  }, [tab, flowView, ledgerView, acctView, spendView, overviewView, newTab, isNew]);
  const incomeList = useIncoming();
  const incoming = useMemo(() => incomingDues(incomeList, new Date(), 0, 45), [incomeList]);
  // The balancing sheet also needs this week's past days (deposits already added to an account).
  const incomingBal = useMemo(() => incomingDues(incomeList, new Date(), 14, 45), [incomeList]);
  const setTab = (t: TabId) => {
    // In the new look a classic tab name (a link from a pop-out or the cash advance list) opens its new home.
    if (isNew) {
      const to: Partial<Record<TabId, () => void>> = {
        overview: () => setNewTab('due'),
        flow: () => setNewTab('plan'),
        plan: () => (setNewTab('plan'), setPlanView('extra')),
        accounts: () => setNewTab('accounts'),
        save: () => (setNewTab('accounts'), setAcctNew('savings')),
        debts: () => (setNewTab('owed'), setOwedView('report')),
        owed: () => (setNewTab('owed'), setOwedView('payoff')),
        spend: () => setNewTab('spending'),
      };
      to[t]?.();
      return;
    }
    setTabState(t);
    writeSaved(TAB_KEY, t);
  };
  useEffect(() => {
    if (!note) return;
    const t = window.setTimeout(() => setNote(null), 6000);
    return () => window.clearTimeout(t);
  }, [note]);
  const { get: metaGet } = useMoneyMeta();
  const go = (t: TabId, sub?: () => void) => {
    setTab(t);
    sub?.();
  };

  const save: Save = async (edits, opts) => {
    // An account balance typed in one place (Checking or the balancing sheet) is written to its twin too.
    const twins: CellEdit[] = [];
    for (const e of edits) {
      if (!('value' in e) || !model) continue;
      const twin = balanceTwin(model, e);
      if (twin && twin.text !== e.value && !edits.some(x => 'value' in x && x.r === twin.r && x.c === twin.c && x.tab === twin.tab)) {
        twins.push({ tab: twin.tab, r: twin.r, c: twin.c, expect: twin.text, value: e.value });
      }
    }
    const res = await onSave([...edits, ...twins], opts);
    // A change the page can draw shows at once; the sheet answers behind it and reports a refusal above.
    if (res.optimistic) return res;
    setNote({ text: 'Saving to the sheet…', tone: 'ok' });
    const mainBad = res.results.slice(0, edits.length).find(r => !r.ok);
    const twinBad = res.results.slice(edits.length).some(r => !r.ok);
    if (res.ok && !mainBad && twinBad) {
      setNote({ text: 'Saved ✓ — but the matching balance in the other table changed in the sheet, so it wasn’t updated. Check Accounts & cards → Checking.', tone: 'bad' });
      return res;
    }
    const bad = mainBad;
    if (!res.ok || bad) setNote({ text: ERRORS[bad?.error || res.error || ''] || `Couldn’t save: ${bad?.error || res.error || 'unknown error'}`, tone: 'bad' });
    else setNote({ text: 'Saved to the sheet ✓', tone: 'ok' });
    return res;
  };
  // Every bill, deposit and account as its own item, with one panel system for the whole page.
  const book = useBalanceBook(model, dues, monthDues, incomingBal, paidAt);
  // Incoming money on the balancing sheet is added to its account in the sheet on its day.
  useIncomingLanding(model, book, save);
  const owedDone = useOwedDone();
  const [panel, setPanel] = useState<PanelState | null>(null);
  useEffect(() => {
    const on = (e: Event) => setPanel(cur => ({ type: 'paylater', id: String((e as CustomEvent).detail || ''), back: cur || undefined }));
    window.addEventListener(OPEN_PAYLATER_EVENT, on);
    return () => window.removeEventListener(OPEN_PAYLATER_EVENT, on);
  }, []);
  const detailDues = useMemo(() =>
    ledgerMonthRows([...dues, ...monthDues], model?.items || [], new Date()), [dues, monthDues, model]);
  const panelApi = useMemo(
    () => ({
      openLine: (key: string) => setPanel(cur => ({ type: 'line' as const, id: key, back: cur || undefined })),
      openAccount: (name: string) => setPanel(cur => ({ type: 'acct' as const, id: name, back: cur || undefined })),
      openCard: (name: string) => setPanel(cur => ({ type: 'card' as const, id: name, back: cur || undefined })),
      openItem: (key: string) => setPanel(cur => ({ type: 'item' as const, id: key, back: cur || undefined })),
      openLoan: (name: string) => setPanel(cur => ({ type: 'loan' as const, id: name, back: cur || undefined })),
      openAsset: (id: string) => setPanel(cur => ({ type: 'asset' as const, id, back: cur || undefined })),
      openSub: (name: string) => setPanel(cur => ({ type: 'sub' as const, id: name, back: cur || undefined })),
      // One entity per card / subscription / loan: whichever row you click, the same panel opens.
      openDue: (key: string) => {
        const d = detailDues.find(x => x.key === key);
        const e = d && model ? entityOfDue(d, model, monthDues, metaGet) : undefined;
        setPanel(cur => ({ type: e ? e.type : book.line(key) ? ('line' as const) : ('item' as const), id: e ? e.id : key, back: cur || undefined }));
      },
      has: (key: string) => !!book.line(key),
    }),
    [book, detailDues, monthDues, model, metaGet],
  );
  // Fetching Refresh log: an account name opens its card or pay-later panel; the payments a row names open
  // that payment, so a moved date can be checked where it lives.
  const refreshLinks = useMemo<RefreshLinks>(() => {
    const cards = model ? cardRows(model, monthDues, metaGet) : [];
    const providers = new Map<string, string>();
    for (const p of PL_PROVIDERS) providers.set(metaName(p), p);
    for (const i of model?.items || []) if (i.kind === 'paylater' && i.provider?.trim()) providers.set(metaName(i.provider), i.provider.trim());
    const providerOf = (name: string) => {
      const n = metaName(name);
      for (const [k, p] of providers) if (k.length >= 3 && n.includes(k)) return p;
      return undefined;
    };
    // "Capital One" in a log line is "Cap 1 …" on the cards sheet.
    const issuer = (s: string) => metaName(s.replace(/capital\s*one/gi, 'cap 1'));
    const cardOf = (name: string) => {
      const n = issuer(name);
      const digits = /\b(\d{4})\b/.exec(name)?.[1];
      return (digits && cards.find(c => c.name.includes(digits))) || cards.find(c => metaName(c.name).length >= 3 && n.includes(metaName(c.name)));
    };
    // A row about several cards ("Capital One (4 cards)") opens each of them from its menu.
    const cardsOf = (name: string) => {
      const n = issuer(name.replace(/\(.*$/, ''));
      if (n.length < 3) return [];
      return cards.filter(c => metaName(c.name).startsWith(n) || issuer(c.name).startsWith(n));
    };
    const today = dayKey(new Date());
    // Every pay-later payment still on the schedule; the log picks the one a line names.
    const payTargets = detailDues
      .filter(d => d.bill.kind === 'paylater' && !d.skipped)
      .map(d => ({
        label: (d.bill.nameBeforeLabel ?? d.bill.name).trim(),
        amount: d.bill.amount,
        due: d.due,
        provider: providers.get(metaName((d.bill.notes || '').split(' · ')[1] || '')),
        open: () => panelApi.openItem(d.key),
      }));
    return {
      account: name => {
        const c = cardOf(name);
        if (c) return () => panelApi.openCard(c.name);
        const many = cardsOf(name);
        if (many.length) return () => panelApi.openCard(many[0].name);
        const p = providerOf(name);
        if (p) return () => openPayLater(p);
        return undefined;
      },
      cards: name => (cardOf(name) ? [] : cardsOf(name).map(c => ({ label: c.name, open: () => panelApi.openCard(c.name) }))),
      provider: providerOf,
      payments: () => payTargets,
      today,
    };
  }, [model, monthDues, metaGet, detailDues, panelApi]);

  const sheetDues = dues.filter(d => d.bill.kind !== 'plan' && !d.skipped);
  const today = startOfDay(new Date());
  const monthRe = new RegExp(`^(${today.toLocaleDateString('en-US', { month: 'long' })}|${today.toLocaleDateString('en-US', { month: 'short' })})[- ]?(${today.getFullYear()})?$`, 'i');
  const isNow = (row: Cell[]) => (row.slice(0, 2).some(c => monthRe.test(c.text)) ? 'is-now' : '');
  const monthEnd = new Date(today.getFullYear(), today.getMonth() + 1, 0);
  // Skipped payments (Change → Skip) aren't money going out.
  const sum = (list: BillDue[]) => list.reduce((s, d) => s + (d.skipped ? 0 : d.bill.amount || 0), 0);
  // This week = Monday–Sunday (it turns over each Monday), not a rolling 7 days.
  const sunday = addDays(mondayOf(today), 6);
  const next7 = dues.filter(d => d.days >= 0 && fromDayKey(d.due) <= sunday && !d.skipped);
  const overdue = dues.filter(isOverdue);
  const restOfMonth = dues.filter(d => d.days >= 0 && fromDayKey(d.due) <= monthEnd);

  // Pay-later payments seen in Gmail: mark the matching row paid once (and remember we did, so un-marking sticks).
  const plSeen = debtFile.file?.paylater || [];
  const plMatch = (e: (typeof plSeen)[number]) =>
    monthDues.find(d => (d.bill.kind || 'bill') === 'paylater' && !d.skipped && normName(`${d.bill.nameBeforeLabel ?? d.bill.name} ${d.bill.notes || ''}`).includes(normName(e.merchant)) && normName(`${d.bill.nameBeforeLabel ?? d.bill.name} ${d.bill.notes || ''}`).includes(normName(e.provider)) && Math.abs(daysBetween(fromDayKey(d.due), fromDayKey(e.date))) <= 7);
  useEffect(() => {
    const applied = readSaved<string[]>('lifehub-pl-applied', []);
    const fresh: string[] = [];
    for (const e of plSeen) {
      if (e.state !== 'paid' || applied.includes(e.id)) continue;
      const due = plMatch(e);
      if (!due) continue;
      fresh.push(e.id);
      if (!paidAt[due.key]) onPaid(due);
    }
    if (fresh.length) writeSaved('lifehub-pl-applied', [...applied, ...fresh]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plSeen, monthDues]);
  // Remember when each sheet card's figures last changed (shown in its pop-out).
  const sheetCards = model ? cardRows(model, [], metaGet).filter(c => !c.hub) : [];
  const cardSigs = sheetCards.map(c => `${c.name}=${cardSig(c)}`).join(';');
  useEffect(() => {
    if (!model) return;
    for (const p of freshPatches(sheetCards, metaGet, model.refreshedAt)) setMeta(p.key, { sig: p.sig, seenAt: p.seenAt, first: p.first });
    // Same for an asset loan's sheet balance: payments marked paid after it changed come off it (Balances › Assets).
    for (const a of ASSETS) {
      const l = a.loan ? loanRows(model, monthDues, metaGet).find(x => !x.hub && metaName(x.name) === metaName(a.loan!)) : undefined;
      if (!l || l.bal === undefined) continue;
      const key = loanSeenKey(l.name);
      const was = metaGet(key);
      if (was?.sig === String(l.bal) || (was?.seenAt && Date.parse(was.seenAt) > Date.parse(model.refreshedAt))) continue;
      setMeta(key, { sig: String(l.bal), seenAt: model.refreshedAt, first: was ? undefined : true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cardSigs, model?.refreshedAt]);
  const taskBuys = useTaskPurchases();
  const [shopDialog, setShopDialog] = useState<ShopDialogState | null>(null);
  const [wantGroupOpen, setWantGroupOpen] = useState<string | null>(null);
  const pendingRows = sheetQueue.pendingRows;
  const sheetQueueValue = useMemo(() => ({ pendingRows, isLocked: sheetQueue.isLocked }), [sheetQueue, pendingRows]);
  // A change the sheet refused is already taken back off the page; say so.
  useEffect(() => {
    const on = (e: Event) => {
      const d = (e as CustomEvent<SheetSaveFailure>).detail || {};
      setNote({
        text: `The sheet didn’t take ${d.what || 'your changes'}${d.item ? ` (${d.item})` : ''}, so it was undone here. ${ERRORS[d.error || ''] || ''}`.trim(),
        tone: 'bad',
      });
    };
    window.addEventListener(SHEET_SAVE_FAILED, on);
    return () => window.removeEventListener(SHEET_SAVE_FAILED, on);
  }, []);
  const wishes = useWishItems();
  const foldRoot = useRef<HTMLDivElement>(null);
  useMoneyFolds(foldRoot, Boolean(model), isNew ? newTab : null);
  if (!model) {
    return (
      <div className="settings-view money-view">
        <section className="sk-group tone-cash skm-sec">
          <header className="sk-ghead skm-head">
            <div className="skm-titles">
              <h2 className="sk-hl">Money</h2>
              <p className="sk-sec">{hasSyncKey() ? 'Waiting for the Radall sheet. It arrives with Google’s next sync (every 10 minutes) — or press Refresh at the top.' : 'The Radall sheet comes through your backup, and this device isn’t linked to it yet.'}</p>
            </div>
          </header>
          <LinkDevicePrompt />
        </section>
      </div>
    );
  }

  const link = (t: string) => sheetLink(model, t);
  const dueWeek = sum(next7);
  const cardsOwed = amountOf(model.cards?.total?.[1]?.text || '');
  const cardsAvail = amountOf(model.cards?.total?.[2]?.text || '');
  // % used only over cards with a known limit (Atlas has none yet), so a limitless balance doesn't read as maxed out.
  const util = cardUtilization(model);
  const cardsUsed = util.used ?? (cardsOwed !== undefined && cardsAvail !== undefined && cardsOwed + cardsAvail > 0 ? Math.round((cardsOwed / (cardsOwed + cardsAvail)) * 100) : undefined);
  const pay = model.paylaterSums;
  const plOwed = payLaterOwed(model, paidAt);
  const collectionsSum = (model.collections?.rows || []).reduce((s, r) => s + (amountOf(r[1]?.text || '') || 0), 0);
  // Scores: the debt file's report dates plus the sheet's Credit Matrix row ("Last Updated"), newest wins.
  const sheetScoreDate = parseSheetDate(model.scores.find(x => /last updated/i.test(x.label))?.value || '', today);
  const sheetScores = (['Experian', 'Equifax', 'TransUnion'] as const).flatMap(b => {
    const x = model.scores.find(y => y.label.toLowerCase().startsWith(b.slice(0, 3).toLowerCase()));
    const n = x ? Math.round(Number(x.value)) : NaN;
    return x && sheetScoreDate && n > 0 ? [{ bureau: b, date: sheetScoreDate, score: n }] : [];
  });
  // Plus the scores Randy logs himself each month (lib/creditScores.ts); on the same day his number wins.
  const myScores = loggedScores(scoreMeta);
  const scorePoints = mergeScores([...(debtFile.file?.scores || []), ...sheetScores], myScores);
  const latestScores = (['Experian', 'Equifax', 'TransUnion'] as const).map(b => ({ b, s: scorePoints.filter(x => x.bureau === b).sort((x, y) => y.date.localeCompare(x.date))[0] }));

  const neededNow = model.recurring ? model.recurring.rows.filter(r => /^(yes|y\s*low)$/i.test(r[0].text)) : [];
  const struckOf = (t: Table | null, bought: boolean) => (t ? { ...t, rows: t.rows.filter(r => r.some(c => c.struck) === bought) } : null);
  const openNeeded = struckOf(model.restockNeeded, false);
  const openWants = struckOf(model.wants, false);
  const boughtRows = [...(struckOf(model.restockNeeded, true)?.rows || []), ...(struckOf(model.wants, true)?.rows || [])];
  const bought = model.wants && boughtRows.length ? { ...model.wants, key: 'bought', groups: undefined, rows: boughtRows } : null;
  const providers = ['All', ...new Set((model.ledger?.rows || []).map(r => r[4]?.text).filter((p): p is string => Boolean(p) && !isJunkProvider(p as string)))];
  const ledgerAhead = model.ledger
    ? {
        ...model.ledger,
        rows: model.ledger.rows.filter(r => {
          const when = r[0]?.text ? parseSheetDate(r[0].text, today) : undefined;
          return (!when || fromDayKey(when) >= today) && (provider === 'All' || r[4]?.text === provider);
        }),
      }
    : null;
  const monthCounted = monthDues.filter(d => !d.skipped);
  const monthCountBase = monthCounted.length;
  const crossedThisMonth = model.items.filter(i => i.skipped && i.date && fromDayKey(i.date).getMonth() === today.getMonth() && fromDayKey(i.date).getFullYear() === today.getFullYear()).length;
  const monthPaid = monthCounted.filter(d => paidAt[d.key]).length + crossedThisMonth;
  const monthCount = monthCountBase + crossedThisMonth;
  // Bills still to pay this month (not paid on Life Hub, not crossed off in the sheet).
  const billsLeft = monthDues.filter(d => (d.bill.kind || 'bill') === 'bill' && !d.skipped && !paidAt[d.key]).length;
  const endRulesNow = loadBillDays();
  const subsMonthlySeen = new Set<string>();
  const subKeyNow = (n: string) => metaName(n.replace(/\s*sub(scription)?$/i, ''));
  const subsMonthly =
    (model.subs?.rows || [])
      .filter(r => r[1]?.text && !isEnded(dayKey(today), endRulesNow[billRuleKey({ name: r[1].text.trim(), kind: 'sub' })]))
      .reduce((s, r) => {
        const raw = r[1].text.trim();
        subsMonthlySeen.add(subKeyNow(raw));
        const due = monthDues.find(d => d.bill.kind === 'sub' && !d.key.startsWith('money:lhsub:') && [d.bill.origName, d.bill.nameBeforeLabel ?? d.bill.name].some(n => n?.trim().toLowerCase() === raw.toLowerCase()));
        return s + (due?.bill.amount ?? amountOf(r[2]?.text || '') ?? 0);
      }, 0) +
    [...lifeSubs]
      .filter(x => (!x.kind || x.kind === 'sub') && x.status === 'active' && x.cycle === 'monthly')
      .sort((a, b) => b.name.length - a.name.length)
      .filter(x => {
        const k = subKeyNow(x.name);
        if (!k || subsMonthlySeen.has(k)) return false;
        subsMonthlySeen.add(k);
        return true;
      })
      .reduce((s, x) => {
        const due = monthDues.find(d => d.key.startsWith(`money:lhsub:${x.id}:`));
        return s + (due?.bill.amount ?? x.amount ?? 0);
      }, 0);

  const monthName = today.toLocaleDateString([], { month: 'long' });
  // Live "left this week" per breakdown — same weeks as the month list (1–7, 8–14, …): unpaid, not crossed off, not skipped.
  const blockFrom = Math.floor((today.getDate() - 1) / 7) * 7 + 1;
  const weekStart = new Date(today.getFullYear(), today.getMonth(), blockFrom);
  const weekEnd = new Date(today.getFullYear(), today.getMonth(), Math.min(blockFrom + 6, monthEnd.getDate()));
  const weekLeft = (kinds: string[]) =>
    monthDues
      .filter(d => kinds.includes(d.bill.kind || 'bill') && !d.skipped && !paidAt[d.key] && fromDayKey(d.due) >= weekStart && fromDayKey(d.due) <= weekEnd)
      .reduce((s, d) => s + (d.bill.amount || 0), 0);
  const OUT_KINDS = ['bill', 'card', 'paylater', 'cash', 'sub'];
  const cell: CellView = (c, ph) => <EditCell cell={c} onSave={save} placeholder={ph} />;
  const marks = debtFile.marks;
  const loans = loanRows(model, monthDues, metaGet);
  const cardList = cardRows(model, monthDues, metaGet);
  const activeLoans = loans.filter(l => !l.closed);
  const closedLoans = loans.filter(l => l.closed);
  const creditItems = (debtFile.file?.items || []).filter(i => i.group === 'credit');
  const dashCredit: DashCredit = {
    scores: latestScores.map(x => ({ bureau: x.b, score: x.s?.score, date: x.s?.date })),
    active: { n: activeLoans.length + cardList.length, sum: [...activeLoans.map(l => l.bal), ...cardList.map(c => c.bal)].reduce<number>((t, v) => t + (v || 0), 0) },
    collections: { n: creditItems.filter(i => !i.unverified && !isSettled(marks[i.id]) && (i.amount || 0) > 0).length, sum: owedOf(creditItems, marks) },
    closed: { n: closedLoans.length, sum: closedLoans.reduce((t, l) => t + (l.bal || 0), 0) },
  };
  const overdueOpen = overdue.filter(d => !paidAt[d.key]);
  const parts = outstandingParts(model, debtFile.file, marks, monthDues, paidAt, owedDone);
  const tix = ticketTotals(debtFile.file, marks);
  const dashOwed = [
    { label: 'Pay later', sum: parts.sum(parts.payLater), go: 'owed' },
    { label: 'Cash advance', sum: parts.sum(parts.cashAdv) + parts.sum(parts.advances), go: 'owed' },
    { label: 'MD tickets', sum: tix.mdFlag, note: 'to renew the registration', go: 'owed' },
    { label: 'OOS tickets', sum: tix.oosFee, note: `${money(tix.oos)} + late fees`, go: 'owed' },
    { label: 'Misc', sum: parts.sum(parts.taxes) + parts.sum(parts.projects), note: 'Debts, personal and taxes', go: 'owed' },
  ];
  const goDash = (where: string) => {
    if (where === 'accounts') go('accounts', () => setAcctView('checking'));
    else if (where === 'cards') go('accounts', () => setAcctView('cards'));
    else if (where === 'savings') go('accounts', () => setAcctView('checking'));
    else if (where === 'week') go('flow', () => setFlowView('week'));
    else if (where === 'credit') setTab('debts');
    else setTab('owed');
  };
  const TABS: Array<{ id: TabId; tone: Tone; label: string; figure: string }> = [
    { id: 'overview', tone: 'cash', label: 'Overview', figure: overdueOpen.length ? `${overdueOpen.length} late` : '' },
    { id: 'flow', tone: 'due', label: 'Ledger', figure: money(dueWeek) },
    { id: 'accounts', tone: 'cash', label: 'Balances', figure: model.cashOnHand?.text || '' },
    { id: 'spend', tone: 'sub', label: 'Outgoing', figure: `${billsLeft} left` },
    { id: 'debts', tone: 'owed', label: 'Credit', figure: dashCredit.collections.n ? `${dashCredit.collections.n} open` : '' },
    { id: 'owed', tone: 'owed', label: 'Liabilities', figure: money(dashOwed.reduce((t, o) => t + o.sum, 0)) },
    { id: 'save', tone: 'save', label: 'Savings', figure: model.accounts?.total?.[2]?.text || '' },
  ];

  const financeTools = (
          <>
            {paneSlot === undefined ? <MoneyZoom /> : null}
            <span className="mny-stand-meta">
              {paneSlot === undefined ? 'Radall sheet · ' : ''}{paneSlot === undefined ? new Date(model.refreshedAt).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) + ' · ' : ''} {model.cashOnHand?.text || '—'} on hand · {money(dueWeek)} due this week
              <UpdateFiguresButton model={model} monthDues={monthDues} onSave={save} />
              {paneSlot === undefined ? (
                <button type="button" className="sk-btn is-small" onClick={onRefresh} disabled={syncing}>
                  {syncing ? 'Syncing…' : 'Refresh'}
                </button>
              ) : null}
              {model.sheetUrl ? (
                <a className="sk-btn is-small" href={model.sheetUrl} target="_blank" rel="noopener noreferrer">
                  Open sheet ↗
                </a>
              ) : null}
            </span>
            {note ? (
              <p className={`money-note is-${note.tone}`} role="status">
                {note.text}
              </p>
            ) : null}
          </>
  );
  // One view head, the same on all 21 Money views: tab dot · view name · one-sentence answer … key figure · small figures · one button.
  const late = overdueOpen.length;
  const cashText = model.cashOnHand?.text || '—';
  const ledgerName: Record<string, string> = { date: 'By date', category: 'By category', selector: 'Selector tool', forecast: 'Forecaster' };
  const head: { name: string; answer: string; fig?: string; figLabel?: string; small?: string[] } = (() => {
    if (tab === 'overview') return overviewView === 'summary'
      ? { name: 'Summary', answer: 'Every money figure on one page.', fig: cashText, figLabel: 'on hand', small: [`${money(dueWeek)} due this week`] }
      : { name: 'Overview', answer: late ? `${late} payment${late === 1 ? ' is' : 's are'} late; ${money(dueWeek)} is due this week.` : `Nothing late; ${money(dueWeek)} is due this week.`, fig: cashText, figLabel: 'on hand', small: [late ? `${late} late` : 'none late'] };
    if (tab === 'flow') {
      if (flowView === 'week') return { name: 'This week', answer: overdue.length ? `${overdue.length} overdue, then this week's payments by day.` : "This week's payments by day.", fig: money(dueWeek), figLabel: 'due this week' };
      if (flowView === 'month') return { name: monthName, answer: `What is still due the rest of ${monthName}.`, fig: money(sum(restOfMonth)), figLabel: 'left this month' };
      return { name: `Month ledger · ${ledgerName[ledgerView] || ''}`, answer: 'Every line of the month, paid and unpaid.', fig: `${monthPaid} of ${monthCount}`, figLabel: 'paid' };
    }
    if (tab === 'accounts') {
      if (acctView === 'cards') return { name: 'Credit cards', answer: 'What each card owes and what it can still spend.', fig: model.cards?.total?.[1]?.text || '—', figLabel: 'owed' };
      if (acctView === 'assets') return { name: 'Assets', answer: 'What you own that could turn into cash.' };
      return { name: 'Checking & savings', answer: 'Cash in every account right now.', fig: cashText, figLabel: 'on hand' };
    }
    if (tab === 'spend') {
      const m: Record<string, { name: string; answer: string; fig?: string; figLabel?: string; small?: string[] }> = {
        out: { name: 'All outgoing', answer: 'Every bill, plan and advance still to pay.', fig: money(weekLeft(OUT_KINDS)), figLabel: 'left this week', small: [`${billsLeft} bills left`] },
        bills: { name: 'Bills', answer: 'Monthly bills, paid and still to pay.', fig: `${billsLeft}`, figLabel: 'left' },
        paylater: { name: 'Pay Later', answer: 'Affirm, Afterpay, Klarna, Zip: nothing counts as paid until you tap Paid.', fig: money(payLaterOwedTotal(plOwed)), figLabel: 'owed', small: [`${money(weekLeft(['paylater']))} this week`] },
        cash: { name: 'Cash advances', answer: 'Advances and when each one comes out.', fig: money(weekLeft(['cash'])), figLabel: 'this week' },
        subs: { name: 'Subscriptions', answer: 'What renews every month.', fig: `${money(subsMonthly)}/mo` },
        from: { name: 'Pay from', answer: 'Which account each payment comes out of.' },
        shop: { name: 'Shopping', answer: 'What to restock, buy and want, in order.', fig: `${neededNow.length + (openNeeded?.rows.length || 0)}`, figLabel: 'needed' },
      };
      return m[spendView] || m.out;
    }
    if (tab === 'debts') return { name: 'Credit', answer: 'Collections, bureaus and letters on file.', fig: dashCredit.collections.n ? `${dashCredit.collections.n}` : '0', figLabel: 'open' };
    if (tab === 'owed') return { name: 'Liabilities', answer: 'Everything owed outside cards and pay later.', fig: money(dashOwed.reduce((x, o) => x + o.sum, 0)), figLabel: 'owed' };
    if (tab === 'save') return { name: 'Savings', answer: 'Money set aside and what it is for.', fig: model.accounts?.total?.[2]?.text || '—', figLabel: 'saved' };
    return { name: '', answer: '' };
  })();
  const viewHead = head.name ? (
    <div className="mv-head" role="status" aria-label={`${head.name}: ${head.answer}`}>
      <i className="mv-dot" aria-hidden="true" />
      <b className="mv-name">{head.name}</b>
      <span className="mv-answer">{head.answer}</span>
      <span className="mv-figs">
        {head.fig ? <strong className="mv-fig">{head.fig}{head.figLabel ? <small> {head.figLabel}</small> : null}</strong> : null}
        {(head.small || []).map(s => <small key={s} className="mv-small">{s}</small>)}
      </span>
      {model.sheetUrl ? <a className="sk-btn is-small mv-btn" href={model.sheetUrl} target="_blank" rel="noopener noreferrer">Sheet ↗</a> : null}
    </div>
  ) : null;

  const financeTabs = (
      <div className="skm-tabs">
        <div className="skm-tablist" role="tablist" aria-label="Money sections">
          {TABS.map(t => (
            <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} className={`skm-tab tone-${t.tone} mt-${t.id}${tab === t.id ? ' is-on' : ''}`} onClick={() => setTab(t.id)}>
              <i className="sk-sw" aria-hidden="true" />
              <span className="skm-tab-l">{t.label}</span>
              {t.figure ? <span className="skm-tab-f">{t.figure}</span> : null}
            </button>
          ))}
        </div>
        {paneSlot !== undefined ? (
          <div className="skm-tabs-tail" aria-label="Quick figures and sheet tools">
            <span className="skm-tail-stat"><b>{model.cashOnHand?.text || '—'}</b> on hand</span>
            <span className="skm-tail-dot" aria-hidden="true">·</span>
            <span className="skm-tail-stat"><b>{money(dueWeek)}</b> due wk</span>
            <UpdateFiguresButton model={model} monthDues={monthDues} onSave={save} />
            {model.sheetUrl ? (
              <a className="skm-tail-link" href={model.sheetUrl} target="_blank" rel="noopener noreferrer">
                Sheet ↗
              </a>
            ) : null}
          </div>
        ) : null}
        <MoneyDesignSwitch design={design} onChange={setDesign} />
      </div>
  );

  // ---- The new look (MoneyNew.tsx) ----
  const cashNum = amountOf(model.cashOnHand?.text || '');
  const buckets = dueBuckets(dues, monthDues, paidAt, today);
  const sumOpen = (list: BillDue[]) => list.reduce((s, d) => s + (d.bill.amount || 0), 0);
  // What this week's cash has to cover: late, this week, and fee deadlines inside 7 days.
  const coverDue = sumOpen(buckets.late) + sumOpen(buckets.week) + sumOpen(buckets.fee.filter(d => d.days <= 7));
  const cover = coverText(cashNum, coverDue);
  const todayKey = dayKey(today);
  const nextInDue = incoming.find(d => d.due >= todayKey);
  const toPlan = (v: (typeof PLAN_IDS)[number]) => () => (setNewTab('plan'), setPlanView(v));
  const rail = (
    <CoverRail
      foldKey={`${newTab}|cover`}
      onHand={cashNum}
      onHandText={cashText}
      due={coverDue}
      nextIn={nextInDue ? { day: nextInDue.due, amount: nextInDue.item.amount, source: nextInDue.item.source } : undefined}
      tools={[
        { label: 'Balance the week', onClick: toPlan('week') },
        { label: 'Forecast the next weeks', onClick: toPlan('forecast') },
        { label: 'Plan extra payments', onClick: toPlan('extra') },
        { label: 'Choose what pays what', onClick: toPlan('from') },
      ]}
    />
  );
  const loansLeft = activeLoans.reduce((t, l) => t + (l.bal || 0), 0);
  const liabSum = dashOwed.reduce((t, o) => t + o.sum, 0);
  const owedTotal = (cardsOwed || 0) + loansLeft + liabSum + dashCredit.collections.sum;
  const shopOpen = neededNow.length + (openNeeded?.rows.length || 0);
  const newTabs = (
    <NewMoneyTabs
      tab={newTab}
      onTab={setNewTab}
      figures={{
        due: buckets.late.length ? { text: `${buckets.late.length} late`, hot: true } : buckets.fee.some(d => d.days <= 7) ? { text: 'fee soon', hot: true } : { text: money(dueWeek) || '$0' },
        plan: cover.left !== undefined ? { text: cover.left >= 0 ? `${money(cover.left) || '$0'} left` : `${money(-cover.left)} short`, hot: cover.left < 0 } : undefined,
        accounts: { text: cashText },
        owed: { text: money(owedTotal) },
        spending: { text: `${money(subsMonthly) || '$0'}/mo` },
      }}
      tail={
        <>
          {paneSlot !== undefined ? <UpdateFiguresButton model={model} monthDues={monthDues} onSave={save} /> : null}
          {paneSlot !== undefined && model.sheetUrl ? (
            <a className="skm-tail-link" href={model.sheetUrl} target="_blank" rel="noopener noreferrer">
              Sheet ↗
            </a>
          ) : null}
          <button type="button" className="sk-btn is-small mnx-glance-btn" onClick={() => setGlance(true)}>At a glance</button>
          <MoneyDesignSwitch design={design} onChange={setDesign} />
        </>
      }
    />
  );
  const glancePop = isNew && glance ? (
    <MoneyGlance
      buckets={buckets}
      cashText={cashText}
      cover={cover}
      owedText={money(owedTotal) || '$0'}
      onSeeDue={() => setNewTab('due')}
      onOpen={panelApi.openDue}
      onClose={() => setGlance(false)}
    />
  ) : null;
  const newTop = !isNew ? null : (
    <div className="mnx-top">
      {newTab === 'due' ? (
        <DueDeck
          dues={dues}
          monthDues={monthDues}
          paidAt={paidAt}
          onPaid={onPaid}
          onOpen={panelApi.openDue}
          cashText={cashText}
          calendar={<MonthBoard duesFor={duesForMonth} thisMonth={monthDues} paidAt={paidAt} model={model} onPaid={onPaid} />}
          checkoff={<MonthView dues={monthDues} carry={carryDues} paidAt={paidAt} model={model} onPaid={onPaid} />}
          checkoffGrouped={<LedgerByCategory dues={monthDues} paidAt={paidAt} model={model} onPaid={onPaid} hidePaid={false} />}
          rail={rail}
          after={
            <>
              {financeTasks ? (
                <Section tone="plan" title="Financial focus" hint="The Radall tasks and what needs attention first: tickets, renewals, the big items.">
                  {financeTasks}
                </Section>
              ) : null}
              <Fold title="Account checks and daily updates" meta="Fetching Refresh log · daily update log">
                <RefreshLinksCtx.Provider value={refreshLinks}>
                  <FetchRefreshLog />
                </RefreshLinksCtx.Provider>
                <DailyUpdatesLog />
              </Fold>
            </>
          }
        />
      ) : null}
      {newTab === 'plan' ? (
        <>
          <NewChips
            label="Plan tools"
            value={planView}
            onChange={setPlanView}
            options={[['week', 'Balance the week', money(dueWeek)], ['month', `Balance ${monthName}`, money(sum(restOfMonth))], ['forecast', 'Forecast'], ['extra', 'Extra payments'], ['from', 'What pays what']]}
          />
          <NewAnswer tone="plan" main={cover.main} loud={cover.loud} sub="Balancing, forecasting and extra payments, together." />
          <div className="mnx-plan-rail">{rail}</div>
        </>
      ) : null}
      {newTab === 'accounts' ? (
        <>
          <NewChips
            label="Accounts"
            value={acctNew}
            onChange={setAcctNew}
            options={[['checking', 'Checking & savings', cashText], ['cards', 'Credit cards', model.cards?.total?.[2]?.text ? `${model.cards.total[2].text} free` : ''], ['savings', 'Savings funds', model.accounts?.total?.[2]?.text || ''], ['assets', 'Assets', `${ASSETS.length}`]]}
          />
          <NewAnswer tone="cash" main={`${cashText} cash.`} loud={model.cards?.total?.[2]?.text ? `${model.cards.total[2].text} left on cards.` : undefined} sub="What you can spend right now." />
        </>
      ) : null}
      {newTab === 'owed' ? (
        <>
          <NewChips
            label="Owed"
            value={owedView}
            onChange={setOwedView}
            options={[['monthly', 'Monthly payments'], ['paylater', 'Pay later'], ['payoff', 'Pay off'], ['cash', 'Cash advances'], ['report', 'Credit report']]}
          />
          <NewAnswer tone="owed" main={`${money(owedTotal) || '$0'} owed.`} loud={dashCredit.collections.n ? `${dashCredit.collections.n} past due.` : undefined} sub="Cards, loans, pay later, advances, tickets and past-due accounts." />
          <FigureTiles
            tiles={[
              { label: 'Cards', value: model.cards?.total?.[1]?.text || '—', note: cardsUsed !== undefined ? `${cardsUsed}% used` : undefined, hot: (cardsUsed || 0) >= 50, onClick: () => setOwedView('monthly') },
              { label: 'Loans', value: money(loansLeft) || '$0', note: `${activeLoans.length} paying down`, onClick: () => setOwedView('monthly') },
              { label: 'Pay later', value: money(payLaterOwedTotal(plOwed)) || '$0', onClick: () => setOwedView('paylater') },
              { label: 'Cash advances', value: money(dashOwed.find(o => o.label === 'Cash advance')?.sum) || '$0', onClick: () => setOwedView('cash') },
              { label: 'Tickets & other', value: money(liabSum - (dashOwed.find(o => o.label === 'Pay later')?.sum || 0) - (dashOwed.find(o => o.label === 'Cash advance')?.sum || 0)) || '$0', onClick: () => setOwedView('payoff') },
              { label: 'Past due', value: `${dashCredit.collections.n}`, note: dashCredit.collections.n ? money(dashCredit.collections.sum) : 'none open', hot: dashCredit.collections.n > 0, onClick: () => setOwedView('report') },
            ]}
          />
        </>
      ) : null}
      {newTab === 'spending' ? (
        <>
          <NewChips label="Spending" value={spendNew} onChange={setSpendNew} options={[['subs', 'Subscriptions', `${money(subsMonthly) || '$0'}/mo`], ['shop', 'Shopping', `${shopOpen}`]]} />
          <NewAnswer tone="shop" main={`${money(subsMonthly) || '$0'} a month in subscriptions.`} loud={shopOpen ? `${shopOpen} to restock or buy.` : undefined} sub="What renews, and what you need or want." />
        </>
      ) : null}
      {tab === 'x-monthly' ? (
        <div className="mny-stack">
          <Section tone="card" title="Card balances" figure={model.cards?.total?.[1]?.text} figureLabel={cardsUsed !== undefined ? `${cardsUsed}% used` : ''} href={link('Randy')}>
            <CardsTable model={model} monthDues={monthDues} paidAt={paidAt} onOpen={panelApi.openCard} />
          </Section>
          <Section tone="plan" title="Loans" figure={money(loansLeft)} figureLabel="left to pay" href={link('Credit Matrix')}>
            <LoansTable model={model} monthDues={monthDues} paidAt={paidAt} cell={cell} onOpen={panelApi.openLoan} />
            <AddBar kind="loan" />
          </Section>
          <Section tone="due" title="Pay later plans" figure={money(payLaterOwedTotal(plOwed))} figureLabel="owed">
            <PayLaterCards model={model} paidAt={paidAt} />
          </Section>
        </div>
      ) : null}
    </div>
  );

  return (
    <PaneHeadContext.Provider value={undefined}>
    <FoldScopeCtx.Provider value={isNew ? newTab : null}>
    <MoneyPanelCtx.Provider value={panelApi}>
    <SheetQueueCtx.Provider value={sheetQueueValue}>
    <div ref={foldRoot} className={`settings-view money-view mny skm${isNew ? ' is-new-look' : ''}`} data-finance-view={tab} data-look={design}>
      {paneSlot === undefined ? <header className="mb-finance-toolbar"><h1 className="sk-large">Money</h1>{financeTools}</header> : null}
      {isNew ? newTabs : financeTabs}
      {paneSlot !== undefined && note ? (
        <p className={`money-note is-${note.tone}`} role="status">
          {note.text}
        </p>
      ) : null}


      <div className="mny-panel" role="tabpanel" ref={panelRef}>
        {newTop}
        {glancePop}
        {tab === 'overview' ? <SubTabs label="Overview views" value={overviewView} onChange={setOverviewView} options={[["overview", "Overview"], ["summary", "Summary"]]} /> : null}
        {tab === 'overview' ? viewHead : null}
        {!isNew ? (
        <section className="mb-summary-dashboard" hidden={tab !== 'overview' || overviewView !== 'summary'} aria-label="Summary Dashboard">
          <h2 className="sk-hl">Summary</h2>
      <MoneyDash
        paneSlot={null}
        model={model}
        overdue={overdue.filter(d => !paidAt[d.key])}
        monthPaid={monthPaid}
        monthCount={monthCount}
        credit={dashCredit}
        owed={dashOwed}
        onGo={goDash}
        onOpenAccount={panelApi.openAccount}
        onOpenCard={panelApi.openCard}
        top={null}
      />
          <RefreshLinksCtx.Provider value={refreshLinks}>
            <FetchRefreshLog />
          </RefreshLinksCtx.Provider>
          <DailyUpdatesLog />
        </section>
        ) : null}
        {tab === 'flow' && !isNew ? (
          <SubTabs
            label="Week, month or ledger"
            value={flowView}
            onChange={setFlowView}
            options={[
              ['week', 'Week', overdue.length ? `${overdue.length} overdue · ${money(dueWeek)}` : money(dueWeek)],
              ['month', monthName, money(sum(restOfMonth))],
              ['ledger', 'Month ledger', `${monthPaid} of ${monthCount} paid`],
            ]}
          />
        ) : null}
        {tab === 'flow' && flowView === 'ledger' && !isNew ? (
          <div className="money-ledger-toolbar">
            <SubTabs label="Ledger view" value={ledgerView} onChange={setLedgerView} options={[['date', 'By date'], ['category', 'By category'], ['selector', 'Selector tool'], ['forecast', 'Forecaster']]} />
            <button type="button" className="sk-btn is-small" aria-pressed={hidePaid} onClick={() => { setHidePaid(!hidePaid); writeSaved('lifehub-money-ledger-hide-paid', !hidePaid); }}>{hidePaid ? 'Show paid items' : 'Hide paid items'}</button>
          </div>
        ) : null}
        {tab === 'accounts' && !isNew ? (
          <SubTabs
            label="Accounts"
            value={acctView}
            onChange={setAcctView}
            options={[['checking', 'Checking & savings', model.cashOnHand?.text ? `${model.cashOnHand.text} on hand` : model.accounts?.total?.[1]?.text], ['cards', 'Credit cards', model.cards?.total?.[1]?.text ? `${model.cards.total[1].text} owed` : ''], ['assets', 'Assets', '']]}
          />
        ) : null}
        {tab === 'spend' && !isNew ? (
          <SubTabs
            label="Spending"
            value={spendView}
            onChange={setSpendView}
            options={[['out', 'All', money(weekLeft(OUT_KINDS))], ['bills', 'Bills', `${billsLeft}`], ['paylater', 'Pay Later', money(payLaterOwedTotal(plOwed))], ['cash', 'Cash advances', money(weekLeft(['cash']))], ['subs', 'Subscriptions', `${money(subsMonthly)}/mo`], ['from', 'Pay from', ''], ['shop', 'Shopping', `${neededNow.length + (openNeeded?.rows.length || 0)}`]]}
          />
        ) : null}
        {tab !== 'overview' && !isNew ? viewHead : null}
        {tab === 'flow' && flowView === 'week' ? (
          <div className="mny-stack">
            <WeekBoard dues={dues} monthDues={monthDues} paidAt={paidAt} onPaid={onPaid} onOpen={panelApi.openDue} onAdd={k => setBalancePicks([k], true)} isAdded={k => book.plan.picks.has(k)}>
              <BalancingSheet period="week" book={book} model={model} onSave={save} />
            </WeekBoard>
            <Section tone="cash" title="Incoming funds" hint="Log money you expect; it shows up on the right to add to the sheet. Synced, not written to the sheet.">
              <IncomeSection list={incomeList} upcoming={incoming} />
            </Section>
          </div>
        ) : null}

        {tab === 'flow' && flowView === 'month' ? (
          <div className="mny-stack">
            <BalancingSheet period="month" book={book} model={model} onSave={save} />
            <Section tone="due" title="In the sheet" hint="Click any amount or date to change it in the sheet." href={link('Randy')}>
              {model.bills ? (
                <Fold title="Bills" total={model.bills.total?.[2]?.text} meta={`${model.bills.rows.length}`}>
                  <SheetTable table={model.bills} onSave={save} />
                </Fold>
              ) : null}
              {model.cardMins ? (
                <Fold title="Card minimums" total={model.cardMins.total?.[2]?.text} meta={`${model.cardMins.rows.length}`}>
                  <SheetTable table={{ ...model.cardMins, header: ['Date Due', 'Card', 'Amount'] }} onSave={save} />
                </Fold>
              ) : null}
            </Section>
          </div>
        ) : null}

        {tab === 'flow' && flowView === 'ledger' && ledgerView === 'date' ? (
          <div className="mny-stack">
            <Section tone="due" title={`${monthName} ledger`} figure={`${monthPaid} of ${monthCount}`} figureLabel="paid" href={link('Randy')}>
              <MonthView dues={monthDues} paidAt={paidAt} model={model} onPaid={onPaid} hidePaid={hidePaid} />
            </Section>
            <Section tone="due" title="After this month" figure={money(sum(dues.filter(d => fromDayKey(d.due) > monthEnd && d.days <= 35)))} figureLabel="next few weeks">
              <DueList dues={dues.filter(d => fromDayKey(d.due) > monthEnd)} onPaid={onPaid} by="week" days={35} incoming={incoming.filter(d => fromDayKey(d.due) > monthEnd)} />
            </Section>
          </div>
        ) : null}

        {tab === 'flow' && flowView === 'ledger' && ledgerView === 'category' ? (
          <Section tone="due" title={`${monthName} by category`} hint="Is everything paid? Bills, card payments, pay later and subscriptions side by side." href={link('Randy')}>
            <LedgerByCategory dues={monthDues} paidAt={paidAt} model={model} onPaid={onPaid} hidePaid={hidePaid} />
          </Section>
        ) : null}

        {tab === 'flow' && flowView === 'ledger' && ledgerView === 'selector' ? (
          <Section tone="due" title="Selector tool" hint="Choose types in the order you want them listed. Each type adds all matching payments; individual additions stay grouped by type.">
            <MoneySelector dues={ledgerMonthRows([...dues, ...monthDues], model.items, today)} paidAt={paidAt} hidePaid={hidePaid}
              renderRow={d => <MonthRow key={d.key} d={d} paidAt={paidAt} onPaid={onPaid} fullDate />} />
          </Section>
        ) : null}

        {tab === 'flow' && flowView === 'ledger' && ledgerView === 'forecast' ? (
          <Section tone="plan" title="Forecaster" hint="Each week: income on the left, what's due on the right. Take items off to the Pool, add a solve chart to work a shortfall; @Dave plans an advance that only counts once you confirm it.">
            <Forecaster dues={fcDues} paidAt={paidAt} onPaid={onPaid} />
          </Section>
        ) : null}

        {tab === 'spend' && spendView === 'cash' ? (
          <CashAdvanceSection cashAdv={parts.cashAdv} advances={parts.advances} aged={parts.aged} paidAt={paidAt} cell={cell} onOpen={id => { requestOpenDebt(id); setTab('owed'); }} />
        ) : null}

        {tab === 'spend' && spendView === 'paylater' ? (
          <div className="mny-stack">
            <Section tone="due" title={`Pay later · ${monthName}`} figure={money(weekLeft(['paylater']))} figureLabel="left this week" href={link('Randy')}>
              <PayLaterCards model={model} paidAt={paidAt} />
              <PayLaterAdd onSave={save} />
              <MonthView dues={monthDues} paidAt={paidAt} model={model} onPaid={onPaid} kinds={['paylater']} foldPaid />
            </Section>
            {plSeen.length ? (
              <Section tone="due" title="Seen in your email" hint="Payment emails from Klarna, Afterpay, Zip and Affirm. Paid ones are marked on the matching row above; anything without a row is listed here to tick by hand.">
                <ul className="mny-seen">
                  {plSeen.map(e => {
                    const row = plMatch(e);
                    return (
                      <li key={e.id} className={`is-${e.state}`}>
                        <b>
                          {e.provider} · {e.merchant}
                        </b>
                        <span>
                          {e.state === 'paid' ? 'Paid' : e.state === 'late' ? 'PAST DUE' : 'Coming up'} {e.date.slice(5)} {e.amount ? `· ${money(e.amount)}` : ''}
                        </span>
                        <small>{e.note || ''}{e.state === 'paid' ? (row ? (paidAt[row.key] ? ' · row marked paid' : '') : ' · no matching row — tick by hand if listed') : ''}</small>
                      </li>
                    );
                  })}
                </ul>
              </Section>
            ) : null}
            <Fold title="Pay later sheet tables & full ledger" total={money(payLaterOwedTotal(plOwed))} meta="provider sums · upcoming installments">
                {pay ? (
                  <div className="mny-providers">
                    {pay.rows.map(r => (
                      <div key={r[0].r} className="mny-provider">
                        <button type="button" className="mny-provider-open" title="Open: owed, purchasing power and every active plan" onClick={() => openPayLater(r[0].text.replace(/\s*sum$/i, '').trim())}><strong>{r[0].text.replace(/\s*sum$/i, '')}</strong></button>
                        <span>
                          {money(plOwed.get(metaName(r[0].text.replace(/\s*sum$/i, ''))) || 0)} owed
                        </span>
                        <span>
                          <EditCell cell={r[3]} onSave={save} /> available
                        </span>
                      </div>
                    ))}
                  </div>
                ) : null}
                {model.buckets ? <SheetTable table={model.buckets} onSave={save} /> : null}
                {ledgerAhead ? (
                  <>
                    <div className="mny-filter" role="group" aria-label="Provider">
                      {providers.map(p => (
                        <button key={p} type="button" className={`mny-chip${provider === p ? ' is-on' : ''}`} aria-pressed={provider === p} onClick={() => setProvider(p)}>
                          {p}
                        </button>
                      ))}
                    </div>
                    <SheetTable table={ledgerAhead} onSave={save} opts={{ limit: 12 }} />
                  </>
                ) : null}
            </Fold>
          </div>
        ) : null}

        {tab === 'accounts' && acctView === 'cards' ? (
          <div className="mny-stack">
            <Section
              tone="card"
              title="Credit cards"
              figure={model.cards?.total?.[1]?.text}
              figureLabel={[cardsUsed !== undefined ? `${cardsUsed}% used` : '', model.cards?.total?.[2]?.text ? `${model.cards.total[2].text} free` : '', util.noLimit.length ? `${util.noLimit.join(', ')}: limit unknown, not in % used` : ''].filter(Boolean).join(' · ')}
              hint="Monthly carry = the month's interest at each card's APR on today's balance. Type APRs and fees once; they stay on Life Hub."
              href={link('Randy')}
            >
              <CardsTable model={model} monthDues={monthDues} paidAt={paidAt} onOpen={panelApi.openCard} />
              <AddBar kind="card" />
              <Fold title="Card tiles" meta="pay, limits, details">
                <CardTiles model={model} dues={dues} paidAt={paidAt} onPaid={onPaid} onSave={save} />
              </Fold>
              {model.utilEst ? (
                <Fold title="Utilization estimate">
                  <SheetTable table={model.utilEst} onSave={save} />
                </Fold>
              ) : null}
            </Section>
          </div>
        ) : null}

        {tab === 'spend' && spendView === 'out' ? (
          <div className="mny-stack">
            <Section tone="due" title={`Outgoing · ${monthName}`} hint="Bills, card minimums, Pay Later, cash advances and subscriptions together." figure={money(weekLeft(OUT_KINDS))} figureLabel="left this week" href={link('Randy')}>
              <MonthView dues={monthDues} carry={carryDues} paidAt={paidAt} model={model} onPaid={onPaid} kinds={OUT_KINDS} foldPaid />
            </Section>
          </div>
        ) : null}

        {tab === 'spend' && spendView === 'bills' ? (
          <div className="mny-stack">
            <Section tone="due" title={`Bills · ${monthName}`} hint="Bills and card minimums." figure={money(weekLeft(['bill', 'card']))} figureLabel="left this week" href={link('Randy')}>
              <MonthView dues={monthDues} carry={carryDues} paidAt={paidAt} model={model} onPaid={onPaid} kinds={['bill', 'card']} foldPaid />
              <AddBar kind="bill" />
            </Section>
            {model.bills ? (
              <Section tone="due" title="In the sheet" hint="Click any amount or date to change it in the sheet." href={link('Randy')}>
                <SheetTable table={model.bills} onSave={save} />
              </Section>
            ) : null}
          </div>
        ) : null}

        {tab === 'spend' && spendView === 'from' ? (
          <Section tone="due" title="Pay from" hint="Pick the account or card that pays each bill, subscription and pay later — the boxes show what each one has to cover this month (overdue included).">
            <PaySources model={model} dues={dues} monthDues={monthDues} paidAt={paidAt} />
          </Section>
        ) : null}

        {tab === 'spend' && spendView === 'subs' ? (
          <section className="sk-group tone-sub skm-sec skm-subs-shell" aria-label="Subscriptions">
            <div className="sk-gbody skm-body">
              <SubsView model={model} lifeSubs={lifeSubs} paidAt={paidAt} dues={monthDues} ahead={dues} onPaid={onPaid} onSave={save} sheetHref={link('Randy')} />
            </div>
          </section>
        ) : null}

        {tab === 'plan' ? (
          <Section tone="plan" title="Plan payments" hint="Pick the days, start from your cash, see what’s due, add extra payments — saved in Life Hub, not the sheet.">
            <PayPlanner dues={sheetDues} debts={debtOptions(model)} cashOnHand={model.cashOnHand?.text} balancedCash={model.balancedCash?.text} />
          </Section>
        ) : null}
        {tab === 'plan' ? (
          <Section tone="plan" title="Payoff plans" hint="Priorities from the CC/Savings Planner and month-by-month payoffs.">
            {model.payoff ? (
              <Fold title="Payoff priorities" meta={`${model.payoff.rows.length} debts`} open>
                <SheetTable table={model.payoff} onSave={save} />
              </Fold>
            ) : null}
            {model.plans.map(t => (
              <Fold key={t.key} title={t.title} meta="this month highlighted">
                <SheetTable table={t} onSave={save} opts={{ rowClass: isNow }} />
              </Fold>
            ))}
          </Section>
        ) : null}

        {tab === 'overview' && overviewView === 'overview' ? (() => {
          const jumpTo = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
          const scoreSummary = latestScores.map(x => x.s?.score).filter(Boolean).join(' / ') || 'View';
          const tocGroups: Array<{ title: string; items: Array<{ label: string; meta: string; tone?: string; onClick: () => void }> }> = [
            {
              title: 'Ledger & Planning',
              items: [
                { label: 'Week balancing sheet', meta: money(dueWeek), onClick: () => go('flow', () => setFlowView('week')) },
                { label: 'Month balancing sheet', meta: monthName, onClick: () => go('flow', () => setFlowView('month')) },
                { label: 'Month ledger', meta: `${monthPaid}/${monthCount} paid`, onClick: () => go('flow', () => { setFlowView('ledger'); setLedgerView('date'); }) },
                { label: 'Forecaster', meta: 'Weeks & Pool', onClick: () => go('flow', () => { setFlowView('ledger'); setLedgerView('forecast'); }) },
                { label: 'Payment planner', meta: 'Payoff plans', onClick: () => setTab('plan') },
              ],
            },
            {
              title: 'Balances & Assets',
              items: [
                { label: 'Checking & savings', meta: model.cashOnHand?.text || '—', tone: 'is-ok', onClick: () => go('accounts', () => setAcctView('checking')) },
                { label: 'Credit cards', meta: `${model.cards?.total?.[1]?.text || '—'}${cardsUsed !== undefined ? ` · ${cardsUsed}%` : ''}`, onClick: () => go('accounts', () => setAcctView('cards')) },
                { label: 'Assets', meta: `${ASSETS.length} tracked`, onClick: () => go('accounts', () => setAcctView('assets')) },
                { label: 'Savings & move', meta: model.accounts?.total?.[2]?.text || '—', onClick: () => setTab('save') },
              ],
            },
            {
              title: 'Outgoing',
              items: [
                { label: 'All outgoing', meta: `${money(weekLeft(OUT_KINDS))} wk`, onClick: () => go('spend', () => setSpendView('out')) },
                { label: 'Bills & card mins', meta: `${billsLeft} left`, tone: billsLeft ? 'is-due' : '', onClick: () => go('spend', () => setSpendView('bills')) },
                { label: 'Pay Later', meta: money(payLaterOwedTotal(plOwed)), onClick: () => go('spend', () => setSpendView('paylater')) },
                { label: 'Cash advances', meta: `${money(weekLeft(['cash']))} wk`, onClick: () => go('spend', () => setSpendView('cash')) },
                { label: 'Subscriptions', meta: `${money(subsMonthly)}/mo`, onClick: () => go('spend', () => setSpendView('subs')) },
                { label: 'Pay from', meta: 'By account', onClick: () => go('spend', () => setSpendView('from')) },
                { label: 'Shopping & restock', meta: `${neededNow.length + (openNeeded?.rows.length || 0)} open`, onClick: () => go('spend', () => setSpendView('shop')) },
              ],
            },
            {
              title: 'Credit & Liabilities',
              items: [
                { label: 'Credit & scores', meta: scoreSummary, onClick: () => setTab('debts') },
                { label: 'Collections & past due', meta: `${dashCredit.collections.n} · ${money(dashCredit.collections.sum)}`, tone: dashCredit.collections.n ? 'is-late' : '', onClick: () => setTab('debts') },
                { label: 'Current liabilities', meta: money(dashOwed.reduce((t, o) => t + o.sum, 0)), onClick: () => setTab('owed') },
                { label: 'MD & OOS tickets', meta: money(tix.mdFlag + tix.oosFee), tone: tix.mdFlag ? 'is-late' : '', onClick: () => setTab('owed') },
                { label: 'Summary grid', meta: '6 tiles', onClick: () => setOverviewView('summary') },
              ],
            },
          ];
          return (
          <div className="mny-stack">
            <nav className="sk-group tone-plan skm-sec mny-toc" aria-label="Finance table of contents">
              <header className="sk-ghead skm-head">
                <div className="skm-titles">
                  <h2 className="sk-hl">Directory</h2>
                </div>
                <div className="mny-toc-jumps" role="group" aria-label="Jump within Overview">
                  <button type="button" className="mny-toc-pill" onClick={() => jumpTo('mny-ov-overdue')}>Overdue ({overdueOpen.length})</button>
                  <button type="button" className="mny-toc-pill" onClick={() => jumpTo('mny-ov-month')}>Month view</button>
                  {financeTasks ? <button type="button" className="mny-toc-pill" onClick={() => jumpTo('mny-ov-focus')}>Focus</button> : null}
                  <button type="button" className="mny-toc-pill" onClick={() => jumpTo('mny-ov-accts')}>Accounts</button>
                </div>
              </header>
              <div className="sk-gbody skm-body mny-toc-grid">
                {tocGroups.map(g => (
                  <div key={g.title} className="mny-toc-col">
                    <h3 className="mny-toc-h">{g.title}</h3>
                    <ul>
                      {g.items.map(it => (
                        <li key={it.label}>
                          <button type="button" className="mny-toc-link" onClick={it.onClick}>
                            <span className="mny-toc-l">{it.label}</span>
                            <b className={`mny-toc-v${it.tone ? ` ${it.tone}` : ''}`}>{it.meta}</b>
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </nav>
            <div id="mny-ov-overdue">
              <Section tone="due" title="Overdue" figure={overdueOpen.length ? money(sum(overdueOpen)) : undefined} figureLabel={overdueOpen.length ? `${overdueOpen.length} to pay` : undefined} hint="Only what is past its day and not paid — what is coming up is in Ledger › Week.">
                {overdueOpen.length ? (
                  <div className="mny-due-group is-overdue-group">
                    <ul>
                      {overdueOpen.map(d => (
                        <DueRow key={d.key} d={d} onPaid={onPaid} showDay />
                      ))}
                    </ul>
                  </div>
                ) : (
                  <p className="mny-empty">Nothing overdue.</p>
                )}
              </Section>
            </div>
            <div id="mny-ov-month">
              <Section tone="due" title="Month view" hint="Bills, card payments, pay later, cash advances and subscriptions for the month. Paid ones stay, struck through in green." href={link('Randy')}>
                <MonthBoard duesFor={duesForMonth} thisMonth={monthDues} paidAt={paidAt} model={model} onPaid={onPaid} />
              </Section>
            </div>
            {financeTasks ? (
              <div id="mny-ov-focus">
                <Section tone="plan" title="Financial focus" hint="The Radall tasks and what needs attention first — tickets, renewals, the big items.">
                  {financeTasks}
                </Section>
              </div>
            ) : null}
            <div id="mny-ov-accts">
              <Section tone="cash" title="Account balances" figure={model.cashOnHand?.text} figureLabel="on hand">
                <table className="mb-table">
                  <thead>
                    <tr>
                      <th>Account</th>
                      <th className="num">Avail</th>
                      <th className="num">Pend</th>
                    </tr>
                  </thead>
                  <tbody>
                    {bankRows(model).map(r => (
                      <tr key={r.name}>
                        <td>{r.label}</td>
                        <td className="num">{money(r.now ?? 0)}</td>
                        <td className="num">{r.pend ? money(r.pend) : '·'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </Section>
            </div>
          </div>
          );
        })() : null}

        {tab === 'accounts' && acctView === 'assets' ? (
          <div className="mny-stack">
            <AssetsBoard
              model={model}
              dues={dues}
              monthDues={monthDues}
              paidAt={paidAt}
              parts={parts}
              onOpen={a => (a.loan ? panelApi.openLoan(a.loan.name) : panelApi.openAsset(a.def.id))}
            />
          </div>
        ) : null}

        {tab === 'accounts' && acctView === 'checking' ? (
          <div className="mny-stack">
            <AccountsBoard model={model} cell={cell} />
            <Section tone="save" title="Savings" figure={model.accounts?.total?.[2]?.text} figureLabel="in savings" href={link('Randy')}>
              <AccountsList model={model} onSave={save} only={2} />
              {model.savings ? (
                <Fold title="Savings funds" meta="CC/Savings Planner">
                  <SheetTable table={{ ...model.savings, header: ['Fund', ...model.savings.header.slice(1)] }} onSave={save} />
                </Fold>
              ) : null}
            </Section>
            {model.balancing ? (
              <Section tone="cash" title="Balancing rows in the sheet" figure={model.cashOnHand?.text} figureLabel={model.balancedCash?.text ? `on hand · ${model.balancedCash.text} balanced` : 'on hand'} href={link('Randy')}>
                <Fold title="Balancing" meta="accounts + pending money → cash on hand">
                  <SheetTable table={{ ...model.balancing, header: ['Account', ...model.balancing.header.slice(1)] }} onSave={save} opts={{ sumExcept: /^(cash on hand|balanced cash|total)/i }} />
                  <BalancingAdd table={model.balancing} onSave={save} />
                </Fold>
              </Section>
            ) : null}
          </div>
        ) : null}

        {tab === 'owed' ? <DebtFile scope="owed" model={model} monthDues={monthDues} paidAt={paidAt} cell={cell} /> : null}
        {tab === 'owed' && model.creditAccounts ? (
          <Section tone="plan" title="Loans · paying down" hint="Fixed payments that only go down (Fortiva, Nelnet, the Toyota). Tap one for % paid, payoff date and its balance log. Not in the total above: it's the same list as Credit › Loans.">
            <LoansTable model={model} monthDues={monthDues} paidAt={paidAt} cell={cell} onOpen={panelApi.openLoan} />
          </Section>
        ) : null}

        {tab === 'debts' ? (
          <div className="mny-stack">
            <DebtFile
              scope="credit"
              scores={[...sheetScores, ...myScores]}
              sheet={
                <div className="mny-stack">
                  <CreditScoreChart points={scorePoints} />
                  <Section tone="card" title="Loans · active & closed" figure={money(activeLoans.reduce((t, l) => t + (l.bal || 0), 0))} figureLabel="balance left" hint="Balance is the sheet's Bal cell; principal and payments left are typed on Life Hub." href={link('Credit Matrix')}>
                    <LoansTable model={model} monthDues={monthDues} paidAt={paidAt} cell={cell} onOpen={panelApi.openLoan} />
                    <AddBar kind="loan" />
                  </Section>
                  <Section tone="card" title="Credit cards" figure={model.cards?.total?.[1]?.text} figureLabel={cardsUsed !== undefined ? `${cardsUsed}% used` : ''} href={link('Randy')}>
                    <CardsTable model={model} monthDues={monthDues} paidAt={paidAt} onOpen={panelApi.openCard} />
                    <AddBar kind="card" />
                  </Section>
                </div>
              }
            />
            {model.collections ? (
              <Fold title="Collections & past due · in the sheet" total={money(collectionsSum)}>
                <SheetTable table={model.collections} onSave={save} />
              </Fold>
            ) : null}
          </div>
        ) : null}

        {tab === 'spend' && spendView === 'shop' ? (() => {
          const tp = model.toPurchase;
          const tpOpen = tp ? tp.rows.filter(r => !r.some(c => c.struck)) : [];
          const tpBought = tp ? tp.rows.filter(r => r.some(c => c.struck)) : [];
          const tpCols = tp ? shopCols(tp, []) : null;
          const listCols = (t: Table | null) => (t ? shopCols(t, [0, 3, 6]) : null);
          const needCols = listCols(model.restockNeeded);
          const wantCols = listCols(model.wants);
          // Life Hub's own items: To buy (the middle lane), Needs and Wants (the right lane).
          const wishBuy = wishes.buy.filter(f => !f.paid);
          const wishNeed = wishes.need.filter(f => !f.paid);
          const wishWant = wishes.want.filter(f => !f.paid);
          const customRestockCats = metaGet(RESTOCK_CATS_KEY)?.cats || [];
          const restockCategories = mergedRestockCategories(model.recurring, customRestockCats);
          const addRestockCat = (raw: string) => {
            const c = raw.trim();
            if (!c) return;
            if (customRestockCats.some(x => x.toLowerCase() === c.toLowerCase())) return;
            setMeta(RESTOCK_CATS_KEY, { cats: [...customRestockCats, c] });
          };
          const removeRestockCat = (raw: string) => {
            const next = customRestockCats.filter(x => x.toLowerCase() !== raw.trim().toLowerCase());
            setMeta(RESTOCK_CATS_KEY, { cats: next });
          };
          // Sub-labels (Self Care › Haircare) are kept on Life Hub, one per item, and set the order inside a category.
          const subs = metaGet(RESTOCK_SUBS_KEY)?.subs || {};
          const subOf = (r: Cell[]) => subs[metaName(r[1]?.text || '')] || '';
          const setSub = (r: Cell[], label: string) => {
            const key = metaName(r[1]?.text || '');
            if (!key) return;
            const next = { ...subs };
            if (label.trim()) next[key] = label.trim();
            else delete next[key];
            setMeta(RESTOCK_SUBS_KEY, { subs: next });
          };
          // A row added or moved that the sheet hasn't confirmed yet shows at the end of its list until it does.
          const pendRows = (list: PendingRow['list'], t: Table | null): Cell[][] => {
            if (!t) return [];
            const c1 = firstCol(t);
            return sheetQueue.pendingRows.filter(p => p.list === list).map((p, i) => pendingCells(p, i, t.tab, c1));
          };
          const recurring = model.recurring ? { ...model.recurring, rows: [...model.recurring.rows, ...pendRows('restock', model.recurring)] } : model.recurring;
          const recurringRows = recurring?.rows || [];
          const neededList = openNeeded ? { ...openNeeded, rows: [...openNeeded.rows, ...pendRows('needed', openNeeded)] } : openNeeded;
          const wantList = openWants ? { ...openWants, rows: [...openWants.rows, ...pendRows('wants', openWants)] } : openWants;
          // Where a new row lands in a sheet list: right under its last real row.
          const lastReal = (t: Table | null) => {
            const real = (t?.rows || []).filter(r => !r[0].pending);
            return real.length ? real[real.length - 1][0].r : undefined;
          };
          const ordered = recurringRows.filter(r => /^ordered$/i.test(r[0].text.trim())).length;
          const neededNowRows = recurringRows.filter(r => /^(yes|y\s*low)$/i.test(r[0].text));
          const buyCount = tpOpen.length + (neededList?.rows.length || 0) + wishBuy.length + taskBuys.open.length;
          const wantCount = (wantList?.rows.length || 0) + wishWant.length;
          const needCount = wishNeed.length;
          const restockCost = neededNowRows.reduce((s, r) => s + shopAmount(r, 4), 0);
          const buyCost =
            tpOpen.reduce((s, r) => s + (tpCols ? shopAmount(r, tpCols.amt) : 0), 0) +
            (neededList?.rows || []).reduce((s, r) => s + (needCols ? shopAmount(r, needCols.amt) : 0), 0) +
            [...wishBuy, ...taskBuys.open].reduce((s, f) => s + (f.amount || 0), 0);
          const wantCost = (wantList?.rows || []).reduce((s, r) => s + (wantCols ? shopAmount(r, wantCols.amt) : 0), 0) + wishWant.reduce((s, f) => s + (f.amount || 0), 0);
          const needCost = wishNeed.reduce((s, f) => s + (f.amount || 0), 0);
          const boughtCount = (bought?.rows.length || 0) + tpBought.length + taskBuys.bought.length;
          // Move a sheet row to the end of another list: it leaves its list at once and shows in the new one
          // until the sheet confirms it. Every row in the tab waits for it, since rows shift to make room.
          const moveItem = (row: Cell[], target: Table | null, label: string, to: PendingRow['list']): RowMenuItem => {
            const after = lastReal(target);
            return {
              label: `Move to ${label}`,
              hidden: after === undefined || row.some(c => c.pending),
              onSelect: () => {
                const base = row[0];
                void save([{ tab: base.tab, r: base.r, c: base.c, c1: base.c, c2: row[row.length - 1].c, expect: base.text, moveAfter: after! }], {
                  shift: { tab: base.tab, row: 0 },
                  pending: { list: to, vals: row.map(c => c.text) },
                  what: 'the move',
                  item: row.find(c => c.text && amountOf(c.text) === undefined)?.text,
                });
              },
            };
          };
          // Delete any sheet shopping row: later items in that list move up (no hole); formula rows stay sheet-only.
          const delFrom = (table: Table | null, label: string) => (row: Cell[]): RowMenuItem => ({
            label: 'Delete from the sheet',
            danger: true,
            hidden: !table || !table.rows.includes(row),
            onSelect: () => {
              if (!table) return;
              const i = table.rows.indexOf(row);
              const name = row.find(c => c.text && amountOf(c.text) === undefined)?.text || 'this item';
              if (table.rows.slice(i).some(r => r.some(c => c.formula))) { window.alert(`${label} has formulas under ${name}, so delete it in the sheet (Sheet ↗).`); return; }
              if (!window.confirm(`Delete ${name} from ${label}? It’s removed from the sheet and the items under it move up.`)) return;
              void save(purchaseDeleteEdits(table, i), { what: 'the delete', item: name });
            },
          });
          const delItem = delFrom(tp, 'To purchase');
          const delNeeded = delFrom(model.restockNeeded, 'Needed');
          const delWant = delFrom(model.wants, 'Wants');
          const wantGroups = wantGroupsOf(metaGet(WANT_GROUPS_KEY));
          const rowName = (r: Cell[]) => metaName(wantCols ? r[wantCols.name]?.text || '' : r.find(c => c.text)?.text || '');
          const groupOfRow = (r: Cell[]) => wantGroups.find(g => g.items.includes(rowName(r)));
          const openWantRows = wantList?.rows || [];
          const looseWants = openWantRows.filter(r => !groupOfRow(r));
          const groupRows = (g: WantGroup) => openWantRows.filter(r => g.items.includes(rowName(r)));
          const shownGroups = wantGroups.filter(g => groupRows(g).length);
          const groupMenu = (r: Cell[]): RowMenuItem[] => {
            const key = rowName(r);
            const inG = groupOfRow(r);
            if (inG)
              return [{ label: `Take out of ${inG.name}`, onSelect: () => saveWantGroups(wantGroups.map(g => (g.id === inG.id ? { ...g, items: g.items.filter(x => x !== key) } : g))) }];
            return [
              ...wantGroups.map(g => ({ label: `Add to group → ${g.name}`, onSelect: () => saveWantGroups(wantGroups.map(x => (x.id === g.id ? { ...x, items: [...x.items, key] } : x))) })),
              {
                label: 'New group with this…',
                onSelect: () => {
                  const n = window.prompt('Group name (e.g. Handycam cords)')?.trim();
                  if (n) saveWantGroups([...wantGroups, { id: `g${Date.now()}`, name: n, items: [key] }]);
                },
              },
            ];
          };
          const openGroup = wantGroups.find(g => g.id === wantGroupOpen) || null;
          const delRestock = delFrom(model.recurring, 'Restock');
          const jump = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
          const todayNow = new Date();
          const md = `${String(todayNow.getMonth() + 1).padStart(2, '0')}/${String(todayNow.getDate()).padStart(2, '0')}`;
          // Add a row to a sheet list (To buy → Needed Purchases, Wants → Wants): it shows at once as a
          // provisional row and the sheet puts it in place. False when the sheet has no such list.
          const addSheetRow = (kind: 'buy' | 'want', v: { item: string; note: string; why: string; cost: string; priority: string }): boolean => {
            const t = kind === 'buy' ? model.restockNeeded : model.wants;
            if (!t) return false;
            const vals = [md, v.item, v.note, v.why, v.cost, '', v.priority];
            void save([{ tab: t.tab, addRows: true, title: kind === 'buy' ? 'Needed Purchases' : 'Wants', under: 'Date', width: 7, wholeRows: true, rows: [vals] }], {
              shift: { tab: t.tab, row: (lastReal(t) ?? -1) + 1 },
              pending: { list: kind === 'buy' ? 'needed' : 'wants', vals },
              what: 'the item',
              item: v.item,
            });
            return true;
          };
          // The quick add lines: To buy and Wants go to the sheet's list when it has one, Needs stays on Life Hub.
          const quickAdd = (kind: WishKind, item: string): boolean => {
            if (/^[=+@]/.test(item)) {
              setNote({ text: 'Entries cannot start with =, + or @.', tone: 'bad' });
              return false;
            }
            if (kind === 'need' || !addSheetRow(kind, { item, note: '', why: '', cost: '', priority: '' })) addOwnItem(item, { buy: true, wish: kind });
            return true;
          };
          const stats = [
            { id: 'shop-restock', tone: 'is-restock', n: String(neededNowRows.length), label: 'restock needed', sub: ordered ? `${ordered} ordered` : money(restockCost) || 'nothing low' },
            { id: 'shop-buy', tone: 'is-buy', n: String(buyCount), label: 'to buy', sub: money(buyCost) || '—' },
            { id: 'shop-want', tone: 'is-want', n: String(wantCount + needCount), label: needCount ? 'wants + needs' : 'wants', sub: money(wantCost + needCost) ? `${money(wantCost + needCost)}+` : '—' },
            { id: 'shop-bought', tone: 'is-done', n: money(restockCost + buyCost) || '$0', label: 'planned spend', sub: `${boughtCount} bought` },
          ];
          const resupplyText = model.upcomingSpend.rows.find(r => /resupply/i.test(r[0].text))?.[1]?.text || money(restockCost) || '$0';
          return (
            <div className="shop-page">
              <div className="shop-sum" role="list">
                {stats.map(s => (
                  <button key={s.id} type="button" role="listitem" className={`shop-stat ${s.tone}`} onClick={() => jump(s.id)}>
                    <b>{s.n}</b>
                    <span>{s.label}</span>
                    <small>{s.sub}</small>
                  </button>
                ))}
                <SheetLink queue={sheetQueue} href={link('Restock/Purchases')} />
              </div>
              <div className="shop-lanes">
                <div id="shop-restock" className="shop-lane-wrap">
                  <Section tone="shop" className="shop-lane is-restock" title="Restock" figure={resupplyText} figureLabel="resupply">
                    <div className="shop-trigger-bar">
                      <button type="button" className="shop-add-line" onClick={() => setShopDialog({ mode: 'add-restock' })} title="Name, price, category, Needed now?, store (Dollar Tree), brand and routine">
                        + Add restock item
                      </button>
                      <button type="button" className="shop-cat-btn" onClick={() => setShopDialog({ mode: 'new-category' })} title="Create a new Restock category">
                        + Category
                      </button>
                    </div>
                    {recurring ? (
                      <RestockBoard
                        table={recurring}
                        categories={restockCategories}
                        customCats={customRestockCats}
                        subOf={subOf}
                        onSub={setSub}
                        onSave={save}
                        onAddInCategory={cat => setShopDialog({ mode: 'add-restock', category: cat })}
                        onEditRow={row => setShopDialog({ mode: 'edit-restock', row })}
                        onRemoveCategory={removeRestockCat}
                        extra={r => [delRestock(r)]}
                      />
                    ) : <p className="mny-empty">The re-occurring list isn’t in the sheet snapshot.</p>}
                  </Section>
                </div>
                <div id="shop-buy" className="shop-lane-wrap">
                  <Section tone="shop" className="shop-lane is-buy" title="To buy" figure={money(buyCost) || '$0'} figureLabel="planned">
                    <div className="shop-trigger-bar">
                      <BuyQuick placeholder="+ Add item to buy…" label="Add an item to buy" onAdd={item => quickAdd('buy', item)} onDetails={item => setShopDialog({ mode: 'add-buy', kind: 'buy', item })} />
                    </div>
                    {tpOpen.length || neededList?.rows.length ? (
                      <ul className="shop-list">
                        {tp && tpCols ? tpOpen.map(r => (
                          <ShopRow
                            key={`tp${r[0].r}`}
                            row={r}
                            cols={tpCols}
                            onSave={save}
                            list="To purchase"
                            onEdit={() => setShopDialog({ mode: 'edit-sheet-buy', row: r, table: tp, cols: tpCols, list: 'To purchase' })}
                            extra={[delItem(r)]}
                          />
                        )) : null}
                        {neededList && needCols ? neededList.rows.map(r => (
                          <ShopRow
                            key={`nd${r[0].r}`}
                            row={r}
                            cols={needCols}
                            onSave={save}
                            list="Needed"
                            onEdit={() => setShopDialog({ mode: 'edit-sheet-buy', row: r, table: neededList, cols: needCols, list: 'Needed' })}
                            extra={[moveItem(r, model.wants, 'Wants', 'wants'), delNeeded(r)]}
                          />
                        )) : null}
                      </ul>
                    ) : !wishBuy.length ? (
                      <p className="mny-empty">Nothing to buy yet — type one above to add it.</p>
                    ) : null}
                    <WishList kind="buy" items={wishes.buy} hideInput onOpenItem={f => setShopDialog({ mode: 'edit-lh-buy', finding: f })} />
                    {taskBuys.open.length ? (
                      <div className="shop-sub-block">
                        <div className="shop-subhead"><b>For tasks</b><span>{taskBuys.open.length} open</span></div>
                        <TaskPurchaseList items={taskBuys.open} />
                      </div>
                    ) : null}
                    <Fold title="Groceries (Body › Food)" meta="shared food list">
                      <GroceryNeedsBlock />
                    </Fold>
                  </Section>
                </div>
                <div id="shop-want" className="shop-lane-wrap">
                  <Section tone="shop" className="shop-lane is-want" title="Wants" figure={String(wantCount)} figureLabel="open">
                    <div className="shop-trigger-bar">
                      <BuyQuick placeholder="+ Add want…" label="Add a want" onAdd={item => quickAdd('want', item)} onDetails={item => setShopDialog({ mode: 'add-buy', kind: 'want', item })} />
                    </div>
                    {wantList && wantCols && wantList.rows.length ? (
                      <ul className="shop-list">
                        {shownGroups.map(g => {
                          const gr = groupRows(g);
                          return (
                            <WantGroupRow
                              key={g.id}
                              group={g}
                              count={gr.length}
                              total={gr.reduce((s, r) => s + shopAmount(r, wantCols.amt), 0)}
                              priced={gr.filter(r => shopAmount(r, wantCols.amt) > 0).length}
                              onOpen={() => setWantGroupOpen(g.id)}
                            />
                          );
                        })}
                        {looseWants.map(r => (
                          <ShopRow
                            key={`wn${r[0].r}`}
                            row={r}
                            cols={wantCols}
                            onSave={save}
                            list="Wants"
                            onEdit={() => setShopDialog({ mode: 'edit-sheet-buy', row: r, table: wantList, cols: wantCols, list: 'Wants' })}
                            extra={[...groupMenu(r), moveItem(r, model.restockNeeded, 'To buy', 'needed'), delWant(r)]}
                          />
                        ))}
                      </ul>
                    ) : !wishWant.length ? (
                      <p className="mny-empty">No wants listed yet — type one above to add one.</p>
                    ) : null}
                    <WishList kind="want" items={wishes.want} hideInput onOpenItem={f => setShopDialog({ mode: 'edit-lh-buy', finding: f })} />
                    {/* Needs: the same kind of list, under Wants. Anything here or in Wants can move into To buy. */}
                    <div className="shop-sub-block shop-needs">
                      <div className="shop-subhead">
                        <b>Needs</b>
                        <span>{needCount ? `${needCount} open${needCost ? ` · ${money(needCost)}+` : ''}` : 'none yet'}</span>
                      </div>
                      <BuyQuick placeholder="+ Add need…" label="Add a need" onAdd={item => quickAdd('need', item)} onDetails={item => setShopDialog({ mode: 'add-buy', kind: 'need', item })} />
                      <WishList kind="need" items={wishes.need} hideInput onOpenItem={f => setShopDialog({ mode: 'edit-lh-buy', finding: f })} />
                    </div>
                  </Section>
                </div>
              </div>
              <div id="shop-bought">
                <Fold title="Bought" meta={`${boughtCount} crossed off · tap a circle to un-cross`}>
                  <ul className="shop-list is-bought">
                    {tp && tpCols ? tpBought.map(r => <ShopRow key={`tpb${r[0].r}`} row={r} cols={tpCols} onSave={save} list="To purchase" onEdit={() => setShopDialog({ mode: 'edit-sheet-buy', row: r, table: tp, cols: tpCols, list: 'To purchase' })} extra={[delItem(r)]} />) : null}
                    {bought && wantCols ? bought.rows.map(r => <ShopRow key={`b${r[0].r}`} row={r} cols={wantCols} onSave={save} list="Bought" onEdit={() => setShopDialog({ mode: 'edit-sheet-buy', row: r, table: bought, cols: wantCols, list: 'Bought' })} extra={[delNeeded(r), delWant(r)]} />) : null}
                  </ul>
                  {taskBuys.bought.length ? <TaskPurchaseList items={taskBuys.bought} /> : null}
                </Fold>
              </div>
              {openGroup && wantCols && wantList ? (
                <WantGroupPop
                  key={openGroup.id}
                  group={openGroup}
                  groups={wantGroups}
                  rows={groupRows(openGroup)}
                  cols={wantCols}
                  onSave={save}
                  onEditRow={r => { setWantGroupOpen(null); setShopDialog({ mode: 'edit-sheet-buy', row: r, table: wantList, cols: wantCols, list: 'Wants' }); }}
                  rowExtra={r => [...groupMenu(r), moveItem(r, model.restockNeeded, 'To buy', 'needed'), delWant(r)]}
                  onClose={() => setWantGroupOpen(null)}
                />
              ) : null}
              {shopDialog ? (
                <ShopPopOut
                  key={JSON.stringify([shopDialog.mode, 'category' in shopDialog ? shopDialog.category : '', 'item' in shopDialog ? shopDialog.item : '', 'kind' in shopDialog ? shopDialog.kind : '', 'row' in shopDialog ? shopDialog.row[0]?.r : '', 'finding' in shopDialog ? shopDialog.finding.key : ''])}
                  state={shopDialog}
                  model={model}
                  categories={restockCategories}
                  subLabels={[...new Set(Object.values(subs))]}
                  onAddCategory={addRestockCat}
                  onAddToSheet={addSheetRow}
                  subOf={subOf}
                  onSub={setSub}
                  onSave={save}
                  onClose={() => setShopDialog(null)}
                />
              ) : null}
            </div>
          );
        })() : null}

        {tab === 'save' ? (
          <div className="mny-cols">
            <Section tone="save" title="Savings" hint="Values are still right; the planner’s dates are older." href={link('🌟 CC/Savings Planner')}>
              {model.savings ? <SheetTable table={{ ...model.savings, header: ['Fund', ...model.savings.header.slice(1)] }} onSave={save} /> : null}
            </Section>
            <Section tone="save" title="Move estimate" href={link('Move Sav /COG Estimate')}>
              {model.move.map((t, i) => (
                <Fold key={t.key} title={t.title} meta={`${t.rows.length}`} open={i === 0}>
                  <SheetTable table={t} onSave={save} />
                </Fold>
              ))}
            </Section>
          </div>
        ) : null}
      </div>

      {model.missing.length ? (
        <p className="money-missing">
          Couldn’t find these headings in the sheet (renamed or moved?): {model.missing.join(', ')}. Everything else still shows.
        </p>
      ) : null}
      <p className="money-foot">Every change from Life Hub is logged on the sheet’s “Life Hub edits” tab.</p>
    </div>
      {panel?.type === 'line' ? (
        <LinePanel key={panel.id} id={panel.id} allDues={[...dues, ...monthDues]} paidAt={paidAt} due={[...dues, ...monthDues].find(x => x.key === panel.id)} book={book} model={model} onSave={save} onPaid={onPaid} onBack={panel.back ? () => setPanel(panel.back!) : undefined} onClose={() => setPanel(null)} />
      ) : panel?.type === 'acct' ? (
        <AccountPanel key={panel.id} name={panel.id} book={book} model={model} onSave={save} onBack={panel.back ? () => setPanel(panel.back!) : undefined} onClose={() => setPanel(null)} />
      ) : panel?.type === 'card' ? (
        <CardPanel key={panel.id} name={panel.id} model={model} dues={[...dues, ...monthDues]} monthDues={monthDues} paidAt={paidAt} onPaid={onPaid} onBack={panel.back ? () => setPanel(panel.back!) : undefined} onClose={() => setPanel(null)} />
      ) : panel?.type === 'loan' ? (
        <LoanPanel key={panel.id} name={panel.id} model={model} dues={[...dues, ...monthDues]} monthDues={monthDues} paidAt={paidAt} onPaid={onPaid} onBack={panel.back ? () => setPanel(panel.back!) : undefined} onClose={() => setPanel(null)} />
      ) : panel?.type === 'asset' ? (
        <AssetPanel key={panel.id} id={panel.id as AssetId} model={model} dues={dues} monthDues={monthDues} paidAt={paidAt} onPaid={onPaid} onBack={panel.back ? () => setPanel(panel.back!) : undefined} onClose={() => setPanel(null)} />
      ) : panel?.type === 'sub' ? (
        <SubPanel key={panel.id} name={panel.id} model={model} dues={detailDues} paidAt={paidAt} onPaid={onPaid} onBack={panel.back ? () => setPanel(panel.back!) : undefined} onClose={() => setPanel(null)} />
      ) : panel?.type === 'paylater' ? (
        <PayLaterPanel key={panel.id} provider={panel.id} model={model} paidAt={paidAt} onBack={panel.back ? () => setPanel(panel.back!) : undefined} onClose={() => setPanel(null)} />
      ) : panel?.type === 'item' ? (
        <ItemPanel key={panel.id} id={panel.id} dues={detailDues} model={model} paidAt={paidAt} onPaid={onPaid} onBack={panel.back ? () => setPanel(panel.back!) : undefined} onClose={() => setPanel(null)} />
      ) : null}
    </SheetQueueCtx.Provider>
    </MoneyPanelCtx.Provider>
    </FoldScopeCtx.Provider>
    </PaneHeadContext.Provider>
  );
}

/** Open a bill's own pop-out (card / subscription / loan / item) from anywhere, e.g. the Daily Brief. */
export const OPEN_MONEY_DUE_EVENT = 'lifehub:open-money-due';
export const openMoneyDue = (key: string) => window.dispatchEvent(new CustomEvent(OPEN_MONEY_DUE_EVENT, { detail: key }));

/** The Money page's pop-outs, outside the Money page. Balancing-sheet lines open as the plain item panel. */
export function MoneyPanelHost({ model, dues, monthDues, paidAt, onPaid }: { model: MoneyModel | null; dues: BillDue[]; monthDues: BillDue[]; paidAt: Record<string, string>; onPaid: (d: BillDue) => void }) {
  const { get: metaGet } = useMoneyMeta();
  const [panel, setPanel] = useState<PanelState | null>(null);
  const all = useMemo(() => [...dues, ...monthDues], [dues, monthDues]);
  useEffect(() => {
    const on = (e: Event) => {
      const key = String((e as CustomEvent).detail);
      const d = all.find(x => x.key === key);
      let ent = d && model ? entityOfDue(d, model, monthDues, metaGet) : undefined;
      // An overdue payment opens as itself when its card / loan / subscription shows another one (November's Toyota
      // while the loan is on December), so Mark paid never lands on the wrong month.
      if (d && ent && model && isOverdue(d)) {
        const shows = ent.type === 'loan' ? loanRows(model, monthDues, metaGet).find(r => r.name === ent!.id)?.due
          : ent.type === 'card' ? cardRows(model, monthDues, metaGet).find(r => r.name === ent!.id)?.due
          : subPayments(ent.id, all).mine;
        if (shows?.key !== d.key) ent = undefined;
      }
      setPanel({ type: ent ? ent.type : 'item', id: ent ? ent.id : key });
    };
    window.addEventListener(OPEN_MONEY_DUE_EVENT, on);
    return () => window.removeEventListener(OPEN_MONEY_DUE_EVENT, on);
  }, [all, model, monthDues, metaGet]);
  const api = useMemo(
    () => ({
      openLine: (key: string) => setPanel(cur => ({ type: 'item' as const, id: key, back: cur || undefined })),
      openAccount: () => {},
      openCard: (name: string) => setPanel(cur => ({ type: 'card' as const, id: name, back: cur || undefined })),
      openItem: (key: string) => setPanel(cur => ({ type: 'item' as const, id: key, back: cur || undefined })),
      openLoan: (name: string) => setPanel(cur => ({ type: 'loan' as const, id: name, back: cur || undefined })),
      openAsset: (id: string) => setPanel(cur => ({ type: 'asset' as const, id, back: cur || undefined })),
      openSub: (name: string) => setPanel(cur => ({ type: 'sub' as const, id: name, back: cur || undefined })),
      openDue: (key: string) => setPanel(cur => ({ type: 'item' as const, id: key, back: cur || undefined })),
      has: () => false,
    }),
    [],
  );
  if (!panel || !model || typeof document === 'undefined') return null;
  const back = panel.back ? () => setPanel(panel.back!) : undefined;
  const close = () => setPanel(null);
  const host = document.querySelector('.sk-app') || document.body;
  return createPortal(
    <MoneyPanelCtx.Provider value={api}>
      {panel.type === 'card' ? (
        <CardPanel key={panel.id} name={panel.id} model={model} dues={all} monthDues={monthDues} paidAt={paidAt} onPaid={onPaid} onBack={back} onClose={close} />
      ) : panel.type === 'loan' ? (
        <LoanPanel key={panel.id} name={panel.id} model={model} dues={all} monthDues={monthDues} paidAt={paidAt} onPaid={onPaid} onBack={back} onClose={close} />
      ) : panel.type === 'asset' ? (
        <AssetPanel key={panel.id} id={panel.id as AssetId} model={model} dues={dues} monthDues={monthDues} paidAt={paidAt} onPaid={onPaid} onBack={back} onClose={close} />
      ) : panel.type === 'sub' ? (
        <SubPanel key={panel.id} name={panel.id} model={model} dues={all} paidAt={paidAt} onPaid={onPaid} onBack={back} onClose={close} />
      ) : (
        <ItemPanel key={panel.id} id={panel.id} dues={all} model={model} paidAt={paidAt} onPaid={onPaid} onBack={back} onClose={close} />
      )}
    </MoneyPanelCtx.Provider>,
    host,
  );
}
