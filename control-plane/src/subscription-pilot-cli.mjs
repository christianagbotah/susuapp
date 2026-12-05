// Private root-operated acceptance workflow. No public route can invoke this CLI.
import {createInterface} from 'node:readline/promises';
import {stdin,stdout} from 'node:process';
import {readLiveSubscriptionConfig} from './subscription-credentials.mjs';
import {subscriptionHubtelDirect,momoChannels} from './subscription-hubtel-direct.mjs';
import {sendSubscriptionSms,sendSubscriptionEmail} from './subscription-messaging.mjs';
import {protectedPilotStore} from './subscription-pilot-store.mjs';
import {publishExpectedReference} from './subscription-callback-reference.mjs';
import {createPilot,pilotContacts} from './subscription-pilot.mjs';
if(process.getuid?.()!==0||!stdin.isTTY||!stdout.isTTY||process.env.ISUSU_PILOT_OPERATOR!=='1'){console.error('Private locked root SSH session required');process.exit(1);}
const rl=createInterface({input:stdin,output:stdout});
try{
 const config=readLiveSubscriptionConfig(),store=protectedPilotStore();
 const command=process.argv[2]??'status-local';
 if(!['prepare','otp','checkout','status','notify','status-local'].includes(command)||process.argv.length>3)throw Error('Invalid operation');
 let record=store.load();
 if(command==='prepare'){if(record)throw Error('An existing pilot must be reconciled, not overwritten');record=store.prepare();console.log('Prepared one ₵1.00 owner test; no provider traffic.');}
 else if(!record)throw Error('Prepare the owner test first');
 else if(command==='status-local'){console.log(JSON.stringify({reference:record.reference,amountP:record.amountP,contacts:Object.fromEntries(Object.entries(record.contacts).map(([k,v])=>[k,v.state])),method:record.method,checkout:record.checkout?.state??'not_started',diagnostic:record.checkout?.diagnostic??null,settlement:record.proof?'verified_payment':'unverified',alerts:record.alerts,activation:'disabled'},null,2));}
 else{
  const pilot=createPilot({store,config,provider:subscriptionHubtelDirect(config.payment),sendSms:(d,m)=>sendSubscriptionSms(config.sms,d,m),sendEmail:m=>sendSubscriptionEmail(config.email,m)});
  if(command==='status')console.log(await pilot.status());
  else{
   const contacts=pilotContacts(await rl.question('Your own Ghana mobile number: '),await rl.question('Your own email address: '));
   if(command==='otp'){
    for(const c of ['sms','email']){
     if(store.load().contacts[c]?.state==='verified'){console.log(c+' already verified');continue;}
     const existing=store.load().contacts[c];
     if(existing?.state==='pending'&&Date.now()<existing.expiresAt){console.log(c+': existing code still valid');}
     else {const result=await pilot.issue(c,contacts[c]);console.log(c+': '+result.state);if(result.state!=='provider_accepted')throw Error('Transport outcome requires review; not automatically resent');}
     const code=await rl.question('Enter the received '+c+' OTP: ');
     if(!pilot.verify(c,contacts[c],code))throw Error('OTP not verified');
     console.log(c+' contact verified');
    }
   }else if(command==='checkout'){
    const network=await rl.question('Network (1 MTN MoMo, 2 Telecel Cash, 3 AT Money): ');
    const channel=momoChannels[Number(network)-1];if(!channel||!['1','2','3'].includes(network))throw Error('Select a supported network');
    const confirmation=await rl.question('Type TEST 1.00 to request a real mobile money prompt on your verified phone for the ₵1.00 test (provider fees may apply): ');
    if(confirmation!=='TEST 1.00')throw Error('No payment requested');
    publishExpectedReference(record.reference);
    const outcome=await pilot.checkout(contacts,channel);
    console.log(outcome);
    if(outcome.state==='awaiting_confirmation')console.log('Approve the Hubtel mobile money prompt on your phone if you choose. Run status after 5 minutes. No checkout page is required.');
   }else{
    if(await rl.question('Type SEND to submit confirmation to your verified contacts: ')!=='SEND')throw Error('No confirmation requested');
    console.log(await pilot.notify(contacts));
   }
  }
 }
}catch{console.error('Operation stopped. Check local pilot state; ambiguous requests are not automatically repeated.');process.exitCode=1;}
finally{rl.close();}
