import {dueDate,validateLoanQuote, LoanQuote} from './loan-quote';

/** Current contractual schedule, with no invented grace periods, fees or penalties.
 * An installment is overdue on the day after its UTC due date (Ghana local time). */
export function loanSchedule(quote:LoanQuote, start:Date, paidP:number, asOf:Date) {
  validateLoanQuote(quote);
  if(!(start instanceof Date)||!(asOf instanceof Date)||!Number.isFinite(+start)||!Number.isFinite(+asOf)||asOf<start)throw new RangeError('Invalid schedule date');
  if(!Number.isSafeInteger(paidP)||paidP<0||paidP>quote.totalDueP)throw new RangeError('Invalid amount paid');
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
