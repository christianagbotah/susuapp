import {test} from 'node:test';
import assert from 'node:assert/strict';
import {validateWalletSnapshot,type WalletSnapshot} from './recorded-wallet-snapshot';
const base:WalletSnapshot={scope:'customer_recorded_wallet_snapshot_only',owner:'owner',asOf:'2026-12-05T12:00:00Z',currency:'GHS',totalP:1234,wallets:[{id:'w1',userId:'owner',type:'main',status:'active',currency:'GHS',balanceP:1234,isDefault:true}],activity:[],hasMoreActivity:false,externalPayments:'not_authorized'};
test('validates exact wallet total, no demo or foreign data',()=>{assert.equal(validateWalletSnapshot(base,'owner').totalP,1234);assert.throws(()=>validateWalletSnapshot({...base,totalP:100},'owner'));assert.throws(()=>validateWalletSnapshot(base,'foreign'));assert.throws(()=>validateWalletSnapshot({...base,wallets:[{...base.wallets[0],userId:'foreign'}]},'owner'));});
