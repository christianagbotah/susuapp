'use client';
import {useEffect,useRef,useState} from 'react';
import {apiFetch,getApiToken} from '@/lib/api-client';
import {validateCorrections,correctionSnapshot,confirmCorrection,type CorrectionReport,type CorrectionRow,type CorrectionAction} from '@/lib/manual-correction';
import {Button} from '@/components/ui/button';
import {Input} from '@/components/ui/input';
import {Badge} from '@/components/ui/badge';
import {Card,CardContent,CardHeader,CardTitle,CardDescription} from '@/components/ui/card';
const route='/api/v1/accounting/manual-corrections';
export function ManualCorrectionPanel({role}:{role:'admin'|'accountant'}){
 const [report,setReport]=useState<CorrectionReport|null>(null),[entry,setEntry]=useState(''),[note,setNote]=useState(''),[selected,setSelected]=useState(''),[busy,setBusy]=useState(false),[notice,setNotice]=useState('');
 const lock=useRef(false),epoch=useRef(0),active=useRef(true),session=useRef<string|null>(null),key=useRef<{token:string;terms:string;requestId:string}|null>(null);
 useEffect(()=>{active.current=true;const changed=()=>{if(session.current!==getApiToken()){++epoch.current;session.current=null;key.current=null;setReport(null);setSelected('');setEntry('');setNote('');setBusy(false);setNotice('Account changed. Refresh correction history.');}};window.addEventListener('storage',changed);return()=>{active.current=false;++epoch.current;window.removeEventListener('storage',changed);};},[]);
 async function run(action?:CorrectionAction){
  if(lock.current)return;const token=getApiToken();if(!token||action&&token!==session.current){setNotice('Refresh correction history for the current account.');setReport(null);return;}
  lock.current=true;const request=++epoch.current;session.current=token;setBusy(true);setReport(null);setNotice('');
  const current=()=>active.current&&request===epoch.current&&token===getApiToken();
  try{const headers={Authorization:'Bearer '+token,'Content-Type':'application/json'};
   let result:{scope:string;authorization:string;record:CorrectionRow}|undefined;
   if(action){const path=action.kind==='prepare'?route:route+'/'+encodeURIComponent(action.id)+'/decision';const body=action.kind==='prepare'?{entryNo:action.entryNo,requestId:action.requestId,note:action.note}:{decision:action.decision,note:action.note};result=await apiFetch<typeof result>(path,{method:'POST',headers,body:JSON.stringify(body)});if(!current())return;}
   const data=validateCorrections(await apiFetch<CorrectionReport>(route,{headers}));if(!current())return;
   if(action){if(!result)throw Error();const row=confirmCorrection(data,action,result);if(action.kind==='prepare'){key.current=null;setEntry('');}setNote('');setSelected('');setNotice(row.status==='posted'?'Exact reversal posted in the isolated QA fixture.':row.status==='rejected'?'Correction rejected. No journal posting.':'Correction proposal recorded. No journal posting.');}
   setReport(data);
  }catch{if(current())setNotice(action?'Outcome unavailable. Refresh recorded history before retrying identical terms.':'Correction history unavailable.');}
  finally{lock.current=false;if(active.current&&request===epoch.current)setBusy(false);}
 }
 function prepare(){const token=getApiToken(),entryNo=entry.trim(),n=note.trim();if(!token||token!==session.current||!report||!/^JV-[A-Za-z0-9-]{1,100}$/.test(entryNo)||n.length<5)return;try{const terms=JSON.stringify([entryNo,n]);if(!key.current||key.current.token!==token||key.current.terms!==terms)key.current={token,terms,requestId:crypto.randomUUID()};void run({kind:'prepare',entryNo,requestId:key.current.requestId,note:n});}catch{setNotice('Secure request identifier unavailable.');}}
 const visible=report&&session.current===getApiToken()?report:null,chosen=visible?.rows.find(r=>r.id===selected&&r.status==='draft');
 return <Card><CardHeader><CardTitle className="text-base">Manual journal correction</CardTitle><CardDescription>Source-linked reversal of eligible equipment and retained earnings manual entries. Cash, wallet, loan, savings and payroll controls require separate domain corrections.</CardDescription></CardHeader><CardContent className="space-y-3">
 <Button variant="outline" disabled={busy} onClick={()=>void run()}>{busy?'Checking corrections…':'Refresh manual corrections'}</Button>{notice&&<p role="status" className="text-sm break-words">{notice}</p>}
 {visible&&<><p className="text-sm text-muted-foreground">{visible.postingEnabled?'Posting enabled only in disposable QA.':'Posting remains disabled pending commercial accounting acceptance.'}</p>
 {role==='admin'&&<div className="rounded border p-3 space-y-2"><label className="block text-sm">Original journal reference<Input value={entry} maxLength={103} disabled={busy} onChange={e=>setEntry(e.target.value)}/></label><label className="block text-sm">Reason for reversal<Input value={note} maxLength={500} disabled={busy} onChange={e=>setNote(e.target.value)}/></label><Button disabled={busy||!/^JV-[A-Za-z0-9-]{1,100}$/.test(entry.trim())||note.trim().length<5} onClick={prepare}>Prepare manual correction</Button></div>}
 {!visible.rows.length&&<p className="text-sm text-muted-foreground">No recorded manual corrections.</p>}
 {visible.rows.map(r=>{const s=correctionSnapshot(r);return <section key={r.id} className="rounded border p-3 space-y-2 break-words"><div className="flex flex-wrap justify-between gap-2"><strong className="text-sm break-all">{r.entryNo} · Revision {r.revision}</strong><Badge variant="outline">{r.status}</Badge></div><p className="text-sm">{r.preparationNote}</p><p className="text-xs text-muted-foreground">{s.memo} · Original {s.date.slice(0,10)}</p><div className="space-y-1">{s.lines.map(l=><div key={l.id} className="text-xs rounded bg-muted/40 p-2">{l.account} · Reversal Dr ₵{(l.creditP/100).toFixed(2)} / Cr ₵{(l.debitP/100).toFixed(2)}</div>)}</div>{r.reviewNote&&<p className="text-sm">{r.reviewNote}</p>}{r.postedEntryNo&&<p className="text-xs break-all">Posted journal: {r.postedEntryNo}</p>}{role==='accountant'&&r.status==='draft'&&<Button size="sm" variant="outline" disabled={busy} onClick={()=>{setSelected(r.id);setNote('');}}>Select manual correction</Button>}</section>})}
 {role==='accountant'&&chosen&&<div className="rounded border p-3 space-y-2"><p className="text-sm break-all">Reviewing {chosen.entryNo}</p><label className="block text-sm">Independent review note<Input value={note} maxLength={500} disabled={busy} onChange={e=>setNote(e.target.value)}/></label><div className="flex flex-wrap gap-2">{visible.postingEnabled&&<Button disabled={busy||note.trim().length<5} onClick={()=>void run({kind:'decision',id:chosen.id,decision:'post',note:note.trim()})}>Post QA reversal</Button>}<Button variant="outline" disabled={busy||note.trim().length<5} onClick={()=>void run({kind:'decision',id:chosen.id,decision:'rejected',note:note.trim()})}>Reject manual correction</Button></div></div>}
 </>}</CardContent></Card>;
}
