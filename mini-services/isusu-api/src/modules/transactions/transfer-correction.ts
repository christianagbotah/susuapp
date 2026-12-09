import {createHash} from 'node:crypto';
import {reconcileSources,type Evidence} from '../journal/source-reconciliation';
import {transferMovement} from './internal-transfer';
type Receipt=Evidence['transfers'][number]&{id:string;requestId:string;createdAt:Date;recipientName:string;recipientPhone:string;note:string};
export function transferCorrectionSource(r:Receipt,j:Evidence['journals'][number],t:Evidence['transactions'][number],credit:Evidence['transactions'][number]){
 const result=reconcileSources({savings:[],transfers:[r],cash:[],repayments:[],journals:[j],transactions:[t,credit]});
 if(result.issueCount||result.counts.transfers.matched!==1||!r.id||!r.requestId||!r.senderId||!r.recipientId||!Number.isFinite(+r.createdAt)||!r.reference.startsWith('TRF-')||r.amountP<100)throw Error('Original transfer requires reconciliation');
 const canonical=(x:typeof t)=>[x.reference,x.userId,x.type,x.amountP,x.currency,x.status,x.balanceAfterP];
 const sourceHash=createHash('sha256').update(JSON.stringify(['transfer-correction-v1',r.id,r.requestId,r.senderId,r.recipientId,r.recipientName,r.recipientPhone,r.note,r.reference,r.journalEntryNo,r.createdAt,r.amountP,r.senderBeforeP,r.senderAfterP,r.recipientBeforeP,r.recipientAfterP,j.source,j.postedByUserId,j.lines.map(l=>JSON.stringify([l.account,l.debitP,l.creditP,l.memo??null])).sort(),canonical(t),canonical(credit)])).digest('hex');
 return {sourceHash,amountP:r.amountP};
}
export function reverseTransferMovement(r:Pick<Receipt,'senderId'|'recipientId'|'amountP'>,senderCurrentP:number,recipientCurrentP:number){
 if(!r.senderId||!r.recipientId||r.senderId===r.recipientId)throw Error('Original parties required');
 return transferMovement(recipientCurrentP,senderCurrentP,r.amountP);
}
