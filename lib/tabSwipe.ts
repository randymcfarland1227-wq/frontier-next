/**
 * Two-finger trackpad swipe (and a one-finger phone swipe) between tabs — Randy, Dec 26 2026:
 * "swipe to move between the tabs in Today … and it goes to the next one even at the end".
 *
 * Pure logic only (no DOM), so it can be tested; the DOM side is app/components/useTabSwipe.ts.
 *
 * A trackpad swipe reaches the page as a run of `wheel` events with deltaX (pixels). Chrome only lets
 * the FIRST event of a run be cancelled, so the run's direction is decided on that first event:
 * mostly sideways = a tab swipe (we cancel the events, which also stops Chrome's back/forward swipe);
 * anything else = ordinary scrolling, left alone. One swipe = one tab: once the sideways distance
 * passes STEP_PX the run is spent, and the momentum that follows is swallowed until the run goes
 * quiet for GAP_MS.
 */

export type SwipeStep = 1 | -1;

/** The next tab in a loop: past the last comes the first, before the first comes the last. */
export function wrapStep<T>(tabs: readonly T[], current: T, step: SwipeStep): T {
  if (!tabs.length) return current;
  const at = tabs.indexOf(current);
  if (at < 0) return tabs[0];
  return tabs[(at + step + tabs.length) % tabs.length];
}

/** Sideways pixels in one run before the tab changes. */
export const STEP_PX = 56;
/** Quiet time that ends a run (the trackpad's momentum events come every ~16 ms). */
export const GAP_MS = 180;

export type WheelFeed = {
  dx: number;
  dy: number;
  /** event time in ms */
  t: number;
  /** pinch-zoom on a Mac trackpad arrives as a wheel event with ctrlKey */
  ctrl?: boolean;
  /** the pointer is over something that scrolls sideways itself (a table, a sheet, a long text box) */
  blocked?: boolean;
};

/** `drag` = sideways pixels so far in a swipe that hasn't changed tab yet (for the follow-the-fingers nudge), else 0. */
export type WheelResult = { prevent: boolean; step: SwipeStep | 0; drag: number };

type Phase = "idle" | "swipe" | "spent" | "scroll";

/** One tracker per swipe area. Feed it every wheel event; it says whether to cancel it and whether to change tab. */
export function createWheelSwipe() {
  let phase: Phase = "idle";
  let lastT = -Infinity;
  let sumX = 0;
  let sumY = 0;
  return function feed(e: WheelFeed): WheelResult {
    if (e.t - lastT > GAP_MS) {
      phase = "idle";
      sumX = 0;
      sumY = 0;
    }
    lastT = e.t;
    if (phase === "idle") {
      const ax = Math.abs(e.dx);
      const ay = Math.abs(e.dy);
      if (!ax && !ay) return { prevent: false, step: 0, drag: 0 };
      // Only a clearly sideways start is a swipe; vertical scrolling with a little drift stays a scroll.
      phase = !e.ctrl && !e.blocked && ax > ay * 1.2 ? "swipe" : "scroll";
    }
    if (phase === "scroll") return { prevent: false, step: 0, drag: 0 };
    if (phase === "spent") return { prevent: true, step: 0, drag: 0 };
    sumX += e.dx;
    sumY += e.dy;
    // It turned into an up/down scroll after all: let it scroll.
    if (Math.abs(sumY) > 30 && Math.abs(sumY) > Math.abs(sumX) * 1.5) {
      phase = "scroll";
      return { prevent: false, step: 0, drag: 0 };
    }
    if (Math.abs(sumX) >= STEP_PX) {
      phase = "spent";
      // Mac natural scrolling: fingers moving left give deltaX > 0 → the next tab (like turning a page).
      return { prevent: true, step: sumX > 0 ? 1 : -1, drag: 0 };
    }
    return { prevent: true, step: 0, drag: sumX };
  };
}

/** A finished one-finger touch swipe (phone): fingers moving left (dx < 0) → next tab. */
export function touchStep(dx: number, dy: number, ms: number): SwipeStep | 0 {
  if (ms > 800) return 0;
  if (Math.abs(dx) < 70 || Math.abs(dx) < Math.abs(dy) * 1.6) return 0;
  return dx < 0 ? 1 : -1;
}
