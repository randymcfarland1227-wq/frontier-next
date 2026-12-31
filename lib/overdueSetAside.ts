/**
 * Overdue bills Randy set aside (Randy, Dec 31): an ✕ on one bill in Do today's "N overdue" list takes just that
 * bill out of the list so the rest is easier to work through. It is a view mark only: the bill stays unpaid and
 * unchanged in Money, the sheet and everywhere else.
 *
 * Stored in the cloud-synced hidden list (lib/siteMoves.ts) as `overdue::<bill key>`, so phone and Mac match.
 * A bill key holds its due date (`bill:<id>:<due>`), so the next statement of the same bill shows as usual;
 * the one set aside stays out until Randy brings it back (or pays it).
 */

import { isHidden, removeItem, restoreItem, type HiddenItems } from './siteMoves';

export const OVERDUE_ASIDE_SOURCE = 'overdue';

export const isSetAside = (hidden: HiddenItems, billKey: string) => isHidden(hidden, OVERDUE_ASIDE_SOURCE, billKey);
export const setAside = (billKey: string) => removeItem(OVERDUE_ASIDE_SOURCE, billKey);
export const bringBack = (billKey: string) => restoreItem(OVERDUE_ASIDE_SOURCE, billKey);
