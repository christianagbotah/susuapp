import {projectCollectionStatus,projectUnboundHubtelCollectionStatus} from './provider-collection-status';
type Intent=Parameters<typeof projectCollectionStatus>[0];
type Config={mode:'sandbox';account:string;apiId:string;apiKey:string};
const MAX_BYTES=32768;
// Read-only sandbox transport. Fixed provider origin, no redirects or arbitrary URLs.
// Callers must resolve credentials in protected server configuration, never from a request body.
// This client has no controller registration and cannot initiate collections or settle money.
async function querySandboxStatus(intent:Intent,config:Config,transport:typeof fetch,unbound:boolean){
 if(config.mode!=='sandbox'||intent.mode!=='sandbox'||intent.provider!=='hubtel'||intent.direction!=='collection'||intent.purpose!=='wallet_deposit'||intent.currency!=='GHS'||(unbound?intent.providerReference!==null:!intent.providerReference)||!/^[A-Za-z0-9]{1,36}$/.test(intent.clientReference)||!Number.isSafeInteger(intent.totalP)||intent.totalP<=0||intent.totalP>2147483647)throw Error('Bound sandbox wallet collection required');
 if(!/^[0-9]{1,32}$/.test(config.account)||typeof config.apiId!=='string'||typeof config.apiKey!=='string'||!config.apiId||!config.apiKey||config.apiId.length>4096||config.apiKey.length>4096||/[:\r\n]/.test(config.apiId)||/[\r\n]/.test(config.apiKey))throw Error('Sandbox status credentials unavailable');
 const url=new URL('https://developers.hubtel.com/sandbox/v1/api-txnstatus/transactions/'+config.account+'/status');
 url.searchParams.set('clientReference',intent.clientReference);
 const signal=AbortSignal.timeout(12000);
 let raw:string;
 try{
  const response=await transport(url.toString(),{method:'GET',headers:{Authorization:'Basic '+Buffer.from(config.apiId+':'+config.apiKey).toString('base64'),Accept:'application/json','Cache-Control':'no-store'},redirect:'error',signal});
  if(!response.ok||response.redirected||!/^application\/json(?:\s*;|$)/i.test(response.headers.get('content-type')??'')||!response.body)throw Error();
  const declared=response.headers.get('content-length');
  if(declared!==null&&(!/^\d+$/.test(declared)||Number(declared)>MAX_BYTES))throw Error();
  const reader=response.body.getReader();const chunks:Buffer[]=[];let length=0;
  try{
   while(true){const r=await reader.read();if(r.done)break;length+=r.value.byteLength;if(length>MAX_BYTES){await reader.cancel();throw Error();}chunks.push(Buffer.from(r.value));}
  }finally{reader.releaseLock();}
  raw=new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks));
 }catch{throw Error('Sandbox provider status unavailable');}
 // Provider body is kept only in this call. Return normalized proof and raw body hash,
 // not credentials, full provider response, or customer identity.
 return unbound?projectUnboundHubtelCollectionStatus(intent,raw):projectCollectionStatus(intent,raw);
}

export async function queryHubtelSandboxCollectionStatus(intent:Intent,config:Config,transport:typeof fetch=fetch){
 return querySandboxStatus(intent,config,transport,false);
}
// Only the explicit-transport rehearsal may look up an unbound collection.
export async function queryUnboundHubtelSandboxCollectionStatus(intent:Intent,config:Config,transport:typeof fetch){
 if(typeof transport!=='function')throw Error('Explicit rehearsal transport required');
 return querySandboxStatus(intent,config,transport,true);
}
