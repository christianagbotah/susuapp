'use client';
import {useEffect,useRef,useState} from 'react';
import {apiFetch,getApiToken} from '@/lib/api-client';
import {validatePayoutReviews,type PayoutReviews} from '@/lib/external-loan-payout-review';
import {Card,CardContent,CardHeader,CardTitle,CardDescription} from '@/components/ui/card';
import {Button} from '@/components/ui/button';
import {Input} from '@/components/ui/input';
import {Label} from '@/components/ui/label';
import {Badge} from '@/components/ui/badge';
import {Select,SelectTrigger,SelectContent,SelectValue,SelectItem} from '@/components/ui/select';
type Role='admin'|'accountant';
export function ExternalPayoutReviewPanel({role,loanId}:{role:Role;loanId?:string}){
 const [typed,setTyped]=useState(''),[selected,setSelected]=useState(loanId??'');
 const id=loanId??selected;
 return <Card><CardHeader><CardTitle className="text-base">External loan payout review</CardTitle><CardDescription>Review the server-calculated approved net amount before any future external payout. This is evidence only, not payment authorization.</CardDescription></CardHeader><CardContent className="space-y-3">
 {!loanId&&<form className="space-y-2" onSubmit={e=>{e.preventDefault();const v=typed.trim();if(/^[A-Za-z0-9_-]{1,100}$/.test(v))setSelected(v);}}><Label htmlFor="external-loan-id">Loan record ID</Label><div className="flex flex-wrap gap-2"><Input className="flex-1 min-w-0" id="external-loan-id" value={typed} maxLength={100} onChange={e=>setTyped(e.target.value)} required/><Button type="submit" variant="outline">Open loan reviews</Button></div></form>}
 {id&&<ReviewForLoan key={role+':'+id} role={role} id={id}/>}
 </CardContent></Card>;
}
function ReviewForLoan({role,id}:{role:Role;id:string}){
 const [report,setReport]=useState<PayoutReviews|null>(null),[busy,setBusy]=useState(false),[notice,setNotice]=useState(''),[channel,setChannel]=useState<'momo'|'bank'>('momo');
 const ref=useRef<{channel:string;requestId:string;token:string}|null>(null),session=useRef<string|null>(null),active=useRef(true),lock=useRef(false);
 const route='/api/v1/loans/'+encodeURIComponent(id)+'/external-payout-reviews';
 useEffect(()=>{active.current=true;const clear=()=>{session.current=null;ref.current=null;setReport(null);};window.addEventListener('storage',clear);return()=>{active.current=false;window.removeEventListener('storage',clear);};},[]);
 async function load(action?:{path:string;body:unknown}){
  if(lock.current)return;lock.current=true;setBusy(true);setNotice('');setReport(null);const token=getApiToken();
  try{if(!token)throw Error();const headers={Authorization:'Bearer '+token,'Content-Type':'application/json'};
   if(action){const result=await apiFetch<{id:string;status:string;authorization:string}>(action.path,{method:'POST',headers,body:JSON.stringify(action.body)});if(result.authorization!=='not_authorized'||typeof result.id!=='string'||!result.id||!['pending','reviewed','rejected'].includes(result.status))throw Error();}
   const data=validatePayoutReviews(await apiFetch<PayoutReviews>(route,{headers}),id);
   if(!active.current||token!==getApiToken())return;session.current=token;setReport(data);if(action)setNotice('Review record confirmed. No payout or journal posting authorized.');
  }catch{if(active.current&&token===getApiToken()){session.current=null;setNotice(action?'Review outcome unconfirmed. Refresh before retrying the same request.':'Review history unavailable.');}}finally{lock.current=false;if(active.current)setBusy(false);}
 }
 function prepare(){const token=getApiToken();if(!token||token!==session.current)return;try{if(!ref.current||ref.current.channel!==channel||ref.current.token!==token)ref.current={channel,requestId:crypto.randomUUID(),token};void load({path:route,body:{channel,requestId:ref.current.requestId}});}catch{setNotice('Secure request identifier unavailable.');}}
 const visible=report&&session.current===getApiToken()?report:null;
 const latest=visible?.rows[0];
 return <div className="space-y-3"><p className="text-xs text-muted-foreground break-all">Loan ID: {id}</p><Button variant="outline" disabled={busy} onClick={()=>void load()}>{busy?'Checking…':'Refresh review history'}</Button>
 {notice&&<p role="status" className="text-sm">{notice}</p>}
 {visible&&<><p className="text-xs text-muted-foreground">Recorded loan status: {visible.loanStatus}</p>{role==='admin'&&visible.loanStatus==='approved'&&(!latest||latest.status==='rejected')&&<div className="space-y-2 rounded-lg border p-3"><Label>Proposed payout channel</Label><Select value={channel} onValueChange={v=>setChannel(v as 'momo'|'bank')} disabled={busy}><SelectTrigger><SelectValue/></SelectTrigger><SelectContent><SelectItem value="momo">Mobile Money</SelectItem><SelectItem value="bank">Bank transfer</SelectItem></SelectContent></Select><p className="text-xs text-muted-foreground">Net amount is derived from the approved contract. No destination details or money are submitted.</p><Button disabled={busy} onClick={prepare}>Record payout proposal</Button></div>}
 {!visible.rows.length&&<p className="text-sm text-muted-foreground">No recorded payout reviews.</p>}{visible.rows.map(r=><section key={r.id} className="rounded-lg border p-3 space-y-2 break-words"><div className="flex flex-wrap justify-between gap-2"><strong>₵{(r.amountP/100).toFixed(2)}</strong><Badge variant="outline">{r.status}</Badge></div><p className="text-xs">Revision {r.revision} · {r.channel==='momo'?'Mobile Money':'Bank transfer'}</p><p className="text-xs text-muted-foreground">{r.sourceCurrent?'Current source evidence':'Historical or stale source evidence'} · {new Date(r.createdAt).toLocaleString()}</p>{r.independentReview&&<p className="text-xs">Independent decision recorded</p>}{role==='accountant'&&r.status==='pending'&&<div className="flex flex-wrap gap-2"><Button size="sm" variant="outline" disabled={busy||!r.sourceCurrent} onClick={()=>void load({path:route+'/'+encodeURIComponent(r.id)+'/decision',body:{decision:'reviewed'}})}>Record reviewed</Button><Button size="sm" variant="outline" disabled={busy} onClick={()=>void load({path:route+'/'+encodeURIComponent(r.id)+'/decision',body:{decision:'rejected'}})}>Reject evidence</Button></div>}</section>)}</>}
 </div>;
}
