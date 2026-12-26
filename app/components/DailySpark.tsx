'use client';

/**
 * Today's Spark (Randy, Dec 25): a small glass card at the top of the Daily Brief's right column, above Do today.
 * One quote, fun fact, life hack, body, mind or money tip a day from the stored deck (lib/sparkDeck.ts), picked by
 * the date, no agent. Dismiss hides it until tomorrow on this browser, with a short Undo line like the heads-up.
 */
import { useEffect, useState } from 'react';
import { useDayKey } from '../../lib/dayKey';
import { loadSparkDismissed, saveSparkDismissed, sparkFor, SPARK_LABEL } from '../../lib/dailySpark';
import type { SparkKind } from '../../lib/sparkDeck';
import { Icon, type IconName } from '../sticker/Icon';
import './daily-spark.css';

const ICON: Record<SparkKind, IconName> = {
  quote: 'sparkles', fact: 'star', hack: 'target', body: 'navBody', mind: 'sun', money: 'wallet',
};

/** State for the card: the parent needs to know whether anything shows (so the column can collapse). */
export function useDailySpark() {
  const day = useDayKey();
  const [dismissed, setDismissed] = useState(loadSparkDismissed);
  const [undoing, setUndoing] = useState(false);
  useEffect(() => {
    if (!undoing) return;
    const t = window.setTimeout(() => setUndoing(false), 8000);
    return () => window.clearTimeout(t);
  }, [undoing]);
  const hidden = dismissed === day;
  return {
    day,
    hidden,
    undoing,
    visible: !hidden || undoing,
    dismiss: () => { saveSparkDismissed(day); setDismissed(day); setUndoing(true); },
    undo: () => { saveSparkDismissed(''); setDismissed(''); setUndoing(false); },
  };
}

export function DailySpark({ state }: { state: ReturnType<typeof useDailySpark> }) {
  const { day, hidden, undoing, dismiss, undo } = state;
  if (hidden) {
    return undoing ? (
      <p className="sk-spark-gone" role="status">
        <Icon name="check" size={13} />Today’s spark is hidden until tomorrow
        <button type="button" className="sk-spark-undo" onClick={undo}>Undo</button>
      </p>
    ) : null;
  }
  const [y, m, d] = day.split('-').map(Number);
  const spark = sparkFor(new Date(y, m - 1, d));
  const quote = spark.kind === 'quote';
  return (
    <section key={day} className={`sk-spark is-${spark.kind}`} aria-label="Today’s spark">
      <span className="sk-spark-badge" aria-hidden="true"><Icon name={ICON[spark.kind]} size={18} /></span>
      <div className="sk-spark-body">
        <p className="sk-spark-eyebrow">
          <span>Today’s spark</span>
          <span className="sk-spark-kind">{SPARK_LABEL[spark.kind]}</span>
        </p>
        {quote ? <blockquote className="sk-spark-text is-quote">“{spark.text}”</blockquote> : <p className="sk-spark-text">{spark.text}</p>}
        {spark.by ? <p className="sk-spark-by">— {spark.by}</p> : null}
      </div>
      <button type="button" className="sk-spark-x" onClick={dismiss} aria-label="Dismiss today’s spark" title="Hide it for today. Tomorrow’s comes back on its own.">
        <Icon name="close" size={12} />
      </button>
    </section>
  );
}
