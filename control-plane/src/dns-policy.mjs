/** DNS planning only. No credentials, network access or mutation. */
const zone='lightworldtech.com';
const reserved=new Set(['www','api','admin','demo','billing','support','mail','auth','login','app','apps','status','portal','assets','static','cdn','plans','localhost','isusupro','lightworld','root','postgres','system','test','staging','origin','saas','ci','dist']);
export function managedHostname(slug){
 if(typeof slug!=='string'||!/^[a-z][a-z0-9-]{1,21}[a-z0-9]$/.test(slug)||slug.includes('--')||reserved.has(slug))throw new Error('Invalid institution slug');
 return `${slug}-isusu.${zone}`;
}
/** Inputs must come from the authorized control plane, not customer requests. Existing DNS is never overwritten. */
export function dnsPlan({slug,workspaceId,origin,records,complete}){
 const name=managedHostname(slug);
 if(typeof workspaceId!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(workspaceId))throw new Error('Invalid workspace identity');
 if(origin!=='isusu-origin.lightworldtech.com')throw new Error('Unapproved origin');
 if(complete!==true||!Array.isArray(records))return {action:'review',reason:'DNS_LOOKUP_INCOMPLETE',name};
 if(records.some(r=>!r||typeof r.name!=='string'||r.name.toLowerCase().replace(/\.$/,'')!==name))return {action:'review',reason:'DNS_LOOKUP_SCOPE_MISMATCH',name};
 const comment=`isusupro-workspace:${workspaceId.toLowerCase()}`;
 const expected={type:'CNAME',name,content:origin,proxied:true,ttl:1,comment};
 if(records.length===0)return {action:'create_proposal',record:expected,name,authority:'planning_only'};
 const r=records[0];
 if(records.length===1&&r.type==='CNAME'&&r.content===origin&&r.proxied===true&&r.ttl===1&&r.comment===comment&&typeof r.id==='string'&&r.id.length>0)return {action:'already_matches',name,recordId:r.id,authority:'planning_only'};
 return {action:'review',reason:'EXISTING_DNS_CONFLICT',name};
}
