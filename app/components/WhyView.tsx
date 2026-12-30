'use client';

import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { readSaved, writeSaved } from '../../lib/storage';
import type { GoalLink, GoalsData } from '../../lib/goals';
import type { Capture } from '../../lib/captures';
import type { CompletionLedger } from '../../lib/completions';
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
import { WhyLogs } from './WhyLogs';
import { VisionView } from './VisionView';
import { useShortTermFocus } from './FocusSection';
import { buildCatalog } from './PriorityBoard';

const FLOW_URL = 'https://randymcfarland1227-wq.github.io/flow-hub/';
const TAB_KEY = 'lifehub-why-tab';
const PANE_KEY = 'lifehub-why-goals-pane';

/**
 * Why: Summary (last month's reviews + goals overview), 2027 Vision (shown as "2027 Vision", Randy Dec 30; the life he wants and what it takes, lib/vision.ts), Goals & Effort (one tab, a switch top-right between the goals-with-attached-work
 * view — the structure items link to for review — and the whole Flow site embedded), Logs (guided recurring logs + big overviews,
 * lib/being.ts, LogsView) and Being (freeform reflections, lib/reflections.ts). The chosen tab and pane are remembered per device.
 */
type WhyTab = 'summary' | 'vision' | 'goals' | 'logs' | 'being';
type GoalsPane = 'goals' | 'flow';
const TABS: WhyTab[] = ['summary', 'vision', 'goals', 'logs', 'being'];
const TAB_LABEL: Record<WhyTab, string> = { summary: 'Summary', vision: '2027 Vision', goals: 'Goals & Effort', logs: 'Logs', being: 'Being' };

export function WhyView({
  goalsPanel,
  goals,
  snapshots,
  bills,
  links,
  ledger,
  captures,
  enter,
}: {
  goalsPanel: ReactNode;
  goals: GoalsData | null;
  snapshots: Record<SourceId, SourceSnapshot>;
  bills: BillDue[];
  /** What was worked on lately, for Vision's everyday efforts */
  links: GoalLink[];
  ledger: CompletionLedger;
  captures: Capture[];
  enter: (id: SpaceId) => void;
}) {
  const [tab, setTab] = useState<WhyTab>(() => {
    const saved = readSaved<string>(TAB_KEY, 'summary');
    if (saved === 'flow') return 'goals'; // the old separate Flow tab
    return TABS.includes(saved as WhyTab) ? (saved as WhyTab) : 'summary';
  });
  const [pane, setPane] = useState<GoalsPane>(() => {
    const saved = readSaved<string>(PANE_KEY, '');
    if (saved === 'flow' || saved === 'goals') return saved;
    return readSaved<string>(TAB_KEY, '') === 'flow' ? 'flow' : 'goals';
  });
  const pick = (t: WhyTab) => {
    setTab(t);
    writeSaved(TAB_KEY, t);
  };
  const pickPane = (p: GoalsPane) => {
    setPane(p);
    writeSaved(PANE_KEY, p);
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
    else if (r.kind === 'goal') {
      pickPane('goals');
      pick('goals');
    }
    else if (r.kind === 'bill') {
      const due = nearestDue(bills, r.id);
      if (due) openBillPop(due.key);
    } else if (r.kind === 'task') {
      // A task's pop-out belongs to Doing Now on Home.
      enter('home');
      window.setTimeout(() => openTaskPanel(r.id), 120);
    }
  };
  return (
    <div className="settings-view why-view">
      <div className="why-tabs">
        <div className="seg" role="tablist" aria-label="Why">
          {TABS.map((t) => (
            <button key={t} type="button" role="tab" aria-selected={tab === t} className={tab === t ? 'active' : ''} onClick={() => pick(t)}>
              {TAB_LABEL[t]}
            </button>
          ))}
        </div>
        {tab === 'goals' ? (
          <div className="why-pane-pick">
            {pane === 'flow' ? (
              <a className="row-action ghost" href={FLOW_URL} target="_blank" rel="noopener noreferrer">
                Open Flow ↗
              </a>
            ) : null}
            <div className="seg why-pane-seg" role="tablist" aria-label="Goals & Effort view">
              <button type="button" role="tab" aria-selected={pane === 'goals'} className={pane === 'goals' ? 'active' : ''} onClick={() => pickPane('goals')}>
                Goals &amp; work
              </button>
              <button type="button" role="tab" aria-selected={pane === 'flow'} className={pane === 'flow' ? 'active' : ''} onClick={() => pickPane('flow')}>
                Flow
              </button>
            </div>
          </div>
        ) : null}
      </div>
      {tab === 'summary' ? (
        <WhySummary goals={goals} />
      ) : tab === 'vision' ? (
        <VisionView goals={goals} links={links} ledger={ledger} captures={captures} onGoals={() => { pickPane('goals'); pick('goals'); }} />
      ) : tab === 'being' ? (
        <BeingView catalog={catalog} onOpenRef={openRef} onOpenLogs={() => pick('logs')} />
      ) : tab === 'logs' ? (
        <WhyLogs
          ledger={ledger}
          enter={enter}
          onBeing={() => pick('being')}
          onGoals={() => {
            pickPane('goals');
            pick('goals');
          }}
        />
      ) : pane === 'flow' ? (
        <iframe className="why-flow-frame" src={FLOW_URL} title="Flow — goals and routines" loading="lazy" />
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
