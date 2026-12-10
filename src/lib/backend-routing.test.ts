import {test,expect} from 'bun:test';
import {backendBase,backendTarget} from './backend-routing';
test('default demo and explicitly allocated loopback backend',()=>{
 expect(backendBase({})).toBe('http://127.0.0.1:4000/api/v1');
 const env={ISUSU_INSTANCE_CODE:'qa_one',ISUSU_API_BASE:'http://127.0.0.1:24400/api/v1'};
 expect(backendBase(env)).toBe(env.ISUSU_API_BASE);
 expect(()=>backendBase({ISUSU_INSTANCE_CODE:'qa_one'})).toThrow();
 expect(()=>backendBase({...env,ISUSU_API_BASE:'http://127.0.0.1:4000/api/v1'})).toThrow();
});
test('rejects noncanonical, remote and credential-bearing endpoints',()=>{
 for(const value of ['https://127.0.0.1:4000/api/v1','http://localhost:4000/api/v1','http://127.0.0.1:65536/api/v1','http://127.0.0.1:04000/api/v1','http://127.0.0.1:4000/api/v1/','http://127.0.0.1:4000/api/v1?x=1','http://user@127.0.0.1:4000/api/v1','http://example.invalid:4000/api/v1','http://127.1:4000/api/v1',''])expect(()=>backendBase({ISUSU_API_BASE:value})).toThrow();
});
test('encodes each API segment and rejects ambiguous paths',()=>{
 const base=backendBase({});
 expect(backendTarget(base,['loans','abc-123','receipt'],'?limit=10')).toBe(base+'/loans/abc-123/receipt?limit=10');
 expect(backendTarget(base,['health'],'?XTransformPort=4000')).toBe(base+'/health');
 expect(backendTarget(base,['reports','test name'],'')).toBe(base+'/reports/test%20name');
 for(const path of [[],['..'],['.'],['a/b'],['a\\b'],['%2e%2e'],[''],['a\u0000b']])expect(()=>backendTarget(base,path,'')).toThrow();
});
