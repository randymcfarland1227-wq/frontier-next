/** What payment updates set, shared from app/life-hub.tsx (which works them out once) with the payment pop-outs. */
import { useEffect, useState } from 'react';
import type { BillUpdate } from './billUpdates';

const SHOWN_EVENT = 'lifehub:bill-updates-shown';
let shown: Record<string, BillUpdate> = {};
export function publishBillUpdates(byKey: Record<string, BillUpdate>) {
  shown = byKey;
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(SHOWN_EVENT));
}
/** The update that set this payment's state, if any (re-read whenever Life Hub works them out again). */
export function useBillUpdateFor(key: string): BillUpdate | undefined {
  const [, bump] = useState(0);
  useEffect(() => {
    const on = () => bump(n => n + 1);
    window.addEventListener(SHOWN_EVENT, on);
    return () => window.removeEventListener(SHOWN_EVENT, on);
  }, []);
  return shown[key];
}
