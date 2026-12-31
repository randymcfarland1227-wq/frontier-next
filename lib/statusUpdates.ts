/**
 * Status updates in Daily Brief (Randy, Dec 31). Rows come from the daily status check through the schedule
 * snapshot (see lib/statusRows.ts for the whole path and the sheet format).
 *
 * Dismiss (the ✕ on a line): stored in the cloud-synced hidden list (lib/siteMoves.ts) as `status::<row id>`, so
 * phone and Mac match. A row id holds its day, so the next day's check brings the line back on its own.
 */
import { useEffect, useMemo, useState } from 'react';
import { readSaved } from './storage';
import { MONEY_FEED_EVENT, SCHEDULE_CACHE_KEY, parseMoneyWatch } from './moneyWatch';
import { isHidden, removeItem, restoreItem, useHiddenItems } from './siteMoves';
import { latestStatus, type StatusRow } from './statusRows';

export const STATUS_HIDE_SOURCE = 'status';

/** The status rows from the last schedule snapshot this browser saved. */
export const loadStatusRows = (): StatusRow[] =>
  parseMoneyWatch(readSaved<{ moneyWatch?: unknown } | null>(SCHEDULE_CACHE_KEY, null)?.moneyWatch)?.status || [];

export const dismissStatus = (rowIds: string[]) => rowIds.forEach((id) => removeItem(STATUS_HIDE_SOURCE, id));
export const undismissStatus = (rowIds: string[]) => rowIds.forEach((id) => restoreItem(STATUS_HIDE_SOURCE, id));

export type StatusLine = { row: StatusRow; earlier: StatusRow[] };

/** The lines to show now: each watched item's newest check that isn't dismissed. */
export function useStatusLines(): StatusLine[] {
  const [rows, setRows] = useState<StatusRow[]>(loadStatusRows);
  const [day, setDay] = useState(() => new Date().toDateString());
  useEffect(() => {
    const on = () => { setRows(loadStatusRows()); setDay(new Date().toDateString()); };
    window.addEventListener(MONEY_FEED_EVENT, on);
    window.addEventListener('lifehub:synced', on);
    const t = window.setInterval(on, 10 * 60 * 1000);
    return () => {
      window.clearInterval(t);
      window.removeEventListener(MONEY_FEED_EVENT, on);
      window.removeEventListener('lifehub:synced', on);
    };
  }, []);
  const hidden = useHiddenItems();
  return useMemo(
    () => latestStatus(rows).filter((l) => !isHidden(hidden, STATUS_HIDE_SOURCE, l.row.id)),
    [rows, hidden, day], // eslint-disable-line react-hooks/exhaustive-deps
  );
}
