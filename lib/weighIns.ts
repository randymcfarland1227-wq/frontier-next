/**
 * Body › Weigh-ins (Randy, Dec 23): the weight tracker the weigh-in habit opens when it's checked off,
 * and the waist number from "Measure Belly" on the same morning. One row per day.
 * Kept in the cloud-synced `lifehub-being` map (lib/being.ts) as `weigh:<id>` so it syncs with no Worker
 * change; useBeing / reflections only read their own kinds, so these rows never show up there.
 * Newest wins per key; removing writes `gone: true` so the delete reaches other devices.
 */
import { useEffect, useState } from 'react';
import { readSaved, writeSaved } from './storage';
import { BEING_EVENT, BEING_KEY } from './being';

export type WeightUnit = 'kg' | 'lb';
export type WaistUnit = 'cm' | 'in';
export type WeighIn = {
  kind: 'weigh';
  id: string;
  /** yyyy-mm-dd, his local day */
  date: string;
  weight?: number;
  unit: WeightUnit;
  waist?: number;
  waistUnit: WaistUnit;
  note?: string;
  at: string;
  gone?: boolean;
};

const UNIT_KEY = 'lifehub-weigh-units';
type Units = { weight: WeightUnit; waist: WaistUnit };
/** The units he last typed in, on this device. The habit says "Log kg", so kg is the start. */
export const loadUnits = (): Units => ({ weight: 'kg', waist: 'cm', ...readSaved<Partial<Units>>(UNIT_KEY, {}) });
export const saveUnits = (u: Units) => writeSaved(UNIT_KEY, u);

type Store = Record<string, { at: string; kind?: string } & Record<string, unknown>>;
const load = (): Store => {
  const s = readSaved<Store>(BEING_KEY, {});
  return s && typeof s === 'object' ? s : {};
};

export function allWeighIns(): WeighIn[] {
  return Object.values(load())
    .filter((v): v is WeighIn & Store[string] => Boolean(v && v.kind === 'weigh' && !v.gone))
    .sort((a, b) => b.date.localeCompare(a.date) || b.at.localeCompare(a.at));
}

export function weighInOn(date: string): WeighIn | undefined {
  return allWeighIns().find((w) => w.date === date);
}

export function useWeighIns(): WeighIn[] {
  const [list, set] = useState<WeighIn[]>(() => allWeighIns());
  useEffect(() => {
    const reload = () => set(allWeighIns());
    const onStorage = (e: StorageEvent) => e.key === BEING_KEY && reload();
    window.addEventListener(BEING_EVENT, reload);
    window.addEventListener('lifehub:synced', reload);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(BEING_EVENT, reload);
      window.removeEventListener('lifehub:synced', reload);
      window.removeEventListener('storage', onStorage);
    };
  }, []);
  return list;
}

function put(w: WeighIn) {
  const s = load();
  s[`weigh:${w.id}`] = { ...w, at: new Date().toISOString() };
  writeSaved(BEING_KEY, s);
  window.dispatchEvent(new CustomEvent(BEING_EVENT));
}

/** Saves only a real number. A row with neither weight nor waist is never written (no blank rows). */
export function saveWeighIn(w: Omit<WeighIn, 'kind' | 'at' | 'id'> & { id?: string }): boolean {
  const ok = (n?: number) => typeof n === 'number' && Number.isFinite(n) && n > 0;
  if (!ok(w.weight) && !ok(w.waist)) return false;
  put({
    kind: 'weigh',
    id: w.id || Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
    date: w.date,
    unit: w.unit,
    waistUnit: w.waistUnit,
    ...(ok(w.weight) ? { weight: Math.round(w.weight! * 10) / 10 } : {}),
    ...(ok(w.waist) ? { waist: Math.round(w.waist! * 10) / 10 } : {}),
    ...(w.note?.trim() ? { note: w.note.trim() } : {}),
    at: '',
  });
  return true;
}

export function removeWeighIn(w: WeighIn) {
  put({ ...w, gone: true });
}

const toKg = (w: WeighIn) => (w.weight === undefined ? undefined : w.unit === 'lb' ? w.weight * 0.45359237 : w.weight);
export const fromKg = (kg: number, unit: WeightUnit) => (unit === 'lb' ? kg / 0.45359237 : kg);
export const fmt = (n: number) => (Math.round(n * 10) / 10).toFixed(1).replace(/\.0$/, '');

/** Monday of the week a yyyy-mm-dd day falls in. */
function weekStart(iso: string): string {
  const d = new Date(`${iso}T12:00:00`);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/**
 * The habit's rule: compare weekly averages, never one weigh-in. Returns this week's and last week's
 * average in kg (undefined when a week has no weight yet).
 */
export function weeklyAverages(list: WeighIn[], today: string): { thisWeek?: number; lastWeek?: number; count: number } {
  const now = weekStart(today);
  const prev = new Date(`${now}T12:00:00`);
  prev.setDate(prev.getDate() - 7);
  const prevIso = `${prev.getFullYear()}-${String(prev.getMonth() + 1).padStart(2, '0')}-${String(prev.getDate()).padStart(2, '0')}`;
  const avg = (wk: string) => {
    const kgs = list.filter((w) => weekStart(w.date) === wk).map(toKg).filter((n): n is number => n !== undefined);
    return kgs.length ? kgs.reduce((a, b) => a + b, 0) / kgs.length : undefined;
  };
  return { thisWeek: avg(now), lastWeek: avg(prevIso), count: list.filter((w) => weekStart(w.date) === now && w.weight !== undefined).length };
}

export const weightInKg = toKg;
