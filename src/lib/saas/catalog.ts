/** Proposed commercial catalog, not a billing or authorization service. */
export const features=['core_savings','rotating_susu','basic_reports','audit_security','data_export','loans','field_agents','advanced_accounting','sms','payroll','multi_branch_reporting','offline_capture','custom_domain','client_hosting'] as const;
export type Feature=typeof features[number];
const core:Feature[]=['core_savings','rotating_susu','basic_reports','audit_security','data_export','offline_capture'];
const starter:Feature[]=[...core,'loans','field_agents'];
const growth:Feature[]=[...starter,'advanced_accounting','sms','multi_branch_reporting'];
const pro:Feature[]=[...growth,'payroll'];
export const plans=[
 {id:'free',name:'Free',branches:1,monthlyP:0,features:core},
 {id:'starter',name:'Starter',branches:3,monthlyP:19900,features:starter},
 {id:'growth',name:'Growth',branches:5,monthlyP:39900,features:growth},
 {id:'professional',name:'Professional',branches:10,monthlyP:69900,features:pro},
 {id:'enterprise',name:'Enterprise',branches:null,monthlyP:null,features:[...pro,'custom_domain','client_hosting'] as Feature[]},
] as const;
export const catalogVersion='proposal-2026-11-30-v1';
const reserved=new Set(['www','api','admin','demo','billing','support','mail','auth','login','app','apps','status','portal','assets','static','cdn','plans','localhost','isusupro','lightworld','root','postgres','system','test','staging','origin','saas','ci','dist']);
export function planTenant(input:{slug:string;planId:string;branches:number;hosting:'managed'|'client'}){
 const slug=input.slug;
 if(typeof slug!=='string'||!/^[a-z][a-z0-9-]{1,21}[a-z0-9]$/.test(slug)||slug.includes('--')||reserved.has(slug))throw new Error('Choose a unique-looking 3–23 character lower-case institution code; availability is not checked.');
 const plan=plans.find(p=>p.id===input.planId);if(!plan)throw new Error('Unknown package');
 if(!Number.isSafeInteger(input.branches)||input.branches<1||input.branches>10000||(plan.branches!==null&&input.branches>plan.branches))throw new Error('Branch count exceeds the proposed package allowance');
 if(input.hosting!=='managed'&&input.hosting!=='client')throw new Error('Unknown hosting option');
 if(input.hosting==='client'&&!plan.features.includes('client_hosting'))throw new Error('Client hosting requires the proposed Enterprise package');
 const code=slug.replaceAll('-','_');
 return {status:'proposal_only' as const,catalogVersion,planId:plan.id,branches:input.branches,hosting:input.hosting,instanceCode:code,hostname:input.hosting==='managed'?`${slug}-isusu.lightworldtech.com`:null,database:`isusupro_${code}`,runtimeRole:`isusupro_${code}_app`,migrationRole:`isusupro_${code}_migration`,features:[...plan.features],availability:'not_checked' as const,subscription:'not_created' as const,activation:'disabled' as const};
}
