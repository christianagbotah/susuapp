import {authenticatePaystackSandboxHint} from './paystack-signed-status';
export type Hint=ReturnType<typeof authenticatePaystackSandboxHint>;
export type BoundPaystackIntent={id:string;provider:string;mode:string;direction:string;purpose:string;status:string;clientReference:string;providerReference:string|null;totalP:number;amountP:number;feeP:number;currency:string};
export type RecordedHint={paymentIntentId:string;clientReference:string;amountP:number;currency:string;payloadHash:string;receivedAt:Date};
const hash=(v:unknown)=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
export function requirePaystackHintBinding(intent:BoundPaystackIntent,hint:Hint){
 if(!intent.id||intent.provider!=='paystack'||intent.mode!=='sandbox'||intent.direction!=='collection'||intent.purpose!=='wallet_deposit'||!['processing','success'].includes(intent.status)||!intent.providerReference||intent.providerReference!==intent.clientReference||!(/^[A-Za-z0-9.-]{1,150}$/).test(intent.clientReference)||intent.currency!=='GHS'||intent.feeP!==0||intent.totalP!==intent.amountP||!Number.isSafeInteger(intent.totalP)||intent.totalP<1||intent.totalP>2147483647||!hint||hint.provider!=='paystack'||hint.authority!=='status_lookup_required'||hint.signatureStatus!=='verified'||hint.currency!=='GHS'||hint.reference!==intent.clientReference||hint.amountP!==intent.totalP||!hash(hint.payloadHash))throw Error('Authenticated notification does not match original sandbox collection');
 return {paymentIntentId:intent.id,clientReference:intent.clientReference,amountP:intent.totalP,currency:'GHS',payloadHash:hint.payloadHash};
}
export function recoverRecordedPaystackHint(intent:BoundPaystackIntent,row:RecordedHint,now:Date):Hint{
 if(!row||row.paymentIntentId!==intent.id||!(row.receivedAt instanceof Date)||!Number.isFinite(+row.receivedAt)||!Number.isFinite(+now)||row.receivedAt>now||row.currency!=='GHS')throw Error('Stored notification evidence unavailable');
 const hint:Hint=Object.freeze({provider:'paystack',reference:row.clientReference,amountP:row.amountP,currency:'GHS',signatureStatus:'verified',payloadHash:row.payloadHash,authority:'status_lookup_required'});
 requirePaystackHintBinding(intent,hint);
 return hint;
}
