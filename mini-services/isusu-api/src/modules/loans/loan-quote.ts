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
export function dueDate(start: Date, periods: number, unit: TermUnit): string {
  const d=new Date(start.getTime());
  if (unit === 'months') { const day=d.getUTCDate(); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth()+periods); const last=new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,0)).getUTCDate(); d.setUTCDate(Math.min(day,last)); }
  else d.setUTCDate(d.getUTCDate()+periods*(unit==='weeks'?7:1));
  return d.toISOString().slice(0,10);
}
