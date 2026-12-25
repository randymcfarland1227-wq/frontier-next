import type { SourceSnapshot } from './types';

/**
 * True when two snapshots of a site hold the same numbers, starred items, tasks and shelves (the time stamp
 * is not compared). Life Hub's site frames answer every 12 seconds; an answer that brings nothing new is
 * skipped so the whole hub doesn't re-draw for nothing (that re-draw was a stutter while scrolling or clicking).
 */
export function sameSnapshotContent(a: SourceSnapshot | undefined, b: SourceSnapshot): boolean {
  if (!a) return false;
  const pick = (s: SourceSnapshot) =>
    JSON.stringify([s.metrics || {}, s.featured || [], s.tasks || [], s.shelves ?? null]);
  return pick(a) === pick(b);
}
