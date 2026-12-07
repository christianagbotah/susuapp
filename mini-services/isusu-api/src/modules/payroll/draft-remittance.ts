import {draftPayslip,PayrollSnapshot} from './draft-payslip';
import {statutorySummary} from './statutory-summary';
/** Staff-level draft reconciliation; not an agency submission format. */
export function draftRemittance(snapshot:PayrollSnapshot,run:{id:string;period:string;status:string;policyId:string}){
 const summary=statutorySummary(snapshot,run);
 const rows=snapshot.rows.map(row=>{const s=draftPayslip(snapshot,run,row.staffId)!;const v=s.remittances.voluntaryElection;return {staffId:row.staffId,staffCode:row.staffCode,name:row.name,payeP:s.deductions.payeP,tier1P:s.remittances.tier1P,tier2P:s.remittances.tier2P,tier2SchemeReference:s.remittances.schemeReference,tier3EmployeeP:s.deductions.employeeTier3P,tier3EmployerP:s.employer.employerTier3P,tier3P:s.remittances.tier3P,tier3SchemeReference:v?.schemeReference??null};});
 const groups=(kind:'tier2'|'tier3')=>{const ref=kind==='tier2'?'tier2SchemeReference':'tier3SchemeReference';const amt=kind==='tier2'?'tier2P':'tier3P';const m=new Map<string,{schemeReference:string;staffCount:number;amountP:number}>();for(const row of rows){if(!row[amt])continue;const r=row[ref];if(!r)throw new Error('Missing scheme reference');const g=m.get(r)??{schemeReference:r,staffCount:0,amountP:0};g.staffCount++;g.amountP+=row[amt];m.set(r,g);}return [...m.values()].sort((a,b)=>a.schemeReference.localeCompare(b.schemeReference));};
 const tier2Groups=groups('tier2'),tier3Groups=groups('tier3');
 const sum=(k:'payeP'|'tier1P'|'tier2P'|'tier3P'|'tier3EmployeeP'|'tier3EmployerP')=>rows.reduce((n,r)=>n+r[k],0);
 if(sum('payeP')!==summary.payeP||sum('tier1P')!==summary.tier1P||sum('tier2P')!==summary.tier2P||sum('tier3P')!==summary.tier3P||sum('tier3EmployeeP')!==summary.employeeTier3P||sum('tier3EmployerP')!==summary.employerTier3P)throw new Error('Remittance detail does not reconcile');
 return {runId:run.id,period:run.period,runStatus:run.status,status:'draft_reconciliation_only',authorization:'not_authorized',staffCount:rows.length,rows,tier2Groups,tier3Groups,totals:{payeP:summary.payeP,tier1P:summary.tier1P,tier2P:summary.tier2P,tier3P:summary.tier3P,totalP:summary.totalStatutoryP},limitations:['Internal reconciliation only; not a statutory return or provider upload file.','Personal statutory and member references are deliberately omitted.','No remittance, settlement or payment authorization.']};
}
