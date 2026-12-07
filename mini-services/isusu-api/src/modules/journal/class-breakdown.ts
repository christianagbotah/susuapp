import {accountMappingCoverage} from './account-mapping';
const classes=['asset','liability','equity','income','expense','unclassified'] as const;
type Class=typeof classes[number];
type Row={account:string;openingP:number;debitP:number;creditP:number;closingP:number};
/** Arithmetic of exact recorded labels under the proposed catalog, never a certified statement. */
export function classBreakdown(accounts:readonly Row[]){
 const coverage=accountMappingCoverage(accounts);
 const groups=classes.map(type=>({type,labelCount:0,openingP:0,debitP:0,creditP:0,closingP:0}));
 const add=(a:number,b:number)=>{const n=a+b;if(!Number.isSafeInteger(a)||!Number.isSafeInteger(b)||!Number.isSafeInteger(n))throw Error('Invalid class arithmetic');return n;};
 for(const [i,r] of accounts.entries()){
  if(![r.openingP,r.debitP,r.creditP,r.closingP].every(Number.isSafeInteger)||r.debitP<0||r.creditP<0||add(add(r.openingP,r.debitP),-r.creditP)!==r.closingP)throw Error('Invalid journal row');
  const candidate=coverage.rows[i].candidate;const type=(candidate?.type??'unclassified') as Class;const g=groups.find(g=>g.type===type);if(!g)throw Error('Invalid proposed class');
  g.labelCount++;g.openingP=add(g.openingP,r.openingP);g.debitP=add(g.debitP,r.debitP);g.creditP=add(g.creditP,r.creditP);g.closingP=add(g.closingP,r.closingP);
 }
 const total=groups.reduce((t,g)=>({openingP:add(t.openingP,g.openingP),debitP:add(t.debitP,g.debitP),creditP:add(t.creditP,g.creditP),closingP:add(t.closingP,g.closingP)}),{openingP:0,debitP:0,creditP:0,closingP:0});
 if(total.openingP!==0||total.closingP!==0||total.debitP!==total.creditP)throw Error('Class totals do not reconcile');
 return {status:'candidate_class_arithmetic_only',authorization:'not_authorized',coverage:accounts.length===0?'empty':coverage.conflicting+coverage.unmapped>0?'partial':'complete_candidate',groups,total,limitations:['Positive net means debit; negative net means credit. Unclassified balances are never omitted.','Candidate classes are not approved. No opening balance certification, closing-entry adjustments, profit determination or cash-flow classification is inferred.']};
}
