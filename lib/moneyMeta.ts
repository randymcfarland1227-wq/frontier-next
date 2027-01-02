/**
 * Money details the Radall sheet has no column for, typed in on Life Hub. One entry per key, newest
 * change wins (cloud-synced as `moneyMeta`). Nothing here is written to the sheet.
 *   card:<name>  → { apr, fee }                      APR % and extra monthly fee (Milestone, Indigo, Destiny)
 *   card:<name> / sub:<name> → { since }             when he got it (cards also: apr, fee, rule)
 *   loan:<name>  → { principal, paymentsLeft, closed, apr, since } loan terms; balance / min / due stay in the sheet
 *   sale:<id>    → { platform, name, amount, state, availOn } one eBay / Poshmark sale
 *   figures:picks → { picks }                 which cells the Update Figures tool lists (ids from UpdateFigures.tsx); none = every checking balance
 *   card:<name>  → { payX, payPlan, payTarget }     payoff models B and C inputs (CardPayoff.tsx)
 *   figs:<card>  → { sig, seenAt, first }           when a card's figures last changed (lib/cardFresh.ts)
 *   from:<src>   → { acct }                           which account or card pays a bill / sub / pay later
 *   note:<src>   → { note }                           Randy's note on a bill / sub / pay later (other saved cards, balance left)
 *   last4:<name> → { last4 }                          last 4 digits of a card or bank account (lib/moneyMethods.ts)
 *   decide:<sub> → { decide, name, hubId, markedOn, decidedOn, stopFrom, was }  Subscriptions › Deciding mark (lib/subDeciding.ts)
 *   agent:<task id> → { agentRun }                      Run agent on a repeating money check: when it was started, a pasted result (lib/agentTasks.ts)
 *   refresh:<id> → { refresh }                           one Fetching Refresh entry: a balance check's findings + changes (lib/refreshLog.ts)
 *   refresh-note:<entry id>-<rand> → { refreshNote }    background added to a saved Fetching Refresh entry
 *   habit-type:<habit id> → { habitType }               a habit's type in Daily Rhythm's Habits band (lib/habitTypes.ts)
 *   review:habit:<habit id> → { habitReview, name, note, markedOn, reviewLog }  a habit marked for review in one of the Why › Logs logs (lib/habitReview.ts)
 *   asset:<id>   → { value, valueAt, note, links, total, payment, bal, asOf, paymentsLeft, start, billKey }  Balances → Assets (lib/assets.ts)
 *   score:<id>   → { creditScore }                    one bureau's credit score on one day, typed in on Life Hub (lib/creditScores.ts)
 *   upd:<id>     → { billUpdate }                     one payment's news: due / paid / didn't go through, or another payment (lib/billUpdates.ts)
 *   ui:money-design → { moneyDesign }                 Money's Classic / New look switch (app/components/MoneyNew.tsx); unset = New
 *   restart:<id> → { payRestart }                     when a paused pay later plan starts charging again (lib/payLaterRestarts.ts)
 * A removed entry keeps `gone: true` so the removal syncs too.
 */

import { useEffect, useState } from 'react';
import { readSaved, writeSaved, STORAGE_KEYS } from './storage';

export type WantGroup = { id: string; name: string; items: string[]; note?: string };

export type MetaEntry = {
  at: string;
  gone?: boolean;
  apr?: number;
  fee?: number;
  /** Typed pay-off rule for a card ('pay in full every 1st') */
  rule?: string;
  principal?: number;
  paymentsLeft?: number;
  /** Balance left, typed on Life Hub (loans added here; the sheet's Bal cell wins for sheet loans) */
  bal?: number;
  /** Card due day each month (1–31) and minimum payment, typed on Life Hub for a sheet card with no due date */
  dueDay?: number;
  min?: number;
  closed?: boolean;
  /** When he started it (YYYY-MM-DD): card opened, subscription started, loan taken */
  since?: string;
  platform?: 'ebay' | 'posh';
  name?: string;
  amount?: number;
  state?: 'pend' | 'avail';
  availOn?: string;
  acct?: string;
  /** note:<src> → free text; last4:<name> → 4 digits */
  note?: string;
  last4?: string;
  /** Card payoff models (CardPayoff.tsx): B's fixed monthly amount, C's planned payments + target date */
  payX?: number;
  payPlan?: Array<{ date: string; amount: number }>;
  payTarget?: string;
  /** paid:<due key> → amount / name above, plus the due day and kind, recorded when Mark paid is tapped */
  paidDue?: string;
  paidKind?: string;
  /** Update Figures: chosen cell ids */
  picks?: string[];
  /** shop:restock-cats → custom Restock categories created on Life Hub */
  cats?: string[];
  /** shop:want-groups → Wants grouped on Life Hub (e.g. Handycam cords); items are metaName(item title) */
  wantGroups?: WantGroup[];
  /** agent:<occurrence id> → Run agent on a repeating money check (lib/agentTasks.ts) */
  agentRun?: import('./agentTasks').AgentRunMeta;
  /** refresh:<id> → one Fetching Refresh log entry (lib/refreshLog.ts); append-only, one key per check */
  refresh?: import('./refreshLog').RefreshEntry;
  /** refresh-note:<entry id>-<rand> → background added to a saved Fetching Refresh entry (append-only) */
  refreshNote?: { entry: string; background: string };
  /** shop:restock-subs → Restock sub-labels, one per item (metaName(item)), e.g. Self Care › Haircare; they set the order inside a category */
  subs?: Record<string, string>;
  /** figs:<card> → the card's figures signature and the sheet read that first showed them (lib/cardFresh.ts) */
  sig?: string;
  seenAt?: string;
  first?: boolean;
  /** asset:<id> (lib/assets.ts): car value + the day it was typed, linked Current liabilities line keys,
   *  total financed, monthly payment, the day bal / paymentsLeft were true, first payment month, paying bill's due-key prefix */
  value?: number;
  valueAt?: string;
  links?: string[];
  total?: number;
  payment?: number;
  asOf?: string;
  start?: string;
  billKey?: string;
  /** loanlog:<loan> (lib/loanLog.ts): payments and credits that moved a loan's balance, newest last */
  log?: LoanLogEntry[];
  /** decide:<sub> (lib/subDeciding.ts): the Deciding mark and its answer, the Life Hub sub it's on (if any),
   *  the day it was marked / answered, the month a cancel stops it from, and its status before a cancel */
  /** habit-type:<habit id> → the type Randy picked for a TickTick habit (lib/habitTypes.ts) */
  habitType?: string;
  decide?: 'open' | 'kept' | 'cancelled';
  hubId?: string;
  markedOn?: string;
  decidedOn?: string;
  stopFrom?: string;
  was?: 'active' | 'trial' | 'paused' | 'cancelled';
  /** review:habit:<habit id> (lib/habitReview.ts): marked for the weekly review; `name` = habit title, `note` = what to change */
  habitReview?: boolean;
  /** Which Why › Logs log the habit is reviewed in (a LOG_DEFS id); unset = picked by its habit type (lib/habitReview.ts reviewLogOf) */
  reviewLog?: string;
  /** score:<id> (lib/creditScores.ts): one bureau's credit score on one day, typed in by Randy */
  creditScore?: import('./creditScores').LoggedScore;
  /** upd:<id> (lib/billUpdates.ts): one payment's state from a payment pop-out (didn't go through, still due, another payment) */
  billUpdate?: import('./billUpdates').BillUpdate;
  /** ui:money-design (app/components/MoneyNew.tsx): which Money look is on; unset = the new one */
  moneyDesign?: 'classic' | 'new';
  /** restart:<id> (lib/payLaterRestarts.ts): one pay later plan's restart date, rhythm and source, added from a #plr= link */
  payRestart?: import('./payLaterRestarts').PlanRestart;
};

/** One change to a loan's balance logged on Life Hub: a payment marked Paid, or a credit / adjustment typed in the loan pop-out. */
export type LoanLogEntry = {
  id: string;
  /** Day it happened (YYYY-MM-DD) */
  date: string;
  kind: 'payment' | 'credit';
  /** How much it took off the balance */
  amount: number;
  note?: string;
  /** The bill's due key, for payments (so Undo Paid can put it back) */
  due?: string;
  /** Balance before / after, as written to the sheet */
  before?: number;
  after?: number;
  /** false when the sheet write failed (the balance didn't move there) */
  sheet?: boolean;
};
export type MoneyMeta = Record<string, MetaEntry>;

export const MONEY_META_EVENT = 'lifehub:money-meta';
/** Same loose key the sheet matching uses: lower case, letters and digits only. */
export const metaName = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');

export function loadMoneyMeta(): MoneyMeta {
  return readSaved<MoneyMeta>(STORAGE_KEYS.moneyMeta, {});
}

/** Change part of one entry; undefined / '' / NaN values clear that field. */
export function setMeta(key: string, patch: Partial<Omit<MetaEntry, 'at'>>) {
  const all = loadMoneyMeta();
  const next: MetaEntry = { ...(all[key] || {}), ...patch, at: new Date().toISOString() };
  for (const [k, v] of Object.entries(next)) {
    if (v === undefined || v === '' || (typeof v === 'number' && !Number.isFinite(v))) delete (next as Record<string, unknown>)[k];
  }
  if (!patch.gone) delete next.gone;
  all[key] = next;
  writeSaved(STORAGE_KEYS.moneyMeta, all);
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(MONEY_META_EVENT));
}

export function removeMeta(key: string) {
  setMeta(key, { gone: true });
}

export function useMoneyMeta(): { meta: MoneyMeta; get: (key: string) => MetaEntry | undefined } {
  const [meta, setState] = useState<MoneyMeta>(() => loadMoneyMeta());
  useEffect(() => {
    const reload = () => setState(loadMoneyMeta());
    window.addEventListener(MONEY_META_EVENT, reload);
    window.addEventListener('lifehub:synced', reload);
    return () => {
      window.removeEventListener(MONEY_META_EVENT, reload);
      window.removeEventListener('lifehub:synced', reload);
    };
  }, []);
  return { meta, get: (key: string) => (meta[key] && !meta[key].gone ? meta[key] : undefined) };
}

/** Interest for one month at this APR on this balance. */
export const monthlyCarry = (balance: number, apr?: number) => (apr === undefined ? undefined : Math.round(((balance * apr) / 100 / 12) * 100) / 100);
