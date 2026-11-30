import {managedHostname,dnsPlan} from './dns-policy.mjs';
const endpoint='https://api.cloudflare.com/client/v4';
const zoneName='lightworldtech.com';
const fail=()=>{throw new Error('Cloudflare read verification failed');};
export function cloudflareReader({token,zoneId,transport=fetch}){
 if(typeof token!=='string'||!/^[A-Za-z0-9_-]{20,256}$/.test(token)||typeof zoneId!=='string'||!/^[a-f0-9]{32}$/i.test(zoneId))fail();
 async function get(path,params){
  const url=new URL(endpoint+path);if(params)for(const [key,value] of Object.entries(params))url.searchParams.set(key,String(value));
  try{const response=await transport(url,{method:'GET',headers:{Authorization:`Bearer ${token}`,Accept:'application/json'},redirect:'error',cache:'no-store',signal:AbortSignal.timeout(10000)});if(!response.ok)fail();const data=await response.json();if(data?.success!==true||!Object.hasOwn(data,'result')||!Array.isArray(data.errors)||data.errors.length)fail();return data;}catch{fail();}
 }
 async function verifyZone(){const {result:r}=await get(`/zones/${zoneId}`);if(r?.id!==zoneId||r.name!==zoneName||r.status!=='active'||r.type!=='full')fail();return {zone:zoneName,status:'verified_read_access',writePermission:'not_verified'};}
 async function exactRecords(name){
  const records=[];const seen=new Set();let pages;
  for(let page=1;page<=20;page++){
   const data=await get(`/zones/${zoneId}/dns_records`,{'name.exact':name,page,per_page:100});const info=data.result_info;
   if(!Array.isArray(data.result)||!info||info.page!==page||info.count!==data.result.length||!Number.isSafeInteger(info.total_pages)||info.total_pages<0||info.total_pages>20||!Number.isSafeInteger(info.total_count)||info.total_count<0||info.total_count>2000||(pages!==undefined&&pages!==info.total_pages))fail();
   pages=info.total_pages;
   for(const r of data.result){if(!r||r.name!==name||typeof r.id!=='string'||!r.id||seen.has(r.id))fail();seen.add(r.id);records.push(r);}
   if(page>=Math.max(1,pages)){if(records.length!==info.total_count)fail();return records;}
  }
  fail();
 }
 return {verifyZone,async inspectWorkspace({slug,workspaceId}){await verifyZone();const name=managedHostname(slug);const records=await exactRecords(name);const plan=dnsPlan({slug,workspaceId,origin:'isusu-origin.lightworldtech.com',records,complete:true});return {name,decision:plan.action,reason:plan.reason??null,authority:'read_only',writePermission:'not_verified',activation:'disabled'};}};
}
