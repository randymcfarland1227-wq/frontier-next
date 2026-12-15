/**
 * Center (Home › Today view): each life area placed in the chakra whose traditional meaning it
 * matches, on a figure drawn in light. Pure data only; app/components/CenterView.tsx draws it.
 * Reads Balance, goals, the completion ledger and overdue bills. Never writes anything.
 *
 * The seven chakras and what each one stands for (the common reading, as in Anodea Judith's
 * "Wheels of Life"): root = safety, the body's needs, money and home; sacral = feeling, pleasure
 * and play; solar plexus = will, confidence and ambition; heart = love and care; throat = voice and
 * expression; third eye = insight and clear thinking; crown = purpose and spirit.
 */
import type { CompletionLedger } from './completions';
import type { FocusAreaConfig } from './focusAreas';
import { dayKey, entryArea, PROGRESS_LABEL, type EnergyReport, type EnergyWindow, type Progress, type Suggestion } from './energy';
import type { Goal } from './goals';
import type { BillDue } from './schedule';
import { isRealCompletion } from './syncState';

export type ChakraId = 'crown' | 'eye' | 'throat' | 'heart' | 'solar' | 'sacral' | 'root';

export type Chakra = {
  name: string;
  /** Sanskrit name */
  sanskrit: string;
  /** What it stands for, in a few words */
  theme: string;
  color: string;
  /** Height on the figure, as a share of its height from the top of the head */
  y: number;
  petals: number;
};

export const CHAKRAS: Record<ChakraId, Chakra> = {
  crown: { name: 'Crown', sanskrit: 'Sahasrara', theme: 'purpose & spirit', color: '#b47aff', y: 0.006, petals: 12 },
  eye: { name: 'Third eye', sanskrit: 'Ajna', theme: 'insight & clarity', color: '#6f6bff', y: 0.05, petals: 2 },
  throat: { name: 'Throat', sanskrit: 'Vishuddha', theme: 'voice & expression', color: '#35a9ff', y: 0.135, petals: 16 },
  heart: { name: 'Heart', sanskrit: 'Anahata', theme: 'love & care', color: '#33d17f', y: 0.235, petals: 12 },
  solar: { name: 'Solar plexus', sanskrit: 'Manipura', theme: 'will & drive', color: '#ffd23a', y: 0.32, petals: 10 },
  sacral: { name: 'Sacral', sanskrit: 'Svadhisthana', theme: 'feeling & pleasure', color: '#ff8a2a', y: 0.41, petals: 6 },
  root: { name: 'Root', sanskrit: 'Muladhara', theme: 'safety & foundation', color: '#ff4a3d', y: 0.485, petals: 4 },
};
/** Top of the head to the base of the spine */
export const CHAKRA_ORDER: ChakraId[] = ['crown', 'eye', 'throat', 'heart', 'solar', 'sacral', 'root'];

/** The Crown reading isn't an area: it's how the goals on the Why page are moving. */
export const PURPOSE_ID = 'purpose';

type Place = { chakra: ChakraId; short: string; side: 'l' | 'r'; dx: number; dy: number };

/**
 * Where each reading sits. Each column runs top to bottom in chakra order so the light threads
 * never cross. dx / dy nudge lights that share a chakra apart (share of figure height).
 */
export const CENTER_PLACES: Record<string, Place> = {
  [PURPOSE_ID]: { chakra: 'crown', short: 'Purpose', side: 'l', dx: 0, dy: 0 },
  // Reading, journaling, Healthy Minds sessions, grounding: a clear, quiet mind.
  self: { chakra: 'eye', short: 'Mind', side: 'r', dx: 0, dy: 0 },
  // Guitar, vocals, production: his voice and what he puts out into the world.
  creative: { chakra: 'throat', short: 'Music', side: 'l', dx: 0, dy: 0 },
  // Caring for Marvel, and the people he's close to.
  marvel: { chakra: 'heart', short: 'Marvel', side: 'l', dx: -0.028, dy: 0 },
  connection: { chakra: 'heart', short: 'People', side: 'r', dx: 0.028, dy: 0 },
  // Ambition and the will to act: his career and what he builds on his own.
  venture: { chakra: 'solar', short: 'Ventures', side: 'l', dx: -0.028, dy: 0 },
  work: { chakra: 'solar', short: 'Career', side: 'r', dx: 0.028, dy: 0 },
  // The foundation: money, a steady home, and the body's needs (food, sleep, strength).
  money: { chakra: 'root', short: 'Money', side: 'l', dx: -0.03, dy: 0.004 },
  body: { chakra: 'root', short: 'Body', side: 'r', dx: 0, dy: -0.014 },
  home: { chakra: 'root', short: 'Home', side: 'r', dx: 0.03, dy: 0.004 },
};

export type CenterArea = {
  /** An area id, or PURPOSE_ID */
  id: string;
  name: string;
  chakra: ChakraId;
  side: 'l' | 'r';
  dx: number;
  dy: number;
  /** done ÷ goal as a percent, for the glow (an area with nothing on its plate reads as steady) */
  level: number;
  /** Ring fill, 0–100 */
  pct: number;
  progress: Progress;
  status: string;
  /** Last 7 days, oldest first: something in this area was done that day (empty for Purpose) */
  days: boolean[];
  fact: string;
  /** Purpose only: which goals are slipping, shown where an area shows its 7 days */
  note?: string;
  warn: boolean;
};

const money = (n: number) => `$${Math.round(n).toLocaleString('en-US')}`;
const WHEN: Record<EnergyWindow, string> = { today: 'today', last7: 'in 7 days', month: 'this month', all: 'so far' };
const listOf = (names: string[]) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`);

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

/** Crown: how the goals on the Why page are moving, from their latest Goals hub review. */
export function purposeReading(goals: Goal[]): CenterArea {
  const place = CENTER_PLACES[PURPOSE_ID];
  const active = goals.filter((g) => g.status === 'active');
  const rated = active.filter((g) => g.review);
  const is = (g: Goal, m: string) => String(g.review?.momentum || '').toLowerCase() === m;
  const on = rated.filter((g) => is(g, 'on track'));
  const behind = rated.filter((g) => is(g, 'slipping') || is(g, 'stalled'));
  const share = rated.length ? on.length / rated.length : 0;
  const progress: Progress = !rated.length ? 'inline' : share >= 0.8 ? 'onfire' : share >= 0.5 ? 'inline' : 'charge';
  let fact: string;
  let note: string;
  if (!active.length) {
    fact = 'No goals set on the Why page';
    note = '';
  } else if (!rated.length) {
    fact = `${active.length} ${active.length === 1 ? 'goal' : 'goals'}, none reviewed yet`;
    note = '';
  } else {
    fact = `${on.length} of ${rated.length} goals on track`;
    note = behind.length
      ? `Slipping: ${listOf(behind.slice(0, 2).map((g) => g.title))}${behind.length > 2 ? ` +${behind.length - 2} more` : ''}`
      : 'Every reviewed goal is on track';
  }
  return {
    id: PURPOSE_ID,
    name: place.short,
    chakra: place.chakra,
    side: place.side,
    dx: place.dx,
    dy: place.dy,
    level: rated.length ? Math.round(share * 110) : 80,
    pct: Math.round(share * 100),
    progress,
    status: rated.length ? PROGRESS_LABEL[progress] : 'Not reviewed',
    days: [],
    fact,
    note,
    warn: false,
  };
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
  const out: CenterArea[] = [purposeReading(goals)];
  for (const a of report.areas) {
    const place = CENTER_PLACES[a.id];
    if (!place || a.id === PURPOSE_ID) continue;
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
      dy: place.dy,
      level: a.idle ? 80 : Math.min(112, a.ratio * 100),
      pct: a.idle ? 0 : Math.min(100, Math.round(a.ratio * 100)),
      progress: a.progress,
      status: PROGRESS_LABEL[a.progress],
      days: days[a.id] || [],
      fact,
      warn,
    });
  }
  // Head to spine base, so each column reads in chakra order.
  const rank = (x: CenterArea) => CHAKRA_ORDER.indexOf(x.chakra) * 10 + x.dy * 100;
  return out.sort((x, y) => rank(x) - rank(y));
}

/** "7 of your 9 areas are bright over 7 days. Your root needs you most: Money and Home." */
export function centerSummary(areas: CenterArea[], window: EnergyWindow): string {
  const mine = areas.filter((a) => a.id !== PURPOSE_ID);
  const low = mine.filter((a) => a.progress === 'charge');
  const when = { today: 'today', last7: 'over 7 days', month: 'this month', all: 'so far' }[window];
  let tail = '';
  if (low.length) {
    const chakras = [...new Set(low.map((a) => a.chakra))];
    const names = listOf(low.map((a) => a.name));
    tail =
      chakras.length === 1
        ? ` Your ${CHAKRAS[chakras[0]].name.toLowerCase()} needs you most: ${names}.`
        : ` ${names} ${low.length > 1 ? 'need' : 'needs'} you most.`;
  }
  return `${mine.length - low.length} of your ${mine.length} areas are bright ${when}.${tail}`;
}
