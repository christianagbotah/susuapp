import {LoanQuote} from './loan-quote';
import {MAX_P} from '../wallets/individual-savings';
export type AffordabilityInputs={incomeP:number;essentialP:number;existingDebtP:number;reserveP:number};
/** Conservative calendar-month cash-flow comparison; not an approved credit policy. */
export function affordabilityPreview(q:LoanQuote,input:AffordabilityInputs){
 const {incomeP,essentialP,existingDebtP,reserveP}=input;
 if(![incomeP,essentialP,existingDebtP,reserveP].every(n=>Number.isSafeInteger(n)&&n>=0&&n<=MAX_P)||incomeP<=0)throw Error('Invalid monthly cash flow');
 if(!['days','weeks','months'].includes(q.unit)||!Number.isInteger(q.term)||q.term<1||q.installments.length!==q.term||q.installments.some(r=>!Number.isSafeInteger(r.amountP)||r.amountP<=0)||q.installments.reduce((n,r)=>n+r.amountP,0)!==q.totalDueP)throw Error('Invalid contractual installments');
 const monthlyCount=Math.min(q.term,q.unit==='days'?31:q.unit==='weeks'?5:1);
 const monthlyDebtP=[...q.installments].map(x=>x.amountP).sort((a,b)=>b-a).slice(0,monthlyCount).reduce((n,p)=>n+p,0);
 const availableBeforeLoanP=incomeP-essentialP-existingDebtP-reserveP,remainingP=availableBeforeLoanP-monthlyDebtP;
 const burdenBps=Math.ceil((existingDebtP+monthlyDebtP)*10000/incomeP);
 if(![monthlyDebtP,availableBeforeLoanP,remainingP,burdenBps].every(Number.isSafeInteger))throw Error('Arithmetic limit');
 return {status:'illustrative_cash_flow_only' as const,authorization:'not_authorized' as const,monthlyCount,monthlyDebtP,availableBeforeLoanP,remainingP,burdenBps,signal:remainingP<0?'shortfall':remainingP===0?'no_headroom':'positive_headroom',termUnit:q.unit,limitations:['Officer-entered monthly estimates, not verified income or expenses.','Conservative monthly installment bound uses up to 31 daily, 5 weekly or 1 monthly payments, selecting the largest scheduled amounts.','No automatic credit approval or affordability threshold is inferred. Seasonal income, external debt evidence and approved policy require separate review.']};
}
