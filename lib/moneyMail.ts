// Money emails waiting for the Money Watch chat (/api/money-mail). Headers only: no email bodies.

export type MoneyMail = { id: string; threadId: string; from: string; subject: string; at: string };

export const MONEY_MAIL_DAYS = 7;
const MAX_KEPT = 500;
const GMAIL_ID = /^[0-9a-f]{8,32}$/i;
const text = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');

/** One posted row → a clean message, or null when it has no usable id or time. Anything else sent is dropped. */
export function cleanMoneyMail(v: unknown): MoneyMail | null {
  const r = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  const ms = typeof r.at === 'string' ? Date.parse(r.at) : NaN;
  if (typeof r.id !== 'string' || !GMAIL_ID.test(r.id) || !Number.isFinite(ms)) return null;
  const threadId = typeof r.threadId === 'string' && GMAIL_ID.test(r.threadId) ? r.threadId : r.id;
  return { id: r.id, threadId, from: text(r.from, 160), subject: text(r.subject, 200), at: new Date(ms).toISOString() };
}

/** The last 7 days, oldest first. */
export function recentMoneyMail(list: MoneyMail[], now: Date): MoneyMail[] {
  const cutoff = new Date(now.getTime() - MONEY_MAIL_DAYS * 864e5).toISOString();
  return list.filter(m => m.at >= cutoff).sort((a, b) => a.at.localeCompare(b.at)).slice(-MAX_KEPT);
}

/** Add what is new. `added` 0 means nothing changed, so the caller skips the write (1,000 a day on the free plan). */
export function mergeMoneyMail(stored: MoneyMail[], incoming: unknown[], now: Date): { list: MoneyMail[]; added: number } {
  const byId = new Map(stored.map(m => [m.id, m]));
  const fresh = recentMoneyMail(incoming.map(cleanMoneyMail).filter((m): m is MoneyMail => !!m && !byId.has(m.id)), now);
  const before = byId.size;
  for (const m of fresh) byId.set(m.id, m);
  return { list: recentMoneyMail([...byId.values()], now), added: byId.size - before };
}
