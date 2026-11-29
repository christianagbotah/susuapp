import {dueDate, LoanQuote} from './loan-quote';

/** Current contractual schedule, with no invented grace periods, fees or penalties.
 * An installment is overdue on the day after its UTC due date (Ghana local time). */
export function loanSchedule(quote:LoanQuote, start:Date, paidP:number, asOf:Date) {
  if(quote.version!==1 || quote.rateBasis!=='flat_total_term' || !['days','weeks','months'].includes(quote.unit) || !Number.isInteger(quote.term) || quote.term<1 || quote.term>366 || quote.installments.length!==quote.term) throw new RangeError('Invalid stored quote');
  if(!Number.isFinite(start.getTime()) || !Number.isFinite(asOf.getTime()) || asOf<start) throw new RangeError('Invalid schedule date');
  const valid=(n:number)=>Number.isSafeInteger(n)&&n>=0;
  if(!valid(paidP)||!valid(quote.totalDueP)||paidP>quote.totalDueP) throw new RangeError('Invalid amount paid');
  if(quote.installments.some(r=>!valid(r.principalP)||!valid(r.interestP)||!valid(r.amountP)||r.amountP===0||r.principalP+r.interestP!==r.amountP)) throw new RangeError('Invalid installment');
  if(quote.installments.reduce((s,r)=>s+r.principalP,0)!==quote.principalP||quote.installments.reduce((s,r)=>s+r.interestP,0)!==quote.interestP||quote.principalP+quote.interestP!==quote.totalDueP) throw new RangeError('Quote totals do not reconcile');
  const today=asOf.toISOString().slice(0,10);let available=paidP;
  const installments=quote.installments.map((row,index)=>{
    const principalPaidP=Math.min(available,row.principalP);available-=principalPaidP;
    const interestPaidP=Math.min(available,row.interestP);available-=interestPaidP;
    const remainingP=row.amountP-principalPaidP-interestPaidP;
    const date=dueDate(start,index+1,quote.unit);
    const daysOverdue=remainingP>0&&date<today?Math.round((Date.parse(today)-Date.parse(date))/86400000):0;
    return {...row,number:index+1,dueDate:date,principalPaidP,interestPaidP,paidP:principalPaidP+interestPaidP,remainingP,daysOverdue,status:remainingP===0?'paid':daysOverdue>0?'overdue':remainingP<row.amountP?'partial':'pending'};
  });
  const total=(field:'remainingP'|'principalPaidP'|'interestPaidP')=>installments.reduce((s,r)=>s+r[field],0);
  const overdue=installments.filter(r=>r.daysOverdue>0), next=installments.find(r=>r.remainingP>0);
  return {asOf:today,installments,totalDueP:quote.totalDueP,paidP,remainingP:total('remainingP'),principalOutstandingP:quote.principalP-total('principalPaidP'),interestOutstandingP:quote.interestP-total('interestPaidP'),arrearsP:overdue.reduce((s,r)=>s+r.remainingP,0),daysPastDue:overdue[0]?.daysOverdue??0,overdueInstallments:overdue.length,nextDueDate:next?.dueDate??null,nextDueP:next?.remainingP??0,policy:'contractual_no_penalties_or_rebates'};
}
