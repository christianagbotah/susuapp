import {createHash} from 'node:crypto';
import {projectHubtelPayoutStatus,type PayoutStatusTerms} from './hubtel-payout-status';

type Account={account:string;apiId:string;apiKey:string};
export type SandboxPayoutConfig={mode:'sandbox';collection:Account;disbursement:Account;callbackUrl:string};
export type SandboxRecipient={applicantId:string;recipient:string;registeredName:string;channel:PayoutStatusTerms['channel'];consentEvidenceId:string};
type Terms=PayoutStatusTerms;
const MAX_BYTES=32768;
const fixturePhone=/^23324000000[1-8]$/;
const object=(x:unknown):x is Record<string,unknown>=>!!x&&typeof x==='object'&&!Array.isArray(x);
const token=(x:unknown)=>typeof x==='string'&&/^[A-Za-z0-9_.-]{1,150}$/.test(x);
const hash=(x:unknown)=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const sha=(v:string)=>createHash('sha256').update(v).digest('hex');
function credentials(a:Account){
 if(!a||!/^\d{1,32}$/.test(a.account)||typeof a.apiId!=='string'||typeof a.apiKey!=='string'||!a.apiId||!a.apiKey||a.apiId.length>4096||a.apiKey.length>4096||/[:\r\n]/.test(a.apiId)||/[\r\n]/.test(a.apiKey))throw Error('Invalid sandbox account configuration');
 return 'Basic '+Buffer.from(a.apiId+':'+a.apiKey).toString('base64');
}
function configCheck(c:SandboxPayoutConfig,transport:typeof fetch){
 if(!c||c.mode!=='sandbox'||typeof transport!=='function'||!c.collection||!c.disbursement||c.collection.account===c.disbursement.account)throw Error('Explicit sandbox transport and distinct collection/disbursement accounts required');
 credentials(c.collection);credentials(c.disbursement);
}
function normalizeName(n:unknown){
 if(typeof n!=='string'||!n.trim()||n.length>150||/[\x00-\x1f\x7f]/.test(n))throw Error('Registered name unavailable');
 return n.normalize('NFKC').trim().replace(/\s+/g,' ').toUpperCase();
}
function recipientCheck(r:SandboxRecipient){
 if(!r||!token(r.applicantId)||!token(r.consentEvidenceId)||!fixturePhone.test(r.recipient)||r.channel!=='mtn-gh')throw Error('Documented synthetic recipient and recorded consent reference required');
 normalizeName(r.registeredName);
}
function termsCheck(t:Terms){
 if(!t||t.mode!=='sandbox'||t.provider!=='hubtel'||t.purpose!=='loan_disbursement'||t.currency!=='GHS'||t.channel!=='mtn-gh'||!fixturePhone.test(t.recipient)||!['loanId','reviewId','approvalId','appraisalId','destinationEvidenceId'].every(k=>token(t[k as keyof Terms]))||!hash(t.quoteHash)||!/^[A-Za-z0-9]{1,36}$/.test(t.clientReference)||t.providerReference!==null&&(!token(t.providerReference)||t.providerReference===t.clientReference)||!Number.isSafeInteger(t.amountP)||t.amountP<1||!Number.isSafeInteger(t.maxFeeP)||t.maxFeeP<0||t.amountP+t.maxFeeP>2147483647)throw Error('Complete synthetic reviewed payout terms required');
}
// Stable claim material: a durable caller must persist this before any send.
// The acknowledgement reference may be learned later, but the original reviewed
// terms and merchant account identities cannot change during recovery.
export type SandboxPayoutBinding=Readonly<{scope:'synthetic_payout_binding_only';claimHash:string;authorization:'not_authorized'}>;
export function bindSyntheticPayout(t:Terms,c:SandboxPayoutConfig):SandboxPayoutBinding {
 termsCheck(t);
 if(!c||c.mode!=='sandbox'||!c.collection||!c.disbursement||c.collection.account===c.disbursement.account)throw Error('Distinct sandbox accounts required');
 credentials(c.collection);credentials(c.disbursement);
 const claimHash=sha(JSON.stringify(['hubtel-payout-claim-v1',t.mode,t.provider,t.purpose,t.loanId,t.reviewId,t.quoteHash,t.approvalId,t.appraisalId,t.destinationEvidenceId,t.channel,t.recipient,t.clientReference,t.amountP,t.maxFeeP,t.currency,c.collection.account,c.disbursement.account,c.callbackUrl]));
 return Object.freeze({scope:'synthetic_payout_binding_only',claimHash,authorization:'not_authorized'});
}
function requireBinding(t:Terms,c:SandboxPayoutConfig,b:SandboxPayoutBinding){
 const expected=bindSyntheticPayout(t,c);
 if(!b||b.scope!==expected.scope||b.authorization!==expected.authorization||b.claimHash!==expected.claimHash)throw Error('Original payout claim binding required');
}
async function request(url:string,method:'GET'|'POST',auth:string,transport:typeof fetch,body?:object){
 const res=await transport(url,{method,headers:{Authorization:auth,Accept:'application/json','Cache-Control':'no-store',...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{}),redirect:'error',signal:AbortSignal.timeout(12000)});
 if(!res.ok||res.redirected||!/^application\/json(?:\s*;|$)/i.test(res.headers.get('content-type')??'')||!res.body)throw Error('Unconfirmed provider response');
 const length=res.headers.get('content-length');if(length!==null&&(!/^\d+$/.test(length)||Number(length)>MAX_BYTES))throw Error('Response bound exceeded');
 const reader=res.body.getReader(),chunks:Buffer[]=[];let bytes=0;
 try{while(true){const r=await reader.read();if(r.done)break;bytes+=r.value.byteLength;if(bytes>MAX_BYTES){await reader.cancel();throw Error('Response bound exceeded');}chunks.push(Buffer.from(r.value));}}finally{reader.releaseLock();}
 return new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks));
}
// A name match is only a normalized account-name lookup. It is not KYC,
// consent verification, proof of ownership, or authorization to move funds.
export async function lookupSyntheticPayoutRecipient(r:SandboxRecipient,c:SandboxPayoutConfig,transport:typeof fetch){
 configCheck(c,transport);recipientCheck(r);
 const url=new URL('https://developers.hubtel.com/sandbox/v1/rnv/v2/merchantaccount/merchants/'+c.collection.account+'/mobilemoney/verify');
 url.searchParams.set('channel',r.channel);url.searchParams.set('customerMsisdn',r.recipient);
 try{
  const raw=await request(url.toString(),'GET',credentials(c.collection),transport),x:unknown=JSON.parse(raw);
  if(!object(x)||x.responseCode!=='0000'||'ResponseCode' in x||'Data' in x||!object(x.data)||x.data.isRegistered!==true||x.data.status!=='active'||normalizeName(x.data.name)!==normalizeName(r.registeredName))throw Error();
  return Object.freeze({scope:'synthetic_registered_name_match_only' as const,authorization:'not_authorized' as const,destinationEvidenceId:sha(JSON.stringify(['hubtel-recipient-v1',r.applicantId,r.recipient,r.channel,normalizeName(r.registeredName),r.consentEvidenceId,c.collection.account,sha(raw)])),payloadHash:sha(raw)});
 }catch{throw Error('Sandbox recipient name not confirmed');}
}
export type DispatchOutcome={outcome:'accepted'|'unknown';providerReference:string|null;authorization:'not_authorized'};
const unknown=():DispatchOutcome=>({outcome:'unknown',providerReference:null,authorization:'not_authorized'});
// The durable caller MUST claim the original reference before this call. The
// injected transport is required; no default network call or retry is provided.
export function validateSyntheticPayoutDispatch(t:Terms,r:SandboxRecipient,destination:Awaited<ReturnType<typeof lookupSyntheticPayoutRecipient>>,c:SandboxPayoutConfig,binding:SandboxPayoutBinding){
 termsCheck(t);recipientCheck(r);requireBinding(t,c,binding);
 if(t.providerReference!==null||t.recipient!==r.recipient||t.channel!==r.channel||!destination||destination.scope!=='synthetic_registered_name_match_only'||destination.authorization!=='not_authorized'||!hash(destination.payloadHash)||destination.destinationEvidenceId!==t.destinationEvidenceId||destination.destinationEvidenceId!==sha(JSON.stringify(['hubtel-recipient-v1',r.applicantId,r.recipient,r.channel,normalizeName(r.registeredName),r.consentEvidenceId,c.collection.account,destination.payloadHash])))throw Error('Bound original destination evidence required');
 const callback=new URL(c.callbackUrl);
 if(callback.protocol!=='https:'||callback.username||callback.password||callback.hash||callback.search||callback.port||!callback.hostname.includes('.')||callback.hostname.endsWith('.local')||/^\d+\.\d+\.\d+\.\d+$/.test(callback.hostname))throw Error('Configured HTTPS callback required');
 return callback.toString();
}
export async function initiateSyntheticHubtelPayout(t:Terms,r:SandboxRecipient,destination:Awaited<ReturnType<typeof lookupSyntheticPayoutRecipient>>,c:SandboxPayoutConfig,binding:SandboxPayoutBinding,transport:typeof fetch):Promise<DispatchOutcome>{
 configCheck(c,transport);
 const callback=validateSyntheticPayoutDispatch(t,r,destination,c,binding);
 const url='https://developers.hubtel.com/sandbox/v1/smp/api/merchants/'+c.disbursement.account+'/send/mobilemoney';
 try{
  const raw=await request(url,'POST',credentials(c.disbursement),transport,{RecipientName:r.registeredName,RecipientMsisdn:r.recipient,Channel:t.channel,Amount:t.amountP/100,PrimaryCallbackURL:callback,Description:'iSusuPro synthetic loan payout',ClientReference:t.clientReference}),x:unknown=JSON.parse(raw);
  if(!object(x)||!['0000','0001'].includes(String(x.ResponseCode))||'responseCode' in x||'data' in x||!object(x.Data))return unknown();
  const d=x.Data;
  if(!token(d.TransactionId)||d.TransactionId===t.clientReference||d.ClientReference!==t.clientReference||typeof d.Amount!=='number'||!Number.isFinite(d.Amount)||d.Amount!==t.amountP/100||'transactionId' in d||'clientReference' in d)return unknown();
  // Even 0000 is not a verified settlement. Always check independent status.
  return {outcome:'accepted',providerReference:d.TransactionId as string,authorization:'not_authorized'};
 }catch{return unknown();}
}
export async function querySyntheticHubtelPayoutStatus(t:Terms,c:SandboxPayoutConfig,binding:SandboxPayoutBinding,transport:typeof fetch){
 configCheck(c,transport);termsCheck(t);requireBinding(t,c,binding);
 const url=new URL('https://developers.hubtel.com/sandbox/v1/smrsc/api/merchants/'+c.disbursement.account+'/transactions/status');
 url.searchParams.set('clientReference',t.clientReference);
 let raw:string;
 try{raw=await request(url.toString(),'GET',credentials(c.disbursement),transport);}catch{throw Error('Sandbox payout status unavailable');}
 return projectHubtelPayoutStatus(t,raw);
}
