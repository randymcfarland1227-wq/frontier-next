'use client';
import { useVentureProjects } from '../lib/ventureLists';
import { activePursuits } from '../lib/goalLinks';
import { PayLaterGroupHost } from './components/PayLaterGroup';
import { SelfProjectHost, useFocusListPins } from "./components/FocusSection";

import { removePeculiarUmbrellaLanes } from '../lib/peculiarUmbrellas';
import { seedLaunchPeculiar, seedMalikLock } from '../lib/launchPeculiar';
import { useCallback, useEffect, useMemo, useRef, useState, type SetStateAction } from 'react';
import type {
  FeaturedItem,
  FocusItem,
  SourceId,
  SourceSnapshot,
  SpaceId,
  TaskItem,
} from '../lib/types';
import { hideLedgerDone } from '../lib/completionSnapshots';
import { emptySnapshots, normalizeSourceId, sourceById, sources } from '../lib/sources';
import { readSaved, writeSaved, STORAGE_KEYS } from '../lib/storage';
import { applyHubStars, HUB_STAR_SOURCES, HUB_STARS_EVENT, loadHubStars, setHubStar } from '../lib/hubStars';
import { originAllowed, requestSnapshot, sendComplete, sendStar, updatedLabel } from '../lib/protocol';
import {
  addSelfItem,
  loadSelfItems,
  logSelfItem,
  selfSnapshotFrom,
  setSelfDue,
  toggleSelfComplete,
  toggleSelfStar,
  SELF_ITEMS_EVENT,
  type SelfItem,
} from '../lib/adapters/self';
import { makeDueSelfRepeats } from '../lib/selfRepeats';
import { tagOf, useTaskTags } from '../lib/taskTags';
import {
  CONNECTOR_SOURCE_IDS,
  fetchConnectorSnapshots,
  isConnectorSource,
  openConnectorOrigin,
} from '../lib/connectors';
import { metricsAfterLocalComplete } from '../lib/actionable';
import {
  completeTickTickTaskInBackground,
  isTickTickHabit,
  projectIdFromTask,
} from '../lib/ticktickComplete';
import { completeOverdueTickTick } from '../lib/ticktickCatchUp';
import { StickerShell } from './sticker/StickerShell';
import './sticker/sticker.css';
import './sticker/themes.css';
import './sticker/theme-deco-recolor.css';
import './sticker/theme-deco.css';
import './sticker/theme-liftoff-recolor.css';
import './sticker/theme-liftoff-shapes.css';
import './sticker/theme-liftoff.css';
import './sticker/theme-liftoff-system.css';
import './sticker/theme-magician-recolor.css';
import './sticker/theme-magician.css';
import './sticker/theme-camelot-recolor.css';
import './sticker/theme-camelot.css';
import './sticker/camelot-story.css';
import './sticker/smooth.css';
import { HomeView } from './components/HomeView';
import { useThemePack } from './components/ThemeScene';
import { SourceCard } from './components/SourceCard';
import { PAY_BILL_EVENT, UNPAY_BILL_EVENT, requestOpenDebt } from '../lib/finLinks';
import { LOAN_ADJUST_EVENT, addLoanLog, balanceEdit, loanLog, loanRowByName, loanRowOfDue, payHubLoan, removeLoanLog, unpayHubLoan, type LoanAdjust } from '../lib/loanLog';
import { SiteFocus } from './components/AssignedFocus';
import { SourceView } from './components/SourceView';
import { VoiceMemoList } from './components/VoiceMemoList';
import { FocusDrawer, useTodayListCount } from './components/FocusDrawer';
import { MapView } from './components/MapView';
import { SourceBridges } from './components/SourceBridges';
import {
  loadLedger,
  respectCompletionUndos,
  restoreReopenedSnapshots,
  reopenTaskSnapshot,
  observeReopenedSource,
  recordCompletion,
  computeStats,
  diffSnapshotCompletions,
  emptyStats,
  type CompletionLedger,
  saveLedger,
  reopenCompletion,
  type CompletionStats,
} from '../lib/completions';
import { addCapture, CAPTURES_EVENT, captureLinksOf, loadCaptures, markPromoted, setCaptureStatus, updateCapture, catchListOf, type Capture } from '../lib/captures';
import { CatchLists, catchPatch } from './components/CatchLists';
import { CapturesPanel } from './components/CapturesPanel';
import { REFRESH_EVENT, syncGoogleNow } from '../lib/syncNow';
import { applyFinanceSeed } from '../lib/financeSeed';
import { localDayKey, useDayKey } from '../lib/dayKey';
import { WhyPanel } from './components/WhyPanel';
import { AreaPicker } from './components/AreaPicker';
import { DECK, loadLanes, openTaskPanel, pinKey, unpin, updatePinDetails } from '../lib/priorityPins';
import { carryBillFollowUps } from '../lib/billFollowUps';
import { BillFollowUpPop } from './components/BillFollowUpPop';
import { MoneyWatchHost } from './components/MoneyAlerts';
import { PayLaterRestartsImport } from './components/PayLaterRestarts';
import { checkInTickTickHabit, getHabitSchedule, pullTickTickDone, unmarkTickTickHabit } from '../lib/ticktickDone';
import {
  bucketSuggestions,
  dayKey,
  loadBalanceSettings,
  recordAvailability,
  saveBalanceSettings,
  todayAvailability,
  type BalanceSettings,
  type HabitSchedule,
} from '../lib/energy';
import { BalanceStrip } from './components/BalanceStrip';
import { CenterView } from './components/CenterView';
import { completeRoleTask, pullRoleSnapshot, starRoleItem } from '../lib/roleFeed';
import { MUSIC_CHANGED_EVENT, pullMusicSnapshot, setMusicTaskDone } from '../lib/musicHub';
import { checkGmailStars, pullGmailSnapshot, unstarGmail } from '../lib/gmailFeed';
import { pullRadallSnapshot, remindersOnTime } from '../lib/radallFeed';
import { buildTickTickToday, fetchOpenTickTick } from '../lib/ticktickLive';
import { earnsNoCredit, isIgnoredItem, resolveFocusArea } from '../lib/focusAreas';

/** Sources where one bucket doesn't fit every item — ask on Done. */
const ASK_AREA_SOURCES: SourceId[] = ['gmail', 'outlook'];
import { consumeLocationHash, startCloudSync, SYNCED_EVENT } from '../lib/cloudSync';
import {
  addLink,
  goalOf,
  linkGoalIndex,
  loadGoals,
  loadSeedLinks,
  mergeLinks,
  removeLink,
  type GoalLink,
  type GoalsData,
} from '../lib/goals';
import { ruleFor, saveTaskRule, sourceRuleKey, taskRuleKey, useTaskRules } from '../lib/taskRules';
import { FlowSyncReview } from './components/FlowSyncReview';
import { WhyView } from './components/WhyView';
import { OPEN_REFLECTION_EVENT } from '../lib/reflections';
import { RhythmGrounding } from './components/DailyGrounding';
import { isHidden, loadHidden, moveSelfTask, restoreItem, useHiddenItems } from '../lib/siteMoves';
import { SiteListHost } from './components/SiteListDialog';
import { ResearchHost } from './components/ResearchPanel';
import { HabitReviewHost } from './components/HabitReview';
import { DebtPopHost } from './components/DebtPop';
import { applySiteLists, siteListForTask, withShippingLists, openSiteList, SiteListsContext, useSiteListStore } from '../lib/siteLists';
import { FOCUS_LIST_EVENT, moveFitnessToOngoing, ONGOING_KEY, readOngoingIds, seedOngoingGoals } from '../lib/ongoingGoals';
import { debtDues, owedOf, useDebtFile } from '../lib/debtFile';
import { withLaterShelf } from '../lib/scheduled';
import { addToBListShelf, useRoleActive, withRoleShelves, withSiteBList, withTaggedShelves } from '../lib/roleShelves';
import { LogsView } from './components/LogsView';
import { CompletionLog } from './components/CompletionLog';
import { offerCompletionLog, offerSelfCompletionLog } from '../lib/completionLogs';
import { UpdateNotice } from './components/UpdateNotice';
import { BackupGuard } from './components/BackupGuard';
import { TaskSorting } from './components/TaskSorting';
import { SiteIconSettings } from './components/SiteIconSettings';
import { NeedsSorting } from './components/NeedsSorting';
import { backfillFocusAreas, loadFocusAreas, type FocusAreaConfig } from '../lib/focusAreas';
import { billDues, fromDayKey, loadCachedSchedule, pullScheduleSnapshot, type BillDue, type CalTask, type ScheduleSnapshot } from '../lib/schedule';
import { lifeSubDues, useLifeSubs, withoutSheetTwins } from '../lib/lifeSubs';
import { hubCardDues, useExtraCards } from '../lib/extraCards';
import { FinanceTaskAdd } from './components/FinanceTaskAdd';
import { MoneyQuickAddHost } from './components/MoneyQuickAdd';
import { QuickAddHost } from './components/QuickAdd';
import type { SelfAddProps } from './components/SelfAddForm';
import { metaName, useMoneyMeta } from '../lib/moneyMeta';
import { payPlanDues, usePayPlans } from '../lib/payPlans';
import { findingPaymentDues, useFindings } from '../lib/finFindings';
import { linkedChildren, usePriorityPins } from '../lib/priorityPins';
import { titlesByKey, withLinkedShelves } from '../lib/linkedSubtasks';
import { focusPinItems } from '../lib/focusPins';
import { applyBillEdits, useBillEdits } from '../lib/billEdits';
import { applyCycleUpdates, billUpdateEntry, collectBillUpdates, crossedDues, resolveBillUpdates, type BillUpdate } from '../lib/billUpdates';
import { publishBillUpdates } from '../lib/billUpdatesShown';
import { useInboxStore } from '../lib/routineInbox';
import { isNotMinePaid, withoutNotMine } from '../lib/notMine';
import { cardUtilization, crossOffEdit, loadCachedMoney, moneyBillDues, parseMoney, pullMoneySnapshot, renameEdits, rowChangeEdits, type CellEdit, type MoneySnapshot } from '../lib/money';
import { useSheetSaves } from '../lib/sheetQueue';
import { lockNow } from '../lib/locks';
import { setSheetWriter } from './components/BillControls';
import { setMeta as setMoneyMetaEntry } from '../lib/moneyMeta';
import { copySheetRunsToRefresh } from '../lib/agentRefresh';
import { sameSnapshotContent } from '../lib/snapshotSame';
import { MoneyPage, MoneyPanelHost } from './components/MoneyPage';

const starterFocus: FocusItem[] = [
  { id: 1, text: 'Move one strong application forward', space: 'role', done: false },
  { id: 2, text: 'Prepare one item to list', space: 'resale', done: false },
  { id: 3, text: 'Capture one Self note', space: 'self', done: false },
];

function migrateSnapshots(raw: unknown): Record<SourceId, SourceSnapshot> {
  const base = emptySnapshots();
  if (!raw || typeof raw !== 'object') return base;
  const input = raw as Record<string, SourceSnapshot>;
  for (const [key, value] of Object.entries(input)) {
    const id = normalizeSourceId(key === 'search' ? 'search' : key);
    if (!id || !value) continue;
    base[id] = {
      source: id,
      metrics: value.metrics || {},
      featured: value.featured || [],
      tasks: value.tasks || [],
      refreshedAt: value.refreshedAt || '',
      ...(id === 'income' && Array.isArray(value.shelves) ? { shelves: value.shelves } : {}),
    };
  }
  return base;
}

function migrateFocus(raw: FocusItem[]): FocusItem[] {
  return raw.map(item => {
    const space = normalizeSourceId(String((item as FocusItem & { space: string }).space)) || 'self';
    return { ...item, space };
  });
}

function mergeConnectorSnapshots(
  current: Record<SourceId, SourceSnapshot>,
  incoming: Partial<Record<SourceId, SourceSnapshot>>,
): Record<SourceId, SourceSnapshot> {
  const next = { ...current };
  for (const id of CONNECTOR_SOURCE_IDS) {
    const snap = incoming[id];
    if (!snap) continue;
    // Role Hub and TickTick also arrive live; keep whichever is newer than the morning file.
    if ((id === 'role' || id === 'ticktick' || id === 'gmail' || id === 'radall') && Date.parse(current[id]?.refreshedAt || '') > Date.parse(snap.refreshedAt || '')) continue;
    // Always overwrite the four connector sources from network (do not wipe iframe sources).
    next[id] = {
      source: id,
      metrics: snap.metrics || {},
      featured: snap.featured || [],
      // Reminders / reference notes aren't tasks.
      tasks: (snap.tasks || []).filter(t => !isIgnoredItem(id, t.title)),
      refreshedAt: snap.refreshedAt || new Date().toISOString(),
    };
  }
  return next;
}

/** Titles compared the way the sheet sync matches them (case and spacing ignored). */
const sameTitle = (t: string) => t.toLowerCase().replace(/\s+/g, ' ').trim();

export function LifeHub() {
  const [active, setActive] = useState<SpaceId>(typeof window !== 'undefined' && window.location.hash === '#settings' ? 'settings' : 'home');
  const [focusOpen, setFocusOpen] = useState(false);
  const [focus, setFocus] = useState<FocusItem[]>(starterFocus);
  const [snapshots, saveSnapshots] = useState<Record<SourceId, SourceSnapshot>>(emptySnapshots);
  // Venture Lab pursuits → project cards, lists shared both ways (lib/ventureLists.ts).
  useVentureProjects(snapshots.income);
  const setSnapshots = useCallback((update: SetStateAction<Record<SourceId, SourceSnapshot>>) => {
    saveSnapshots(current => restoreReopenedSnapshots(hideLedgerDone(typeof update === 'function' ? update(current) : update, loadLedger())));
  }, []);
  const [selfItems, setSelfItems] = useState<SelfItem[]>([]);
  const [ready, setReady] = useState(false);
  const [connectorSyncing, setConnectorSyncing] = useState(false);
  const [theme, setTheme] = useState<'light' | 'dark'>('dark');
  // The Magician keeps its deep cards in day mode too; only its backdrop changes to the garden (Randy 2026-12-30).
  // The Sword in the Stone does the same: its glass stays deep by day, and only its sky turns to the dawn photo.
  const themePackNow = useThemePack();
  const magician = themePackNow === 'magician' || themePackNow === 'camelot';
  const [ledger, saveLedgerState] = useState<CompletionLedger>({ entries: {} });
  // A refresh queued before Undo must not put its old completion list back on screen.
  const setLedger = useCallback((next: CompletionLedger) => {
    saveLedgerState(() => respectCompletionUndos(next));
  }, []);
  // Google Calendar + Finances bills (private, via the Worker); last good copy kept offline.
  const [schedule, setSchedule] = useState<ScheduleSnapshot | null>(() => loadCachedSchedule());
  // Radall sheet money tabs (private, via the Worker) — Money page + money on the calendar.
  // Sheet saves go through a queue (lib/sheetQueue.ts): a change shows at once, the sheet answers behind it.
  const [cachedMoney] = useState<MoneySnapshot | null>(() => loadCachedMoney());
  const sheet = useSheetSaves(cachedMoney);
  const moneySnap = sheet.snap;
  // Payment updates (lib/billUpdates.ts): news on one payment from a pop-out or the daily update's inbox items.
  const { meta: updatesMeta } = useMoneyMeta();
  const inboxStore = useInboxStore();
  const billUpdatesSig = JSON.stringify(collectBillUpdates(updatesMeta, inboxStore));
  const billUpdates = useMemo(() => JSON.parse(billUpdatesSig) as BillUpdate[], [billUpdatesSig]);
  // A crossed-out More Cards row (Atlas) with an update for its next statement shows as that statement, open.
  const moneyModel = useMemo(() => applyCycleUpdates(moneySnap ? parseMoney(moneySnap) : null, billUpdates), [moneySnap, billUpdates]);
  // Run agent results in the money sheet also land in Money › Summary › Fetching Refresh (lib/agentRefresh.ts).
  useEffect(() => {
    copySheetRunsToRefresh(moneySnap);
  }, [moneySnap]);
  // Paid on Life Hub: logged here (synced), and a sheet row is crossed off in the sheet too.
  // Focus-card bill rows (and anything else) can ask to mark a bill paid: lib/finLinks requestPayBill.
  const payBillRef = useRef<(key: string) => void>(() => {});
  useEffect(() => {
    const on = (e: Event) => payBillRef.current(String((e as CustomEvent).detail || ''));
    window.addEventListener(PAY_BILL_EVENT, on);
    return () => window.removeEventListener(PAY_BILL_EVENT, on);
  }, []);
  // A loan's balance (Fortiva, Nelnet…) moves in the sheet's Bal cell when its payment is marked Paid or a credit is logged.
  const moveLoan = (row: NonNullable<ReturnType<typeof loanRowOfDue>>, amount: number, entry: { kind: 'payment' | 'credit'; date: string; note?: string; due?: string }, also: CellEdit[] = []) => {
    const loan = row[0].text.trim();
    const id = entry.due ? `pay:${entry.due}` : `credit:${Date.now().toString(36)}`;
    const ed = balanceEdit(row, amount);
    if (!ed) {
      addLoanLog(loan, { id, amount, ...entry, sheet: false });
      if (also.length) void sheet.save(also);
      return;
    }
    addLoanLog(loan, { id, amount, ...entry, before: ed.before, after: ed.after });
    // One write with the row's cross-off (if any), so the snapshot that comes back has both.
    void sheet.save([...also, ed.edit], { wait: true }).then(res => {
      if (!res.ok || res.results.some(r => !r.ok)) {
        addLoanLog(loan, { id, amount, ...entry, before: ed.before, after: ed.after, sheet: false });
        console.warn('Loan balance write failed', loan, res.error || res.results);
      }
    });
  };
  // Which payments an update set (filled in below, once they're worked out).
  const billUpdateByKeyRef = useRef<Record<string, BillUpdate>>({});
  const payBill = (due: BillDue) => {
    setLedger(recordCompletion('radall', due.key, { title: `Paid ${due.bill.name}`, via: 'hub' }));
    // An update had it as due / didn't go through: this Paid tap is newer news, so it wins (lib/billUpdates.ts).
    const upd = billUpdateByKeyRef.current[due.key];
    if (upd && upd.status !== 'paid') {
      const { key, patch } = billUpdateEntry(due, 'paid');
      setMoneyMetaEntry(key, patch);
    }
    // Open subtasks on its Doing now pay task (e.g. a goodwill letter) carry on as their own tasks.
    const followUps = carryBillFollowUps(due.key, due.bill.name);
    if (followUps) syncSelf(followUps);
    // A letter's pay-by bill: mark the letter paid in Current liabilities too.
    if (due.key.startsWith('money:debt:')) void debts.setMark(due.key.slice(11, due.key.lastIndexOf(':')), { status: 'paid', note: 'Paid on Life Hub', at: new Date().toISOString() });

    // Keep what was paid, so the pop-outs' history can show last time's amount after the row is gone.
    if (due.bill.amount !== undefined) setMoneyMetaEntry(`paid:${due.key}`, { amount: due.bill.amount, name: due.bill.origName ?? due.bill.name, paidKind: due.bill.kind || 'bill', paidDue: due.orig || due.due });
    const edit = crossOffEdit(moneyModel?.items.find(i => i.id === due.key));
    const loanRow = moneyModel ? loanRowOfDue(moneyModel, due) : undefined;
    if (loanRow && due.bill.amount && !loanLog(loanRow[0].text).some(e => e.due === due.key)) {
      moveLoan(loanRow, due.bill.amount, { kind: 'payment', date: localDayKey(), due: due.key }, edit ? [edit] : []);
      return;
    }
    // A loan added on Life Hub: its balance lives in moneyMeta, so the payment comes off there.
    payHubLoan(due.key, due.bill.amount, localDayKey(), new Set((moneyModel?.creditAccounts?.rows || []).map(r => metaName(r[0]?.text || '')).filter(Boolean)));
    if (!edit) return;
    void sheet.save([edit], { wait: true }).then(res => {
      if (!res.ok || res.results.some(r => !r.ok)) console.warn('Sheet cross-off failed', due.bill.name, res.error || res.results);
    });
  };
  // Credits / adjustments typed in a loan pop-out (lib/loanLog requestLoanAdjust).
  const loanAdjustRef = useRef<(d: LoanAdjust) => void>(() => {});
  useEffect(() => {
    loanAdjustRef.current = (d: LoanAdjust) => {
      const row = moneyModel ? loanRowByName(moneyModel, d.loan) : undefined;
      if (row && d.amount) moveLoan(row, d.amount, { kind: 'credit', date: d.date, note: d.note });
    };
  });
  useEffect(() => {
    const on = (e: Event) => loanAdjustRef.current((e as CustomEvent).detail as LoanAdjust);
    window.addEventListener(LOAN_ADJUST_EVENT, on);
    return () => window.removeEventListener(LOAN_ADJUST_EVENT, on);
  }, []);
  // Undo a Paid mark (Money month overview): reopen the ledger entry and un-cross the sheet row,
  // so a payment whose day has passed goes back to Overdue.
  const unpayBillRef = useRef<(key: string) => void>(() => {});
  useEffect(() => {
    const on = (e: Event) => unpayBillRef.current(String((e as CustomEvent).detail || ''));
    window.addEventListener(UNPAY_BILL_EVENT, on);
    return () => window.removeEventListener(UNPAY_BILL_EVENT, on);
  }, []);
  useEffect(() => {
    unpayBillRef.current = (key: string) => {
      if (!key) return;
      setLedger(reopenCompletion('radall', key));
      unpayHubLoan(key);
      // An update had marked it paid: a newer "still due" from this tap undoes that too (lib/billUpdates.ts).
      const upd = billUpdateByKeyRef.current[key];
      if (upd?.status === 'paid') setMoneyMetaEntry(`upd:${key}`, { billUpdate: { ...upd, id: `upd:${key}`, status: 'due', onKey: key, source: 'hub', at: new Date().toISOString() } });
      // Undo a loan payment: put its amount back on the balance and drop the log line.
      const loanRow = moneyModel?.creditAccounts?.rows.find(r => r[0]?.text.trim() && loanLog(r[0].text).some(e => e.due === key && e.kind === 'payment'));
      const logged = loanRow ? loanLog(loanRow[0].text).find(e => e.due === key) : undefined;
      if (loanRow && logged) {
        removeLoanLog(loanRow[0].text, logged.id);
        const ed = logged.sheet === false ? undefined : balanceEdit(loanRow, -logged.amount);
        if (ed) void sheet.save([ed.edit]);
      }
      // A subscription's month is projected from its one sheet row, so that row is the one to un-cross.
      const prefix = key.startsWith('money:sub:') ? key.split(':').slice(0, 3).join(':') + ':' : '';
      const item = moneyModel?.items.find(i => i.id === key) || (prefix ? moneyModel?.items.find(i => i.skipped && i.id.startsWith(prefix)) : undefined);
      const edit = item?.skipped ? crossOffEdit(item, false) : undefined;
      if (!edit) return;
      void sheet.save([edit], { wait: true }).then(res => {
        if (!res.ok || res.results.some(r => !r.ok)) console.warn('Sheet un-cross failed', key, res.error || res.results);
      });
    };
  });
  // A this-month change in a Money pop-out (amount / due date) is also written into that sheet row.
  useEffect(() => {
    setSheetWriter(async ({ key, amount, date, rename }) => {
      const item = moneyModel?.items.find(i => i.id === key);
      if (!item) return 'Saved on Life Hub (it isn’t a row in the sheet).';
      if (item.projected && !rename) return 'Saved on Life Hub (this month isn’t typed in the sheet yet, so there’s no row to change).';
      const edits = [...rowChangeEdits(item, { amount, date }), ...(rename ? renameEdits(moneyModel?.items || [], item, rename) : [])];
      if (!edits.length) return 'Saved on Life Hub (the sheet cell is a formula or a shared date, so it was left alone).';
      const res = await sheet.save(edits, { wait: true });
      const bad = res.results.filter(r => !r.ok);
      if (res.ok && !bad.length) return 'Written to the sheet too ✓';
      return `Saved on Life Hub, but the sheet write failed (${res.error || bad.map(r => r.error).filter(Boolean).join('; ') || 'unknown error'}).`;
    });
    return () => setSheetWriter(undefined);
  }, [moneyModel, sheet]);
  const [completionStats, setCompletionStats] = useState<CompletionStats>(emptyStats());
  const [focusConfig, setFocusConfig] = useState<FocusAreaConfig | null>(null);
  const [habitSchedule, setHabitSchedule] = useState<HabitSchedule[] | null>(null);
  const [balanceSettings, setBalanceSettings] = useState<BalanceSettings>(() => loadBalanceSettings());
  const [captures, setCaptures] = useState<Capture[]>([]);
  const [goalsData, setGoalsData] = useState<GoalsData | null>(null);
  const [seedLinks, setSeedLinks] = useState<GoalLink[]>([]);
  const [goalLinks, setGoalLinks] = useState<GoalLink[]>([]);
  const [pendingArea, setPendingArea] = useState<{
    source: SourceId;
    id: string;
    title: string;
    area?: string;
    goal?: string;
  } | null>(null);
  const snapshotsRef = useRef(snapshots);
  const frameRefs = useRef<Partial<Record<SourceId, HTMLIFrameElement | null>>>({});
  const sourceWindows = useRef<Partial<Record<SourceId, Window>>>({});

  const syncSelf = useCallback((items: SelfItem[]) => {
    setSelfItems(items);
    setSnapshots(current => ({ ...current, self: selfSnapshotFrom(items) }));
  }, [setSnapshots]);

  useEffect(() => {
    const reload = () => syncSelf(loadSelfItems());
    window.addEventListener(SELF_ITEMS_EVENT, reload);
    return () => window.removeEventListener(SELF_ITEMS_EVENT, reload);
  }, [syncSelf]);

  // One-time: Self stars used to pin straight to Priority. Starring now only stars; take the
  // auto-pinned ones (still On deck, with no day, plan note or steps) back off Priority.
  useEffect(() => {
    try {
      if (localStorage.getItem('lifehub-selfpins-cleared')) return;
      const lanes = loadLanes();
      for (const [key, e] of Object.entries(lanes)) {
        if (key.startsWith('self:') && e?.lane === DECK && !e.due && !e.note && !(e.before || []).length && !(e.subs || []).length) unpin(key);
      }
      localStorage.setItem('lifehub-selfpins-cleared', '1');
    } catch {
      /* storage unavailable */
    }
  }, []);

  const loadConnectors = useCallback(async () => {
    setConnectorSyncing(true);
    try {
      const incoming = await fetchConnectorSnapshots();
      setSnapshots(current => {
        let nextLedger = loadLedger();
        for (const id of CONNECTOR_SOURCE_IDS) {
          const snap = incoming[id];
          if (!snap) continue;
          nextLedger = diffSnapshotCompletions(id, current[id], snap, nextLedger);
        }
        setLedger(nextLedger);
        return hideLedgerDone(mergeConnectorSnapshots(current, incoming), nextLedger);
      });
    } finally {
      setConnectorSyncing(false);
    }
  }, [setLedger, setSnapshots]);

  // New day: Home remounts (its Today state starts clean) and every source pulls again — no manual refresh needed.
  const rolledDay = useDayKey();
  const lastDay = useRef(rolledDay);
  useEffect(() => {
    if (lastDay.current === rolledDay) return;
    lastDay.current = rolledDay;
    try {
      window.localStorage.removeItem('lifehub-brief-seen');
    } catch {
      /* private mode */
    }
    window.dispatchEvent(new Event(REFRESH_EVENT));
  }, [rolledDay]);

  // Refresh button: Google syncs Gmail, Radall and Schedule now, then every card pulls again.
  const refreshEverything = useCallback(async () => {
    setConnectorSyncing(true);
    try {
      await syncGoogleNow();
      await loadConnectors();
      window.dispatchEvent(new Event(REFRESH_EVENT));
    } finally {
      setConnectorSyncing(false);
    }
  }, [loadConnectors]);

  useEffect(() => {
    window.name = 'randys-life-hub';
    consumeLocationHash();
    const savedFocus = readSaved<FocusItem[]>(STORAGE_KEYS.focus, readSaved(STORAGE_KEYS.legacyFocus, starterFocus));
    const savedSnaps = readSaved<unknown>(
      STORAGE_KEYS.snapshots,
      readSaved(STORAGE_KEYS.legacySnapshots, emptySnapshots()),
    );
    setFocus(migrateFocus(savedFocus));
    const snaps = migrateSnapshots(savedSnaps);
    removePeculiarUmbrellaLanes();
    makeDueSelfRepeats();
    const self = loadSelfItems();
    snaps.self = selfSnapshotFrom(self);
    setSelfItems(self);
    setCaptures(loadCaptures());
    setSnapshots(snaps);
    setLedger(loadLedger());
    const savedTheme = readSaved<'light' | 'dark'>(STORAGE_KEYS.theme, 'dark');
    setTheme(savedTheme);
    document.documentElement.dataset.theme = savedTheme;
    setReady(true);
    applyFinanceSeed();
    startCloudSync();
  }, [setLedger, setSnapshots]);

  useEffect(() => {
    if (!ready) return;
    void loadConnectors();
    void loadFocusAreas().then(config => {
      if (config) setFocusConfig(config);
    });
    void loadGoals().then(setGoalsData);
    void loadSeedLinks().then(seed => {
      setSeedLinks(seed);
      setGoalLinks(mergeLinks(seed));
    });
  }, [ready, loadConnectors]);

  // Role Hub's pushed snapshot (applications) — on load, on return, every 10 min. Newer wins.
  useEffect(() => {
    if (!ready) return;
    const adoptGmail = (snap: SourceSnapshot | null) => {
      if (!snap) return;
      setSnapshots(current => {
        if (Date.parse(current.gmail?.refreshedAt || '') >= Date.parse(snap.refreshedAt)) return current;
        observeReopenedSource(current.gmail, snap);
        return { ...current, gmail: snap };
      });
    };
    // Saved copy first (instant), then a quick look at Gmail itself so stars added or removed
    // there show within seconds instead of after the next 10-minute push.
    const pullGmail = () => {
      void pullGmailSnapshot().then(adoptGmail);
      void checkGmailStars().then(adoptGmail);
    };
    const pullRole = () =>
      void pullRoleSnapshot().then(snap => {
        if (!snap) return;
        setSnapshots(current => {
          if (Date.parse(current.role?.refreshedAt || '') >= Date.parse(snap.refreshedAt)) return current;
          setLedger(diffSnapshotCompletions('role', current.role, snap, loadLedger()));
          return { ...current, role: snap };
        });
      });
    // Finance Task List (live from the Sheet); tasks already Done on Life Hub stay hidden.
    const pullRadall = () =>
      void pullRadallSnapshot().then(snap => {
        if (!snap) return;
        setSnapshots(current => {
          if (Date.parse(current.radall?.refreshedAt || '') >= Date.parse(snap.refreshedAt)) return current;
          observeReopenedSource(current.radall, snap);
          return hideLedgerDone({ ...current, radall: snap }, loadLedger());
        });
      });
    const pullSchedule = () =>
      void pullScheduleSnapshot().then(snap => {
        if (snap) setSchedule(current => (current && current.refreshedAt >= snap.refreshedAt ? current : snap));
      });
    const pullMoney = () =>
      void pullMoneySnapshot().then(snap => {
        if (snap) sheet.adopt(snap);
      });
    // My Music Hub: read live from its own API (no Worker in between).
    const pullMusic = () =>
      void pullMusicSnapshot().then(snap => {
        if (!snap) return;
        setSnapshots(current => {
          setLedger(diffSnapshotCompletions('music', current.music, snap, loadLedger()));
          return { ...current, music: snap };
        });
      });
    const pull = () => {
      pullRole();
      pullMusic();
      pullGmail();
      pullRadall();
      pullSchedule();
      pullMoney();
    };
    pull();
    const onVisible = () => document.visibilityState === 'visible' && pull();
    // Clicking back into the window (Gmail open beside it) doesn't change visibility.
    const onFocus = () => pullGmail();
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onFocus);
    window.addEventListener(REFRESH_EVENT, pull);
    window.addEventListener(MUSIC_CHANGED_EVENT, pullMusic);
    const timer = window.setInterval(pull, 10 * 60 * 1000);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onFocus);
      window.removeEventListener(REFRESH_EVENT, pull);
      window.removeEventListener(MUSIC_CHANGED_EVENT, pullMusic);
      window.clearInterval(timer);
    };
  }, [setLedger, ready, setSnapshots, sheet]);

  // Work finished inside the TickTick app (tasks + habit check-ins) — on load, on return, every 10 min.
  useEffect(() => {
    if (!ready) return;
    const pull = () =>
      void pullTickTickDone().then(async next => {
        if (next) setLedger(next);
        const schedule = getHabitSchedule();
        setHabitSchedule(schedule);
        // Live Today list: due today + overdue tasks, and habits due today not yet checked in.
        const open = await fetchOpenTickTick();
        if (open) {
          const led = next ?? loadLedger();
          setSnapshots(current => ({ ...current, ticktick: buildTickTickToday(open, schedule, led, current.ticktick) }));
        }
      });
    pull();
    const onVisible = () => document.visibilityState === 'visible' && pull();
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener(REFRESH_EVENT, pull);
    const timer = window.setInterval(pull, 10 * 60 * 1000);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener(REFRESH_EVENT, pull);
      window.clearInterval(timer);
    };
  }, [setLedger, ready, setSnapshots]);

  // Cloud backup merged new data into storage (another device, or the old Worker copy).
  const seedLinksRef = useRef<GoalLink[]>([]);
  useEffect(() => {
    seedLinksRef.current = seedLinks;
  }, [seedLinks]);
  useEffect(() => {
    const reload = () => {
      const synced = loadLedger();
      setLedger(synced);
      setSnapshots(current => hideLedgerDone(current, synced));
      setCaptures(loadCaptures());
      syncSelf(loadSelfItems());
      setGoalLinks(mergeLinks(seedLinksRef.current));
      setBalanceSettings(loadBalanceSettings());
    };
    window.addEventListener(SYNCED_EVENT, reload);
    return () => window.removeEventListener(SYNCED_EVENT, reload);
  }, [setLedger, syncSelf, setSnapshots]);

  // Why › Being caught a line to a Self list, or a Self catch asked to open the reflection it came from.
  useEffect(() => {
    const reloadCaptures = () => setCaptures(loadCaptures());
    const openWhy = () => setActive('why');
    window.addEventListener(CAPTURES_EVENT, reloadCaptures);
    window.addEventListener(OPEN_REFLECTION_EVENT, openWhy);
    return () => {
      window.removeEventListener(CAPTURES_EVENT, reloadCaptures);
      window.removeEventListener(OPEN_REFLECTION_EVENT, openWhy);
    };
  }, []);

  // Tag untagged history once areas are known; re-runs as snapshots arrive with project/kind info.
  const taggedLedger = useMemo(() => {
    if (!focusConfig) return ledger;
    const copy: CompletionLedger = structuredClone(ledger);
    return backfillFocusAreas(copy, focusConfig, snapshots) ? copy : ledger;
  }, [ledger, focusConfig, snapshots]);

  useEffect(() => {
    if (taggedLedger !== ledger) saveLedger(taggedLedger);
  }, [taggedLedger, ledger]);

  // What the page shows and scores: without reminders / reference notes (kept in storage, just not counted).
  // Task sorting rules (bucket + goal per task), cloud-synced.
  const { rules: taskRules } = useTaskRules();
  const linkIdx = useMemo(() => linkGoalIndex(goalLinks, captures), [goalLinks, captures]);

  const visibleLedger = useMemo(() => {
    if (!focusConfig) return taggedLedger;
    const entries: typeof taggedLedger.entries = {};
    for (const [k, e] of Object.entries(taggedLedger.entries)) {
      if (earnsNoCredit(e.source, e.title, focusConfig)) continue;
      // A Paid mark on a bill someone else pays (lib/notMine.ts) isn't Randy's.
      if (isNotMinePaid(e.source, e.taskId, e.title)) continue;
      // A bucket picked on Task sorting re-sorts past completions of that task too.
      const picked = ruleFor(e.source, e.title, e.taskId, taskRules).area;
      entries[k] =
        picked && picked !== e.focusAreaId && focusConfig.areas.some(a => a.id === picked) ? { ...e, focusAreaId: picked } : e;
    }
    return { entries };
  }, [taggedLedger, focusConfig, taskRules]);

  // TickTick has no star of its own: Life Hub keeps those stars (cloud-synced).
  const [hubStars, setHubStars] = useState(() => loadHubStars());
  useEffect(() => {
    const reload = () => setHubStars(loadHubStars());
    window.addEventListener(HUB_STARS_EVENT, reload);
    window.addEventListener('lifehub:synced', reload);
    return () => {
      window.removeEventListener(HUB_STARS_EVENT, reload);
      window.removeEventListener('lifehub:synced', reload);
    };
  }, []);

  // Same for what's listed: reminders / reference notes never show, wherever they came from.
  const { lanes: titleLanes } = usePriorityPins();
  const baseSnapshots = useMemo(() => {
    const out = { ...snapshots };
    for (const id of HUB_STAR_SOURCES) {
      if (out[id]) out[id] = applyHubStars(id, out[id], hubStars);
    }
    // Renamed in a task's pop-out: one name everywhere the task shows.
    for (const id of Object.keys(out) as SourceId[]) {
      const snap = out[id];
      if (!snap) continue;
      const named = (x: { id: string }) => titleLanes[`${id}:${x.id}`]?.title;
      if (![...snap.tasks, ...snap.featured].some(named)) continue;
      out[id] = {
        ...snap,
        tasks: snap.tasks.map(t => (named(t) ? { ...t, title: named(t)! } : t)),
        featured: snap.featured.map(f => (named(f) ? { ...f, title: named(f)! } : f)),
      };
    }
    if (!focusConfig?.ignore) return out;
    for (const id of Object.keys(out) as SourceId[]) {
      const snap = out[id];
      if (!snap || !focusConfig.ignore[id]) continue;
      const tasks = snap.tasks.filter(t => !isIgnoredItem(id, t.title, focusConfig));
      let metrics = snap.metrics;
      if (id === 'ticktick') {
        // Counts come from what's listed, so they match the list.
        const today = dayKey(new Date());
        const open = tasks.filter(t => t.status !== 'done');
        const isHabit = (t: TaskItem) => t.kind === 'habit' || t.id.startsWith('habit-');
        metrics = {
          ...metrics,
          dueToday: open.filter(t => !isHabit(t) && (t.due || '').slice(0, 10) >= today).length,
          overdue: open.filter(t => !isHabit(t) && t.due && t.due.slice(0, 10) < today).length,
          habits: open.filter(isHabit).length,
        };
      }
      out[id] = {
        ...snap,
        metrics,
        tasks,
        featured: snap.featured.filter(f => !isIgnoredItem(id, f.title, focusConfig)),
      };
    }
    return out;
  }, [snapshots, focusConfig, hubStars, titleLanes]);

  // Self tasks moved to another site show in that site's card (id "self:<id>"), and task type
  // labels set on Life Hub ("Items to buy") show as each task's tag.
  const taskTags = useTaskTags();
  const hiddenItems = useHiddenItems();
  const siteListStore = useSiteListStore();
  const roleActive = useRoleActive();
  // Ongoing goals that replaced Move OS's own goal rows (device-local, so other devices keep the originals until they have the goals).
  const [ongoingIds, setOngoingIds] = useState<string[]>(() => readOngoingIds());
  useEffect(() => {
    const reload = (e: Event) => { if ((e as CustomEvent).detail === ONGOING_KEY) setOngoingIds(readOngoingIds()); };
    window.addEventListener(FOCUS_LIST_EVENT, reload);
    return () => window.removeEventListener(FOCUS_LIST_EVENT, reload);
  }, []);
  const { lanes: priorityLanes } = usePriorityPins();
  const focusListPins = useFocusListPins();
  // Self tasks moved into a project list count as part of that project, like linked subtasks (the Self
  // page already hides them; the Self tab count used to still include them: "Self 7" over 4 rows).
  const subtaskLinks = useMemo(() => {
    const links = linkedChildren(priorityLanes);
    for (const [pin, title] of focusListPins) if (pin.startsWith('self:') && !links.has(pin)) links.set(pin, `project:${title}`);
    return links;
  }, [priorityLanes, focusListPins]);
  const taskPools = useMemo(() => {
    const out = { ...baseSnapshots };
    // Removed rows (not done) leave every list and count.
    if (Object.keys(hiddenItems).length) {
      for (const id of Object.keys(out) as SourceId[]) {
        const snap = out[id];
        if (!snap) continue;
        const gone = (x: { id: string }) => isHidden(hiddenItems, id, x.id);
        const goneIds = [...new Set([...snap.tasks, ...snap.featured].filter(gone).map(x => x.id))];
        if (!goneIds.length) continue;
        // Counts drop the same way they do when something is completed on Life Hub.
        let metrics = snap.metrics;
        for (const gid of goneIds) metrics = metricsAfterLocalComplete(id, { ...snap, metrics }, gid);
        // …but a removed item isn't done: keep the done counters as they were.
        metrics = { ...metrics };
        for (const k of ['done', 'completedTasks']) {
          if (k in (snap.metrics || {})) metrics[k] = snap.metrics[k];
          else delete metrics[k];
        }
        out[id] = {
          ...snap,
          tasks: snap.tasks.filter(t => !gone(t)),
          featured: snap.featured.filter(f => !gone(f)),
          metrics,
        };
      }
    }
    // Role Hub: certs and portfolio ideas wait on shelves until marked Active.
    if (out.role) out.role = withRoleShelves(out.role, roleActive);
    // Resale: Item prep decisions and price cuts waiting on an offer don't count as open.
    if (out.resale) out.resale = withTaggedShelves(out.resale);
    // Venture Lab: Overview reminders sit on their own shelf, off the open count.
    if (out.income) out.income = withTaggedShelves(out.income);
    // Every site: B-listed items sit on the site's B-list shelf, off its open count.
    for (const id of Object.keys(out) as SourceId[]) if (out[id]) out[id] = withSiteBList(out[id]!, id, roleActive);
    const homedBList: Partial<Record<SourceId, TaskItem[]>> = {};
    for (const item of selfItems) {
      const home = item.home as SourceId | undefined;
      if (!home || home === 'self' || !out[home]) continue;
      // A B-listed Self task filed under a site joins that site's B-list shelf (and stays on the Self page's B-list).
      if (item.blist && !item.done) {
        if (hiddenItems[`self::${item.id}`]?.mark !== 'hide') (homedBList[home] ||= []).push({ id: `self:${item.id}`, title: item.title, detail: item.detail, status: 'open' });
        continue;
      }
      if (hiddenItems[`self::${item.id}`]?.mark === 'hide') continue;
      // A finance task written to the Radall Task List shows once: as the sheet's row when the
      // Radall sync has it (matched by title), and on its own only until that sync arrives.
      if (home === 'radall') {
        const key = sameTitle(item.title);
        if (out.radall?.tasks.some(t => sameTitle(t.title) === key)) continue;
        // Written, and the sheet has synced since it was added: the sheet's row is the task now
        // (shown above, or done / removed there).
        if (item.sheet === 'written' && Date.parse(out.radall?.refreshedAt || '') > Date.parse(item.createdAt)) continue;
      }
      const fromName = item.from ? sourceById[item.from.source as SourceId]?.name || item.from.source : 'Self';
      const snap = out[home];
      const id = `self:${item.id}`;
      const task: TaskItem = {
        id,
        title: item.title,
        detail: [item.detail, `Moved from ${fromName}`].filter(Boolean).join(' · '),
        status: item.done ? 'done' : 'open',
        starred: item.starred,
        ...(item.from?.url ? { originUrl: item.from.url } : {}),
      };
      const featured = item.starred && !item.done
        ? [...snap.featured, { id, title: item.title, detail: item.detail || '', meta: `From ${fromName}`, completable: true, ...(item.from?.url ? { originUrl: item.from.url } : {}) }]
        : snap.featured;
      const metrics = !item.done && Number.isFinite(snap.metrics?.open) ? { ...snap.metrics, open: Number(snap.metrics.open) + 1 } : snap.metrics;
      out[home] = { ...snap, tasks: [...snap.tasks, task], featured, metrics };
    }
    for (const [home, items] of Object.entries(homedBList) as Array<[SourceId, TaskItem[]]>) out[home] = addToBListShelf(out[home]!, items);
    for (const id of Object.keys(out) as SourceId[]) {
      const snap = out[id];
      if (!snap) continue;
      const withTag = <T extends { id: string; tag?: string }>(x: T): T => {
        const t = tagOf(taskTags, id, x.id);
        return t === undefined ? x : { ...x, tag: t || undefined };
      };
      if (Object.keys(taskTags).some(k => k.startsWith(`${id}::`))) {
        out[id] = { ...snap, tasks: snap.tasks.map(withTag), featured: snap.featured.map(withTag) };
      }
    }
    if (out.move && ongoingIds.length) {
      out.move = { ...out.move, featured: out.move.featured.filter(f => !(f.completable === false && ongoingIds.includes(`move-goal-${f.id}`))) };
    }
    return out;
  }, [baseSnapshots, selfItems, taskTags, hiddenItems, roleActive, ongoingIds]);

  // Lists need the ungrouped records (including moved Self tasks), while linked subtasks only
  // count through their parent. Keep the source records available to their existing pop-outs.
  const linkedPools = useMemo(() => {
    const titles = titlesByKey(taskPools);
    // A project list item (`self:ftask:…`) isn't in any site feed: its title is on the project card.
    const stepTitle = (key: string) => (key.startsWith('self:ftask:') ? focusPinItems().find(f => `self:${f.id}` === key)?.title : undefined);
    const parentTitle = (key: string) => (key.startsWith('project:') ? key.slice(8) : priorityLanes[key]?.title || titles.get(key) || stepTitle(key) || 'another task');
    const linked = { ...withLinkedShelves(taskPools, subtaskLinks, parentTitle) };
    // Every site: a task whose start day is still ahead (its Day, a Self task's day, Role Hub's "Do on")
    // waits on the site's Later shelf, off All and the open count, until that day.
    const selfDue = new Map<string, string>(selfItems.filter(i => i.due && !i.done).map(i => [i.id, i.due!] as [string, string]));
    for (const id of Object.keys(linked) as SourceId[]) if (linked[id]) linked[id] = withLaterShelf(linked[id]!, id, priorityLanes, selfDue, rolledDay);
    return linked;
  }, [taskPools, subtaskLinks, priorityLanes, selfItems, rolledDay]);
  const displaySiteLists = useMemo(() => withShippingLists(linkedPools, siteListStore), [linkedPools, siteListStore]);
  // One-time setups (2026-12-04): the Launch Peculiar project holding the Candle lists, and the WI-125 Malik lock.
  useEffect(() => {
    seedLaunchPeculiar(siteListStore);
    seedMalikLock();
  }, [siteListStore]);
  // Radall "Remind … due M/D" rows: due 4 days before the bill, hidden until then. Applied here too because a
  // cached snapshot with the same refreshedAt keeps a fresh (adjusted) pull from replacing it.
  const visibleSnapshots = useMemo(() => {
    const pools = linkedPools.radall
      ? { ...linkedPools, radall: { ...linkedPools.radall, tasks: remindersOnTime(linkedPools.radall.tasks, rolledDay) } }
      : linkedPools;
    return applySiteLists(pools, displaySiteLists);
  }, [linkedPools, displaySiteLists, rolledDay]);

  // One-time: Move OS's three goals become ongoing goals (shown in Today and on the Move page as
  // "Moving goals"), and the physical goals become the first fitness focus. Deleting a card keeps it deleted.
  useEffect(() => {
    const goals = (baseSnapshots.move?.featured || []).filter(f => f.completable === false);
    seedOngoingGoals(goals.map(g => ({
      id: `move-goal-${g.id}`, title: g.title, note: g.detail || undefined,
      why: 'One of the three goals the move unlocks after.', site: 'move',
    })));
    // The originals are tucked away on this device only (below), never through the synced hidden list.
    for (const g of goals) if (isHidden(loadHidden(), 'move', g.id)) restoreItem('move', g.id);
    const physical = (goalsData?.goals || []).filter(g => g.categoryId === 'physical' && g.status === 'active');
    moveFitnessToOngoing('fit-physical-body');
    if (physical.length) seedOngoingGoals([{
      id: 'fit-physical-body', title: 'Physical body', section: 'fitness',
      note: 'Keep my body strong, mobile and recovering.',
      lists: [{ id: 'physical-goals', name: 'Physical goals', tasks: physical.map(g => ({ id: `pg-${g.id}`, text: g.title, done: false })) }],
    }]);
  }, [baseSnapshots.move, goalsData]);

  // Today's workload per bucket (open items + done today + habits due today), remembered per day.
  const todayAvail = useMemo(
    () => (focusConfig ? todayAvailability(focusConfig, visibleSnapshots, selfItems, visibleLedger, habitSchedule) : {}),
    [focusConfig, visibleSnapshots, selfItems, visibleLedger, habitSchedule],
  );
  useEffect(() => {
    if (focusConfig && Object.keys(todayAvail).length) recordAvailability(dayKey(new Date()), todayAvail);
  }, [focusConfig, todayAvail]);
  const chargeSuggestions = useMemo(
    () => (focusConfig ? bucketSuggestions(focusConfig, visibleSnapshots, selfItems, visibleLedger, habitSchedule) : {}),
    [focusConfig, visibleSnapshots, selfItems, visibleLedger, habitSchedule],
  );

  useEffect(() => {
    if (ready) writeSaved(STORAGE_KEYS.focus, focus);
  }, [focus, ready]);

  useEffect(() => {
    snapshotsRef.current = snapshots;
  }, [snapshots]);

  useEffect(() => {
    if (ready) writeSaved(STORAGE_KEYS.snapshots, snapshots);
  }, [snapshots, ready]);

  useEffect(() => {
    if (!ready) return;
    setCompletionStats(computeStats(visibleLedger, visibleSnapshots));
  }, [visibleLedger, visibleSnapshots, ready]);

  // Evenings: switch to dark mode at 7pm (once per day, so flipping back to light afterwards sticks).
  useEffect(() => {
    if (!ready) return;
    const check = () => {
      const now = new Date();
      const day = now.toDateString();
      if (now.getHours() >= 19 && readSaved<string>(STORAGE_KEYS.themeAuto, '') !== day) {
        writeSaved(STORAGE_KEYS.themeAuto, day);
        setTheme('dark');
      }
    };
    const first = window.setTimeout(check, 0);
    const id = window.setInterval(check, 60_000);
    return () => { window.clearTimeout(first); window.clearInterval(id); };
  }, [ready]);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    if (ready) writeSaved(STORAGE_KEYS.theme, theme);
  }, [theme, ready]);

  useEffect(() => {
    const saveSnapshot = (payload: SourceSnapshot, preserveFeatured = false) => {
      const id = normalizeSourceId(String(payload.source));
      if (!id || id === 'self') return;
      // Do not let postMessage wipe connector JSON sources — except Role Hub, which posts
      // its own live snapshot when opened; accept it only if newer than what we have.
      if (isConnectorSource(id) && id !== 'role') return;
      if (
        id === 'role' &&
        Date.parse(snapshotsRef.current.role?.refreshedAt || '') > Date.parse(payload.refreshedAt || '')
      ) {
        return;
      }
      setSnapshots(current => {
        const nextSnap = {
          source: id,
          metrics: payload.metrics || {},
          featured: preserveFeatured ? current[id].featured : payload.featured || [],
          tasks: payload.tasks || current[id].tasks || [],
          refreshedAt: payload.refreshedAt || new Date().toISOString(),
          // Venture Lab sends its active / building ideas as a shelf (Today → Active Pursuits).
          ...(id === 'income' && Array.isArray(payload.shelves) ? { shelves: payload.shelves } : {}),
        };
        // The site frames answer every 12 seconds. An answer that brings nothing new would re-draw the whole
        // hub each time (a small stutter while scrolling or clicking), so it is skipped; the time stamp still
        // moves on at least every 10 minutes.
        if (sameSnapshotContent(current[id], nextSnap) && Math.abs(Date.parse(nextSnap.refreshedAt) - Date.parse(current[id]?.refreshedAt || '')) < 10 * 60 * 1000) {
          return current;
        }
        const nextLedger = diffSnapshotCompletions(id, current[id], nextSnap, loadLedger());
        setLedger(nextLedger);
        return { ...current, [id]: nextSnap };
      });
    };

    const receive = (event: MessageEvent) => {
      if (event.data?.type === 'randys-workroom:complete') {
        const payload = event.data.payload || {};
        const id = normalizeSourceId(String(payload.source || ''));
        const taskId = String(payload.id || '');
        if (id && taskId) {
          const task = snapshotsRef.current[id]?.tasks?.find(t => t.id === taskId);
          setLedger(
            recordCompletion(id, taskId, { via: 'origin-done', title: payload.title || task?.title, task }),
          );
        }
        return;
      }
      if (event.data?.type !== 'randys-workroom:snapshot') return;
      const payload = event.data.payload as SourceSnapshot;
      if (!payload) return;
      const id = normalizeSourceId(String(payload.source));
      if (!id) return;
      const def = sourceById[id];

      if (id === 'role') {
        const fromFrame = event.source === frameRefs.current.role?.contentWindow;
        const hostname = (() => {
          try {
            return new URL(event.origin).hostname;
          } catch {
            return '';
          }
        })();
        if (!fromFrame && !hostname.endsWith('.googleusercontent.com') && event.origin !== 'https://script.google.com') {
          return;
        }
        saveSnapshot(payload);
        return;
      }

      if (!originAllowed(event.origin, def.allowedOrigins)) return;
      // Resale's featured list is its own (stars set on the Resale site or from here), so take it as sent.
      saveSnapshot(payload);
    };

    const readHashSync = () => {
      const match = window.location.hash.match(/^#sync=(.+)$/);
      if (!match) return;
      try {
        const payload = JSON.parse(decodeURIComponent(atob(match[1]))) as SourceSnapshot;
        if (payload) saveSnapshot(payload);
      } catch {
        /* Ignore malformed sync links. */
      }
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
    };

    const requestAll = () => {
      sources.forEach(source => {
        if (source.bridge !== 'iframe') return;
        const frame = frameRefs.current[source.id];
        requestSnapshot(frame?.contentWindow, source.allowedOrigins?.[0] || '*');
      });
      Object.entries(sourceWindows.current).forEach(([id, win]) => {
        const def = sourceById[id as SourceId];
        if (!def || def.bridge === 'local') return;
        const origin = def.allowedOrigins?.[0] || '*';
        requestSnapshot(win, origin.startsWith('.') ? '*' : origin);
      });
    };

    window.addEventListener('message', receive);
    window.addEventListener('hashchange', readHashSync);
    readHashSync();
    const timer = window.setInterval(requestAll, 12000);
    window.setTimeout(requestAll, 1200);
    return () => {
      window.removeEventListener('message', receive);
      window.removeEventListener('hashchange', readHashSync);
      window.clearInterval(timer);
    };
  }, [setLedger, setSnapshots]);

  // Money on the calendar: the sheet's items + planned payments, minus what's marked paid.
  const payPlans = usePayPlans();
  // Skip / move / amount changes logged on Life Hub apply on top (lib/billEdits.ts).
  const billEdits = useBillEdits();
  const lifeSubs = useLifeSubs();
  const extraCards = useExtraCards();
  const { meta: moneyMeta } = useMoneyMeta();
  const findings = useFindings();
  // Letters with a pay-by date (uploaded mail → Current liabilities) are bills too.
  const debts = useDebtFile();
  // Paid marks on Life Hub (the latest tap per payment), then payment updates on top (lib/billUpdates.ts):
  // "didn't go through" written after a Paid tap opens it again; a payment Money didn't have gets its own row.
  const ledgerPaidAt = useMemo(() => {
    const out: Record<string, string> = {};
    for (const e of Object.values(visibleLedger.entries)) {
      if (e.source === 'radall' && (e.taskId.startsWith('money:') || e.taskId.startsWith('bill:')) && !(out[e.taskId] > e.completedAt)) out[e.taskId] = e.completedAt;
    }
    return out;
  }, [visibleLedger]);
  const billResolved = useMemo(() => {
    const none = new Set<string>();
    const known = withoutNotMine(applyBillEdits([
      ...moneyBillDues(moneyModel, none),
      ...payPlanDues(payPlans, none),
      ...withoutSheetTwins(lifeSubDues(lifeSubs, none), moneyBillDues(moneyModel, none)),
      ...hubCardDues(moneyModel, moneyMeta, extraCards, none),
      ...findingPaymentDues(findings, none),
      ...debtDues(debts.file?.items || [], debts.marks, none),
      ...(schedule?.bills || []).flatMap(b => billDues(b, none, new Date(), 45)),
    ], billEdits));
    return resolveBillUpdates(known, crossedDues(moneyModel), billUpdates, ledgerPaidAt);
  }, [moneyModel, payPlans, lifeSubs, moneyMeta, extraCards, findings, debts.file, debts.marks, schedule, billEdits, billUpdates, ledgerPaidAt]);
  const paidKeys = useMemo(() => new Set(Object.keys(billResolved.paidAt)), [billResolved]);
  useEffect(() => {
    billUpdateByKeyRef.current = billResolved.byKey;
    publishBillUpdates(billResolved.byKey);
  }, [billResolved]);
  const withUpdateAmounts = useCallback((list: BillDue[]) => list.map(d => (billResolved.amounts[d.key] !== undefined && billResolved.amounts[d.key] !== d.bill.amount ? { ...d, bill: { ...d.bill, amount: billResolved.amounts[d.key] } } : d)), [billResolved]);
  const moneyDues = useMemo(
    () => {
      const sheet = moneyBillDues(moneyModel, paidKeys);
      const now = new Date();
      const t0 = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
      const fromUpdates = billResolved.added.filter(d => !paidKeys.has(d.key) && d.days >= -45 && d.days <= 120).map(d => ({ ...d, days: Math.round((fromDayKey(d.due).getTime() - t0) / 86_400_000) }));
      // Bills someone else pays (Xfinity Mobile, lib/notMine.ts) never show or count.
      return withoutNotMine(applyBillEdits(withUpdateAmounts([...sheet, ...payPlanDues(payPlans, paidKeys), ...withoutSheetTwins(lifeSubDues(lifeSubs, paidKeys), moneyBillDues(moneyModel, new Set<string>())), ...hubCardDues(moneyModel, moneyMeta, extraCards, paidKeys), ...findingPaymentDues(findings, paidKeys), ...debtDues(debts.file?.items || [], debts.marks, paidKeys), ...fromUpdates]), billEdits));
    },
    [moneyModel, payPlans, paidKeys, billEdits, lifeSubs, extraCards, moneyMeta, findings, debts.file, debts.marks, billResolved, withUpdateAmounts],
  );
  useEffect(() => {
    payBillRef.current = (key: string) => {
      const due = moneyDues.find(b => b.key === key);
      if (due) payBill(due);
    };
  });
  // Today's List badge: the Doing Now action list plus what you've added from Today / Focus / Sites.
  const unfinished = useTodayListCount(focus, visibleSnapshots, moneyDues.filter(b => !b.skipped));
  // Money page "This month": every payment this month, paid ones too, and when each was paid.
  const paidAt = billResolved.paidAt;
  // Every payment in one month, paid ones included. This month uses today; another month is
  // projected from its 1st and its "days" are re-counted from the real today.
  const duesForMonth = useCallback((month: Date) => {
    const none = new Set<string>();
    const real = new Date();
    const isNow = month.getFullYear() === real.getFullYear() && month.getMonth() === real.getMonth();
    const now = isNow ? real : new Date(month.getFullYear(), month.getMonth(), 1);
    const inMonth = (d: BillDue) => {
      const day = fromDayKey(d.due);
      return day.getFullYear() === now.getFullYear() && day.getMonth() === now.getMonth();
    };
    const all0 = new Set(moneyBillDues(moneyModel, none, now).map(d => d.key));
    const all = [
      ...moneyBillDues(moneyModel, none, now),
      ...payPlanDues(payPlans, none, now),
      ...withoutSheetTwins(lifeSubDues(lifeSubs, none, now, 45, 120, true), moneyBillDues(moneyModel, none, now)),
      ...hubCardDues(moneyModel, moneyMeta, extraCards, none, now, 45, 120, true),
      ...findingPaymentDues(findings, none, now, 45, 120, true),
      ...(schedule?.bills || []).flatMap(b => billDues(b, none, now, 45)),
      ...billResolved.added.filter(d => !all0.has(d.key)),
    ];
    const out = withoutNotMine(applyBillEdits(withUpdateAmounts(all), billEdits)).filter(inMonth);
    if (isNow) return out;
    const t0 = new Date(real.getFullYear(), real.getMonth(), real.getDate()).getTime();
    const seen = new Set<string>();
    return out
      .filter(d => (seen.has(d.key) ? false : (seen.add(d.key), true)))
      .map(d => ({ ...d, days: Math.round((fromDayKey(d.due).getTime() - t0) / 86_400_000) }));
  }, [moneyModel, payPlans, lifeSubs, schedule, billEdits, extraCards, moneyMeta, findings, billResolved, withUpdateAmounts]);
  // Center › Root: the month at a glance (bills and subscriptions paid so far), card use and what's owed.
  const centerMoney = useMemo(() => {
    const now = new Date();
    const month = duesForMonth(now).filter(d => !d.skipped);
    const subKeys = new Set(lifeSubDues(lifeSubs, new Set<string>(), now, 45, 120, true).map(d => d.key));
    const count = (list: BillDue[]) => ({ paid: list.filter(d => paidKeys.has(d.key)).length, total: list.length });
    const util = cardUtilization(moneyModel);
    const items = debts.file?.items || [];
    const behind = owedOf(items.filter(i => i.group === 'behind'), debts.marks);
    const liability = owedOf(items.filter(i => i.group !== 'behind' && i.group !== 'credit'), debts.marks);
    return {
      month: month.length ? { bills: count(month.filter(d => !subKeys.has(d.key))), subs: count(month.filter(d => subKeys.has(d.key))) } : null,
      cards: util.limit ? [{ name: 'Cards', owed: util.limitOwed, limit: util.limit }] : [],
      debts: debts.file ? { behind, liability, items: [] } : null,
      savings: [],
      incoming: [],
    };
  }, [duesForMonth, lifeSubs, paidKeys, moneyModel, debts.file, debts.marks]);
  const monthDues = useMemo(() => duesForMonth(new Date()), [duesForMonth]);

  // Dated tasks for the calendar: Self tasks with a day, and Priority items given a day there
  // (that day stays in Priority — it never goes back to the task's own site).
  const calTasks = useMemo(() => {
    const out: CalTask[] = selfItems
      .filter(i => i.due)
      .map(i => ({ id: `self:${i.id}`, title: i.title, date: i.due!, done: i.done, kind: 'self' as const, selfId: i.id, forEvent: i.forEvent }));
    for (const [key, entry] of Object.entries(priorityLanes)) {
      if (!entry?.lane || !entry.due) continue;
      const cut = key.indexOf(':');
      const source = key.slice(0, cut) as SourceId;
      const id = key.slice(cut + 1);
      const snap = visibleSnapshots[source];
      const item = snap?.tasks?.find(t => t.id === id) || snap?.featured?.find(f => f.id === id);
      if (!item || (source === 'self' && selfItems.some(i => i.id === id && i.due === entry.due))) continue;
      out.push({ id: `pri:${key}`, title: item.title, date: entry.due, done: false, kind: 'priority', sourceName: sourceById[source]?.shortName });
    }
    return out;
  }, [selfItems, priorityLanes, visibleSnapshots]);

  const enter = (id: SpaceId) => {
    // Music is its own site, shown inside Life Hub: the sidebar link (and the Music tab's header) open its page.
    setActive(id === 'music' ? 'musichub' : id);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openSource = (id: SourceId) => {
    const def = sourceById[id];
    if (!def.url) return;
    const sourceWindow = window.open(def.url, `randys-${id}-source`);
    if (sourceWindow) sourceWindows.current[id] = sourceWindow;
    if (def.bridge === 'iframe' || def.bridge === 'popup') {
      const origin = def.allowedOrigins?.[0]?.startsWith('.') ? '*' : def.allowedOrigins?.[0] || '*';
      const request = () => requestSnapshot(sourceWindow, origin);
      window.setTimeout(request, 1200);
      window.setTimeout(request, 3200);
      window.setTimeout(request, 7000);
    }
  };

  const broadcastComplete = (source: SourceId, id: string) => {
    if (import.meta.env.VITE_LOCAL_PREVIEW === 'true') return;
    const def = sourceById[source];
    const origin = def.allowedOrigins?.[0]?.startsWith('.') ? '*' : def.allowedOrigins?.[0] || '*';
    sendComplete(frameRefs.current[source]?.contentWindow, source, id, origin);
    sendComplete(sourceWindows.current[source], source, id, origin);
  };

  const broadcastStar = (source: SourceId, id: string, starred: boolean) => {
    if (import.meta.env.VITE_LOCAL_PREVIEW === 'true') return;
    const def = sourceById[source];
    const origin = def.allowedOrigins?.[0]?.startsWith('.') ? '*' : def.allowedOrigins?.[0] || '*';
    sendStar(frameRefs.current[source]?.contentWindow, source, id, starred, origin);
    sendStar(sourceWindows.current[source], source, id, starred, origin);
  };

  /** Uncheck something finished on the hub (lists keep it, struck through). TickTick can't be reopened from here. */
  const reopenOnHub = (source: SourceId, id: string): void => {
    if (source !== 'self' && id.startsWith('self:')) return reopenOnHub('self', id.slice(5));
    const habit = source === 'ticktick' && (habitSchedule || []).some(h => h.id === id);
    // Save the undo marker before updating snapshots or starting a source refresh.
    setLedger(reopenCompletion(source, id, habit ? localDayKey() : undefined));
    if (source === 'self') {
      if (loadSelfItems().find(i => i.id === id)?.done) syncSelf(toggleSelfComplete(id));
    } else {
      setSnapshots(current => ({ ...current, [source]: reopenTaskSnapshot(current[source], id) }));
    }
    // A TickTick habit: undo only today's check-in, here and on TickTick, then pull it back in.
    if (habit) {
      void unmarkTickTickHabit(id).then(() => window.dispatchEvent(new Event(REFRESH_EVENT)));
      return;
    }
    // Music Hub entries reopen in the hub itself before the re-read.
    if (source === 'music') {
      void setMusicTaskDone(id, false).then(() => window.dispatchEvent(new Event(REFRESH_EVENT)));
      return;
    }
    if (source !== 'self') window.dispatchEvent(new Event(REFRESH_EVENT));
  };

  const completeOnHub = (source: SourceId, id: string, chosenArea?: string): void => {
    // A list is finished by finishing its tasks: open it instead.
    const list = siteListForTask(displaySiteLists, source, id);
    if (list) return openSiteList(list.id);
    // A Self task shown on another site's card is still a Self task.
    if (source !== 'self' && id.startsWith('self:')) return completeOnHub('self', id.slice(5), chosenArea);
    // Locked (waiting on a list, a task or N habit check-ins): it can't be checked off yet.
    const lock = lockNow(source, id);
    if (lock && !lock.open) {
      window.alert(`${lock.text}.`);
      return;
    }
    const snapNow = snapshotsRef.current[source];
    // Resale's Decisions / prep shelves hold real items too (no open-task row of their own).
    const taskNow = snapNow?.tasks?.find(t => t.id === id) || snapNow?.shelves?.flatMap(s => s.items).find(t => t.id === id);
    const featuredNow = snapNow?.featured?.find(f => f.id === id);
    const selfItem = source === 'self' ? loadSelfItems().find(i => i.id === id) : undefined;
    const title = taskNow?.title || featuredNow?.title || selfItem?.title;
    if (!chosenArea && focusConfig) {
      // Ask what it's for when the bucket or goal isn't known yet (mail always needs its bucket picked).
      const picked = ruleFor(source, title, id);
      const area =
        picked.area ||
        selfItem?.focusAreaId ||
        (ASK_AREA_SOURCES.includes(source)
          ? undefined
          : resolveFocusArea({ source, taskId: id, title, kind: taskNow?.kind, projectId: taskNow?.projectId }));
      const goal = goalOf(source, title, [id], taskRules, linkIdx);
      // A missing goal is never asked about: it logs as "No goal" unless a goal was picked before.
      if (!area) {
        setPendingArea({ source, id, title: title || '', area, goal });
        return;
      }
    }
    if (source === 'self') {
      setLedger(
        recordCompletion('self', id, { via: 'self', title, task: taskNow, focusAreaId: chosenArea || selfItem?.focusAreaId }),
      );
      syncSelf(toggleSelfComplete(id));
      // The monthly credit check opens its score log (only when finishing, not when undoing).
      if (!selfItem?.done) offerSelfCompletionLog(title || selfItem?.title);
      // A Gmail item moved to another site: finishing it also unstars the email.
      if (selfItem?.from?.source === 'gmail' && !selfItem.done) unstarGmail(selfItem.from.id);
      return;
    }

    // An overdue TickTick task is one occurrence of its series: TickTick moves it to its next due date
    // (the next overdue copy shows next), so its Done counts on the day it was due, not as today's.
    // Same rule the TickTick feed uses for tasks finished late in the app (lib/ticktickDone.ts).
    const lateDay = source === 'ticktick' && taskNow && taskNow.kind !== 'habit' && taskNow.due && taskNow.due < localDayKey() ? taskNow.due : undefined;
    setLedger(recordCompletion(source, id, { via: 'hub', title, task: taskNow || (featuredNow ? { ...featuredNow, status: 'open' } : undefined), focusAreaId: chosenArea, ...(lateDay ? { at: new Date(`${lateDay}T12:00:00`).toISOString() } : {}) }));

    const def = sourceById[source];
    const isIframe = def.bridge === 'iframe';
    // Connectors (gmail/outlook/ticktick/radall/role): local dismiss — do not open origin.
    // Iframe origins: optimistic local done + broadcastComplete.
    // TickTick tasks: also POST complete via Worker (habits: local dismiss only).
    const removeFromLists = isConnectorSource(source);

    setSnapshots(current => {
      const snap = current[source];
      if (!snap) return current;
      const nextMetrics = metricsAfterLocalComplete(source, snap, id);
      const tasks = removeFromLists
        ? snap.tasks.filter(task => task.id !== id)
        : snap.tasks.map(task => (task.id === id ? { ...task, status: 'done' } : task));
      const featured = snap.featured.filter(item => item.id !== id);
      const shelves = snap.shelves?.map(s => ({ ...s, items: s.items.filter(item => item.id !== id) }));
      return {
        ...current,
        [source]: {
          ...snap,
          featured,
          ...(shelves ? { shelves } : {}),
          tasks,
          metrics: nextMetrics,
        },
      };
    });

    if (source === 'role') completeRoleTask(id);
    if (source === 'music') void setMusicTaskDone(id);
    if (source === 'gmail') unstarGmail(id);

    if (source === 'ticktick') {
      // A habit or task with its own log (weigh-in, a Why › Logs routine, a Music Hub session) offers it now,
      // dated today. The check-off above is already done; skipping the log saves nothing.
      offerCompletionLog(id, title, taskNow?.detail);
      const habit = isTickTickHabit({ id, kind: taskNow?.kind });
      if (habit) {
        checkInTickTickHabit(id);
      } else {
        const projectId = projectIdFromTask({
          projectId: taskNow?.projectId,
          originUrl: taskNow?.originUrl || featuredNow?.originUrl,
          id,
        });
        if (projectId) {
          if (lateDay) {
            // Overdue: one tick also closes a repeat's missed turns so it lands on today's (lib/ticktickCatchUp.ts),
            // then TickTick is pulled again so that turn shows right away.
            void completeOverdueTickTick({ taskId: id, projectId }).then(r => {
              if (!r.completed) console.warn('[Life Hub] TickTick complete failed (task stays dismissed locally)', { taskId: id, ...r });
              window.dispatchEvent(new Event(REFRESH_EVENT));
            });
          } else {
            completeTickTickTaskInBackground({ taskId: id, projectId });
          }
        } else {
          console.warn(
            '[Life Hub] TickTick complete skipped — missing projectId',
            { taskId: id },
          );
        }
      }
    }

    if (isIframe) {
      broadcastComplete(source, id);
    }
  };

  const starOnHub = (source: SourceId, task: TaskItem) => {
    if (source !== 'self' && task.id.startsWith('self:')) {
      syncSelf(toggleSelfStar(task.id.slice(5)));
      return;
    }
    if (source === 'self') {
      syncSelf(toggleSelfStar(task.id));
      return;
    }
    if (HUB_STAR_SOURCES.includes(source)) {
      setHubStar(source, task.id, !task.starred);
      return;
    }
    // Role Hub stars are queued and applied in Role Hub; other file-fed sources open their site.
    if (isConnectorSource(source) && !(source === 'role' && !task.id.startsWith('hubtask:'))) {
      openConnectorOrigin(task, sourceById[source].url);
      return;
    }
    const nextStarred = !task.starred;
    if (source === 'role') starRoleItem(task.id, nextStarred);
    setSnapshots(current => {
      const snap = current[source];
      const tasks = snap.tasks.map(t => (t.id === task.id ? { ...t, starred: nextStarred } : t));
      let featured = snap.featured;
      if (nextStarred && !featured.some(f => f.id === task.id)) {
        featured = [
          {
            id: task.id,
            title: task.title,
            detail: task.detail || '',
            meta: `${sourceById[source].shortName} · starred`,
            originUrl: task.originUrl,
            completable: true,
          },
          ...featured,
        ];
      } else if (!nextStarred) {
        featured = featured.filter(f => f.id !== task.id);
      }
      return { ...current, [source]: { ...snap, tasks, featured } };
    });
    if (source !== 'role') broadcastStar(source, task.id, nextStarred);
  };

  const promoteCapture = (
    capture: Capture,
    opts?: { home?: string; blist?: boolean; openPanel?: boolean },
  ) => {
    const linkLines = captureLinksOf(capture).map(l => (l.label ? `${l.label}: ${l.url}` : l.url));
    const detail = [capture.notes, ...linkLines].filter(Boolean).join('\n');
    const items = addSelfItem(capture.title, detail, {
      focusAreaId: capture.focusAreaId,
      fromCaptureId: capture.id,
      ...(opts?.home ? { home: opts.home } : {}),
      ...(opts?.blist ? { blist: true } : {}),
    });
    const created = items[0];
    if (capture.steps?.length) {
      updatePinDetails(pinKey('self', created.id), {
        subs: capture.steps.map(s => ({ id: s.id, text: s.text, done: s.done })),
      });
    }
    syncSelf(items);
    setCaptures(markPromoted(capture.id, { source: (opts?.home as SourceId) || 'self', taskId: created.id }));
    if (opts?.openPanel) openTaskPanel(pinKey('self', created.id));
  };

  const registerFrame = (id: SourceId, el: HTMLIFrameElement | null) => {
    frameRefs.current[id] = el;
  };

  // Why lives on its own page (header ✦ Why); the same panel feeds Home's summary data.
  const whyPanel = (
goalsData ? (
              <WhyPanel
                data={goalsData}
                links={goalLinks}
                ledger={visibleLedger}
                captures={captures}
                snapshots={visibleSnapshots}
                selfItems={selfItems}
                areas={focusConfig?.areas || []}
                onLink={(goalId, target, label) => setGoalLinks(addLink(seedLinks, goalId, target, label))}
                onUnlink={linkId => setGoalLinks(removeLink(seedLinks, linkId))}
              />
            ) : null
  );

  const moneyPage = (
        <MoneyPage
          model={moneyModel}
          dues={moneyDues}
          monthDues={monthDues}
          duesForMonth={duesForMonth}
          paidAt={paidAt}
          lifeSubs={lifeSubs}
          onPaid={payBill}
          onSave={sheet.save}
          sheetQueue={sheet}
          onRefresh={() => void refreshEverything()}
          syncing={connectorSyncing}
          financeTasks={
            <SourceCard
              source={sourceById.radall}
              snapshot={visibleSnapshots.radall}
              onEnter={() => enter('radall')}
              onOpen={() => openSource('radall')}
              onCompleteFeatured={item => completeOnHub('radall', item.id)}
              onCompleteTask={task => completeOnHub('radall', task.id)}
              onStarTask={task => starOnHub('radall', task)}
              extra={<FinanceTaskAdd />}
            />
          }
        />
  );

  // Check off a task / habit from anywhere (focus pop-out habit rows…): same path as the site cards.
  const completeRef = useRef(completeOnHub);
  useEffect(() => {
    completeRef.current = completeOnHub;
  });
  useEffect(() => {
    const on = (e: Event) => {
      const d = (e as CustomEvent<{ source: SourceId; id: string }>).detail;
      if (d?.source && d.id) completeRef.current(d.source, d.id);
    };
    window.addEventListener('lifehub:complete-task', on);
    return () => window.removeEventListener('lifehub:complete-task', on);
  }, []);
  // The Self add box's saves: the Self page's add box and Home's + quick add use the same ones.
  const selfAdd: SelfAddProps = {
    areas: focusConfig?.areas || [],
    onAdd: input => setCaptures(addCapture(input)),
    onAddTask: (title, detail, focusAreaId, due, home) =>
      syncSelf(addSelfItem(title, detail, { ...(focusAreaId ? { focusAreaId } : {}), ...(due ? { due } : {}), ...(home ? { home } : {}) })),
    onLogTask: (title, detail, focusAreaId, at) => {
      const items = logSelfItem(title, detail, focusAreaId || undefined, at);
      setLedger(
        recordCompletion('self', items[0].id, { via: 'self', title: items[0].title, at, focusAreaId: focusAreaId || undefined }),
      );
      syncSelf(items);
    },
  };
  // The Self add box (Inbox · Tasks · Promoted, voice memos, catch lists): Home's Self tab and the Self page share it.
  const capturesPanelEl = (
    <CapturesPanel full bills={moneyDues}
              captures={captures}
              areas={selfAdd.areas}
              selfItems={selfItems}
              onAdd={selfAdd.onAdd}
              onAddTask={selfAdd.onAddTask}
              onTaskDue={(id, due) => syncSelf(setSelfDue(id, due))}
              onLogTask={selfAdd.onLogTask}
              onTaskDone={id => completeOnHub('self', id)}
              onTaskUndo={id => syncSelf(toggleSelfComplete(id))}
              // Star = the Self card's Starred list; Pin (there) is what sends it to Priority.
              onTaskStar={id => syncSelf(toggleSelfStar(id))}
              onTaskMove={(id, home) => { moveSelfTask(id, 'self', home); syncSelf(loadSelfItems()); }}
              onStatus={(id, status) => setCaptures(setCaptureStatus(id, status))}
              onPatch={(id, patch) => setCaptures(updateCapture(id, patch))}
              onPromote={promoteCapture}
            />
  );
  return (
    <SiteListsContext.Provider value={{ store: displaySiteLists, snapshots: taskPools, complete: (site, taskId) => completeOnHub(site, taskId), reopen: (site, taskId) => reopenOnHub(site, taskId), doneOf: (site, taskId) => { const e = ledger.entries[`${site}::${taskId}`]; return e?.title ? { title: e.title, at: e.completedAt } : undefined; } }}>
    <main className={`frontier-shell sk-on theme-${active === 'home' || active === 'settings' || active === 'why' || active === 'money' || active === 'body' || active === 'marvel' || active === 'musichub' || active === 'map' ? 'home' : active}`} data-color-mode={magician ? 'dark' : theme}>
      <StickerShell
        active={active}
        enter={enter}
        unfinished={unfinished}
        openFocus={() => setFocusOpen(true)}
        onRefresh={() => void refreshEverything()}
        syncing={connectorSyncing}
        snapshots={visibleSnapshots}
        syncLabel={updatedLabel(
          Object.values(visibleSnapshots)
            .map(item => item.refreshedAt)
            .filter(Boolean)
            .sort()
            .at(-1) || '',
        )}
        theme={theme}
        onToggleTheme={() => setTheme(t => (t === 'dark' ? 'light' : 'dark'))}
      >
      {active === 'home' ? (
        <HomeView
          key={rolledDay}
          enter={enter}
          onRefresh={() => void refreshEverything()}
          syncing={connectorSyncing}
          snapshots={visibleSnapshots}
          openSource={openSource}
          onCompleteFeatured={(source, item) => completeOnHub(source, item.id)}
          onCompleteTask={(source, task) => completeOnHub(source, task.id)}
          onStarTask={(source, task) => starOnHub(source, task)}
          completionStats={completionStats}
          ledger={visibleLedger}
          schedule={schedule}
          moneyDues={moneyDues}
          calTasks={calTasks}
          onTaskDone={(t: CalTask) => {
            if (!t.selfId) return;
            if (t.done) syncSelf(toggleSelfComplete(t.selfId));
            else completeOnHub('self', t.selfId);
          }}
          onAddPrep={(target, title, due) => syncSelf(addSelfItem(title, '', { due, forEvent: target }))}
          unfinished={unfinished}
          openFocus={() => setFocusOpen(true)}
          money={moneyPage}
          grounding={<RhythmGrounding goals={goalsData} enter={enter} />}
          onBillPaid={payBill
          }
          focusConfig={focusConfig}
          renderSorting={entries =>
            focusConfig ? (
              <NeedsSorting
                entries={entries}
                areas={focusConfig.areas}
                goals={goalsData}
                links={goalLinks}
                captures={captures}
                openSorting={() => enter('settings')}
              />
            ) : null
          }
          renderCenter={(overdue, bills) => (
            <CenterView
              ledger={visibleLedger}
              habits={habitSchedule}
              overdue={overdue}
              bills={bills}
              pursuits={activePursuits(snapshots.income)}
              money={centerMoney}
            />
          )}
          renderBalance={period =>
            focusConfig ? (
              <BalanceStrip
                window={period}
                suggestions={chargeSuggestions}
                ledger={visibleLedger}
                config={focusConfig}
                today={todayAvail}
                settings={balanceSettings}
                onSaveSettings={paces => setBalanceSettings(saveBalanceSettings(paces))}
              />
            ) : null
          }
          capturesPanel={capturesPanelEl}
          jots={{
            captures,
            areas: focusConfig?.areas || [],
            onStatus: (id, status) => setCaptures(setCaptureStatus(id, status)),
            onPatch: (id, patch) => setCaptures(updateCapture(id, patch)),
            onPromote: promoteCapture,
          }}
        />
      ) : active === 'money' ? (
        moneyPage
      ) : active === 'map' ? (
        <MapView snapshots={visibleSnapshots} enter={enter} />
      ) : active === 'body' || active === 'marvel' || active === 'musichub' ? (
        <LogsView id={active} />
      ) : active === 'why' ? (
        <WhyView goalsPanel={whyPanel} goals={goalsData} snapshots={visibleSnapshots} bills={moneyDues} links={goalLinks} ledger={visibleLedger} captures={captures} enter={enter} />
      ) : active === 'settings' ? (
        <div className="settings-view">
          <SiteIconSettings />
          <FlowSyncReview />
          <TaskSorting
            snapshots={visibleSnapshots}
            ledger={visibleLedger}
            config={focusConfig}
            goals={goalsData}
            links={goalLinks}
            captures={captures}
          />
        </div>
      ) : (
        <SourceView
          sourceId={active}
          capturesPanel={capturesPanelEl}
          focusGoals={<SiteFocus target={active} income={visibleSnapshots.income} events={(schedule?.events || []).map(e => ({ id: e.id, title: e.title, start: e.start, allDay: e.allDay }))} bills={moneyDues} openFinance={(id, tab) => { requestOpenDebt(id, tab); enter('money'); }} />}
          snapshot={visibleSnapshots[active]}
          openSource={() => openSource(active)}
          onCompleteFeatured={(item: FeaturedItem) => completeOnHub(active, item.id)}
          onCompleteTask={(task: TaskItem) => completeOnHub(active, task.id)}
          onStarTask={(task: TaskItem) => starOnHub(active, task)}
          selfItems={selfItems}
          onSelfAdd={(title, detail) => syncSelf(addSelfItem(title, detail))}
          onSelfComplete={id => syncSelf(toggleSelfComplete(id))}
          onSelfStar={id => syncSelf(toggleSelfStar(id))}
          voiceMemos={
            <>
              <VoiceMemoList
                memos={captures.filter(c => c.kind === 'voice' && c.status !== 'dropped' && !catchListOf(c))}
                onStatus={(id, status) => setCaptures(setCaptureStatus(id, status))}
                onSort={(m, to) => setCaptures(updateCapture(m.id, catchPatch(m, to)))}
                onPromote={promoteCapture}
              />
              <CatchLists captures={captures.filter(c => c.status !== 'dropped')} areas={focusConfig?.areas || []} onStatus={(id, status) => setCaptures(setCaptureStatus(id, status))} onPatch={(id, patch) => setCaptures(updateCapture(id, patch))} onPromote={promoteCapture} />
            </>
          }
        />
      )}
      </StickerShell>
      {import.meta.env.VITE_LOCAL_PREVIEW === 'true' && <aside className="preview-banner" style={{position:'fixed',bottom:0,left:0,right:0,padding:'10px 20px',background:'#202824',color:'#fff',zIndex:9999}}>Local review · live writes disabled · <a href="/flow/#sync">Open Flow connections</a></aside>}
      <SelfProjectHost bills={moneyDues} events={(schedule?.events || []).map(e => ({ id: e.id, title: e.title, start: e.start, allDay: e.allDay }))} openFinance={(id, tab) => { requestOpenDebt(id, tab); enter('money'); }} />
      <UpdateNotice />
      {import.meta.env.VITE_LOCAL_PREVIEW !== 'true' && <BackupGuard />}
      <SiteListHost />
      <PayLaterGroupHost bills={moneyDues} paidAt={paidAt} />
      <ResearchHost />
      <HabitReviewHost />
      <MoneyPanelHost model={moneyModel} dues={moneyDues} monthDues={monthDues} paidAt={paidAt} onPaid={payBill} />
      <BillFollowUpPop />
      <MoneyWatchHost />
      <PayLaterRestartsImport />
      <MoneyQuickAddHost model={moneyModel} dues={moneyDues} onSave={sheet.save} />
      <QuickAddHost {...selfAdd} />
      <DebtPopHost />
      <FocusDrawer
        open={focusOpen}
        close={() => setFocusOpen(false)}
        focus={focus}
        setFocus={setFocus}
        enter={enter}
        snapshots={visibleSnapshots}
        bills={moneyDues.filter(b => !b.skipped)}
        schedule={schedule}
        onCompleteItem={(source, item) => {
          const due = moneyDues.find(b => b.key === item.id);
          if (source === 'radall' && due) payBill(due);
          else completeOnHub(source, item.id);
        }}
      />
      {import.meta.env.VITE_LOCAL_PREVIEW !== 'true' && <SourceBridges register={registerFrame} />}
      {pendingArea && focusConfig ? (
        <AreaPicker
          title={pendingArea.title}
          sourceName={sourceById[pendingArea.source].shortName}
          areas={focusConfig.areas}
          goals={goalsData}
          suggested={
            pendingArea.area ||
            focusConfig.areas.find(a => a.sourceMap.some(r => r.source === pendingArea.source && !r.match))?.id
          }
          initialGoal={pendingArea.goal}
          onPick={choice => {
            const p = pendingArea;
            setPendingArea(null);
            // Remember it, so the same task (or every task from this site) sorts itself next time.
            saveTaskRule(choice.wholeSource ? sourceRuleKey(p.source) : taskRuleKey(p.source, p.title, p.id), {
              area: choice.area,
              goal: choice.goal,
            });
            completeOnHub(p.source, p.id, choice.area);
          }}
          onCancel={() => setPendingArea(null)}
        />
      ) : null}
      <CompletionLog enter={enter} />
    </main>
    </SiteListsContext.Provider>
  );
}
