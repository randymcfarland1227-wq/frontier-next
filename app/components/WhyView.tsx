'use client';

import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { readSaved, writeSaved } from '../../lib/storage';
import type { GoalsData } from '../../lib/goals';
import type { BillDue } from '../../lib/schedule';
import type { SourceId, SourceSnapshot, SpaceId } from '../../lib/types';
import { sourceById } from '../../lib/sources';
import { isProject, openProject } from '../../lib/selfProjects';
import { openBillPop } from '../../lib/finLinks';
import { loadSiteLists, openSiteList } from '../../lib/siteLists';
import { openTaskPanel } from '../../lib/priorityPins';
import { OPEN_REFLECTION_EVENT, type ReflectionRef } from '../../lib/reflections';
import { WhySummary } from './WhySummary';
import { BeingView, type RefOption } from './BeingView';
import { useShortTermFocus } from './FocusSection';
import { buildCatalog } from './PriorityBoard';

const FLOW_URL = 'https://randymcfarland1227-wq.github.io/flow-hub/';
const TAB_KEY = 'lifehub-why-tab';

/**
 * Why: a Summary (last month's reviews + goals overview), Flow (goals, routines, the whole system) embedded right here — it's the place Randy goes
 * most — plus the existing goals-with-attached-work view, and Being (freeform reflections, lib/reflections.ts). The chosen tab is remembered per device.
 * The weekly prompted logs that used to live in Being open inside Flow (its Logs page, `#logs`).
 */
type WhyTab = 'summary' | 'flow' | 'goals' | 'being';
const TABS: WhyTab[] = ['summary', 'flow', 'goals', 'being'];

export function WhyView({
  goalsPanel,
  goals,
  snapshots,
  bills,
  enter,
}: {
  goalsPanel: ReactNode;
  goals: GoalsData | null;
  snapshots: Record<SourceId, SourceSnapshot>;
  bills: BillDue[];
  enter: (id: SpaceId) => void;
}) {
  const [tab, setTab] = useState<WhyTab>(() => {
    const saved = readSaved<string>(TAB_KEY, 'summary') as WhyTab;
    return TABS.includes(saved) ? saved : 'summary';
  });
  const [flowPage, setFlowPage] = useState('');
  const pick = (t: WhyTab) => {
    setTab(t);
    writeSaved(TAB_KEY, t);
  };
  // A Self catch's "From a reflection" link: show Being (BeingView opens the reflection itself).
  useEffect(() => {
    const show = () => setTab('being');
    window.addEventListener(OPEN_REFLECTION_EVENT, show);
    return () => window.removeEventListener(OPEN_REFLECTION_EVENT, show);
  }, []);

  const catalog = useRefCatalog(snapshots, bills, goals);
  const openRef = (r: ReflectionRef) => {
    if (r.kind === 'focus') openProject(r.id);
    else if (r.kind === 'list') openSiteList(r.id);
    else if (r.kind === 'goal') pick('goals');
    else if (r.kind === 'bill') {
      const due = nearestDue(bills, r.id);
      if (due) openBillPop(due.key);
    } else if (r.kind === 'task') {
      // A task's pop-out belongs to Doing Now on Home.
      enter('home');
      window.setTimeout(() => openTaskPanel(r.id), 120);
    }
  };
  const flowSrc = flowPage ? `${FLOW_URL}#${flowPage}` : FLOW_URL;

  return (
    <div className="settings-view why-view">
      <div className="why-tabs">
        <div className="seg" role="tablist" aria-label="Why">
          <button type="button" role="tab" aria-selected={tab === 'summary'} className={tab === 'summary' ? 'active' : ''} onClick={() => pick('summary')}>
            Summary
          </button>
          <button type="button" role="tab" aria-selected={tab === 'flow'} className={tab === 'flow' ? 'active' : ''} onClick={() => pick('flow')}>
            Flow
          </button>
          <button type="button" role="tab" aria-selected={tab === 'goals'} className={tab === 'goals' ? 'active' : ''} onClick={() => pick('goals')}>
            Goals &amp; work
          </button>
          <button type="button" role="tab" aria-selected={tab === 'being'} className={tab === 'being' ? 'active' : ''} onClick={() => pick('being')}>
            Being
          </button>
        </div>
        {tab === 'flow' ? (
          <a className="row-action ghost" href={flowSrc} target="_blank" rel="noopener noreferrer">
            Open Flow ↗
          </a>
        ) : null}
      </div>
      {tab === 'summary' ? (
        <WhySummary goals={goals} />
      ) : tab === 'being' ? (
        <BeingView
          catalog={catalog}
          onOpenRef={openRef}
          onOpenLogs={() => {
            setFlowPage('logs');
            pick('flow');
          }}
        />
      ) : tab === 'flow' ? (
        <iframe key={flowSrc} className="why-flow-frame" src={flowSrc} title="Flow — goals, routines and logs" loading="lazy" />
      ) : (
        goalsPanel || <p className="review-empty">Loading goals…</p>
      )}
    </div>
  );
}

/** The bill's nearest due date that isn't skipped (or any of its dates), so an old @link still opens the bill. */
function nearestDue(bills: BillDue[], billId: string): BillDue | undefined {
  const mine = bills.filter((b) => b.bill.id === billId);
  return mine.filter((b) => !b.skipped).sort((a, b) => Math.abs(a.days) - Math.abs(b.days))[0] || mine[0];
}

/** Everything an @ in a reflection can point at: focus cards and projects, goals, lists, bills and open tasks on every site. */
function useRefCatalog(snapshots: Record<SourceId, SourceSnapshot>, bills: BillDue[], goals: GoalsData | null): RefOption[] {
  const focus = useShortTermFocus();
  const now = focus.now[0];
  const weeks = focus.weeks[0];
  const ongoing = focus.ongoing[0];
  const nutrition = focus.nutrition[0];
  const marvel = focus.marvel[0];
  const fitness = focus.fitness[0];
  return useMemo(() => {
    const out: RefOption[] = [];
    const seen = new Set<string>();
    const add = (o: RefOption) => {
      const k = `${o.kind}:${o.id}`;
      if (!o.label?.trim() || seen.has(k)) return;
      seen.add(k);
      out.push(o);
    };
    for (const e of [...now, ...weeks, ...ongoing, ...nutrition, ...marvel, ...fitness])
      if (!e.done) add({ kind: 'focus', id: e.id, label: e.title, hint: isProject(e) ? 'Project' : 'Focus' });
    for (const g of goals?.goals || []) if (g.status !== 'done') add({ kind: 'goal', id: g.id, label: g.title, hint: 'Goal' });
    for (const list of Object.values(loadSiteLists()))
      if (!list.gone) add({ kind: 'list', id: list.id, label: list.name, hint: `${sourceById[list.site]?.shortName || 'Site'} list` });
    for (const b of bills) add({ kind: 'bill', id: b.bill.id, label: b.bill.name, hint: 'Bill' });
    for (const item of buildCatalog(snapshots, []).values()) add({ kind: 'task', id: item.key, label: item.title, hint: sourceById[item.source]?.shortName || 'Task' });
    return out;
  }, [now, weeks, ongoing, nutrition, marvel, fitness, goals, bills, snapshots]);
}
