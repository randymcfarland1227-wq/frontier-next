/**
 * Copies each Run agent result into Money › Summary › Fetching Refresh (Randy, Dec 23). The run itself can't
 * write the log (that needs the backup key), so Life Hub does it when it reads the money sheet, or when a
 * result is pasted. One entry per run, fixed id, made once (a removed entry stays removed).
 */
import { agentRefreshEntry, agentRefreshId, sheetRuns, type AgentResult } from './agentTasks';
import { localDayKey } from './dayKey';
import type { MoneySnapshot } from './money';
import { loadMoneyMeta } from './moneyMeta';
import { addRefreshEntry, REFRESH_PREFIX } from './refreshLog';

/** Add the log entry for one run unless it's already there (or was removed). Returns true when added. */
export function copyRunToRefresh(id: string, result: AgentResult, meta = loadMoneyMeta(), today = new Date()): boolean {
  const entryId = agentRefreshId(id, result);
  if (meta[`${REFRESH_PREFIX}${entryId}`]) return false;
  addRefreshEntry(agentRefreshEntry(id, result, localDayKey(today)));
  return true;
}

/** Every run in the sheet's Agent results tab that isn't in the log yet. Returns how many were added. */
export function copySheetRunsToRefresh(snap: MoneySnapshot | null): number {
  const runs = sheetRuns(snap);
  if (!runs.length) return 0;
  const meta = loadMoneyMeta();
  return runs.filter(r => copyRunToRefresh(r.id, r.result, meta)).length;
}
