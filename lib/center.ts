/**
 * Center (Home › Today view): each life area placed in a chakra on a figure drawn in light.
 * Pure data only; app/components/CenterView.tsx draws it. Reads Balance, goals, the completion
 * ledger and overdue bills. Never writes anything.
 */
import type { CompletionLedger } from './completions';
import type { FocusAreaConfig, FocusAreaId } from './focusAreas';
import { dayKey, entryArea, PROGRESS_LABEL, type EnergyReport, type EnergyWindow, type Progress, type Suggestion } from './energy';
import type { Goal } from './goals';
import type { BillDue } from './schedule';
import { isRealCompletion } from './syncState';

export type ChakraId = 'crown' | 'eye' | 'throat' | 'heart' | 'solar' | 'sacral' | 'root';

/** Name, colour, height on the figure (share of its height from the crown), petals on its wheel. */
export const CHAKRAS: Record<ChakraId, { name: string; color: string; y: number; petals: number }> = {
  crown: { name: 'Crown', color: '#b47aff', y: 0.006, petals: 12 },
  eye: { name: 'Third eye', color: '#6f6bff', y: 0.05, petals: 2 },
  throat: { name: 'Throat', color: '#35a9ff', y: 0.135, petals: 16 },
  heart: { name: 'Heart', color: '#33d17f', y: 0.235, petals: 12 },
  solar: { name: 'Solar plexus', color: '#ffd23a', y: 0.32, petals: 10 },
  sacral: { name: 'Sacral', color: '#ff8a2a', y: 0.41, petals: 6 },
  root: { name: 'Root', color: '#ff4a3d', y: 0.485, petals: 4 },
};
export const CHAKRA_ORDER: ChakraId[] = ['crown', 'eye', 'throat', 'heart', 'solar', 'sacral', 'root'];

/** Where each area sits: its chakra, a short name, which column its reading goes in, and its offset from the spine. */
export const CENTER_PLACES: Record<string, { chakra: ChakraId; short: string; side: 'l' | 'r'; dx: number }> = {
  self: { chakra: 'crown', short: 'Mind', side: 'l', dx: 0 },
  work: { chakra: 'eye', short: 'Career', side: 'r', dx: 0 },
  creative: { chakra: 'throat', short: 'Music', side: 'l', dx: 0 },
  connection: { chakra: 'heart', short: 'People', side: 'r', dx: 0 },
  venture: { chakra: 'solar', short: 'Ventures', side: 'l', dx: -0.026 },
  marvel: { chakra: 'solar', short: 'Marvel', side: 'r', dx: 0.026 },
  body: { chakra: 'sacral', short: 'Body', side: 'l', dx: 0 },
  money: { chakra: 'root', short: 'Money', side: 'l', dx: -0.026 },
  home: { chakra: 'root', short: 'Home', side: 'r', dx: 0.026 },
};

export type CenterArea = {
  id: FocusAreaId;
  name: string;
  chakra: ChakraId;
  side: 'l' | 'r';
  dx: number;
  /** done ÷ goal as a percent, for the glow (an area with nothing on its plate reads as steady) */
  level: number;
  /** Ring fill, 0–100 */
  pct: number;
  progress: Progress;
  status: string;
  /** Its current goal from Goals hub, if one is set */
  goal: string | null;
  /** Last 7 days, oldest first: something in this area was done that day */
  days: boolean[];
  fact: string;
  warn: boolean;
};

const HORIZON_RANK: Record<string, number> = { now: 0, quarter: 1, year: 2 };
const money = (n: number) => `$${Math.round(n).toLocaleString('en-US')}`;
const WHEN: Record<EnergyWindow, string> = { today: 'today', last7: 'in 7 days', month: 'this month', all: 'so far' };

export function lastDaysDone(ledger: CompletionLedger, config: FocusAreaConfig, now = new Date(), n = 7): Record<string, boolean[]> {
  const keys = Array.from({ length: n }, (_, i) => dayKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() - (n - 1 - i))));
  const index = new Map(keys.map((k, i) => [k, i]));
  const out: Record<string, boolean[]> = {};
  for (const a of config.areas) out[a.id] = keys.map(() => false);
  for (const e of Object.values(ledger.entries)) {
    if (!isRealCompletion(e) || config.excludeSources?.includes(e.source)) continue;
    const i = index.get(dayKey(new Date(e.completedAt)));
    if (i === undefined) continue;
    const area = entryArea(config, e);
    if (area && out[area]) out[area][i] = true;
  }
  return out;
}

export function buildCenter(opts: {
  report: EnergyReport;
  ledger: CompletionLedger;
  config: FocusAreaConfig;
  goals: Goal[];
  overdue: BillDue[];
  suggestions?: Record<string, Suggestion[]>;
  now?: Date;
}): CenterArea[] {
  const { report, ledger, config, goals, overdue, suggestions = {}, now = new Date() } = opts;
  const days = lastDaysDone(ledger, config, now);
  const out: CenterArea[] = [];
  for (const a of report.areas) {
    const place = CENTER_PLACES[a.id];
    if (!place) continue;
    const goal = goals
      .filter((g) => g.status === 'active' && g.focusAreaId === a.id)
      .sort((x, y) => (HORIZON_RANK[x.horizon || ''] ?? 3) - (HORIZON_RANK[y.horizon || ''] ?? 3))[0];
    let fact: string;
    let warn = false;
    const late = a.id === 'money' ? overdue : [];
    if (late.length) {
      const sum = late.reduce((s, d) => s + (d.bill.amount || 0), 0);
      fact = `${late.length} ${late.length === 1 ? 'bill' : 'bills'} overdue${sum ? ` · ${money(sum)}` : ''}`;
      warn = true;
    } else if (a.progress === 'charge') {
      const next = suggestions[a.id]?.[0];
      fact = next ? `Next: ${next.title}` : `${a.toInLine} more to In-Line`;
    } else if (a.idle) {
      fact = 'Nothing on its plate';
    } else {
      fact = `${a.done} done ${WHEN[report.window]}`;
    }
    out.push({
      id: a.id,
      name: place.short,
      chakra: place.chakra,
      side: place.side,
      dx: place.dx,
      level: a.idle ? 80 : Math.min(112, a.ratio * 100),
      pct: a.idle ? 0 : Math.min(100, Math.round(a.ratio * 100)),
      progress: a.progress,
      status: PROGRESS_LABEL[a.progress],
      goal: goal ? goal.title : null,
      days: days[a.id] || [],
      fact,
      warn,
    });
  }
  return out;
}

/** "6 of your 9 areas are bright this week. Money and Music need you most." */
export function centerSummary(areas: CenterArea[], window: EnergyWindow): string {
  const low = areas.filter((a) => a.progress === 'charge').map((a) => a.name);
  const when = { today: 'today', last7: 'over 7 days', month: 'this month', all: 'so far' }[window];
  const list = low.length < 2 ? low.join('') : `${low.slice(0, -1).join(', ')} and ${low[low.length - 1]}`;
  return `${areas.length - low.length} of your ${areas.length} areas are bright ${when}.` + (low.length ? ` ${list} ${low.length > 1 ? 'need' : 'needs'} you most.` : '');
}
