/**
 * Bills Randy set aside (Randy, Dec 31): an ✕ on one bill in the Daily Brief's Overdue, Due today or Upcoming Due
 * list takes just that bill out of the list so the rest is easier to work through. It is a view mark only: the bill
 * stays unpaid and unchanged in Money, the sheet and everywhere else.
 *
 * Stored in the cloud-synced hidden list (lib/siteMoves.ts) as `<list>::<bill key>`, so phone and Mac match.
 * A bill key holds its due date (`bill:<id>:<due>`), so the next statement of the same bill shows as usual;
 * the one set aside stays out of that list until Randy brings it back (or pays it).
 *
 * Each list keeps its own marks, on purpose: a bill set aside in Upcoming Due shows again in Due today on its day,
 * and one set aside in Due today shows again in Overdue the day after. Nothing slips past its due date unseen.
 */

import { isHidden, removeItem, restoreItem, type HiddenItems } from './siteMoves';

export type AsideScope = 'overdue' | 'today' | 'upcoming';

/** Source part of the hidden-list key. 'overdue' holds marks already saved: never rename it. */
const SOURCE: Record<AsideScope, string> = { overdue: 'overdue', today: 'due-today', upcoming: 'upcoming-due' };

/** The list a bill is in, from its days until due. */
export const asideScopeOf = (days: number): AsideScope => (days < 0 ? 'overdue' : days === 0 ? 'today' : 'upcoming');

export const isSetAside = (hidden: HiddenItems, billKey: string, scope: AsideScope) => isHidden(hidden, SOURCE[scope], billKey);
export const setAside = (billKey: string, scope: AsideScope) => removeItem(SOURCE[scope], billKey);
export const bringBack = (billKey: string, scope: AsideScope) => restoreItem(SOURCE[scope], billKey);
