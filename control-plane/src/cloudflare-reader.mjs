import {createHash} from 'node:crypto';
import {cloudflareIpv4Transport} from './cloudflare-ipv4.mjs';
import {managedHostname,dnsPlan} from './dns-policy.mjs';
const endpoint='https://api.cloudflare.com/client/v4';
const zoneName='lightworldtech.com';
const fail=()=>{throw new Error('Cloudflare read verification failed');};
export function cloudflareReader({token,zoneId,transport=cloudflareIpv4Transport}){
 if(typeof token!=='string'||!/^[A-Za-z0-9_-]{20,256}$/.test(token)||typeof zoneId!=='string'||!/^[a-f0-9]{32}$/i.test(zoneId))fail();
 async function get(path,params){
  const url=new URL(endpoint+path);if(params)for(const [key,value] of Object.entries(params))url.searchParams.set(key,String(value));
  try{const response=await transport(url,{method:'GET',headers:{Authorization:`Bearer ${token}`,Accept:'application/json'},redirect:'error',cache:'no-store',signal:AbortSignal.timeout(10000)});if(!response.ok)fail();const data=await response.json();if(data?.success!==true||!Object.hasOwn(data,'result')||!Array.isArray(data.errors)||data.errors.length)fail();return data;}catch{fail();}
 }
 // Diagnostic status only. Never treat an active token as proof of zone access.
 async function diagnose(){
  let tokenStatus='unverified';
  try{const {result}=await get('/user/tokens/verify');if(result?.status==='active')tokenStatus='active';}catch{/* Account-scoped tokens may not use the user endpoint. */}
  try{await verifyZone();return {tokenStatus,zoneStatus:'verified_read_access',writePermission:'not_verified',activation:'disabled'};}catch{return {tokenStatus,zoneStatus:'not_verified',writePermission:'not_verified',activation:'disabled'};}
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
 async function createAfterClaim({slug,workspaceId,claimAttempt,reserveDispatch}){
  // The future private worker must provide an atomic, durable claim. No HTTP route or CLI invokes this method.
  if(typeof claimAttempt!=='function')throw new Error('Durable DNS authorization required');
  await verifyZone();const name=managedHostname(slug),input={slug,workspaceId,origin:'isusu-origin.lightworldtech.com',complete:true};
  const before=dnsPlan({...input,records:await exactRecords(name)});
  const result=(state,reason,recordId=null)=>({name,state,reason,recordId,activation:'disabled'});
  if(before.action==='review')return result('review',before.reason);
  // Existing records still require a matching durable authorization before they may be adopted.
  const operation=before.action==='create_proposal'?'create':'reconcile',existingRecordId=before.recordId??null;
  const claimTerms={workspaceId,name,origin:input.origin,operation,record:operation==='create'?before.record:null,existingRecordId};
  const termsSha=createHash('sha256').update(JSON.stringify(claimTerms)).digest('hex');
  let claim;try{claim=await claimAttempt({...claimTerms,termsSha});}catch{return result('review','CLAIM_NOT_VERIFIED');}
  if(claim?.decision!=='claimed'||claim.workspaceId!==workspaceId||claim.hostname!==name||claim.origin!==input.origin||claim.operation!==operation||claim.existingRecordId!==existingRecordId||claim.termsSha!==termsSha||typeof claim.attemptId!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(claim.attemptId))return result('review','CLAIM_NOT_VERIFIED');
  // Re-read for both operations. A claim to create cannot adopt an intervening
  // record; a claim to reconcile cannot adopt a replacement record or create.
  let fresh;try{fresh=dnsPlan({...input,records:await exactRecords(name)});}catch{return result('review','POST_CLAIM_LOOKUP_UNVERIFIED');}
  if(fresh.action==='review')return result('review',fresh.reason);
  if(operation==='reconcile')return fresh.action==='already_matches'&&fresh.recordId===existingRecordId?result('verified_record','OWNED_RECORD_MATCH',fresh.recordId):result('review','CLAIM_INVENTORY_CHANGED');
  if(fresh.action!=='create_proposal'||JSON.stringify(fresh.record)!==JSON.stringify(before.record))return result('review','CLAIM_INVENTORY_CHANGED');
  // The durable worker reserves dispatch in its own committed transaction.
  // A failed or duplicate reservation must never send a provider request.
  if(reserveDispatch!==undefined){
   try{if(typeof reserveDispatch!=='function'||await reserveDispatch({attemptId:claim.attemptId,termsSha})!==true)return result('review','DISPATCH_NOT_RESERVED');}catch{return result('review','DISPATCH_NOT_RESERVED');}
  }
  // Exactly one attempt, no blind retry, no update or delete. Provider response is not settlement evidence.
  try{await transport(new URL(endpoint+`/zones/${zoneId}/dns_records`),{method:'POST',headers:{Authorization:`Bearer ${token}`,Accept:'application/json','Content-Type':'application/json'},body:JSON.stringify(fresh.record),redirect:'error',cache:'no-store',signal:AbortSignal.timeout(10000)});}catch{/* Ambiguous outcome: independently re-read below. */}
  try{const after=dnsPlan({...input,records:await exactRecords(name)});if(after.action==='already_matches')return result('verified_record','OWNED_RECORD_MATCH',after.recordId);}catch{/* Do not retry or disclose provider response. */}
  return result('review','CREATE_OUTCOME_UNVERIFIED');
 }
 async function inspectProjectEndpoints(){await verifyZone();const result=[];for(const name of ['isusupro.lightworldtech.com','isusu-demo.lightworldtech.com','dist.lightworldtech.com','isusu-origin.lightworldtech.com']){const records=await exactRecords(name);const addresses=records.filter(r=>['A','AAAA','CNAME'].includes(r.type));result.push({name,recordStatus:addresses.length?'address_record_present':'no_address_record',addressRecordCount:addresses.length,proxied:addresses.length>0&&addresses.every(r=>r.proxied===true),authority:'read_only',activation:'disabled'});}return result;}
 async function inspectClaimedRecord({slug,workspaceId,operation,existingRecordId,termsSha}){
  const name=managedHostname(slug),origin='isusu-origin.lightworldtech.com';
  const input={slug,workspaceId,origin,complete:true};
  const empty=dnsPlan({...input,records:[]});
  if(operation!=='create'&&operation!=='reconcile'||operation==='create'&&existingRecordId!==null||operation==='reconcile'&&(typeof existingRecordId!=='string'||!existingRecordId))fail();
  const terms={workspaceId,name,origin,operation,record:operation==='create'?empty.record:null,existingRecordId};
  if(createHash('sha256').update(JSON.stringify(terms)).digest('hex')!==termsSha)fail();
  await verifyZone();
  const current=dnsPlan({...input,records:await exactRecords(name)});
  return current.action==='already_matches'&&(operation==='create'||current.recordId===existingRecordId)?{state:'owned_record_observed',recordId:current.recordId,activation:'disabled'}:{state:'unresolved',activation:'disabled'};
 }
 return {verifyZone,diagnose,inspectProjectEndpoints,createAfterClaim,inspectClaimedRecord,async inspectWorkspace({slug,workspaceId}){await verifyZone();const name=managedHostname(slug);const records=await exactRecords(name);const plan=dnsPlan({slug,workspaceId,origin:'isusu-origin.lightworldtech.com',records,complete:true});return {name,decision:plan.action,reason:plan.reason??null,authority:'read_only',writePermission:'not_verified',activation:'disabled'};}};
}
