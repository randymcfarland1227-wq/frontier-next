'use client';

import { useState, type ReactNode } from 'react';
import { Dialog } from '../sticker/Dialog';
import { Icon } from '../sticker/Icon';
import { useRowMenu } from './RowMenu';
import { cashDraws, cashProviderKey, cashProviders, logCashAdvance, setCashAged, setCashAvailable, type CashProvider } from '../../lib/cashAdvances';
import { findingDueKey, findingPaymentDues, removeFinding, setFinding, useFindings } from '../../lib/finFindings';
import { applyBillEdits, useBillEdits } from '../../lib/billEdits';
import { openBillPop, requestPayBill } from '../../lib/finLinks';
import { useMoneyMeta } from '../../lib/moneyMeta';
import { localDayKey } from '../../lib/dayKey';
import { money } from '../../lib/schedule';

export type LegacyCashAdvance = { key: string; name: string; amount?: number; due?: string; done?: boolean; unverified?: boolean };
const short = (day: string) => new Date(`${day}T12:00:00`).toLocaleDateString([], {month:'short',day:'numeric'});

export function CashAdvanceAccounts({paidAt, legacy = [], aged: agedLines = [], renderLegacy}: {
  paidAt: Record<string,string>; legacy?: LegacyCashAdvance[];
  /** Old advances Randy marked aged: debts to fix (Owed › Debts), shown on their source, never late */
  aged?: Array<{ key: string; name: string; amount?: number }>;
  renderLegacy?: (keys: string[]) => ReactNode;
}) {
  const store=useFindings();
  const edits=useBillEdits();
  const {get:paidMeta}=useMoneyMeta();
  const agedSource=(name:string)=>name.replace(/\s+cash advance$/i,'');
  const providers=cashProviders(store,[...legacy.map(l=>l.name),...agedLines.map(l=>agedSource(l.name))]);
  const [selected,setSelected]=useState<string|null>(null);
  const [logging,setLogging]=useState(false);
  const [source,setSource]=useState('Dave');
  const [newSource,setNewSource]=useState('');
  const [received,setReceived]=useState('');
  const [repay,setRepay]=useState('');
  const [takenOn,setTakenOn]=useState(localDayKey);
  const [due,setDue]=useState('');
  const [error,setError]=useState('');
  const [showRemoved,setShowRemoved]=useState(false);
  const [availDraft,setAvailDraft]=useState<string|null>(null);
  const [availError,setAvailError]=useState('');
  const dues=applyBillEdits(findingPaymentDues(store,new Set(),new Date(),365000,365000,true),edits);
  const rows=(p:CashProvider)=>cashDraws(store,p.key).flatMap(draw=>{
    const payment=draw.payments?.[0];
    const d=payment && dues.find(d=>d.key===findingDueKey(payment));
    if (!d) return [];
    const paid=paidAt[d.key];
    const receipt=paid && paidMeta(`paid:${d.key}`);
    const shown=receipt ? {...d,due:receipt.paidDue || d.due,bill:{...d.bill,amount:receipt.amount ?? d.bill.amount}} : d;
    return [{draw,d:shown,paid}];
  }).sort((a,b)=>a.d.due.localeCompare(b.d.due));
  const oldRows=(p:CashProvider)=>legacy.filter(l=>cashProviderKey(l.name)===p.key);
  const outstanding=(p:CashProvider)=>rows(p).filter(r=>!r.paid);
  const balance=(p:CashProvider)=>outstanding(p).reduce((n,r)=>n+(r.d.bill.amount||0),0)+oldRows(p).filter(r=>!r.done&&!r.unverified).reduce((n,r)=>n+(r.amount||0),0);
  const hasOpen=(p:CashProvider)=>outstanding(p).length>0||oldRows(p).some(l=>!l.done);
  const unknown=(p:CashProvider)=>oldRows(p).some(l=>!l.done&&(l.amount===undefined||l.unverified));
  // Old advances kept as a debt to fix (Owed › Debts): shown on the source, never late, not in the to-repay total.
  const aged=(p:CashProvider)=>agedLines.filter(l=>cashProviderKey(agedSource(l.name))===p.key);
  const agedSum=(p:CashProvider)=>aged(p).reduce((n,l)=>n+(l.amount||0),0);
  const next=(p:CashProvider)=>[...outstanding(p).map(r=>r.d.due),...oldRows(p).filter(l=>!l.done&&l.due).map(l=>l.due!)].sort()[0];
  const account=providers.find(p=>p.key===selected);
  const openSource=(key:string)=>{setAvailDraft(null);setAvailError('');setSelected(key);};
  const begin=(name?:string)=>{setSource(name||providers.find(p=>!p.removed)?.name||'__new');setNewSource('');setReceived('');setRepay('');setDue('');setTakenOn(localDayKey());setError('');setSelected(null);setLogging(true);};
  const tools=useRowMenu(()=>account ? [{label:account.removed?'Restore source':'Remove source',onSelect:()=>{
    if(account.removed)setFinding(account.key,{name:account.name});
    else {setFinding(account.key,{name:account.name});removeFinding(account.key);}
    setSelected(null);
  }}] : [], account?.name||'Advance source');
  const drawRow=(r:ReturnType<typeof rows>[number])=><li key={r.draw.key} className={r.paid?'is-paid':''}>
    <b>{money(r.d.bill.amount||0)}</b><span>Got {money(r.draw.cashAdvance!.received)} · {short(r.draw.cashAdvance!.takenOn)}</span><span className="mb-ca-due">Due {short(r.d.due)}</span>
    {r.paid?<span className="mb-ca-paid">Paid {new Date(r.paid).toLocaleDateString([], {month:'short',day:'numeric'})}</span>:<div className="mb-ca-actions"><button type="button" className="sk-link" onClick={()=>openBillPop(r.d.key)}>Details</button><button type="button" className="sk-btn is-small" onClick={()=>requestPayBill(r.d.key)}>Mark paid</button></div>}
  </li>;
  const today=localDayKey();
  const status=(p:CashProvider):[string,string]=>{
    if(!hasOpen(p)) return aged(p).length?['Aged','is-aged']:['Clear','is-clear'];
    const n=next(p);
    if(!n) return ['Date not set',''];
    if(n<today) return ['Late','is-late'];
    const days=Math.round((new Date(`${n}T12:00:00`).getTime()-new Date(`${today}T12:00:00`).getTime())/864e5);
    return [days===0?'Due today':days===1?'Due tomorrow':`Due in ${days} days`,days<=3?'is-soon':''];
  };
  const lastGot=(p:CashProvider)=>{
    const r=[...rows(p)].sort((a,b)=>b.draw.cashAdvance!.takenOn.localeCompare(a.draw.cashAdvance!.takenOn))[0];
    return r?`${money(r.draw.cashAdvance!.received)} on ${short(r.draw.cashAdvance!.takenOn)}`:'—';
  };
  const sourceRow=(p:CashProvider)=>{
    const [st,tone]=status(p);
    const n=next(p);
    const pay=outstanding(p)[0];
    const bal=balance(p);
    const old=agedSum(p);
    return <li key={p.key}>
      <button type="button" className="mb-ca-row" onClick={()=>openSource(p.key)} title={`${p.name} advances`}>
        <b>{p.name}</b><span className="mb-ca-got">{lastGot(p)}</span><span className="mb-ca-when">{n?short(n):hasOpen(p)?'Not set':aged(p).length?'Aged':'—'}</span><span className={`mb-ca-st ${tone}`}>{st}</span><span className={`mb-ca-avail${p.available?'':' is-zero'}`} title={p.availableOn?`What ${p.name} will lend now, as of ${short(p.availableOn)}`:'Not set yet: open the source to add it'}><em>Can borrow </em>{p.available!==undefined?money(p.available):'—'}</span><strong className={bal||old?'':'is-zero'} title={old?`${money(old)} is an old advance kept as a debt to fix (Owed › Debts)`:undefined}>{money(bal+old)}{unknown(p)?' + ?':''}</strong>
      </button>
      {pay?<button type="button" className="sk-btn is-small mb-ca-pay" onClick={()=>requestPayBill(pay.d.key)} title={`Mark the ${short(pay.d.due)} ${p.name} repayment paid`}>Paid</button>:<span/>}
    </li>;
  };
  return <section className="sk-group tone-card skm-sec ob-col mb-ca" aria-label="Cash advance accounts">
    <header className="sk-ghead skm-head"><div className="skm-titles"><h2 className="sk-hl">Cash advances</h2><button type="button" className="sk-btn is-small" onClick={()=>begin()}>+ Log an advance</button></div><div className="skm-fig"><b>{money(providers.reduce((n,p)=>n+balance(p),0))}</b><small>to repay</small>{providers.some(p=>agedSum(p)>0)?<small className="mb-ca-figline">+ {money(providers.reduce((n,p)=>n+agedSum(p),0))} aged, in Debts</small>:null}{providers.some(p=>!p.removed&&p.available!==undefined)?<small className="mb-ca-figline">{money(providers.filter(p=>!p.removed).reduce((n,p)=>n+(p.available||0),0))} can borrow</small>:null}</div></header>
    <div className="sk-gbody skm-body"><div className="mb-ca-cols" aria-hidden="true"><span>Source</span><span>Last advance</span><span>Repay date</span><span>Status</span><span>Can borrow</span><span>To repay</span></div><ul className="mb-ca-accounts">{providers.filter(p=>!p.removed||hasOpen(p)).map(sourceRow)}</ul>
      {providers.some(p=>p.removed&&!hasOpen(p))?<><button type="button" className="sk-link" onClick={()=>setShowRemoved(!showRemoved)}>{showRemoved?'Hide':'Show'} removed sources</button>{showRemoved?providers.filter(p=>p.removed&&!hasOpen(p)).map(p=><button type="button" className="sk-link" key={p.key} onClick={()=>openSource(p.key)}>{p.name} · history</button>):null}</>:null}
    </div>
    {logging?<Dialog label="Log an advance" onClose={()=>setLogging(false)} className="mb-ca-dialog"><header className="mb-ca-head"><h2>Log an advance</h2><button type="button" className="sk-btn is-small is-icon" aria-label="Close advance form" onClick={()=>setLogging(false)}><Icon name="close" size={16}/></button></header>
      <form className="mb-ca-form" onSubmit={e=>{e.preventDefault();try{logCashAdvance({provider:source==='__new'?newSource:source,received:Number(received),repay:Number(repay),due,takenOn});setLogging(false);}catch(err){setError(err instanceof Error?err.message:'Could not save the advance.');}}}>
        <label className="mb-ca-wide">Source<select autoFocus value={source} onChange={e=>setSource(e.target.value)}>{providers.filter(p=>!p.removed).map(p=><option key={p.key} value={p.name}>{p.name}</option>)}<option value="__new">+ New source…</option></select></label>
        {source==='__new'?<label className="mb-ca-wide">New source name<input required maxLength={100} value={newSource} onChange={e=>setNewSource(e.target.value)} placeholder="e.g. Rocco"/></label>:null}
        <label>Advance received<input type="number" inputMode="decimal" min="0.01" step="0.01" required value={received} onChange={e=>{if(!repay||repay===received)setRepay(e.target.value);setReceived(e.target.value);}} placeholder="45.00"/></label>
        <label>Repay amount<input type="number" inputMode="decimal" min="0.01" step="0.01" required value={repay} onChange={e=>setRepay(e.target.value)} placeholder="Including fees"/></label>
        <label>Advance date<input type="date" required value={takenOn} onChange={e=>setTakenOn(e.target.value)}/></label>
        <label>Repay date<input type="date" min={takenOn} required value={due} onChange={e=>setDue(e.target.value)}/></label>
        <p className="mb-ca-wide mb-dim">The repayment appears in To Pay. The source stays here after it is paid.</p>
        {error?<p className="mb-ca-wide mb-late" role="alert">{error}</p>:null}
        <div className="mb-ca-wide mb-ca-actions"><button type="submit" className="sk-btn is-small is-prominent">Log advance</button><button type="button" className="sk-btn is-small" onClick={()=>setLogging(false)}>Cancel</button></div>
      </form></Dialog>:null}
    {account?<Dialog label={`${account.name} advances`} onClose={()=>setSelected(null)} className="mb-ca-dialog"><header className="mb-ca-head"><div><h2>{account.name}</h2><p>{money(balance(account))} to repay</p></div><div className="mb-ca-actions"><button type="button" className="sk-btn is-small is-icon" aria-label="Source tools" onClick={e=>tools.open(e.currentTarget)}>⋯</button><button type="button" className="sk-btn is-small is-icon" aria-label="Close source" onClick={()=>setSelected(null)}><Icon name="close" size={16}/></button></div></header>
      <div className="mb-ca-detail">{account.removed?<p className="mb-dim">Removed from new-advance options. Existing repayments and history stay here.</p>:null}<form className="mb-ca-avail-form" onSubmit={e=>{e.preventDefault();try{const t=(availDraft??'').trim();setCashAvailable(account,t===''?null:Number(t),localDayKey());setAvailDraft(null);setAvailError('');}catch(err){setAvailError(err instanceof Error?err.message:'Could not save it.');}}}><label>Can borrow now<input type="number" inputMode="decimal" min="0" step="0.01" value={availDraft??(account.available!==undefined?String(account.available):'')} onChange={e=>setAvailDraft(e.target.value)} placeholder="What the app offers today"/></label><button type="submit" className="sk-btn is-small" disabled={availDraft===null}>Save</button><p className="mb-dim">{account.availableOn?`Last set ${short(account.availableOn)}. The app's offer changes, so update it when you check.`:'What the app says it will lend you right now. Leave blank if you don\u2019t know.'}</p>{availError?<p className="mb-late" role="alert">{availError}</p>:null}</form>{aged(account).length?<><h3>Aged balance</h3><ul className="mb-ca-draws">{aged(account).map(l=><li key={l.key} className="is-aged"><b>{money(l.amount||0)}</b><span>Past due a long time · needs fixing</span><span className="mb-ca-st is-aged">Aged</span><button type="button" className="sk-link" onClick={()=>setCashAged(l.key,l.name,false)}>Not aged</button></li>)}</ul><p className="mb-dim">Kept as a debt to fix in Owed › Debts. It never shows as late or overdue.</p></>:null}<div className="mb-ca-head"><h3>Upcoming repayments</h3><button type="button" className="sk-btn is-small" onClick={()=>begin(account.removed?undefined:account.name)}>+ Log an advance</button></div>{!hasOpen(account)?<p className="mb-dim">No upcoming payment due.</p>:null}<ul className="mb-ca-draws">{outstanding(account).map(drawRow)}</ul>
      {oldRows(account).some(r=>!r.done)?renderLegacy?.(oldRows(account).filter(r=>!r.done).map(r=>r.key)):null}
      {oldRows(account).filter(r=>!r.done&&!r.due).map(r=><p key={`aged-${r.key}`} className="mb-dim mb-ca-agebar"><span>{money(r.amount||0)} with no repay date.</span><button type="button" className="sk-link" onClick={()=>setCashAged(r.key,r.name,true)}>Mark aged, a debt to fix</button></p>)}
      <h3>Paid history</h3><ul className="mb-ca-draws">{rows(account).filter(r=>r.paid).sort((a,b)=>b.paid!.localeCompare(a.paid!)).map(drawRow)}</ul>
      {oldRows(account).some(r=>r.done)?renderLegacy?.(oldRows(account).filter(r=>r.done).map(r=>r.key)):null}
      {!rows(account).some(r=>r.paid)&&!oldRows(account).some(r=>r.done)?<p className="mb-dim">No paid advances yet.</p>:null}</div>{tools.menu}</Dialog>:null}
  </section>;
}
