import {createHash} from 'node:crypto';
import {reconcileSources,type Evidence} from '../journal/source-reconciliation';
import {savingsMovement} from './individual-savings';
type Receipt=Evidence['savings'][number]&{id:string;requestId:string;createdAt:Date};
export function savingsCorrectionSource(r:Receipt,j:Evidence['journals'][number],t:Evidence['transactions'][number]){
 const checked=reconcileSources({savings:[r],transfers:[],cash:[],repayments:[],journals:[j],transactions:[t]});
 if(checked.issueCount||checked.counts.savings.matched!==1||!r.id||!r.requestId||!Number.isFinite(+r.createdAt)||!r.reference.startsWith('SAV-'))throw Error('Original savings posting requires reconciliation');
 const sourceHash=createHash('sha256').update(JSON.stringify([r.id,r.userId,r.requestId,r.reference,r.journalEntryNo,r.direction,r.amountP,r.mainBeforeP,r.mainAfterP,r.savingsBeforeP,r.savingsAfterP,r.createdAt,j.source,j.postedByUserId,j.lines.map(l=>JSON.stringify([l.account,l.debitP,l.creditP])).sort(),t.reference,t.userId,t.type,t.amountP,t.currency,t.status,t.balanceAfterP])).digest('hex');
 return {sourceHash,direction:r.direction==='save'?'release' as const:'save' as const,amountP:r.amountP};
}
export function correctionMovement(r:Receipt,mainP:number,savingsP:number){
 if(!['save','release'].includes(r.direction))throw Error('Unknown original direction');
 return savingsMovement(mainP,savingsP,r.amountP,r.direction==='save'?'release':'save');
}
