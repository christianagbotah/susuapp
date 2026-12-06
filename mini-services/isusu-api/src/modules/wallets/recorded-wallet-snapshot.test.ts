import test from 'node:test';
import assert from 'node:assert/strict';
import {recordedWalletSnapshot} from './recorded-wallet-snapshot';
const owner='fixture-owner',date=new Date('2026-12-05T12:00:00Z');
const w={id:'w1',userId:owner,type:'main',status:'active',currency:'GHS',balanceP:1234,isDefault:true};
const t={id:'t1',userId:owner,type:'deposit',currency:'GHS',amountP:100,balanceAfterP:1234,status:'completed',date,reference:'TXN-QA',description:'Recorded test'};
test('exact recorded balance and activity only',()=>{const r=recordedWalletSnapshot(owner,date,[w],[t]);assert.equal(r.totalP,1234);assert.equal(r.activity[0].date,date.toISOString());assert.equal(r.externalPayments,'not_authorized');});
test('rejects foreign wallets, malformed amounts, duplicate main wallets and foreign activity',()=>{for(const rows of [[{...w,userId:'other'}],[{...w,balanceP:1.5}],[w,{...w,id:'w2'}]])assert.throws(()=>recordedWalletSnapshot(owner,date,rows,[]));assert.throws(()=>recordedWalletSnapshot(owner,date,[w],[{...t,userId:'other'}]));});
