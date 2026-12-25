/**
 * Credit score tracker (Randy, Dec 25): his own log of each bureau's score, so the three (or more)
 * lines sit on one graph and he can see how they move month to month. He types the scores in; nothing
 * is pulled from a bureau or an app.
 *
 * Saved in cloud-synced moneyMeta as `score:<id>` → { creditScore }, one row per bureau per day.
 * Removing writes `gone: true` so the removal reaches other devices. The Credit tab also already knows
 * scores from the debt file's reports and the sheet's Credit Matrix; `mergeScores` puts all of them on
 * one timeline, and on a day with both, his own typed number wins.
 */
import { setMeta, type MoneyMeta } from './moneyMeta';

export const BUREAUS = ['Experian', 'Equifax', 'TransUnion'] as const;
export type Bureau = (typeof BUREAUS)[number];

export type LoggedScore = {
  /** yyyy-mm-dd, his local day */
  date: string;
  bureau: Bureau;
  score: number;
  /** Where he read it (Credit Karma, Experian app, CreditWise…), so a jump from switching apps makes sense later */
  from?: string;
  note?: string;
};

export type ScorePoint = { bureau: Bureau; date: string; score: number; from?: string; note?: string; mine: boolean; key?: string };

/** FICO and VantageScore both run 300 to 850. */
export const SCORE_MIN = 300;
export const SCORE_MAX = 850;
export const validScore = (n: number) => Number.isFinite(n) && n >= SCORE_MIN && n <= SCORE_MAX;

const isBureau = (b: string): b is Bureau => (BUREAUS as readonly string[]).includes(b);

/** His typed scores, newest first. */
export function loggedScores(meta: MoneyMeta): ScorePoint[] {
  return Object.entries(meta)
    .filter(([k, v]) => k.startsWith('score:') && !v.gone && v.creditScore && isBureau(v.creditScore.bureau) && validScore(v.creditScore.score))
    .map(([key, v]) => ({ ...v.creditScore!, mine: true, key }))
    .sort((a, b) => b.date.localeCompare(a.date) || a.bureau.localeCompare(b.bureau));
}

/**
 * Every score on one timeline, oldest first: report and sheet scores plus his own. One point per bureau
 * per day; on a clash his typed one wins (it's the one he can change).
 */
export function mergeScores(reported: Array<{ bureau: string; date: string; score: number }>, mine: ScorePoint[]): ScorePoint[] {
  const byDay = new Map<string, ScorePoint>();
  for (const r of reported) {
    if (!isBureau(r.bureau) || !validScore(r.score) || !/^\d{4}-\d{2}-\d{2}$/.test(r.date)) continue;
    byDay.set(`${r.bureau}|${r.date}`, { bureau: r.bureau, date: r.date, score: Math.round(r.score), mine: false });
  }
  for (const m of mine) byDay.set(`${m.bureau}|${m.date}`, m);
  return [...byDay.values()].sort((a, b) => a.date.localeCompare(b.date) || a.bureau.localeCompare(b.bureau));
}

/** Latest point per bureau and the one before it, for the tiles' ▲▼. */
export function latestByBureau(points: ScorePoint[]): Record<Bureau, { now?: ScorePoint; prev?: ScorePoint }> {
  const out = {} as Record<Bureau, { now?: ScorePoint; prev?: ScorePoint }>;
  for (const b of BUREAUS) {
    const mineFirst = points.filter(p => p.bureau === b).sort((x, y) => y.date.localeCompare(x.date));
    out[b] = { now: mineFirst[0], prev: mineFirst[1] };
  }
  return out;
}

const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

/**
 * Save one check: any bureau left blank is skipped, so there are no empty rows. A bureau already
 * logged that day is updated in place, not doubled. Returns how many scores were saved.
 */
export function saveScoreCheck(
  meta: MoneyMeta,
  check: { date: string; scores: Partial<Record<Bureau, number>>; from?: string; note?: string },
): number {
  const mine = loggedScores(meta);
  let n = 0;
  for (const b of BUREAUS) {
    const s = check.scores[b];
    if (s === undefined || !validScore(s)) continue;
    const same = mine.find(m => m.bureau === b && m.date === check.date);
    const from = check.from?.trim();
    const note = check.note?.trim();
    setMeta(same?.key || `score:${newId()}`, {
      creditScore: { date: check.date, bureau: b, score: Math.round(s), ...(from ? { from } : {}), ...(note ? { note } : {}) },
    });
    n++;
  }
  return n;
}

export function removeScore(key: string) {
  setMeta(key, { gone: true });
}

/** Where he read it last time, so the next check starts with the same answer. */
export function lastFrom(meta: MoneyMeta): string {
  return loggedScores(meta).find(p => p.from)?.from || '';
}
