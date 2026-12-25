/**
 * Smooth in and out (Randy, Dec 25: "every click, pop-out, exit, add and delete should feel buttery").
 *
 * React shows and hides things by adding and removing them, so most of the hub snapped: a pop-out appeared at
 * once, a fold opened in one jump, a finished row vanished and the list jumped up. This watches the app for
 * things that appear or disappear right after Randy clicks, taps or presses Enter / Escape, and eases them:
 *
 * - Something new (a pop-out, an opened fold, an added row) fades and settles in. A small block also grows to
 *   its height, so what's under it slides down instead of jumping.
 * - Something removed (a closed pop-out, a deleted or finished row, a folded body) is shown once more as an
 *   inert copy that fades and, for rows, shrinks to nothing, so what's under it slides up. The copy has no ids,
 *   no names and can't be clicked or focused; it is gone in a quarter of a second.
 *
 * Left alone: background refreshes (no click just before), typing, swaps in place (a tab switch: the new body
 * only fades), big batches (a whole page or list re-drawn), things with an animation of their own, the sky,
 * text editors, and everything when "reduce motion" is on.
 */

const EASE = 'cubic-bezier(.22, 1, .36, 1)';
const INTENT_MS = 900; // a change this soon after a click / Enter / Escape counts as the click's result
const MAX_BATCH = 24; // more top-level changes than this at once = a re-draw, not one action
const MAX_GROW = 420; // blocks taller than this only fade (growing them would push the page a long way)
const MAX_GHOST_NODES = 1500; // don't copy huge blocks on the way out

const SKIP = [
  '[data-no-motion]',
  '[contenteditable]',
  'svg',
  'iframe',
  'canvas',
  'video',
  'input',
  'textarea',
  'select',
  'option',
  '.source-bridges',
  '[class*="sk-sky"]',
  '.tp-sky',
  '[data-motion-ghost]',
].join(',');

const reduced = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

function hasOwnAnimation(el: HTMLElement) {
  try {
    return el.getAnimations().some((a) => a.playState === 'running');
  } catch {
    return false;
  }
}

function isBlock(el: HTMLElement) {
  const cs = getComputedStyle(el);
  if (cs.display === 'none' || cs.display.startsWith('inline') || cs.display === 'contents') return null;
  return cs;
}

function enter(el: HTMLElement, swap: boolean) {
  if (!el.isConnected || el.closest(SKIP)) return;
  const cs = isBlock(el);
  if (!cs || hasOwnAnimation(el)) return;
  const r = el.getBoundingClientRect();
  if (r.width < 24 || r.height < 12) return;
  if (r.bottom < 0 || r.top > window.innerHeight) return; // off screen: nobody sees it
  const floating = cs.position === 'fixed' || cs.position === 'absolute';
  if (floating) {
    // A pop-out or menu: the backdrop fades, the panel rises and settles.
    el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 180, easing: 'ease-out' });
    const panel = el.querySelector<HTMLElement>(':scope > [role="dialog"], :scope > aside, :scope > .sk-dialog, :scope > div');
    const target = panel && panel !== el && !hasOwnAnimation(panel) ? panel : el;
    target.animate(
      [{ transform: 'translate3d(0, 10px, 0) scale(.975)' }, { transform: 'none' }],
      { duration: 280, easing: EASE },
    );
    return;
  }
  if (swap || r.height > MAX_GROW) {
    el.animate(
      [{ opacity: 0, transform: 'translate3d(0, 4px, 0)' }, { opacity: 1, transform: 'none' }],
      { duration: 220, easing: EASE },
    );
    return;
  }
  // A small block: grow to its height while fading in, so the rows below slide down.
  const h = r.height;
  const mt = cs.marginTop;
  const mb = cs.marginBottom;
  el.animate(
    [
      { height: '0px', marginTop: '0px', marginBottom: '0px', opacity: 0, overflow: 'hidden' },
      { height: `${h}px`, marginTop: mt, marginBottom: mb, opacity: 1, overflow: 'hidden' },
    ],
    { duration: 240, easing: EASE },
  );
}

type Gone = { node: HTMLElement; parent: Node; next: Node | null };

function leave({ node, parent, next }: Gone) {
  if (!(parent as Element).isConnected || node.isConnected) return; // moved, not removed
  if (node.matches(SKIP) || (parent as Element).closest?.(SKIP)) return;
  if (node.getElementsByTagName('*').length > MAX_GHOST_NODES) return;
  const ghost = node.cloneNode(true) as HTMLElement;
  ghost.setAttribute('data-motion-ghost', '');
  ghost.setAttribute('aria-hidden', 'true');
  ghost.inert = true;
  ghost.style.pointerEvents = 'none';
  for (const el of [ghost, ...Array.from(ghost.querySelectorAll<HTMLElement>('[id],[name]'))]) {
    el.removeAttribute('id');
    el.removeAttribute('name');
  }
  try {
    parent.insertBefore(ghost, next && next.parentNode === parent ? next : null);
  } catch {
    return;
  }
  const cs = isBlock(ghost);
  const r = ghost.getBoundingClientRect();
  const visible = cs && r.width >= 24 && r.height >= 12 && r.bottom > 0 && r.top < window.innerHeight;
  if (!visible || !cs) {
    ghost.remove();
    return;
  }
  const done = () => ghost.remove();
  if (cs.position === 'fixed' || cs.position === 'absolute') {
    // A pop-out or menu closing: fade out, the panel sinks a little.
    const a = ghost.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 170, easing: 'ease-in', fill: 'forwards' });
    const panel = ghost.querySelector<HTMLElement>(':scope > [role="dialog"], :scope > aside, :scope > .sk-dialog, :scope > div');
    (panel || ghost).animate(
      [{ transform: 'none' }, { transform: 'translate3d(0, 6px, 0) scale(.985)' }],
      { duration: 170, easing: 'ease-in', fill: 'forwards' },
    );
    a.onfinish = done;
    a.oncancel = done;
    return;
  }
  if (r.height > MAX_GROW) {
    const a = ghost.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 140, easing: 'ease-in', fill: 'forwards' });
    // A big block leaves at once in the layout; only its picture fades.
    ghost.style.position = 'absolute';
    ghost.style.width = `${r.width}px`;
    a.onfinish = done;
    a.oncancel = done;
    return;
  }
  // A row or small block: fade and shrink to nothing, so what's below slides up.
  const a = ghost.animate(
    [
      { height: `${r.height}px`, marginTop: cs.marginTop, marginBottom: cs.marginBottom, opacity: 1, overflow: 'hidden' },
      { height: '0px', marginTop: '0px', marginBottom: '0px', paddingTop: '0px', paddingBottom: '0px', opacity: 0, overflow: 'hidden' },
    ],
    { duration: 230, easing: EASE, fill: 'forwards' },
  );
  a.onfinish = done;
  a.oncancel = done;
}

/** Starts the watcher on the app's root; returns the stop function. */
export function startMotion(root: HTMLElement, isQuiet: () => boolean): () => void {
  let intentUntil = 0;
  const mark = (e: Event) => {
    const t = e.target as HTMLElement | null;
    if (e.type === 'keydown') {
      const k = (e as KeyboardEvent).key;
      if (k !== 'Enter' && k !== 'Escape' && k !== ' ') return;
      if (k === ' ' && t?.closest('input, textarea, [contenteditable]')) return;
    }
    intentUntil = performance.now() + INTENT_MS;
  };
  document.addEventListener('pointerdown', mark, true);
  document.addEventListener('keydown', mark, true);
  document.addEventListener('click', mark, true);

  const observer = new MutationObserver((records) => {
    if (performance.now() > intentUntil || isQuiet() || reduced()) return;
    try {
      ease(records);
    } catch {
      /* motion is decoration: never let it break a click */
    }
  });
  const ease = (records: MutationRecord[]) => {
    const added: HTMLElement[] = [];
    const gone: Gone[] = [];
    const swapParents = new Set<Node>();
    for (const r of records) {
      if (r.type !== 'childList') continue;
      let add = false;
      let rem = false;
      r.addedNodes.forEach((n) => {
        if (n instanceof HTMLElement && !n.hasAttribute('data-motion-ghost')) {
          added.push(n);
          add = true;
        }
      });
      r.removedNodes.forEach((n) => {
        if (n instanceof HTMLElement && !n.hasAttribute('data-motion-ghost')) {
          gone.push({ node: n, parent: r.target, next: r.nextSibling });
          rem = true;
        }
      });
      if (add && rem) swapParents.add(r.target);
    }
    // A node taken out and put back (a list re-ordered) has moved, not come or gone: leave it alone.
    const moved = new Set<Node>(gone.map((g) => g.node).filter((n) => added.includes(n as HTMLElement)));
    // Only the outermost of what changed together.
    const top = added.filter((n) => !moved.has(n) && !added.some((o) => o !== n && o.contains(n)));
    for (const g of gone) if (top.some((n) => n.parentNode === g.parent)) swapParents.add(g.parent);
    if (top.length + gone.length > MAX_BATCH) return;
    for (const g of gone) if (!moved.has(g.node) && !swapParents.has(g.parent)) leave(g);
    for (const n of top) enter(n, swapParents.has(n.parentNode as Node));
  };
  observer.observe(root, { childList: true, subtree: true });

  return () => {
    observer.disconnect();
    document.removeEventListener('pointerdown', mark, true);
    document.removeEventListener('keydown', mark, true);
    document.removeEventListener('click', mark, true);
  };
}
