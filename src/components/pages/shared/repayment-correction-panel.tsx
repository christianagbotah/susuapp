'use client';
import {useState,useRef,useEffect} from 'react';
import {apiFetch,getApiToken} from '@/lib/api-client';
import {validateCorrectionReport,confirmCorrection,type CorrectionAction,type CorrectionReport} from '@/lib/repayment-correction-review';
import {Card,CardHeader,CardTitle,CardDescription,CardContent} from '@/components/ui/card';
import {Button} from '@/components/ui/button';
import {Input} from '@/components/ui/input';
import {Badge} from '@/components/ui/badge';
const money=(p:number)=>'₵'+(p/100).toFixed(2);
export function RepaymentCorrectionPanel({role}:{role:'admin'|'accountant'}){
 const [typed,setTyped]=useState(''),[loan,setLoan]=useState('');
 return <Card><CardHeader><CardTitle className="text-base">Repayment correction review</CardTitle><CardDescription>Review the exact latest repayment, restored principal and interest, outstanding balance and next contractual installment. No wallet credit, loan reopening or journal posting is authorized.</CardDescription></CardHeader><CardContent className="space-y-3"><form className="space-y-2" onSubmit={e=>{e.preventDefault();if(/^[A-Za-z0-9_-]{1,100}$/.test(typed.trim()))setLoan(typed.trim());}}><label className="block text-sm">Loan record ID<Input value={typed} maxLength={100} onChange={e=>setTyped(e.target.value)} required/></label><Button variant="outline" type="submit">Open repayment correction review</Button></form>{loan&&<CorrectionWorkbench key={role+':'+loan} role={role} loan={loan}/>}</CardContent></Card>;
}
function CorrectionWorkbench({role,loan}:{role:'admin'|'accountant';loan:string}){
 const [report,setReport]=useState<CorrectionReport|null>(null),[note,setNote]=useState(''),[selected,setSelected]=useState(''),[busy,setBusy]=useState(false),[notice,setNotice]=useState('');
 const session=useRef<string|null>(null),epoch=useRef(0),lock=useRef(false),key=useRef<{token:string;terms:string;id:string}|null>(null);
 const route='/api/v1/loans/'+encodeURIComponent(loan)+'/repayment-correction-reviews';
 useEffect(()=>{const changed=()=>{if(session.current!==getApiToken()){++epoch.current;session.current=null;key.current=null;setReport(null);setNote('');setSelected('');setBusy(false);setNotice('Session changed. Refresh the review records.');}};window.addEventListener('storage',changed);return()=>{++epoch.current;window.removeEventListener('storage',changed);};},[]);
 async function run(action?:CorrectionAction){
  if(lock.current)return;const token=getApiToken();if(!token||action&&token!==session.current){setReport(null);setNotice('Refresh this loan for the current session.');return;}
  lock.current=true;const request=++epoch.current;session.current=token;setBusy(true);setReport(null);setNotice('');
  const current=()=>epoch.current===request&&getApiToken()===token;
  try{const headers={Authorization:'Bearer '+token,'Content-Type':'application/json'};let result:{id:string;status:string;authorization:string}|undefined;
   if(action){const body=action.kind==='prepare'?{requestId:action.requestId,receiptId:action.receiptId,sourceHash:action.sourceHash,note:action.note}:{decision:action.decision,note:action.note};result=await apiFetch(action.kind==='prepare'?route:route+'/'+encodeURIComponent(action.id)+'/decision',{method:'POST',headers,body:JSON.stringify(body)});if(!current())return;}
   const data=validateCorrectionReport(await apiFetch<CorrectionReport>(route,{headers}),loan);if(!current())return;
   if(action){if(!result)throw Error();confirmCorrection(data,action,result);setNotice('Review evidence recorded. No loan or wallet balance changed.');key.current=null;setNote('');setSelected('');}
   setReport(data);
  }catch{if(current())setNotice(action?'Outcome not confirmed. Refresh and retry only the original terms.':'Repayment correction evidence unavailable.');}
  finally{lock.current=false;if(epoch.current===request)setBusy(false);}
 }
 const visible=report&&session.current===getApiToken()?report:null,s=visible?.source,latest=visible?.rows[0],chosen=visible?.rows.find(r=>r.id===selected&&r.status==='pending');
 const canPrepare=!!s&&(!latest||latest.status==='rejected'||latest.status==='reviewed'&&latest.sourceHash!==s.sourceHash)&&visible!.rows.length<100;
 const valid=!!s&&note.trim().length>=10;
 function prepare(){const token=getApiToken();if(!token||!s||!canPrepare||!valid)return;try{const revision=(latest?.revision??0)+1,terms=JSON.stringify([s.receiptId,s.sourceHash,note.trim(),revision]);if(key.current?.token!==token||key.current.terms!==terms)key.current={token,terms,id:crypto.randomUUID()};void run({kind:'prepare',requestId:key.current.id,receiptId:s.receiptId,sourceHash:s.sourceHash,note:note.trim(),revision});}catch{setNotice('Secure request identifier unavailable.');}}
 return <div className="space-y-3"><p className="text-xs break-all text-muted-foreground">Loan ID: {loan}</p><Button variant="outline" disabled={busy} onClick={()=>void run()}>{busy?'Checking evidence…':'Refresh repayment correction evidence'}</Button>{notice&&<p role="status" className="text-sm break-words">{notice}</p>}
 {visible&&<>{s?<div className="grid gap-2 sm:grid-cols-2"><div className="rounded border p-3"><p className="text-xs text-muted-foreground">Latest repayment</p><strong>{money(s.amountP)}</strong><p className="text-xs break-all">{s.reference}</p></div><div className="rounded border p-3"><p className="text-xs text-muted-foreground">Proposed restored outstanding balance</p><strong>{money(s.restoredRemainingP)}</strong></div><p className="text-sm sm:col-span-2">Principal restored: {money(s.principalP)} · Interest restored: {money(s.interestP)}</p><p className="text-sm sm:col-span-2">Proposed status: {s.restoredStatus} (currently {s.loanStatus}) · Next due: {s.restoredNextDueDate}</p></div>:<p className="text-sm text-muted-foreground">No current reconciled latest repayment. Historical records only.</p>}
 {role==='admin'&&canPrepare&&<div className="space-y-2 rounded border p-3"><label className="block text-sm">Substantive rationale<Input value={note} maxLength={500} disabled={busy} onChange={e=>setNote(e.target.value)}/></label><Button disabled={busy||!valid} onClick={prepare}>Record repayment correction proposal</Button></div>}
 {!visible.rows.length&&<p className="text-sm text-muted-foreground">No recorded repayment correction reviews.</p>}
 {visible.rows.map(r=><section key={r.id} className="rounded border p-3 space-y-2 break-words"><div className="flex flex-wrap justify-between gap-2"><strong className="text-sm">Repayment correction · Revision {r.revision}</strong><Badge variant="outline">{r.status}</Badge></div><p className="text-xs break-all">{r.reference}</p><p className="text-sm">Proposed restoration: {money(r.amountP)} · New outstanding if posted: {money(r.restoredRemainingP)}</p><p className="text-sm">Principal: {money(r.principalP)} · Interest: {money(r.interestP)} · Next due: {r.restoredNextDueDate}</p><p className="text-xs text-muted-foreground">{r.sourceCurrent?'Current source':'Historical or stale source'} · {new Date(r.createdAt).toLocaleString()}</p><p className="text-sm">{r.preparationNote}</p>{r.reviewNote&&<p className="text-sm">{r.reviewNote}</p>}{role==='accountant'&&r.status==='pending'&&<Button variant="outline" size="sm" disabled={busy} onClick={()=>{setSelected(r.id);setNote('');}}>Select repayment correction</Button>}</section>)}
 {role==='accountant'&&chosen&&<div className="rounded border p-3 space-y-2"><label className="block text-sm">Independent review note<Input value={note} maxLength={500} disabled={busy} onChange={e=>setNote(e.target.value)}/></label><div className="flex flex-wrap gap-2"><Button disabled={busy||!chosen.sourceCurrent||note.trim().length<10} onClick={()=>void run({kind:'decision',id:chosen.id,decision:'reviewed',note:note.trim()})}>Record reviewed</Button><Button variant="outline" disabled={busy||note.trim().length<10} onClick={()=>void run({kind:'decision',id:chosen.id,decision:'rejected',note:note.trim()})}>Reject proposal</Button></div></div>}
 </>}</div>;
}
