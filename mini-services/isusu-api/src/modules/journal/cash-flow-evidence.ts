import {completedPeriod,closeFingerprint,type CloseEntry} from './period-close';
import {journalTrialBalance} from './trial-balance';
import {accountMappingCoverage} from './account-mapping';
import {reviewedCatalog} from './opening-balance-evidence';
const controls=new Set(['1010 Cash on Hand — Teller Chest','1020 Mobile money settlement float','1030 Bank operating accounts']);
const categories=['operating','investing','financing'] as const;
type Category=typeof categories[number];
export type CashClassification={entryNo:string;category:Category;note:string};
const sum=(a:number,b:number)=>{const n=a+b;if(!Number.isSafeInteger(n))throw Error('Cash arithmetic limit');return n;};
export function cashFlowEvidence(period:string,entries:CloseEntry[],catalog:Parameters<typeof reviewedCatalog>[0],classifications:CashClassification[],now=new Date()){
 const c=reviewedCatalog(catalog,now),{start,cutoff}=completedPeriod(period,now),fingerprint=closeFingerprint(period,entries,now),report=journalTrialBalance(entries,start,cutoff),mapping=accountMappingCoverage(report.accounts);
 const cashRows=report.accounts.filter(r=>controls.has(r.account));let openingP=0,closingP=0;
 for(const r of cashRows){openingP=sum(openingP,r.openingP);closingP=sum(closingP,r.closingP);}
 const refs=new Set<string>(),movements:{entryNo:string;date:string;source:string|null;counterpartAccounts:string[];netP:number;kind:'classifiable'|'internal_control_transfer'|'ambiguous'}[]=[];
 for(const e of entries){if(refs.has(e.entryNo)||!e.entryNo)throw Error('Duplicate journal reference');refs.add(e.entryNo);if(e.date<start)continue;
  const cash=e.lines.filter(l=>controls.has(l.account));if(!cash.length)continue;
  const other=e.lines.filter(l=>!controls.has(l.account)),dr=cash.reduce((s,l)=>sum(s,l.debitP),0),cr=cash.reduce((s,l)=>sum(s,l.creditP),0),netP=sum(dr,-cr);
  const distinct=new Set(cash.map(l=>l.account));const kind=!other.length&&netP===0&&distinct.size>1?'internal_control_transfer':other.length&&(dr>0)!==(cr>0)?'classifiable':'ambiguous';
  movements.push({entryNo:e.entryNo,date:e.date.toISOString(),source:e.source,counterpartAccounts:[...new Set(other.map(l=>l.account))].sort(),netP,kind});
 }
 movements.sort((a,b)=>a.date.localeCompare(b.date)||a.entryNo.localeCompare(b.entryNo));
 if(movements.length>1000)throw Error('Complete cash movement limit exceeded');
 const classified=new Map<string,CashClassification>();
 for(const r of classifications){const note=r.note.trim();if(classified.has(r.entryNo)||!categories.includes(r.category)||note.length<5||note.length>500||!movements.some(m=>m.entryNo===r.entryNo&&m.kind==='classifiable'))throw Error('Invalid classification evidence');classified.set(r.entryNo,{entryNo:r.entryNo,category:r.category,note});}
 const totals=categories.map(category=>({category,inflowP:0,outflowP:0,netP:0}));let unclassifiedP=0,ambiguousP=0,internalCount=0,ambiguousCount=0,unclassifiedCount=0;
 const rows=movements.map(m=>{const assignment=classified.get(m.entryNo);if(m.kind==='internal_control_transfer')internalCount++;else if(m.kind==='ambiguous'){ambiguousCount++;ambiguousP=sum(ambiguousP,m.netP);}else if(!assignment){unclassifiedCount++;unclassifiedP=sum(unclassifiedP,m.netP);}else{const t=totals.find(x=>x.category===assignment.category)!;if(m.netP>0)t.inflowP=sum(t.inflowP,m.netP);else t.outflowP=sum(t.outflowP,-m.netP);t.netP=sum(t.inflowP,-t.outflowP);}return {...m,classification:assignment??null};});
 const classifiedNetP=totals.reduce((n,t)=>sum(n,t.netP),0),netChangeP=sum(closingP,-openingP);
 if(sum(sum(classifiedNetP,unclassifiedP),ambiguousP)!==netChangeP)throw Error('Cash movements do not reconcile to controls');
 const unresolvedLabels=mapping.legacy+mapping.conflicting+mapping.unmapped;
 const coverage=unresolvedLabels||ambiguousCount||unclassifiedCount?'incomplete':!cashRows.length?'empty':'arithmetic_match';
 return {status:'cash_flow_classification_evidence_only' as const,authorization:'not_authorized' as const,period,catalogReviewId:c.id,catalogHash:c.snapshotHash,journalHash:fingerprint.snapshotHash,entryCount:report.entryCount,openingP,closingP,netChangeP,classifiedNetP,unclassifiedP,ambiguousP,internalCount,ambiguousCount,unclassifiedCount,unresolvedLabels,coverage,totals,rows,limitations:['Only exact recorded cash, bank and mobile-money control accounts are included; cash-equivalent eligibility is not certified.','Operator-provided activity classifications require independent policy and accounting review. Internal transfers among these controls are excluded from net activity.','Mixed-direction cash movements and unresolved account labels prevent a complete classification. No inferred allocation or provider settlement.','Recorded cash-flow arithmetic is not a certified cash flow statement or regulatory submission.']};
}
