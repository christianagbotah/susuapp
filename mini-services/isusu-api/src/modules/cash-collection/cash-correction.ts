import {createHash} from 'node:crypto';
import {reconcileSources,type Evidence} from '../journal/source-reconciliation';
import {MAX_P} from '../wallets/individual-savings';
type Receipt=Evidence['cash'][number]&{id:string;branch:string;requestId:string;reviewedAt:Date|null;createdAt:Date;reviewNote:string|null};
export function cashCorrectionSource(r:Receipt,j:Evidence['journals'][number],t:Evidence['transactions'][number]){
 const checked=reconcileSources({savings:[],transfers:[],cash:[r],repayments:[],journals:[j],transactions:[t]});
 if(r.state!=='accepted'||checked.issueCount||checked.counts.cash.matched!==1||!r.id||!r.branch||!r.customerId||!r.reviewedBy||!r.agentId||!r.requestId||!r.reviewedAt||!Number.isFinite(+r.reviewedAt)||!Number.isFinite(+r.createdAt)||r.reviewedAt<r.createdAt||!r.reference.startsWith('COL-')||j.lines.some(l=>l.memo!==r.reference))throw Error('Complete accepted cash receipt required');
 return createHash('sha256').update(JSON.stringify(['cash-correction-v1',r.id,r.branch,r.customerId,r.agentId,r.requestId,r.reviewedBy,r.reviewedAt,r.createdAt,r.reviewNote,r.reference,r.journalEntryNo,r.amountP,r.countedP,j.source,j.postedByUserId,j.lines.map(l=>JSON.stringify([l.account,l.debitP,l.creditP,l.memo])).sort(),t.reference,t.userId,t.type,t.amountP,t.status,t.currency,t.balanceAfterP])).digest('hex');
}
export function correctionDebit(beforeP:number,amountP:number){
 if(![beforeP,amountP].every(n=>Number.isSafeInteger(n)&&n>=0&&n<=MAX_P)||amountP===0||amountP>beforeP)throw Error('Insufficient current wallet funds');
 return beforeP-amountP;
}
