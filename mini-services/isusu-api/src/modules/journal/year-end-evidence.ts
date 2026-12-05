import {accountCatalog} from './account-catalog';
import {accountMappingCoverage} from './account-mapping';
import {completedPeriod,closeFingerprint,type CloseEntry} from './period-close';
import {journalTrialBalance} from './trial-balance';
import {reviewedCatalog,digest} from './opening-balance-evidence';
type Closure={period:string;status:string;cutoff:Date;entryCount:number;snapshotHash:string;preparedBy:string;reviewedBy:string|null;reviewedAt:Date|null;reviewNote:string|null};
type Opening={day:string;status:string;evidenceJson:string;evidenceHash:string;preparedBy:string;reviewedBy:string|null;reviewedAt:Date|null;reviewNote:string|null};
const add=(a:number,b:number)=>{const n=a+b;if(!Number.isSafeInteger(n))throw Error('Annual arithmetic limit');return n;};
export function yearEndEvidence(year:string,entries:CloseEntry[],closures:Closure[],catalog:Parameters<typeof reviewedCatalog>[0],opening:Opening|null,now=new Date()){
 if(!/^20\d{2}$/.test(year))throw Error('Calendar year required');
 const {cutoff}=completedPeriod(year+'-12',now),start=new Date(year+'-01-01T00:00:00Z'),fp=closeFingerprint(year+'-12',entries,now);
 const report=journalTrialBalance(entries,start,cutoff),mapping=accountMappingCoverage(report.accounts);
 const months=Array.from({length:12},(_,i)=>{const period=year+'-'+String(i+1).padStart(2,'0'),{cutoff}=completedPeriod(period,now);
  const s=closeFingerprint(period,entries.filter(e=>e.date<cutoff),now),rows=closures.filter(c=>c.period===period&&c.status==='closed');const c=rows[0];
  const verified=rows.length===1&&+c.cutoff===+cutoff&&c.entryCount===s.entryCount&&c.snapshotHash===s.snapshotHash&&!!c.reviewedBy&&c.reviewedBy!==c.preparedBy&&!!c.reviewedAt&&c.reviewedAt<=now&&!!c.reviewNote?.trim();
  return {period,entryCount:s.entryCount,status:verified?'verified':rows.length?'mismatch':'missing'};
 });
 let chartReviewed=false;try{reviewedCatalog(catalog,now);chartReviewed=true;}catch{}
 let openingReviewed=false,openingArithmeticMatched=false;
 if(opening&&opening.day===year+'-01-01'&&opening.status==='reviewed'&&opening.reviewedBy&&opening.reviewedBy!==opening.preparedBy&&opening.reviewedAt&&opening.reviewedAt<=now&&opening.reviewNote?.trim()&&digest(opening.evidenceJson)===opening.evidenceHash){
  try{const e=JSON.parse(opening.evidenceJson);openingReviewed=e.status==='supplied_opening_evidence_only'&&e.authorization==='not_authorized'&&e.day===opening.day&&e.catalogReviewId===catalog?.id&&e.catalogHash===catalog?.snapshotHash;openingArithmeticMatched=openingReviewed&&e.coverage==='arithmetic_match';}catch{}
 }
 const exactLabels=mapping.legacy+mapping.conflicting+mapping.unmapped===0;
 let arithmetic:null|{periodIncomeP:number;periodExpenseP:number;periodResultP:number;unclosedPriorResultP:number;unclosedClosingResultP:number;candidateClosingLines:{account:string;debitP:number;creditP:number}[];candidateDebitP:number;candidateCreditP:number}=null;
 if(report.entryCount&&chartReviewed&&exactLabels){
  const types=new Map<string,string>(accountCatalog.map(a=>[a.code+' '+a.name,a.type]));let periodIncomeP=0,periodExpenseP=0,unclosedPriorResultP=0,unclosedClosingResultP=0;
  const candidateClosingLines:{account:string;debitP:number;creditP:number}[]=[];
  for(const a of report.accounts){const type=types.get(a.account);if(type!=='income'&&type!=='expense')continue;
   if(type==='income')periodIncomeP=add(periodIncomeP,a.creditP-a.debitP);else periodExpenseP=add(periodExpenseP,a.debitP-a.creditP);
   unclosedPriorResultP=add(unclosedPriorResultP,-a.openingP);unclosedClosingResultP=add(unclosedClosingResultP,-a.closingP);
   if(a.closingP)candidateClosingLines.push({account:a.account,debitP:Math.max(0,-a.closingP),creditP:Math.max(0,a.closingP)});
  }
  if(unclosedClosingResultP)candidateClosingLines.push({account:'3010 Retained Earnings',debitP:Math.max(0,-unclosedClosingResultP),creditP:Math.max(0,unclosedClosingResultP)});
  const candidateDebitP=candidateClosingLines.reduce((s,l)=>add(s,l.debitP),0),candidateCreditP=candidateClosingLines.reduce((s,l)=>add(s,l.creditP),0),periodResultP=add(periodIncomeP,-periodExpenseP);
  if(candidateDebitP!==candidateCreditP||add(unclosedPriorResultP,periodResultP)!==unclosedClosingResultP)throw Error('Annual close arithmetic inconsistent');
  arithmetic={periodIncomeP,periodExpenseP,periodResultP,unclosedPriorResultP,unclosedClosingResultP,candidateClosingLines,candidateDebitP,candidateCreditP};
 }
 const gates={recordedEntries:report.entryCount>0,currentChartReviewed:chartReviewed,exactCanonicalLabels:exactLabels,allMonthlyClosuresVerified:months.every(m=>m.status==='verified'),openingEvidenceReviewed:openingReviewed,openingArithmeticMatched,openingBalancesCertified:false,subledgersCertified:false,accountingPoliciesApproved:false,independentAnnualApproval:false};
 return {status:'year_end_evidence_only' as const,authorization:'not_authorized' as const,year,cutoff:cutoff.toISOString(),journalHash:fp.snapshotHash,entryCount:report.entryCount,yearEntryCount:report.periodEntries,months,gates,arithmetic,limitations:['Calendar-year arithmetic only, not a certified financial year-end close.','Every monthly cutoff is independently recomputed; skipped prior closures remain missing.','Candidate closing lines clear recorded cumulative income and expense balances, not only current-year activity. Prior unclosed results must be investigated; no posting date or retained-earnings treatment is authorized.','Opening review does not certify source documents, subledgers, impairment, tax, external settlement or accounting policy. No posting, reopening or regulatory filing.']};
}
