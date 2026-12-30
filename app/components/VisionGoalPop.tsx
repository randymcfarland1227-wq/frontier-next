'use client';

import { useState } from 'react';
import { addSelfItems } from '../../lib/adapters/self';
import { openProject, addSelfProject } from '../../lib/selfProjects';
import {
  addPlan, AREAS, AREA_ORDER, guessPlan, money, moveDate, newId, nextStep, openSteps, patchGoal, patchStep, perMonth, PLANS, planYear, removeGoal, unlocks, waitingOn, whenText, wouldLoop,
  type AreaId, type PlanKind, type Sort, type Step, type VisionGoal,
} from '../../lib/vision';
import { Dialog } from '../sticker/Dialog';
import { Icon } from '../sticker/Icon';
import { SegTabs } from '../sticker/SegTabs';
import { MenuRow } from './RowMenu';
import { AddLine, Gem, lit, Tick, Words } from './VisionParts';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const two = (n: number | string) => String(n).padStart(2, '0');

/** One goal, all of it: the picture, when, what it costs, the steps back from the date, and what it's tied to. */
export function VisionGoalPop({ goal: g, goals, full, onClose, onOpen }: {
  goal: VisionGoal;
  goals: VisionGoal[];
  /** Three are already picked. */
  full: boolean;
  onClose: () => void;
  onOpen: (id: string) => void;
}) {
  const set = (change: Partial<VisionGoal>) => patchGoal(g.id, change);
  const each = perMonth(g);
  const amount = (key: 'cost' | 'saved', label: string) => (
    <label className="sk-field">
      <span>{label}</span>
      <span className="vz-money"><input key={g[key] ?? ''} type="number" inputMode="decimal" min={0} defaultValue={g[key] ?? ''} placeholder="0" onBlur={(e) => set({ [key]: e.target.value === '' ? undefined : Math.max(0, Number(e.target.value)) })} /></span>
    </label>
  );
  return (
    <Dialog label={g.title} onClose={onClose} className="vz-pop">
      <div className="vz-pop-in" style={lit(g.area)}>
        <header className="vz-pop-head">
          <Gem goal={g} />
          <Words one className="is-title" label="Goal" value={g.title} onSave={(t) => t && set({ title: t })} />
          <button type="button" className={`sk-btn is-icon vz-star${g.star ? ' is-on' : ''}`} aria-pressed={Boolean(g.star)} disabled={!g.star && full} title={!g.star && full ? 'You already have three. Take one out first.' : 'One of my three'} aria-label="One of my three" onClick={() => set(g.star ? { star: undefined } : { star: true, year: g.year || planYear() })}>
            <Icon name="star" size={16} />
          </button>
          <button type="button" className="sk-btn is-icon" aria-label="Close" data-autofocus onClick={onClose}><Icon name="close" size={16} /></button>
        </header>

        <div className="vz-pop-bar">
          <select value={g.area} aria-label="Part of life" onChange={(e) => set({ area: e.target.value as AreaId })}>
            {AREA_ORDER.map((a) => <option key={a} value={a}>{AREAS[a].name}</option>)}
          </select>
          <SegTabs<Sort> items={[{ id: 'big', label: 'Big goal' }, { id: 'bucket', label: 'Bucket list' }]} value={g.sort} onPick={(sort) => set({ sort })} label="Kind" />
          <When g={g} />
        </div>

        <Words className="is-line" label="Picture it" placeholder="Picture it done. Where are you, who's there, what does it feel like?" value={g.picture} onSave={(picture) => set({ picture })} />

        <Steps g={g} />

        <div className="vz-pop-fields">
          <label className="sk-field"><span>Who with</span><input key={g.who ?? ''} defaultValue={g.who} onBlur={(e) => e.target.value.trim() !== (g.who || '') && set({ who: e.target.value.trim() || undefined })} /></label>
          {amount('cost', 'Rough cost')}
          {amount('saved', 'Saved so far')}
          {each ? <p className="vz-hint">{money(each.left)} to go. That&rsquo;s about {money(each.each)} a month until {whenText(g.when)}.</p> : null}
        </div>

        <Ties g={g} goals={goals} onOpen={onOpen} />
        <Facts g={g} />

        <footer className="vz-pop-foot">
          <button type="button" className={`sk-btn${g.doneAt ? '' : ' is-prominent'}`} onClick={() => set({ doneAt: g.doneAt ? undefined : new Date().toISOString() })}>{g.doneAt ? 'Not done yet' : 'Mark it done'}</button>
          <button type="button" className="sk-btn" onClick={() => (g.project ? openProject(g.project) : set({ project: addSelfProject(g.title, openSteps(g).map((s) => s.text).join('\n'), g.picture || '', g.facts?.find((f) => f.url)?.url || '') }))}>{g.project ? 'Open its project' : 'Make it a project'}</button>
          <button type="button" className="vz-link" onClick={() => { if (window.confirm(`Delete "${g.title}"?`)) { onClose(); removeGoal(g); } }}>Delete</button>
        </footer>
      </div>
    </Dialog>
  );
}

/** Year, then month, then day: as exact as he knows it. No year means someday. */
function When({ g }: { g: VisionGoal }) {
  const [, month = '', day = ''] = (g.when || '').split('-');
  const now = planYear();
  const years = [...new Set([now, now + 1, now + 2, now + 3, now + 4, ...(g.year ? [g.year] : [])])].sort();
  const pick = (y: string, m: string, d: string) => {
    if (!y) patchGoal(g.id, { year: undefined, when: undefined, star: undefined });
    else if (!m) patchGoal(g.id, { year: Number(y), when: undefined });
    else patchGoal(g.id, (old) => moveDate(old, d ? `${y}-${m}-${two(Math.min(Number(d), new Date(Number(y), Number(m), 0).getDate()))}` : `${y}-${m}`));
  };
  const y = g.year ? String(g.year) : '';
  return (
    <span className="vz-when" role="group" aria-label="When">
      <select value={y} aria-label="Year" onChange={(e) => pick(e.target.value, month, day)}>
        <option value="">Someday</option>
        {years.map((n) => <option key={n} value={n}>{n}</option>)}
      </select>
      {y ? (
        <select value={month} aria-label="Month" onChange={(e) => pick(y, e.target.value, day)}>
          <option value="">Any month</option>
          {MONTHS.map((m, i) => <option key={m} value={two(i + 1)}>{m}</option>)}
        </select>
      ) : null}
      {month ? (
        <select value={day} aria-label="Day" onChange={(e) => pick(y, month, e.target.value)}>
          <option value="">Any day</option>
          {Array.from({ length: new Date(Number(y), Number(month), 0).getDate() }, (_, i) => <option key={i} value={two(i + 1)}>{i + 1}</option>)}
        </select>
      ) : null}
    </span>
  );
}

/** A step's date in short words, with the real date box waiting on top: a tap opens the device's own calendar. */
function StepDay({ step, onDay }: { step: Step; onDay: (by?: string) => void }) {
  return (
    <label className={`vz-due${step.by ? '' : ' is-empty'}`}>
      {step.by ? whenText(step.by) : <Icon name="calendar" size={16} />}
      <input
        type="date"
        value={step.by || ''}
        aria-label={`When: ${step.text}`}
        onClick={(e) => { try { e.currentTarget.showPicker(); } catch { /* no picker here: the box still takes typing */ } }}
        onChange={(e) => onDay(e.target.value || undefined)}
      />
    </label>
  );
}

function Steps({ g }: { g: VisionGoal }) {
  const [kind, setKind] = useState<PlanKind>(() => guessPlan(g));
  const steps = [...(g.steps || [])].sort((a, b) => (a.by || '9999').localeCompare(b.by || '9999'));
  const next = nextStep(g);
  const put = (change: (old: Step[]) => Step[]) => patchGoal(g.id, (old) => ({ steps: change(old.steps || []) }));
  const send = (s: Step) => patchStep(g.id, s.id, { task: addSelfItems([{ title: s.text, detail: g.title, due: s.by }])[0].id });
  const done = steps.filter((s) => s.done).length;
  return (
    <section>
      <h3>Steps {steps.length ? <span>{done} of {steps.length} done</span> : null}</h3>
      {steps.some((s) => s.lead != null) ? null : g.when ? (
        <div className="vz-plan">
          <select value={kind} aria-label="What kind of plan" onChange={(e) => setKind(e.target.value as PlanKind)}>
            {Object.entries(PLANS).map(([id, p]) => <option key={id} value={id}>{p.name}</option>)}
          </select>
          <button type="button" className="sk-btn is-small" onClick={() => put((old) => addPlan(old, kind, g.when!))}>Plan it back from {whenText(g.when)}</button>
        </div>
      ) : (
        <p className="vz-hint">Pick a month above and this can plan backward from it.</p>
      )}
      <ul className="vz-steps">
        {steps.map((s) => (
          <MenuRow
            key={s.id}
            as="li"
            title={s.text}
            className={s.done ? 'is-done' : ''}
            items={() => [
              { label: s.task ? 'In my tasks' : 'Send to my tasks', on: Boolean(s.task), hidden: Boolean(s.done), onSelect: () => !s.task && send(s) },
              { label: 'Clear the date', hidden: !s.by, onSelect: () => patchStep(g.id, s.id, { by: undefined, lead: undefined }) },
              { label: 'Remove', danger: true, onSelect: () => put((old) => old.filter((x) => x.id !== s.id)) },
            ]}
          >
            <Tick done={Boolean(s.done)} label={s.done ? `Not done: ${s.text}` : `Done: ${s.text}`} onPick={() => patchStep(g.id, s.id, { done: s.done ? undefined : new Date().toISOString() })} />
            <Words one label="Step" value={s.text} onSave={(text) => (text ? patchStep(g.id, s.id, { text }) : put((old) => old.filter((x) => x.id !== s.id)))} />
            <StepDay step={s} onDay={(by) => patchStep(g.id, s.id, { by, lead: undefined })} />
          </MenuRow>
        ))}
      </ul>
      <AddLine label="Add a step" onAdd={(text) => put((old) => [...old, { id: newId(), text }])} />
      {next && !next.task ? <button type="button" className="vz-link" onClick={() => send(next)}>Send &ldquo;{next.text}&rdquo; to my tasks</button> : null}
      {next?.task ? <p className="vz-hint">&ldquo;{next.text}&rdquo; is in your tasks. Finishing it there finishes it here.</p> : null}
    </section>
  );
}

function Ties({ g, goals, onOpen }: { g: VisionGoal; goals: VisionGoal[]; onOpen: (id: string) => void }) {
  const first = goals.filter((o) => (g.needs || []).includes(o.id));
  const opens = unlocks(g, goals);
  const rest = goals.filter((o) => !first.includes(o) && !wouldLoop(g, o, goals));
  const waiting = waitingOn(g, goals).length;
  const chip = (o: VisionGoal, off?: () => void) => (
    <span key={o.id} className="vz-tie">
      <button type="button" onClick={() => onOpen(o.id)}><Gem goal={o} />{o.title}</button>
      {off ? <button type="button" aria-label={`${o.title} doesn't have to come first`} title="Doesn't have to come first" onClick={off}><Icon name="close" size={12} /></button> : null}
    </span>
  );
  if (!first.length && !opens.length && !rest.length) return null;
  return (
    <section className="vz-pair">
      <div>
        <h3>Needs first {waiting ? <span>waiting on {waiting}</span> : null}</h3>
        <div className="vz-ties">
          {first.map((o) => chip(o, () => patchGoal(g.id, (old) => ({ needs: (old.needs || []).filter((id) => id !== o.id) }))))}
          {rest.length ? (
            <select value="" aria-label="Add what has to happen first" onChange={(e) => patchGoal(g.id, (old) => ({ needs: [...(old.needs || []), e.target.value] }))}>
              <option value="">Add one</option>
              {rest.map((o) => <option key={o.id} value={o.id}>{o.title}</option>)}
            </select>
          ) : null}
        </div>
      </div>
      <div>
        <h3>Opens the way for</h3>
        <div className="vz-ties">{opens.length ? opens.map((o) => chip(o)) : <p className="vz-hint">Nothing yet.</p>}</div>
      </div>
    </section>
  );
}

const LINK = /https?:\/\/\S+/;

function Facts({ g }: { g: VisionGoal }) {
  const facts = g.facts || [];
  const add = (raw: string) => {
    const url = raw.match(LINK)?.[0];
    const text = raw.replace(LINK, '').trim() || (url || '').replace(/^https?:\/\/(www\.)?/, '').split('/')[0];
    patchGoal(g.id, (old) => ({ facts: [...(old.facts || []), { text, ...(url ? { url } : {}) }] }));
  };
  return (
    <section>
      <h3>Good to know</h3>
      <ul className="vz-facts">
        {facts.map((f, i) => (
          <MenuRow key={`${i}-${f.text}`} as="li" title={f.text} items={[{ label: 'Remove', danger: true, onSelect: () => patchGoal(g.id, (old) => ({ facts: (old.facts || []).filter((_, n) => n !== i) })) }]}>
            {f.url ? <a href={f.url} target="_blank" rel="noopener noreferrer">{f.text} <Icon name="external" size={12} /></a> : f.text}
          </MenuRow>
        ))}
      </ul>
      <AddLine label="Add a note or paste a link" onAdd={add} />
    </section>
  );
}
