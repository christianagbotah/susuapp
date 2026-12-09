'use client';
import {useState,useEffect,useRef} from 'react';
import {apiFetch,getApiToken} from '@/lib/api-client';
import {validateCashCorrections,confirmCashCorrection,type CashCorrectionReport,type CashCorrectionRow,type CashCorrectionAction} from '@/lib/cash-correction-review';
import {Card,CardHeader,CardTitle,CardDescription,CardContent} from '@/components/ui/card';
import {Button} from '@/components/ui/button';
import {Input} from '@/components/ui/input';
import {Badge} from '@/components/ui/badge';
const route='/api/v1/cash-collection-corrections';
export function CashCorrectionPanel({role}:{role:'branch_manager'|'accountant'}){
 const [report,setReport]=useState<CashCorrectionReport|null>(null),[reference,setReference]=useState(''),[note,setNote]=useState(''),[selected,setSelected]=useState(''),[busy,setBusy]=useState(false),[notice,setNotice]=useState('');
 const session=useRef<string|null>(null),seq=useRef(0),lock=useRef(false),key=useRef<{token:string;terms:string;id:string}|null>(null);
 useEffect(()=>{const change=()=>{if(session.current!==getApiToken()){++seq.current;session.current=null;key.current=null;setReport(null);setReference('');setNote('');setSelected('');setBusy(false);setNotice('Session changed. Refresh correction history.');}};window.addEventListener('storage',change);return()=>{++seq.current;window.removeEventListener('storage',change);};},[]);
 async function run(action?:CashCorrectionAction){
  if(lock.current)return;const token=getApiToken();if(!token||action&&token!==session.current){setReport(null);setNotice('Refresh records for the current session.');return;}
  lock.current=true;const request=++seq.current;session.current=token;setBusy(true);setReport(null);setNotice('');
  const current=()=>seq.current===request&&getApiToken()===token;
  try{const headers={Authorization:'Bearer '+token,'Content-Type':'application/json'};let outcome:{scope:string;authorization:string;physicalCustody:string;record:CashCorrectionRow}|undefined;
   if(action){const body=action.kind==='prepare'?{reference:action.reference,requestId:action.requestId,note:action.note}:{decision:action.decision,note:action.note};outcome=await apiFetch(action.kind==='prepare'?route:route+'/'+encodeURIComponent(action.id)+'/decision',{method:'POST',headers,body:JSON.stringify(body)});if(!current())return;}
   const data=validateCashCorrections(await apiFetch<CashCorrectionReport>(route,{headers}));if(!current())return;
   if(action){if(!outcome)throw Error();const row=confirmCashCorrection(data,action,outcome);setNotice(row.status==='posted'?'Synthetic reversal recorded. Physical cash return remains unverified.':row.status==='rejected'?'Rejected without movement.':'Proposal recorded without movement.');key.current=null;setNote('');setSelected('');setReference('');}setReport(data);
  }catch{if(current())setNotice(action?'Outcome not confirmed. Refresh before retrying identical terms.':'Cash correction history unavailable.');}
  finally{lock.current=false;if(seq.current===request)setBusy(false);}
 }
 const visible=report&&session.current===getApiToken()?report:null,chosen=visible?.rows.find(r=>r.id===selected&&r.status==='pending');
 function prepare(){const token=getApiToken(),ref=reference.trim(),n=note.trim();if(!visible||!token||!/^COL-[A-Za-z0-9-]{1,100}$/.test(ref)||n.length<10)return;try{const terms=JSON.stringify([ref,n]);if(key.current?.token!==token||key.current.terms!==terms)key.current={token,terms,id:crypto.randomUUID()};void run({kind:'prepare',reference:ref,requestId:key.current.id,note:n});}catch{setNotice('Secure request identifier unavailable.');}}
 return <Card><CardHeader><CardTitle className="text-base">Cash collection corrections</CardTitle><CardDescription>Source-linked cash-credit correction. No actual cash return is verified. Posted synthetic corrections prevent affected drawer and intake comparisons from being certified.</CardDescription></CardHeader><CardContent className="space-y-3">
 <Button variant="outline" disabled={busy} onClick={()=>void run()}>{busy?'Checking corrections…':'Refresh cash corrections'}</Button>{notice&&<p role="status" className="text-sm break-words">{notice}</p>}
 {visible&&<><p className="text-sm text-muted-foreground">{visible.postingEnabled?'Posting enabled only in disposable QA.':'Correction posting requires commercial accounting acceptance.'}</p>
 {role==='branch_manager'&&<div className="rounded-lg border p-3 space-y-2"><label className="block text-sm">Original cash collection reference<Input value={reference} disabled={busy} maxLength={104} onChange={e=>setReference(e.target.value)}/></label><label className="block text-sm">Correction rationale<Input value={note} maxLength={500} disabled={busy} onChange={e=>setNote(e.target.value)}/></label><Button disabled={busy||!/^COL-[A-Za-z0-9-]{1,100}$/.test(reference.trim())||note.trim().length<10} onClick={prepare}>Prepare cash correction</Button></div>}
 {!visible.rows.length&&<p className="text-sm text-muted-foreground">No recorded cash corrections.</p>}
 {visible.rows.map(r=><section key={r.id} className="rounded-lg border p-3 space-y-2 break-words"><div className="flex flex-wrap justify-between gap-2"><strong>₵{(r.amountP/100).toFixed(2)} · Cash intake correction</strong><Badge variant="outline">{r.status}</Badge></div><p className="text-xs break-all">Original: {r.reference} · Revision {r.revision}</p><p className="text-xs break-all">Branch: {r.branch} · Customer: {r.customerId}</p><p className="text-sm">{r.preparationNote}</p>{r.reviewNote&&<p className="text-sm">{r.reviewNote}</p>}{r.journalEntryNo&&<p className="text-xs break-all">Synthetic reversal journal: {r.journalEntryNo} · Physical custody unverified.</p>}{role==='accountant'&&r.status==='pending'&&<Button size="sm" variant="outline" disabled={busy} onClick={()=>{setSelected(r.id);setNote('');}}>Select cash correction</Button>}</section>)}
 {role==='accountant'&&chosen&&<div className="rounded-lg border p-3 space-y-2"><p className="text-sm break-all">Reviewing {chosen.reference}</p><label className="block text-sm">Independent review note<Input value={note} maxLength={500} disabled={busy} onChange={e=>setNote(e.target.value)}/></label><div className="flex flex-wrap gap-2">{visible.postingEnabled&&<Button disabled={busy||note.trim().length<10} onClick={()=>void run({kind:'decision',id:chosen.id,decision:'post_synthetic',note:note.trim()})}>Post synthetic QA reversal</Button>}<Button variant="outline" disabled={busy||note.trim().length<10} onClick={()=>void run({kind:'decision',id:chosen.id,decision:'rejected',note:note.trim()})}>Reject cash correction</Button></div></div>}
 </>}</CardContent></Card>;
}
