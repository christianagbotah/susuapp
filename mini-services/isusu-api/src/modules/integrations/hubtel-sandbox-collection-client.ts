import {MAX_AMOUNT_P} from '../../data/money';
type Intent={provider:string;mode:string;purpose:string;direction:string;currency:string;amountP:number;feeP:number;totalP:number;clientReference:string;status:string;providerReference:string|null};
type Config={mode:'sandbox';account:string;apiId:string;apiKey:string;callbackUrl:string};
type Payer={name:string;phone:string;network:'MTN'|'TELECEL'|'AT'};
export type CollectionDispatch={outcome:'accepted'|'unknown';providerReference:string|null;reason:'accepted_for_processing'|'provider_outcome_unconfirmed'};
const unknown=():CollectionDispatch=>({outcome:'unknown',providerReference:null,reason:'provider_outcome_unconfirmed'});
const channels={MTN:'mtn-gh',TELECEL:'vodafone-gh',AT:'tigo-gh'} as const;
// Sandbox-only transport; the durable caller must record the intent before this call.
// No implicit retries. A timeout is not a failed payment. Reconcile the same ClientReference.
export async function initiateHubtelSandboxCollection(intent:Intent,payer:Payer,config:Config,transport:typeof fetch=fetch):Promise<CollectionDispatch>{
 if(intent.mode!=='sandbox'||config.mode!=='sandbox'||intent.provider!=='hubtel'||intent.purpose!=='wallet_deposit'||intent.direction!=='collection'||intent.currency!=='GHS'||intent.status!=='pending'||intent.providerReference!==null||!/^[A-Za-z0-9]{1,36}$/.test(intent.clientReference)||!Number.isSafeInteger(intent.amountP)||intent.amountP<1||intent.amountP>MAX_AMOUNT_P||intent.feeP!==0||intent.totalP!==intent.amountP)throw Error('Eligible pending sandbox collection required');
 if(typeof config.account!=='string'||!/^[0-9]{1,32}$/.test(config.account)||typeof config.apiId!=='string'||typeof config.apiKey!=='string'||!config.apiId||!config.apiKey||config.apiId.length>4096||config.apiKey.length>4096||/[:\r\n]/.test(config.apiId)||/[\r\n]/.test(config.apiKey))throw Error('Sandbox collection configuration invalid');
 const callback=new URL(config.callbackUrl);if(callback.protocol!=='https:'||callback.username||callback.password||callback.hash||callback.search||callback.port||!callback.hostname.includes('.')||callback.hostname.endsWith('.local')||/^\d+\.\d+\.\d+\.\d+$/.test(callback.hostname))throw Error('Configured HTTPS callback required');
 // Only documented test numbers; no actual customer phone or live collection can be submitted.
 if(typeof payer.phone!=='string'||!/^23324000000[1-8]$/.test(payer.phone)||payer.network!=='MTN'||typeof payer.name!=='string'||!payer.name.trim()||payer.name.length>100||/[\r\n]/.test(payer.name))throw Error('Approved synthetic sandbox payer required');
 const url='https://developers.hubtel.com/sandbox/v1/rmp/merchantaccount/merchants/'+config.account+'/receive/mobilemoney';
 const body={CustomerName:payer.name,CustomerMsisdn:payer.phone,Channel:channels[payer.network],Amount:intent.amountP/100,PrimaryCallbackUrl:callback.toString(),Description:'iSusuPro sandbox wallet collection',ClientReference:intent.clientReference};
 try{
  const response=await transport(url,{method:'POST',headers:{Authorization:'Basic '+Buffer.from(config.apiId+':'+config.apiKey).toString('base64'),Accept:'application/json','Content-Type':'application/json','Cache-Control':'no-store'},body:JSON.stringify(body),redirect:'error',signal:AbortSignal.timeout(12000)});
  if(!response.ok||response.redirected||!/^application\/json(?:\s*;|$)/i.test(response.headers.get('content-type')??'')||!response.body)return unknown();
  const declared=response.headers.get('content-length');if(declared!==null&&(!/^\d+$/.test(declared)||Number(declared)>32768))return unknown();
  const reader=response.body.getReader();let length=0;const chunks:Buffer[]=[];
  try{while(true){const r=await reader.read();if(r.done)break;length+=r.value.byteLength;if(length>32768){await reader.cancel();return unknown();}chunks.push(Buffer.from(r.value));}}finally{reader.releaseLock();}
  const root=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks)));
  const alias=(o:Record<string,unknown>,a:string,b:string)=>{if(o[a]!==undefined&&o[b]!==undefined&&o[a]!==o[b])throw Error();return o[a]??o[b];};
  if(!root||typeof root!=='object'||Array.isArray(root)||root.Data!==undefined&&root.data!==undefined)return unknown();
  const code=alias(root,'ResponseCode','responseCode'),data=root.Data??root.data;
  if(!['0000','0001'].includes(String(code))||!data||typeof data!=='object'||Array.isArray(data))return unknown();
  const reference=alias(data,'TransactionId','transactionId'),client=alias(data,'ClientReference','clientReference');
  if(typeof reference!=='string'||!(/^[A-Za-z0-9_.-]{1,150}$/).test(reference)||reference===intent.clientReference||client!==undefined&&client!==intent.clientReference)return unknown();
  return {outcome:'accepted',providerReference:reference,reason:'accepted_for_processing'};
 }catch{return unknown();}
}
