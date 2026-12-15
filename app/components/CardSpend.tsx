'use client';

import { money } from '../../lib/schedule';
import type { CardRow } from './MoneyBoards';

/**
 * Accounts › Credit cards (Money, 2026-12-15 round 2): the spending side of each card — what it can
 * still spend, its limit and how much is used. What each card owes and its payment are in
 * Owed › Monthly payments; the Owes button goes there. Same cards, same panel when tapped.
 */
export function CardSpend({ rows, onOpen, onOwed }: { rows: CardRow[]; onOpen?: (name: string) => void; onOwed?: () => void }) {
  if (!rows.length) return <p className="mny-empty">No cards yet.</p>;
  return (
    <div className="mb-scroll">
      <table className="mb-table mny-cardspend">
        <thead>
          <tr>
            <th>Card</th>
            <th className="num">Available</th>
            <th className="num">Limit</th>
            <th className="num">Used</th>
            <th className="num">Owes</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(r => {
            const used = r.util !== undefined ? Math.round(r.util) : undefined;
            return (
              <tr key={r.key}>
                <td>
                  <button type="button" className="mny-item-link" onClick={() => onOpen?.(r.name)} title="Open this card">{r.name}</button>
                </td>
                <td className="num"><b>{r.avail !== undefined ? money(r.avail) || '$0' : '—'}</b></td>
                <td className="num">{r.limit !== undefined ? money(r.limit) : 'unknown'}</td>
                <td className={`num${used !== undefined && used >= 30 ? ' mb-late' : ''}`}>{used !== undefined ? `${used}%` : '—'}</td>
                <td className="num">
                  {r.bal ? (
                    <button type="button" className="mny-item-link" onClick={onOwed} title="See this balance in Owed › Monthly payments">{money(r.bal)} ›</button>
                  ) : '$0'}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
