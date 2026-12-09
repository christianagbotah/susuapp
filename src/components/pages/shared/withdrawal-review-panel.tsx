'use client';
import {useEffect,useRef,useState} from 'react';
import {apiFetch,getApiToken} from '@/lib/api-client';
import {repaymentAmount} from '@/lib/repayment-recovery';
import {validateWithdrawals,confirmWithdrawal,type WithdrawalReport,type WithdrawalAction,type WithdrawalRow} from '@/lib/withdrawal-review';
import {Button} from '@/components/ui/button';
import {Input} from '@/components/ui/input';
import {Badge} from '@/components/ui/badge';
import {Card,CardContent,CardHeader,CardTitle,CardDescription} from '@/components/ui/card';
import {Select,SelectContent,SelectItem,SelectTrigger,SelectValue} from '@/components/ui/select';
const route='/api/v1/wallets/withdrawal-reviews';
export function WithdrawalReviewPanel({role,owner}:{role:'customer'|'admin'|'accountant';owner?:string}){
 const [report,setReport]=useState<WithdrawalReport|null>(null),[amount,setAmount]=useState(''),[channel,setChannel]=useState<'momo'|'bank'>('momo'),[selected,setSelected]=useState(''),[note,setNote]=useState(''),[busy,setBusy]=useState(false),[notice,setNotice]=useState('');
 const session=useRef<string|null>(null),epoch=useRef(0),lock=useRef(false),key=useRef<{token:string;terms:string;id:string}|null>(null);
 useEffect(()=>{const change=()=>{if(session.current!==getApiToken()){++epoch.current;session.current=null;key.current=null;setReport(null);setAmount('');setNote('');setSelected('');setBusy(false);setNotice('Session changed. Refresh review history.');}};window.addEventListener('storage',change);return()=>{++epoch.current;window.removeEventListener('storage',change);};},[owner]);
 async function run(action?:WithdrawalAction){
  if(lock.current)return;const token=getApiToken();if(!token||role==='customer'&&!owner||action&&token!==session.current){setReport(null);setNotice('Refresh review history for the current session.');return;}
  lock.current=true;const request=++epoch.current;session.current=token;setBusy(true);setReport(null);setNotice('');
  const current=()=>epoch.current===request&&getApiToken()===token;
  try{
   const headers={Authorization:'Bearer '+token,'Content-Type':'application/json'};let result:{scope:string;authorization:string;record:WithdrawalRow}|undefined;
   if(action){const body=action.kind==='prepare'?{requestId:action.requestId,amountP:action.amountP,channel:action.channel}:{decision:action.decision,note:action.note};result=await apiFetch(action.kind==='prepare'?route:route+'/'+encodeURIComponent(action.id)+'/decision',{method:'POST',headers,body:JSON.stringify(body)});if(!current())return;}
   const data=validateWithdrawals(await apiFetch<WithdrawalReport>(route,{headers}),role==='customer'?owner:undefined);if(!current())return;
   if(action){if(!result)throw Error();confirmWithdrawal(data,action,result);setNotice('Review record confirmed. No funds reserved or transferred.');if(action.kind==='prepare'){key.current=null;setAmount('');}setNote('');setSelected('');}
   setReport(data);
  }catch{if(current())setNotice(action?'Outcome not confirmed. Refresh before retrying identical terms.':'Withdrawal review history unavailable.');}
  finally{lock.current=false;if(epoch.current===request)setBusy(false);}
 }
 const visible=report&&session.current===getApiToken()?report:null,chosen=visible?.rows.find(r=>r.id===selected&&r.status==='pending');
 function prepare(){const token=getApiToken(),amountP=repaymentAmount(amount);if(!visible||!token||amountP===null)return;try{const terms=JSON.stringify([channel,amountP]);if(key.current?.token!==token||key.current.terms!==terms)key.current={token,terms,id:crypto.randomUUID()};void run({kind:'prepare',requestId:key.current.id,amountP,channel});}catch{setNotice('Secure request identifier unavailable.');}}
 return <Card><CardHeader><CardTitle className="text-base">Withdrawal requests</CardTitle><CardDescription>Record a request for independent review. Only the main wallet is checked. Savings can first be released to the main wallet using the separate internal transfer workflow. No funds are reserved, debited or paid out.</CardDescription></CardHeader><CardContent className="space-y-3">
 <Button variant="outline" disabled={busy} onClick={()=>void run()}>{busy?'Checking requests…':'Refresh withdrawal requests'}</Button>{notice&&<p role="status" className="text-sm break-words">{notice}</p>}
 {visible&&<>{role==='customer'&&!visible.rows.some(r=>r.status==='pending')&&<div className="rounded-lg border p-3 space-y-2"><label className="block text-sm">Requested amount (GHS)<Input value={amount} inputMode="decimal" placeholder="0.00" disabled={busy} onChange={e=>setAmount(e.target.value)}/></label><label className="block text-sm">Preferred channel</label><Select value={channel} disabled={busy} onValueChange={v=>setChannel(v as 'momo'|'bank')}><SelectTrigger aria-label="Preferred withdrawal channel"><SelectValue/></SelectTrigger><SelectContent><SelectItem value="momo">Mobile Money</SelectItem><SelectItem value="bank">Bank transfer</SelectItem></SelectContent></Select><Button disabled={busy||repaymentAmount(amount)===null} onClick={prepare}>Request withdrawal review</Button></div>}
 {!visible.rows.length&&<p className="text-sm text-muted-foreground">No recorded withdrawal requests.</p>}
 {visible.rows.map(r=><section key={r.id} className="rounded-lg border p-3 space-y-2 break-words"><div className="flex flex-wrap justify-between gap-2"><strong>₵{(r.amountP/100).toFixed(2)} · {r.channel==='momo'?'Mobile Money':'Bank transfer'}</strong><Badge variant="outline">{r.status}</Badge></div><p className="text-xs text-muted-foreground break-all">Request {r.id} · {new Date(r.createdAt).toLocaleString()}</p>{role!=='customer'&&<p className="text-xs break-all">Customer: {r.userId}</p>}{r.reviewNote&&<p className="text-sm">{r.reviewNote}</p>}{r.status==='reviewed'&&<p className="text-xs text-muted-foreground">Reviewed only — not a payment approval or settlement.</p>}{role==='accountant'&&r.status==='pending'&&<Button size="sm" variant="outline" disabled={busy} onClick={()=>{setSelected(r.id);setNote('');}}>Select withdrawal request</Button>}</section>)}
 {role==='accountant'&&chosen&&<div className="rounded-lg border p-3 space-y-2"><p className="text-sm break-all">Reviewing {chosen.id}</p><label className="block text-sm">Independent review note<Input value={note} maxLength={500} disabled={busy} onChange={e=>setNote(e.target.value)}/></label><div className="flex flex-wrap gap-2"><Button disabled={busy||note.trim().length<5} onClick={()=>void run({kind:'decision',id:chosen.id,decision:'reviewed',note:note.trim()})}>Record reviewed</Button><Button variant="outline" disabled={busy||note.trim().length<5} onClick={()=>void run({kind:'decision',id:chosen.id,decision:'rejected',note:note.trim()})}>Reject request</Button></div></div>}
 </>}</CardContent></Card>;
}
