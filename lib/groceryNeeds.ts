/**
 * Grocery needs: the one link between Body › Food (Inventory + Shopping list) and Money › Shopping.
 *
 * Source of truth: the Body site (repo daylight-matrix, live at randymcfarland1227-wq.github.io/) keeps
 * its food data in this browser's localStorage under `daylight-matrix-v1` (zustand persist:
 * `{ state: { inventory, shopping, … }, version }`). Life Hub is served from the same origin
 * (…github.io/frontier-next/), so it reads and writes that same entry. There is no second copy, so
 * there is nothing to drift. Body data stays on this device (Body has no cloud sync), and so does this list.
 *
 * What counts as a grocery need: every inventory item with status `out` or `low` (except items parked on
 * Body's "Not now" shelf, cadence `paused`), plus every unchecked
 * item on Body's shopping list, merged by normalized name (`groceryKey`). One row per item.
 *
 * Marking a rotating item Out does NOT add it to Body's shopping list; marking a staple (cadence
 * `staple`) Out does, with source "Staple ran out". This list shows both kinds, without duplicates.
 *
 * For a future Inventory redesign, keep these calls working:
 *   readGroceryNeeds() · useGroceryNeeds() · setGroceryStatus() · setGroceryQuantity()
 *   markGroceryBought() · addGroceryNeed()
 * If the Body store key or the field names change, update only the `Raw*` types and `load` / `save` below.
 */
import { useEffect, useState } from 'react';

export const BODY_STORE_KEY = 'daylight-matrix-v1';
/** Fired on this page after a write (the browser's `storage` event only reaches other tabs and frames). */
export const GROCERY_EVENT = 'lifehub:grocery-write';

/** Body's inventory statuses (src/lib/daylight/types.ts › InventoryStatus). */
export type GroceryStatus = 'fine' | 'use_soon' | 'use_first' | 'low' | 'out' | 'check_amount';

type RawInventory = { id: string; name: string; quantity: string; category: string; cadence: string; storageLocation: string; status: GroceryStatus; notes: string };
type RawShopping = { id: string; name: string; quantity: string; checked: boolean; source: string };
type RawStore = { state?: { inventory?: RawInventory[]; shopping?: RawShopping[]; [k: string]: unknown }; version?: number; [k: string]: unknown };

export type GroceryNeed = {
  /** Normalized name: the dedupe key across inventory and the shopping list */
  key: string;
  name: string;
  /** Inventory status when the item is in inventory, else null (shopping-list only) */
  status: GroceryStatus | null;
  /** How much to buy (from the shopping list) */
  quantity: string;
  /** What's on hand (from inventory) */
  onHand: string;
  category: string;
  onList: boolean;
  inInventory: boolean;
};

export type GroceryNeeds = {
  /** False until Body has saved food data in this browser */
  ready: boolean;
  needs: GroceryNeed[];
};

/** "  Chicken   Breasts " → "chicken breast": case, spacing, punctuation and a trailing plural s don't make a new item. */
export function groceryKey(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().replace(/(?<=[a-z]{3})s\b/g, '');
}

const isNeed = (s: GroceryStatus) => s === 'out' || s === 'low';

function load(): RawStore | null {
  if (typeof localStorage === 'undefined') return null;
  try {
    const raw = localStorage.getItem(BODY_STORE_KEY);
    return raw ? (JSON.parse(raw) as RawStore) : null;
  } catch {
    return null;
  }
}

function save(store: RawStore) {
  localStorage.setItem(BODY_STORE_KEY, JSON.stringify(store));
  window.dispatchEvent(new Event(GROCERY_EVENT));
}

const newId = () => (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `lh-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);

/** Read-modify-write on the live entry, so whatever Body saved last is kept. */
function edit(fn: (inv: RawInventory[], shop: RawShopping[]) => { inventory?: RawInventory[]; shopping?: RawShopping[] }) {
  const store = load() || { state: {}, version: 0 };
  const state = store.state || {};
  const next = fn(state.inventory ? [...state.inventory] : [], state.shopping ? [...state.shopping] : []);
  // Only write the lists that changed: a missing `inventory` must stay missing so Body keeps its seed.
  save({ ...store, state: { ...state, ...next, saveStatus: 'Saved on this device' } });
}

export function readGroceryNeeds(): GroceryNeeds {
  const store = load();
  const inventory = store?.state?.inventory || [];
  const shopping = store?.state?.shopping || [];
  const byKey = new Map<string, GroceryNeed>();
  for (const item of inventory) {
    if (!isNeed(item.status) || item.cadence === 'paused') continue;
    const key = groceryKey(item.name);
    if (!key || byKey.has(key)) continue;
    byKey.set(key, { key, name: item.name, status: item.status, quantity: '', onHand: item.quantity, category: item.category, onList: false, inInventory: true });
  }
  for (const item of shopping) {
    if (item.checked) continue;
    const key = groceryKey(item.name);
    if (!key) continue;
    const have = byKey.get(key);
    if (have) {
      have.onList = true;
      have.quantity = have.quantity || item.quantity;
      continue;
    }
    const inv = inventory.find(r => groceryKey(r.name) === key);
    byKey.set(key, { key, name: item.name, status: inv?.status ?? null, quantity: item.quantity, onHand: inv?.quantity || '', category: inv?.category || '', onList: true, inInventory: !!inv });
  }
  const rank = (n: GroceryNeed) => (n.status === 'out' ? 0 : n.status === 'low' ? 1 : 2);
  return { ready: !!store?.state, needs: [...byKey.values()].sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name)) };
}

/** Live list: refreshes on writes from this page, from Body in another tab, or from the Body iframe. */
export function useGroceryNeeds(): GroceryNeeds {
  const [data, setData] = useState<GroceryNeeds>(() => readGroceryNeeds());
  useEffect(() => {
    const refresh = () => setData(readGroceryNeeds());
    const onStorage = (e: StorageEvent) => { if (e.key === null || e.key === BODY_STORE_KEY) refresh(); };
    window.addEventListener(GROCERY_EVENT, refresh);
    window.addEventListener('storage', onStorage);
    window.addEventListener('focus', refresh);
    return () => {
      window.removeEventListener(GROCERY_EVENT, refresh);
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('focus', refresh);
    };
  }, []);
  return data;
}

/** Set the Body inventory status. If the item isn't in inventory yet, it's added there. Setting it to `fine` (stocked) drops it off this list unless it's still on the shopping list. */
export function setGroceryStatus(key: string, status: GroceryStatus) {
  edit((inv, shop) => {
    const i = inv.findIndex(r => groceryKey(r.name) === key);
    if (i >= 0) {
      inv[i] = { ...inv[i], status };
      return { inventory: inv };
    }
    const name = shop.find(r => groceryKey(r.name) === key)?.name || key;
    return { inventory: [{ id: newId(), name, quantity: '', category: 'Pantry', cadence: 'weekly', storageLocation: 'Cabinet', status, notes: 'Added from Life Hub' }, ...inv] };
  });
}

/** Set how much to buy. It lives on Body's shopping list, so this puts the item on the list if it isn't there. */
export function setGroceryQuantity(key: string, quantity: string) {
  edit((inv, shop) => {
    const i = shop.findIndex(r => !r.checked && groceryKey(r.name) === key);
    if (i >= 0) {
      shop[i] = { ...shop[i], quantity };
      return { shopping: shop };
    }
    const name = inv.find(r => groceryKey(r.name) === key)?.name || key;
    return { shopping: [...shop, { id: newId(), name, quantity, checked: false, source: 'Life Hub' }] };
  });
}

/** Add a grocery to Body's shopping list (no-op if it's already open there). */
export function addGroceryNeed(name: string, quantity = '') {
  const trimmed = name.trim();
  const key = groceryKey(trimmed);
  if (!key) return;
  edit((_inv, shop) => (shop.some(r => !r.checked && groceryKey(r.name) === key) ? {} : { shopping: [...shop, { id: newId(), name: trimmed, quantity, checked: false, source: 'Life Hub' }] }));
}

/**
 * Bought: ticks it off Body's shopping list (checked, same as tapping it in Body) and sets the inventory item
 * back to stocked (`fine`), with the bought quantity as the new amount on hand, like Body's "add to inventory".
 * An item that was never in inventory is added there.
 */
export function markGroceryBought(key: string) {
  edit((inv, shop) => {
    const listed = shop.filter(r => !r.checked && groceryKey(r.name) === key);
    const qty = listed.find(r => r.quantity)?.quantity || '';
    const shopping = shop.map(r => (!r.checked && groceryKey(r.name) === key ? { ...r, checked: true } : r));
    const i = inv.findIndex(r => groceryKey(r.name) === key);
    if (i >= 0) inv[i] = { ...inv[i], status: 'fine', quantity: qty || inv[i].quantity };
    else inv.unshift({ id: newId(), name: listed[0]?.name || key, quantity: qty, category: 'Pantry', cadence: 'weekly', storageLocation: 'Cabinet', status: 'fine', notes: 'Bought on Life Hub' });
    return { inventory: inv, shopping };
  });
}
