import {regularPayroll,monthlyPaye} from './payroll-calculation';
export const voluntaryPolicyId='GH-2026-09-TIER3-QUALIFYING-DRAFT-v1';
export type VoluntaryElectionSnapshot={electionId:string;reviewId:string;schemeReviewId:string;schemeReference:string;schemeName:string;trusteeName:string;memberReference:string;employeeP:number;employerP:number;reviewedBasicP:number;policyId:typeof voluntaryPolicyId};
export function voluntaryPayroll(input:{period:string;basicP:number;cashAllowancesP:number},election?:VoluntaryElectionSnapshot|null){
 const base=regularPayroll(input);
 if(!election)return {...base,employeeTier3P:0,employerTier3P:0,tier3P:0};
 const {employeeP,employerP}=election,capP=Number(BigInt(base.basicP)*1650n/10000n);
 if(election.policyId!==voluntaryPolicyId||election.reviewedBasicP!==base.basicP||![election.electionId,election.reviewId,election.schemeReviewId,election.schemeReference,election.schemeName,election.trusteeName,election.memberReference].every(v=>typeof v==='string'&&v.trim().length>0)||![employeeP,employerP].every(v=>Number.isSafeInteger(v)&&v>=0)||employeeP+employerP<=0||employeeP+employerP>capP)throw new RangeError('Voluntary election requires review');
 const taxableP=base.taxableP-employeeP,payeP=monthlyPaye(taxableP),netP=base.grossP-base.employeePensionP-employeeP-payeP,employerCostP=base.employerCostP+employerP,tier3P=employeeP+employerP;
 if(netP<0||employerCostP>2147483647||netP+payeP+base.tier1P+base.tier2P+tier3P!==employerCostP)throw new RangeError('Voluntary payroll does not reconcile');
 return {...base,taxableP,payeP,netP,employerCostP,employeeTier3P:employeeP,employerTier3P:employerP,tier3P};
}
