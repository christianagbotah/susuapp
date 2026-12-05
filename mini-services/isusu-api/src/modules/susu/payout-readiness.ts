/** Evaluate a proposed round against an explicit roster and period schedule.
 * A successful result is eligibility evidence, never a payout authorization. */
export interface CollectionEvidence { memberId:string; periodKey:string|null; amountP:number; verified:boolean; receiptId:string }
export function assessPayout(input:{members:string[]; expectedMemberCount:number; periods:string[]; frequency:string; beneficiary:string; amountP:number; receipts:CollectionEvidence[]; today:string}) {
  const {members,periods,amountP,receipts}=input;
  const reasons:string[]=[];
  const roster=new Set(members), keys=new Set(periods);
  if(roster.size!==members.length||members.length<2||members.length!==input.expectedMemberCount||!roster.has(input.beneficiary)) reasons.push('ROSTER_NOT_RECONCILED');
  if(!Number.isSafeInteger(amountP)||amountP<=0) reasons.push('INVALID_CONTRIBUTION_AMOUNT');
  const step=input.frequency==='daily'?1:input.frequency==='weekly'?7:0;
  const day=(s:string)=>{const d=new Date(s+'T00:00:00Z');return /^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===s?d:null;};
  if(!step||periods.length<1||periods.length>366||keys.size!==periods.length||periods.some((p,i)=>{const d=day(p);return !d||p>input.today||(step===7&&d.getUTCDay()!==1)||(i>0&&d.getTime()-(day(periods[i-1])?.getTime()??NaN)!==step*86400000);})) reasons.push('INVALID_PERIOD_SCHEDULE');
  const expectedP=members.length*periods.length*amountP;
  if(!Number.isSafeInteger(expectedP)||expectedP<=0||expectedP>2147483647) reasons.push('INVALID_POOL_TOTAL');
  const seen=new Set<string>(), ids=new Set<string>(); let verifiedP=0;
  for(const r of receipts){
    const key=JSON.stringify([r.memberId,r.periodKey]);
    if(!r.verified||!r.periodKey||!roster.has(r.memberId)||!keys.has(r.periodKey)||r.amountP!==amountP||seen.has(key)||ids.has(r.receiptId)){reasons.push('UNRECONCILED_RECEIPT');continue;}
    seen.add(key);ids.add(r.receiptId);verifiedP+=r.amountP;
  }
  const missing=members.length*periods.length-seen.size;
  if(missing!==0||verifiedP!==expectedP) reasons.push('POOL_NOT_FULLY_FUNDED');
  return {eligible:reasons.length===0,reasons:[...new Set(reasons)],expectedP,verifiedP,missing,receiptIds:[...ids]};
}
