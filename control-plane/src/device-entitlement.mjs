import {createPublicKey,verify} from 'node:crypto';
import {managedHostname} from './dns-policy.mjs';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const allowedPlans=new Set(['free','starter','growth','professional','enterprise']);
const claims=['version','purpose','workspaceId','slug','deviceId','userId','planId','origin','issuedAt','expiresAt','offlineMode'];
const denied=()=>({verified:false,offlineMode:'disabled',financialAuthority:false});
/** Verify a signed QA entitlement envelope with a trusted public key. No key generation, issuance, storage or production permission. */
export function verifyDeviceEntitlement(envelope,context,publicKey,now=Math.floor(Date.now()/1000)){
 try{
  if(!envelope||typeof envelope.payload!=='string'||typeof envelope.signature!=='string'||!/^[-_A-Za-z0-9]{1,4096}$/.test(envelope.payload)||!/^[-_A-Za-z0-9]{86}$/.test(envelope.signature))return denied();
  const raw=Buffer.from(envelope.payload,'base64url'),signature=Buffer.from(envelope.signature,'base64url');
  if(raw.toString('base64url')!==envelope.payload||signature.toString('base64url')!==envelope.signature||signature.length!==64)return denied();
  const key=createPublicKey(publicKey);if(key.asymmetricKeyType!=='ed25519'||!verify(null,raw,key,signature))return denied();
  const p=JSON.parse(raw.toString('utf8'));
  if(!p||Object.keys(p).length!==claims.length||claims.some(k=>!Object.hasOwn(p,k))||p.version!==1||p.purpose!=='synthetic_device_preview'||p.offlineMode!=='pending_capture_only'||!allowedPlans.has(p.planId))return denied();
  for(const field of ['workspaceId','deviceId','userId'])if(typeof p[field]!=='string'||!uuid.test(p[field])||p[field]!==context?.[field])return denied();
  if(p.slug!==context?.slug||p.origin!==`https://${managedHostname(p.slug)}`||p.origin!==context?.origin||p.planId!==context?.planId)return denied();
  if(![now,p.issuedAt,p.expiresAt].every(Number.isSafeInteger)||p.issuedAt<0||p.issuedAt>now||p.expiresAt<=now||p.expiresAt-p.issuedAt>86400||p.expiresAt<=p.issuedAt)return denied();
  // A valid envelope is only evidence of the QA protocol, not a license or a current server revocation check.
  return {verified:true,workspaceId:p.workspaceId,deviceId:p.deviceId,expiresAt:p.expiresAt,offlineMode:'pending_capture_only',financialAuthority:false,activation:'disabled'};
 }catch{return denied();}
}
