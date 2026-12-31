/**
 * When two bill names mean the same bill (Randy, Dec 31: AppleCare $10.99 due Jan 1 was hidden as a copy of his
 * Apple subscription, because "applecare" starts with "apple").
 *
 * - 'same': the same letters and digits ("V Mobile" / "Vmobile", "G Force" / "GForce").
 * - 'loose': one name is the other with more whole words ("Root" / "Root Insurance"), or a shortened last word of a
 *   longer name ("Cap 1 S" / "Cap 1 Sec"). Callers check the amount or the day before treating these as one bill,
 *   since "Apple" / "Apple Music" is loose too.
 * - 'none': anything else, including one word that only starts with another ("Apple" / "AppleCare").
 *
 * No imports, so billUpdates.ts can keep needing nothing but types.
 */
export type NameMatch = 'same' | 'loose' | 'none';

const wordsOf = (s: string) => s.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);

export function billNameMatch(a: string, b: string): NameMatch {
  const wa = wordsOf(a);
  const wb = wordsOf(b);
  if (!wa.length || !wb.length) return 'none';
  if (wa.join('') === wb.join('')) return 'same';
  const [short, long] = wa.length <= wb.length ? [wa, wb] : [wb, wa];
  const last = short.length - 1;
  for (let i = 0; i < last; i++) if (short[i] !== long[i]) return 'none';
  if (short[last] === long[last]) return 'loose';
  // A shortened last word counts only after a shared first word, so a one-word name never swallows another word.
  return short.length > 1 && long[last].startsWith(short[last]) ? 'loose' : 'none';
}

/** Two amounts for the same charge: either unknown, or within $1 or 10% (tax and price changes). */
export function amountsClose(a?: number, b?: number): boolean {
  if (a === undefined || b === undefined) return true;
  return Math.abs(a - b) <= Math.max(1, 0.1 * Math.max(Math.abs(a), Math.abs(b)));
}
