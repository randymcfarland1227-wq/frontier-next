'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import './vision.css';
import type { Capture } from '../../lib/captures';
import type { CompletionLedger } from '../../lib/completions';
import { copyText } from '../../lib/copyText';
import { effortWeek } from '../../lib/effortWeek';
import type { GoalLink, GoalsData } from '../../lib/goals';
import { loadSelfItems, SELF_ITEMS_EVENT } from '../../lib/adapters/self';
import { useTaskRules } from '../../lib/taskRules';
import {
  AREAS, AREA_ORDER, areaOfEffort, copyOut, DAY_PARTS, finishFromTasks, GROUPS, groupOf, guess, isoDay, keystone, makeGoal, NEAR, nextStep, nextUp, patchArea, patchGoal, patchLife,
  patchStep, planYear, removeGoal, saveGoal, SORT_NAME, STAGE_NAME, stageOf, useVision, waitingOn, whenText,
  type AreaId, type NextUp, type Sort, type Vision, type VisionGoal,
} from '../../lib/vision';
import { SegTabs } from '../sticker/SegTabs';
import { Icon } from '../sticker/Icon';
import { MenuRow, type RowMenuItem } from './RowMenu';
import { AddLine, Gem, lit, Near, Tick, Words } from './VisionParts';
import { VisionDream } from './VisionDream';
import { VisionGoalPop } from './VisionGoalPop';
import { VisionPaste, VisionPour } from './VisionPour';
import { VisionWindow, type Pick } from './VisionWindow';

/**
 * Why › Vision opens on Dream: a blank space to find new goals in, with none of the existing ones in view (Randy, Dec 30).
 * The window holds what he has chosen. In the window, the stained glass on the left is the table of contents; the panel beside it follows what's picked:
 * nothing (the year), the centre (the life) or a petal (one part of life). One goal opens in its own pop-out.
 */
type Effort = { id: string; area: AreaId; title: string; week: number };
type Act = { open: (id: string) => void; hover: (id: string | null) => void; full: boolean; year: number };

export function VisionView({ goals: hub, links, ledger, captures, onGoals }: {
  goals: GoalsData | null;
  links: GoalLink[];
  ledger: CompletionLedger;
  captures: Capture[];
  /** Go to Goals & Effort, where the everyday efforts live. */
  onGoals: () => void;
}) {
  const v = useVision();
  const year = planYear();
  const { rules } = useTaskRules();
  const [pick, setPick] = useState<Pick>(null);
  const [hover, setHover] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [pop, setPop] = useState<'pour' | 'paste' | null>(null);
  const [mode, setMode] = useState<'dream' | 'window'>('dream');
  // Kept up here so the list is as he left it when he comes back from a part of life. On a phone the groups start folded.
  const [list, setList] = useState<ListState>(() => ({ show: 'all', shut: window.innerWidth < 760 ? GROUPS.map((g) => g.id) : [] }));
  const panel = useRef<HTMLDivElement>(null);
  const efforts = useMemo<Effort[]>(() => {
    if (!hub) return [];
    const week = effortWeek(hub.goals, links, ledger, captures, rules);
    return hub.goals.map((g) => ({ id: g.id, area: areaOfEffort(g), title: g.title, week: week[g.id] || 0 }));
  }, [hub, links, ledger, captures, rules]);
  const near = useMemo(() => Object.fromEntries(AREA_ORDER.map((id) => [id, v.areas[id]?.near])) as Partial<Record<AreaId, number>>, [v.areas]);

  useEffect(() => {
    const check = () => finishFromTasks(new Set(loadSelfItems().filter((i) => i.done).map((i) => i.id)));
    check();
    window.addEventListener(SELF_ITEMS_EVENT, check);
    return () => window.removeEventListener(SELF_ITEMS_EVENT, check);
  }, []);

  const go = (p: Pick) => {
    setPick(p);
    // On a phone the panel sits under the window: bring it up so a tap visibly does something.
    window.setTimeout(() => {
      const el = panel.current;
      if (el && el.getBoundingClientRect().top > window.innerHeight * 0.6) el.scrollIntoView({ block: 'start', behavior: 'smooth' });
    }, 60);
  };
  const act: Act = { open: setOpen, hover: setHover, full: mine3(v.goals, year).length >= 3, year };
  const opened = open ? v.goals.find((g) => g.id === open) : undefined;
  const pointed = hover ? v.goals.find((g) => g.id === hover) : undefined;

  return (
    <div className="vz">
      <SegTabs className="vz-modes" items={[{ id: 'dream', label: 'Dream' }, { id: 'window', label: 'Window', count: v.goals.length }]} value={mode} onPick={setMode} label="2027 Vision" />
      {mode === 'dream' ? <VisionDream sparks={v.sparks} goals={v.goals} onOpen={setOpen} onWindow={() => setMode('window')} /> : <>
      <div className="vz-top">
        <div className="vz-stage">
          <VisionWindow goals={v.goals} jewels={efforts} near={near} pick={pick} focus={open || hover} onPick={go} onOpen={setOpen} onHover={setHover} />
          <p className="vz-caption" aria-live="polite">
            {pointed ? (
              <><b>{pointed.title}</b><span>{AREAS[pointed.area].name} · {SORT_NAME[pointed.sort]} · {STAGE_NAME[stageOf(pointed)]}</span></>
            ) : (
              <>From the middle out: how close it is today, big goals, bucket list, everyday. Brighter glass is further along.</>
            )}
          </p>
        </div>
        <div className="vz-panel" ref={panel}>
          {pick === null ? <YearPanel v={v} act={act} go={go} onPour={() => setPop('pour')} onPaste={() => setPop('paste')} /> : null}
          {pick === 'life' ? <LifePanel v={v} year={year} go={go} /> : null}
          {pick && pick !== 'life' ? <AreaPanel key={pick} id={pick} v={v} act={act} efforts={efforts.filter((e) => e.area === pick)} go={go} onGoals={onGoals} /> : null}
        </div>
      </div>
      {pick === null ? <Everything v={v} act={act} efforts={efforts} go={go} onPaste={() => setPop('paste')} list={list} onList={setList} /> : null}
      {pick === 'life' ? <TenParts v={v} act={act} go={go} /> : null}
      </>}
      {opened ? <VisionGoalPop key={opened.id} goal={opened} goals={v.goals} full={act.full} onClose={() => setOpen(null)} onOpen={setOpen} /> : null}
      {pop === 'pour' ? <VisionPour goals={v.goals} year={year} onClose={() => setPop(null)} /> : null}
      {pop === 'paste' ? <VisionPaste onClose={() => setPop(null)} /> : null}
    </div>
  );
}

function CopyOut() {
  const [said, say] = useState('');
  const copy = () => void copyText(copyOut()).then((ok) => say(ok ? 'Copied' : "Couldn't copy"));
  return <button type="button" className="vz-link" onClick={copy}>{said || 'Copy everything out'}</button>;
}

/* ---------- one goal, one line ---------- */

const mark = (g: VisionGoal) => patchGoal(g.id, g.doneAt ? { doneAt: undefined } : { doneAt: new Date().toISOString() });
const flip = (g: VisionGoal, year: number) => patchGoal(g.id, g.year ? { year: undefined, when: undefined, star: undefined } : { year });

function menuFor(g: VisionGoal, act: Act): RowMenuItem[] {
  return [
    { label: 'Details…', onSelect: () => act.open(g.id) },
    { label: g.star ? 'Take it out of my three' : 'Make it one of my three', hidden: Boolean(g.doneAt) || (!g.star && act.full), onSelect: () => patchGoal(g.id, g.star ? { star: undefined } : { star: true, year: g.year || act.year }) },
    { label: g.year ? `Not for ${act.year}` : `Make it a ${act.year} goal`, hidden: Boolean(g.doneAt), onSelect: () => flip(g, act.year) },
    { label: g.doneAt ? 'Not done yet' : 'Mark it done', onSelect: () => mark(g) },
    { label: g.sort === 'big' ? 'Make it a bucket list item' : 'Make it a big goal', onSelect: () => patchGoal(g.id, { sort: g.sort === 'big' ? 'bucket' : 'big' }) },
    { label: 'Move to…', items: AREA_ORDER.filter((a) => a !== g.area).map((a) => ({ label: AREAS[a].name, onSelect: () => patchGoal(g.id, { area: a }) })) },
    { label: 'Delete', danger: true, onSelect: () => window.confirm(`Delete "${g.title}"?`) && removeGoal(g) },
  ];
}

/** `short` drops the second line (the full list); `where` names its part of life (the year's three). */
function GoalLine({ g, v, act, short = false, where = false }: { g: VisionGoal; v: Vision; act: Act; short?: boolean; where?: boolean }) {
  const step = nextStep(g);
  const after = waitingOn(g, v.goals)[0];
  const sub = g.doneAt ? `Done ${whenText(isoDay(new Date(g.doneAt)))}` : step ? `Next: ${step.text}` : after ? `Waiting on: ${after.title}` : g.picture || '';
  // No tag means not yet: saying it on every line would only be noise.
  const tag = g.doneAt ? 'Done' : whenText(g.when) || (g.year ? String(g.year) : '');
  return (
    <MenuRow as="li" items={() => menuFor(g, act)} title={g.title} className={`vz-line${g.doneAt ? ' is-done' : ''}${g.year ? '' : ' is-someday'}`} dragProps={{ onPointerEnter: () => act.hover(g.id), onPointerLeave: () => act.hover(null) }}>
      <button type="button" onClick={() => act.open(g.id)}>
        <Gem goal={g} />
        <span className="vz-line-main">
          <span className="vz-line-title">{g.title}{g.star && short ? <Icon name="star" size={12} label="One of my three" className="vz-line-star" /> : null}</span>
          {!short && (sub || where) ? <span className="vz-line-sub">{where ? `${AREAS[g.area].name}${sub ? ' · ' : ''}` : ''}{sub}</span> : null}
        </span>
        {tag ? <span className="vz-line-tag">{tag}</span> : null}
      </button>
    </MenuRow>
  );
}

/* ---------- the year ---------- */

/** The three stay up all year, finished ones too: a win shouldn't leave the list. */
const mine3 = (goals: VisionGoal[], year: number) => goals.filter((g) => g.star && (!g.doneAt || g.year === year));

function YearPanel({ v, act, go, onPour, onPaste }: { v: Vision; act: Act; go: (p: Pick) => void; onPour: () => void; onPaste: () => void }) {
  const { year } = act;
  const [all, setAll] = useState(false);
  const three = mine3(v.goals, year);
  const next = nextUp(v.goals);
  const key = keystone(v.goals);
  const started = Boolean(v.life.line || v.life.day);
  const begun = started && v.goals.length > 0 && v.goals.some((g) => g.star);
  const rest = v.goals.filter((g) => !g.star && !g.doneAt);
  return (
    <>
      <header className="vz-head">
        <h2>{year}</h2>
        <button type="button" className="sk-btn is-prominent" onClick={onPour}>Pour it out</button>
      </header>
      <Words one className="is-line" label={`What ${year} is for`} placeholder={`What is ${year} for, in one line?`} value={v.life.years?.[year]} onSave={(t) => patchLife((l) => ({ years: { ...l.years, [year]: t } }))} />

      {begun ? null : (
        <ol className="vz-start">
          <li className={started ? 'is-done' : ''}><button type="button" onClick={() => go('life')}><b>Picture the life</b><span>What a normal day looks like when it&rsquo;s right.</span></button></li>
          <li className={v.goals.length ? 'is-done' : ''}><button type="button" onClick={onPour}><b>Pour everything out</b><span>Goals, trips, one-day ideas. It sorts them for you.</span></button></li>
          <li><span className="vz-start-row"><b>Pick your three</b><span>The three that would make {year} a good year.</span></span></li>
        </ol>
      )}
      {v.goals.length ? null : <button type="button" className="vz-link" onClick={onPaste}>Or paste in a vision you copied</button>}

      {v.goals.length ? (
        <section>
          <h3>My three</h3>
          <ul className="vz-lines">{three.map((g) => <GoalLine key={g.id} g={g} v={v} act={act} where />)}</ul>
          {three.length < 3 && rest.length ? (
            <select className="vz-pick" value="" aria-label="Pick one of your three" onChange={(e) => patchGoal(e.target.value, (g) => ({ star: true, year: g.year || year }))}>
              <option value="">{three.length ? 'Pick another' : 'Pick the first'}</option>
              {AREA_ORDER.filter((a) => rest.some((g) => g.area === a)).map((a) => (
                <optgroup key={a} label={AREAS[a].name}>{rest.filter((g) => g.area === a).map((g) => <option key={g.id} value={g.id}>{g.title}</option>)}</optgroup>
              ))}
            </select>
          ) : null}
        </section>
      ) : null}

      {next.length ? (
        <section>
          <h3>Start next</h3>
          <ul className="vz-next">{next.slice(0, all ? undefined : 5).map((n) => <NextRow key={n.goal.id} n={n} act={act} />)}</ul>
          {next.length > 5 ? <button type="button" className="vz-link" onClick={() => setAll(!all)}>{all ? 'Show fewer' : `${next.length - 5} more`}</button> : null}
        </section>
      ) : null}

      {key ? (
        <button type="button" className="vz-key" style={lit(key.goal.area)} onClick={() => act.open(key.goal.id)} onPointerEnter={() => act.hover(key.goal.id)} onPointerLeave={() => act.hover(null)}>
          <Gem goal={key.goal} />
          <span><b>{key.goal.title}</b> opens the way for {key.opens} others.{key.goal.year ? '' : ` It isn't one of your ${year} goals yet.`}</span>
        </button>
      ) : null}
    </>
  );
}

const soon = (n: NextUp) => (n.days === null ? 'Any time' : n.days <= 0 ? 'Now' : n.days === 1 ? 'Tomorrow' : n.days < 14 ? `In ${n.days} days` : whenText(n.step.by));

function NextRow({ n, act }: { n: NextUp; act: Act }) {
  return (
    <li onPointerEnter={() => act.hover(n.goal.id)} onPointerLeave={() => act.hover(null)}>
      <Tick done={false} label={`Done: ${n.step.text}`} onPick={() => patchStep(n.goal.id, n.step.id, { done: new Date().toISOString() })} />
      <button type="button" onClick={() => act.open(n.goal.id)}>
        <span className="vz-line-title">{n.step.text}</span>
        <span className="vz-line-sub">{n.goal.title}</span>
      </button>
      <span className={`vz-line-tag${n.days !== null && n.days <= 7 ? ' is-soon' : ''}`}>{soon(n)}</span>
    </li>
  );
}

/* ---------- the life ---------- */

function Back({ go }: { go: (p: Pick) => void }) {
  return <button type="button" className="sk-btn is-small vz-back-btn" onClick={() => go(null)}>Whole window</button>;
}

function LifePanel({ v, year, go }: { v: Vision; year: number; go: (p: Pick) => void }) {
  return (
    <>
      <header className="vz-head"><h2>The life</h2><Back go={go} /></header>
      <Words className="is-line" label="The life I want" placeholder="The life I want, in one line." value={v.life.line} onSave={(line) => patchLife(() => ({ line }))} />
      <section>
        <h3>A normal day in it</h3>
        <p className="vz-hint">Not a holiday. A plain Wednesday, once this is real.</p>
        <dl className="vz-day">
          {DAY_PARTS.map((p) => (
            <div key={p.id}>
              <dt>{p.name}</dt>
              <dd><Words label={p.name} placeholder={DAY_ASK[p.id]} value={v.life.day?.[p.id]} onSave={(t) => patchLife((l) => ({ day: { ...l.day, [p.id]: t } }))} /></dd>
            </div>
          ))}
        </dl>
      </section>
      <section>
        <h3>What {year} is for</h3>
        <Words label={`What ${year} is for`} placeholder="One line. What would make it a good year?" value={v.life.years?.[year]} onSave={(t) => patchLife((l) => ({ years: { ...l.years, [year]: t } }))} />
      </section>
    </>
  );
}
const DAY_ASK = {
  morning: 'Where do you wake up, and what happens first?',
  day: 'What are you working on, and where?',
  evening: "Who's around? What's for dinner?",
  night: 'How does the day end?',
};

const rate = (id: AreaId, near: number | undefined) => patchArea(id, (a) => ({ near, log: near === undefined ? a.log : { ...a.log, [isoDay(new Date()).slice(0, 7)]: near } }));

/** The life part by part, read left to right: what right looks like, this year's version, what it takes, how close it is. */
function TenParts({ v, act, go }: { v: Vision; act: Act; go: (p: Pick) => void }) {
  const { year } = act;
  return (
    <section className="vz-parts">
      <header><h2>Part by part</h2></header>
      <div className="vz-parts-head" aria-hidden="true"><span /><span>When it&rsquo;s right</span><span>In {year}</span><span>What it takes</span><span>How close today</span></div>
      {GROUPS.map((gr) => (
        <div key={gr.id} className="vz-parts-group">
          <h3>{gr.name} <span>{gr.line}</span></h3>
          {gr.areas.map((id) => (
            <div key={id} className="vz-parts-row" style={lit(id)}>
              <button type="button" className="vz-part-name" onClick={() => go(id)}>{AREAS[id].name}</button>
              <Words label={`${AREAS[id].name}, when it's right`} placeholder={AREAS[id].ask} value={v.areas[id]?.dream} onSave={(dream) => patchArea(id, () => ({ dream }))} />
              <Words label={`${AREAS[id].name} in ${year}`} placeholder={`The ${year} version`} value={v.areas[id]?.years?.[year]} onSave={(t) => patchArea(id, (a) => ({ years: { ...a.years, [year]: t } }))} />
              <Takes id={id} goals={v.goals.filter((g) => g.area === id)} act={act} go={go} />
              <Near area={id} value={v.areas[id]?.near} onPick={(n) => rate(id, n)} />
            </div>
          ))}
        </div>
      ))}
    </section>
  );
}

const TAKES = 4;
function Takes({ id, goals, act, go }: { id: AreaId; goals: VisionGoal[]; act: Act; go: (p: Pick) => void }) {
  if (!goals.length) return <AddLine label="Add what it takes" onAdd={(title) => saveGoal(makeGoal({ title, area: id, sort: guess(title).sort }))} />;
  const shown = goals.length > TAKES ? goals.slice(0, TAKES - 1) : goals;
  return (
    <ul className="vz-takes">
      {shown.map((g) => <li key={g.id}><button type="button" onClick={() => act.open(g.id)} onPointerEnter={() => act.hover(g.id)} onPointerLeave={() => act.hover(null)}><Gem goal={g} />{g.title}</button></li>)}
      {shown.length < goals.length ? <li><button type="button" className="vz-link" onClick={() => go(id)}>{goals.length - shown.length} more</button></li> : null}
    </ul>
  );
}

/* ---------- one part of life ---------- */

function AreaPanel({ id, v, act, efforts, go, onGoals }: { id: AreaId; v: Vision; act: Act; efforts: Effort[]; go: (p: Pick) => void; onGoals: () => void }) {
  const { year } = act;
  const area = AREAS[id];
  const note = v.areas[id];
  const at = AREA_ORDER.indexOf(id);
  const step = (by: number) => go(AREA_ORDER[(at + by + AREA_ORDER.length) % AREA_ORDER.length]);
  const was = Object.entries(note?.log || {}).filter(([m, n]) => m < isoDay(new Date()).slice(0, 7) && n !== note?.near).sort().at(-1);
  const list = (sort: Sort) => (
    <section>
      <h3>{sort === 'big' ? 'Big goals' : 'Bucket list'}</h3>
      <ul className="vz-lines">{v.goals.filter((g) => g.area === id && g.sort === sort).map((g) => <GoalLine key={g.id} g={g} v={v} act={act} />)}</ul>
      <AddLine label={sort === 'big' ? 'Add something with a finish line' : 'Add something to do at least once'} onAdd={(title) => saveGoal(makeGoal({ title, area: id, sort }))} />
    </section>
  );
  return (
    <div className="vz-area" style={lit(id)}>
      <header className="vz-head">
        <h2><i className="vz-dot" />{area.name} <span>{groupOf(id).name}</span></h2>
        <div className="vz-turn">
          <button type="button" className="sk-btn is-small is-icon" aria-label="Previous part" onClick={() => step(-1)}><Icon name="chevron" size={14} className="is-left" /></button>
          <button type="button" className="sk-btn is-small is-icon" aria-label="Next part" onClick={() => step(1)}><Icon name="chevron" size={14} /></button>
          <Back go={go} />
        </div>
      </header>
      <section>
        <h3>When it&rsquo;s right</h3>
        <Words className="is-line" label={`${area.name}, when it's right`} placeholder={area.ask} value={note?.dream} onSave={(dream) => patchArea(id, () => ({ dream }))} />
      </section>
      <div className="vz-pair">
        <section>
          <h3>In {year}</h3>
          <Words label={`${area.name} in ${year}`} placeholder="How far this year?" value={note?.years?.[year]} onSave={(t) => patchArea(id, (a) => ({ years: { ...a.years, [year]: t } }))} />
        </section>
        <section>
          <h3>Today</h3>
          <Near area={id} value={note?.near} onPick={(n) => rate(id, n)} />
          {was ? <p className="vz-hint">{NEAR[was[1]]} in {whenText(was[0])}</p> : null}
        </section>
      </div>
      {list('big')}
      {list('bucket')}
      {efforts.length ? (
        <section>
          <h3>Everyday <button type="button" className="vz-link" onClick={onGoals}>Goals &amp; Effort</button></h3>
          <ul className="vz-efforts">{efforts.map((e) => <li key={e.id} className={e.week ? '' : 'is-quiet'}>{e.title}<b>{e.week ? `${e.week} this week` : 'None this week'}</b></li>)}</ul>
        </section>
      ) : null}
    </div>
  );
}

/* ---------- everything, as a list ---------- */

type Show = 'all' | 'year' | 'someday' | 'done';
type ListState = { show: Show; shut: string[] };

function Everything({ v, act, efforts, go, onPaste, list: { show, shut }, onList }: { v: Vision; act: Act; efforts: Effort[]; go: (p: Pick) => void; onPaste: () => void; list: ListState; onList: (l: ListState) => void }) {
  if (!v.goals.length) return null;
  const fits: Record<Show, (g: VisionGoal) => boolean> = { all: () => true, year: (g) => Boolean(g.year) && !g.doneAt, someday: (g) => !g.year && !g.doneAt, done: (g) => Boolean(g.doneAt) };
  const items: Array<{ id: Show; label: string }> = [{ id: 'all', label: 'All' }, { id: 'year', label: `For ${act.year}` }, { id: 'someday', label: 'Not yet' }, { id: 'done', label: 'Done' }];
  const mine = v.goals.filter(fits[show]);
  return (
    <section className="vz-all">
      <header>
        <h2>Everything</h2>
        <SegTabs items={items.map((i) => ({ ...i, count: v.goals.filter(fits[i.id]).length }))} value={show} onPick={(next) => onList({ show: next, shut })} label="Which goals to show" />
      </header>
      <div className="vz-cols">
        {GROUPS.map((gr) => {
          const closed = shut.includes(gr.id);
          return (
            <div key={gr.id} className="vz-col">
              <button type="button" className="vz-col-head" aria-expanded={!closed} onClick={() => onList({ show, shut: closed ? shut.filter((x) => x !== gr.id) : [...shut, gr.id] })}>
                <Icon name="chevron" size={14} /><b>{gr.name}</b><span>{gr.line}</span><em>{mine.filter((g) => gr.areas.includes(g.area)).length}</em>
              </button>
              {closed ? null : gr.areas.map((id) => {
                const here = mine.filter((g) => g.area === id);
                const daily = efforts.filter((e) => e.area === id).length;
                return (
                  <div key={id} className="vz-part" style={lit(id)}>
                    <button type="button" className="vz-part-name" onClick={() => go(id)}>{AREAS[id].name}</button>
                    {here.length ? <ul className="vz-lines">{here.map((g) => <GoalLine key={g.id} g={g} v={v} act={act} short />)}</ul> : show === 'all' ? <p className="vz-hint">{daily ? `Nothing with a finish line. ${daily} everyday ${daily === 1 ? 'effort' : 'efforts'}.` : 'Nothing yet.'}</p> : null}
                  </div>
                );
              })}
            </div>
          );
        })}
      </div>
      <p className="vz-foot"><CopyOut /><button type="button" className="vz-link" onClick={onPaste}>Paste it back in</button></p>
    </section>
  );
}
