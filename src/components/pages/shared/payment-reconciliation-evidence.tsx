'use client';
import {useRef,useState} from 'react';
import {apiFetch,getApiToken} from '@/lib/api-client';
import {Card,CardHeader,CardTitle,CardDescription,CardContent} from '@/components/ui/card';
import {Button} from '@/components/ui/button';
import {validatePaymentEvidence,type PaymentEvidence} from '@/lib/payment-reconciliation-evidence';
export function PaymentReconciliationEvidence(){
 const [snapshot,setSnapshot]=useState<PaymentEvidence|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const lock=useRef(false),owner=useRef<string|null>(null);
 async function refresh(){
  if(lock.current)return;
  setSnapshot(null);setError('');const token=getApiToken();
  if(!token){setError('Sign in to request recorded payment evidence.');return;}
  lock.current=true;setBusy(true);
  try{const r=validatePaymentEvidence(await apiFetch<PaymentEvidence>('/api/v1/integrations/payments/reconciliation-evidence',{headers:{Authorization:'Bearer '+token}}));if(getApiToken()!==token)throw Error();owner.current=token;setSnapshot(r);}
  catch{setError('Complete payment evidence is unavailable. No example or partial totals have been substituted.');}
  finally{lock.current=false;setBusy(false);}
 }
 const report=snapshot&&owner.current===getApiToken()?snapshot:null;
 return <Card><CardHeader><CardTitle>Recorded payment reconciliation</CardTitle><CardDescription>Inspect durable payment intent, provider-event and wallet/journal evidence. This does not contact providers, certify external settlement, or authorize money movement.</CardDescription></CardHeader><CardContent className="space-y-4">
 <Button variant="outline" className="min-h-[44px] touch-manipulation" onClick={()=>void refresh()} disabled={busy}>{busy?'Checking…':'Load payment evidence'}</Button>
 {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
 {report&&<div className="space-y-3"><p role="status" className="text-sm font-medium">{report.coverage==='empty'?'No recorded payment evidence — not a certification':report.buckets.some(b=>b.exceptions>0)?'Recorded exceptions require investigation':'Recorded evidence loaded — external settlement not certified'}</p><p className="text-xs text-muted-foreground">Server snapshot (UTC): {report.asOf} · {report.total} recorded intents</p>
 <div className="grid gap-3 sm:grid-cols-2">{[...report.buckets].sort((a,b)=>a.mode===b.mode?0:a.mode==='sandbox'?-1:1).map(b=><section key={b.mode} className="min-w-0 rounded-lg border p-3 space-y-2 text-sm"><h4 className="font-semibold">{b.mode==='sandbox'?'Sandbox / test':'Live-mode records'}</h4><dl className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-1"><dt>Total recorded</dt><dd>{b.total}</dd><dt>Recorded link matches</dt><dd>{b.recordedLinkMatches}</dd><dt>Unresolved</dt><dd>{b.unresolved}</dd><dt>Evidence exceptions</dt><dd>{b.exceptions}</dd><dt>Terminal without settlement</dt><dd>{b.terminalWithoutSettlement}</dd></dl><details><summary className="cursor-pointer font-medium">Recorded intent statuses</summary><dl className="grid grid-cols-[1fr_auto] gap-1 pt-2">{Object.entries(b.statusCounts).map(([s,n])=><div className="contents" key={s}><dt className="capitalize">{s}</dt><dd>{n}</dd></div>)}</dl></details></section>)}</div>
 <ul className="list-disc space-y-1 pl-5 text-xs text-muted-foreground">{report.limitations.map((l,i)=><li key={i}>{l}</li>)}</ul></div>}
 </CardContent></Card>;
}
