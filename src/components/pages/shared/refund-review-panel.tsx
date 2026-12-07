'use client';
import {useRef,useState,useEffect} from 'react';
import {apiFetch,getApiToken} from '@/lib/api-client';
import {refundAmountP,refundReasons,validateRefundSnapshot,confirmRefundAction,type RefundSnapshot,type RefundAction} from '@/lib/refund-review';
import {Card,CardContent,CardDescription,CardHeader,CardTitle} from '@/components/ui/card';
import {Button} from '@/components/ui/button';
import {Input} from '@/components/ui/input';
import {Label} from '@/components/ui/label';
import {Select,SelectContent,SelectItem,SelectTrigger,SelectValue} from '@/components/ui/select';
import {Badge} from '@/components/ui/badge';
const route='/api/v1/integrations/payments/refund-reviews';
export function RefundReviewPanel({role}:{role:'admin'|'accountant'}){
 const [data,setData]=useState<RefundSnapshot|null>(null),[busy,setBusy]=useState(false),[notice,setNotice]=useState(''),[reference,setReference]=useState(''),[amount,setAmount]=useState(''),[reason,setReason]=useState('customer_request');
 const key=useRef<{terms:string;id:string;token:string}|null>(null),lock=useRef(false),seq=useRef(0),session=useRef<string|null>(null);
 useEffect(()=>{const changed=()=>{if(session.current!==getApiToken()){++seq.current;session.current=null;setData(null);key.current=null;setBusy(false);setNotice('Account session changed. Refresh recorded history.');}};window.addEventListener('storage',changed);return()=>{++seq.current;window.removeEventListener('storage',changed);};},[]);
 async function run(action?:RefundAction){
  if(lock.current)return;const token=getApiToken();if(!token||action&&token!==session.current){setData(null);setNotice('Refresh recorded history for the current account before making changes.');return;}lock.current=true;const request=++seq.current;session.current=token;setBusy(true);setNotice('');setData(null);
  try{
   if(!token)throw Error('Sign in again');
   const headers={Authorization:'Bearer '+token,'Content-Type':'application/json'};
   let outcome:{authorization:string;status:string;id:string}|undefined;
   if(action){const {kind,...terms}=action;const path=kind==='prepare'?route:route+'/'+encodeURIComponent(action.id)+'/decision';const body=kind==='prepare'?terms:{decision:action.decision};outcome=await apiFetch(path,{method:'POST',headers,body:JSON.stringify(body)});if(seq.current!==request||getApiToken()!==token)return;}
   const r=validateRefundSnapshot(await apiFetch<RefundSnapshot>(route,{headers}));
   if(seq.current!==request||getApiToken()!==token)return;if(action){if(!outcome)throw Error('Missing outcome');confirmRefundAction(r,action,outcome);}session.current=token;setData(r);if(action)setNotice('Review record confirmed. No payment or wallet movement authorized.');
  }catch{if(seq.current===request){session.current=null;setNotice(action?'Review outcome unavailable. Refresh records before retrying identical terms.':'Refund review history unavailable.');}}
  finally{lock.current=false;if(seq.current===request)setBusy(false);}
 }
 function prepare(){try{const token=getApiToken();if(!token||token!==session.current||!data)throw Error('Refresh recorded history first');const ref=reference.trim().toUpperCase();if(!/^[A-Z0-9-]{8,48}$/.test(ref))throw Error('Enter a recorded payment reference');const amountP=refundAmountP(amount);const terms=JSON.stringify([ref,amountP,reason]);if(key.current?.terms!==terms||key.current.token!==token)key.current={terms,id:crypto.randomUUID(),token};void run({kind:'prepare',reference:ref,amountP,reasonCode:reason,requestId:key.current.id});}catch(e){setNotice(e instanceof Error?e.message:'Invalid refund proposal');}}
 const visible=data&&session.current===getApiToken()?data:null;
 return <Card><CardHeader><CardTitle className="text-base">Refund review workbench</CardTitle><CardDescription>Recorded full or partial refund proposals. Independent review does not authorize a provider refund, wallet debit or journal entry.</CardDescription></CardHeader><CardContent className="space-y-4">
 {role==='admin'&&<div className="grid gap-3 rounded-lg border p-3"><div className="space-y-1"><Label htmlFor="refund-ref">Original payment reference</Label><Input id="refund-ref" value={reference} onChange={e=>setReference(e.target.value)} disabled={busy} maxLength={48}/></div><div className="space-y-1"><Label htmlFor="refund-amount">Proposed refund (GHS)</Label><Input id="refund-amount" value={amount} onChange={e=>setAmount(e.target.value)} disabled={busy} inputMode="decimal" placeholder="0.00"/></div><div className="space-y-1"><Label>Reason</Label><Select value={reason} onValueChange={setReason} disabled={busy}><SelectTrigger><SelectValue/></SelectTrigger><SelectContent>{refundReasons.map(([v,l])=><SelectItem key={v} value={v}>{l}</SelectItem>)}</SelectContent></Select></div><Button disabled={busy||!visible} onClick={prepare}>Record refund proposal</Button></div>}
 <Button variant="outline" disabled={busy} onClick={()=>void run()}>{busy?'Checking records…':'Refresh refund reviews'}</Button>{notice&&<p role="status" className="text-sm text-muted-foreground">{notice}</p>}
 {visible&&<div className="space-y-3">{!visible.rows.length&&<p className="text-sm text-muted-foreground">No refund proposals recorded.</p>}{visible.rows.map(r=><section key={r.id} className="rounded-lg border p-3 space-y-2 break-words"><div className="flex flex-wrap justify-between gap-2"><strong>₵{(r.amountP/100).toFixed(2)}</strong><Badge variant="outline">{r.status}</Badge></div><p className="text-sm">{r.paymentIntent.reference} · {r.paymentIntent.provider} · {r.paymentIntent.mode==='sandbox'?'Sandbox record':'Live-mode record'}</p><p className="text-xs text-muted-foreground">{refundReasons.find(([v])=>v===r.reasonCode)?.[1]} · {new Date(r.createdAt).toLocaleString()}</p>{role==='accountant'&&r.status==='pending'&&<div className="flex flex-wrap gap-2"><Button size="sm" variant="outline" disabled={busy} onClick={()=>void run({kind:'decision',id:r.id,decision:'reviewed'})}>Record reviewed</Button><Button size="sm" variant="outline" disabled={busy} onClick={()=>void run({kind:'decision',id:r.id,decision:'rejected'})}>Reject evidence</Button></div>}</section>)}</div>}
 </CardContent></Card>;
}
