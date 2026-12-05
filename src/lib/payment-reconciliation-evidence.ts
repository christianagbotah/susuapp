const states=['pending','processing','success','failed','cancelled','expired','review'] as const;
export type PaymentBucket={mode:'sandbox'|'live';total:number;statusCounts:Record<string,number>;recordedLinkMatches:number;unresolved:number;exceptions:number;terminalWithoutSettlement:number};
export type PaymentEvidence={scope:string;authorization:string;asOf:string;coverage:'empty'|'recorded_rows_only';total:number;buckets:PaymentBucket[];limitations:string[]};
const count=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0&&v<=500;
const sum=(a:number[])=>a.reduce((n,v)=>n+v,0);
export function validatePaymentEvidence(r:PaymentEvidence):PaymentEvidence{
 if(!r||r.scope!=='recorded_payment_reconciliation_evidence_only'||r.authorization!=='not_authorized'||typeof r.asOf!=='string'||!Number.isFinite(Date.parse(r.asOf))||new Date(r.asOf).toISOString()!==r.asOf||!count(r.total)||r.coverage!==(r.total?'recorded_rows_only':'empty')||!Array.isArray(r.buckets)||r.buckets.length!==2||!Array.isArray(r.limitations)||r.limitations.length===0||r.limitations.length>20||r.limitations.some(l=>typeof l!=='string'||!l.trim()||l.length>2000))throw Error('Invalid recorded payment evidence');
 const modes=new Set<string>();
 for(const b of r.buckets){
  if(!b||!['sandbox','live'].includes(b.mode)||modes.has(b.mode)||![b.total,b.recordedLinkMatches,b.unresolved,b.exceptions,b.terminalWithoutSettlement].every(count)||!b.statusCounts||typeof b.statusCounts!=='object'||Array.isArray(b.statusCounts)||Object.keys(b.statusCounts).length!==states.length||!states.every(s=>Object.prototype.hasOwnProperty.call(b.statusCounts,s)&&count(b.statusCounts[s])))throw Error('Invalid payment bucket');
  modes.add(b.mode);
  if(sum(Object.values(b.statusCounts))!==b.total||sum([b.recordedLinkMatches,b.unresolved,b.exceptions,b.terminalWithoutSettlement])!==b.total||b.recordedLinkMatches>b.statusCounts.success||b.unresolved>sum([b.statusCounts.pending,b.statusCounts.processing,b.statusCounts.review])||b.terminalWithoutSettlement>sum([b.statusCounts.failed,b.statusCounts.cancelled,b.statusCounts.expired]))throw Error('Payment evidence counts do not reconcile');
 }
 if(sum(r.buckets.map(b=>b.total))!==r.total)throw Error('Incomplete payment evidence');
 return r;
}
