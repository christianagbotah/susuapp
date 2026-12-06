import {createHash} from 'node:crypto';
import {exactPesewas,MAX_AMOUNT_P} from '../../data/money';
type Provider='hubtel'|'paystack';
type Intent={provider:string;clientReference:string;providerReference:string|null;totalP:number;currency:string;direction:string;purpose:string;mode:string};
const object=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
function alias(o:Record<string,unknown>,a:string,b:string){if(o[a]!==undefined&&o[b]!==undefined&&o[a]!==o[b])throw Error('Conflicting provider response fields');return o[a]??o[b];}
const identifier=(v:unknown):v is string=>typeof v==='string'&&v.length>0&&v.length<=150&&/^[A-Za-z0-9_.-]+$/.test(v);
export function projectCollectionStatus(intent:Intent,rawBody:string){
 if(intent.direction!=='collection'||intent.purpose!=='wallet_deposit'||intent.mode!=='sandbox'||intent.currency!=='GHS'||!Number.isSafeInteger(intent.totalP)||intent.totalP<1||intent.totalP>MAX_AMOUNT_P||!identifier(intent.clientReference)||!identifier(intent.providerReference)||!['hubtel','paystack'].includes(intent.provider))throw Error('Bound sandbox collection required');
 if(typeof rawBody!=='string'||Buffer.byteLength(rawBody,'utf8')>32768)throw Error('Provider response size invalid');
 let root:unknown;try{root=JSON.parse(rawBody);}catch{throw Error('Invalid provider response');}if(!object(root))throw Error('Invalid provider response');
 const provider=intent.provider as Provider;
 if(root.Data!==undefined&&root.data!==undefined)throw Error('Ambiguous provider envelope');
 const data=root.Data??root.data;if(!object(data))throw Error('Missing provider response data');
 let status:unknown,reference:unknown,amountP:number,currency:unknown;
 if(provider==='hubtel'){
  if(alias(root,'ResponseCode','responseCode')!=='0000')throw Error('Provider status not confirmed');
  status=alias(data,'Status','status');reference=alias(data,'TransactionId','transactionId');
  const client=alias(data,'ClientReference','clientReference');if(client!==undefined&&client!==intent.clientReference)throw Error('Client reference mismatch');
  const amount=alias(data,'Amount','amount');amountP=exactPesewas(amount);
  const currencies=['Currency','currency','CurrencyCode','currencyCode'].filter(k=>data[k]!==undefined).map(k=>data[k]);
  if(currencies.some(v=>v!==currencies[0]))throw Error('Conflicting currency evidence');
  currency=currencies[0];
 }else{
  if(root.status!==true)throw Error('Provider status not confirmed');
  status=data.status;reference=data.reference;
  if(typeof data.amount!=='number'||!Number.isSafeInteger(data.amount))throw Error('Invalid minor units');
  amountP=data.amount;currency=data.currency;
 }
 if(!identifier(reference)||reference!==intent.providerReference||currency!=='GHS'||amountP!==intent.totalP)throw Error('Provider identity, amount or currency mismatch');
 const paid=provider==='hubtel'?status==='Paid':status==='success';
 if(!paid)throw Error('Provider status is not explicitly paid');
 return {provider,clientReference:intent.clientReference,providerReference:reference,providerStatus:provider==='hubtel'?'Paid':'success',providerAmountP:amountP,providerCurrency:'GHS',payloadHash:createHash('sha256').update(rawBody).digest('hex'),dedupeKey:createHash('sha256').update(JSON.stringify(['collection.status',provider,intent.clientReference,reference,amountP,'GHS','paid'])).digest('hex')};
}

// A lost initiation response leaves the provider reference unbound. Require an
// explicit echo of the original client reference, never infer identity or currency.
export function projectUnboundHubtelCollectionStatus(intent:Intent,rawBody:string){
 if(intent.provider!=='hubtel'||intent.providerReference!==null||typeof rawBody!=='string'||Buffer.byteLength(rawBody,'utf8')>32768)throw Error('Unbound sandbox Hubtel collection required');
 let root:unknown;try{root=JSON.parse(rawBody);}catch{throw Error('Invalid provider response');}
 if(!object(root)||root.Data!==undefined&&root.data!==undefined)throw Error('Invalid provider envelope');
 const data=root.Data??root.data;if(!object(data))throw Error('Missing provider response data');
 const client=alias(data,'ClientReference','clientReference'),ref=alias(data,'TransactionId','transactionId');
 if(client!==intent.clientReference||!identifier(ref)||ref===client)throw Error('Original collection identity not confirmed');
 return projectCollectionStatus({...intent,providerReference:ref},rawBody);
}
