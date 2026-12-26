"use client";

import { useEffect, useRef, type RefObject } from "react";
import { flushSync } from "react-dom";
import { createWheelSwipe, touchStep, type SwipeStep } from "../../lib/tabSwipe";

/**
 * Swipe between tabs inside `ref` (Today's panes): two fingers sideways on a trackpad, or one finger
 * on a phone. Logic in lib/tabSwipe.ts. While the pointer is over a swipe area, <html> gets
 * `sk-swipe-hover`, which turns off Chrome's own two-finger back/forward page swipe (CSS in
 * sticker.css), so a swipe here changes the tab instead of leaving Life Hub.
 *
 * Left alone: anything that scrolls sideways itself (tables, sheets, long text boxes), pinch-zoom,
 * pop-outs, and on phones form fields, drag handles and swipes that start at the screen edge (the
 * phone's own back swipe).
 *
 * How it moves (Randy, Dec 26: the first version was "choppy" with a "glitchy flashy thing"):
 * - While the fingers move, the pane leans a little their way (transform only), so it feels attached.
 * - On the change, an inert copy of the old pane slides and fades out on top while the new pane slides in
 *   under it, both on the compositor (transform + opacity). The new tab is drawn in the same frame
 *   (flushSync), so there is never a blank frame.
 * - The new pane's own CSS entrance (sk-pane-in) is switched off for good with an inline style, never by
 *   toggling a class or attribute: toggling restarted that entrance half a second later, which was the flash.
 */
const SKIP = '[role="dialog"], .sk-dialog, .sk-sheet, .sk-subpop, .plan-panel, [data-noswipe]';
const TOUCH_SKIP = `${SKIP}, input, textarea, select, [contenteditable=""], [contenteditable="true"], [draggable="true"], [role="slider"]`;
const EASE = "cubic-bezier(.22, 1, .36, 1)";
const LEAN = 0.4; // how far the pane follows the fingers before the tab changes
const LEAN_MAX = 36; // px
const SLIDE = 56; // px the panes travel on the change
const GHOST_MAX_NODES = 4000; // a bigger pane just slides the new one in, without a copy of the old

let hovering = 0;
const setHover = (d: 1 | -1) => {
  hovering = Math.max(0, hovering + d);
  document.documentElement.classList.toggle("sk-swipe-hover", hovering > 0);
};

const reduced = () => Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);

/** Something under the pointer (up to the swipe area) that can scroll sideways on its own. */
function scrollsSideways(from: EventTarget | null, root: HTMLElement): boolean {
  for (let el = from instanceof Element ? from : null; el; el = el.parentElement) {
    if (el instanceof HTMLElement && el.scrollWidth - el.clientWidth > 4) {
      if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) return true;
      const ox = getComputedStyle(el).overflowX;
      if (ox === "auto" || ox === "scroll") return true;
    }
    if (el === root) break;
  }
  return false;
}

/** The zoom box that holds the pane (FitZoom, kept across tab changes) and the pane's wrapper (new each tab). */
function parts(root: HTMLElement) {
  const box = root.querySelector<HTMLElement>(".sk-splitzoom");
  const wrap = box?.querySelector<HTMLElement>(":scope > .sk-splitwrap:not([data-motion-ghost])") || null;
  const pane = wrap?.querySelector<HTMLElement>(":scope > .sk-pane") || null;
  return { box, wrap, pane };
}

/** An inert, id-free copy of the old pane, laid exactly over it inside the zoom box (which must be positioned). */
function ghostOf(box: HTMLElement, wrap: HTMLElement, pane: HTMLElement) {
  if (wrap.getElementsByTagName("*").length > GHOST_MAX_NODES) return null;
  const g = wrap.cloneNode(true) as HTMLElement;
  for (const n of [g, ...Array.from(g.querySelectorAll<HTMLElement>("[id], [name]"))]) {
    n.removeAttribute("id");
    n.removeAttribute("name");
  }
  g.setAttribute("data-motion-ghost", "");
  g.setAttribute("aria-hidden", "true");
  g.inert = true;
  Object.assign(g.style, {
    position: "absolute",
    left: `${wrap.offsetLeft}px`,
    top: `${wrap.offsetTop}px`,
    width: `${wrap.offsetWidth}px`,
    height: `${wrap.offsetHeight}px`,
    margin: "0",
    pointerEvents: "none",
    zIndex: "2",
  });
  const lean = pane.style.transform;
  box.appendChild(g);
  const gp = g.querySelector<HTMLElement>(":scope > .sk-pane");
  if (gp) {
    gp.style.animation = "none";
    gp.style.transform = "";
    gp.scrollTop = pane.scrollTop;
  }
  return { g, lean };
}

export function useTabSwipe(ref: RefObject<HTMLElement | null>, onStep: (step: SwipeStep) => void, on = true) {
  const step = useRef(onStep);
  useEffect(() => {
    step.current = onStep;
  });
  useEffect(() => {
    const el = ref.current;
    if (!el || !on) return;

    // ── the lean while the fingers move ──
    let leaning: HTMLElement | null = null;
    let leanPx = 0;
    const lean = (px: number) => {
      if (reduced()) return;
      const p = leaning || parts(el).pane;
      if (!p) return;
      leaning = p;
      leanPx = Math.max(-LEAN_MAX, Math.min(LEAN_MAX, px));
      p.style.willChange = "transform";
      p.style.transform = `translate3d(${leanPx}px, 0, 0)`;
    };
    const unlean = (animate: boolean) => {
      const p = leaning;
      leaning = null;
      const from = leanPx;
      leanPx = 0;
      if (!p) return;
      p.style.transform = "";
      p.style.willChange = "";
      if (animate && from && p.isConnected) {
        p.animate([{ transform: `translate3d(${from}px, 0, 0)` }, { transform: "none" }], { duration: 240, easing: EASE });
      }
    };

    // ── the change ──
    let finish: (() => void) | null = null;
    const go = (s: SwipeStep) => {
      finish?.();
      const { box, wrap, pane } = parts(el);
      const calm = reduced() || !box || !wrap || !pane;
      const keep = box ? { position: box.style.position, overflowX: box.style.overflowX } : null;
      if (box && !calm) {
        if (getComputedStyle(box).position === "static") box.style.position = "relative";
        box.style.overflowX = "clip";
      }
      const ghost = calm || !box || !wrap || !pane ? null : ghostOf(box, wrap, pane);
      leaning = null;
      leanPx = 0;
      // Our own motion: keep lib/motion.ts from adding its fade on top.
      el.setAttribute("data-no-motion", "");
      flushSync(() => step.current(s));
      const fresh = parts(el).pane;
      const anims: Animation[] = [];
      if (fresh && !calm) {
        fresh.style.animation = "none"; // stays: clearing it would restart the CSS entrance (the old flash)
        anims.push(
          fresh.animate(
            [
              { transform: `translate3d(${s * SLIDE}px, 0, 0)`, opacity: 0.35 },
              { transform: "none", opacity: 1 },
            ],
            { duration: 360, easing: EASE },
          ),
        );
      }
      if (ghost) {
        anims.push(
          ghost.g.animate(
            [
              { transform: ghost.lean || "none", opacity: 1 },
              { transform: `translate3d(${-s * SLIDE}px, 0, 0)`, opacity: 0 },
            ],
            { duration: 240, easing: EASE, fill: "forwards" },
          ),
        );
      }
      let over = false;
      const done = () => {
        if (over) return;
        over = true;
        ghost?.g.remove();
        if (box && keep) {
          box.style.position = keep.position;
          box.style.overflowX = keep.overflowX;
        }
        el.removeAttribute("data-no-motion");
        if (finish === done) finish = null;
      };
      finish = done;
      if (anims.length) void Promise.all(anims.map((a) => a.finished.catch(() => undefined))).then(done);
      else done();
    };

    // ── trackpad ──
    const feed = createWheelSwipe();
    let quiet: ReturnType<typeof setTimeout> | undefined;
    const onWheel = (e: WheelEvent) => {
      const target = e.target as Element | null;
      const skip = Boolean(target?.closest?.(SKIP));
      // deltaMode 1 = lines (a mouse wheel tilted sideways): count a line as ~16px.
      const k = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1;
      const r = feed({
        dx: e.deltaX * k,
        dy: e.deltaY * k,
        t: e.timeStamp,
        ctrl: e.ctrlKey,
        blocked: skip || (Math.abs(e.deltaX) > Math.abs(e.deltaY) && scrollsSideways(target, el)),
      });
      if (r.prevent && e.cancelable) e.preventDefault();
      clearTimeout(quiet);
      if (r.step) go(r.step);
      else if (r.drag) {
        lean(-r.drag * LEAN);
        quiet = setTimeout(() => unlean(true), 200); // the fingers stopped short: settle back
      } else if (leaning) unlean(true);
    };

    // ── phone ──
    let start: { x: number; y: number; t: number } | null = null;
    const onTouchStart = (e: TouchEvent) => {
      start = null;
      if (e.touches.length !== 1) return;
      const p = e.touches[0];
      const edge = 24;
      if (p.clientX < edge || p.clientX > window.innerWidth - edge) return;
      const target = e.target as Element | null;
      if (target?.closest?.(TOUCH_SKIP) || scrollsSideways(target, el)) return;
      start = { x: p.clientX, y: p.clientY, t: e.timeStamp };
    };
    const onTouchMove = (e: TouchEvent) => {
      // Something else (a drag handle, a slider) took this touch.
      if (e.defaultPrevented || e.touches.length !== 1) {
        start = null;
        unlean(true);
        return;
      }
      if (!start) return;
      const dx = e.touches[0].clientX - start.x;
      const dy = e.touches[0].clientY - start.y;
      if (Math.abs(dx) > 12 && Math.abs(dx) > Math.abs(dy) * 1.6) lean(dx * LEAN);
      else if (leaning && Math.abs(dy) > Math.abs(dx)) unlean(true);
    };
    const onTouchEnd = (e: TouchEvent) => {
      const s = start;
      start = null;
      const sel = window.getSelection();
      if (!s || e.changedTouches.length !== 1 || (sel && !sel.isCollapsed)) {
        unlean(true);
        return;
      }
      const p = e.changedTouches[0];
      const r = touchStep(p.clientX - s.x, p.clientY - s.y, e.timeStamp - s.t);
      if (r) go(r);
      else unlean(true);
    };
    const onTouchCancel = () => {
      start = null;
      unlean(true);
    };

    let inside = false;
    const enter = () => {
      if (!inside) setHover(1);
      inside = true;
    };
    const leave = () => {
      if (inside) setHover(-1);
      inside = false;
    };

    el.addEventListener("wheel", onWheel, { passive: false });
    el.addEventListener("touchstart", onTouchStart, { passive: true });
    el.addEventListener("touchmove", onTouchMove, { passive: true });
    el.addEventListener("touchend", onTouchEnd, { passive: true });
    el.addEventListener("touchcancel", onTouchCancel, { passive: true });
    el.addEventListener("pointerenter", enter);
    el.addEventListener("pointerleave", leave);
    if (el.matches(":hover")) enter();
    return () => {
      el.removeEventListener("wheel", onWheel);
      el.removeEventListener("touchstart", onTouchStart);
      el.removeEventListener("touchmove", onTouchMove);
      el.removeEventListener("touchend", onTouchEnd);
      el.removeEventListener("touchcancel", onTouchCancel);
      el.removeEventListener("pointerenter", enter);
      el.removeEventListener("pointerleave", leave);
      leave();
      clearTimeout(quiet);
      unlean(false);
      finish?.();
    };
  }, [ref, on]);
}
