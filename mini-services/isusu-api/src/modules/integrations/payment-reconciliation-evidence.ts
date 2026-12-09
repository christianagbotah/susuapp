import {summarizeRefundEvidence,type RefundReviewEvidence} from './refund-reconciliation';
import {recoverRecordedPaystackHint,type RecordedHint} from './paystack-callback-evidence';
// Read-only consistency evidence. Never authorizes settlement or provider calls.
export const PAYMENT_EVIDENCE_LIMIT=500;
export const PAYMENT_EVENT_LIMIT=100;
type Event={provider:string;clientReference:string;providerReference:string|null;providerStatus:string|null;providerAmountP:number|null;providerCurrency:string|null;signatureStatus:string;statusCheckStatus:string;processedAt:Date|null;attempts:number};
type Settlement={userId:string;walletId:string;amountP:number;feeP:number;totalP:number;txn:{userId:string;type:string;status:string;amountP:number;currency:string};journalEntry:{source:string|null;lines:{account:string;debitP:number;creditP:number}[]}};
export type PaymentEvidenceRow={id:string;reference:string;clientReference:string;provider:string;providerReference:string|null;mode:string;direction:string;purpose:string;status:string;userId:string;walletId:string|null;amountP:number;feeP:number;totalP:number;currency:string;settledAt:Date|null;events:Event[];settlement:Settlement|null;paystackCallback?:RecordedHint|null;refunds?:RefundReviewEvidence[]};
const states=['pending','processing','success','failed','cancelled','expired','review'];
const modes=['sandbox','live'];
function validAmount(p:number){return Number.isSafeInteger(p)&&p>0&&p<=2147483647;}
function eventMatches(r:PaymentEvidenceRow,e:Event){
 return Boolean(r.providerReference)&&e.provider===r.provider&&e.clientReference===r.clientReference&&e.providerReference===r.providerReference&&e.statusCheckStatus==='verified'&&e.processedAt!==null&&Number.isFinite(+e.processedAt)&&Number.isSafeInteger(e.attempts)&&e.attempts>0&&e.providerCurrency==='GHS'&&e.providerAmountP===r.totalP&&['paid','success','successful','completed'].includes((e.providerStatus??'').toLowerCase())&&(e.signatureStatus==='verified'||(r.provider==='hubtel'&&e.signatureStatus==='not_supported'));
}
function linksMatch(r:PaymentEvidenceRow){
 const s=r.settlement;if(!s||!r.settledAt||!Number.isFinite(+r.settledAt)||r.direction!=='collection'||r.purpose!=='wallet_deposit'||!r.walletId)return false;
 if(s.userId!==r.userId||s.walletId!==r.walletId||s.amountP!==r.amountP||s.feeP!==r.feeP||s.totalP!==r.totalP)return false;
 const t=s.txn,j=s.journalEntry;
 return t.userId===r.userId&&t.type==='deposit'&&t.status==='completed'&&t.amountP===r.amountP&&t.currency==='GHS'&&j.source==='wallet_deposit:'+r.reference&&j.lines.length===2&&j.lines.some(l=>l.account==='1020 Mobile money settlement float'&&l.debitP===r.totalP&&l.creditP===0)&&j.lines.some(l=>l.account==='2030 Member Wallet Liability'&&l.debitP===0&&l.creditP===r.totalP)&&r.events.some(e=>eventMatches(r,e));
}
export function paymentReconciliationEvidence(rows:PaymentEvidenceRow[],asOf:Date){
 if(!Number.isFinite(+asOf)||rows.length>PAYMENT_EVIDENCE_LIMIT)throw Error('Complete bounded payment evidence required');
 const seen=new Set<string>();
 const callbackRecovery={recorded:0,awaitingStatus:0,verifiedAwaitingSettlement:0,settled:0,exceptions:0};
 const buckets=modes.map(mode=>({mode,total:0,statusCounts:Object.fromEntries(states.map(s=>[s,0])),recordedLinkMatches:0,unresolved:0,exceptions:0,terminalWithoutSettlement:0}));
 for(const r of rows){
  if(!r.id||seen.has(r.id)||r.events.length>PAYMENT_EVENT_LIMIT)throw Error('Incomplete or duplicated payment evidence');
  seen.add(r.id);
  const b=buckets.find(x=>x.mode===r.mode);if(!b)throw Error('Unknown payment mode');
  b.total++;
  if(!states.includes(r.status))throw Error('Unknown payment status');
  b.statusCounts[r.status]++;
  if(r.paystackCallback){
   callbackRecovery.recorded++;
   try{
    recoverRecordedPaystackHint(r,r.paystackCallback,asOf);
    const verified=r.events.some(e=>eventMatches(r,e)&&e.providerStatus==='success'&&e.processedAt!==null&&e.processedAt<=asOf);
    if(r.status==='success'&&verified&&linksMatch(r)&&r.settledAt!<=asOf)callbackRecovery.settled++;
    else if(r.status==='processing'&&!r.settlement&&!r.settledAt){if(verified)callbackRecovery.verifiedAwaitingSettlement++;else callbackRecovery.awaitingStatus++;}
    else callbackRecovery.exceptions++;
   }catch{callbackRecovery.exceptions++;}
  }
  if(!validAmount(r.amountP)||r.feeP!==0||r.totalP!==r.amountP||r.currency!=='GHS'||!['hubtel','paystack'].includes(r.provider)){b.exceptions++;continue;}
  if(r.status==='success'){if(linksMatch(r))b.recordedLinkMatches++;else b.exceptions++;continue;}
  if(r.settlement||r.settledAt||r.events.some(e=>eventMatches(r,e))){b.exceptions++;continue;}
  if(['pending','processing','review'].includes(r.status))b.unresolved++;else b.terminalWithoutSettlement++;
 }
 return {scope:'recorded_payment_reconciliation_evidence_only',authorization:'not_authorized',asOf:asOf.toISOString(),coverage:rows.length?'recorded_rows_only':'empty',total:rows.length,buckets,callbackRecovery,refundEvidence:summarizeRefundEvidence(rows.map(r=>({...r,originalMatches:linksMatch(r)&&r.settledAt!==null&&r.settledAt<=asOf&&r.events.some(e=>eventMatches(r,e)&&e.processedAt!==null&&e.processedAt<=asOf),refunds:r.refunds??[]})),asOf),limitations:['Recorded evidence only; no provider status request or bank statement verification performed.','A recorded link match is not independent settlement certification.','Sandbox and live records are counted separately; no money movement is authorized.','Current wallet balances are not historical settlement balances.']};
}
