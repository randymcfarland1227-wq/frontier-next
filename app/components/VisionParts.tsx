'use client';

import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { AREAS, levelOf, NEAR, type AreaId, type VisionGoal } from '../../lib/vision';
import { Icon } from '../sticker/Icon';

/** The colour of a piece of glass and how lit it is (0 to 1). Everything drawn as glass in Vision reads these. */
export const lit = (area: AreaId, level = 1): CSSProperties =>
  ({ '--c': `var(--vz-${area})`, '--lv': level.toFixed(2) }) as CSSProperties;

/** A goal as one small piece of its window: a diamond for a big goal, a round one for the bucket list. */
export function Gem({ goal }: { goal: VisionGoal }) {
  return <i className={`vz-gem is-${goal.sort}`} style={lit(goal.area, levelOf(goal))} aria-hidden="true" />;
}

export function Tick({ done, label, onPick }: { done: boolean; label: string; onPick: () => void }) {
  return (
    <button type="button" role="checkbox" aria-checked={done} aria-label={label} title={label} className="vz-tick" onClick={onPick}>
      {done ? <Icon name="check" size={12} /> : null}
    </button>
  );
}

/**
 * His own words, typed straight onto the page. Grows with the text and saves by itself: a moment after he stops,
 * when he leaves the field, and when the pop-out closes. `one` keeps it to a single thought (Enter saves).
 */
export function Words({
  value = '', onSave, label, placeholder, className = '', one = false, auto = false,
}: {
  value?: string;
  onSave: (text: string) => void;
  label: string;
  placeholder?: string;
  className?: string;
  one?: boolean;
  auto?: boolean;
}) {
  const [text, setText] = useState(value);
  const live = useRef({ text: value, saved: value, save: onSave });
  const box = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    live.current.save = onSave;
  });
  useEffect(() => {
    // Changed on another device: take it, unless he's in the middle of typing here.
    const s = live.current;
    if (s.text !== s.saved || value.trim() === s.saved.trim()) return;
    s.text = value;
    s.saved = value;
    setText(value);
  }, [value]);
  const [commit] = useState(() => () => {
    const s = live.current;
    if (s.text.trim() === s.saved.trim()) return;
    s.saved = s.text;
    s.save(s.text.trim());
  });
  useEffect(() => {
    const later = window.setTimeout(commit, 900);
    return () => window.clearTimeout(later);
  }, [text, commit]);
  useEffect(() => commit, [commit]);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el || CSS.supports('field-sizing', 'content')) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  }, [text]);
  return (
    <textarea
      ref={box}
      rows={1}
      value={text}
      aria-label={label}
      placeholder={placeholder}
      className={`vz-words ${className}`.trim()}
      data-autofocus={auto || undefined}
      onChange={(e) => {
        const next = one ? e.target.value.replace(/\n/g, ' ') : e.target.value;
        live.current.text = next;
        setText(next);
      }}
      onBlur={commit}
      onKeyDown={(e) => {
        if (one && e.key === 'Enter') e.currentTarget.blur();
      }}
    />
  );
}

/** How close a part of life is to the picture today. Tapping the lit one again clears it. */
export function Near({ area, value, onPick }: { area: AreaId; value?: number; onPick: (n: number | undefined) => void }) {
  return (
    <div className="vz-near" role="group" aria-label={`How close ${AREAS[area].name} is today`} style={lit(area)}>
      {NEAR.map((name, i) => (
        <button key={name} type="button" aria-pressed={value === i} aria-label={name} title={name} className={value !== undefined && i <= value ? 'is-lit' : ''} onClick={() => onPick(value === i ? undefined : i)}>
          <i />
        </button>
      ))}
      <span>{value === undefined ? 'Tap to rate' : NEAR[value]}</span>
    </div>
  );
}

/** One line to add something: Enter keeps the field open for the next one. */
export function AddLine({ label, onAdd }: { label: string; onAdd: (text: string) => void }) {
  const [text, setText] = useState('');
  const add = () => {
    if (!text.trim()) return;
    onAdd(text.trim());
    setText('');
  };
  return (
    <form
      className="vz-add"
      onSubmit={(e) => {
        e.preventDefault();
        add();
      }}
    >
      <Icon name="plus" size={14} />
      <input value={text} onChange={(e) => setText(e.target.value)} placeholder={label} aria-label={label} />
      {text.trim() ? <button type="submit" className="sk-btn is-small">Add</button> : null}
    </form>
  );
}
