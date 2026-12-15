import {createCipheriv,createDecipheriv,createHmac,createHash,randomBytes,timingSafeEqual} from 'node:crypto';

const keyIdPattern=/^[a-z][a-z0-9_-]{0,31}$/;
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const instancePattern=/^[a-z][a-z0-9_]{2,22}$/;
const userPattern=/^[A-Za-z0-9_-]{1,128}$/;
const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const fail=():never=>{throw Error('MFA credential evidence invalid');};
export const RECOVERY_CODE_COUNT=10;
export const MFA_ENROLLMENT_MS=10*60*1000;
export type MfaIdentity={instance:string;userId:string;enrollmentId:string};
export type MfaKey={id:string;bytes:Buffer};
type Envelope={v:1;kid:string;nonce:string;ciphertext:string;tag:string};

function identity(i:MfaIdentity){
 if(!i||typeof i.instance!=='string'||typeof i.userId!=='string'||typeof i.enrollmentId!=='string'||!instancePattern.test(i.instance)||!userPattern.test(i.userId)||!uuid.test(i.enrollmentId))return fail();
 return [i.instance,i.userId,i.enrollmentId];
}
function key(k:MfaKey){
 if(!k||typeof k.id!=='string'||!keyIdPattern.test(k.id)||!Buffer.isBuffer(k.bytes)||k.bytes.length!==32)return fail();
 return k;
}
function canonicalBase64(value:unknown,length:number){
 if(typeof value!=='string'||!/^[A-Za-z0-9_-]+$/.test(value))return fail();
 const b=Buffer.from(value,'base64url');
 if(b.length!==length||b.toString('base64url')!==value)return fail();
 return b;
}
export function parseMfaKey(raw:unknown):MfaKey{
 if(typeof raw!=='string'||Buffer.byteLength(raw)>256)return fail();
 try{
  const r=JSON.parse(raw);
  if(!r||typeof r!=='object'||Array.isArray(r)||Object.keys(r).sort().join(',')!=='id,key')return fail();
  return key({id:r.id,bytes:canonicalBase64(r.key,32)});
 }catch{return fail();}
}
export function generateMfaSeed(){return randomBytes(20);}
export function seedBase32(seed:Buffer):string{
 if(!Buffer.isBuffer(seed)||seed.length!==20)return fail();
 let out='',bits=0,value=0;
 for(const b of seed){value=(value<<8)|b;bits+=8;while(bits>=5){bits-=5;out+=alphabet[(value>>bits)&31];}}
 if(bits)out+=alphabet[(value<<(5-bits))&31];
 return out;
}
function aad(i:MfaIdentity,kid:string){
 return Buffer.from(JSON.stringify(['isusupro-mfa-seed',1,kid,...identity(i)]),'utf8');
}
export function encryptMfaSeed(seed:Buffer,i:MfaIdentity,material:MfaKey):string{
 if(!Buffer.isBuffer(seed)||seed.length!==20)return fail();
 const k=key(material),nonce=randomBytes(12);
 const cipher=createCipheriv('aes-256-gcm',k.bytes,nonce,{authTagLength:16});
 cipher.setAAD(aad(i,k.id));
 const ciphertext=Buffer.concat([cipher.update(seed),cipher.final()]);
 const envelope:Envelope={v:1,kid:k.id,nonce:nonce.toString('base64url'),ciphertext:ciphertext.toString('base64url'),tag:cipher.getAuthTag().toString('base64url')};
 return JSON.stringify(envelope);
}
export function decryptMfaSeed(raw:unknown,i:MfaIdentity,keys:ReadonlyMap<string,MfaKey>):Buffer{
 if(typeof raw!=='string'||Buffer.byteLength(raw)>512)return fail();
 try{
  const r=JSON.parse(raw) as Envelope;
  if(!r||Object.keys(r).sort().join(',')!=='ciphertext,kid,nonce,tag,v'||r.v!==1||typeof r.kid!=='string'||!keyIdPattern.test(r.kid))return fail();
  const k=key(keys.get(r.kid)!);
  if(k.id!==r.kid)return fail();
  const decipher=createDecipheriv('aes-256-gcm',k.bytes,canonicalBase64(r.nonce,12),{authTagLength:16});
  decipher.setAAD(aad(i,r.kid));decipher.setAuthTag(canonicalBase64(r.tag,16));
  const seed=Buffer.concat([decipher.update(canonicalBase64(r.ciphertext,20)),decipher.final()]);
  if(seed.length!==20)return fail();
  return seed;
 }catch{return fail();}
}
export function rotateMfaSeed(raw:unknown,i:MfaIdentity,keys:ReadonlyMap<string,MfaKey>,next:MfaKey){
 const seed=decryptMfaSeed(raw,i,keys);
 try{return encryptMfaSeed(seed,i,next);}finally{seed.fill(0);}
}
const validStep=(s:unknown):s is number=>typeof s==='number'&&Number.isSafeInteger(s)&&s>=0&&s<=2147483647;
export function totpAtStep(seed:Buffer,step:number):string{
 if(!Buffer.isBuffer(seed)||seed.length!==20||!validStep(step))return fail();
 const counter=Buffer.alloc(8);counter.writeBigUInt64BE(BigInt(step));
 const h=createHmac('sha1',seed).update(counter).digest(),offset=h[h.length-1]&15;
 return ((h.readUInt32BE(offset)&0x7fffffff)%1000000).toString().padStart(6,'0');
}
/** Returns the accepted counter, never accepts a reused or older counter. The
 * caller must persist it atomically with the authenticated session/operation. */
export function verifyTotpStep(seed:Buffer,code:unknown,nowMs:number,lastAcceptedStep:number|null):number|null{
 if(typeof code!=='string'||!/^\d{6}$/.test(code)||!Number.isSafeInteger(nowMs)||nowMs<0||
    (lastAcceptedStep!==null&&!validStep(lastAcceptedStep)))return null;
 const step=Math.floor(nowMs/30000);
 if(!validStep(step))return null;
 let match:number|null=null,count=0;
 for(const candidate of [step-1,step,step+1]){
  if(!validStep(candidate))continue;
  if(timingSafeEqual(Buffer.from(code),Buffer.from(totpAtStep(seed,candidate)))){
   count++;if(lastAcceptedStep===null||candidate>lastAcceptedStep)match=candidate;
  }
 }
 return count===1?match:null;
}
function recoveryDigest(code:string,i:MfaIdentity){
 const raw=canonicalBase64(code,16);
 return createHash('sha256').update(JSON.stringify(['isusupro-mfa-recovery',1,...identity(i)])).update(raw).digest('hex');
}
export function generateRecoveryCodes(i:MfaIdentity){
 identity(i);
 const codes=Array.from({length:RECOVERY_CODE_COUNT},()=>randomBytes(16).toString('base64url'));
 const digests=codes.map(c=>recoveryDigest(c,i));
 if(new Set(digests).size!==RECOVERY_CODE_COUNT)return fail();
 return {codes,digests};
}
export function validRecoveryDigests(values:unknown):values is string[]{
 return Array.isArray(values)&&values.length<=RECOVERY_CODE_COUNT&&[...values].every(x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x))&&new Set(values).size===values.length;
}
/** Consume a one-time recovery proof. Store only the resulting digests.
 * Must be committed with session issuance under a serializable transaction. */
export function consumeRecoveryCode(values:unknown,code:unknown,i:MfaIdentity):string[]|null{
 if(!validRecoveryDigests(values)||typeof code!=='string')return null;
 let digest:Buffer;
 try{digest=Buffer.from(recoveryDigest(code,i),'hex');}catch{return null;}
 let index=-1;
 for(let n=0;n<values.length;n++)if(timingSafeEqual(digest,Buffer.from(values[n],'hex')))index=n;
 return index<0?null:values.filter((_,n)=>n!==index);
}
