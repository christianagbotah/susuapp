'use client';
import {useRef,useState} from 'react';
import {apiFetch} from '@/lib/api-client';
import {formatGHS,formatDate} from '@/lib/formatters';
import {parseAccrualHistory,type AccrualHistory} from '@/lib/payroll-accrual-history';
import {Button} from '@/components/ui/button';
import {Badge} from '@/components/ui/badge';

export function PayrollAccrualHistory({runId}:{runId:string}){
 const [history,setHistory]=useState<AccrualHistory|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const lock=useRef(false);
 async function load(){
  if(lock.current)return;
  lock.current=true;setBusy(true);setHistory(null);setError('');
  try{setHistory(parseAccrualHistory(await apiFetch<unknown>('/api/v1/payroll/runs/'+encodeURIComponent(runId)+'/accrual-postings'),runId));}
  catch{setError('Posting history could not be verified. No posting or payment is assumed.');}
  finally{lock.current=false;setBusy(false);}
 }
 return <section className="rounded-lg border p-3 space-y-3 min-w-0">
  <h4 className="font-semibold">Accrual approval and posting history</h4>
  <p className="text-sm text-muted-foreground">Recorded approval and journal references only. An accrual recognizes expenses and liabilities; it does not pay salaries, taxes or pensions.</p>
  <Button variant="outline" className="min-h-[44px] touch-manipulation" disabled={busy} onClick={()=>void load()}>{busy?'Checking…':'View posting history'}</Button>
  {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
  {history&&<>
    <p className="text-sm text-muted-foreground">{history.enabled?'Isolated synthetic acceptance mode only.':'Posting is disabled in this environment.'} Salary and statutory settlement are not authorized.</p>
    {!history.records.length&&<p className="text-sm">No recorded accrual posting proposals.</p>}
    {history.records.map(r=><div key={r.id} className="rounded-md border p-3 space-y-1 text-sm break-words">
      <div className="flex flex-wrap justify-between gap-2"><p className="font-medium">{r.period} · Revision {r.revision}</p><Badge variant="outline">{r.status==='posted'?'Recorded journal':r.status==='pending'?'Awaiting independent review':'Rejected'}</Badge></div>
      <p>Accrual total: <strong>{formatGHS(r.totalP/100)}</strong></p>
      <p>Prepared: {formatDate(r.createdAt)}</p><p>{r.note}</p>
      {r.reviewedAt&&<p>Reviewed: {formatDate(r.reviewedAt)} · {r.reviewNote}</p>}
      {r.journalEntryNo&&<p>Recorded journal reference: {r.journalEntryNo}</p>}
    </div>)}
  </>}
 </section>;
}
