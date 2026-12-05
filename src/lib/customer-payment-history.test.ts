import {test} from 'node:test';
import assert from 'node:assert/strict';
import {validateWalletPaymentSnapshot,type WalletPaymentSnapshot} from './customer-payment-history';
const empty:WalletPaymentSnapshot={scope:'customer_recorded_wallet_payment_history_only',authorization:'not_authorized',asOf:'2026-12-05T12:00:00.000Z',limit:50,hasMore:false,rows:[]};
test('accepts bounded empty history',()=>assert.equal(validateWalletPaymentSnapshot(empty,'owner').rows.length,0));
test('rejects foreign records and unlinked success',()=>{const row={reference:'ISU-QA001',userId:'owner',provider:'hubtel' as const,mode:'sandbox' as const,status:'processing',amountP:1234,feeP:0,totalP:1234,currency:'GHS' as const,createdAt:'2026-12-05T11:00:00.000Z',settledAt:null,txnReference:null};assert.equal(validateWalletPaymentSnapshot({...empty,rows:[row]},'owner').rows.length,1);assert.throws(()=>validateWalletPaymentSnapshot({...empty,rows:[{...row,userId:'foreign'}]},'owner'));assert.throws(()=>validateWalletPaymentSnapshot({...empty,rows:[{...row,status:'success'}]},'owner'));});
