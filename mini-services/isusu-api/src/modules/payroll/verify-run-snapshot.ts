import {PayrollSnapshot} from './draft-payslip';
import {statutorySummary} from './statutory-summary';
export function verifyRunSnapshot(snapshot:PayrollSnapshot & {totals?:Record<string,number>},run:{id:string;period:string;status:string;policyId:string}){
 const s=statutorySummary(snapshot,run);
 const expected={grossP:s.grossP,employeePensionP:s.employeePensionP,employerPensionP:s.employerPensionP,tier1P:s.tier1P,tier2P:s.tier2P,payeP:s.payeP,netP:s.netP,employerCostP:s.costP,employeeTier3P:s.employeeTier3P,employerTier3P:s.employerTier3P,tier3P:s.tier3P};
 if(!snapshot.totals||snapshot.staffCount!==s.staffCount||snapshot.totalTier2P!==s.tier2P||snapshot.missingMembershipCount!==0||snapshot.unassignedTier2P!==0)throw new Error('Saved payroll header does not reconcile');
 for(const [key,value] of Object.entries(expected)){const actual=snapshot.totals[key]??(['employeeTier3P','employerTier3P','tier3P'].includes(key)?0:undefined);if(actual!==value)throw new Error('Saved payroll total mismatch');}
 return s;
}
