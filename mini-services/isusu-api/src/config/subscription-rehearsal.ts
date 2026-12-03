import type {Boundary} from './institution-boundary';

const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const slugPattern=/^[a-z][a-z0-9-]{1,21}[a-z0-9]$/;
const reserved=new Set(['www','api','admin','demo','billing','support','mail','auth','login','app','apps','status','portal','assets','static','cdn','plans','localhost','isusupro','lightworld','root','postgres','system','test','staging']);
const day=86400000;
const duration=15*day;
const fail=():never=>{throw new Error('Subscription rehearsal configuration not verified');};
const code=/^[a-z][a-z0-9_-]{1,39}$/;
export type BoundReaderConfig={tenant:string;hostname:string;minimumRevision:number;url:string};

/** Explicitly enabled only on a separately isolated synthetic PostgreSQL
 * workspace. Never allow this mode to turn a general demo into a live tenant.
 * Values are operator-owned configuration, not HTTP headers or user input.
 */
export function subscriptionRehearsalConfig(boundary:Boundary,env:NodeJS.ProcessEnv):BoundReaderConfig|null{
 const mode=env.ISUSU_SUBSCRIPTION_MODE;
 const keys=['ISUSU_SAAS_TENANT_ID','ISUSU_SAAS_HOSTNAME','ISUSU_SAAS_MIN_REVISION','ISUSU_SAAS_READER_URL'];
 if(mode===undefined&&keys.every(k=>env[k]===undefined))return null;
 if(mode!=='bound_trial_rehearsal'||boundary.kind!=='postgres_preview')return fail();
 const tenant=env.ISUSU_SAAS_TENANT_ID??'',hostname=env.ISUSU_SAAS_HOSTNAME??'';
 const rawRevision=env.ISUSU_SAAS_MIN_REVISION??'';
 const minimumRevision=Number(rawRevision);
 const suffix='-isusu.lightworldtech.com',slug=hostname.endsWith(suffix)?hostname.slice(0,-suffix.length):'';
 if(!uuid.test(tenant)||!slugPattern.test(slug)||slug.includes('--')||reserved.has(slug)||
   boundary.database!=='isusupro_'+slug.replaceAll('-','_')||!/^\d{1,7}$/.test(rawRevision)||
   !Number.isSafeInteger(minimumRevision)||minimumRevision<1||minimumRevision>1000000)return fail();
 // The proposed central registry database is distinct from the product domain DB.
 // The login is per tenant and must independently be bound by the central DBA.
 const login='lwsaas_product_'+tenant.replaceAll('-','');
 try{
   const u=new URL(env.ISUSU_SAAS_READER_URL??'');
   if(!['postgresql:','postgres:'].includes(u.protocol)||u.hostname!=='127.0.0.1'||!u.port||
      u.pathname!=='/lightworld_saas'||decodeURIComponent(u.username)!==login||
      !u.password||u.hash||u.searchParams.getAll('schema').length!==1||u.searchParams.get('schema')!=='saas'||
      [...u.searchParams.keys()].some(k=>k!=='schema'))return fail();
   u.searchParams.set('connection_limit','2');u.searchParams.set('connect_timeout','3');u.searchParams.set('pool_timeout','3');
   return {tenant,hostname,minimumRevision,url:u.toString()};
 }catch{return fail();}
}
export type EntitlementRow={product:unknown;tenant:unknown;hostname:unknown;package:unknown;
 revision:unknown;state:unknown;startsAt:unknown;paidUntil:unknown;graceUntil:unknown;
 modules:unknown;users:unknown;branches:unknown};
export type GateResult={status:200|402|403|503;revision?:number};
const validTime=(v:unknown):v is Date=>v instanceof Date&&Number.isFinite(+v);

/** Pure request decision from the actual bound registry row. Existing financial
 * and actor permission guards remain independent and mandatory. */
export function evaluateSubscriptionRow(rows:unknown,identity:Pick<BoundReaderConfig,'tenant'|'hostname'|'minimumRevision'>,startedAt:number,now:number):GateResult{
 if(!Number.isSafeInteger(startedAt)||!Number.isSafeInteger(now)||startedAt>now||now-startedAt>5000)return {status:503};
 if(!Array.isArray(rows)||rows.length!==1||!rows[0])return {status:403};
 const r=rows[0] as EntitlementRow;
 const rev=typeof r.revision==='bigint'?Number(r.revision):r.revision;
 if(r.product!=='isusupro'||r.tenant!==identity.tenant||r.hostname!==identity.hostname||
    typeof rev!=='number'||!Number.isSafeInteger(rev)||rev<identity.minimumRevision||rev>1000000)return {status:403};
 if(r.state==='revoked'||r.state==='suspended')return {status:403,revision:rev};
 if(!['trial','paid'].includes(String(r.state))||typeof r.package!=='string'||!code.test(r.package)||
    !validTime(r.startsAt)||!validTime(r.paidUntil)||!validTime(r.graceUntil)||
    !(+r.startsAt<+r.paidUntil&&+r.paidUntil<=+r.graceUntil&&+r.graceUntil-+r.paidUntil<=7*day)||
    now<+r.startsAt||!Array.isArray(r.modules)||r.modules.length<1||r.modules.length>100||
    new Set(r.modules).size!==r.modules.length||r.modules.some(m=>typeof m!=='string'||!code.test(m))||
    ![r.users,r.branches].every(v=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=1&&v<=1000000))return {status:403};
 if(r.state==='trial'&&(+r.paidUntil-+r.startsAt!==duration||+r.graceUntil!==+r.paidUntil))return {status:403};
 if(r.state==='paid'&&+r.paidUntil-+r.startsAt>367*day)return {status:403};
 return {status:now>=+r.graceUntil?402:200,revision:rev};
}
