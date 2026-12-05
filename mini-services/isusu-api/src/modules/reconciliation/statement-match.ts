export type EvidenceRow={id:string;reference:string;date:string;direction:'in'|'out';amountP:number};
/** Exact-reference reconciliation candidate, not a posting or proof of provider settlement. */
export function matchStatement(book:EvidenceRow[],statement:EvidenceRow[]){
 const validate=(rows:EvidenceRow[])=>{if(!Array.isArray(rows)||rows.length>1000)throw new RangeError('Unsupported statement size');const ids=new Set<string>();for(const r of rows){const date=new Date(r.date+'T00:00:00Z');if(!r.id||r.id.length>100||ids.has(r.id)||!r.reference?.trim()||r.reference.length>150||!/^\d{4}-\d{2}-\d{2}$/.test(r.date)||!Number.isFinite(date.getTime())||date.toISOString().slice(0,10)!==r.date||!['in','out'].includes(r.direction)||!Number.isSafeInteger(r.amountP)||r.amountP<1||r.amountP>2147483647)throw new RangeError('Invalid or duplicate evidence row');ids.add(r.id);}};
 validate(book);validate(statement);
 const index=(rows:EvidenceRow[])=>{const out=new Map<string,EvidenceRow[]>();for(const row of rows){const ref=row.reference.trim();const list=out.get(ref)??[];list.push(row);out.set(ref,list);}return out;};
 const b=index(book),s=index(statement),refs=[...new Set([...b.keys(),...s.keys()])].sort();
 const candidates:{reference:string;bookId:string;statementId:string;amountP:number;direction:'in'|'out'}[]=[],unresolved:{reference:string;bookIds:string[];statementIds:string[];reason:string}[]=[];
 for(const reference of refs){const x=b.get(reference)??[],y=s.get(reference)??[];const a=x[0],c=y[0];if(x.length===1&&y.length===1&&a.amountP===c.amountP&&a.direction===c.direction&&a.date===c.date)candidates.push({reference,bookId:a.id,statementId:c.id,amountP:a.amountP,direction:a.direction});else unresolved.push({reference,bookIds:x.map(r=>r.id),statementIds:y.map(r=>r.id),reason:x.length>1||y.length>1?'AMBIGUOUS_REFERENCE':!x.length?'STATEMENT_ONLY':!y.length?'BOOK_ONLY':a.amountP!==c.amountP?'AMOUNT_MISMATCH':a.direction!==c.direction?'DIRECTION_MISMATCH':'DATE_MISMATCH'});}
 const net=(rows:EvidenceRow[])=>rows.reduce((n,r)=>n+(r.direction==='in'?r.amountP:-r.amountP),0);
 return {status:'candidate_matches_only',authorization:'not_authorized',bookCount:book.length,statementCount:statement.length,candidates,unresolved,bookNetP:net(book),statementNetP:net(statement),differenceP:net(book)-net(statement),limitations:['Exact reference, date, direction and amount comparison only.','No opening or closing balance verification, settlement confirmation, adjustment or posting.','Duplicate references remain unresolved even if aggregate amounts match.']};
}

export type BalanceEvidence={openingP:number;closingP:number};
/** Independently supplied balance evidence, arithmetic only. A valid roll-forward is not authentication. */
export function compareBalanceEvidence(book:EvidenceRow[],statement:EvidenceRow[],bookBalance:BalanceEvidence,statementBalance:BalanceEvidence){
 const result=matchStatement(book,statement);
 const inspect=(e:BalanceEvidence,netP:number)=>{if(!e||![e.openingP,e.closingP].every(n=>Number.isSafeInteger(n)&&Math.abs(n)<=2147483647))throw new RangeError('Unsupported opening or closing balance');const expectedClosingP=e.openingP+netP;if(!Number.isSafeInteger(expectedClosingP))throw new RangeError('Balance arithmetic out of range');return {...e,expectedClosingP,varianceP:e.closingP-expectedClosingP,rollForwardMatches:e.closingP===expectedClosingP};};
 const b=inspect(bookBalance,result.bookNetP),s=inspect(statementBalance,result.statementNetP);const openingDifferenceP=b.openingP-s.openingP,closingDifferenceP=b.closingP-s.closingP;
 return {...result,bookBalance:b,statementBalance:s,openingDifferenceP,closingDifferenceP,arithmeticStatus:b.rollForwardMatches&&s.rollForwardMatches&&openingDifferenceP===0&&closingDifferenceP===0&&result.unresolved.length===0?'all_supplied_arithmetic_matches':'requires_resolution',limitations:[...result.limitations,'Opening and closing balances are supplied evidence, not authenticated bank statements. Arithmetic matching is not approval or proof of completeness.']};
}
