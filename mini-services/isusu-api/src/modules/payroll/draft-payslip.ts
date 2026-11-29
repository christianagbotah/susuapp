import {regularPayroll} from './payroll-calculation';
import {draftPensionReport} from './tier2-report';
export type PayrollSnapshot=ReturnType<typeof draftPensionReport>;
export function draftPayslip(snapshot:PayrollSnapshot,run:{id:string;period:string;status:string;policyId:string},staffId:string){
 const row=snapshot.rows.find(r=>r.staffId===staffId);
 if(!row)return null;
 if(snapshot.period!==run.period||row.period!==run.period||row.policyId!==run.policyId||!row.membership)throw new Error('Invalid payroll snapshot');
 const expected=regularPayroll({period:run.period,basicP:row.basicP,cashAllowancesP:row.cashAllowancesP});
 for(const [k,v] of Object.entries(expected)){if(row[k as keyof typeof expected]!==v)throw new Error('Snapshot values do not reconcile');}
 return {reference:`DRAFT-${run.id}-${staffId}`,runId:run.id,period:run.period,runStatus:run.status,status:'draft_not_authorized',policyId:run.policyId,employee:{id:row.staffId,staffCode:row.staffCode,name:row.name},earnings:{basicP:row.basicP,cashAllowancesP:row.cashAllowancesP,grossP:row.grossP},deductions:{employeePensionP:row.employeePensionP,payeP:row.payeP,totalP:row.employeePensionP+row.payeP},netP:row.netP,employer:{pensionP:row.employerPensionP,costP:row.employerCostP},remittances:{tier1P:row.tier1P,tier2P:row.tier2P,providerName:row.membership.provider.name,schemeName:row.membership.provider.schemeName,schemeReference:row.membership.provider.schemeReference,memberId:row.membership.memberId},notice:'DRAFT — not a paid or authorized payslip. Tier 2 is part of combined pension remittance, not an additional deduction.'};
}
