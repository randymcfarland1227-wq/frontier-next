/**
 * The same meal log and water count Home's Dashboard › Nutrition uses (FocusSection.tsx), so the Hit Macros and
 * water check-off pop-outs (CompletionLog.tsx) add to it instead of keeping a second copy.
 *  - Meals: `lifehub-meal-log`, one record per meal, cloud-synced; Dashboard reloads on MEAL_EVENT.
 *  - Water: `lifehub-focus-water`, today's bottle count on this device; Dashboard reloads on DAY_RECORD_EVENT.
 */
import { readSaved, writeSaved } from './storage';
import { localDayKey } from './dayKey';

export type Meal = { id: string; name: string; p: number; c: number; f: number; kcal: number; at: string; day: string; gone?: boolean };
export const MEAL_KEY = 'lifehub-meal-log';
export const MEAL_EVENT = 'lifehub:meal-log';
/** The cut targets on the Hit Macros habit: 2,450 kcal, P205 / C250 / F70 (keep in step with FocusSection CUT_MACROS). */
export const MACRO_TARGETS = { kcal: 2450, p: 205, c: 250, f: 70 };

export function mealsToday(day = localDayKey()): Meal[] {
  const all = readSaved<Record<string, Meal>>(MEAL_KEY, {});
  return Object.values(all && typeof all === 'object' ? all : {}).filter((m) => m && m.day === day && !m.gone);
}

/** Adds one meal. Nothing is written when every number is empty. */
export function addMeal(m: { name: string; kcal?: number; p?: number; c?: number; f?: number }): boolean {
  const n = (v?: number) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.round(v) : 0);
  const meal: Meal = {
    id: `m${Date.now().toString(36)}`,
    name: m.name.trim() || 'Meal',
    kcal: n(m.kcal),
    p: n(m.p),
    c: n(m.c),
    f: n(m.f),
    at: new Date().toISOString(),
    day: localDayKey(),
  };
  if (!meal.kcal && !meal.p && !meal.c && !meal.f) return false;
  const all = readSaved<Record<string, Meal>>(MEAL_KEY, {});
  writeSaved(MEAL_KEY, { ...(all && typeof all === 'object' ? all : {}), [meal.id]: meal });
  window.dispatchEvent(new Event(MEAL_EVENT));
  return true;
}

export const WATER_KEY = 'lifehub-focus-water';
/** Fired with the storage key after a small per-day record (lib/dayKey.ts dayRecord) is written outside its card. */
export const DAY_RECORD_EVENT = 'lifehub:day-record';

export function waterToday(): number {
  const r = readSaved<{ day?: string; v?: number }>(WATER_KEY, {});
  return r && r.day === localDayKey() && typeof r.v === 'number' ? r.v : 0;
}

export function setWaterToday(bottles: number) {
  writeSaved(WATER_KEY, { day: localDayKey(), v: Math.max(0, Math.round(bottles)) });
  window.dispatchEvent(new CustomEvent(DAY_RECORD_EVENT, { detail: WATER_KEY }));
}
