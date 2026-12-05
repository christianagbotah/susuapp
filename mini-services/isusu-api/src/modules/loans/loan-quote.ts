/** Existing catalog rates are interpreted as flat percentages over the full term.
 * This explicit convention is for review; it is not an approved lending policy. */
export type TermUnit = 'days' | 'weeks' | 'months';
export interface LoanQuote {
  version: 1; rateBasis: 'flat_total_term'; principalP: number; interestP: number;
  feeP: number; netP: number; totalDueP: number; term: number; unit: TermUnit;
  installments: { principalP: number; interestP: number; amountP: number }[];
}
export function quoteLoan(principalP: number, ratePercent: number, feePercent: number, term: number, unit: TermUnit): LoanQuote {
  if (!Number.isSafeInteger(principalP) || principalP <= 0 || principalP > 2147483647) throw new RangeError('Invalid principal');
  if (!Number.isInteger(term) || term < 1 || term > 366 || !['days','weeks','months'].includes(unit)) throw new RangeError('Invalid term');
  function percent(p: number) {
    const bps = Math.round(p * 100);
    if (!Number.isFinite(p) || p < 0 || p > 100 || Math.abs(p * 100 - bps) > 0.000001) throw new RangeError('Invalid rate');
    return Number((BigInt(principalP) * BigInt(bps) + 5000n) / 10000n);
  }
  const interestP = percent(ratePercent), feeP = percent(feePercent), netP = principalP - feeP, totalDueP = principalP + interestP;
  if (netP <= 0 || totalDueP > 2147483647 || totalDueP < term) throw new RangeError('Invalid loan totals');
  const split = (total: number, i: number) => Math.floor(total / term) + (i === term - 1 ? total % term : 0);
  const installments = Array.from({length:term}, (_,i) => { const p=split(principalP,i), interest=split(interestP,i); return {principalP:p,interestP:interest,amountP:p+interest}; });
  if (installments.some(row => row.amountP <= 0)) throw new RangeError('Invalid installment amount');
  return {version:1,rateBasis:'flat_total_term',principalP,interestP,feeP,netP,totalDueP,term,unit,installments};
}
/** Revalidate persisted contractual snapshots before use in allocation/reporting.
 * The version-1 allocation convention is immutable: equal base amounts and
 * residuals in the final installment. No implicit amendment or repricing. */
export function validateLoanQuote(q:LoanQuote):void {
 const valid=(n:unknown):n is number=>typeof n==='number'&&Number.isSafeInteger(n)&&n>=0&&n<=2147483647;
 if(!q||q.version!==1||q.rateBasis!=='flat_total_term'||
    !['days','weeks','months'].includes(q.unit)||!Number.isSafeInteger(q.term)||q.term<1||q.term>366||
    ![q.principalP,q.interestP,q.feeP,q.netP,q.totalDueP].every(valid)||
    q.principalP<=0||q.netP<=0||q.interestP>q.principalP||q.netP!==q.principalP-q.feeP||
    q.totalDueP!==q.principalP+q.interestP||!Array.isArray(q.installments)||q.installments.length!==q.term)
  throw new RangeError('Invalid contractual quote');
 const split=(total:number,i:number)=>Math.floor(total/q.term)+(i===q.term-1?total%q.term:0);
 for(let i=0;i<q.term;i++){
  const r=q.installments[i];
  if(!r||![r.principalP,r.interestP,r.amountP].every(valid)||r.amountP<=0||
    r.principalP!==split(q.principalP,i)||r.interestP!==split(q.interestP,i)||
    r.amountP!==r.principalP+r.interestP)throw new RangeError('Invalid contractual installment');
 }
}
export function dueDate(start: Date, periods: number, unit: TermUnit): string {
  if(!(start instanceof Date)||!Number.isFinite(+start)||!Number.isSafeInteger(periods)||periods<0||periods>366||!['days','weeks','months'].includes(unit))throw new RangeError('Invalid maturity date');
  const d=new Date(start.getTime());
  if (unit === 'months') { const day=d.getUTCDate(); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth()+periods); const last=new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,0)).getUTCDate(); d.setUTCDate(Math.min(day,last)); }
  else d.setUTCDate(d.getUTCDate()+periods*(unit==='weeks'?7:1));
  return d.toISOString().slice(0,10);
}

/** Allocate oldest installment first, principal before interest within each installment.
 * Provisional policy: no penalty or early-settlement rebate is assumed. */
export function allocationAt(quote: LoanQuote, paidP: number) {
  validateLoanQuote(quote);
  if (!Number.isSafeInteger(paidP) || paidP < 0 || paidP > quote.totalDueP) throw new RangeError('Invalid cumulative repayment');
  let left=paidP, principalP=0, interestP=0, completed=0;
  for (const row of quote.installments) {
    const p=Math.min(left,row.principalP); left-=p; principalP+=p;
    const i=Math.min(left,row.interestP); left-=i; interestP+=i;
    if(p+i===row.amountP) completed++;
  }
  if(left!==0) throw new RangeError('Inconsistent installment schedule');
  return {principalP,interestP,completed};
}
export function allocatePayment(quote: LoanQuote, previouslyPaidP: number, amountP: number) {
  if(!Number.isSafeInteger(amountP)||amountP<=0) throw new RangeError('Invalid repayment');
  const before=allocationAt(quote,previouslyPaidP), after=allocationAt(quote,previouslyPaidP+amountP);
  return {principalP:after.principalP-before.principalP,interestP:after.interestP-before.interestP,completed:after.completed,remainingP:quote.totalDueP-previouslyPaidP-amountP};
}
