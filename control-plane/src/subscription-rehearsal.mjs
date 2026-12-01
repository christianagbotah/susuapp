// Synthetic-only orchestration. Never expose this as a payment or activation API.
import {createHmac,randomBytes,randomUUID} from 'node:crypto';
import {subscriptionHubtel} from './subscription-hubtel.mjs';
import {issueCode,otpDigest,sendSubscriptionSms,subscriptionEmailMime} from './subscription-messaging.mjs';

const config={clientId:'fixture-id',clientSecret:'fixture-secret',merchantAccountNumber:'999999999',mode:'sandbox',callbackUrl:'https://isusupro.lightworldtech.com/api/subscription/callback',returnUrl:'https://isusupro.lightworldtech.com/api/subscription/return',cancellationUrl:'https://isusupro.lightworldtech.com/api/subscription/cancel'};
const sms={endpoint:'https://sms.hubtel.com/fixture',clientId:'fixture-id',clientSecret:'fixture-secret',senderId:'iSusuPro'};
const email={enabled:true,from:'billing@example.invalid',sendmailPath:'/usr/sbin/sendmail'};
const result=async(query,sql,args)=>{const {rows}=await query(sql,args);if(rows.length!==1)throw Error('Missing fixture evidence');return rows[0].value;};
const respond=data=>new Response(JSON.stringify({responseCode:'0000',status:'Success',data}));
export async function rehearseSubscription({query,quoteId,attemptId=randomUUID(),reference='ISU-SUB-'+randomBytes(12).toString('hex').toUpperCase()}){
 const quote=await result(query,"SELECT monthly_p AS value FROM subscription_month_quote WHERE id=$1::uuid",[quoteId]);
 if(!Number.isSafeInteger(quote)||quote<=0)throw Error('Positive subscription fixture quote required');
 const claim=await result(query,'SELECT claim_subscription_checkout($1::uuid,$2::uuid,$3) AS value',[attemptId,quoteId,reference]);
 // Replay never starts another provider charge or dispatch.
 if(claim!=='new_claim')return {mode:'synthetic',state:claim,activation:'disabled',replayed:true};
 const key=randomBytes(32).toString('hex');const verified=[];
 try{
  for(const [channel,destination] of [['sms','233000000000'],['email','contact@example.invalid']]){
   const id=randomUUID(),code=issueCode(),fingerprint=createHmac('sha256',Buffer.from(key,'hex')).update(destination).digest('hex'),digest=otpDigest(key,id,channel,destination,code);
   await result(query,'SELECT issue_subscription_otp($1::uuid,$2::uuid,$3,$4,$5) AS value',[id,quoteId,channel,fingerprint,digest]);
   // Local adapters only: never contact a gateway or spawn the MTA.
   if(channel==='sms')await sendSubscriptionSms(sms,destination,'iSusuPro QA OTP: '+code,async()=>new Response('{"status":0,"messageId":"fixture-otp"}'));
   else subscriptionEmailMime(email,{recipient:destination,subject:'iSusuPro QA OTP',body:'Your test code: '+code});
   if(!await result(query,'SELECT consume_subscription_otp($1::uuid,$2::uuid,$3,$4,$5) AS value',[id,quoteId,channel,fingerprint,digest]))throw Error('OTP fixture rejected');
   verified.push(channel);
  }
  const provider=subscriptionHubtel(config,async(url,options)=>{
   if(options.method==='POST'){const body=JSON.parse(options.body);if(body.clientReference!==reference||body.totalAmount!==quote/100)throw Error('Fixture checkout identity mismatch');return respond({clientReference:reference,checkoutId:'fixture-session',checkoutUrl:'https://pay.hubtel.com/fixture'});}
   if(options.method!=='GET'||new URL(url).searchParams.get('clientReference')!==reference)throw Error('Fixture status identity mismatch');
   return respond({clientReference:reference,status:'Paid',transactionId:'fixture-'+attemptId,amount:quote/100,currencyCode:'GHS'});
  });
  await provider.initiate({reference,amountP:quote});
  await result(query,'SELECT mark_subscription_checkout($1::uuid,$2) AS value',[attemptId,'checkout_ready']);
  const proof=await provider.lookup({reference,amountP:quote});
  if(proof.status!=='verified_payment')throw Error('Fixture verification unavailable');
  const state=await result(query,'SELECT verify_subscription_fixture($1::uuid,$2,$3,$4,$5,$6,$7) AS value',[attemptId,proof.reference,proof.transactionId,proof.amountP,proof.grossP,proof.feeP,proof.netP]);
  const alerts={};
  for(const channel of verified){
   const c=await result(query,'SELECT claim_subscription_alert($1::uuid,$2) AS value',[attemptId,channel]);
   if(c==='new_claim'){
    if(channel==='sms')await sendSubscriptionSms(sms,'233000000000','iSusuPro QA: subscription fixture verified.',async()=>new Response('{"status":0,"messageId":"fixture-alert"}'));
    else subscriptionEmailMime(email,{recipient:'contact@example.invalid',subject:'iSusuPro QA subscription confirmation',body:'Synthetic payment evidence recorded. No payment or workspace activation occurred.'});
    alerts[channel]=await result(query,'SELECT finish_subscription_alert($1::uuid,$2,$3) AS value',[attemptId,channel,'accepted_fixture']);
   }else alerts[channel]=c;
  }
  return {mode:'synthetic',state,amountP:quote,contactChecks:verified,alerts,activation:'disabled',replayed:false};
 }catch{
  // A claimed attempt is never automatically retried, even when the outcome is ambiguous.
  try{await result(query,'SELECT mark_subscription_checkout($1::uuid,$2) AS value',[attemptId,'review_required']);}catch{}
  return {mode:'synthetic',state:'review_required',activation:'disabled',replayed:false};
 }
}
