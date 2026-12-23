'use client';

import { createContext, useContext, useEffect, useRef, type HTMLAttributes, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useFold } from '../components/Collapsible';
import { Icon, type IconName } from './Icon';

/** Readouts and links fire this to open a Home section (if folded) and scroll to it. */
export const REVEAL_EVENT = 'sk:reveal';
export const reveal = (id: string) => {
  window.dispatchEvent(new CustomEvent(REVEAL_EVENT, { detail: id }));
  requestAnimationFrame(() => document.getElementById(`sk-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
};

/** Fixed meaning colours. One colour = one meaning, everywhere. */
export type Tone = 'needs' | 'done' | 'open' | 'habit' | 'sched' | 'ground' | 'marvel' | 'alert' | 'ops' | 'role' | 'vent' | 'paper' | 'focus' | MoneyTone;
/** Money's own areas, one tone each (cash, cards, savings, bills due, credit, outstanding, plan, shopping, subscriptions). */
export type MoneyTone = 'cash' | 'card' | 'save' | 'due' | 'credit' | 'owed' | 'plan' | 'shop' | 'sub';

/**
 * A Home section: a Title-sized disclosure head with a one-line summary of what's inside, then its
 * groups. Fold state is the same saved `section:<id>` the classic sections used.
 */
export function Section({ id, title, summary, actions, children }: { id: string; title: string; summary?: ReactNode; actions?: ReactNode; children: ReactNode }) {
  const [collapsed, toggle] = useFold(id);
  const toggleRef = useRef(toggle);
  const collapsedRef = useRef(collapsed);
  useEffect(() => {
    toggleRef.current = toggle;
    collapsedRef.current = collapsed;
  });
  useEffect(() => {
    const onReveal = (e: Event) => {
      if ((e as CustomEvent).detail !== id) return;
      if (collapsedRef.current) toggleRef.current();
    };
    window.addEventListener(REVEAL_EVENT, onReveal);
    return () => window.removeEventListener(REVEAL_EVENT, onReveal);
  }, [id]);
  return (
    <section id={`sk-${id}`} className={`sk-section${collapsed ? '' : ' is-open'}`} aria-label={title}>
      <button type="button" className="sk-shead" aria-expanded={!collapsed} onClick={toggle}>
        <Icon name="chevron" className="sk-chev" />
        <h2 className="sk-title">{title}</h2>
        {summary ? <span className="sk-sec">{summary}</span> : null}
      </button>
      {actions && !collapsed ? <div className="sk-sactions">{actions}</div> : null}
      {collapsed ? null : <div className="sk-sbody">{children}</div>}
    </section>
  );
}

/** A content box: flat, outlined, tinted by meaning. No shadow — it isn't pressable. */
export function Group({
  tone,
  icon,
  title,
  meta,
  actions,
  className,
  shut,
  onToggle,
  children,
}: {
  tone: Tone;
  icon?: IconName;
  title?: ReactNode;
  meta?: ReactNode;
  actions?: ReactNode;
  className?: string;
  /** Foldable group: `onToggle` makes the title a fold button; `shut` hides the body (header only). */
  shut?: boolean;
  onToggle?: () => void;
  children: ReactNode;
}) {
  const zoom = useContext(PaneZoomContext);
  // Today panes: the tab line is the header, so a pane's top box drops its own title row and its buttons move up there.
  const paneHead = useContext(PaneHeadContext);
  const lifted = paneHead !== undefined && Boolean(title);
  const folded = Boolean(onToggle && shut) && !lifted;
  const body = zoom ? <PaneZoomContext.Provider value={null}>{children}</PaneZoomContext.Provider> : children;
  return (
    <div className={`sk-group tone-${tone}${onToggle ? ' is-foldable' : ''}${folded ? ' is-shut' : ''}${className ? ` ${className}` : ''}`}>
      {lifted && paneHead && actions ? createPortal(<span className="sk-ghead-actions">{actions}</span>, paneHead) : null}
      {title && !lifted ? (
        <div className="sk-ghead">
          {onToggle ? (
            <button type="button" className="sk-gfold" aria-expanded={!folded} onClick={onToggle} title={folded ? 'Open' : 'Fold up'}>
              <Icon name={folded ? 'chevron' : 'chevronDown'} size={14} />
              {icon ? <Icon name={icon} /> : null}
              <h3 className="sk-hl">{title}</h3>
            </button>
          ) : (
            <>
              {icon ? <Icon name={icon} /> : null}
              <h3 className="sk-hl">{title}</h3>
            </>
          )}
          {zoom ? <PaneZoomButtons {...zoom} /> : null}
          {meta ? <span className="sk-sec sk-ghead-meta">{meta}</span> : null}
          {actions ? <span className="sk-ghead-actions">{actions}</span> : null}
        </div>
      ) : null}
      {folded ? null : <div className="sk-gbody">{lifted ? <PaneHeadContext.Provider value={undefined}>{body}</PaneHeadContext.Provider> : body}</div>}
    </div>
  );
}

/** Today split view: the pane's zoom, shown beside the first Group title in that pane (like Money's − 60% +). */
export type PaneZoom = { zoom: number; set: (v: number) => void; min: number; max: number; step: number };
export const PaneZoomContext = createContext<PaneZoom | null>(null);
/** Today panes: the slot on the tab line where a pane's top box puts its buttons (undefined = not in a Today pane). */
export const PaneHeadContext = createContext<HTMLElement | null | undefined>(undefined);
/** Today tab line: the spot right beside the − % + size control (Sites puts its site selector there). */
export const PaneToolSlotContext = createContext<HTMLElement | null | undefined>(undefined);

export function PaneZoomButtons({ zoom, set, min, max, step, shown }: PaneZoom & { shown?: number }) {
  // Fitted smaller than picked (FitZoom): show what's on screen; − steps down from there.
  const fitted = shown !== undefined && shown < zoom;
  return (
    <span className={`sk-panezoom${fitted ? " is-fitted" : ""}`} role="group" aria-label="Pane size">
      <button type="button" onClick={() => set((fitted ? shown! : zoom) - step)} disabled={(fitted ? shown! : zoom) <= min} aria-label="Smaller" title="Smaller">−</button>
      <button type="button" className="sk-panezoom-pct" onClick={() => set(100)} title={fitted ? `Fitted to the pane (you picked ${zoom}%). Tap for 100%.` : "Back to 100%"}>{fitted ? shown : zoom}%</button>
      <button type="button" onClick={() => set(zoom + step)} disabled={zoom >= max} aria-label="Bigger" title="Bigger">+</button>
    </span>
  );
}

/**
 * A Group whose head folds it, remembered under the saved `section:<id>` key (the same key the
 * classic Collapsible rows used, so a row folded before stays folded).
 */
export function FoldGroup({
  id,
  tone,
  icon,
  title,
  meta,
  className,
  children,
}: {
  id: string;
  tone: Tone;
  icon?: IconName;
  title: ReactNode;
  meta?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  const [collapsed, toggle] = useFold(id);
  return (
    <div className={`sk-group tone-${tone} sk-fold${collapsed ? '' : ' is-open'}${className ? ` ${className}` : ''}`}>
      <button type="button" className="sk-ghead" aria-expanded={!collapsed} onClick={toggle}>
        {icon ? <Icon name={icon} /> : null}
        <h3 className="sk-hl">{title}</h3>
        {meta ? <span className="sk-sec sk-ghead-meta">{meta}</span> : null}
        <Icon name="chevronDown" className="sk-fchev" />
      </button>
      {collapsed ? null : <div className="sk-gbody">{children}</div>}
    </div>
  );
}

/** Headline + secondary count above a list. */
export function ListHead({
  title,
  meta,
  children,
  shut,
  onToggle,
}: {
  title: ReactNode;
  meta?: ReactNode;
  children?: ReactNode;
  /** With onToggle, the title is a button that folds the list below it. */
  shut?: boolean;
  onToggle?: () => void;
}) {
  return (
    <div className="sk-listh">
      {onToggle ? (
        <button type="button" className={`sk-foldbtn${shut ? ' is-shut' : ''}`} aria-expanded={!shut} onClick={onToggle}>
          <Icon name="chevronDown" size={14} />
          <span className="sk-hl">{title}</span>
        </button>
      ) : (
        <span className="sk-hl">{title}</span>
      )}
      {meta !== undefined ? <span className="sk-sec">{meta}</span> : null}
      {children}
    </div>
  );
}

/**
 * The one row anatomy: [lead check/dot] [title / subtitle] [trailing value] [chevron if it opens].
 * With `onOpen` the whole row is one button. `children` (actions, a form) span a full-width line
 * under it; with both, only the title opens. `bind` spreads gesture handlers (right-click menus).
 */
export function Row({
  lead,
  title,
  sub,
  value,
  valueTone,
  onOpen,
  hint,
  highlight,
  className,
  bind,
  children,
}: {
  lead?: ReactNode;
  title: ReactNode;
  sub?: ReactNode;
  value?: ReactNode;
  valueTone?: 'amt' | 'late';
  onOpen?: () => void;
  hint?: string;
  highlight?: boolean;
  className?: string;
  bind?: HTMLAttributes<HTMLElement>;
  children?: ReactNode;
}) {
  const split = Boolean(onOpen && (children || lead));
  const main = (
    <>
      <span className="sk-rt">{title}</span>
      {sub ? <span className="sk-rs">{sub}</span> : null}
    </>
  );
  const body = (
    <>
      <span className="sk-rlead">{lead}</span>
      {split ? (
        <button type="button" className="sk-rmain" onClick={onOpen} title={hint}>
          {main}
        </button>
      ) : (
        <span className="sk-rmain">{main}</span>
      )}
      <span className={`sk-rv${valueTone ? ` is-${valueTone}` : ''}`}>{value}</span>
      {onOpen ? (
        split ? (
          <button type="button" className="sk-rchev sk-rchev-btn" onClick={onOpen} aria-label="Open details" tabIndex={-1}>
            <Icon name="chevron" size={14} />
          </button>
        ) : (
          <Icon name="chevron" className="sk-rchev" size={14} />
        )
      ) : (
        <span />
      )}
      {children}
    </>
  );
  const cls = `sk-row${highlight ? ' is-needs' : ''}${className ? ` ${className}` : ''}`;
  return onOpen && !split ? (
    <button type="button" className={cls} onClick={onOpen} title={hint} {...bind}>
      {body}
    </button>
  ) : (
    <div className={cls} title={split ? undefined : hint} {...bind}>
      {body}
    </div>
  );
}

export function Tag({ tone, children, hint }: { tone?: Tone; children: ReactNode; hint?: string }) {
  return (
    <span className={`sk-tag${tone ? ` tone-${tone}` : ''}`} title={hint}>
      {children}
    </span>
  );
}

export function Dot({ tone, hint }: { tone: Tone | 'red' | 'yellow' | 'green'; hint?: string }) {
  return <span className={`sk-dot tone-${tone}`} title={hint} aria-label={hint} role={hint ? 'img' : undefined} />;
}

/** Reminders-style circle check. */
export function Circle({ onDone, label, className }: { onDone: () => void; label: string; className?: string }) {
  return (
    <button
      type="button"
      className={className ? `sk-circle ${className}` : 'sk-circle'}
      onClick={(e) => {
        e.stopPropagation();
        onDone();
      }}
      aria-label={label}
      title="Mark done"
    >
      <Icon name="check" size={12} />
    </button>
  );
}
