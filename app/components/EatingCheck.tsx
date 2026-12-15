'use client';

import { useEffect, useState } from 'react';
import { EATING_COUNTS, EATING_EVENT, EATING_LABEL, loadEating, saveEating, type EatingAnswer } from '../../lib/habitTiming';
import { useDayKey } from '../../lib/dayKey';

const ORDER: EatingAnswer[] = ['close', 'over', 'under', 'unsure'];

/** Today's answer, kept current across every place the check shows. */
export function useEatingToday(): [EatingAnswer | undefined, (a: EatingAnswer | null) => void] {
  const day = useDayKey();
  const [log, setLog] = useState(loadEating);
  useEffect(() => {
    const on = () => setLog(loadEating());
    window.addEventListener(EATING_EVENT, on);
    return () => window.removeEventListener(EATING_EVENT, on);
  }, []);
  return [log[day], (a) => saveEating(day, a)];
}

/**
 * A looser way to answer "Hit Macros": no counting, just how the day went. "Close enough" checks the
 * TickTick habit in (through the same path as its Done circle); the others stay a note on Life Hub.
 */
export function EatingCheck({ checkIn, checkedIn, compact }: {
  /** Check the macros habit in on TickTick. Missing when the habit isn't due today. */
  checkIn?: () => void;
  /** The habit is already checked in today (here or in TickTick). */
  checkedIn?: boolean;
  compact?: boolean;
}) {
  const [answer, setAnswer] = useEatingToday();
  const pick = (a: EatingAnswer) => {
    if (answer === a) return setAnswer(null);
    setAnswer(a);
    if (EATING_COUNTS[a] && !checkedIn) checkIn?.();
  };
  const said = answer ? EATING_LABEL[answer] : null;
  return (
    <div className={`sk-eat${compact ? ' is-compact' : ''}`} role="group" aria-label="How did eating go today?">
      <div className="sk-eat-q">
        <b>How did eating go today?</b>
        <small>
          {checkedIn
            ? `Macros habit checked in${said && answer !== 'close' ? ` · you said ${said.toLowerCase()}` : ''}`
            : said
              ? `You said ${said.toLowerCase()}${EATING_COUNTS[answer!] ? '' : ' · habit stays open'}`
              : 'No counting. Close enough means protein at most meals and no big extras.'}
        </small>
      </div>
      <div className="sk-eat-picks">
        {ORDER.map(a => (
          <button
            key={a}
            type="button"
            className={`sk-eat-pick is-${a}${answer === a ? ' is-on' : ''}`}
            aria-pressed={answer === a}
            title={EATING_COUNTS[a] ? 'Counts as done: checks in the macros habit on TickTick' : 'Saved on Life Hub only; the habit stays open'}
            onClick={() => pick(a)}
          >
            {EATING_LABEL[a]}
          </button>
        ))}
      </div>
    </div>
  );
}
