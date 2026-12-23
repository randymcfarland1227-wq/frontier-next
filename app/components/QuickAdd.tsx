'use client';

/**
 * Home's + quick add (Randy, Dec 23): a standalone + left of the Single / Split / Dashboard / Center switch. It opens
 * one glass pop-out with both entry tools, each in chunks that open on click:
 *  - Self: the Self page's own add box (SelfAddForm: task, project, log done, ongoing goal, thought, idea…)
 *  - Money: the Money quick add (MoneyQuickAdd: bill, split, subscription, I'm out of…, money in…)
 * Picking a Self type opens the Self form right here; picking a Money type opens the Money quick add on that type.
 * Nothing new is saved here: both tools save exactly as they do on their own pages.
 */
import { useEffect, useState } from 'react';
import { Dialog } from '../sticker/Dialog';
import { Icon, type IconName } from '../sticker/Icon';
import { CAPTURE_KINDS } from '../../lib/captures';
import { openMoneyQuickAdd } from '../../lib/moneyQuickAdd';
import { CHUNKS as MONEY_CHUNKS } from './MoneyQuickAdd';
import { SelfAddForm, SELF_ADD_KINDS, type SelfAddKind, type SelfAddProps } from './SelfAddForm';
import './money-quick-add.css';
import './quick-add.css';

const QUICK_ADD_HUB_EVENT = 'lifehub:quick-add-hub';
export const openQuickAdd = () => window.dispatchEvent(new Event(QUICK_ADD_HUB_EVENT));

type Tile = { id: string; label: string; sub: string; icon: IconName; pick: () => void };
type Chunk = { id: string; title: string; hue: number; tiles: Tile[] };

const SELF_SUB: Partial<Record<SelfAddKind, [string, IconName]>> = {
  task: ['On Self or a site', 'todo'],
  project: ['Lists, links and notes', 'folder'],
  log: ['Already finished', 'checks'],
  ongoing: ['A direction to keep', 'compass'],
  inspiration: ['Something that sparked you', 'sparkles'],
  thought: ['Off your mind', 'pencil'],
  idea: ['Maybe later', 'sparkles'],
  reminder: ['Don’t forget', 'bell'],
  research: ['To dig into', 'search'],
  lookinto: ['Check it out', 'eye'],
  learn: ['To study', 'sprout'],
};

/** The + itself: round, glassy, on its own (not inside the view switch). */
export function QuickAddPlus() {
  return (
    <button type="button" className="qa-plus" onClick={openQuickAdd} aria-label="Quick add: Self or Money" title="Quick add: a task, project, thought, bill, I'm out of…">
      <Icon name="plus" size={16} />
    </button>
  );
}

/** Mounted once on the page (life-hub.tsx) with the Self add box's saves; opens on `openQuickAdd()`. */
export function QuickAddHost(props: SelfAddProps) {
  // Bumps on each open, so every open starts fresh at the types.
  const [open, setOpen] = useState(0);
  useEffect(() => {
    const on = () => setOpen(x => x + 1);
    window.addEventListener(QUICK_ADD_HUB_EVENT, on);
    return () => window.removeEventListener(QUICK_ADD_HUB_EVENT, on);
  }, []);
  if (!open || typeof document === 'undefined') return null;
  return <QuickAddPop key={open} {...props} onClose={() => setOpen(0)} />;
}

function QuickAddPop({ onClose, ...self }: SelfAddProps & { onClose: () => void }) {
  const [selfKind, setSelfKind] = useState<SelfAddKind | null>(null);
  // One chunk open per side (Do and Owe & pay to start); a closed chunk shows its name and count.
  const [openChunk, setOpenChunk] = useState<Record<string, string>>({ self: 'do', money: MONEY_CHUNKS[0]?.id || '' });
  const selfTile = (id: SelfAddKind): Tile => {
    const k = SELF_ADD_KINDS.find(x => x.id === id);
    const [sub, icon] = SELF_SUB[id] || ['', 'plus'];
    return { id, label: k?.label || id, sub, icon, pick: () => setSelfKind(id) };
  };
  const sides: Array<{ id: 'self' | 'money'; title: string; icon: IconName; note: string; hue: number; chunks: Chunk[] }> = [
    {
      id: 'self', title: 'Self', icon: 'sparkles', note: 'Goes where the Self page’s add box puts it', hue: 265,
      chunks: [
        { id: 'do', title: 'Do', hue: 265, tiles: (['task', 'project', 'log', 'ongoing'] as SelfAddKind[]).map(selfTile) },
        { id: 'catch', title: 'Catch a thought', hue: 200, tiles: CAPTURE_KINDS.map(k => selfTile(k.id)) },
      ],
    },
    {
      id: 'money', title: 'Money', icon: 'wallet', note: 'Goes where Money keeps it', hue: 150,
      chunks: MONEY_CHUNKS.map(c => ({
        id: c.id, title: c.title, hue: c.hue,
        tiles: c.tiles.map(t => ({ id: t.kind, label: t.label, sub: t.sub, icon: t.icon, pick: () => { onClose(); openMoneyQuickAdd({ kind: t.kind }); } })),
      })),
    },
  ];
  const label = selfKind ? SELF_ADD_KINDS.find(k => k.id === selfKind)?.label : null;
  return (
    <Dialog label="Quick add" onClose={onClose} className="mqa-pop qa-pop" backClassName="mqa-back">
      <header className="mqa-head">
        {selfKind ? (
          <button type="button" className="mqa-back-btn" onClick={() => setSelfKind(null)}><Icon name="chevron" size={14} className="mqa-flip" /> All types</button>
        ) : (
          <span className="mqa-title"><Icon name="plus" size={15} /> Quick add</span>
        )}
        <span className="mqa-sum">{selfKind ? `Self · ${label}` : 'Pick what it is. Self things land in Self, money things land in Money.'}</span>
        <button type="button" className="mqa-x" onClick={onClose} aria-label="Close quick add"><Icon name="close" size={14} /></button>
      </header>
      {selfKind ? (
        <div className="qa-self" style={{ ['--h' as string]: 265 }}>
          <SelfAddForm full {...self} startKind={selfKind} />
        </div>
      ) : (
        <div className="qa-sides">
          {sides.map((side, si) => (
            <section key={side.id} className={`qa-side is-${side.id}`} style={{ ['--h' as string]: side.hue, ['--i' as string]: si }} aria-label={side.title}>
              <header className="qa-side-head">
                <span className="qa-side-badge"><Icon name={side.icon} size={15} /></span>
                <span><b>{side.title}</b><small>{side.note}</small></span>
              </header>
              {side.chunks.map((c, ci) => {
                const on = openChunk[side.id] === c.id;
                return (
                  <div key={c.id} className={`qa-chunk mqa-chunk${on ? ' is-open' : ''}`} style={{ ['--h' as string]: c.hue, ['--i' as string]: ci }}>
                    <button type="button" className="qa-chunk-face" aria-expanded={on} onClick={() => setOpenChunk(o => ({ ...o, [side.id]: on ? '' : c.id }))}>
                      <b>{c.title}</b>
                      <span>{c.tiles.length}</span>
                      <Icon name="chevronDown" size={12} className="qa-chev" />
                    </button>
                    {on ? (
                      <div className="mqa-tiles">
                        {c.tiles.map((t, i) => (
                          <button key={t.id} type="button" className="mqa-tile" style={{ ['--i' as string]: i }} onClick={t.pick}>
                            <Icon name={t.icon} size={16} />
                            <b>{t.label}</b>
                            <small>{t.sub}</small>
                          </button>
                        ))}
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </section>
          ))}
        </div>
      )}
    </Dialog>
  );
}
