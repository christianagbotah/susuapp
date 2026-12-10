import test from 'node:test';import assert from 'node:assert/strict';import {createHash} from 'node:crypto';
import {quoteLoan} from '../loans/loan-quote';import {projectExternalPayoutAccounting} from './external-payout-accounting';
const quoteJson=JSON.stringify(quoteLoan(10000,10,2,2,'months'));
const claim={id:'claim',loanId:'loan',reviewId:'review',clientReference:'QA1',providerReference:'provider',status:'accepted',claimHash:'a'.repeat(64)};
const review={id:'review',loanId:'loan',amountP:9800,quoteHash:createHash('sha256').update(quoteJson).digest('hex'),status:'reviewed',channel:'momo',preparedBy:'maker',reviewedBy:'checker'};
const loan={id:'loan',amountP:10000,term:2,termUnit:'months',quoteJson,status:'approved',disbursedAt:null};
const observation={id:'obs',claimId:'claim',payloadHash:'b'.repeat(64),providerReference:'provider',networkReference:'network',amountP:9800,feeP:30,currencyEvidence:'explicit_match'};
const statement={reference:'statement',providerReference:'provider',networkReference:'network',clientReference:'QA1',currency:'GHS',direction:'debit',debitP:9830,feeP:30,payloadHash:'c'.repeat(64)};
const input={claim,review,loan,observations:[observation],statement,reviewedFeeLimitP:50};
test('balances principal, contractual fee and separate institution-borne provider fee without touching member wallet',()=>{
 const x=projectExternalPayoutAccounting(input);
 assert.deepEqual(x.lines,[{account:'1040 Loan Portfolio',debitP:10000,creditP:0},{account:'UNMAPPED: institution-borne provider fee expense',debitP:30,creditP:0},{account:'1020 Mobile money settlement float',debitP:0,creditP:9830},{account:'4020 Loan Interest & Fee Income',debitP:0,creditP:200}]);
 assert.equal(x.debitP,10030);assert.equal(x.creditP,10030);assert.equal(x.walletChangeP,0);assert.equal(x.authorization,'not_authorized');assert.equal(x.feeAccountStatus,'unmapped_requires_accountant_review');
 const zero=projectExternalPayoutAccounting({...input,observations:[{...observation,feeP:0}],statement:{...statement,feeP:0,debitP:9800}});assert.equal(zero.lines.length,3);assert.equal(zero.feeAccountStatus,'not_applicable');
});
test('rejects missing currency, conflicting evidence, duplicate observations and changed original terms',()=>{
 for(const patch of [
  {observations:[]},{observations:[{...observation,currencyEvidence:'missing'}]},{observations:[observation,observation]},
  {observations:[observation,{...observation,id:'other',payloadHash:'d'.repeat(64),feeP:31}]},
  {observations:[{...observation,networkReference:'different'}]},{reviewedFeeLimitP:29},
  {claim:{...claim,status:'claimed'}},{review:{...review,reviewedBy:'maker'}},
  {loan:{...loan,status:'active'}},{loan:{...loan,quoteJson:quoteJson+' '}},{loan:{...loan,term:3}},
  {statement:{...statement,debitP:9800}},{statement:{...statement,currency:'USD'}},
  {statement:{...statement,direction:'credit'}},{statement:{...statement,providerReference:'foreign'}}
 ])assert.throws(()=>projectExternalPayoutAccounting({...input,...patch}));
});
test('observation order does not change candidate digest, changed evidence does',()=>{
 const other={...observation,id:'other',payloadHash:'d'.repeat(64),currencyEvidence:'missing'};
 const a=projectExternalPayoutAccounting({...input,observations:[other,observation]});
 const b=projectExternalPayoutAccounting({...input,observations:[observation,other]});
 assert.equal(a.sourceHash,b.sourceHash);assert.notEqual(a.sourceHash,projectExternalPayoutAccounting(input).sourceHash);
});
