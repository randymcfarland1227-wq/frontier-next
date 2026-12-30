'use client';

import { useState } from 'react';
import { AREAS, AREA_ORDER, bringIn, guess, makeGoal, readPaste, saveGoals, SORT_NAME, splitPour, type AreaId, type Pasted, type Sort, type VisionGoal } from '../../lib/vision';
import { Dialog } from '../sticker/Dialog';
import { Icon } from '../sticker/Icon';
import { lit } from './VisionParts';

type Row = { key: string; title: string; area: AreaId; sort: Sort; now: boolean };

/** Say or type everything at once, then fix how it was sorted. Nothing is saved until Add. */
export function VisionPour({ goals, year, onClose }: { goals: VisionGoal[]; year: number; onClose: () => void }) {
  const [text, setText] = useState('');
  const [rows, setRows] = useState<Row[] | null>(null);
  const have = new Set(goals.map((g) => g.title.toLowerCase()));
  const sort = () => setRows(splitPour(text).filter((t) => !have.has(t.toLowerCase())).map((title, i) => ({ key: `${i}`, title, now: false, ...guess(title) })));
  const set = (key: string, change: Partial<Row>) => setRows((old) => old && old.map((r) => (r.key === key ? { ...r, ...change } : r)));
  const good = rows?.filter((r) => r.title.trim()) || [];
  const add = () => {
    saveGoals(good.map((r, i) => makeGoal({ title: r.title.trim(), area: r.area, sort: r.sort, order: goals.length + i, ...(r.now ? { year } : {}) })));
    onClose();
  };
  return (
    <Dialog label="Pour it out" onClose={onClose} className="vz-pop vz-pour">
      <header className="vz-pop-head">
        <h2>Pour it out</h2>
        <button type="button" className="sk-btn is-icon" aria-label="Close" onClick={onClose}><Icon name="close" size={16} /></button>
      </header>
      {rows ? (
        <>
          <p className="vz-hint">{good.length ? `Fix anything that landed in the wrong place. Tick what's for ${year}; the rest waits in someday.` : 'Nothing new in there. Everything you wrote is already in your window.'}</p>
          <ul className="vz-pour-rows">
            {rows.map((r) => (
              <li key={r.key} style={lit(r.area)}>
                <input value={r.title} aria-label="Goal" onChange={(e) => set(r.key, { title: e.target.value })} />
                <select value={r.area} aria-label={`Part of life for ${r.title}`} onChange={(e) => set(r.key, { area: e.target.value as AreaId })}>
                  {AREA_ORDER.map((a) => <option key={a} value={a}>{AREAS[a].name}</option>)}
                </select>
                <select value={r.sort} aria-label={`Kind for ${r.title}`} onChange={(e) => set(r.key, { sort: e.target.value as Sort })}>
                  {(['big', 'bucket'] as const).map((s) => <option key={s} value={s}>{SORT_NAME[s]}</option>)}
                </select>
                <label><input type="checkbox" checked={r.now} onChange={(e) => set(r.key, { now: e.target.checked })} />{year}</label>
                <button type="button" aria-label={`Leave out ${r.title}`} title="Leave it out" onClick={() => setRows(rows.filter((x) => x.key !== r.key))}><Icon name="close" size={14} /></button>
              </li>
            ))}
          </ul>
          <footer className="vz-pop-foot">
            {good.length ? <button type="button" className="sk-btn is-prominent" onClick={add}>Add {good.length} to my window</button> : null}
            <button type="button" className="sk-btn" onClick={() => setRows(null)}>Back</button>
          </footer>
        </>
      ) : (
        <>
          <p className="vz-hint">Goals, trips, things you keep saying you&rsquo;ll do. Type them or dictate them, one per line or all in one breath.</p>
          <textarea data-autofocus rows={9} value={text} aria-label="Everything you want" placeholder={'Learn to surf\nRun a 5K\nSee the northern lights'} onChange={(e) => setText(e.target.value)} />
          <footer className="vz-pop-foot">
            <button type="button" className="sk-btn is-prominent" disabled={!text.trim()} onClick={sort}>Sort it</button>
          </footer>
        </>
      )}
    </Dialog>
  );
}

/** Brings back what "Copy everything out" copied (from another device or a preview). Only adds and updates. */
export function VisionPaste({ onClose }: { onClose: () => void }) {
  const [text, setText] = useState('');
  const [said, say] = useState('');
  const [ask, setAsk] = useState<ReturnType<typeof readPaste> | null>(null);
  const take = (recs: Pasted) => {
    bringIn(recs);
    onClose();
  };
  const go = () => {
    const got = readPaste(text);
    if (!got.total) say("That doesn't look like a copied vision. Nothing changed.");
    else if (got.clash.length) setAsk(got);
    else if (got.fresh.length) take(got.fresh);
    else say('All of it is already here.');
  };
  return (
    <Dialog label="Paste it back in" onClose={onClose} className="vz-pop vz-pour">
      <header className="vz-pop-head">
        <h2>Paste it back in</h2>
        <button type="button" className="sk-btn is-icon" aria-label="Close" onClick={onClose}><Icon name="close" size={16} /></button>
      </header>
      <p className="vz-hint">Paste what &ldquo;Copy everything out&rdquo; gave you. It never removes anything.</p>
      <textarea data-autofocus rows={7} value={text} aria-label="Copied vision" onChange={(e) => { setText(e.target.value); setAsk(null); say(''); }} />
      {ask ? <p role="status">You&rsquo;ve changed or deleted {ask.clash.length} of these since that copy. Which should stay?</p> : null}
      <footer className="vz-pop-foot">
        {ask ? (
          <>
            <button type="button" className="sk-btn is-prominent" onClick={() => take(ask.fresh)}>Keep mine{ask.fresh.length ? ', add the rest' : ''}</button>
            <button type="button" className="sk-btn" onClick={() => take([...ask.fresh, ...ask.clash])}>Use the pasted ones</button>
          </>
        ) : (
          <button type="button" className="sk-btn is-prominent" disabled={!text.trim()} onClick={go}>Bring it in</button>
        )}
        {said ? <p className="vz-hint" role="status">{said}</p> : null}
      </footer>
    </Dialog>
  );
}
