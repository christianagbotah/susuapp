import test from 'node:test';
import assert from 'node:assert/strict';
import {recordedWalletPayments} from './customer-payment-history';
const asOf=new Date('2026-12-05T12:00:00Z'),createdAt=new Date('2026-12-05T11:00:00Z');
const row={reference:'ISU-QA001',userId:'fixture-owner',provider:'hubtel',mode:'sandbox',direction:'collection',purpose:'wallet_deposit',status:'processing',amountP:1234,feeP:0,totalP:1234,currency:'GHS',createdAt,settledAt:null,walletId:'fixture-wallet',settlement:null};
test('customer payment projection contains only recorded fields',()=>{const r=recordedWalletPayments([row],'fixture-owner',asOf,1);assert.equal(r.rows[0].amountP,1234);assert.equal(r.rows[0].txnReference,null);assert.equal('walletId' in r.rows[0],false);assert.equal('settlement' in r.rows[0],false);assert.equal(r.authorization,'not_authorized');});
test('foreign ownership and inconsistent success fail closed',()=>{for(const r of [{...row,userId:'foreign'},{...row,status:'success'},{...row,feeP:1},{...row,mode:'simulation'}])assert.throws(()=>recordedWalletPayments([r],'fixture-owner',asOf,1));});
test('recorded success requires a matching wallet settlement',()=>{const good={...row,status:'success',settledAt:asOf,settlement:{userId:row.userId,walletId:row.walletId,amountP:row.amountP,feeP:0,totalP:row.totalP,txnReference:'PAYMENT-'+row.reference}};assert.equal(recordedWalletPayments([good],row.userId,asOf,1).rows[0].txnReference,'PAYMENT-'+row.reference);assert.throws(()=>recordedWalletPayments([{...good,settlement:{...good.settlement,userId:'foreign'}}],row.userId,asOf,1));});
