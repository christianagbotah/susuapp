export const reviewStates={cashCollections:['pending','accepted','exception'],cashIntake:['pending','matched','exception','rejected'],cashCustody:['pending','matched','exception','rejected'],openingBalances:['draft','reviewed','rejected'],statementComparisons:['draft','reviewed','rejected'],periodClosures:['draft','closed','rejected'],accountCatalog:['draft','reviewed','rejected']} as const;
export type ReviewFamily=keyof typeof reviewStates;
type Bucket={state:string;count:number};
export function controlReviewSummary(groups:Record<ReviewFamily,Bucket[]>,asOf:Date){
 if(!Number.isFinite(+asOf))throw Error('Invalid snapshot time');
 const families=Object.entries(reviewStates).map(([name,allowed])=>{
  const key=name as ReviewFamily,rows=groups[key],states=new Set<string>();let total=0,unknown=0;
  if(!Array.isArray(rows))throw Error('Missing review family');
  const counts=Object.fromEntries(allowed.map(s=>[s,0]));
  for(const r of rows){if(typeof r.state!=='string'||states.has(r.state)||!Number.isSafeInteger(r.count)||r.count<0)throw Error('Invalid status evidence');states.add(r.state);total+=r.count;if((allowed as readonly string[]).includes(r.state))counts[r.state]=r.count;else unknown+=r.count;}
  if(!Number.isSafeInteger(total))throw Error('Review count overflow');
  return {family:key,total,counts,unknown};
 });
 return {scope:'recorded_operational_review_counts_only',authorization:'not_authorized',asOf:asOf.toISOString(),families,limitations:['Counts cover recorded review history, including superseded or rejected records; not a current unresolved-case queue.','Zero recorded events do not demonstrate effective controls.','No AML risk assessment, identity verification, filing status, regulatory approval or financial certification is inferred.']};
}
