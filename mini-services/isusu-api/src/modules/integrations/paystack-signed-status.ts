import {createHash,createHmac,timingSafeEqual} from 'node:crypto';
import {projectCollectionStatus} from './provider-collection-status';
type Intent=Parameters<typeof projectCollectionStatus>[0];
type SigningKey={id:string;secret:string};
type Config={mode:'sandbox';apiKey:string};
const MAX_BYTES=32768;
const refValid=(ref:unknown):ref is string=>typeof ref==='string'&&/^[A-Za-z0-9.-]{1,150}$/.test(ref);
// Current timestamped Paystack signing scheme. No fallback to deprecated header.
// Signing keys must come from the separately protected sandbox configuration.
export function authenticatePaystackSandboxHint(raw:Buffer,header:unknown,keys:readonly SigningKey[],nowMs:number){
 if(!Buffer.isBuffer(raw)||raw.length<1||raw.length>MAX_BYTES||typeof header!=='string'||header.length>4096||!Number.isSafeInteger(nowMs)||nowMs<0||!Array.isArray(keys)||keys.length<1||keys.length>5)throw Error('Invalid signed callback');
 const ids=new Set<string>();for(const k of keys){if(!k||typeof k.id!=='string'||!/^whk_[A-Za-z0-9]{1,100}$/.test(k.id)||ids.has(k.id)||typeof k.secret!=='string'||!/^whsec_[A-Za-z0-9_=-]{8,512}$/.test(k.secret))throw Error('Invalid sandbox signing configuration');ids.add(k.id);}
 const fields=header.split(',').map(x=>x.trim());const times=fields.filter(x=>x.startsWith('t='));const versions=fields.filter(x=>x.startsWith('v1='));
 if(times.length!==1||versions.length<1||versions.length>10||!/^t=\d{1,12}$/.test(times[0]))throw Error('Invalid signed callback');
 const timestamp=times[0].slice(2),seconds=Number(timestamp);
 if(!Number.isSafeInteger(seconds)||Math.abs(Math.floor(nowMs/1000)-seconds)>300)throw Error('Callback timestamp outside acceptance window');
 let matched=false;
 for(const v of versions){const m=/^v1=(whk_[A-Za-z0-9]{1,100}):([a-f0-9]{128})$/.exec(v);if(!m)continue;const key=keys.find(k=>k.id===m[1]);if(!key)continue;const expected=createHmac('sha512',key.secret).update(timestamp+'.').update(raw).digest();if(timingSafeEqual(expected,Buffer.from(m[2],'hex')))matched=true;}
 if(!matched)throw Error('Callback signature not verified');
 const body=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(raw)),data=body?.data;
 if(body?.event!=='charge.success'||!data||data.domain!=='test'||data.status!=='success'||!refValid(data.reference)||data.currency!=='GHS'||!Number.isSafeInteger(data.amount)||data.amount<1||data.amount>2147483647)throw Error('Unsupported sandbox callback event');
 return Object.freeze({provider:'paystack' as const,reference:data.reference,amountP:data.amount as number,currency:'GHS' as const,signatureStatus:'verified' as const,payloadHash:createHash('sha256').update(raw).digest('hex'),authority:'status_lookup_required' as const});
}
// A signed event is a hint, not settlement evidence. Always query independently.
export async function verifyPaystackSandboxCollection(intent:Intent,hint:ReturnType<typeof authenticatePaystackSandboxHint>,config:Config,transport:typeof fetch){
 if(typeof transport!=='function'||config.mode!=='sandbox'||typeof config.apiKey!=='string'||!/^sk_test_[A-Za-z0-9_-]{8,512}$/.test(config.apiKey)||intent.mode!=='sandbox'||intent.provider!=='paystack'||intent.direction!=='collection'||intent.purpose!=='wallet_deposit'||intent.currency!=='GHS'||!refValid(intent.providerReference)||intent.providerReference!==intent.clientReference||hint.reference!==intent.providerReference||hint.amountP!==intent.totalP||hint.currency!=='GHS'||hint.authority!=='status_lookup_required'||hint.signatureStatus!=='verified')throw Error('Bound sandbox payment and authenticated hint required');
 const url='https://api.paystack.co/transaction/verify/'+encodeURIComponent(intent.providerReference);
 let raw:string;
 try{
  const r=await transport(url,{method:'GET',headers:{Authorization:'Bearer '+config.apiKey,Accept:'application/json','Cache-Control':'no-store'},redirect:'error',signal:AbortSignal.timeout(12000)});
  if(!r.ok||r.redirected||!/^application\/json(?:\s*;|$)/i.test(r.headers.get('content-type')??'')||!r.body)throw Error();
  const declared=r.headers.get('content-length');if(declared!==null&&(!/^\d+$/.test(declared)||Number(declared)>MAX_BYTES))throw Error();
  const reader=r.body.getReader(),chunks:Buffer[]=[];let size=0;
  try{while(true){const next=await reader.read();if(next.done)break;size+=next.value.byteLength;if(size>MAX_BYTES){await reader.cancel();throw Error();}chunks.push(Buffer.from(next.value));}}finally{reader.releaseLock();}
  raw=new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks));
 }catch{throw Error('Sandbox status verification unavailable');}
 const response=JSON.parse(raw);if(response?.data?.domain!=='test')throw Error('Provider mode mismatch');
 return {...projectCollectionStatus(intent,raw),callbackPayloadHash:hint.payloadHash,signatureStatus:'verified' as const,authorization:'not_authorized' as const};
}
