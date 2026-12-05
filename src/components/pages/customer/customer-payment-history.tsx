'use client';
import {useState,useRef,useEffect} from 'react';
import {apiFetch,getApiToken} from '@/lib/api-client';
import {useCustomerStore} from '@/store/app-store';
import {validateWalletPaymentSnapshot,type WalletPaymentSnapshot} from '@/lib/customer-payment-history';
import {exactCedi} from '@/lib/journal-report-export';
import {Card,CardHeader,CardTitle,CardDescription,CardContent} from '@/components/ui/card';
import {Button} from '@/components/ui/button';
export function CustomerPaymentHistory(){
 const owner=useCustomerStore(s=>s.user.id);return <PaymentPanel key={owner} owner={owner}/>;
}
function PaymentPanel({owner}:{owner:string}){
 const [report,setReport]=useState<WalletPaymentSnapshot|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const session=useRef<string|null>(null),lock=useRef(false);
 useEffect(()=>{const changed=()=>{if(session.current!==getApiToken()){session.current=null;setReport(null);}};window.addEventListener('storage',changed);return()=>window.removeEventListener('storage',changed);},[]);
 async function load(){if(lock.current)return;lock.current=true;setBusy(true);setReport(null);setError('');const token=getApiToken();try{if(!token)throw Error();const r=validateWalletPaymentSnapshot(await apiFetch<WalletPaymentSnapshot>('/api/v1/integrations/payments/my-wallet-payments?limit=50',{headers:{Authorization:'Bearer '+token}}),owner);if(getApiToken()!==token||useCustomerStore.getState().user.id!==owner)throw Error();session.current=token;setReport(r);}catch{session.current=null;setError('Recorded payment history unavailable. No sample records substituted.');}finally{lock.current=false;setBusy(false);}}
 const visible=report&&session.current===getApiToken()?report:null;
 return <Card><CardHeader><CardTitle>Recorded wallet payment requests</CardTitle><CardDescription>Recent payment requests belonging to your account. Sandbox records are test records, not real money. This screen neither initiates payments nor verifies external settlement.</CardDescription></CardHeader><CardContent className="space-y-3"><Button variant="outline" className="min-h-[44px]" disabled={busy} onClick={()=>void load()}>{busy?'Loading…':'Load recorded payments'}</Button>{error&&<p role="alert" className="text-sm text-destructive">{error}</p>}{visible&&<><p className="text-xs text-muted-foreground">Snapshot UTC: {visible.asOf} · {visible.rows.length} records{visible.hasMore?' · Older records omitted':''}</p>{!visible.rows.length&&<p className="text-sm">No wallet payment requests recorded.</p>}{visible.rows.map(r=><div key={r.reference} className="rounded-lg border p-3 space-y-1 text-sm break-words"><div className="flex flex-wrap justify-between gap-2"><strong>₵{exactCedi(r.amountP,true)}</strong><span>{r.mode==='sandbox'?'Sandbox / test':'Live-mode record'}</span></div><p className="capitalize">{r.provider} · Recorded status: {r.status}</p><p className="text-xs text-muted-foreground">Created: {new Date(r.createdAt).toLocaleString()}</p><p className="text-xs break-all">Reference: {r.reference}</p>{r.txnReference&&<p className="text-xs break-all">Recorded transaction link: {r.txnReference}</p>}</div>)}</>}</CardContent></Card>;
}
