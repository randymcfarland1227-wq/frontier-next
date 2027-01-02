/**
 * Matching a task's name to a log's name (shared by lib/completionLogs.ts and lib/intervalLogs.ts, so neither has
 * to import the other): same name, give or take "Review" / "Weekly" / "Log" and punctuation.
 */
const plain = (s: string) =>
  s
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
/** Drops the filler words, unless that leaves nothing ("Weekly Review" stays "weekly review"). */
export const nameKey = (s: string) => plain(s).replace(/\b(review|reviews|weekly|log)\b/g, ' ').replace(/\s+/g, ' ').trim() || plain(s);

/** "Next Step Awareness Review" ↔ "Next Step Awareness". */
export function sameName(a: string, b: string): boolean {
  const x = nameKey(a);
  const y = nameKey(b);
  if (!x || !y) return false;
  if (x.length < 6 || y.length < 6) return x === y;
  return x === y || x.includes(y) || y.includes(x);
}

/**
 * Stricter, for deciding that a task IS a log: the same name, or a name with the log's whole name in it when
 * that name is two words or more. One-word names must match exactly ("Marvel Review" is not "Marvel walk").
 */
export function isLogName(logName: string, taskName: string): boolean {
  const x = nameKey(logName);
  const y = nameKey(taskName);
  if (!x || !y) return false;
  if (x === y) return true;
  const [short, long] = x.length <= y.length ? [x, y] : [y, x];
  return short.includes(' ') && short.length >= 6 && ` ${long} `.includes(` ${short} `);
}
