import {test} from 'node:test';
import assert from 'node:assert/strict';
import {backendBase,backendTarget} from './backend-routing';
test('default demo and explicitly allocated loopback backend',()=>{
 assert.equal(backendBase({}),'http://127.0.0.1:4000/api/v1');
 const env={ISUSU_INSTANCE_CODE:'qa_one',ISUSU_API_BASE:'http://127.0.0.1:24400/api/v1'};
 assert.equal(backendBase(env),env.ISUSU_API_BASE);
 assert.throws(()=>backendBase({ISUSU_INSTANCE_CODE:'qa_one'}));
 assert.throws(()=>backendBase({...env,ISUSU_API_BASE:'http://127.0.0.1:4000/api/v1'}));
});
test('rejects noncanonical, remote and credential-bearing endpoints',()=>{
 for(const value of ['https://127.0.0.1:4000/api/v1','http://localhost:4000/api/v1','http://127.0.0.1:65536/api/v1','http://127.0.0.1:04000/api/v1','http://127.0.0.1:4000/api/v1/','http://127.0.0.1:4000/api/v1?x=1','http://user@127.0.0.1:4000/api/v1','http://example.invalid:4000/api/v1','http://127.1:4000/api/v1',''])assert.throws(()=>backendBase({ISUSU_API_BASE:value}));
});
test('encodes each API segment and rejects ambiguous paths',()=>{
 const base=backendBase({});
 assert.equal(backendTarget(base,['loans','abc-123','receipt'],'?limit=10'),base+'/loans/abc-123/receipt?limit=10');
 assert.equal(backendTarget(base,['health'],'?XTransformPort=4000'),base+'/health');
 assert.equal(backendTarget(base,['reports','test name'],''),base+'/reports/test%20name');
 for(const path of [[],['..'],['.'],['a/b'],['a\\b'],['%2e%2e'],[''],['a\u0000b']])assert.throws(()=>backendTarget(base,path,''));
});
