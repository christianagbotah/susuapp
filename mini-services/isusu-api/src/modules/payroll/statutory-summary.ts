import {draftPayslip,PayrollSnapshot} from './draft-payslip';
/** Read-only calculation report from saved rows. No filing or settlement claim. */
export function statutorySummary(snapshot:PayrollSnapshot & {statutoryIdentitySnapshot?:{staffId:string;ssnitNumber:string|null;taxpayerReference:string|null}[]},run:{id:string;period:string;status:string;policyId:string}){
 const ids=snapshot.rows.map(r=>r.staffId);if(!ids.length||new Set(ids).size!==ids.length)throw new Error('Invalid snapshot roster');
 const slips=ids.map(id=>draftPayslip(snapshot,run,id)!);
 const sum=(f:(s:typeof slips[number])=>number)=>{const n=slips.reduce((a,s)=>a+f(s),0);if(!Number.isSafeInteger(n)||n<0)throw new Error('Invalid report total');return n;};
 const grossP=sum(s=>s.earnings.grossP),employeePensionP=sum(s=>s.deductions.employeePensionP),employerPensionP=sum(s=>s.employer.pensionP),netP=sum(s=>s.netP),payeP=sum(s=>s.deductions.payeP),tier1P=sum(s=>s.remittances.tier1P),tier2P=sum(s=>s.remittances.tier2P),costP=sum(s=>s.employer.costP);
 const employeeTier3P=sum(s=>s.deductions.employeeTier3P),employerTier3P=sum(s=>s.employer.employerTier3P),tier3P=sum(s=>s.remittances.tier3P);
 const voluntaryProviders=new Map<string,{schemeReference:string;schemeName:string;providerName:string;staffCount:number;amountP:number}>();
 for(const s of slips){const e=s.remittances.voluntaryElection;if(!e)continue;const p=voluntaryProviders.get(e.schemeReference)??{schemeReference:e.schemeReference,schemeName:e.schemeName,providerName:e.trusteeName,staffCount:0,amountP:0};p.staffCount++;p.amountP+=s.remittances.tier3P;voluntaryProviders.set(e.schemeReference,p);}
 const providerTotals=new Map<string,{schemeReference:string;providerName:string;schemeName:string;staffCount:number;amountP:number}>();
 for(const s of slips){const r=s.remittances;const p=providerTotals.get(r.schemeReference)??{schemeReference:r.schemeReference,providerName:r.providerName,schemeName:r.schemeName,staffCount:0,amountP:0};p.staffCount++;p.amountP+=r.tier2P;providerTotals.set(r.schemeReference,p);}
 if(grossP-employeePensionP-employeeTier3P-payeP!==netP||employeePensionP+employerPensionP!==tier1P+tier2P||grossP+employerPensionP+employerTier3P!==costP||netP+payeP+tier1P+tier2P+tier3P!==costP||employeeTier3P+employerTier3P!==tier3P||[...voluntaryProviders.values()].reduce((a,p)=>a+p.amountP,0)!==tier3P||[...providerTotals.values()].reduce((s,p)=>s+p.amountP,0)!==tier2P)throw new Error('Statutory totals do not reconcile');
 const identities=new Map((snapshot.statutoryIdentitySnapshot??[]).map(i=>[i.staffId,i]));
 const missingIdentityCount=ids.filter(id=>{const i=identities.get(id);return !i?.ssnitNumber||!i.taxpayerReference;}).length;
 return {missingIdentityCount,runId:run.id,period:run.period,runStatus:run.status,status:'draft_not_authorized',staffCount:slips.length,grossP,employeePensionP,employerPensionP,netP,payeP,tier1P,tier2P,costP,employeeTier3P,employerTier3P,tier3P,voluntaryProviders:[...voluntaryProviders.values()],totalStatutoryP:payeP+tier1P+tier2P+tier3P,providers:[...providerTotals.values()],limitations:['Not a statutory return or proof of payment','Staff references are unverified; statutory file layouts not yet implemented','Tier 3 assumes qualifying fund contributions within combined ceiling; special cases excluded']};
}
