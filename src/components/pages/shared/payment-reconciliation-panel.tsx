'use client';
import {useState,useRef,useEffect} from 'react';
import {apiFetch} from '@/lib/api-client';
import {parsePaymentEvidence,type PaymentEvidenceSnapshot} from '@/lib/payment-reconciliation-evidence';
import {Card,CardHeader,CardTitle,CardDescription,CardContent} from '@/components/ui/card';
import {Button} from '@/components/ui/button';
export function PaymentReconciliationPanel(){
 const [snapshot,setSnapshot]=useState<PaymentEvidenceSnapshot|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(false);
 const sequence=useRef(0);
 useEffect(()=>()=>{sequence.current++;},[]);
 async function refresh(){
  const request=++sequence.current;setSnapshot(null);setBusy(true);setError(false);
  try{const data=parsePaymentEvidence(await apiFetch<unknown>('/api/v1/integrations/payments/reconciliation-evidence'));if(sequence.current===request)setSnapshot(data);}
  catch{if(sequence.current===request)setError(true);}
  finally{if(sequence.current===request)setBusy(false);}
 }
 return <Card><CardHeader><CardTitle className="text-base">Recorded payment reconciliation</CardTitle><CardDescription>Read-only wallet, transaction and accounting evidence. No provider request, payout or settlement approval is performed.</CardDescription></CardHeader><CardContent className="space-y-4">
 <Button variant="outline" size="sm" disabled={busy} onClick={()=>void refresh()}>{busy?'Checking records…':'Refresh reconciliation'}</Button>
 {error&&<p role="alert" className="text-sm text-destructive">Complete reconciliation evidence is unavailable. No totals can be verified.</p>}
 {snapshot&&<div aria-live="polite" className="space-y-3"><p className="text-xs text-muted-foreground">Snapshot: {new Date(snapshot.asOf).toLocaleString()} · {snapshot.total} recorded intents</p>
 {snapshot.coverage==='empty'&&<p className="text-sm">No payment intents recorded. This does not prove settlement or provider readiness.</p>}
 <div className="grid gap-3 sm:grid-cols-2">{snapshot.buckets.map(b=><section key={b.mode} className="rounded-lg border p-3 min-w-0"><h4 className="font-semibold capitalize">{b.mode}</h4><dl className="mt-2 space-y-2 text-sm">{[['Recorded intents',b.total],['Matching recorded links',b.recordedLinkMatches],['Unresolved',b.unresolved],['Exceptions',b.exceptions],['Terminal without settlement',b.terminalWithoutSettlement]].map(([label,n])=><div key={label} className="flex justify-between gap-2"><dt>{label}</dt><dd className="tabular-nums font-medium">{n}</dd></div>)}</dl><p className="text-xs text-muted-foreground mt-3">Statuses: {Object.entries(b.statusCounts).map(([k,n])=>k+': '+n).join(' · ')}</p></section>)}</div>
 <section className="rounded-lg border p-3 space-y-2"><h4 className="font-semibold text-sm">Paystack callback recovery evidence</h4><p className="text-xs text-muted-foreground">Recorded sandbox notifications only. No background recovery or live provider connection is implied.</p><dl className="space-y-2 text-sm">{[['Recorded notifications',snapshot.callbackRecovery.recorded],['Awaiting verified status',snapshot.callbackRecovery.awaitingStatus],['Verified, awaiting settlement',snapshot.callbackRecovery.verifiedAwaitingSettlement],['Matching settlement records',snapshot.callbackRecovery.settled],['Exceptions',snapshot.callbackRecovery.exceptions]].map(([label,n])=><div key={label} className="flex justify-between gap-2"><dt>{label}</dt><dd className="tabular-nums font-medium">{n}</dd></div>)}</dl></section>
 <section className="space-y-2"><h4 className="font-semibold text-sm">Refund settlement evidence</h4><p className="text-xs text-muted-foreground">Review records are not refunds. Matching postings are synthetic only; no bank or provider refund is certified.</p><div className="grid gap-3 sm:grid-cols-2">{snapshot.refundEvidence.map(b=><div key={b.mode} className="rounded-lg border p-3"><h5 className="font-medium capitalize">{b.mode}</h5><dl className="mt-2 space-y-2 text-sm">{[['Reviews',b.total],['Pending',b.pending],['Reviewed, not posted',b.reviewedUnposted],['Rejected',b.rejected],['Matching refund postings',b.postedMatches],['Exceptions',b.exceptions],['Matching posted amount (GHS)',(b.postedAmountP/100).toFixed(2)]].map(([label,n])=><div key={label} className="flex justify-between gap-2"><dt>{label}</dt><dd className="tabular-nums font-medium">{n}</dd></div>)}</dl></div>)}</div></section>
 <p className="text-xs text-muted-foreground">Recorded link matches are not independent settlement certification. No commercial payment authority is granted.</p></div>}
 </CardContent></Card>;
}
