// Trusted server boundary. Never take an account/quote identity from a session client.
import {randomBytes,randomUUID,createHash} from 'node:crypto';
const tokenPattern=/^[A-Za-z0-9_-]{43}$/;
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const digest=(purpose,token)=>createHash('sha256').update('isusupro-subscriber-'+purpose+'-v1\0').update(token).digest('hex');
const randomToken=()=>randomBytes(32).toString('base64url');
const one=async(query,sql,args)=>{const r=await query(sql,args);if(r.rows.length!==1)throw Error('Subscriber access unavailable');return r.rows[0].value;};
export function subscriberAccess({query,makeToken=randomToken}){
 const token=()=>{const t=makeToken();if(!tokenPattern.test(t))throw Error('Invalid token generator');return t;};
 return {
  async invite(accountId){if(!uuid.test(accountId))throw Error('Invalid account');const invitation=token();if(await one(query,'SELECT issue_subscriber_invitation($1::uuid,$2) AS value',[accountId,digest('invite',invitation)])!==true)throw Error('Invitation unavailable');return {invitation,expiresIn:900};},
  async redeem(invitation){if(typeof invitation!=='string'||!tokenPattern.test(invitation))return null;const session=token();if(await one(query,'SELECT redeem_subscriber_invitation($1,$2) AS value',[digest('invite',invitation),digest('session',session)])!==true)return null;return {session,expiresIn:28800};},
  async read(session){if(typeof session!=='string'||!tokenPattern.test(session))return null;return one(query,'SELECT read_subscriber_checkout_portal($1) AS value',[digest('session',session)]);},
  async requestCheckout(session,quoteId){if(typeof session!=='string'||!tokenPattern.test(session)||typeof quoteId!=='string'||!uuid.test(quoteId))return 'unavailable';return one(query,'SELECT request_subscriber_checkout($1,$2::uuid,$3::uuid,$4) AS value',[digest('session',session),quoteId,randomUUID(),'ISU-BIL-'+randomBytes(12).toString('hex').toUpperCase()]);},
  async receipt(session,quoteId){if(typeof session!=='string'||!tokenPattern.test(session)||typeof quoteId!=='string'||!uuid.test(quoteId))return null;return one(query,'SELECT read_subscriber_receipt($1,$2::uuid) AS value',[digest('session',session),quoteId]);},
  async logout(session){if(typeof session!=='string'||!tokenPattern.test(session))return false;return one(query,'SELECT revoke_subscriber_session($1) AS value',[digest('session',session)]);}
 };
}
export function subscriberCookie(session){
 if(typeof session!=='string'||!tokenPattern.test(session))throw Error('Invalid session');
 return '__Host-isusu_subscriber='+session+'; Path=/; Max-Age=28800; Secure; HttpOnly; SameSite=Strict';
}
export const clearSubscriberCookie=()=> '__Host-isusu_subscriber=; Path=/; Max-Age=0; Secure; HttpOnly; SameSite=Strict';
