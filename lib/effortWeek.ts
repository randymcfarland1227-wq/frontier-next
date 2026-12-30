/**
 * How many times each Goals hub effort was worked on in the last 7 days. Same counting as Why › Goals & Effort
 * (WhyPanel): links and sorting rules first, then the TickTick items Flow ties to the goal.
 */
import flowMap from '../public/data/flow-map.json';
import type { Capture } from './captures';
import type { CompletionLedger } from './completions';
import { goalMomentum, type Goal, type GoalLink } from './goals';
import { taskTitleKey, type TaskRuleMap } from './taskRules';

type FlowRecord = { title: string; goalIds?: string[]; primaryGoal?: string | null; credit?: boolean };
const RECORDS = (flowMap as { records: FlowRecord[] }).records.filter((r) => r.credit !== false);

export function effortWeek(goals: Goal[], links: GoalLink[], ledger: CompletionLedger, captures: Capture[], rules: TaskRuleMap, now = Date.now()): Record<string, number> {
  const start = now - 7 * 864e5;
  const recent = Object.values(ledger.entries).filter((e) => e.source === 'ticktick' && Date.parse(e.completedAt) >= start);
  const out: Record<string, number> = {};
  for (const g of goals) {
    const titles = new Set(RECORDS.filter((r) => r.primaryGoal === g.id || (r.goalIds || []).includes(g.id)).map((r) => taskTitleKey(r.title)));
    const fromFlow = recent.filter((e) => titles.has(taskTitleKey(e.title)) && rules[`ticktick::t:${taskTitleKey(e.title)}`]?.goal !== g.id).length;
    out[g.id] = goalMomentum(g.id, links, ledger, captures, 7, rules) + fromFlow;
  }
  return out;
}
