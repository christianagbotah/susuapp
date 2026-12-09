import {createHash} from 'node:crypto';
import {accountCatalog,catalogVersion} from './account-catalog';
import {accountMappingCoverage} from './account-mapping';
import {closeFingerprint,completedPeriod,type CloseEntry} from './period-close';
import {journalTrialBalance} from './trial-balance';
import {openingEvidence,digest} from './opening-balance-evidence';
type Review={id?:string;status:string;version:string;snapshotJson:string;snapshotHash:string;preparedBy:string;reviewedBy:string|null;reviewedAt:Date|null;reviewNote:string|null};
type Close={status:string;period:string;cutoff:Date;snapshotHash:string;entryCount:number;preparedBy:string;reviewedBy:string|null;reviewedAt:Date|null;reviewNote:string|null};
const hash=(v:string)=>createHash('sha256').update(v).digest('hex');
const sum=(a:number,b:number)=>{const n=a+b;if(!Number.isSafeInteger(n))throw Error('Statement arithmetic limit');return n;};
type OpeningReview={id:string;day:string;status:string;evidenceJson:string;evidenceHash:string;preparedBy:string;reviewedBy:string|null;reviewedAt:Date|null;reviewNote:string|null;createdAt:Date};
export function reviewedOpeningMatch(day:string,entries:CloseEntry[],catalog:Review|null,records:OpeningReview[],now:Date):boolean{
 // Require exactly one independent review, exact canonical chart identity, and a fresh
 // reconstruction from the same stable journal snapshot. Supplied source references
 // are still not independently authenticated and cannot certify opening balances.
 try{
  if(records.length!==1||!catalog?.id)return false;
  const r=records[0];
  if(!r.id||r.day!==day||r.status!=='reviewed'||!r.preparedBy||!r.reviewedBy||r.preparedBy===r.reviewedBy||!r.reviewNote?.trim()||!r.reviewedAt||!Number.isFinite(+r.reviewedAt)||!Number.isFinite(+r.createdAt)||r.reviewedAt<r.createdAt||r.reviewedAt>now||r.evidenceJson.length>100000||digest(r.evidenceJson)!==r.evidenceHash)return false;
  const stored=JSON.parse(r.evidenceJson);
  if(!Array.isArray(stored.comparisons)||stored.comparisons.length!==accountCatalog.length)return false;
  const current=openingEvidence(day,stored.comparisons.map((x:{code:string;debitP:number;creditP:number;reference:string})=>({code:x.code,debitP:x.debitP,creditP:x.creditP,reference:x.reference})),entries.filter(e=>e.date<new Date(day+'T00:00:00Z')),{...catalog,id:catalog.id},now);
  return current.coverage==='arithmetic_match'&&current.entryCount>0&&digest(JSON.stringify(current))===r.evidenceHash;
 }catch{return false;}
}
export function statementEvidence(period:string,entries:CloseEntry[],catalog:Review|null,closure:Close|null,now=new Date(),openingReviews:OpeningReview[]=[]){
 const {start,cutoff}=completedPeriod(period,now);
 const fingerprint=closeFingerprint(period,entries,now),report=journalTrialBalance(entries,start,cutoff),mapping=accountMappingCoverage(report.accounts);
 const catalogJson=JSON.stringify({version:catalogVersion,accounts:accountCatalog});
 const catalogReviewed=!!catalog&&catalog.status==='reviewed'&&catalog.version===catalogVersion&&catalog.snapshotJson===catalogJson&&catalog.snapshotHash===hash(catalogJson)&&!!catalog.reviewedBy&&catalog.reviewedBy!==catalog.preparedBy&&!!catalog.reviewedAt&&catalog.reviewedAt<=now&&!!catalog.reviewNote?.trim();
 const closureVerified=!!closure&&closure.status==='closed'&&closure.period===period&&+closure.cutoff===+cutoff&&closure.snapshotHash===fingerprint.snapshotHash&&closure.entryCount===fingerprint.entryCount&&!!closure.reviewedBy&&closure.preparedBy!==closure.reviewedBy&&!!closure.reviewedAt&&closure.reviewedAt<=now&&!!closure.reviewNote?.trim();
 const canonicalCoverage=mapping.legacy===0&&mapping.conflicting===0&&mapping.unmapped===0;
 const gates={recordedEntries:report.entryCount>0,currentChartReviewed:catalogReviewed,exactCanonicalLabels:canonicalCoverage,periodFingerprintVerified:closureVerified,openingReviewMatched:reviewedOpeningMatch(start.toISOString().slice(0,10),entries,catalog,openingReviews,now),openingBalancesCertified:false,subledgersCertified:false,accountingPoliciesApproved:false,independentStatementApproval:false};
 // Calculate draft arithmetic only from reviewed exact canonical labels. Never merge aliases or assume missing opening balances.
 let arithmetic:null|{assetsP:number;liabilitiesP:number;equityP:number;unclosedResultP:number;positionDifferenceP:number;periodIncomeP:number;periodExpenseP:number;periodResultP:number;cashControlRows:{account:string;openingP:number;debitP:number;creditP:number;closingP:number}[]}=null;
 if(gates.recordedEntries&&catalogReviewed&&canonicalCoverage){
  const types=new Map<string,string>(accountCatalog.map(a=>[a.code+' '+a.name,a.type]));let assetsP=0,liabilitiesP=0,equityP=0,unclosedResultP=0,periodIncomeP=0,periodExpenseP=0;
  for(const r of report.accounts){const type=types.get(r.account);if(!type)throw Error('Unexpected account');switch(type){case 'asset':assetsP=sum(assetsP,r.closingP);break;case 'liability':liabilitiesP=sum(liabilitiesP,-r.closingP);break;case 'equity':equityP=sum(equityP,-r.closingP);break;case 'income':periodIncomeP=sum(periodIncomeP,r.creditP-r.debitP);unclosedResultP=sum(unclosedResultP,-r.closingP);break;case 'expense':periodExpenseP=sum(periodExpenseP,r.debitP-r.creditP);unclosedResultP=sum(unclosedResultP,-r.closingP);break;}}
  const positionDifferenceP=sum(sum(sum(assetsP,-liabilitiesP),-equityP),-unclosedResultP);if(positionDifferenceP!==0)throw Error('Position arithmetic inconsistent');
  arithmetic={assetsP,liabilitiesP,equityP,unclosedResultP,positionDifferenceP,periodIncomeP,periodExpenseP,periodResultP:sum(periodIncomeP,-periodExpenseP),cashControlRows:report.accounts.filter(r=>['1010 Cash on Hand — Teller Chest','1020 Mobile money settlement float','1030 Bank operating accounts'].includes(r.account))};
 }
 return {status:'statement_evidence_only' as const,authorization:'not_authorized' as const,period,cutoff:cutoff.toISOString(),entryCount:report.entryCount,periodEntries:report.periodEntries,snapshotHash:fingerprint.snapshotHash,gates,unresolvedLabels:mapping.legacy+mapping.conflicting+mapping.unmapped,arithmetic,limitations:['Recorded journal arithmetic only. A matching reviewed opening comparison is not certification of opening balances, external source documents or accounting policies; no official financial position or profit is certified.','Closing recorded equity plus unclosed income/expense balances is an arithmetic bridge, not an approved retained earnings computation.','Cash-control rows are journal movements, not a statement of cash flows; provider settlement, cash equivalents and activity classification need independent evidence.','No finalization, submission, adjusting journal or authority to release funds.']};
}
