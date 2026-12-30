'use client';

import { useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { AREAS, AREA_ORDER, GROUPS, levelOf, opensAll, stageOf, type AreaId, type VisionGoal } from '../../lib/vision';
import { lit } from './VisionParts';

/**
 * Vision's table of contents, drawn as a rose window. The centre is the life he wants, each petal is one part of it.
 * Rings, inside out: how close each part is today · big goals · bucket list · everyday efforts (the rim jewels).
 * Glass is dark for a someday, glows once it's planned and blazes when it's done. Gold threads show what opens what.
 */
export type RimJewel = { id: string; area: AreaId; title: string; week: number };
export type Pick = AreaId | 'life' | null;

const C = 500;
const SPAN = 360 / AREA_ORDER.length;
const START = 36; // Foundation at the base, Music at the top
const R = { core: 58, rose: 139, big0: 150, big1: 296, list0: 306, list1: 408, rim: 432, rim1: 452, band: 496 };
const NAME = (R.rim1 + R.band) / 2;
const MOST = 6; // panes per petal and ring; the last one stands for the rest

const xy = (r: number, deg: number): [number, number] => {
  const a = (deg * Math.PI) / 180;
  return [C + r * Math.cos(a), C + r * Math.sin(a)];
};
const at = (r: number, deg: number) => xy(r, deg).map((n) => n.toFixed(1)).join(' ');
const arc = (r: number, deg: number, sweep: 0 | 1) => `A${r} ${r} 0 0 ${sweep} ${at(r, deg)}`;
const sector = (a0: number, a1: number, r0: number, r1: number) => `M${at(r0, a0)}L${at(r1, a0)}${arc(r1, a1, 1)}L${at(r0, a1)}${arc(r0, a0, 0)}Z`;
const startOf = (area: AreaId) => START + AREA_ORDER.indexOf(area) * SPAN;
const upright = (deg: number) => ((deg % 360) + 360) % 360 >= 180;

type Slot = { goal?: VisionGoal; more?: number; area: AreaId; sort: 'big' | 'bucket'; a0: number; a1: number; r0: number; r1: number };

function slotsFor(goals: VisionGoal[]): Slot[] {
  const out: Slot[] = [];
  for (const area of AREA_ORDER)
    for (const sort of ['big', 'bucket'] as const) {
      const mine = goals.filter((g) => g.area === area && g.sort === sort);
      const shown = mine.length > MOST ? mine.slice(0, MOST - 1) : mine;
      const count = Math.max(1, Math.min(MOST, mine.length));
      const [r0, r1] = sort === 'big' ? [R.big0, R.big1] : [R.list0, R.list1];
      for (let i = 0; i < count; i++) {
        const a0 = startOf(area) + (SPAN / count) * i;
        out.push({ goal: shown[i], more: mine.length > MOST && i === count - 1 ? mine.length - shown.length : undefined, area, sort, a0, a1: a0 + SPAN / count, r0, r1 });
      }
    }
  return out;
}

type Facet = { d: string; shade: number };
const poly = (pts: Array<[number, number]>) => `M${pts.map((p) => p.map((n) => n.toFixed(1)).join(' ')).join('L')}Z`;
const lerp = (a: [number, number], b: [number, number], t: number): [number, number] => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
/** Light comes from the upper left of the whole window: how much a facet leaning from `c` towards `p` faces it (-1 to 1). */
function facing(c: [number, number], p: [number, number]): number {
  const [x, y] = [p[0] - c[0], p[1] - c[1]];
  return (-0.6 * x - 0.8 * y) / (Math.hypot(x, y) || 1);
}
/** The four bevels behind the cut. */
function bevels(s: Slot): Facet[] {
  const mid = (s.a0 + s.a1) / 2;
  const rm = s.r0 + (s.r1 - s.r0) * 0.56;
  const c = xy(rm, mid);
  return ([[s.a0, mid, rm, s.r1], [mid, s.a1, rm, s.r1], [s.a0, mid, s.r0, rm], [mid, s.a1, s.r0, rm]] as const).map(([a0, a1, r0, r1]) => ({ d: sector(a0, a1, r0, r1), shade: facing(c, xy((r0 + r1) / 2, (a0 + a1) / 2)) * 0.8 }));
}
/** The cut itself: a faceted diamond for a big goal, a smooth pointed arch for the bucket list. */
function cut(s: Slot): { d: string; facets: Facet[] } {
  const mid = (s.a0 + s.a1) / 2;
  const half = (s.a1 - s.a0) / 2;
  const h = s.r1 - s.r0;
  if (s.sort === 'big') {
    const w = Math.min(half * 0.78, 9.5);
    const rm = s.r0 + h * 0.6;
    const c = xy(rm, mid);
    const outer = [xy(s.r1 - 8, mid), xy(rm, mid + w), xy(s.r0 + 8, mid), xy(rm, mid - w)];
    const inner = outer.map((p) => lerp(c, p, 0.46));
    return { d: poly(outer), facets: outer.map((p, i) => {
      const n = (i + 1) % 4;
      return { d: poly([p, outer[n], inner[n], inner[i]]), shade: facing(c, lerp(p, outer[n], 0.5)) };
    }) };
  }
  const w = Math.min(half * 0.78, 7.5);
  const base = s.r0 + 7;
  const spring = s.r0 + h * 0.42;
  return { d: `M${at(base, mid - w)}L${at(spring, mid - w)}Q${at(s.r0 + h * 0.78, mid - w * 0.86)} ${at(s.r1 - 7, mid)}Q${at(s.r0 + h * 0.78, mid + w * 0.86)} ${at(spring, mid + w)}L${at(base, mid + w)}${arc(base, mid - w, 0)}Z`, facets: [] };
}
/** Plain leaded lattice for a pane with nothing in it yet: a jewel only appears where there's a goal. */
function lattice(s: Slot): string {
  const [cols, rows] = [4, s.sort === 'big' ? 3 : 2];
  const spot = (u: number, v: number) => at(s.r0 + (s.r1 - s.r0) * v, s.a0 + (s.a1 - s.a0) * u);
  let d = '';
  for (let i = -rows; i <= cols; i++) {
    const v0 = Math.max(0, -i / rows);
    const v1 = Math.min(1, (cols - i) / rows);
    if (v1 <= v0) continue;
    const [u0, u1] = [(i + v0 * rows) / cols, (i + v1 * rows) / cols];
    d += `M${spot(u0, v0)}L${spot(u1, v1)}M${spot(1 - u0, v0)}L${spot(1 - u1, v1)}`;
  }
  return d;
}
const Shade = ({ list, by }: { list: Facet[]; by: number }) => list.map((f) => <path key={f.d} className={f.shade > 0 ? 'vz-hi' : 'vz-lo'} d={f.d} opacity={(Math.abs(f.shade) * by).toFixed(2)} />);

/** Streaks and tiny bubbles, like old hand-made glass. Drawn once and laid over every pane. */
function makeTexture(): string {
  if (typeof document === 'undefined') return '';
  const c = document.createElement('canvas');
  c.width = c.height = 460;
  const g = c.getContext('2d');
  if (!g) return '';
  g.fillStyle = 'gray';
  g.fillRect(0, 0, 460, 460);
  const r = (a: number, b: number) => a + Math.random() * (b - a);
  const tone = (alpha: number) => {
    g.globalAlpha = alpha;
    return Math.random() < 0.52 ? 'white' : 'black';
  };
  for (let i = 0; i < 34; i++) {
    const [x, y, s] = [r(0, 460), r(0, 460), r(30, 100)];
    const blot = g.createRadialGradient(x, y, 0, x, y, s);
    blot.addColorStop(0, tone(r(0.1, 0.24)));
    blot.addColorStop(1, 'transparent');
    g.fillStyle = blot;
    g.fillRect(0, 0, 460, 460);
  }
  for (let i = 0; i < 1000; i++) {
    const [x, y, len, turn] = [r(-40, 500), r(-40, 500), r(16, 110), r(-0.6, -0.15)];
    g.strokeStyle = tone(r(0.03, 0.12));
    g.lineWidth = r(0.4, 2.4);
    g.beginPath();
    g.moveTo(x, y);
    g.quadraticCurveTo(x + Math.cos(turn) * len * 0.5 + r(-6, 6), y + Math.sin(turn) * len * 0.5 + r(-6, 6), x + Math.cos(turn) * len, y + Math.sin(turn) * len);
    g.stroke();
  }
  for (let i = 0; i < 260; i++) {
    g.fillStyle = tone(r(0.14, 0.34));
    g.beginPath();
    g.ellipse(r(0, 460), r(0, 460), r(0.5, 1.7), r(0.4, 1.1), r(0, 3), 0, 7);
    g.fill();
  }
  return c.toDataURL('image/webp', 0.86);
}

const onKeys = (run: () => void) => (e: ReactKeyboardEvent) => {
  if (e.key !== 'Enter' && e.key !== ' ') return;
  e.preventDefault();
  run();
};
const howMany = (n: number) => (n === 0 ? 'no goals yet' : n === 1 ? '1 goal' : `${n} goals`);
const weekLevel = (n: number) => (n <= 0 ? 0.08 : n < 3 ? 0.45 : n < 7 ? 0.72 : 1);

/** The four-point glint on a finished goal: "done" never rests on brightness alone. */
const spark = ([x, y]: number[]) => `M${x} ${y - 26}Q${x + 3} ${y - 3} ${x + 17} ${y}Q${x + 3} ${y + 3} ${x} ${y + 26}Q${x - 3} ${y + 3} ${x - 17} ${y}Q${x - 3} ${y - 3} ${x} ${y - 26}Z`;

export function VisionWindow({
  goals, jewels, near, pick, focus, onPick, onOpen, onHover,
}: {
  goals: VisionGoal[];
  jewels: RimJewel[];
  near: Partial<Record<AreaId, number>>;
  pick: Pick;
  /** The goal to light up with its threads (hovered here or in the lists). */
  focus: string | null;
  onPick: (p: Pick) => void;
  onOpen: (id: string) => void;
  onHover: (id: string | null) => void;
}) {
  const [texture] = useState(makeTexture);
  const box = useRef<SVGSVGElement>(null);
  const [small, setSmall] = useState(false);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    // Fires once right away too. On a small window a tap opens the petal: single panes are too small for a thumb.
    const ro = new ResizeObserver(() => setSmall(el.clientWidth < 470));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const slots = useMemo(() => slotsFor(goals), [goals]);
  const spot = (id: string) => {
    const s = slots.find((x) => x.goal?.id === id) || slots.find((x) => x.more && goals.some((g) => g.id === id && g.area === x.area && g.sort === x.sort));
    return s ? { r: (s.r0 + s.r1) / 2, a: (s.a0 + s.a1) / 2 } : null;
  };
  const thread = (from: string, to: string) => {
    const [p, q] = [spot(from), spot(to)];
    if (!p || !q) return '';
    const [x0, y0] = xy(p.r, p.a);
    const [x1, y1] = xy(q.r, q.a);
    const pull = 0.34;
    return `M${x0.toFixed(1)} ${y0.toFixed(1)}Q${(C + ((x0 + x1) / 2 - C) * pull).toFixed(1)} ${(C + ((y0 + y1) / 2 - C) * pull).toFixed(1)} ${x1.toFixed(1)} ${y1.toFixed(1)}`;
  };
  const focused = focus ? goals.find((g) => g.id === focus) : undefined;
  // What it needs, then everything it opens the way for: the first link is bright, the ones after it are fainter.
  const after = focused ? opensAll(focused, goals) : new Set<string>();
  type Link = { from: string; to: string; end: string; near: boolean };
  const links: Link[] = focused
    ? [
        ...(focused.needs || []).map((id) => ({ from: id, to: focused.id, end: id, near: true })),
        ...goals.filter((o) => after.has(o.id)).flatMap((o) => (o.needs || []).filter((id) => id === focused.id || after.has(id)).map((id) => ({ from: id, to: o.id, end: o.id, near: id === focused.id }))),
      ]
    : pick && pick !== 'life'
      ? // A part of life is picked: every link in or out of it.
        goals.flatMap((o) => (o.needs || []).filter((id) => o.area === pick || goals.find((g) => g.id === id)?.area === pick).map((id) => ({ from: id, to: o.id, end: o.area === pick ? id : o.id, near: true })))
      : [];
  const threads = links.map((t) => ({ ...t, key: `${t.from}-${t.to}`, d: thread(t.from, t.to) })).filter((t) => t.d);
  const start = focused && spot(focused.id);

  return (
    <div className="vz-window">
    {/* The light it throws on the page: a blurred copy in its own layer, so it costs nothing while the window changes. */}
    <svg className="vz-halo" viewBox="0 0 1000 1000" aria-hidden="true"><use href="#vz-glass" /></svg>
    <svg ref={box} className={`vz-rose${small ? ' is-small' : ''}`} viewBox="0 0 1000 1000" role="group" aria-label="Your vision as a window. Each petal is one part of your life.">
      <defs>
        <clipPath id="vz-clip"><circle cx={C} cy={C} r={R.rim1} /></clipPath>
        <radialGradient id="vz-shine" cx=".38" cy=".3" r=".85">
          <stop offset="0" className="vz-s-hi" />
          <stop offset=".55" className="vz-s-mid" />
          <stop offset="1" className="vz-s-lo" />
        </radialGradient>
        <linearGradient id="vz-gold" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" className="vz-g-a" />
          <stop offset=".35" className="vz-g-b" />
          <stop offset=".6" className="vz-g-a" />
          <stop offset="1" className="vz-g-c" />
        </linearGradient>
        <radialGradient id="vz-burst">
          <stop offset="0" className="vz-c-hot" />
          <stop offset=".72" className="vz-c-cool" />
        </radialGradient>
        {AREA_ORDER.map((id) => {
          const a = startOf(id);
          const up = upright(a + SPAN / 2);
          return <path key={id} id={`vz-n-${id}`} d={up ? `M${at(NAME, a)}${arc(NAME, a + SPAN, 1)}` : `M${at(NAME, a + SPAN)}${arc(NAME, a, 0)}`} />;
        })}
      </defs>

      <circle cx={C} cy={C} r={R.rim1} className="vz-back" />

      <g id="vz-glass">
        {slots.map((s) => {
          const level = s.goal ? levelOf(s.goal) : 0;
          const stage = s.goal ? stageOf(s.goal) : undefined;
          const key = `${s.area}-${s.sort}-${s.goal?.id || s.a0}`;
          const shape = cut(s);
          return (
            <g
              key={key}
              className={`vz-pane${s.goal || s.more ? '' : ' is-empty'}${stage === 'done' ? ' is-done' : ''}${s.goal?.star ? ' is-star' : ''}${s.goal && focus === s.goal.id ? ' is-focus' : ''}`}
              style={lit(s.area, level)}
              onClick={() => (s.goal && !small ? onOpen(s.goal.id) : onPick(s.area))}
              onPointerEnter={() => onHover(s.goal?.id || null)}
              onPointerLeave={() => onHover(null)}
            >
              <path className="vz-a" d={sector(s.a0, s.a1, s.r0, s.r1)} />
              {s.goal || s.more ? (
                <>
                  <Shade list={bevels(s)} by={0.34} />
                  <path className="vz-k" d={shape.d} />
                  {shape.facets.length ? <Shade list={shape.facets} by={0.56} /> : <path className="vz-gloss" d={shape.d} fill="url(#vz-shine)" />}
                </>
              ) : (
                <path className="vz-lattice" d={lattice(s)} />
              )}
              {stage === 'done' ? (
                <>
                  <path className="vz-core" d={shape.d} fill="url(#vz-burst)" />
                  <path className="vz-spark" d={spark(xy((s.r0 + s.r1) / 2, (s.a0 + s.a1) / 2))} />
                </>
              ) : null}
              {s.more ? <text className="vz-more" x={xy((s.r0 + s.r1) / 2, (s.a0 + s.a1) / 2)[0]} y={xy((s.r0 + s.r1) / 2, (s.a0 + s.a1) / 2)[1]}>+{s.more}</text> : null}
            </g>
          );
        })}
        {AREA_ORDER.map((id) => (
          <g key={id} className="vz-bed" style={lit(id, 0)}>
            <path d={sector(startOf(id), startOf(id) + SPAN, 411, R.rim1)} onClick={() => onPick(id)} />
            <path d={sector(startOf(id), startOf(id) + SPAN, 0, 146)} />
          </g>
        ))}
        {jewels.map((j) => {
          const mine = jewels.filter((x) => x.area === j.area);
          const each = SPAN / mine.length;
          const [x, y] = xy(R.rim, startOf(j.area) + each * (mine.indexOf(j) + 0.5));
          const size = Math.min(15, ((each * Math.PI) / 180) * R.rim * 0.5 - 4);
          return (
            <g key={j.id} className="vz-jewel" style={lit(j.area, weekLevel(j.week))} onClick={() => onPick(j.area)}>
              <circle className="vz-k" cx={x} cy={y} r={size} />
              <circle className="vz-gloss" cx={x} cy={y} r={size} fill="url(#vz-shine)" />
            </g>
          );
        })}
        {AREA_ORDER.map((id) => {
          const mid = startOf(id) + SPAN / 2;
          const w = SPAN * 0.62;
          return (
            <path
              key={id}
              className="vz-ray-petal"
              style={lit(id, near[id] === undefined ? 0.12 : 0.24 + near[id]! * 0.19)}
              d={`M${at(R.core - 6, mid)}Q${at(R.rose - 30, mid + w)} ${at(R.rose, mid)}Q${at(R.rose - 30, mid - w)} ${at(R.core - 6, mid)}Z`}
            />
          );
        })}
      </g>

      {/* Clipped on its own, not inside a clipped group: a group would stop it blending with the glass under it. */}
      {texture ? <image href={texture} x={C - R.rim1} y={C - R.rim1} width={R.rim1 * 2} height={R.rim1 * 2} clipPath="url(#vz-clip)" className="vz-texture" aria-hidden="true" /> : null}
      <g className="vz-over" aria-hidden="true">
        {AREA_ORDER.map((id) => (
          <path key={id} className={`vz-veil${pick && pick !== id ? ' is-on' : ''}`} d={sector(startOf(id), startOf(id) + SPAN, R.big0 - 6, R.rim1)} />
        ))}
      </g>

      <g className="vz-lead" aria-hidden="true">
        {AREA_ORDER.map((id) => {
          const first = GROUPS.some((g) => g.areas[0] === id);
          return <path key={id} className={first ? 'is-group' : ''} d={`M${at(R.rose + 4, startOf(id))}L${at(R.rim1, startOf(id))}`} />;
        })}
        {[144, 301, 411, R.rim1].map((r) => <circle key={r} cx={C} cy={C} r={r} className={r === 301 ? 'is-wide' : ''} />)}
        <g className="vz-lead-hi">
          {[144, 301, 411, R.rim1].map((r) => <circle key={r} cx={C - 1.6} cy={C - 2.1} r={r} />)}
          {AREA_ORDER.map((id) => <path key={id} transform="translate(-1.6 -2.1)" d={`M${at(R.rose + 6, startOf(id))}L${at(R.rim1, startOf(id))}`} />)}
        </g>
      </g>

      {threads.length || start ? (
        <g className="vz-threads" aria-hidden="true">
          {threads.map((t) => {
            const p = spot(t.end)!;
            const [x, y] = xy(p.r, p.a);
            return <g key={t.key} className={t.near ? '' : 'is-far'}><path d={t.d} className="vz-thread-glow" /><path d={t.d} className="vz-thread" /><circle cx={x} cy={y} r="9" /></g>;
          })}
          {start ? <circle cx={xy(start.r, start.a)[0]} cy={xy(start.r, start.a)[1]} r="12" /> : null}
        </g>
      ) : null}

      <circle cx={C} cy={C} r={(R.rim1 + R.band) / 2 + 1} className="vz-band" />
      <circle cx={C} cy={C} r={R.rim1 + 1} className="vz-ring" />
      <circle cx={C} cy={C} r={R.band - 1} className="vz-ring" />
      {AREA_ORDER.map((id) => (
        <g
          key={id}
          role="button"
          tabIndex={0}
          aria-pressed={pick === id}
          aria-label={`${AREAS[id].name}: ${howMany(goals.filter((g) => g.area === id).length)}`}
          className={`vz-name${pick === id ? ' is-on' : ''}`}
          style={lit(id)}
          onClick={() => onPick(pick === id ? null : id)}
          onKeyDown={onKeys(() => onPick(pick === id ? null : id))}
        >
          <path d={sector(startOf(id) + 0.5, startOf(id) + SPAN - 0.5, R.rim1 + 3, R.band - 3)} />
          <text dy=".35em"><textPath href={`#vz-n-${id}`} startOffset="50%">{AREAS[id].name}</textPath></text>
        </g>
      ))}
      <g role="button" tabIndex={0} aria-pressed={pick === 'life'} aria-label="The life you want" className={`vz-heart${pick === 'life' ? ' is-on' : ''}`} onClick={() => onPick(pick === 'life' ? null : 'life')} onKeyDown={onKeys(() => onPick(pick === 'life' ? null : 'life'))}>
        <circle cx={C} cy={C} r={R.rose + 4} className="vz-heart-hit" />
        <circle cx={C} cy={C} r={R.core} className="vz-heart-glass" fill="url(#vz-gold)" />
        <text x={C} y={C} dy=".35em">Life</text>
      </g>
    </svg>
    <div className="vz-sweep" aria-hidden="true"><i /></div>
    </div>
  );
}
