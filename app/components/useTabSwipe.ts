"use client";

import { useEffect, useRef, type RefObject } from "react";
import { createWheelSwipe, touchStep, type SwipeStep } from "../../lib/tabSwipe";

/**
 * Swipe between tabs inside `ref` (Today's panes): two fingers sideways on a trackpad, or one finger
 * on a phone. Logic in lib/tabSwipe.ts. While the pointer is over a swipe area, <html> gets
 * `sk-swipe-hover`, which turns off Chrome's own two-finger back/forward page swipe (CSS in
 * sticker.css), so a swipe here changes the tab instead of leaving Life Hub.
 *
 * Left alone: anything that scrolls sideways itself (tables, sheets, long text boxes), pinch-zoom,
 * pop-outs, and on phones form fields, drag handles and swipes that start at the screen edge (the
 * phone's own back swipe). After a swipe the area gets data-swipe="next|prev" for ~half a second so
 * the new tab slides in from the side it came from.
 */
const SKIP = '[role="dialog"], .sk-dialog, .sk-sheet, .sk-subpop, .plan-panel, [data-noswipe]';
const TOUCH_SKIP = `${SKIP}, input, textarea, select, [contenteditable=""], [contenteditable="true"], [draggable="true"], [role="slider"]`;

let hovering = 0;
const setHover = (d: 1 | -1) => {
  hovering = Math.max(0, hovering + d);
  document.documentElement.classList.toggle("sk-swipe-hover", hovering > 0);
};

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

export function useTabSwipe(ref: RefObject<HTMLElement | null>, onStep: (step: SwipeStep) => void, on = true) {
  const step = useRef(onStep);
  useEffect(() => {
    step.current = onStep;
  });
  useEffect(() => {
    const el = ref.current;
    if (!el || !on) return;
    let clear: ReturnType<typeof setTimeout> | undefined;
    const go = (s: SwipeStep) => {
      el.dataset.swipe = s > 0 ? "next" : "prev";
      clearTimeout(clear);
      clear = setTimeout(() => delete el.dataset.swipe, 520);
      step.current(s);
    };

    const feed = createWheelSwipe();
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
      if (r.step) go(r.step);
    };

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
      if (e.defaultPrevented || e.touches.length !== 1) start = null;
    };
    const onTouchEnd = (e: TouchEvent) => {
      const s = start;
      start = null;
      if (!s || e.changedTouches.length !== 1) return;
      const sel = window.getSelection();
      if (sel && !sel.isCollapsed) return;
      const p = e.changedTouches[0];
      const r = touchStep(p.clientX - s.x, p.clientY - s.y, e.timeStamp - s.t);
      if (r) go(r);
    };
    const onTouchCancel = () => {
      start = null;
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
      clearTimeout(clear);
      delete el.dataset.swipe;
    };
  }, [ref, on]);
}
