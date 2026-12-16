import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import type {MfaCredential} from '@prisma/client';
import type {Tx} from '../../data/persistence';
import {parseMfaKey,seedBase32,encryptMfaSeed,decryptMfaSeed,rotateMfaSeed,totpAtStep,verifyTotpStep,generateRecoveryCodes,consumeRecoveryCode,validRecoveryDigests} from './mfa-credential';
import {beginMfaEnrollment,confirmMfaEnrollment,consumeMfaProof} from './mfa-credential-store';
const i={instance:'fixture_one',userId:'fixture-user',enrollmentId:'12345678-1234-4234-8234-123456789abc'};
const material={id:'fixture_v1',bytes:randomBytes(32)},keys=new Map([[material.id,material]]);
const seed=Buffer.from('12345678901234567890');
test('RFC TOTP vector, canonical Base32, replay and time window',()=>{
 assert.equal(seedBase32(seed),'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ');
 assert.equal(totpAtStep(seed,1),'287082');
 assert.equal(verifyTotpStep(seed,'287082',59000,null),1);
 assert.equal(verifyTotpStep(seed,'287082',59000,1),null);
 assert.equal(verifyTotpStep(seed,'287082',90000,null),null);
 assert.equal(verifyTotpStep(seed,287082,59000,null),null);
 assert.equal(verifyTotpStep(seed,'287082',NaN,null),null);
});
test('AES-GCM binds secret to exact institutional account and enrollment',()=>{
 const e=encryptMfaSeed(seed,i,material);
 assert.notEqual(e,encryptMfaSeed(seed,i,material));
 assert.ok(!e.includes(seed.toString())&&!e.includes(seedBase32(seed)));
 assert.deepEqual(decryptMfaSeed(e,i,keys),seed);
 for(const bad of [{...i,instance:'other_one'},{...i,userId:'other-user'},{...i,enrollmentId:'22345678-1234-4234-8234-123456789abc'}])
  assert.throws(()=>decryptMfaSeed(e,bad,keys));
 const j=JSON.parse(e);
 for(const field of ['ciphertext','nonce','tag']){
  const changed={...j,[field]:(j[field][0]==='A'?'B':'A')+j[field].slice(1)};
  assert.throws(()=>decryptMfaSeed(JSON.stringify(changed),i,keys));
 }
 assert.throws(()=>decryptMfaSeed(e,i,new Map()));
 assert.throws(()=>encryptMfaSeed(seed,{...i,instance:undefined!},material));
});
test('strict independent key format and rotation',()=>{
 const next={id:'fixture_v2',bytes:randomBytes(32)};
 assert.deepEqual(parseMfaKey(JSON.stringify({id:next.id,key:next.bytes.toString('base64url')})),next);
 for(const bad of [{id:'bad id',key:next.bytes.toString('base64url')},{id:next.id,key:'short'},{id:next.id,key:next.bytes.toString('base64url'),extra:1}])assert.throws(()=>parseMfaKey(JSON.stringify(bad)));
 const rotated=rotateMfaSeed(encryptMfaSeed(seed,i,material),i,keys,next);
 assert.deepEqual(decryptMfaSeed(rotated,i,new Map([[next.id,next]])),seed);
 assert.throws(()=>decryptMfaSeed(rotated,i,keys));
});
test('recovery secrets are distinct high-entropy one-time context-bound proofs',()=>{
 const {codes,digests}=generateRecoveryCodes(i);
 assert.equal(codes.length,10);assert.equal(new Set(codes).size,10);
 assert.ok(codes.every(x=>x.length===22));assert.ok(validRecoveryDigests(digests));
 assert.ok(!digests.some(d=>codes.includes(d)));
 const remaining=consumeRecoveryCode(digests,codes[0],i)!;
 assert.equal(remaining.length,9);
 assert.equal(consumeRecoveryCode(remaining,codes[0],i),null);
 assert.equal(consumeRecoveryCode(digests,codes[0],{...i,userId:'foreign'}),null);
 assert.equal(consumeRecoveryCode([...digests,digests[0]],codes[0],i),null);
 assert.equal(validRecoveryDigests(new Array(1)),false);
});
function fixture(){
 let row:MfaCredential|null=null,revocations=0,conflict=false;
 const tx={
  mfaCredential:{
   findUnique:async()=>row?structuredClone(row):null,
   create:async({data}:any)=>{if(row)throw Error('duplicate');row={...data,revision:1};return row;},
   updateMany:async({where,data}:any)=>{
    if(conflict||!row||row.revision!==where.revision||row.state!==where.state||row.enrollmentId!==where.enrollmentId||row.userId!==where.userId)return {count:0};
    row={...row,...data,revision:row.revision+1};return {count:1};
   }
  },
  authSession:{updateMany:async({where}:any)=>{assert.equal(where.userId,i.userId);revocations++;return {count:1};}}
 } as unknown as Tx;
 return {tx,row:()=>row!,revocations:()=>revocations,conflict:()=>{conflict=true;}};
}
const begin=Date.UTC(2026,11,15,12);
test('pending enrollment reserves identity, expires, and cannot activate without proof',async()=>{
 const f=fixture(),now=new Date(begin);
 const e=await beginMfaEnrollment(f.tx,i.instance,i.userId,material,now);
 assert.equal(f.row().state,'pending');assert.equal(f.row().recoveryDigestsJson,'[]');
 assert.ok(!f.row().seedEnvelope.includes(e.secretBase32));
 await assert.rejects(beginMfaEnrollment(f.tx,i.instance,i.userId,material,new Date(begin+1)));
 const secret=decryptMfaSeed(f.row().seedEnvelope,{...i,enrollmentId:e.enrollmentId},keys);
 const code=totpAtStep(secret,Math.floor(begin/30000));
 await assert.rejects(confirmMfaEnrollment(f.tx,i.instance,i.userId,e.enrollmentId,code,keys,new Date(begin+600000)));
 const second=await beginMfaEnrollment(f.tx,i.instance,i.userId,material,new Date(begin+600000));
 assert.notEqual(second.enrollmentId,e.enrollmentId);
 assert.equal(f.row().revision,2);
});
test('confirmation and proof consumption are revision-fenced; activated factor cannot be replaced',async()=>{
 const f=fixture(),now=new Date(begin);
 const e=await beginMfaEnrollment(f.tx,i.instance,i.userId,material,now);
 const secret=decryptMfaSeed(f.row().seedEnvelope,{...i,enrollmentId:e.enrollmentId},keys);
 const step=Math.floor(begin/30000),code=totpAtStep(secret,step);
 const recovery=await confirmMfaEnrollment(f.tx,i.instance,i.userId,e.enrollmentId,code,keys,now);
 assert.equal(f.revocations(),1);assert.equal(f.row().state,'active');assert.equal(f.row().lastAcceptedStep,step);
 assert.ok(!f.row().recoveryDigestsJson.includes(recovery.recoveryCodes[0]));
 await assert.rejects(beginMfaEnrollment(f.tx,i.instance,i.userId,material,new Date(begin+1)));
 await assert.rejects(consumeMfaProof(f.tx,i.instance,i.userId,{kind:'totp',code},keys,now));
 const nextCode=totpAtStep(secret,step+1);
 await consumeMfaProof(f.tx,i.instance,i.userId,{kind:'totp',code:nextCode},keys,new Date(begin+30000));
 assert.equal(f.row().lastAcceptedStep,step+1);
 await consumeMfaProof(f.tx,i.instance,i.userId,{kind:'recovery',code:recovery.recoveryCodes[0]},keys,new Date(begin+30001));
 assert.equal(JSON.parse(f.row().recoveryDigestsJson).length,9);
 const priorRevision=f.row().revision;
 const wrongKeys=new Map([[material.id,{id:material.id,bytes:randomBytes(32)}]]);
 await assert.rejects(consumeMfaProof(f.tx,i.instance,i.userId,{kind:'recovery',code:recovery.recoveryCodes[1]},wrongKeys,new Date(begin+30002)));
 assert.equal(f.row().revision,priorRevision);
 assert.equal(JSON.parse(f.row().recoveryDigestsJson).length,9);
 await assert.rejects(consumeMfaProof(f.tx,i.instance,i.userId,{kind:'recovery',code:recovery.recoveryCodes[0]},keys,new Date(begin+30002)));
 f.conflict();
 await assert.rejects(consumeMfaProof(f.tx,i.instance,i.userId,{kind:'recovery',code:recovery.recoveryCodes[1]},keys,new Date(begin+30003)));
 assert.equal(JSON.parse(f.row().recoveryDigestsJson).length,9);
});

import {credentialKeyAvailable,mfaRuntimeConfig,sessionMfaAllowed} from './mfa-runtime';
test('MFA keyring is explicitly scoped to a dedicated verified institutional runtime',()=>{
 const b={kind:'postgres_preview',database:'isusupro_fixture_one',role:'isusupro_fixture_one_app'} as const;
 const env={NODE_ENV:'production',ISUSU_INSTANCE_CODE:i.instance,ISUSU_MFA_MODE:'isolated_rehearsal',ISUSU_MFA_KEYRING:JSON.stringify({active:material.id,keys:[{id:material.id,key:material.bytes.toString('base64url')}]})};
 assert.equal(mfaRuntimeConfig(b,{}),null);
 assert.deepEqual(mfaRuntimeConfig(b,env)?.active,material);
 for(const patch of [{ISUSU_MFA_MODE:'live'},{ISUSU_INSTANCE_CODE:'other_one'},{NODE_ENV:'development'},{ISUSU_MFA_KEYRING:'{}'},{ISUSU_MFA_KEYRING:JSON.stringify({active:'missing',keys:[{id:material.id,key:material.bytes.toString('base64url')}]})}])
  assert.throws(()=>mfaRuntimeConfig(b,{...env,...patch}));
 assert.throws(()=>mfaRuntimeConfig({kind:'sqlite_preview'},env));
 assert.throws(()=>mfaRuntimeConfig(b,{ISUSU_MFA_KEYRING:env.ISUSU_MFA_KEYRING}));
});
test('active credential denies PIN-only, foreign-factor and unconfigured sessions',()=>{
 const blank={mfaEnrollmentId:null,mfaMethod:null};
 const active={state:'active',enrollmentId:i.enrollmentId};
 const proof={mfaEnrollmentId:i.enrollmentId,mfaMethod:'totp'};
 assert.equal(sessionMfaAllowed(null,blank,false),true);
 assert.equal(sessionMfaAllowed({...active,state:'pending'},blank,true),true);
 assert.equal(sessionMfaAllowed(active,blank,true),false);
 assert.equal(sessionMfaAllowed(active,proof,true),true);
 assert.equal(sessionMfaAllowed(active,{...proof,mfaMethod:'recovery'},true),true);
 assert.equal(sessionMfaAllowed(active,proof,false),false);
 assert.equal(sessionMfaAllowed(active,{...proof,mfaEnrollmentId:'foreign'},true),false);
 assert.equal(sessionMfaAllowed(active,{...proof,mfaMethod:'pin'},true),false);
 assert.equal(sessionMfaAllowed(null,proof,true),false);
});

test('active session verifies the envelope against exact key bytes, institution and user',()=>{
 const row={state:'active',enrollmentId:i.enrollmentId,seedEnvelope:encryptMfaSeed(seed,i,material)};
 const runtime={instance:i.instance,active:material,keys};
 assert.equal(credentialKeyAvailable(row,i.userId,runtime),true);
 const wrong={id:material.id,bytes:randomBytes(32)};
 assert.equal(credentialKeyAvailable(row,i.userId,{...runtime,keys:new Map([[wrong.id,wrong]])}),false);
 assert.equal(credentialKeyAvailable(row,i.userId,{...runtime,keys:new Map()}),false);
 assert.equal(credentialKeyAvailable(row,'another-user',runtime),false);
 assert.equal(credentialKeyAvailable(row,i.userId,{...runtime,instance:'other_one'}),false);
 assert.equal(credentialKeyAvailable(row,i.userId,null),false);
 assert.equal(credentialKeyAvailable({...row,seedEnvelope:'{}'},i.userId,runtime),false);
 assert.equal(credentialKeyAvailable(null,i.userId,runtime),false);
 const b={kind:'postgres_preview',database:'isusupro_fixture_one',role:'isusupro_fixture_one_app'} as const;
 const duplicate=material.bytes.toString('base64url');
 assert.throws(()=>mfaRuntimeConfig(b,{NODE_ENV:'production',ISUSU_INSTANCE_CODE:i.instance,ISUSU_MFA_MODE:'isolated_rehearsal',ISUSU_MFA_KEYRING:JSON.stringify({active:material.id,keys:[{id:material.id,key:duplicate},{id:'duplicate_key',key:duplicate}]})}));
});
