/**
 * Habit types (Randy 2026-12-23): TickTick can't nest a label under a habit section, so Daily Rhythm's
 * Habits band sorts each time of day (Pre-gym, Daytime, Optional, Night) by a type Life Hub keeps itself,
 * e.g. Daytime › Cleaning. Habits done together sit together under a small type label.
 *
 * Every current habit has a starting type below (by TickTick id); a new habit gets one from its name, else
 * "Other". Randy can change any habit's type from its right-click / long-press menu (Type…); his pick is
 * saved in the cloud-synced moneyMeta map as `habit-type:<habit id>` → { habitType }, newest change wins.
 * Nothing is written to TickTick.
 */

import { setMeta, type MoneyMeta } from './moneyMeta';

export const HABIT_TYPES = [
  { id: 'cleaning', label: 'Cleaning', chunk: 'home' },
  { id: 'marvel', label: 'Marvel', chunk: 'home' },
  { id: 'grooming', label: 'Grooming', chunk: 'body' },
  { id: 'movement', label: 'Movement', chunk: 'body' },
  { id: 'food', label: 'Food & supplements', chunk: 'body' },
  { id: 'checkins', label: 'Body check-ins', chunk: 'body' },
  { id: 'mind', label: 'Mind', chunk: 'mind' },
  { id: 'creative', label: 'Creative', chunk: 'mind' },
  { id: 'other', label: 'Other', chunk: 'mind' },
] as const;
export type HabitTypeId = (typeof HABIT_TYPES)[number]['id'];

/** The Type… menu's chunks, so the choices never show as one long list. */
export const HABIT_TYPE_CHUNKS = [
  { id: 'home', label: 'Home & Marvel' },
  { id: 'body', label: 'Body' },
  { id: 'mind', label: 'Mind & making' },
] as const;

const ORDER = new Map<string, number>(HABIT_TYPES.map((t, i) => [t.id, i]));
const LABEL = new Map<string, string>(HABIT_TYPES.map((t) => [t.id, t.label]));
export const habitTypeLabel = (id: string) => LABEL.get(id) || 'Other';
export const habitTypeRank = (id: string) => ORDER.get(id) ?? HABIT_TYPES.length;

/** Starting types for Randy's habits as of 2026-12-23 (bare TickTick ids). */
const DEFAULTS: Record<string, HabitTypeId> = {
  // Cleaning
  '69cef07abe6e5102bc896025': 'cleaning', // Wipe Room Surfaces
  '69cef0cab8fe5102bc89607c': 'cleaning', // Vacuum Room
  '6a939bbe8f08defd95911933': 'cleaning', // Make Kitchen Usable
  '6a939bbb8f0861e0f0e21dcf': 'cleaning', // Clean Room Reset
  // Marvel
  '69d0076e237c51026a8d958d': 'marvel', // Vacuum Brush Marvel
  '69cef7a256f71102bc896e72': 'marvel', // Walk Marvel — Priority
  '69d0150bb3b091026a8d97ce': 'marvel', // Train/Play with Marvel
  '6a939bc28f08defd95911956': 'marvel', // Daily Marvel Care
  // Grooming
  '6a939b628f087e0df42d25f2': 'grooming', // Teeth Brushing — Night Routine
  '69ceeef031ee1102bc895baa': 'grooming', // Face Washing & Care
  '6a93a4858f080f71bbb3fdea': 'grooming', // Face Shaving — Every 3 Days
  '6a93a4888f087e0df42e2033': 'grooming', // Body Shaving — Weekly
  '69ceef1f31849102bc895c5f': 'grooming', // Moisturize Body
  '69d002d0055a11026a8d9251': 'grooming', // Shower or Epsom Salt Bath
  // Movement
  '6a939b8e8f087e0df42d2bb6': 'movement', // Full Gym Session
  '6a9fb6ba8f08ecb120d19e23': 'movement', // Cardio — Gym
  '6a9fb6da8f08ea0eca04480d': 'movement', // Abdominal Training — Gym
  '6a939b928f080f71bbb37508': 'movement', // Active PT — Follow PDF
  '69db0d127d6151a95e9a5f49': 'movement', // Put out Gym Clothes
  '6a93a4788f080f71bbb3fcdf': 'movement', // Movement Break
  '6a9fb6d18f0852d54c2d7860': 'movement', // Recovery: TENS / massage gun / stretch
  // Food & supplements
  '69ceedf0f95d5102bc895aab': 'food', // Medicine and Vitamins
  '6a939b9e8f08defd95911710': 'food', // Creatine and Fiber Supplements
  '6a939b9a8f08defd959116e4': 'food', // Drink 5 Bottles of Water
  '6a93a4728f08defd9591a2d1': 'food', // Eat a Fruit or Vegetable
  '6afc0f948f088035a8cda5f6': 'food', // Hit Macros
  // Body check-ins
  '6afc0f8e8f087a59c826d494': 'checkins', // Weigh-in
  '6afc0f928f08cf67d963cb7a': 'checkins', // Measure Belly
  '6afc0f938f08eed2a016c3d9': 'checkins', // Progress Photos
  // Mind
  '69ceeea92fe4d102bc895b75': 'mind', // Healthy Minds — Awareness
  '69cfffa0cac5d1026a8d8ebe': 'mind', // Healthy Minds — Connection
  '69d0000b178891026a8d8efa': 'mind', // Healthy Minds — Insight
  '69d00098154891026a8d8f64': 'mind', // Healthy Minds — Purpose
  '69d0010c05f211026a8d9016': 'mind', // Healthy Minds — Foundations
  '69dd72cff6865117249a9b2d': 'mind', // Smile to yourself
  '6a93a46e8f0869c15168d502': 'mind', // Daytime Rest / Quiet Reset
  '69dd725de73dd117249a9837': 'mind', // Read (Even 3 Pages)
  '69ffc3345a86910c1b75d411': 'mind', // Journal or Self Discovery
  // Creative
  '6a93a47b8f080f71bbb3fd1d': 'creative', // Creative / Tinkering Session
  '6a7e8b2d9a80983d7dae9e59': 'creative', // Vocal Training / Warm-Ups
};

/** A new habit's type from its name. */
const GUESS: Array<[RegExp, HabitTypeId]> = [
  [/marvel|dog/i, 'marvel'],
  [/clean|vacuum|wipe|kitchen|dish|laundry|tidy|organi[sz]e/i, 'cleaning'],
  [/teeth|floss|face|shav|shower|bath|moistur|skin|hair|groom/i, 'grooming'],
  [/weigh|measure|photo/i, 'checkins'],
  [/gym|cardio|abs\b|abdominal|workout|walk|stretch|yoga|\bpt\b|recovery|movement/i, 'movement'],
  [/water|eat|food|meal|protein|macro|vitamin|supplement|creatine|fiber|medicine/i, 'food'],
  [/vocal|music|creative|guitar|song|sew|draw|tinker/i, 'creative'],
  [/mind|meditat|journal|read|rest|smile|gratitude|breath/i, 'mind'],
];

/** Bare TickTick id: no "habit-" and no day suffix. */
export const baseHabitId = (id: string) => id.replace(/^habit-/, '').split('::')[0];
const metaKey = (id: string) => `habit-type:${baseHabitId(id)}`;

export function habitTypeOf(id: string, title: string, meta: MoneyMeta): HabitTypeId {
  const picked = meta[metaKey(id)];
  if (picked && !picked.gone && typeof picked.habitType === 'string' && ORDER.has(picked.habitType)) return picked.habitType as HabitTypeId;
  const base = DEFAULTS[baseHabitId(id)];
  if (base) return base;
  return GUESS.find(([re]) => re.test(title))?.[1] || 'other';
}

/** Saves Randy's pick (cloud-synced). `null` goes back to the starting type. */
export function setHabitType(id: string, type: HabitTypeId | null) {
  if (type) setMeta(metaKey(id), { habitType: type });
  else setMeta(metaKey(id), { habitType: undefined, gone: true });
}
