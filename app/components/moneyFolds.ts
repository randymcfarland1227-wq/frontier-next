'use client';

import { useEffect, type RefObject } from 'react';
import { readSaved, writeSaved } from '../../lib/storage';

/**
 * Money · one fold rule for every group (12-08, Randy: "certain sections can't collapse").
 * Groups built by hand (not the shared Section / Outstanding fold) get the same behaviour here:
 * click the group's head line to fold it, a chevron shows the state, and a folded group with
 * overdue items inside shows them as a red count on its head. Time groups (Forecaster weeks)
 * start folded except the current one. State lives on the element (data-shut), so React
 * re-renders never reset it and nothing is saved.
 */
/**
 * New look (MoneyNew.tsx, Randy Dec 26: "the lack of collapsibility"): folds are remembered on this device, per
 * tab and section name, in one list. Classic keeps its old behaviour (nothing saved).
 */
export const NEW_FOLDS_KEY = 'lifehub-money-new-folds';
/** A section's name without its figures, so "$1,232.68" changing doesn't forget the fold. */
export const foldLabel = (text: string) => text.replace(/[\d$,.%·+()]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 48).toLowerCase();
export const isFoldShut = (key: string) => readSaved<string[]>(NEW_FOLDS_KEY, []).includes(key);
export function saveFold(key: string, shut: boolean) {
  const list = readSaved<string[]>(NEW_FOLDS_KEY, []).filter(k => k !== key);
  writeSaved(NEW_FOLDS_KEY, shut ? [...list, key].slice(-300) : list);
}
function titleOf(g: Element): string {
  const t = g.querySelector(':scope > summary .skm-ftitle, :scope > .mg-head .mg-title, :scope > header :is(.sk-hl, h2, h3), :scope > .sk-ghead :is(.sk-hl, h2, h3)');
  return foldLabel((t || headOf(g))?.textContent || '');
}

const FOLDABLE = [
  '.mny-panel .sk-group:not(.mg):not(.skm-acct)',
  '.mny-panel .bal-sheet',
  '.mny-panel .bal-offer',
  '.mny-panel .mfc-week',
  '.mny-panel .rs-group',
  '.mny-panel .gr-block',
  '.mny-panel .tp-group',
  '.mny-panel .mb-grp',
  '.mny-panel .mtable-group',
].join(', ');

/** Groups that already fold themselves; they only get the red count. */
const SELF_FOLDING = '.mny-panel :is(details.skm-fold, .mg, .ob-src)';

const LATE_ROWS = ':is(.is-late, .is-overdue, .mm-row.is-late, .mny-due-row.is-late)';
const INTERACTIVE = 'button, a, input, select, textarea, label, [role="button"], [contenteditable="true"]';
const OPENERS = '.mny-item-link, .bal-name-btn, .mny-provider-open, button.ob-line-name';
const ROWS = '.ledger-row, .bal-line, .ob-line, .mny-compact-row, .subs-row';

function headOf(g: Element): HTMLElement | null {
  if (g.matches('details')) return g.querySelector(':scope > summary');
  if (g.matches('.mg')) return g.querySelector(':scope > .mg-head');
  if (g.matches('.ob-src')) return g.querySelector(':scope > .ob-srow');
  return g.firstElementChild as HTMLElement | null;
}

function lateCount(g: Element) {
  return g.querySelectorAll(`:scope ${LATE_ROWS}`).length;
}

function sweep(root: HTMLElement, scope: string | null) {
  root.querySelectorAll<HTMLElement>(FOLDABLE).forEach(g => {
    // Nested hand-built groups inside another foldable one stay as they are.
    if (g.children.length < 2) return;
    if (!g.hasAttribute('data-fold')) {
      g.setAttribute('data-fold', '');
      if (g.matches('.mfc-week') && !/this week/i.test(headOf(g)?.textContent || '')) g.setAttribute('data-shut', '');
      const name = scope ? titleOf(g) : '';
      if (name) {
        const key = `${scope}|${name}`;
        g.setAttribute('data-fold-key', key);
        if (isFoldShut(key)) g.setAttribute('data-shut', '');
      }
    }
    const h = headOf(g);
    if (h && !h.hasAttribute('data-fold-head')) {
      h.setAttribute('data-fold-head', '');
      h.setAttribute('aria-expanded', String(!g.hasAttribute('data-shut')));
    }
  });
  // New look: a <details> fold opens as it was left.
  if (scope) {
    root.querySelectorAll<HTMLDetailsElement>('.mny-panel details.skm-fold:not([data-fold-key])').forEach(d => {
      const name = titleOf(d);
      if (!name) return;
      const key = `${scope}|${name}`;
      d.setAttribute('data-fold-key', key);
      if (isFoldShut(key)) d.open = false;
      else if (readSaved<string[]>(NEW_FOLDS_KEY, []).includes(`${key}|open`)) d.open = true;
    });
  }
  root.querySelectorAll<HTMLElement>(`${FOLDABLE}, ${SELF_FOLDING}`).forEach(g => {
    const h = headOf(g);
    if (!h) return;
    const n = lateCount(g);
    const want = n ? String(n) : null;
    if (h.getAttribute('data-late') !== want) {
      if (want) h.setAttribute('data-late', want);
      else h.removeAttribute('data-late');
    }
  });
}

export function useMoneyFolds(ref: RefObject<HTMLElement | null>, ready: boolean, scope: string | null = null) {
  useEffect(() => {
    const root = ref.current;
    if (!root) return;
    let raf = 0;
    const run = () => {
      raf = 0;
      sweep(root, scope);
    };
    // New look: remember a <details> fold opened or shut by hand.
    const onToggle = (e: Event) => {
      const d = e.target;
      if (!(d instanceof HTMLDetailsElement)) return;
      const key = d.getAttribute('data-fold-key');
      if (!key) return;
      saveFold(key, !d.open);
      saveFold(`${key}|open`, d.open);
    };
    if (scope) root.addEventListener('toggle', onToggle, true);
    run();
    const mo = new MutationObserver(() => {
      if (!raf) raf = requestAnimationFrame(run);
    });
    mo.observe(root, { childList: true, subtree: true });

    const onClick = (e: MouseEvent) => {
      const t = e.target as HTMLElement;
      if (e.defaultPrevented) return;
      // 1 · a head line folds its group (its own buttons still do their own thing)
      const head = t.closest<HTMLElement>('[data-fold-head]');
      if (head && root.contains(head) && !t.closest(INTERACTIVE)) {
        const g = head.parentElement;
        if (g?.hasAttribute('data-fold')) {
          const shut = g.toggleAttribute('data-shut');
          head.setAttribute('aria-expanded', String(!shut));
          const key = g.getAttribute('data-fold-key');
          if (key) saveFold(key, shut);
          return;
        }
      }
      // 1b · a group line inside a sheet table (Active · Closed …) folds the rows under it
      const grow = t.closest<HTMLTableRowElement>('tr.mb-grp, tr.mtable-group');
      if (grow && root.contains(grow) && !t.closest(INTERACTIVE)) {
        const shut = grow.toggleAttribute('data-shut');
        grow.setAttribute('aria-expanded', String(!shut));
        for (let r = grow.nextElementSibling; r && !r.matches('.mb-grp, .mtable-group'); r = r.nextElementSibling) r.toggleAttribute('data-row-shut', shut);
        return;
      }
      // 2 · a row with its own details link opens on a click anywhere on it
      if (t.closest(INTERACTIVE) || window.getSelection()?.toString()) return;
      const row = t.closest<HTMLElement>(ROWS);
      if (!row || !root.contains(row) || row.hasAttribute('data-row-menu')) return;
      const opener = row.querySelector<HTMLElement>(OPENERS);
      // after this click has finished bubbling, or the drawer's "click outside closes" sees it and shuts again
      if (opener) window.setTimeout(() => opener.click(), 0);
    };
    root.addEventListener('click', onClick);
    return () => {
      mo.disconnect();
      if (raf) cancelAnimationFrame(raf);
      root.removeEventListener('click', onClick);
      root.removeEventListener('toggle', onToggle, true);
    };
  }, [ref, ready, scope]);
}
