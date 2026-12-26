/** Life Hub shared types + postMessage protocol shapes. See LIFE_HUB.md */

export type SourceId =
  | 'ticktick'
  | 'radall'
  | 'gmail'
  | 'outlook'
  | 'resale'
  | 'role'
  | 'candle'
  | 'music'
  | 'income'
  | 'move'
  | 'repair'
  | 'self';

/** Legacy Work Room id for Role Hub snapshots */
export type LegacySourceId = 'search';

/** 'settings' = Task sorting page · 'why' = goals page · 'body' / 'marvel' = embedded log sites (Music is a site now: its sidebar link opens the hub itself) */
export type LogSpaceId = 'body' | 'marvel' | 'musichub';
export type SpaceId = 'home' | 'settings' | 'why' | 'money' | LogSpaceId | 'map' | SourceId;

/** A step the origin site tracks on a task (Peculiar Candle's stepped tasks); Life Hub shows them read-only. */
export type OriginStep = { id: string; text: string; done: boolean };

export type FeaturedItem = {
  /** Optional classification supplied by a mail-sync agent. */
  briefKind?: 'reply' | 'shipping' | 'mail';
  id: string;
  title: string;
  detail: string;
  meta: string;
  originUrl?: string;
  completable?: boolean;
  /** Short task-type label shown before the title, e.g. "Ship", "End Listing · Depop" */
  tag?: string;
  /** The origin's own steps, shown as the task's subtasks */
  steps?: OriginStep[];
  /** Linked into another task as a subtask (that task's title): kept off this site's counts */
  linkedTo?: string;
};

export type TaskItem = {
  /** Derived shipping container; source members retain their identities and completions. */
  shippingTasks?: TaskItem[];
  /** A member of Resale's Ship Items list that lives on another site (e.g. a Self "Ship …" task): its own site, for its pin key */
  homeSite?: SourceId;
  /** A Hub-owned list, distinct from an origin task whose ID also begins with list:. */
  siteListId?: string;
  /** Optional classification supplied by a mail-sync agent. */
  briefKind?: 'reply' | 'shipping' | 'mail';
  id: string;
  title: string;
  detail?: string;
  status?: 'open' | 'done' | 'blocked' | string;
  due?: string;
  /** The day it's planned for (Role Hub "Do on", YYYY-MM-DD): kept out of the Daily Brief until then */
  scheduled?: string;
  /** On the Later shelf: the day it comes back to the open list (lib/scheduled.ts) */
  startsOn?: string;
  starred?: boolean;
  originUrl?: string;
  /** Optional badge: habit vs task vs mail */
  kind?: 'habit' | 'task' | 'mail' | string;
  /** TickTick project id (needed for Open API complete) */
  projectId?: string;
  /** Origin tags (e.g. TickTick) — used by focus-area rules */
  tags?: string[];
  /** When the origin marked it done (ISO) — used as the completion time */
  completedAt?: string;
  /** Short task-type label shown before the title, e.g. "Ship", "End Listing · Depop" */
  tag?: string;
  /** The site asks to keep it off the open count (Resale: 'prep' decision, 'waiting' on an offer) */
  shelf?: string;
  /** Linked into another task as a subtask (that task's title): kept off this site's counts */
  linkedTo?: string;
  /** The origin's own steps, shown as the task's subtasks */
  steps?: OriginStep[];
};

export type SourceSnapshot = {
  source: SourceId | LegacySourceId;
  metrics: Record<string, number>;
  featured: FeaturedItem[];
  tasks: TaskItem[];
  refreshedAt: string;
  /** Lists kept apart from the open tasks (Role Hub: certs to get, portfolio to add) */
  shelves?: Array<{ id: string; label: string; items: TaskItem[] }>;
};

export type FocusItem = {
  id: number;
  text: string;
  space: SourceId;
  done: boolean;
  /** Where Today's List got it: a site task/bill ('site'), a Focus entry, or something from Today. Items without it are old placeholders and are not listed. */
  from?: 'site' | 'focus' | 'today';
  /** Stable key of the thing it points at (a pin key, a focus id, a brief row id) */
  ref?: string;
};

export type WorkroomRequestMessage = { type: 'randys-workroom:request' };

export type WorkroomSnapshotMessage = {
  type: 'randys-workroom:snapshot';
  payload: SourceSnapshot;
};

export type WorkroomCompleteMessage = {
  type: 'randys-workroom:complete';
  payload: { source: SourceId; id: string };
};

export type WorkroomStarMessage = {
  type: 'randys-workroom:star';
  payload: { source: SourceId; id: string; starred: boolean };
};

export type WorkroomMessage =
  | WorkroomRequestMessage
  | WorkroomSnapshotMessage
  | WorkroomCompleteMessage
  | WorkroomStarMessage;

export type MetricDefinition = { key: string; label: string };

export type RelatedLink = { label: string; url: string };

export type SourceDefinition = {
  id: SourceId;
  number: string;
  name: string;
  shortName: string;
  label: string;
  description: string;
  action: string;
  marker: string;
  eyebrow: string;
  intro: string;
  feature: string;
  empty: string;
  url: string | null;
  bridge: 'iframe' | 'popup' | 'local' | 'none';
  placeholder?: boolean;
  metrics: MetricDefinition[];
  allowedOrigins?: string[];
  /** Optional secondary links under the source name (e.g. TickTick Goals / Routines). */
  relatedLinks?: RelatedLink[];
};
