'use client';
import {useEffect,useRef,useState} from 'react';
import {apiFetch,getApiToken} from '@/lib/api-client';
import {useCustomerStore} from '@/store/app-store';
import {Button} from '@/components/ui/button';
import {DocumentActions} from '@/components/shared/document-actions';
import {receiptRequest,repaymentReceiptRows,type ReceiptSummary} from '@/lib/repayment-receipt-copy';
import type {RepaymentReceipt} from '@/lib/repayment-recovery';
export function RepaymentReceiptCopy({loanId,summary,owner,scheduleToken}:{loanId:string;summary:ReceiptSummary;owner:string;scheduleToken:string|null}){
 const [receipt,setReceipt]=useState<RepaymentReceipt|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState('');const lock=useRef(false);
 const current=()=>!!scheduleToken&&scheduleToken===getApiToken()&&useCustomerStore.getState().user.id===owner;
 useEffect(()=>{const changed=()=>{if(!current())setReceipt(null);};window.addEventListener('storage',changed);return()=>window.removeEventListener('storage',changed);},[owner,scheduleToken]);
 async function load(){if(lock.current)return;lock.current=true;setBusy(true);setReceipt(null);setError('');try{if(!current())throw Error();const id=receiptRequest(loanId,summary),r=await apiFetch<{status:string;receipt:RepaymentReceipt|null}>(`/api/v1/loans/${encodeURIComponent(loanId)}/repayments/${encodeURIComponent(id)}`,{headers:{Authorization:'Bearer '+scheduleToken}});if(!current()||r.status!=='confirmed'||!r.receipt)throw Error();repaymentReceiptRows(loanId,summary,r.receipt);setReceipt(r.receipt);}catch{setError('Receipt could not be confirmed. Refresh the schedule and try again; no payment has been submitted.');}finally{lock.current=false;setBusy(false);}}
 return <div className="mt-2 space-y-2"><Button size="sm" variant="outline" disabled={busy} onClick={()=>void load()}>{busy?'Checking receipt…':'Load recorded receipt'}</Button>{error&&<p role="alert" className="text-sm text-destructive">{error}</p>}{receipt&&current()&&<DocumentActions recorded title="Recorded Loan Repayment Receipt" rows={repaymentReceiptRows(loanId,summary,receipt)} canExport={current}/>}</div>;
}
