import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const {parse}=createRequire(import.meta.url)('../admin/enroll-lightworld-pilot-member.cjs');
const values=['Fixture Member','fixture@example.invalid','0240000001','customer','739251','837261'];
const raw=(a=values)=>a.join('\n')+'\n';
test('private enrollment accepts explicit non-admin roles and separate PINs',()=>{
 for(const role of ['customer','agent','treasurer','loan_officer','branch_manager','accountant','teller','field_supervisor','compliance_officer'])assert.equal(parse(raw(values.map((v,i)=>i===3?role:v))).role,role);
});
test('rejects elevated role, weak or shared PIN, malformed identity and surplus input',()=>{
 for(const [i,v] of [[3,'admin'],[3,'unknown'],[4,'123456'],[4,'999999'],[4,values[5]],[5,'x'],[0,' bad'],[1,'bad'],[2,'+233240000001']])assert.throws(()=>parse(raw(values.map((x,j)=>i===j?v:x))));
 assert.throws(()=>parse(raw([...values,'extra'])));
});
