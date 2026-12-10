import test from 'node:test';import assert from 'node:assert/strict';import {createHash} from 'node:crypto';
import {quoteLoan} from '../loans/loan-quote';
import {projectExternalPayoutAccounting} from './external-payout-accounting';
import {summarizeExternalPayoutEvidence,type ExternalPayoutEvidence} from './external-payout-reconciliation';
const when=new Date('2026-12-10T01:00:00Z'),asOf=new Date('2026-12-10T02:00:00Z');
const q=JSON.stringify(quoteLoan(1000,10,0,1,'months'));
const claim={id:'c',loanId:'l',reviewId:'r',clientReference:'QA1',providerReference:'p',claimHash:'a'.repeat(64),status:'accepted',claimedBy:'checker',createdAt:when,acceptedAt:when};
const review={id:'r',loanId:'l',amountP:1000,quoteHash:createHash('sha256').update(q).digest('hex'),status:'reviewed',channel:'momo',preparedBy:'maker',reviewedBy:'checker'};
const loan={id:'l',amountP:1000,term:1,termUnit:'months',quoteJson:q,status:'approved',disbursedAt:null,disbursementMethod:'momo'};
const observations=[{id:'o',claimId:'c',payloadHash:'b'.repeat(64),providerReference:'p',networkReference:'n',amountP:1000,feeP:0,currencyEvidence:'explicit_match'}];
const statement={reference:'s',providerReference:'p',networkReference:'n',clientReference:'QA1',currency:'GHS',direction:'debit',debitP:1000,feeP:0,payloadHash:'c'.repeat(64)};
const p=projectExternalPayoutAccounting({claim,review,loan,observations,statement,reviewedFeeLimitP:0});
const receipt={id:'receipt',claimId:'c',statementReference:'s',statementHash:statement.payloadHash,sourceHash:p.sourceHash,amountP:1000,networkReference:'n',postedBy:'checker',journalEntryNo:'JV-qa',activatedAt:when,createdAt:when};
const journal={entryNo:'JV-qa',source:'synthetic_external_loan_payout:c',postedByUserId:'checker',date:when,lines:p.lines};
const audit=[{actorId:'checker',actorRole:'accountant',entityId:'l',createdAt:when,detail:JSON.stringify({receiptId:receipt.id,sourceHash:p.sourceHash,journal:'JV-qa',scope:'fixture_only'})}];
const row:ExternalPayoutEvidence={claim,review,loan:{...loan,status:'active',disbursedAt:when},observations,receipt,journal,audit,applicationStage:'disbursed',approvalStatus:'disbursed'};
test('reconciles exact synthetic receipt, activation, journal and audit without authorizing funds',()=>{
 const s=summarizeExternalPayoutEvidence([row],asOf);assert.equal(s.counts.matchedSyntheticSettlements,1);assert.equal(s.matchedPrincipalP,1000);assert.equal(s.authorization,'not_authorized');
});
test('distinguishes claimed and accepted but unsettled records',()=>{
 const pending={...row,loan,receipt:null,journal:null,audit:[],applicationStage:'approved',approvalStatus:'approved'};
 assert.equal(summarizeExternalPayoutEvidence([pending],asOf).counts.acceptedUnsettled,1);
 assert.equal(summarizeExternalPayoutEvidence([{...pending,claim:{...claim,status:'claimed',providerReference:null,acceptedAt:null},observations:[]}],asOf).counts.awaitingAcknowledgement,1);
});
test('withholds mismatched, duplicated or incomplete evidence',()=>{
 for(const patch of [{audit:[]},{journal:{...journal,lines:[]}},{receipt:{...receipt,sourceHash:'d'.repeat(64)}},{loan:{...row.loan,status:'approved'}},{approvalStatus:'approved'},{observations:[{...observations[0],currencyEvidence:'missing'}]}]){
  const s=summarizeExternalPayoutEvidence([{...row,...patch}],asOf);assert.equal(s.counts.exceptions,1);assert.equal(s.matchedPrincipalP,0);
 }
 assert.throws(()=>summarizeExternalPayoutEvidence([row,row],asOf));
});
