/** Radall Finances "Task List", pushed every ~10 min by the "Life Hub Mail Sync" Apps Script. */

import type { SourceSnapshot, TaskItem } from './types';
import { localDayKey } from './dayKey';
import { syncKeyHeader } from './cloudSync';

const WORKER_BASE =
  (import.meta as ImportMeta & { env?: { VITE_WORKER_URL?: string } }).env?.VITE_WORKER_URL ||
  'https://frontier-work-room.randymcfarland1227.workers.dev';

export async function pullRadallSnapshot(): Promise<SourceSnapshot | null> {
  try {
    const res = await fetch(`${WORKER_BASE}/api/radall/snapshot`, { headers: syncKeyHeader(), cache: 'no-store' });
    if (!res.ok) return null;
    const s = ((await res.json()) as { snapshot?: SourceSnapshot | null }).snapshot;
    if (!s || !Array.isArray(s.tasks) || typeof s.refreshedAt !== 'string') return null;
    return { source: 'radall', metrics: s.metrics || {}, featured: s.featured || [], tasks: remindersOnTime(s.tasks), refreshedAt: s.refreshedAt };
  } catch {
    return null;
  }
}

/** Days before a bill that a "Remind Mom … due M/D" row shows up (the sheet dates them a week early). */
const REMIND_LEAD_DAYS = 4;

/**
 * "Remind …" rows that name the bill date ("due 12/15") come due REMIND_LEAD_DAYS before it, and stay
 * out of the hub until that day. Other rows pass through untouched.
 */
export function remindersOnTime(tasks: TaskItem[], today = localDayKey()): TaskItem[] {
  return tasks.flatMap((t) => {
    const m = /^remind\b.*\bdue (\d{1,2})\/(\d{1,2})\b/i.exec(t.title || '');
    if (!m || t.status === 'done') return [t];
    const base = (t.due || today).slice(0, 10);
    let year = Number(base.slice(0, 4));
    const month = Number(m[1]);
    if (month < Number(base.slice(5, 7))) year += 1; // "due 1/1" on a December row is next year
    const bill = new Date(year, month - 1, Number(m[2]));
    if (Number.isNaN(bill.getTime())) return [t];
    bill.setDate(bill.getDate() - REMIND_LEAD_DAYS);
    const show = `${bill.getFullYear()}-${String(bill.getMonth() + 1).padStart(2, '0')}-${String(bill.getDate()).padStart(2, '0')}`;
    return show > today ? [] : [{ ...t, due: show }];
  });
}
