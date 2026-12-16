import type {Boundary} from '../../config/institution-boundary';
import {decryptMfaSeed,parseMfaKey,type MfaKey} from './mfa-credential';
const fail=():never=>{throw Error('MFA runtime configuration not verified');};
export type MfaRuntime={instance:string;active:MfaKey;keys:ReadonlyMap<string,MfaKey>};
export function mfaRuntimeConfig(boundary:Boundary,env:NodeJS.ProcessEnv):MfaRuntime|null{
 if(env.ISUSU_MFA_MODE===undefined&&env.ISUSU_MFA_KEYRING===undefined)return null;
 const instance=env.ISUSU_INSTANCE_CODE;
 if(boundary.kind!=='postgres_preview'||env.NODE_ENV!=='production'||env.ISUSU_MFA_MODE!=='isolated_rehearsal'||
    typeof instance!=='string'||!/^[a-z][a-z0-9_]{2,22}$/.test(instance)||boundary.database!=='isusupro_'+instance||
    typeof env.ISUSU_MFA_KEYRING!=='string'||Buffer.byteLength(env.ISUSU_MFA_KEYRING)>2048)return fail();
 try{
  const raw=JSON.parse(env.ISUSU_MFA_KEYRING);
  if(!raw||Object.keys(raw).sort().join(',')!=='active,keys'||typeof raw.active!=='string'||
     !Array.isArray(raw.keys)||raw.keys.length<1||raw.keys.length>4)return fail();
  const keys=new Map<string,MfaKey>();
  for(const entry of raw.keys){const k=parseMfaKey(JSON.stringify(entry));if(keys.has(k.id)||[...keys.values()].some(v=>v.bytes.equals(k.bytes)))return fail();keys.set(k.id,k);}
  const active=keys.get(raw.active);
  if(!active)return fail();
  return {instance,active,keys};
 }catch{return fail();}
}
let configured:MfaRuntime|null=null,initialized=false;
export function initializeMfaRuntime(boundary:Boundary,env:NodeJS.ProcessEnv){
 if(initialized)return fail();
 configured=mfaRuntimeConfig(boundary,env);initialized=true;
}
export function mfaRuntime():MfaRuntime|null{
 if(!initialized)return fail();
 return configured;
}
export function sessionMfaAllowed(
 credential:{state:string;enrollmentId:string}|null,
 session:{mfaEnrollmentId:string|null;mfaMethod:string|null},
 configured:boolean
):boolean{
 if(credential===null||credential.state==='pending')return session.mfaEnrollmentId===null&&session.mfaMethod===null;
 return credential.state==='active'&&configured===true&&
 /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(credential.enrollmentId)&&
 session.mfaEnrollmentId===credential.enrollmentId&&['totp','recovery'].includes(session.mfaMethod??'');
}

/** Authenticate the exact stored envelope, not merely the existence of a keyring. */
export function credentialKeyAvailable(credential:{state:string;enrollmentId:string;seedEnvelope:string}|null,userId:string,runtime:MfaRuntime|null):boolean{
 if(credential?.state!=='active'||!runtime)return false;
 try{const seed=decryptMfaSeed(credential.seedEnvelope,{instance:runtime.instance,userId,enrollmentId:credential.enrollmentId},runtime.keys);seed.fill(0);return true;}catch{return false;}
}
