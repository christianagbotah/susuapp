/** Server-owned proposed feature mapping for the isolated rehearsal only.
 * Never infer entitlement from browser navigation or the selected plan label.
 * Financial and role controls are independent. No historical data is deleted. */
export const trialFeatures=[
 'core_savings','rotating_susu','basic_reports','audit_security','data_export','loans',
 'field_agents','advanced_accounting','sms','payroll','multi_branch_reporting','offline_capture'
] as const;
type SoftwareFeature=typeof trialFeatures[number];
const roots:Readonly<Record<string,SoftwareFeature>>=Object.freeze({
 auth:'audit_security',audit:'audit_security',users:'core_savings',
 notifications:'core_savings',wallets:'core_savings','wallets/savings-corrections':'advanced_accounting','wallets/withdrawal-reviews':'core_savings','wallets/individual-savings':'core_savings',
 transactions:'core_savings','transactions/transfer-corrections':'advanced_accounting',susu:'rotating_susu',loans:'loans',
 'cash-collection-corrections':'advanced_accounting','cash-collections':'field_agents','cash-custody-evidence':'field_agents','cash-intake-reconciliation':'field_agents',
 'integrations/hubtel':'audit_security',
 'accounting/manual-corrections':'advanced_accounting','accounting/catalog':'advanced_accounting','accounting/opening-balances':'advanced_accounting',
 'accounting/periods':'advanced_accounting','journal/cash-flow-evidence':'advanced_accounting',
 'journal/portfolio-reconciliation':'advanced_accounting','journal/source-reconciliation':'advanced_accounting',
 'journal/statement-evidence':'advanced_accounting','journal/year-end-evidence':'advanced_accounting',
 reconciliation:'advanced_accounting',payroll:'payroll','payroll/runs':'payroll',
 'payroll/tier2':'payroll','payroll/tier3':'payroll'
});
/** Unknown controller roots or methods deny. Journal reports remain on the
 * basic reporting tier; journal creation/reversal is an advanced feature.
 * The exact mapping requires commercial/accountant acceptance before launch. */
export function requiredSoftwareFeature(root:unknown,method:unknown,leaf:unknown=undefined):SoftwareFeature|null{
 if(typeof root!=='string'||typeof method!=='number'||![0,1,2,3,4,5,6,7,8].includes(method))return null;
 // A shared controller has both basic member history and advanced reconciliation.
 if(root==='integrations/payments'){
  if(method!==0)return null;
  if(leaf==='my-wallet-payments')return 'core_savings';
  if(leaf==='reconciliation-evidence')return 'advanced_accounting';
  return null;
 }
 if(root==='integrations/payments/refund-reviews'){
  if(method===0&&leaf==='')return 'advanced_accounting';
  if(method===1&&(leaf===''||leaf===':id/decision'))return 'advanced_accounting';
  return null;
 }
 if(root==='journal')return method===0?'basic_reports':'advanced_accounting';
 return Object.hasOwn(roots,root)?roots[root]:null;
}
export function verifiedSoftwareModules(modules:unknown,state:unknown):modules is string[]{
 if(!Array.isArray(modules)||!modules.length||modules.length>100||
    new Set(modules).size!==modules.length||modules.some(m=>typeof m!=='string'||
       ![...trialFeatures,'custom_domain','client_hosting'].includes(m)))return false;
 if(state==='trial')return modules.length===trialFeatures.length&&trialFeatures.every(f=>modules.includes(f));
 if(state!=='paid')return false;
 return ['core_savings','rotating_susu','basic_reports','audit_security','data_export','offline_capture'].every(f=>modules.includes(f));
}
// Exact proposed catalogue, independently checked against the customer-facing
// catalogue in CI. A paid tier cannot acquire extra modules through an altered
// entitlement row. Trial remains full-feature for its existing 15-day window.
const core:readonly string[]=Object.freeze(['core_savings','rotating_susu','basic_reports','audit_security','data_export','offline_capture']);
const starter=Object.freeze([...core,'loans','field_agents']);
const growth=Object.freeze([...starter,'advanced_accounting','sms','multi_branch_reporting']);
const professional=Object.freeze([...growth,'payroll']);
const packagePolicy=Object.freeze({
 free:{modules:core,branches:1},starter:{modules:starter,branches:3},growth:{modules:growth,branches:5},
 professional:{modules:professional,branches:10},enterprise:{modules:Object.freeze([...professional,'custom_domain','client_hosting']),branches:10000}
});
export function verifiedPackageModules(packageId:unknown,state:unknown,modules:unknown,branches:unknown):boolean{
 if(typeof packageId!=='string'||!Object.hasOwn(packagePolicy,packageId)||typeof branches!=='number'||!Number.isSafeInteger(branches)||branches<1||branches>10000||!verifiedSoftwareModules(modules,state))return false;
 if(state==='trial')return true;
 const policy=packagePolicy[packageId as keyof typeof packagePolicy];
 return branches<=policy.branches&&modules.length===policy.modules.length&&policy.modules.every(f=>modules.includes(f));
}
export function moduleAllows(modules:unknown,state:unknown,root:unknown,method:unknown,leaf:unknown=undefined){
 const feature=requiredSoftwareFeature(root,method,leaf);
 return feature!==null&&verifiedSoftwareModules(modules,state)&&modules.includes(feature);
}
/** Capacity changes must preserve historical accounts. This is a read-only
 * decision for future server-side enrolment/creation transactions, not a write. */
export function capacityReview(used:unknown,limit:unknown,additional:unknown){
 if(![used,limit,additional].every(v=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0&&v<=1000000)||
    (limit as number)<1)return {verified:false,allowAddition:false,retainExisting:true};
 const u=used as number,l=limit as number,a=additional as number;
 return {verified:true,allowAddition:u+a<=l,retainExisting:true,overLimit:Math.max(0,u-l)};
}
