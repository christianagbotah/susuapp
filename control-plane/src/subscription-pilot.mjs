// One owner-operated live acceptance test. Not a subscription, tenant or member-funds ledger.
import {createHmac,randomBytes,randomUUID} from 'node:crypto';
import {issueCode,otpDigest,compareDigest} from './subscription-messaging.mjs';
import {momoChannels,directDiagnostic} from './subscription-hubtel-direct.mjs';
export const PILOT_AMOUNT_P=100;
const channels=['sms','email'];
const fingerprint=(key,channel,destination)=>createHmac('sha256',Buffer.from(key,'hex')).update(JSON.stringify(['isusu-live-pilot-contact-v1',channel,destination])).digest('hex');
export function pilotContacts(phone,email){
 const digits=String(phone).trim().replace(/^\+/,'').replace(/^0/,'233');
 const mail=String(email).trim().toLowerCase();
 if(!/^233[0-9]{9}$/.test(digits)||! /^[a-z0-9][a-z0-9._%+-]{0,63}@[a-z0-9.-]+\.[a-z]{2,63}$/.test(mail)||mail.includes('..')||mail.length>254)throw Error('Enter your own Ghana mobile number and valid email address');
 return {sms:digits,email:mail};
}
export function newPilot(){return {version:2,method:'direct_receive_money',purpose:'owner_live_acceptance_only',amountP:PILOT_AMOUNT_P,reference:'ISUSUB'+randomBytes(12).toString('hex').toUpperCase(),createdAt:new Date().toISOString(),contacts:{},checkout:null,proof:null,alerts:{},activation:'disabled'};}
export function createPilot({store,config,provider,sendSms,sendEmail,clock=Date.now,codeFactory=issueCode}){
 if(config.payment.mode!=='live'||! /^[a-f0-9]{64}$/i.test(config.otpKeyHex))throw Error('Dedicated live configuration required');
 const key=config.otpKeyHex;
 const load=()=>{const p=store.load();if(!p||p.version!==2||p.method!=='direct_receive_money'||p.purpose!=='owner_live_acceptance_only'||p.amountP!==PILOT_AMOUNT_P||!/^ISUSUB[A-F0-9]{24}$/.test(p.reference)||p.activation!=='disabled')throw Error('Pilot evidence unavailable');return p;};
 const save=p=>store.save(p);
 function checkChannel(c){if(!channels.includes(c))throw Error('Unsupported channel');}
 function binding(c,d){checkChannel(c);if(typeof d!=='string'||!d)throw Error('Missing destination');return fingerprint(key,c,d);}
 function requireContacts(p,contacts){for(const c of channels){const row=p.contacts[c];if(!row||row.state!=='verified'||!compareDigest(row.destinationDigest,binding(c,contacts[c])))throw Error('Both owner contacts must be verified');}}
 async function send(c,d,subject,message){return c==='sms'?sendSms(d,message):sendEmail({recipient:d,subject,body:message});}
 return {
  async issue(c,d){const p=load(),now=clock(),fp=binding(c,d);if(p.checkout)throw Error('Checkout already claimed');let old=p.contacts[c];if(old?.state==='verified')throw Error('Contact already verified');if(old&&!compareDigest(old.destinationDigest,fp))throw Error('Contact cannot be changed in this pilot');if(old&&now-old.createdAt<60000)throw Error('OTP resend cooldown');const recent=(old?.issues??[]).filter(t=>now-t<3600000);if(recent.length>=5)throw Error('OTP hourly limit');const id=randomUUID(),code=codeFactory();p.contacts[c]={id,destinationDigest:fp,codeDigest:otpDigest(key,id,c,d,code),createdAt:now,expiresAt:now+300000,attempts:0,issues:[...recent,now],state:'dispatch_claimed'};save(p);
   try{const r=await send(c,d,'iSusuPro live test verification','iSusuPro owner test code: '+code+'. Expires in 5 minutes. Do not share.');if(r?.accepted!==true)throw Error();p.contacts[c].state='pending';save(p);return {state:'provider_accepted'};}catch{p.contacts[c].state='review_required';save(p);return {state:'review_required'};}
  },
  verify(c,d,code){const p=load(),fp=binding(c,d),row=p.contacts[c],now=clock();if(!row||row.state!=='pending'||now>=row.expiresAt||now<row.createdAt||row.attempts>=5||!compareDigest(row.destinationDigest,fp))return false;row.attempts++;let ok=false;if(/^\d{6}$/.test(code))ok=compareDigest(row.codeDigest,otpDigest(key,row.id,c,d,code));if(ok){row.state='verified';row.verifiedAt=now;delete row.codeDigest;}else if(row.attempts>=5)row.state='locked';save(p);return ok;},
  async checkout(contacts,channel){const p=load();requireContacts(p,contacts);if(!momoChannels.includes(channel))throw Error('Select the correct mobile money network');if(p.checkout){if(p.checkout.channel!==channel)throw Error('Payment network cannot be changed after the claim');return {state:p.checkout.state,replayed:true};}p.checkout={state:'claimed',channel,at:clock()};save(p);
   try{const r=await provider.initiate({reference:p.reference,amountP:p.amountP,payerPhone:contacts.sms,channel});if(r.status!=='awaiting_confirmation'||r.reference!==p.reference||typeof r.transactionId!=='string'||!r.transactionId||r.transactionId.length>200)throw Error();p.checkout={...p.checkout,state:'awaiting_confirmation',transactionId:r.transactionId};save(p);return {state:'awaiting_confirmation'};}catch(e){const diagnostic=directDiagnostic(e);p.checkout={...p.checkout,state:'review_required',diagnostic};save(p);return {state:'review_required',diagnostic};}
  },
  async status(){const p=load();if(!p.checkout)throw Error('No checkout claim');if(p.proof)return {state:'verified_payment',amountP:p.amountP,activation:'disabled',replayed:true};if(clock()-p.checkout.at<300000)return {state:'awaiting_confirmation',activation:'disabled'};let proof;try{proof=await provider.lookup({reference:p.reference,amountP:p.amountP,transactionId:p.checkout.transactionId});}catch(e){return {state:'review_required',diagnostic:directDiagnostic(e),activation:'disabled'};}if(proof.status!=='verified_payment')return {state:'unverified',activation:'disabled'};if(proof.reference!==p.reference||proof.amountP!==p.amountP||proof.currency!=='GHS'||!proof.transactionId||(p.checkout.transactionId&&proof.transactionId!==p.checkout.transactionId)||!Number.isSafeInteger(proof.grossP)||proof.grossP<p.amountP||((proof.feeP===null)!==(proof.netP===null))||(proof.feeP!==null&&(!Number.isSafeInteger(proof.feeP)||!Number.isSafeInteger(proof.netP)||proof.feeP<0||proof.netP<0||proof.grossP!==proof.feeP+proof.netP))||(proof.grossP!==p.amountP&&(proof.netP!==p.amountP||proof.feeP<=0)))throw Error('Unmatched pilot settlement');p.proof={...proof,verifiedAt:clock()};save(p);return {state:'verified_payment',amountP:p.amountP,activation:'disabled'};},
  async notify(contacts){const p=load();requireContacts(p,contacts);if(!p.proof)throw Error('Independently verified payment required');for(const c of channels){if(p.alerts[c])continue;p.alerts[c]='claimed';save(p);try{const r=await send(c,contacts[c],'iSusuPro live test payment confirmed','iSusuPro: your ₵1.00 owner test payment has been verified. This does not activate a subscription.');if(r?.accepted!==true)throw Error();p.alerts[c]='provider_accepted';}catch{p.alerts[c]='review_required';}save(p);}return {alerts:{...p.alerts},activation:'disabled'};}
 };
}
