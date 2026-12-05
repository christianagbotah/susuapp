import {payrollAccountCandidate} from '../journal/account-catalog';
import {PayrollSnapshot} from './draft-payslip';
import {statutorySummary} from './statutory-summary';
/** Proposed accounting classification only. No account IDs, ledger mutation or payment authority. */
export function draftAccrual(snapshot:PayrollSnapshot,run:{id:string;period:string;status:string;policyId:string}){
 const s=statutorySummary(snapshot,run);
 const lines=[
  {classification:'Gross salary expense',side:'debit',amountP:s.grossP},
  {classification:'Employer pension expense',side:'debit',amountP:s.employerPensionP},
  {classification:'Employer voluntary pension expense',side:'debit',amountP:s.employerTier3P},
  {classification:'Net salaries payable',side:'credit',amountP:s.netP},
  {classification:'PAYE payable',side:'credit',amountP:s.payeP},
  {classification:'Tier 1 / SSNIT payable',side:'credit',amountP:s.tier1P},
  ...s.providers.map(p=>({classification:'Tier 2 pension payable',side:'credit',amountP:p.amountP,schemeReference:p.schemeReference,providerName:p.providerName,schemeName:p.schemeName})),
  ...s.voluntaryProviders.map(p=>({classification:'Tier 3 pension payable',side:'credit',amountP:p.amountP,schemeReference:p.schemeReference,providerName:p.providerName,schemeName:p.schemeName})),
 ].filter(r=>r.amountP>0).map(r=>({...r,candidateAccount:payrollAccountCandidate(r.classification,r.side)}));
 const debitP=lines.filter(r=>r.side==='debit').reduce((sum,r)=>sum+r.amountP,0);
 const creditP=lines.filter(r=>r.side==='credit').reduce((sum,r)=>sum+r.amountP,0);
 if(!Number.isSafeInteger(debitP)||!Number.isSafeInteger(creditP)||debitP!==creditP||debitP!==s.costP)throw new Error('Proposed payroll accrual does not reconcile');
 return {runId:run.id,period:run.period,runStatus:run.status,status:'proposal_not_posted',debitP,creditP,lines,limitations:['Proposed classifications and candidate account mappings only; opening balances and mappings require accountant acceptance.','No ledger posting, salary payment or statutory settlement is authorized.','Restricted qualifying Tier 3 assumptions; exceptional payroll cases excluded.']};
}
