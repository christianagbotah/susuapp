import {accountLedger,type LedgerEvidence} from '../journal/account-ledger';
import {accountMappingCoverage} from '../journal/account-mapping';
import {completedPeriod,MAX_CLOSE_ENTRIES} from '../journal/period-close';
import {digest,reviewedCatalog} from '../journal/opening-balance-evidence';
import {compareBalanceEvidence,type EvidenceRow,type BalanceEvidence} from './statement-match';
export const cashAccounts={'1020':'1020 Mobile money settlement float','1030':'1030 Bank operating accounts'} as const;
export type CashAccount=keyof typeof cashAccounts;
export function treasuryBook(code:string,period:string,entries:LedgerEvidence[],catalog:Parameters<typeof reviewedCatalog>[0],now=new Date()){
 if(!Object.prototype.hasOwnProperty.call(cashAccounts,code)||entries.length>MAX_CLOSE_ENTRIES)throw Error('Unsupported complete book');
 const account=cashAccounts[code as CashAccount],{start,cutoff}=completedPeriod(period,now),c=reviewedCatalog(catalog,now);
 const ledger=accountLedger(account,entries,start,cutoff),mapping=accountMappingCoverage([...new Set(entries.flatMap(e=>e.lines.map(l=>l.account)))].map(account=>({account})));
 const book:EvidenceRow[]=[];let ambiguousEntries=0;
 for(const m of ledger.movements){
  const both=m.debitP>0&&m.creditP>0;if(both)ambiguousEntries++;
  for(const [direction,amountP,suffix] of [['in',m.debitP,':D'],['out',m.creditP,':C']] as const){
   if(!amountP)continue;const reference=m.entryNo+(both?suffix:'');if(reference.length>100||amountP>2147483647)throw Error('Unsupported book movement');
   book.push({id:reference,reference,date:m.date.slice(0,10),direction,amountP});
  }
 }
 if(book.length>1000||new Set(book.map(r=>r.id)).size!==book.length)throw Error('Complete book exceeds supported limits');
 const accountPresent=entries.some(e=>e.lines.some(l=>l.account===account)),unresolvedLabels=mapping.legacy+mapping.conflicting+mapping.unmapped;
 const bookBalance={openingP:ledger.openingP,closingP:ledger.closingP};if([bookBalance.openingP,bookBalance.closingP].some(n=>Math.abs(n)>2147483647))throw Error('Book amount exceeds supported comparison range');
 const journalHash=digest(JSON.stringify([...entries].sort((a,b)=>a.id.localeCompare(b.id)).map(e=>[e.id,e.entryNo,e.date.toISOString(),e.source,e.memo,[...e.lines].map(l=>[l.account,l.debitP,l.creditP]).sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b)))])));
 return {mode:'journal_backed_statement_v1' as const,accountCode:code,account,period,catalogReviewId:c.id,catalogHash:c.snapshotHash,journalHash,entryCount:ledger.entryCount,accountPresent,ambiguousEntries,unresolvedLabels,book,bookBalance,authorization:'not_authorized' as const};
}
export function journalStatementEvidence(book:ReturnType<typeof treasuryBook>,statement:EvidenceRow[],statementBalance:BalanceEvidence){
 if(statement.some(r=>!r.date.startsWith(book.period+'-')))throw Error('Statement rows must be in selected month');
 const normalized=statement.map(r=>({id:r.id.trim(),reference:r.reference.trim(),date:r.date,direction:r.direction,amountP:r.amountP})).sort((a,b)=>a.id.localeCompare(b.id));
 const report=compareBalanceEvidence(book.book,normalized,book.bookBalance,statementBalance);
 const blockers=!book.accountPresent||book.ambiguousEntries>0||book.unresolvedLabels>0||(!book.book.length&&!normalized.length);
 return {...book,statement:normalized,statementBalance:{openingP:statementBalance.openingP,closingP:statementBalance.closingP},report:{...report,arithmeticStatus:blockers?'requires_resolution':report.arithmeticStatus,limitations:[...report.limitations,'Book rows and balances are derived from the complete recorded journal cutoff, not operator-supplied book amounts.','Statement row IDs and the mapping to exact internal journal references are supplied by the operator; verify them against original external documents.','Combined control accounts are not provider-specific subledgers. Absent accounts, empty comparisons, ambiguous two-sided entries and unresolved labels require investigation.','No authentication of external settlement, payment authority or adjustment.']}};
}
