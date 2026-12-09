'use client';
import {useState,useEffect,useRef} from 'react';
import {apiFetch,getApiToken} from '@/lib/api-client';
import {validateTransferCorrections,confirmTransferCorrection,type TransferCorrectionReport,type TransferCorrectionRow,type TransferCorrectionAction} from '@/lib/transfer-correction-review';
import {Card,CardHeader,CardTitle,CardDescription,CardContent} from '@/components/ui/card';
import {Button} from '@/components/ui/button';
import {Input} from '@/components/ui/input';
import {Badge} from '@/components/ui/badge';
const route='/api/v1/transactions/transfer-corrections';
export function TransferCorrectionPanel({role}:{role:'admin'|'accountant'}){
 const [report,setReport]=useState<TransferCorrectionReport|null>(null),[reference,setReference]=useState(''),[note,setNote]=useState(''),[selected,setSelected]=useState(''),[busy,setBusy]=useState(false),[notice,setNotice]=useState('');
 const session=useRef<string|null>(null),seq=useRef(0),lock=useRef(false),key=useRef<{token:string;terms:string;id:string}|null>(null);
 useEffect(()=>{const change=()=>{if(session.current!==getApiToken()){++seq.current;session.current=null;key.current=null;setReport(null);setReference('');setNote('');setSelected('');setBusy(false);setNotice('Session changed. Refresh correction history.');}};window.addEventListener('storage',change);return()=>{++seq.current;window.removeEventListener('storage',change);};},[]);
 async function run(action?:TransferCorrectionAction){
  if(lock.current)return;const token=getApiToken();if(!token||action&&token!==session.current){setReport(null);setNotice('Refresh records for the current session.');return;}
  lock.current=true;const request=++seq.current;session.current=token;setBusy(true);setReport(null);setNotice('');
  const current=()=>seq.current===request&&getApiToken()===token;
  try{const headers={Authorization:'Bearer '+token,'Content-Type':'application/json'};let outcome:{scope:string;authorization:string;record:TransferCorrectionRow}|undefined;
   if(action){const body=action.kind==='prepare'?{reference:action.reference,requestId:action.requestId,note:action.note}:{decision:action.decision,note:action.note};outcome=await apiFetch(action.kind==='prepare'?route:route+'/'+encodeURIComponent(action.id)+'/decision',{method:'POST',headers,body:JSON.stringify(body)});if(!current())return;}
   const data=validateTransferCorrections(await apiFetch<TransferCorrectionReport>(route,{headers}));if(!current())return;
   if(action){if(!outcome)throw Error();const row=confirmTransferCorrection(data,action,outcome);setNotice(row.status==='posted'?'Linked opposite movement recorded in isolated QA.':row.status==='rejected'?'Rejected without movement.':'Proposal recorded without movement.');key.current=null;setNote('');setSelected('');setReference('');}setReport(data);
  }catch{if(current())setNotice(action?'Outcome not confirmed. Refresh before retrying identical terms.':'Transfer correction history unavailable.');}
  finally{lock.current=false;if(seq.current===request)setBusy(false);}
 }
 const visible=report&&session.current===getApiToken()?report:null,chosen=visible?.rows.find(r=>r.id===selected&&r.status==='pending');
 function prepare(){const token=getApiToken(),ref=reference.trim(),n=note.trim();if(!visible||!token||!/^TRF-[A-Za-z0-9-]{1,100}$/.test(ref)||n.length<10)return;try{const terms=JSON.stringify([ref,n]);if(key.current?.token!==token||key.current.terms!==terms)key.current={token,terms,id:crypto.randomUUID()};void run({kind:'prepare',reference:ref,requestId:key.current.id,note:n});}catch{setNotice('Secure request identifier unavailable.');}}
 return <Card><CardHeader><CardTitle className="text-base">Internal transfer corrections</CardTitle><CardDescription>Source-linked return between the original recipient and sender. Staff posting is restricted to disposable QA; commercial dispute and consent policy is required. No external payout or arbitrary recipient.</CardDescription></CardHeader><CardContent className="space-y-3">
 <Button variant="outline" disabled={busy} onClick={()=>void run()}>{busy?'Checking corrections…':'Refresh transfer corrections'}</Button>{notice&&<p role="status" className="text-sm break-words">{notice}</p>}
 {visible&&<><p className="text-sm text-muted-foreground">{visible.postingEnabled?'Posting enabled only in disposable QA.':'Correction posting requires commercial accounting acceptance.'}</p>
 {role==='admin'&&<div className="rounded-lg border p-3 space-y-2"><label className="block text-sm">Original transfer reference<Input value={reference} disabled={busy} maxLength={104} onChange={e=>setReference(e.target.value)}/></label><label className="block text-sm">Correction rationale<Input value={note} maxLength={500} disabled={busy} onChange={e=>setNote(e.target.value)}/></label><Button disabled={busy||!/^TRF-[A-Za-z0-9-]{1,100}$/.test(reference.trim())||note.trim().length<10} onClick={prepare}>Prepare transfer correction</Button></div>}
 {!visible.rows.length&&<p className="text-sm text-muted-foreground">No recorded transfer corrections.</p>}
 {visible.rows.map(r=><section key={r.id} className="rounded-lg border p-3 space-y-2 break-words"><div className="flex flex-wrap justify-between gap-2"><strong>₵{(r.amountP/100).toFixed(2)} · Return to original sender</strong><Badge variant="outline">{r.status}</Badge></div><p className="text-xs break-all">Original: {r.reference} · Revision {r.revision}</p><p className="text-xs break-all">Original sender: {r.senderId} · Original recipient: {r.recipientId}</p><p className="text-sm">{r.preparationNote}</p>{r.reviewNote&&<p className="text-sm">{r.reviewNote}</p>}{r.reversalReceiptId&&<p className="text-xs break-all">Linked correction receipt: {r.reversalReceiptId}</p>}{role==='accountant'&&r.status==='pending'&&<Button size="sm" variant="outline" disabled={busy} onClick={()=>{setSelected(r.id);setNote('');}}>Select transfer correction</Button>}</section>)}
 {role==='accountant'&&chosen&&<div className="rounded-lg border p-3 space-y-2"><p className="text-sm break-all">Reviewing {chosen.reference}</p><label className="block text-sm">Independent review note<Input value={note} maxLength={500} disabled={busy} onChange={e=>setNote(e.target.value)}/></label><div className="flex flex-wrap gap-2">{visible.postingEnabled&&<Button disabled={busy||note.trim().length<10} onClick={()=>void run({kind:'decision',id:chosen.id,decision:'post',note:note.trim()})}>Post QA transfer reversal</Button>}<Button variant="outline" disabled={busy||note.trim().length<10} onClick={()=>void run({kind:'decision',id:chosen.id,decision:'rejected',note:note.trim()})}>Reject transfer correction</Button></div></div>}
 </>}</CardContent></Card>;
}
