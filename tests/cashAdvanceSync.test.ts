import assert from 'node:assert/strict';
import {test} from 'node:test';
import {cashProviderKey,cashProviders,setCashAged,setCashAvailable} from '../lib/cashAdvances';
import {findingPaymentDues,loadFindings} from '../lib/finFindings';
const memory=new Map<string,string>();
Object.assign(globalThis,{window:{dispatchEvent:()=>true},CustomEvent:class{constructor(public type:string){}},localStorage:{getItem:(k:string)=>memory.get(k)??null,setItem:(k:string,v:string)=>memory.set(k,v)}});

test('what a source will lend is kept on its provider record with the day, and can be cleared',()=>{
  memory.clear();
  const src=cashProviders(loadFindings()).find(p=>p.key===cashProviderKey('Dave'))!;
  setCashAvailable(src,80,'2026-12-31');
  let p=cashProviders(loadFindings()).find(x=>x.key===src.key)!;
  assert.equal(p.available,80);assert.equal(p.availableOn,'2026-12-31');assert.equal(p.removed,false);
  setCashAvailable(p,null,'2026-12-31');
  p=cashProviders(loadFindings()).find(x=>x.key===src.key)!;
  assert.equal(p.available,undefined);
  assert.throws(()=>setCashAvailable(p,-5,'2026-12-31'));
  assert.ok(cashProviders(loadFindings()).some(x=>x.name==='FloatMe'),'FloatMe is a known source');
});

test('marking an old advance line aged is a flag on its own key; it adds no payment, so nothing becomes due or overdue',()=>{
  memory.clear();
  setCashAged('Sheet:2:2','Brigit',true);
  assert.equal(loadFindings()['Sheet:2:2'].aged,true);
  assert.equal(findingPaymentDues(loadFindings(),new Set(),new Date('2026-12-31T12:00:00'),365000,365000,true).length,0);
  setCashAged('Sheet:2:2','Brigit',false);
  assert.equal(JSON.parse(JSON.stringify(loadFindings()))['Sheet:2:2'].aged,undefined,'Not aged puts it back');
});
