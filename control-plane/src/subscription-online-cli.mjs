import {createInterface} from 'node:readline/promises';
import {stdin,stdout} from 'node:process';
import {readLiveSubscriptionConfig} from './subscription-credentials.mjs';
import {onlineCheckout} from './subscription-hubtel-online.mjs';
import {newOnlinePilot,createOnlinePilot} from './subscription-online-pilot.mjs';
import {protectedPilotStore} from './subscription-pilot-store.mjs';
import {pilotContacts} from './subscription-pilot.mjs';
import {publishExpectedReference} from './subscription-callback-reference.mjs';
import {sendSubscriptionSms,sendSubscriptionEmail} from './subscription-messaging.mjs';
if(process.getuid?.()!==0||!stdin.isTTY||!stdout.isTTY||process.env.ISUSU_PILOT_OPERATOR!=='1'){console.error('Private locked root SSH session required');process.exit(1);}
const rl=createInterface({input:stdin,output:stdout});
try{
 const command=process.argv[2],config=readLiveSubscriptionConfig();
 const store=protectedPilotStore(undefined,{kind:'online',factory:newOnlinePilot}),directStore=protectedPilotStore();
 if(!['online-prepare','online-review','online-checkout','online-status','online-notify','online-status-local'].includes(command)||process.argv.length!==3)throw Error('Invalid command');
 const p=store.load();
 if(command==='online-prepare'){if(p)throw Error('Existing online attempt cannot be replaced');store.prepare();console.log('Prepared isolated ₵1.00 online acceptance test; no provider traffic.');}
 else if(!p)throw Error('Prepare online pilot first');
 else if(command==='online-status-local'){console.log(JSON.stringify({method:p.method,amountP:p.amountP,priorReview:p.priorReview?.disposition??null,checkout:p.checkout?.state??'not_started',diagnostic:p.checkout?.diagnostic??null,settlement:p.proof?'verified_payment':'unverified',alerts:p.alerts,activation:'disabled'},null,2));}
 else{
  const pilot=createOnlinePilot({store,directStore,config,provider:onlineCheckout(config.payment),publish:r=>publishExpectedReference(r,undefined,'online'),sendSms:(d,m)=>sendSubscriptionSms(config.sms,d,m),sendEmail:m=>sendSubscriptionEmail(config.email,m)});
  if(command==='online-review'){
   const old=directStore.load();if(!old?.checkout)throw Error('No direct attempt to review');
   console.log('Earlier direct attempt reference: '+old.reference);
   console.log('Use this only after Hubtel confirms the earlier attempt is terminal and no debit occurred. A 404, missing callback or lack of a prompt is insufficient.');
   const evidence=await rl.question('Hubtel support or merchant reconciliation reference (no personal information): ');
   if(await rl.question('Type CONFIRMED NO DEBIT only after completing that reconciliation: ')!=='CONFIRMED NO DEBIT')throw Error('Reconciliation not confirmed');
   console.log(await pilot.reviewPrior(evidence));
  }else if(command==='online-status')console.log(await pilot.status());
  else{
   const contacts=pilotContacts(await rl.question('Your previously verified Ghana mobile number: '),await rl.question('Your previously verified email address: '));
   if(command==='online-checkout'){
    if(await rl.question('Type TEST 1.00 to create a real ₵1.00 Hubtel checkout (you choose whether to pay on Hubtel): ')!=='TEST 1.00')throw Error('Not authorized');
    console.log(await pilot.checkout(contacts));
   }else{
    if(await rl.question('Type SEND to submit confirmation to your verified contacts: ')!=='SEND')throw Error('Not authorized');
    console.log(await pilot.notify(contacts));
   }
  }
 }
}catch(e){console.error('Operation stopped: '+(['Earlier direct attempt requires documented reconciliation','No online checkout','Use previously verified owner contacts','No direct attempt to review','Prepare online pilot first','Existing online attempt cannot be replaced','Verified online payment required','Reconciliation not confirmed','Prior review not eligible','Not authorized'].includes(e?.message)?e.message:'Check protected pilot state; ambiguous requests are not automatically repeated.'));process.exitCode=1;}
finally{rl.close();}
