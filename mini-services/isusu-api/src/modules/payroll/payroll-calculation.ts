/** Restricted draft calculation for ordinary monthly resident employees.
 * Sources: GRA Act 1178 notice effective 2026-09-01; SSNIT 2026 public notice;
 * SSNIT employer guidance. All cash inputs and outputs are integer pesewas.
 * No automatic treatment for special worker classes, reliefs, bonus/overtime,
 * benefits in kind or earnings outside the reviewed pension range. */
export const payrollPolicy={id:'GH-2026-09-REGULAR-DRAFT-v1',from:'2026-09',through:'2026-12',minBasicP:58780,maxBasicP:6900000,bands:[{widthP:58800,bps:0},{widthP:8000,bps:500},{widthP:10000,bps:1000},{widthP:290000,bps:1750},{widthP:1600000,bps:2500},{widthP:3033200,bps:3000},{widthP:null,bps:3500}]} as const;
const valid=(n:number)=>Number.isSafeInteger(n)&&n>=0&&n<=2147483647;
const round=(n:bigint)=>Number((n+5000n)/10000n);
export function monthlyPaye(taxableP:number){
 if(!valid(taxableP))throw new RangeError('Invalid chargeable income');
 let remaining=taxableP,tax=0n;
 for(const band of payrollPolicy.bands){const p=Math.min(remaining,band.widthP??remaining);tax+=BigInt(p)*BigInt(band.bps);remaining-=p;if(!remaining)break;}
 return round(tax);
}
export function regularPayroll(input:{period:string;basicP:number;cashAllowancesP:number}){
 if(!/^2026-(09|10|11|12)$/.test(input.period))throw new RangeError('No approved calculation policy for this period');
 if(!valid(input.basicP)||!valid(input.cashAllowancesP)||!valid(input.basicP+input.cashAllowancesP))throw new RangeError('Invalid payroll amounts');
 if(input.basicP<payrollPolicy.minBasicP||input.basicP>payrollPolicy.maxBasicP)throw new RangeError('Pension earnings exception requires review');
 const grossP=input.basicP+input.cashAllowancesP;
 const employeePensionP=round(BigInt(input.basicP)*550n), employerPensionP=round(BigInt(input.basicP)*1300n);
 const pensionTotalP=employeePensionP+employerPensionP, tier2P=round(BigInt(input.basicP)*500n), tier1P=pensionTotalP-tier2P;
 const taxableP=grossP-employeePensionP,payeP=monthlyPaye(taxableP),netP=grossP-employeePensionP-payeP,employerCostP=grossP+employerPensionP;
 if(!valid(employerCostP)||netP<0)throw new RangeError('Invalid payroll totals');
 return {policyId:payrollPolicy.id,status:'draft_not_approved',period:input.period,basicP:input.basicP,cashAllowancesP:input.cashAllowancesP,grossP,employeePensionP,employerPensionP,pensionTotalP,tier1P,tier2P,taxableP,payeP,netP,employerCostP};
}
