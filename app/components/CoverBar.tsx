'use client';

import type { Cover } from '../../lib/coverCheck';
import { fromDayKey, money } from '../../lib/schedule';

/**
 * "Will this week's cash cover it?" (Money › Plan, 2026-12-15): one answer sentence, then the three
 * figures it comes from. Green when it covers, red when it's short; never sticky.
 */
export function CoverBar({ c, onFix }: { c: Cover; onFix?: () => void }) {
  const day = c.nextIn ? fromDayKey(c.nextIn).toLocaleDateString([], { weekday: 'short' }) : '';
  const tone = c.left === undefined ? '' : c.left >= 0 ? ' is-ok' : ' is-short';
  const answer = c.left === undefined
    ? 'Add today\'s balances in Accounts to see this.'
    : c.left >= 0
      ? `Yes, with ${money(c.left)} to spare.`
      : `Not yet: ${money(-c.left)} short.`;
  const extra = [day ? `Next money in: ${day}.` : '', c.unknown ? `${c.unknown} payment${c.unknown === 1 ? ' has' : 's have'} no amount yet.` : ''].filter(Boolean).join(' ');
  return (
    <section className={`mny-cover${tone}`} aria-label="Will this week's cash cover it?">
      <header className="mny-cover-head">
        <h2 className="sk-hl">Will this week&apos;s cash cover it?</h2>
        <p className="mny-cover-answer">
          <b>{answer}</b>
          {extra ? <span> {extra}</span> : null}
          {c.left === undefined && onFix ? <button type="button" className="sk-btn is-small" onClick={onFix}>Open Accounts</button> : null}
        </p>
      </header>
      <dl className="mny-cover-figs">
        <div><dt>On hand</dt><dd>{c.onHand === undefined ? '—' : money(c.onHand)}</dd></div>
        <div><dt>Late + due by Sunday</dt><dd>−{money(c.out) || '$0'}</dd></div>
        {c.inn ? <div><dt>Coming in by Sunday</dt><dd>+{money(c.inn)}</dd></div> : null}
        <div className="is-left"><dt>Left after</dt><dd>{c.left === undefined ? '—' : money(c.left)}</dd></div>
      </dl>
    </section>
  );
}
