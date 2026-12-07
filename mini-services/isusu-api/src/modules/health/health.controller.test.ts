import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readiness} from './health.controller';

test('readiness exposes no row counts, connection URL or raw database response',async()=>{
 const r=await readiness(async()=>({users:12,balance:10000,secret:'private'}),()=>new Date('2026-11-30T00:00:00Z'));
 assert.deepEqual(r,{status:'ok',service:'isusu-api',version:'1.0.0',platform:'NestJS',timestamp:'2026-11-30T00:00:00.000Z',database:'reachable'});
});
test('readiness failure is generic HTTP 503 without exception details',async()=>{
 await assert.rejects(()=>readiness(async()=>{throw new Error('private connection information')}),(e:unknown)=>{const r=e as {getStatus:()=>number;message:string};return r.getStatus()===503&&r.message==='Database readiness check failed';});
});
