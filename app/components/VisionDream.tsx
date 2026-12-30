'use client';

import { useMemo, useRef, useState, type CSSProperties } from 'react';
import { AREAS, AREA_ORDER, guess, makeGoal, saveGoal, SORT_NAME, type AreaId, type Sort, type VisionGoal } from '../../lib/vision';
import { askById, LENS, LENSES, makeSpark, nextAsk, removeSpark, saveSpark, type Ask, type LensId, type Spark } from '../../lib/visionDream';
import { SegTabs } from '../sticker/SegTabs';
import { Icon } from '../sticker/Icon';
import { Words } from './VisionParts';

/**
 * Why › Vision › Dream. A blank space to think in: one open question, a place to write, and a loose board of
 * everything written so far. None of his existing goals or parts of life show here, so nothing pulls him back to
 * reviewing them. A spark only becomes a goal when he says so, and only then does it get a part of life.
 */

/** Each angle borrows one of the window's colours, so the board isn't a wall of the same card. */
const HUE: Record<LensId, string> = {
  days: 'home', places: 'adventure', firsts: 'people', make: 'music', learn: 'mind', people: 'body',
  give: 'money', play: 'marvel', proud: 'gold', free: 'work', drop: 'spirit', wild: 'music',
};
const hue = (lens?: LensId) => ({ '--c': `var(--vz-${lens ? HUE[lens] : 'gold'})` }) as CSSProperties;

type Show = 'all' | 'pull' | 'goal';

export function VisionDream({ sparks, goals, onOpen, onWindow }: {
  sparks: Spark[];
  goals: VisionGoal[];
  /** Open a goal's pop-out. */
  onOpen: (id: string) => void;
  /** Go to the window, where the chosen goals live. */
  onWindow: () => void;
}) {
  const [lens, setLens] = useState<LensId | null>(null);
  const seen = useRef<string[]>([]);
  const first = useMemo(() => nextAsk([], null), []);
  const [ask, setAsk] = useState<Ask | null>(first);
  const [text, setText] = useState('');
  const [show, setShow] = useState<Show>('all');
  const [gone, setGone] = useState<Spark | null>(null);
  const box = useRef<HTMLTextAreaElement>(null);

  const another = (next: LensId | null = lens) => {
    if (ask) seen.current = [...seen.current, ask.id].slice(-40);
    setAsk(nextAsk(seen.current, next));
  };
  const pickLens = (next: LensId | null) => {
    setLens(next);
    another(next);
  };
  const keep = () => {
    if (!text.trim()) return;
    saveSpark(makeSpark(text, ask || undefined));
    setText('');
    another();
    box.current?.focus();
  };
  const drop = (sp: Spark) => {
    removeSpark(sp);
    setGone(sp);
  };

  const goalIds = new Set(goals.map((g) => g.id));
  const fits: Record<Show, (s: Spark) => boolean> = { all: () => true, pull: (s) => Boolean(s.pull), goal: (s) => Boolean(s.goal && goalIds.has(s.goal)) };
  const shown = sparks.filter(fits[show]);
  const tabs: Array<{ id: Show; label: string }> = [{ id: 'all', label: 'All' }, { id: 'pull', label: 'Pulling at me' }, { id: 'goal', label: 'Became goals' }];

  return (
    <div className="vz-dream">
      <section className="vz-ask" style={hue(ask?.lens)} aria-label="Dream">
        <p className="vz-ask-lens">{ask ? LENS[ask.lens].name : 'Your own'}</p>
        <h2 className="vz-ask-q" aria-live="polite">{ask ? ask.text : 'Write whatever is on your mind.'}</h2>
        <textarea
          ref={box}
          className="vz-ask-box"
          rows={3}
          value={text}
          placeholder="No wrong answers. A word, a picture, a whole paragraph."
          aria-label={ask ? ask.text : 'Write anything'}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              keep();
            }
          }}
        />
        <div className="vz-ask-do">
          <button type="button" className="sk-btn is-prominent" disabled={!text.trim()} onClick={keep}><Icon name="sparkles" size={14} /> Keep it</button>
          <button type="button" className="sk-btn" onClick={() => another()}><Icon name="refresh" size={14} /> Another question</button>
          {ask ? <button type="button" className="vz-link" onClick={() => setAsk(null)}>Just write</button> : null}
        </div>
        <div className="vz-lenses" role="group" aria-label="Ask me about">
          <button type="button" aria-pressed={lens === null} onClick={() => pickLens(null)}>Anything</button>
          {LENSES.map((l) => (
            <button key={l.id} type="button" aria-pressed={lens === l.id} style={hue(l.id)} onClick={() => pickLens(lens === l.id ? null : l.id)}>{l.name}</button>
          ))}
        </div>
      </section>

      <section className="vz-board" aria-label="Sparks">
        <header>
          <div>
            <h2>Sparks</h2>
            <p className="vz-hint">
              {sparks.length
                ? 'Nothing here is a goal yet. Star the ones that keep pulling at you, and make one a goal when it feels real.'
                : 'Whatever you keep lands here. Come back to it any time.'}
            </p>
          </div>
          {sparks.length ? <SegTabs items={tabs.map((t) => ({ ...t, count: sparks.filter(fits[t.id]).length }))} value={show} onPick={setShow} label="Which sparks to show" /> : null}
        </header>
        {gone ? (
          <p className="vz-undo" role="status">
            Removed.{' '}
            <button type="button" className="vz-link" onClick={() => { saveSpark({ ...gone, gone: false }); setGone(null); }}>Undo</button>
          </p>
        ) : null}
        {shown.length ? (
          <ul className="vz-sparks">
            {shown.map((sp) => <SparkCard key={sp.id} sp={sp} became={sp.goal && goalIds.has(sp.goal) ? sp.goal : undefined} onOpen={onOpen} onDrop={() => drop(sp)} />)}
          </ul>
        ) : sparks.length ? (
          <p className="vz-hint">{show === 'pull' ? 'Tap the star on a spark that keeps pulling at you.' : 'None of these has become a goal yet.'}</p>
        ) : null}
        {goals.length ? (
          <p className="vz-hint vz-to-window">
            Goals you&rsquo;ve chosen live in the <button type="button" className="vz-link" onClick={onWindow}>window</button>.
          </p>
        ) : null}
      </section>
    </div>
  );
}

function SparkCard({ sp, became, onOpen, onDrop }: { sp: Spark; became?: string; onOpen: (id: string) => void; onDrop: () => void }) {
  const [making, setMaking] = useState(false);
  const asked = askById(sp.ask);
  return (
    <li className={`vz-spk${sp.pull ? ' is-pull' : ''}${became ? ' is-goal' : ''}`} style={hue(sp.lens)}>
      {asked ? <p className="vz-spk-q">{asked.text}</p> : null}
      <Words value={sp.text} label="Spark" className="vz-spk-text" onSave={(t) => (t ? saveSpark({ ...sp, text: t }) : onDrop())} />
      {making ? (
        <MakeGoal sp={sp} onDone={(id) => { setMaking(false); onOpen(id); }} onCancel={() => setMaking(false)} />
      ) : (
        <div className="vz-spk-do">
          <button type="button" className="vz-icon" aria-pressed={Boolean(sp.pull)} aria-label="Keeps pulling at me" title="Keeps pulling at me" onClick={() => saveSpark({ ...sp, pull: !sp.pull })}>
            <Icon name="star" size={15} />
          </button>
          {became ? (
            <button type="button" className="vz-link" onClick={() => onOpen(became)}>Open the goal</button>
          ) : (
            <button type="button" className="vz-link" onClick={() => setMaking(true)}>Make it a goal</button>
          )}
          <button type="button" className="vz-icon is-quiet" aria-label="Remove spark" title="Remove" onClick={onDrop}><Icon name="close" size={14} /></button>
        </div>
      )}
    </li>
  );
}

/** The one moment a spark gets a part of life: a guess he can change, then straight into the goal's own pop-out. */
function MakeGoal({ sp, onDone, onCancel }: { sp: Spark; onDone: (id: string) => void; onCancel: () => void }) {
  const first = sp.text.split(/(?<=[.!?])\s|\n/)[0].trim();
  const short = first.length > 90 ? `${first.slice(0, 87).trimEnd()}…` : first;
  const [title, setTitle] = useState(short);
  const [pick, setPick] = useState<{ area: AreaId; sort: Sort }>(() => guess(sp.text));
  const make = () => {
    const g = makeGoal({ title: title.trim() || short, ...pick, from: 'dream', ...(sp.text.trim() !== (title.trim() || short) ? { picture: sp.text } : {}) });
    saveGoal(g);
    saveSpark({ ...sp, goal: g.id, pull: true });
    onDone(g.id);
  };
  return (
    <form className="vz-make" onSubmit={(e) => { e.preventDefault(); make(); }}>
      <label>
        <span>Call it</span>
        <input value={title} onChange={(e) => setTitle(e.target.value)} />
      </label>
      <div className="vz-make-row">
        <label>
          <span>Part of life</span>
          <select value={pick.area} onChange={(e) => setPick({ ...pick, area: e.target.value as AreaId })}>
            {AREA_ORDER.map((id) => <option key={id} value={id}>{AREAS[id].name}</option>)}
          </select>
        </label>
        <label>
          <span>Kind</span>
          <select value={pick.sort} onChange={(e) => setPick({ ...pick, sort: e.target.value as Sort })}>
            {(['big', 'bucket'] as Sort[]).map((s) => <option key={s} value={s}>{SORT_NAME[s]}</option>)}
          </select>
        </label>
      </div>
      <div className="vz-spk-do">
        <button type="submit" className="sk-btn is-prominent is-small">Make it a goal</button>
        <button type="button" className="vz-link" onClick={onCancel}>Not yet</button>
      </div>
    </form>
  );
}
