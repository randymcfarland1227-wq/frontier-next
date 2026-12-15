'use client';

import { money } from '../../lib/schedule';

/**
 * The top of every Owed view (Money, 2026-12-15 round 2): what's owed in total, what the monthly
 * payments come to, how much of the cards is used, and how many payments are late. Figures only;
 * the rows are in Monthly payments, Pay off and Credit report below.
 */
export function CreditPicture({ total, monthly, cardUse, late }: { total: number; monthly: number; cardUse?: number; late: number }) {
  const tiles: Array<{ label: string; value: string; note: string; hot?: boolean }> = [
    { label: 'Total owed', value: money(total) || '$0', note: 'monthly payments and pay off' },
    { label: 'Monthly payments', value: money(monthly) || '$0', note: 'card minimums, loans, pay later' },
    { label: 'Card use', value: cardUse !== undefined ? `${cardUse}%` : '—', note: 'of your card limits', hot: cardUse !== undefined && cardUse >= 30 },
    { label: 'Late payments', value: String(late), note: late ? 'listed in Due' : 'nothing late', hot: late > 0 },
  ];
  return (
    <section className="mny-credit-pic" aria-label="Your credit picture">
      {tiles.map(t => (
        <div key={t.label} className={`mny-credit-tile${t.hot ? ' is-hot' : ''}`}>
          <small>{t.label}</small>
          <b>{t.value}</b>
          <span>{t.note}</span>
        </div>
      ))}
    </section>
  );
}
