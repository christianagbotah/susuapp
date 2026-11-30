/** Candidate account definitions for accountant review; no opening balances or posting authority. */
type AccountType='asset'|'liability'|'equity'|'income'|'expense';
export const catalogVersion='GH-MFI-CHART-DRAFT-v1';
const account=(code:string,name:string,type:AccountType,scope:string,legacyNames:string[]=[])=>({code,name,type,normalSide:type==='asset'||type==='expense'?'debit' as const:'credit' as const,scope,legacyNames});
export const accountCatalog=[
 account('1010','Cash on Hand — Teller Chest','asset','Cash custody'),
 account('1020','Mobile money settlement float','asset','Provider balances',['MTN MoMo Float']),
 account('1030','Bank operating accounts','asset','Bank balances',['GCB Bank — Operation Account']),
 account('1040','Loan Portfolio','asset','Principal receivable',['Loan Portfolio (Net)']),
 account('1050','Fixed Assets — Equipment','asset','Equipment'),
 account('2010','Member Savings Deposits (Susu)','liability','Member savings; never revenue'),
 account('2020','Suspected Fraud Hold','liability','Restricted customer balances'),
 account('2030','Member Wallet Liability','liability','Member wallet balances'),
 account('2040','Net salaries payable','liability','Payroll accrual'),
 account('2050','PAYE payable','liability','Payroll tax'),
 account('2060','Tier 1 / SSNIT payable','liability','Mandatory pension'),
 account('2070','Tier 2 pension payable','liability','Occupational schemes; separate scheme subledger'),
 account('2080','Tier 3 pension payable','liability','Voluntary schemes; separate scheme subledger'),
 account('3010','Retained Earnings','equity','Accumulated results'),
 account('4010','Susu Collection Income','income','Approved collection fees only; never customer principal'),
 account('4020','Loan Interest & Fee Income','income','Legacy combined classification requires interest/fee policy review',['Loan Interest Income']),
 account('5010','Agent Commission Expense','expense','Agent commissions'),
 account('5020','Staff Salaries','expense','Gross salary expense'),
 account('5030','Employer pension expense','expense','Mandatory employer pension'),
 account('5040','Employer voluntary pension expense','expense','Voluntary employer contribution'),
 account('5110','Loan Loss Provision','expense','Impairment expense; approved policy required'),
] as const;
const classificationCodes:Readonly<Record<string,string>>=Object.freeze({'Gross salary expense':'5020','Employer pension expense':'5030','Employer voluntary pension expense':'5040','Net salaries payable':'2040','PAYE payable':'2050','Tier 1 / SSNIT payable':'2060','Tier 2 pension payable':'2070','Tier 3 pension payable':'2080'});
export function payrollAccountCandidate(classification:string,side:string){const code=classificationCodes[classification];const row=accountCatalog.find(a=>a.code===code);if(!row||row.normalSide!==side)throw new Error('Unmapped payroll classification');return {code:row.code,name:row.name,catalogVersion,status:'proposed_not_approved' as const};}
