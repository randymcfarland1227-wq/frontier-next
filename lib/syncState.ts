/**
 * Cloud-backup state shape + merge. Pure (no DOM, no storage) so the Worker and the
 * browser run the exact same merge. Merges only ever combine — nothing is dropped.
 */

import type { CompletionEntry, CompletionLedger } from './completions';
import type { Capture } from './captures';
import { isRetiredSelfId, type SelfItem } from './adapters/self';
import type { GoalLink } from './goals';
import type { Plan } from './plans';
import type { LifeSub } from './lifeSubs';
import type { ExtraCard } from './extraCards';
import type { Incoming } from './incoming';
import type { PayPlan } from './payPlans';
import { mergeCandle, normalizeCandle, type CandleBundle } from './candleSync';

export type LocalGoalLinks = { added: GoalLink[]; removed: string[] };

export type BalanceSettingsState = { paces: Record<string, number>; updatedAt: string };

export type SyncedState = {
  completions: CompletionLedger;
  captures: Capture[];
  self: SelfItem[];
  goalLinks: LocalGoalLinks;
  /** Balance paces from the settings gear; newest edit wins */
  balance: BalanceSettingsState;
  /** day → bucket → available work that day; merges keep the larger count */
  availability: Record<string, Record<string, number>>;
  /** Red / yellow / green on featured items: "source::id" → level; newest change wins */
  levels: Record<string, { level: string | null; at: string }>;
  /** Stars kept in Life Hub (TickTick): "source::id" → starred; newest change wins */
  stars: Record<string, { starred: boolean; at: string }>;
  /** Task sorting rules: "source::t:name" → bucket / goal; newest change wins */
  rules: Record<string, { area?: string | null; goal?: string | null; at: string }>;
  /** Priority workstation: "source:id" → lane + order; newest change per task wins */
  priority: Record<string, { lane: string | null; order: number; at: string }>;
  /** Uploaded site pictures: source → small data-URL image; newest change wins */
  icons: Record<string, { src: string | null; at: string }>;
  /** Maybe-plans (Schedule): union by id, newest edit wins; never deleted, only answered/dropped */
  plans: Plan[];
  /** Money page payment plans: union by id, newest edit wins */
  payPlans: PayPlan[];
  /** Schedule "Events" list: event id → shown ('event') or hidden ('hide'); newest change wins */
  eventMarks: Record<string, { mark: string | null; at: string }>;
  /** Task type labels: "source::id" → label ("Items to buy"); newest change wins */
  tags: Record<string, { tag: string | null; at: string }>;
  /** Items removed from Life Hub without counting as done: "source::id" → 'hide' / null; newest change wins */
  hidden: Record<string, { mark: string | null; at: string }>;
  /** Peculiar Command Center's studio data (same-origin localStorage bundle); newest change wins */
  candle: CandleBundle;
  /** Bill changes per due (skip / move / amount / note); newest change wins */
  billEdits: Record<string, { skip?: boolean; moveTo?: string; amount?: number; note?: string; nonCritical?: boolean; priority?: boolean; payBy?: string; at: string }>;
  /** Subscriptions added on Life Hub: union by id, newest edit wins (removed = flagged, never deleted) */
  subs: LifeSub[];
  extraCards: ExtraCard[];
  /** Incoming funds logged on Life Hub: union by id, newest edit wins */
  incoming: Incoming[];
  /** Role Hub certs / portfolio ideas marked Active on Life Hub: id → 'active' / null; newest change wins */
  roleActive: Record<string, { mark: string | null; at: string }>;
  /** A bill's new day every month (kind:name → day, from month); newest change wins */
  billDays: Record<string, { day: number | null; from: string; at: string; amount?: number; amountFrom?: string; rename?: string; displayName?: string }>;
  /** Goals marked active / passive (goal id → mode / null = Flow's suggestion); newest change wins */
  goalModes: Record<string, { mode: string | null; at: string }>;
  /** Balancing sheet picks: payment / incoming key → 'in' / null; newest change wins */
  balancePicks: Record<string, { mark: string | null; acct?: string; at: string }>;
  /** Money details the sheet has no column for (lib/moneyMeta.ts); newest change per key wins */
  moneyMeta: Record<string, { at: string } & Record<string, unknown>>;
  /** Outstanding lines marked complete (lib/owedComplete.ts); an undo keeps `gone: true` so it syncs; newest change wins */
  owedDone: Record<string, { at: string; month?: string; gone?: boolean }>;
  /** Focus cards (Daily Rhythm, Short-term, ongoing goals): "<list>::<id>" → card (null = deleted); newest change wins (lib/focusSync.ts) */
  focus: Record<string, { entry: Record<string, unknown> | null; at: string }>;
  /** Site lists (tasks grouped inside one site): id → list, `gone` = deleted; newest change wins (lib/siteLists.ts) */
  siteLists: Record<string, { at: string } & Record<string, unknown>>;
  /** Finance group log entries: id → entry, `gone` = deleted; newest wins (lib/groupLog.ts) */
  groupLog: Record<string, { at: string } & Record<string, unknown>>;
  /** Finance findings: amount found, payment plan + details, hand-typed money items; newest wins (lib/finFindings.ts) */
  findings: Record<string, { at: string } & Record<string, unknown>>;
  /** Packages coming in / going out, with tracking (lib/packages.ts); newest wins per id */
  packages: Record<string, { at: string } & Record<string, unknown>>;
  /** Dashboard meal log: one record per meal (day, name, P / C / F / kcal); removing leaves `gone`; newest wins per id */
  meals: Record<string, { at: string } & Record<string, unknown>>;
  /** Research pop-outs on purchases / to-dos (notes, options, links, prices); newest wins per item (lib/research.ts) */
  research: Record<string, { at: string } & Record<string, unknown>>;
  /** Today › Worksheet documents (title + rich text); newest wins per sheet, deletes are tombstones (lib/worksheets.ts) */
  worksheets: Record<string, { at: string } & Record<string, unknown>>;
  /** Money › Ledger › Forecaster: base income, placements, solve charts, planned advances (lib/forecaster.ts); newest wins per key */
  forecast: Record<string, { at: string } & Record<string, unknown>>;
  /** Why › Being: reflection items + their dated entries; newest wins per key, deletes keep `gone` (lib/being.ts) */
  being: Record<string, { at: string } & Record<string, unknown>>;
  /** Map board: island spots + notes, newest wins per key (lib/siteMap.ts) */
  siteMap: Record<string, { at: string } & Record<string, unknown>>;
  /** "Needs you" findings from the daily Life Hub check; newest wins per id, Done/Dismissed stay (lib/routineInbox.ts) */
  inbox: Record<string, { at: string } & Record<string, unknown>>;
};

/**
 * Before 2026-09-23 a task that merely disappeared from a source (rescheduled, filtered out,
 * regenerated) was logged as `via: 'origin-snapshot'`. Those were never real completions, so they
 * are dropped everywhere — browser, backup, and every device. Real source-reported completions
 * now use `via: 'origin-done'`. Role Hub's snapshot entries were always explicit applications.
 */
export function isRealCompletion(entry: CompletionEntry): boolean {
  return !(entry.via === 'origin-snapshot' && entry.source !== 'role');
}

function localDay(iso: string) {
  const d = new Date(iso);
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
}

/** Title identity for TickTick copies of one recurring task (same name, case/space-insensitive). */
export function tickTickTitleKey(title?: string) {
  return (title || '').toLowerCase().replace(/\s+/g, ' ').trim();
}

/**
 * Completing an overdue recurring task in TickTick creates one completed copy per missed date
 * (different ids, same title, done seconds apart). Count that task once per day: keep the
 * earliest entry per (title, local day). Deterministic, so every device and the Worker agree.
 */
export function collapseTickTickCopies(entries: Record<string, CompletionEntry>): Record<string, CompletionEntry> {
  const keep = new Map<string, [string, CompletionEntry]>();
  const out: Record<string, CompletionEntry> = {};
  for (const [key, e] of Object.entries(entries)) {
    const title = tickTickTitleKey(e.title);
    if (e.source !== 'ticktick' || !title) {
      out[key] = e;
      continue;
    }
    const group = `${title}|${localDay(e.completedAt)}`;
    const prev = keep.get(group);
    const earlier = !prev || e.completedAt < prev[1].completedAt || (e.completedAt === prev[1].completedAt && key < prev[0]);
    if (earlier) keep.set(group, [key, e]);
  }
  for (const [key, e] of keep.values()) out[key] = e;
  return out;
}

export function emptyState(): SyncedState {
  return {
    completions: { entries: {} },
    captures: [],
    self: [],
    goalLinks: { added: [], removed: [] },
    balance: { paces: {}, updatedAt: '' },
    availability: {},
    levels: {},
    stars: {},
    rules: {},
    priority: {},
    icons: {},
    plans: [],
    payPlans: [],
    eventMarks: {},
    tags: {},
    hidden: {},
    candle: { raw: null, at: '' },
    billEdits: {},
    subs: [],
    extraCards: [],
    incoming: [],
    roleActive: {},
    billDays: {},
    goalModes: {},
    balancePicks: {},
    moneyMeta: {},
    owedDone: {},
    focus: {},
    siteLists: {},
    groupLog: {},
    findings: {},
    packages: {},
    meals: {},
    research: {},
    worksheets: {},
    forecast: {},
    being: {},
    siteMap: {},
    inbox: {},
  };
}

/** Coerce anything (old payloads, partial JSON) into a full state. */
export function normalizeState(raw: unknown): SyncedState {
  const s = (raw && typeof raw === 'object' ? raw : {}) as Partial<SyncedState>;
  const rawEntries = s.completions && typeof s.completions === 'object' ? s.completions.entries : undefined;
  const entries = collapseTickTickCopies(
    Object.fromEntries(
      Object.entries(rawEntries && typeof rawEntries === 'object' ? rawEntries : {}).filter(([, e]) => e && isRealCompletion(e)),
    ),
  );
  return {
    completions: { entries },
    captures: Array.isArray(s.captures) ? s.captures : [],
    self: Array.isArray(s.self) ? s.self : [],
    goalLinks: {
      added: Array.isArray(s.goalLinks?.added) ? s.goalLinks.added : [],
      removed: Array.isArray(s.goalLinks?.removed) ? s.goalLinks.removed : [],
    },
    balance:
      s.balance && typeof s.balance === 'object' && s.balance.paces && typeof s.balance.paces === 'object'
        ? { paces: s.balance.paces, updatedAt: String(s.balance.updatedAt || '') }
        : { paces: {}, updatedAt: '' },
    availability: s.availability && typeof s.availability === 'object' ? s.availability : {},
    levels: s.levels && typeof s.levels === 'object' ? s.levels : {},
    stars: s.stars && typeof s.stars === 'object' ? s.stars : {},
    rules: s.rules && typeof s.rules === 'object' ? s.rules : {},
    priority: s.priority && typeof s.priority === 'object' ? s.priority : {},
    icons: s.icons && typeof s.icons === 'object' ? s.icons : {},
    plans: Array.isArray(s.plans) ? s.plans.filter(p => p && typeof p.id === 'string') : [],
    payPlans: Array.isArray(s.payPlans) ? s.payPlans.filter(p => p && typeof p.id === 'string') : [],
    eventMarks: s.eventMarks && typeof s.eventMarks === 'object' ? s.eventMarks : {},
    tags: s.tags && typeof s.tags === 'object' ? s.tags : {},
    hidden: s.hidden && typeof s.hidden === 'object' ? s.hidden : {},
    candle: normalizeCandle(s.candle),
    billEdits: s.billEdits && typeof s.billEdits === 'object' ? s.billEdits : {},
    subs: Array.isArray(s.subs) ? s.subs.filter(x => x && typeof x.id === 'string') : [],
    extraCards: Array.isArray(s.extraCards) ? s.extraCards.filter(x => x && typeof x.id === 'string') : [],
    incoming: Array.isArray(s.incoming) ? s.incoming.filter(x => x && typeof x.id === 'string') : [],
    roleActive: s.roleActive && typeof s.roleActive === 'object' ? s.roleActive : {},
    billDays: s.billDays && typeof s.billDays === 'object' ? s.billDays : {},
    goalModes: s.goalModes && typeof s.goalModes === 'object' ? s.goalModes : {},
    balancePicks: s.balancePicks && typeof s.balancePicks === 'object' ? s.balancePicks : {},
    moneyMeta: s.moneyMeta && typeof s.moneyMeta === 'object' ? s.moneyMeta : {},
    owedDone: s.owedDone && typeof s.owedDone === 'object' ? s.owedDone : {},
    focus: s.focus && typeof s.focus === 'object' ? s.focus : {},
    siteLists: s.siteLists && typeof s.siteLists === 'object' ? s.siteLists : {},
    groupLog: s.groupLog && typeof s.groupLog === 'object' ? s.groupLog : {},
    findings: s.findings && typeof s.findings === 'object' ? s.findings : {},
    packages: s.packages && typeof s.packages === 'object' ? s.packages : {},
    meals: s.meals && typeof s.meals === 'object' ? s.meals : {},
    research: s.research && typeof s.research === 'object' ? s.research : {},
    worksheets: s.worksheets && typeof s.worksheets === 'object' ? s.worksheets : {},
    forecast: s.forecast && typeof s.forecast === 'object' ? s.forecast : {},
    being: s.being && typeof s.being === 'object' ? s.being : {},
    siteMap: s.siteMap && typeof s.siteMap === 'object' ? s.siteMap : {},
    inbox: s.inbox && typeof s.inbox === 'object' ? s.inbox : {},
  };
}

function mergeAvailability(a: SyncedState['availability'], b: SyncedState['availability']) {
  const out: SyncedState['availability'] = {};
  for (const src of [a, b]) {
    for (const [day, row] of Object.entries(src)) {
      if (!row || typeof row !== 'object') continue;
      const cur = (out[day] = { ...(out[day] || {}) });
      for (const [area, n] of Object.entries(row)) {
        if (typeof n === 'number' && n > (cur[area] || 0)) cur[area] = n;
      }
    }
  }
  return out;
}

/** Newest change per key wins (levels, stars). */
function mergeLevels<T extends { at: string }>(a: Record<string, T>, b: Record<string, T>) {
  const out: Record<string, T> = { ...a };
  for (const [key, v] of Object.entries(b)) {
    if (v && typeof v.at === 'string' && (!out[key] || v.at > out[key].at)) out[key] = v;
  }
  return out;
}

function mergeEntry(a: CompletionEntry, b: CompletionEntry): CompletionEntry {
  const first = Date.parse(a.completedAt) <= Date.parse(b.completedAt) ? a : b;
  const other = first === a ? b : a;
  // Area: a hand-set area wins, then whichever copy was sorted under newer rules.
  const rank = (e: CompletionEntry) => (e.focusAreaId ? (e.focusManual ? 1e6 : (e.focusRules ?? 1)) : -1);
  const area = (other.focusUpdatedAt || '') !== (first.focusUpdatedAt || '')
    ? ((other.focusUpdatedAt || '') > (first.focusUpdatedAt || '') ? other : first)
    : rank(other) > rank(first) ? other : first;
  // Unchecked on one device: newest uncheck wins, unless it was completed again after that.
  const reopenedAt = [a.reopenedAt, b.reopenedAt].filter(Boolean).sort().pop();
  const latest = other.completedAt;
  return {
    ...first,
    ...(reopenedAt ? { reopenedAt } : {}),
    ...(reopenedAt && latest > reopenedAt ? { completedAt: latest } : {}),
    title: first.title ?? other.title,
    focusAreaId: area.focusAreaId,
    focusRules: area.focusRules,
    focusManual: area.focusManual,
    focusUpdatedAt: area.focusUpdatedAt,
  };
}

function stamp(item: { createdAt?: string; updatedAt?: string; reviewedAt?: string }): number {
  const t = Date.parse(item.updatedAt || item.reviewedAt || item.createdAt || '');
  return Number.isNaN(t) ? 0 : t;
}

/** Union by id; on conflict the most recently changed copy wins. Newest first. */
function mergeById<T extends { id: string; createdAt?: string }>(a: T[], b: T[]): T[] {
  const out = new Map<string, T>();
  for (const item of [...a, ...b]) {
    const prev = out.get(item.id);
    if (!prev || stamp(item) >= stamp(prev)) out.set(item.id, item);
  }
  return [...out.values()].sort((x, y) => String(y.createdAt || '').localeCompare(String(x.createdAt || '')));
}

export function mergeState(aRaw: unknown, bRaw: unknown): SyncedState {
  const a = normalizeState(aRaw);
  const b = normalizeState(bRaw);
  const entries: Record<string, CompletionEntry> = { ...a.completions.entries };
  for (const [key, entry] of Object.entries(b.completions.entries)) {
    entries[key] = entries[key] ? mergeEntry(entries[key], entry) : entry;
  }
  return {
    completions: { entries },
    captures: mergeById(a.captures, b.captures),
    self: mergeById(a.self, b.self).filter(x => !isRetiredSelfId(x.id)),
    goalLinks: {
      added: mergeById(a.goalLinks.added, b.goalLinks.added),
      removed: [...new Set([...a.goalLinks.removed, ...b.goalLinks.removed])],
    },
    balance: b.balance.updatedAt > a.balance.updatedAt ? b.balance : a.balance,
    availability: mergeAvailability(a.availability, b.availability),
    levels: mergeLevels(a.levels, b.levels),
    stars: mergeLevels(a.stars, b.stars),
    rules: mergeLevels(a.rules, b.rules),
    priority: mergeLevels(a.priority, b.priority),
    icons: mergeLevels(a.icons, b.icons),
    plans: mergeById(a.plans, b.plans),
    payPlans: mergeById(a.payPlans, b.payPlans),
    eventMarks: mergeLevels(a.eventMarks, b.eventMarks),
    tags: mergeLevels(a.tags, b.tags),
    hidden: mergeLevels(a.hidden, b.hidden),
    candle: mergeCandle(a.candle, b.candle),
    billEdits: mergeLevels(a.billEdits, b.billEdits),
    subs: mergeById(a.subs, b.subs),
    extraCards: mergeById(a.extraCards, b.extraCards),
    incoming: mergeById(a.incoming, b.incoming),
    roleActive: mergeLevels(a.roleActive, b.roleActive),
    billDays: mergeLevels(a.billDays, b.billDays),
    goalModes: mergeLevels(a.goalModes, b.goalModes),
    balancePicks: mergeLevels(a.balancePicks, b.balancePicks),
    moneyMeta: mergeLevels(a.moneyMeta, b.moneyMeta),
    owedDone: mergeLevels(a.owedDone, b.owedDone),
    focus: mergeLevels(a.focus, b.focus),
    siteLists: mergeLevels(a.siteLists, b.siteLists),
    groupLog: mergeLevels(a.groupLog, b.groupLog),
    findings: mergeLevels(a.findings, b.findings),
    packages: mergeLevels(a.packages, b.packages),
    meals: mergeLevels(a.meals, b.meals),
    research: mergeLevels(a.research, b.research),
    worksheets: mergeLevels(a.worksheets, b.worksheets),
    forecast: mergeLevels(a.forecast, b.forecast),
    being: mergeLevels(a.being, b.being),
    siteMap: mergeLevels(a.siteMap, b.siteMap),
    inbox: mergeLevels(a.inbox, b.inbox),
  };
}

export function stateCounts(s: SyncedState) {
  return {
    completions: Object.keys(s.completions.entries).length,
    captures: s.captures.length,
    self: s.self.length,
    links: s.goalLinks.added.length,
  };
}
