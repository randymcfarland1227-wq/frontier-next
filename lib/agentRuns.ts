/**
 * Map › Agent runs (Randy, Dec 23): when each automatic run happens, laid out by time.
 *
 * Life Hub can't read Claude routines itself (they live in Claude Duet, not in any API this site can
 * call), so this is a hand-kept list. Times are stored the way the routines store them, in UTC, and
 * turned into Randy's clock (America/New_York) for each day, so a daylight-saving change moves them
 * the same way the real routines move. When a routine is added, moved or removed, update AGENTS and
 * CHECKED_ON together.
 */

export const TZ = 'America/New_York';
/** The day this list was last checked against Randy's real routines. */
export const CHECKED_ON = '2026-12-22';

export type AgentKind = 'claude' | 'email';
export type Agent = {
  id: string;
  /** Short name, the card's title */
  name: string;
  kind: AgentKind;
  color: string;
  /** Run times in UTC, as the routine's own schedule has them (these shift an hour with daylight saving) */
  utc?: Array<{ h: number; m: number }>;
  /** Or run times on Randy's own clock, for a routine that keeps local time all year */
  et?: Array<{ h: number; m: number }>;
  /** Only on these days of Randy's week (0 = Sunday). Leave out for every day. */
  days?: number[];
  /** What it does, in plain words */
  what: string;
  /** Where its result shows up */
  lands: string;
  /** What it looks at, when known */
  reads?: string;
};

export const AGENTS: Agent[] = [
  {
    id: 'brief',
    name: 'Morning brief',
    kind: 'claude',
    color: '#f2a93b',
    utc: [{ h: 13, m: 21 }],
    what: 'Reads your mail, calendar and tasks overnight and writes the day’s brief: what needs you first, then the rest.',
    lands: 'Your main channel in Claude Duet',
    reads: 'Mail, calendar, Tasks page and notes',
  },
  {
    id: 'checkin',
    name: 'Check-ins',
    kind: 'claude',
    color: '#8b6cf0',
    utc: [{ h: 12, m: 51 }, { h: 18, m: 51 }, { h: 0, m: 51 }],
    what: 'Looks back over the last 6 hours and ahead 6 more. It only messages you when something needs you.',
    lands: 'Your main channel in Claude Duet, only when something needs you',
    reads: 'Mail, calendar and Tasks page',
  },
  {
    id: 'muse',
    name: 'Muse',
    kind: 'email',
    color: '#2fb3c6',
    et: [{ h: 9, m: 0 }],
    what: 'Your Muse email routine, sent once a day.',
    lands: 'Your email',
  },
];

/** Life Hub's own Google script: not an agent, but it's what keeps mail, packages, calendar and bills fresh here. */
export const SYNC = { every: 10, what: 'Starred mail, packages, calendar and bills' };

export type Run = { agent: Agent; at: Date; /** minutes after midnight on Randy's clock */ min: number };

const dayFmt = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' });
const partsFmt = new Intl.DateTimeFormat('en-US', { timeZone: TZ, hour: 'numeric', minute: 'numeric', weekday: 'short', hourCycle: 'h23' });
const WEEK = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** Randy's calendar day for a moment, as YYYY-MM-DD. */
export const etDay = (d: Date) => dayFmt.format(d);

/** Hour, minute and weekday on Randy's clock. */
export function etClock(d: Date): { h: number; m: number; wd: number; min: number } {
  const p = Object.fromEntries(partsFmt.formatToParts(d).map((x) => [x.type, x.value]));
  const h = Number(p.hour) % 24;
  const m = Number(p.minute);
  return { h, m, wd: WEEK.indexOf(p.weekday), min: h * 60 + m };
}

/** The moment Randy's clock reads h:m on the day YYYY-MM-DD. */
export function etAt(dayKey: string, h: number, m: number): Date {
  const [y, mo, d] = dayKey.split('-').map(Number);
  let at = new Date(Date.UTC(y, mo - 1, d, h + 5, m)); // EST guess, then correct for EDT
  for (let i = 0; i < 2; i++) {
    const c = etClock(at);
    const drift = (c.min - (h * 60 + m) + 1440 + 720) % 1440 - 720;
    if (!drift) break;
    at = new Date(at.getTime() - drift * 60000);
  }
  return at;
}

/** Noon on Randy's clock for each day of the week that holds `now`, Monday first. */
export function weekDays(now: Date): Date[] {
  const c = etClock(now);
  const noon = new Date(now.getTime() - (c.min - 720) * 60000);
  const back = (c.wd + 6) % 7; // days since Monday
  return Array.from({ length: 7 }, (_, i) => new Date(noon.getTime() + (i - back) * 86400000));
}

/** Every run that falls on the same day (Randy's clock) as `day`, earliest first. */
export function runsOn(day: Date, agents: Agent[] = AGENTS): Run[] {
  const key = etDay(day);
  const out: Run[] = [];
  for (const agent of agents) {
    for (const off of [-1, 0, 1]) {
      const base = new Date(day.getTime() + off * 86400000);
      const slots = [
        ...(agent.utc || []).map((t) => new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth(), base.getUTCDate(), t.h, t.m))),
        ...(off === 0 ? (agent.et || []).map((t) => etAt(key, t.h, t.m)) : []),
      ];
      for (const at of slots) {
        if (etDay(at) !== key) continue;
        const c = etClock(at);
        if (agent.days && !agent.days.includes(c.wd)) continue;
        if (!out.some((r) => r.agent.id === agent.id && r.at.getTime() === at.getTime())) out.push({ agent, at, min: c.min });
      }
    }
  }
  return out.sort((a, b) => a.at.getTime() - b.at.getTime());
}

/** The next run after `now`, looking up to a week ahead. */
export function nextRun(now: Date, agents: Agent[] = AGENTS): Run | null {
  for (let i = 0; i < 8; i++) {
    const hit = runsOn(new Date(now.getTime() + i * 86400000), agents).find((r) => r.at.getTime() > now.getTime());
    if (hit) return hit;
  }
  return null;
}

/** "8:21 AM" on Randy's clock. */
export const clockText = (d: Date) => d.toLocaleTimeString('en-US', { timeZone: TZ, hour: 'numeric', minute: '2-digit' });

/** "in 3h 12m", "in 40m", "now". */
export function untilText(from: Date, to: Date): string {
  const mins = Math.round((to.getTime() - from.getTime()) / 60000);
  if (mins <= 0) return 'now';
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return h ? `in ${h}h${m ? ` ${m}m` : ''}` : `in ${m}m`;
}

/** "Every day" or "Mon, Thu". */
export const daysText = (a: Agent) => (a.days?.length ? a.days.map((d) => WEEK[d]).join(', ') : 'Every day');
