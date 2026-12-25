/**
 * Today's Spark (Randy, Dec 25): one quote, fun fact, life hack, body tip, mind tip or money tip a day, picked
 * from the stored deck in lib/sparkDeck.ts by the date alone, so every device shows the same one and no agent
 * or fetch is needed. Dismiss hides it for the rest of that day on this browser.
 */
import { DECK, type SparkKind } from './sparkDeck';
import { readSaved, writeSaved } from './storage';

export type Spark = { kind: SparkKind; text: string; by?: string };

export const SPARK_LABEL: Record<SparkKind, string> = {
  quote: 'Quote', fact: 'Fun fact', hack: 'Life hack', body: 'Body tip', mind: 'Mind tip', money: 'Money tip',
};

const ORDER: SparkKind[] = ['quote', 'fact', 'hack', 'body', 'mind', 'money'];

/** A fixed shuffle (same seed every time) so a list's neighbours, like two Seneca quotes, land apart. */
function shuffled<T>(list: readonly T[], seed: number): T[] {
  const out = [...list];
  let s = seed >>> 0;
  const rand = () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; }
  return out;
}

/** The whole deck in day order: each kind spread evenly through the cycle, never the same kind two days running
 *  when it can be helped. */
export function sparkCycle(): Spark[] {
  const all = ORDER.flatMap((kind, k) => shuffled(DECK[kind], 1227 + k).map((item, i, list) => ({
    spark: (Array.isArray(item) ? { kind, text: item[0], by: item[1] } : { kind, text: item }) as Spark,
    at: (i + 0.5) / list.length, k,
  })));
  all.sort((a, b) => a.at - b.at || a.k - b.k);
  const seq = all.map(x => x.spark);
  for (let i = 1; i < seq.length; i++) {
    if (seq[i].kind !== seq[i - 1].kind) continue;
    const x = seq[i].kind;
    const j = seq.findIndex((s, n) => n > i + 1 && s.kind !== x && seq[n - 1].kind !== x && (n + 1 >= seq.length || seq[n + 1].kind !== x));
    if (j > 0) [seq[i], seq[j]] = [seq[j], seq[i]];
  }
  return seq;
}

let cycle: Spark[] | null = null;
/** Day 0 of the cycle is Dec 25, 2026, the day it started. */
const START = Date.UTC(2026, 11, 25) / 86_400_000;
const dayNumber = (d: Date) => Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86_400_000);

export function sparkFor(d: Date): Spark {
  cycle ??= sparkCycle();
  const n = cycle.length;
  return cycle[(((dayNumber(d) - START) % n) + n) % n];
}

export const SPARK_DISMISSED_KEY = 'lifehub-daily-spark-dismissed';
export const loadSparkDismissed = () => readSaved<string>(SPARK_DISMISSED_KEY, '');
export const saveSparkDismissed = (day: string) => writeSaved(SPARK_DISMISSED_KEY, day);
