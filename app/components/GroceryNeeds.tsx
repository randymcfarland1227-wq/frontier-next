// Money › Shopping › "Groceries needed": Body › Food inventory items marked Out/Low + Body's shopping list, one row each.
// All reads/writes go through lib/groceryNeeds.ts (the shared Body store), so Body and Money always show the same thing.
import { useState } from 'react';
import { addGroceryNeed, markGroceryBought, setGroceryQuantity, setGroceryStatus, useGroceryNeeds, type GroceryNeed, type GroceryStatus } from '../../lib/groceryNeeds';

const STATUS_OPTIONS: [GroceryStatus, string][] = [['out', 'Out'], ['low', 'Low'], ['fine', 'Stocked']];
const STATUS_CLASS: Record<string, string> = { out: 'is-yes', low: 'is-y-low' };

function GroceryRow({ need }: { need: GroceryNeed }) {
  const [qty, setQty] = useState(need.quantity);
  const [lastQty, setLastQty] = useState(need.quantity);
  if (need.quantity !== lastQty) { setLastQty(need.quantity); setQty(need.quantity); }
  const status = need.status && STATUS_OPTIONS.some(([s]) => s === need.status) ? need.status : '';
  const commitQty = () => { if (qty.trim() !== need.quantity) setGroceryQuantity(need.key, qty.trim()); };
  const sub = [need.onList ? 'Body list' : 'Body inventory', need.onHand ? `have ${need.onHand}` : ''].filter(Boolean).join(' · ');
  return (
    <li className="shop-row rs-row gr-row">
      <button type="button" className="shop-check" role="checkbox" aria-checked={false} aria-label={`Bought: ${need.name}`} title="Bought — ticks it off Body's shopping list and sets the item back to stocked" onClick={() => markGroceryBought(need.key)} />
      <select className={`rs-status ${STATUS_CLASS[status] || 'is-none'}`} value={status} aria-label={`Status: ${need.name}`} title="Inventory status — updates Body › Food" onChange={e => setGroceryStatus(need.key, e.target.value as GroceryStatus)}>
        {!status ? <option value="">Need</option> : null}
        {STATUS_OPTIONS.map(([s, label]) => <option key={s} value={s}>{label}</option>)}
      </select>
      <div className="shop-main">
        <span className="shop-name">{need.name}</span>
        <span className="shop-sub">{sub}</span>
      </div>
      <input className="gr-qty" value={qty} placeholder="qty" aria-label={`How much to buy: ${need.name}`} title="How much to buy — saved to Body's shopping list" onChange={e => setQty(e.target.value)} onBlur={commitQty} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); }} />
    </li>
  );
}

export function GroceryNeedsBlock() {
  const { ready, needs } = useGroceryNeeds();
  const [draft, setDraft] = useState('');
  const add = () => { if (draft.trim()) { addGroceryNeed(draft); setDraft(''); } };
  return (
    <div className="shop-sub-block gr-block">
      <div className="shop-subhead"><b>Groceries needed</b><span>{ready ? (needs.length ? `${needs.length} · from Body › Food` : 'nothing out or low') : 'open Body › Food once on this device'}</span></div>
      {ready ? (
        <>
          {needs.length ? <ul className="shop-list rs-list">{needs.map(n => <GroceryRow key={n.key} need={n} />)}</ul> : <p className="mny-empty">Nothing marked Out or Low and the food shopping list is empty.</p>}
          <form className="gr-add" onSubmit={e => { e.preventDefault(); add(); }}>
            <input value={draft} placeholder="Add a grocery — goes on Body's shopping list" aria-label="Add a grocery" onChange={e => setDraft(e.target.value)} />
            <button type="submit" className="sk-btn is-small" disabled={!draft.trim()}>Add</button>
          </form>
        </>
      ) : <p className="mny-empty">Body keeps food data in this browser. Open Body › Food here once and its Out/Low items and shopping list show up.</p>}
    </div>
  );
}
