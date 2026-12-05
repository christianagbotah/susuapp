import {openSync,closeSync,fstatSync,readFileSync,lstatSync,constants} from 'node:fs';
import {subscriptionHubtel} from './subscription-hubtel.mjs';
import {subscriptionHubtelDirect} from './subscription-hubtel-direct.mjs';
import {subscriptionEmailMime} from './subscription-messaging.mjs';
export const SUBSCRIPTION_SLOT='/etc/isusupro-control-plane/credentials/subscription-sandbox.json';
export const LIVE_SUBSCRIPTION_SLOT='/etc/isusupro-control-plane/credentials/subscription-live.json';
export const HUBTEL_SMS_ENDPOINT='https://sms.hubtel.com/v1/messages/send';
const keys=['hubtelClientId','hubtelClientSecret','merchantAccountNumber','smsEndpoint','smsClientId','smsClientSecret','smsSenderId','emailFrom','otpKeyHex'];
export function validateSubscriptionConfig(input,mode='sandbox'){
 if(!['sandbox','live'].includes(mode))throw Error('Invalid subscription mode');
 if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).sort().join(',')!==[...keys].sort().join(','))throw Error('Invalid subscription configuration');
 for(const key of keys)if(typeof input[key]!=='string'||!input[key]||input[key].length>1024||input[key]!==input[key].trim()||/[\x00-\x1f\x7f]/.test(input[key]))throw Error('Invalid subscription configuration');
 if(!/^[a-f0-9]{64}$/i.test(input.otpKeyHex)||input.smsClientId.includes(':')||!/^[-A-Za-z0-9 ]{1,11}$/.test(input.smsSenderId))throw Error('Invalid subscription configuration');
 const u=new URL(input.smsEndpoint);
 if(/[\\\x00-\x20\x7f]/.test(input.smsEndpoint)||u.protocol!=='https:'||!u.hostname.endsWith('.hubtel.com')||u.username||u.password||u.port||u.search||u.hash)throw Error('Invalid SMS endpoint');
 const payment={clientId:input.hubtelClientId,clientSecret:input.hubtelClientSecret,merchantAccountNumber:input.merchantAccountNumber,mode,callbackUrl:'https://isusupro.lightworldtech.com/api/subscription/callback',returnUrl:'https://isusupro.lightworldtech.com/api/subscription/return',cancellationUrl:'https://isusupro.lightworldtech.com/api/subscription/cancel'};
 const sms={endpoint:input.smsEndpoint,clientId:input.smsClientId,clientSecret:input.smsClientSecret,senderId:input.smsSenderId};
 const email={enabled:true,from:input.emailFrom,sendmailPath:'/usr/sbin/sendmail'};
 (mode==='live'?subscriptionHubtelDirect:subscriptionHubtel)(payment,()=>{throw Error('Configuration validation cannot contact a provider');});
 subscriptionEmailMime(email,{recipient:'fixture@example.invalid',subject:'Configuration validation',body:'No message sent'});
 return {payment,sms,email,otpKeyHex:input.otpKeyHex};
}
export function readSubscriptionConfig(path=SUBSCRIPTION_SLOT){return readProtectedConfig(path,'sandbox');}
export function readLiveSubscriptionConfig(){return readProtectedConfig(LIVE_SUBSCRIPTION_SLOT,'live');}
function readProtectedConfig(path,mode){
 const parent=path.slice(0,path.lastIndexOf('/'));
 let fd;
 try{
  const dir=lstatSync(parent);
  if(process.getuid?.()!==0||!dir.isDirectory()||dir.isSymbolicLink()||dir.uid!==0||(dir.mode&0o777)!==0o700)throw Error();
  fd=openSync(path,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
  const file=fstatSync(fd);
  if(!file.isFile()||file.uid!==0||file.nlink!==1||(file.mode&0o777)!==0o600||file.size<1||file.size>8192)throw Error();
  return validateSubscriptionConfig(JSON.parse(readFileSync(fd,'utf8')),mode);
 }catch{throw Error(`Dedicated protected subscription ${mode} configuration unavailable or invalid`);}
 finally{if(fd!==undefined)closeSync(fd);}
}
