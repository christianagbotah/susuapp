import {createHash} from 'node:crypto';
import {accountCatalog,catalogVersion} from './account-catalog';
import {accountMappingCoverage} from './account-mapping';
import {closeFingerprint,completedPeriod,type CloseEntry} from './period-close';
import {journalTrialBalance} from './trial-balance';
type Review={status:string;version:string;snapshotJson:string;snapshotHash:string;preparedBy:string;reviewedBy:string|null;reviewedAt:Date|null;reviewNote:string|null};
type Close={status:string;period:string;cutoff:Date;snapshotHash:string;entryCount:number;preparedBy:string;reviewedBy:string|null;reviewedAt:Date|null;reviewNote:string|null};
const hash=(v:string)=>createHash('sha256').update(v).digest('hex');
const sum=(a:number,b:number)=>{const n=a+b;if(!Number.isSafeInteger(n))throw Error('Statement arithmetic limit');return n;};
export function statementEvidence(period:string,entries:CloseEntry[],catalog:Review|null,closure:Close|null,now=new Date()){
 const {start,cutoff}=completedPeriod(period,now);
 const fingerprint=closeFingerprint(period,entries,now),report=journalTrialBalance(entries,start,cutoff),mapping=accountMappingCoverage(report.accounts);
 const catalogJson=JSON.stringify({version:catalogVersion,accounts:accountCatalog});
 const catalogReviewed=!!catalog&&catalog.status==='reviewed'&&catalog.version===catalogVersion&&catalog.snapshotJson===catalogJson&&catalog.snapshotHash===hash(catalogJson)&&!!catalog.reviewedBy&&catalog.reviewedBy!==catalog.preparedBy&&!!catalog.reviewedAt&&catalog.reviewedAt<=now&&!!catalog.reviewNote?.trim();
 const closureVerified=!!closure&&closure.status==='closed'&&closure.period===period&&+closure.cutoff===+cutoff&&closure.snapshotHash===fingerprint.snapshotHash&&closure.entryCount===fingerprint.entryCount&&!!closure.reviewedBy&&closure.preparedBy!==closure.reviewedBy&&!!closure.reviewedAt&&closure.reviewedAt<=now&&!!closure.reviewNote?.trim();
 const canonicalCoverage=mapping.legacy===0&&mapping.conflicting===0&&mapping.unmapped===0;
 const gates={recordedEntries:report.entryCount>0,currentChartReviewed:catalogReviewed,exactCanonicalLabels:canonicalCoverage,periodFingerprintVerified:closureVerified,openingBalancesCertified:false,subledgersCertified:false,accountingPoliciesApproved:false,independentStatementApproval:false};
 // Calculate draft arithmetic only from reviewed exact canonical labels. Never merge aliases or assume missing opening balances.
 let arithmetic:null|{assetsP:number;liabilitiesP:number;equityP:number;unclosedResultP:number;positionDifferenceP:number;periodIncomeP:number;periodExpenseP:number;periodResultP:number;cashControlRows:{account:string;openingP:number;debitP:number;creditP:number;closingP:number}[]}=null;
 if(gates.recordedEntries&&catalogReviewed&&canonicalCoverage){
  const types=new Map<string,string>(accountCatalog.map(a=>[a.code+' '+a.name,a.type]));let assetsP=0,liabilitiesP=0,equityP=0,unclosedResultP=0,periodIncomeP=0,periodExpenseP=0;
  for(const r of report.accounts){const type=types.get(r.account);if(!type)throw Error('Unexpected account');switch(type){case 'asset':assetsP=sum(assetsP,r.closingP);break;case 'liability':liabilitiesP=sum(liabilitiesP,-r.closingP);break;case 'equity':equityP=sum(equityP,-r.closingP);break;case 'income':periodIncomeP=sum(periodIncomeP,r.creditP-r.debitP);unclosedResultP=sum(unclosedResultP,-r.closingP);break;case 'expense':periodExpenseP=sum(periodExpenseP,r.debitP-r.creditP);unclosedResultP=sum(unclosedResultP,-r.closingP);break;}}
  const positionDifferenceP=sum(sum(sum(assetsP,-liabilitiesP),-equityP),-unclosedResultP);if(positionDifferenceP!==0)throw Error('Position arithmetic inconsistent');
  arithmetic={assetsP,liabilitiesP,equityP,unclosedResultP,positionDifferenceP,periodIncomeP,periodExpenseP,periodResultP:sum(periodIncomeP,-periodExpenseP),cashControlRows:report.accounts.filter(r=>['1010 Cash on Hand — Teller Chest','1020 Mobile money settlement float','1030 Bank operating accounts'].includes(r.account))};
 }
 return {status:'statement_evidence_only' as const,authorization:'not_authorized' as const,period,cutoff:cutoff.toISOString(),entryCount:report.entryCount,periodEntries:report.periodEntries,snapshotHash:fingerprint.snapshotHash,gates,unresolvedLabels:mapping.legacy+mapping.conflicting+mapping.unmapped,arithmetic,limitations:['Recorded journal arithmetic only. Opening balance evidence and accounting policy sign-off are not available; no official financial position or profit is certified.','Closing recorded equity plus unclosed income/expense balances is an arithmetic bridge, not an approved retained earnings computation.','Cash-control rows are journal movements, not a statement of cash flows; provider settlement, cash equivalents and activity classification need independent evidence.','No finalization, submission, adjusting journal or authority to release funds.']};
}
