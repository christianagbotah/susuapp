import {test} from 'node:test';import assert from 'node:assert/strict';import {normalizeGhanaPhone,LoginThrottle} from './login-policy';
test('local and international aliases resolve to one identity',()=>{for(const s of ['0241234567','241234567','233241234567','+233 24 123 4567'])assert.equal(normalizeGhanaPhone(s),'0241234567');for(const s of ['+0241234567','02412345678','2330241234567','abc','++233241234567'])assert.equal(normalizeGhanaPhone(s),null);});
test('bounded attempt budget and expiry',()=>{const t=new LoginThrottle(2,1000,2);assert.equal(t.reserve('a',0),true);assert.equal(t.reserve('a',1),true);assert.equal(t.reserve('a',2),false);assert.equal(t.reserve('b',2),true);assert.equal(t.reserve('c',3),false);assert.equal(t.reserve('a',1001),true);t.clear('a');assert.equal(t.reserve('a',1002),true);});

import {loginBucketKey,nextLoginBucket,LOGIN_WINDOW_MS} from './durable-login-policy';
test('durable throttle identity is keyed, canonical and does not store the phone',()=>{const secret='synthetic-test-key-not-used-in-runtime';const phone=normalizeGhanaPhone('+233 24 123 4567')!;const key=loginBucketKey(phone,secret);assert.match(key,/^[0-9a-f]{64}$/);assert.equal(key,loginBucketKey('0241234567',secret));assert.notEqual(key,loginBucketKey(phone,secret+'different'));assert.notEqual(key,loginBucketKey('0241234568',secret));assert.throws(()=>loginBucketKey('+233241234567',secret));});
test('persisted attempts survive service replacement and do not extend their fixed window',()=>{const start=new Date('2026-12-01T00:00:00Z');let row=nextLoginBucket(null,start,'a')!;for(let n=2;n<=5;n++){row=nextLoginBucket(row,new Date(+start+n),'r'+n)!;assert.equal(row.attempts,n);assert.equal(+row.expiresAt,+start+LOGIN_WINDOW_MS);}assert.equal(nextLoginBucket(row,new Date(+start+LOGIN_WINDOW_MS-1),'blocked'),null);assert.equal(nextLoginBucket(row,new Date(+start+LOGIN_WINDOW_MS),'fresh')?.attempts,1);assert.throws(()=>nextLoginBucket({...row,attempts:6},start,'bad'));});

import {activeSessionEvidence,MAX_ACTIVE_SESSIONS,sessionAdmission} from './session-evidence';
test('active session list exposes only owner session metadata and current identity',()=>{const now=new Date('2026-12-01T12:00:00Z'),row={id:'s1',userId:'u',createdAt:new Date(+now-1000),expiresAt:new Date(+now+1000),revokedAt:null};assert.deepEqual(activeSessionEvidence([row,{...row,id:'s2'}],'u','s1',now),[{id:'s1',createdAt:row.createdAt.toISOString(),expiresAt:row.expiresAt.toISOString(),current:true},{id:'s2',createdAt:row.createdAt.toISOString(),expiresAt:row.expiresAt.toISOString(),current:false}]);for(const rows of [[],[{...row,userId:'foreign'}],[row,row],[{...row,revokedAt:now}],[{...row,expiresAt:now}]])assert.throws(()=>activeSessionEvidence(rows,'u','s1',now));});

test('session admission requires the unchanged verified credential and current identity',()=>{
 const now=new Date('2026-12-15T12:00:00Z'),expires=new Date(+now+3600000);
 const identity={id:'fixture-user',phone:'0240000017',role:'admin',passwordHash:'synthetic-hash'};
 assert.equal(sessionAdmission(identity,{...identity},0,expires,now),'allowed');
 for(const changed of [null,{...identity,id:'other'},{...identity,role:'customer'},{...identity,phone:'0240000018'},{...identity,passwordHash:'changed'},{...identity,passwordHash:null}])
  assert.equal(sessionAdmission(identity,changed,0,expires,now),'identity_changed');
 assert.equal(sessionAdmission({...identity,passwordHash:null},identity,0,expires,now),'identity_changed');
});
test('session admission uses the same bounded evidence capacity and rejects invalid timing',()=>{
 const now=new Date('2026-12-15T12:00:00Z'),expires=new Date(+now+3600000);
 const identity={id:'fixture-user',phone:'0240000017',role:'admin',passwordHash:'synthetic-hash'};
 assert.equal(sessionAdmission(identity,identity,MAX_ACTIVE_SESSIONS-1,expires,now),'allowed');
 for(const count of [MAX_ACTIVE_SESSIONS,MAX_ACTIVE_SESSIONS+1])assert.equal(sessionAdmission(identity,identity,count,expires,now),'capacity');
 for(const count of [-1,1.5,NaN,Infinity])assert.equal(sessionAdmission(identity,identity,count,expires,now),'invalid_evidence');
 for(const end of [now,new Date(+now-1),new Date(NaN)])assert.equal(sessionAdmission(identity,identity,0,end,now),'invalid_evidence');
 const row={id:'s1',userId:identity.id,createdAt:new Date(+now-1000),expiresAt:expires,revokedAt:null};
 const rows=Array.from({length:MAX_ACTIVE_SESSIONS},(_,i)=>({...row,id:'s'+(i+1)}));
 assert.equal(activeSessionEvidence(rows,identity.id,'s1',now).length,MAX_ACTIVE_SESSIONS);
 assert.throws(()=>activeSessionEvidence([...rows,{...row,id:'overflow'}],identity.id,'s1',now));
});
