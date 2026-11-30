import type { MoneyModel } from './money';
import { metaName } from './moneyMeta';

/**
 * What is really owed per pay-later provider: every Full Ledger payment not yet paid on Life Hub
 * (past-due ones included). The sheet's "X Sum" cells also count paid rows, so they run high.
 * Keyed by metaName(provider).
 */
export function payLaterOwed(model: MoneyModel | null | undefined, paidAt: Record<string, string>): Map<string, number> {
  const out = new Map<string, number>();
  for (const i of model?.items || []) {
    if (i.kind !== 'paylater' || i.projected || i.skipped || paidAt[i.id] || !i.provider) continue;
    const k = metaName(i.provider);
    out.set(k, Math.round(((out.get(k) || 0) + (i.amount || 0)) * 100) / 100);
  }
  return out;
}

export const payLaterOwedTotal = (owed: Map<string, number>) => Math.round([...owed.values()].reduce((s, n) => s + n, 0) * 100) / 100;
