import {createHmac} from 'node:crypto';
export const LOGIN_LIMIT=5,LOGIN_WINDOW_MS=15*60*1000,LOGIN_CAPACITY=10000;
export type LoginBucket={attempts:number;expiresAt:Date;reservation:string};
export function loginBucketKey(phone:string,secret:string){if(!/^0\d{9}$/.test(phone)||typeof secret!=='string'||secret.length<32)throw Error('Invalid login throttle identity');return createHmac('sha256',secret).update('isusupro:login-throttle:v1\0'+phone).digest('hex');}
export function nextLoginBucket(previous:LoginBucket|null,now:Date,reservation:string):LoginBucket|null{
 if(!Number.isFinite(+now)||!reservation)throw Error('Invalid login reservation');
 if(previous&&(!Number.isSafeInteger(previous.attempts)||previous.attempts<1||previous.attempts>LOGIN_LIMIT||!Number.isFinite(+previous.expiresAt)||!previous.reservation))throw Error('Invalid stored throttle evidence');
 if(!previous||previous.expiresAt<=now)return {attempts:1,expiresAt:new Date(+now+LOGIN_WINDOW_MS),reservation};
 if(previous.attempts>=LOGIN_LIMIT)return null;
 return {expiresAt:previous.expiresAt,attempts:previous.attempts+1,reservation};
}
