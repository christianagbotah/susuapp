import {monthlyPaye,regularPayroll} from './payroll-calculation';
/** Restricted illustrative employee-only provident fund scenario. No scheme verification or payroll mutation. */
export function tier3Estimate(input:{period:string;basicP:number;cashAllowancesP:number;employeeTier3P:number}){
 const base=regularPayroll(input);
 // Floor the cap to a whole pesewa so the draft never exceeds 16.5%.
 const capP=Number(BigInt(base.basicP)*1650n/10000n);
 const contributionP=input.employeeTier3P;
 if(!Number.isSafeInteger(contributionP)||contributionP<0||contributionP>capP)throw new RangeError('Contribution exceeds restricted employee-only scenario');
 const taxableP=base.taxableP-contributionP,payeP=monthlyPaye(taxableP),netP=base.grossP-base.employeePensionP-contributionP-payeP;
 if(netP<0||netP+payeP+base.tier1P+base.tier2P+contributionP!==base.employerCostP)throw new RangeError('Tier 3 scenario does not reconcile');
 return {...base,policyId:'GH-2026-09-TIER3-EMPLOYEE-ESTIMATE-v1',status:'scenario_not_approved',capP,employeeTier3P:contributionP,taxableP,payeP,netP,taxSavingP:base.payeP-payeP,netReductionP:base.netP-netP,baselinePayeP:base.payeP,baselineNetP:base.netP,assumptions:['Employee-only contribution to a qualifying registered provident fund; no other voluntary contributions by employee or employer.','16.5% of basic salary is the combined tax-relief ceiling, not a compulsory contribution or general investment limit.','No employer matching, excess contributions, other employment, special tax cases or scheme eligibility verification.','Illustration only; no saved salary, deduction, filing or payment is changed.']};
}
