import {randomUUID} from 'node:crypto';
import type {MfaCredential} from '@prisma/client';
import type {Tx} from '../../data/persistence';
import {
 generateMfaSeed,seedBase32,encryptMfaSeed,decryptMfaSeed,verifyTotpStep,generateRecoveryCodes,
 consumeRecoveryCode,validRecoveryDigests,MFA_ENROLLMENT_MS,RECOVERY_CODE_COUNT,type MfaKey,type MfaIdentity
} from './mfa-credential';

const invalid=():never=>{throw Error('MFA credential operation not authorized');};
function validTime(d:Date){return d instanceof Date&&Number.isFinite(+d);}
function owner(instance:string,userId:string,row:MfaCredential):MfaIdentity{
 if(!row||row.userId!==userId||!Number.isSafeInteger(row.revision)||row.revision<1)return invalid();
 return {instance,userId,enrollmentId:row.enrollmentId};
}
function digests(row:MfaCredential):string[]{
 if(typeof row.recoveryDigestsJson!=='string'||row.recoveryDigestsJson.length>1024)return invalid();
 let values:unknown;
 try{values=JSON.parse(row.recoveryDigestsJson);}catch{return invalid();}
 if(!validRecoveryDigests(values))return invalid();
 return values;
}
function pending(row:MfaCredential){
 return row.state==='pending'&&validTime(row.pendingExpiresAt!)&&row.activatedAt===null&&row.lastAcceptedStep===null&&digests(row).length===0;
}
function active(row:MfaCredential){
 return row.state==='active'&&row.pendingExpiresAt===null&&validTime(row.activatedAt!)&&
 typeof row.lastAcceptedStep==='number'&&Number.isSafeInteger(row.lastAcceptedStep)&&row.lastAcceptedStep>=0;
}
function checkTime(now:Date,row?:MfaCredential|null){
 if(!validTime(now)||row&&(!validTime(row.updatedAt)||row.updatedAt>now))return invalid();
}
function where(row:MfaCredential){
 return {userId:row.userId,enrollmentId:row.enrollmentId,revision:row.revision,state:row.state};
}
/** Internal storage operations only. The caller MUST authenticate the actor
 * and freshly verify the existing PIN before beginning or confirming enrollment.
 * Use a serializable transaction; return secrets only after its commit. No
 * HTTP routes or implicit enrollment/disable/recovery authority are provided. */
export async function beginMfaEnrollment(tx:Tx,instance:string,userId:string,key:MfaKey,now:Date){
 const previous=await tx.mfaCredential.findUnique({where:{userId}});
 checkTime(now,previous);
 if(previous&&(!pending(previous)||previous.pendingExpiresAt!>now))return invalid();
 const enrollmentId=randomUUID(),i={instance,userId,enrollmentId},seed=generateMfaSeed();
 try{
  const data={enrollmentId,state:'pending',seedEnvelope:encryptMfaSeed(seed,i,key),
   recoveryDigestsJson:'[]',pendingExpiresAt:new Date(+now+MFA_ENROLLMENT_MS),activatedAt:null,lastAcceptedStep:null,updatedAt:now};
  if(previous){
   owner(instance,userId,previous);
   const changed=await tx.mfaCredential.updateMany({where:where(previous),data:{...data,revision:{increment:1}}});
   if(changed.count!==1)return invalid();
  }else await tx.mfaCredential.create({data:{...data,userId,createdAt:now}});
  return {enrollmentId,secretBase32:seedBase32(seed),expiresAt:data.pendingExpiresAt.toISOString()};
 }finally{seed.fill(0);}
}
export async function confirmMfaEnrollment(tx:Tx,instance:string,userId:string,enrollmentId:string,code:string,keys:ReadonlyMap<string,MfaKey>,now:Date){
 const row=await tx.mfaCredential.findUnique({where:{userId}});
 if(!row)return invalid();
 checkTime(now,row);
 const i=owner(instance,userId,row);
 if(!pending(row)||row.enrollmentId!==enrollmentId||row.pendingExpiresAt!<=now)return invalid();
 const seed=decryptMfaSeed(row.seedEnvelope,i,keys);
 let step:number|null;
 try{step=verifyTotpStep(seed,code,+now,null);}finally{seed.fill(0);}
 if(step===null)return invalid();
 const recovery=generateRecoveryCodes(i);
 if(recovery.digests.length!==RECOVERY_CODE_COUNT)return invalid();
 const changed=await tx.mfaCredential.updateMany({where:where(row),data:{
  state:'active',pendingExpiresAt:null,activatedAt:now,lastAcceptedStep:step,
  recoveryDigestsJson:JSON.stringify(recovery.digests),revision:{increment:1},updatedAt:now
 }});
 if(changed.count!==1)return invalid();
 // Previously issued PIN-only sessions must not survive activation. The
 // caller must require a fresh login, and must never log recoveryCodes.
 await tx.authSession.updateMany({where:{userId,revokedAt:null},data:{revokedAt:now}});
 return {enrollmentId,recoveryCodes:recovery.codes};
}
/** Call only after a valid primary credential inside the SAME serializable
 * transaction as new session issuance. No factor => no authenticated session
 * for an active credential. There is no automatic reset or disable action. */
export async function consumeMfaProof(tx:Tx,instance:string,userId:string,proof:{kind:'totp'|'recovery';code:string},keys:ReadonlyMap<string,MfaKey>,now:Date){
 const row=await tx.mfaCredential.findUnique({where:{userId}});
 if(!row||!active(row))return invalid();
 checkTime(now,row);
 const i=owner(instance,userId,row),values=digests(row);
 if(!proof||typeof proof.code!=='string')return invalid();
 let data:{lastAcceptedStep?:number;recoveryDigestsJson?:string};
 if(proof.kind==='totp'){
  const seed=decryptMfaSeed(row.seedEnvelope,i,keys);
  let step:number|null;
  try{step=verifyTotpStep(seed,proof.code,+now,row.lastAcceptedStep);}finally{seed.fill(0);}
  if(step===null)return invalid();
  data={lastAcceptedStep:step};
 }else if(proof.kind==='recovery'){
  // A recovery code replaces the user's authenticator, not missing or invalid server key material.
  const seed=decryptMfaSeed(row.seedEnvelope,i,keys);seed.fill(0);
  const remaining=consumeRecoveryCode(values,proof.code,i);
  if(!remaining)return invalid();
  data={recoveryDigestsJson:JSON.stringify(remaining)};
 }else return invalid();
 const changed=await tx.mfaCredential.updateMany({where:where(row),data:{...data,revision:{increment:1},updatedAt:now}});
 if(changed.count!==1)return invalid();
 return {enrollmentId:row.enrollmentId,method:proof.kind};
}
